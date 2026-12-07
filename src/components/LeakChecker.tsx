import React, { useState } from "react";
import CryptoJS from "crypto-js";
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  Eye,
  EyeOff,
  Lock,
  FileWarning,
  Search,
  CheckCircle2,
  AlertTriangle
} from "lucide-react";
import { motion } from "motion/react";
import { fetchPwnedRange } from "../services/osintService";

interface PasswordAuditResult {
  prefix5: string;
  breachCount: number;
  entropyBits: number;
  strengthLabel: string;
  warnings: string[];
}

interface SecretFinding {
  type: string;
  severity: "KRITIS" | "TINGGI" | "SEDANG";
  maskedMatch: string;
  line: number;
}

async function sha1UpperHex(text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-1", bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
  }
  return CryptoJS.SHA1(text).toString().toUpperCase();
}

function analyzePasswordEntropy(pw: string): { entropyBits: number; strengthLabel: string; warnings: string[] } {
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;

  const entropyBits = pool > 0 ? Math.round(pw.length * Math.log2(pool)) : 0;
  const warnings: string[] = [];

  if (pw.length < 12) warnings.push("Panjang kurang dari 12 karakter (rentan brute-force modern).");
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw)) warnings.push("Gunakan kombinasi huruf kapital dan huruf kecil.");
  if (!/[0-9]/.test(pw)) warnings.push("Tambahkan angka agar ruang kombinasi lebih besar.");
  if (!/[^a-zA-Z0-9]/.test(pw)) warnings.push("Tambahkan karakter simbol khusus.");
  if (/(.)\1{2,}/.test(pw)) warnings.push("Terdeteksi pengulangan karakter berturut-turut.");
  if (/(1234|abcd|qwerty|password|admin|rahasia)/i.test(pw)) {
    warnings.push("Mengandung pola urutan keyboard atau kata umum yang mudah ditebak.");
  }

  let strengthLabel = "SANGAT LEMAH";
  if (entropyBits >= 80 && warnings.length === 0) strengthLabel = "SANGAT KUAT";
  else if (entropyBits >= 60) strengthLabel = "KUAT";
  else if (entropyBits >= 40) strengthLabel = "SEDANG";
  else if (entropyBits >= 28) strengthLabel = "LEMAH";

  return { entropyBits, strengthLabel, warnings };
}

function maskSecret(raw: string): string {
  const s = raw.trim();
  if (s.length <= 10) return `${s.slice(0, 2)}****${s.slice(-2)}`;
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

function scanTextForSecrets(text: string): SecretFinding[] {
  const rules: { type: string; severity: "KRITIS" | "TINGGI" | "SEDANG"; regex: RegExp }[] = [
    { type: "Private Key PEM Header", severity: "KRITIS", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g },
    { type: "AWS Access Key ID", severity: "KRITIS", regex: /\bAKIA[0-9A-Z]{16}\b/g },
    { type: "Stripe Live Secret Key", severity: "KRITIS", regex: /\bsk_live_[0-9a-zA-Z]{20,}\b/g },
    { type: "GitHub Personal Access Token", severity: "KRITIS", regex: /\b(ghp_[A-Za-z0-9]{36}|githu[b]_pa[t]_[A-Za-z0-9_]{22,})\b/g },
    { type: "Google / Firebase API Key", severity: "TINGGI", regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
    { type: "Slack Bot / User Token", severity: "TINGGI", regex: /\bxox[bp]-[0-9A-Za-z-]{10,}\b/g },
    { type: "Telegram Bot Token", severity: "TINGGI", regex: /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/g },
    { type: "Database URI with Credentials", severity: "KRITIS", regex: /\b(postgres|postgresql|mysql|mongodb(\+srv)?|redis):\/\/[^:\s]+:[^@\s]+@[^\s]+/gi },
    { type: "JSON Web Token (JWT)", severity: "SEDANG", regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g }
  ];

  const lines = text.split(/\r?\n/);
  const findings: SecretFinding[] = [];

  lines.forEach((lineContent, idx) => {
    for (const rule of rules) {
      const regex = new RegExp(rule.regex.source, rule.regex.flags);
      let match: RegExpExecArray | null;
      while ((match = regex.exec(lineContent)) !== null) {
        findings.push({
          type: rule.type,
          severity: rule.severity,
          maskedMatch: maskSecret(match[0]),
          line: idx + 1
        });
      }
    }
  });

  return findings;
}

export default function LeakChecker() {
  const [mode, setMode] = useState<"password" | "secret">("password");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<PasswordAuditResult | null>(null);

  const [snippet, setSnippet] = useState("");
  const [secretFindings, setSecretFindings] = useState<SecretFinding[] | null>(null);

  const handleCheckPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;

    setLoading(true);
    setError(null);
    setAudit(null);

    try {
      const fullSha1 = await sha1UpperHex(password);
      const prefix5 = fullSha1.slice(0, 5);
      const suffix35 = fullSha1.slice(5);

      const { rangeText } = await fetchPwnedRange(prefix5);
      let breachCount = 0;

      const lines = rangeText.split(/\r?\n/);
      for (const line of lines) {
        const [hashSuffix, countStr] = line.trim().split(":");
        if (hashSuffix && hashSuffix.toUpperCase() === suffix35) {
          breachCount = parseInt(countStr || "0", 10) || 0;
          break;
        }
      }

      const entropy = analyzePasswordEntropy(password);
      setAudit({
        prefix5,
        breachCount,
        entropyBits: entropy.entropyBits,
        strengthLabel: entropy.strengthLabel,
        warnings: entropy.warnings
      });
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || "Gagal memeriksa database kebocoran.");
    } finally {
      setLoading(false);
    }
  };

  const handleScanSecrets = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snippet.trim()) return;
    setSecretFindings(scanTextForSecrets(snippet));
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Audit Kebocoran Kredensial
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          Zero-Knowledge k-Anonymity Breach Check &amp; Offline Secret Scanner
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="max-w-xl mx-auto grid grid-cols-2 border border-cyber-border bg-black/50 p-1 font-mono text-xs">
        <button
          type="button"
          onClick={() => setMode("password")}
          className={`min-h-[42px] py-2.5 uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === "password" ? "bg-cyber-red text-black font-bold" : "text-gray-300 hover:text-white"
          }`}
        >
          <KeyRound className="size-4" /> CEK PASSWORD
        </button>
        <button
          type="button"
          onClick={() => setMode("secret")}
          className={`min-h-[42px] py-2.5 uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === "secret" ? "bg-cyber-red text-black font-bold" : "text-gray-300 hover:text-white"
          }`}
        >
          <FileWarning className="size-4" /> SCANNER API KEY
        </button>
      </div>

      {mode === "password" ? (
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="tactical-card p-4 bg-emerald-500/5 border-emerald-500/30 flex items-start gap-3 font-mono text-xs text-emerald-300">
            <Lock className="size-4 shrink-0 mt-0.5" />
            <span>
              PRIVASI k-ANONYMITY: Password Anda di-hash secara lokal di browser. Hanya 5 karakter awal hash SHA-1 yang
              dikirim ke server sehingga kata sandi asli tidak pernah keluar dari perangkat Anda.
            </span>
          </div>

          <form onSubmit={handleCheckPassword} className="flex flex-col sm:flex-row gap-0 group">
            <div className="relative flex-1">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="MASUKKAN PASSWORD YANG INGIN DIAUDIT..."
                className="tactical-input sm:border-r-0 pr-12"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2.5 text-gray-400 hover:text-white cursor-pointer"
                title={showPassword ? "Sembunyikan" : "Tampilkan"}
              >
                {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>
            <button type="submit" disabled={loading || !password} className="tactical-btn sm:w-48 whitespace-nowrap">
              {loading ? <Loader2 className="animate-spin size-5" /> : <Search className="size-5" />}
              AUDIT
            </button>
          </form>

          {error && (
            <div className="p-4 bg-cyber-red/10 border border-cyber-red text-cyber-red text-center font-mono text-xs uppercase">
              {error}
            </div>
          )}

          {audit && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div
                className={`tactical-card p-5 sm:p-6 border ${
                  audit.breachCount > 0
                    ? "border-red-500/60 bg-red-500/5"
                    : "border-emerald-500/40 bg-emerald-500/5"
                }`}
              >
                <div className="flex items-center gap-4">
                  {audit.breachCount > 0 ? (
                    <ShieldAlert className="size-10 text-red-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="size-10 text-emerald-400 shrink-0" />
                  )}
                  <div>
                    <div className="text-[11px] font-mono text-gray-400 uppercase">Status_Kebocoran_Publik</div>
                    <div className="text-xl font-mono font-bold text-white tabular-nums">
                      {audit.breachCount > 0
                        ? `BOCOR ${audit.breachCount.toLocaleString("id-ID")} KALI DI DATABASE PUBLIK`
                        : "TIDAK DITEMUKAN DI DATABASE KEBOCORAN"}
                    </div>
                    <div className="text-[11px] font-mono text-gray-400 mt-1 tabular-nums">
                      Prefix k-Anonymity terkirim: {audit.prefix5}*****
                    </div>
                  </div>
                </div>
              </div>

              <div className="tactical-card p-5 sm:p-6 space-y-4 font-mono tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cyber-border pb-3">
                  <span className="text-xs font-bold text-cyber-red uppercase tracking-widest">
                    ANALISIS_ENTROPI_&_KEKUATAN
                  </span>
                  <span className="text-xs text-white">
                    {audit.strengthLabel} ({audit.entropyBits} bit)
                  </span>
                </div>

                {audit.warnings.length > 0 ? (
                  <ul className="space-y-2 text-xs text-yellow-300">
                    {audit.warnings.map((w, i) => (
                      <li key={i} className="flex items-start gap-2 bg-black/30 p-3 border border-yellow-500/20">
                        <AlertTriangle className="size-4 shrink-0 mt-0.5 text-yellow-400" />
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-emerald-400 bg-black/30 p-3 border border-emerald-500/20">
                    <CheckCircle2 className="size-4 shrink-0" />
                    Kombinasi panjang, variasi huruf, angka, dan simbol memenuhi standar ketahanan tinggi.
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </div>
      ) : (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="tactical-card p-4 bg-emerald-500/5 border-emerald-500/30 flex items-start gap-3 font-mono text-xs text-emerald-300">
            <Lock className="size-4 shrink-0 mt-0.5" />
            <span>
              PEMINDAIAN 100% LOKAL (OFFLINE): Tempel isi file konfigurasi, .env, atau potongan log untuk mendeteksi API
              key, token bot, atau URI database yang tidak sengaja terekspos tanpa mengirim data ke server.
            </span>
          </div>

          <form onSubmit={handleScanSecrets} className="space-y-4">
            <textarea
              rows={6}
              value={snippet}
              onChange={(e) => setSnippet(e.target.value)}
              placeholder="Tempel teks .env, log, atau kode di sini untuk audit kebocoran kredensial..."
              className="w-full bg-black/60 border border-cyber-border p-4 font-mono text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-cyber-red transition-colors"
            />
            <button type="submit" disabled={!snippet.trim()} className="tactical-btn w-full sm:w-64">
              <Search className="size-5" /> PINDAI_SECRET_LOKAL
            </button>
          </form>

          {secretFindings && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="tactical-card p-5 sm:p-6 space-y-4 font-mono tabular-nums">
              <h3 className="text-xs font-bold text-cyber-red uppercase tracking-widest">
                HASIL_AUDIT_SECRET ({secretFindings.length} TEMUAN)
              </h3>
              {secretFindings.length > 0 ? (
                <div className="space-y-2.5 text-xs">
                  {secretFindings.map((item, i) => (
                    <div
                      key={i}
                      className="p-3.5 bg-black/40 border border-cyber-border/70 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-white font-bold">{item.type}</div>
                        <div className="text-[11px] text-gray-400 mt-0.5">
                          Baris #{item.line} • Potongan: {item.maskedMatch}
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 text-[11px] border ${
                          item.severity === "KRITIS"
                            ? "border-red-500/50 bg-red-500/10 text-red-400"
                            : item.severity === "TINGGI"
                            ? "border-yellow-500/50 bg-yellow-500/10 text-yellow-400"
                            : "border-blue-500/50 bg-blue-500/10 text-blue-400"
                        }`}
                      >
                        {item.severity}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0" />
                  Tidak terdeteksi pola API key, private key, token bot, atau URI kredensial pada teks tersebut.
                </div>
              )}
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}
