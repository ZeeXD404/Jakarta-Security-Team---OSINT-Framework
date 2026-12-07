import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  UserCog,
  Mail,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Flame,
  Loader2,
  Inbox,
  Timer,
  Lock,
  Unlock,
  Download,
  Upload,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  AlertTriangle,
  Search
} from "lucide-react";
import { motion } from "motion/react";
import {
  REGION_PROFILES,
  PROFESSIONS,
  INTERESTS,
  COMMUNICATION_TONES,
  USERNAME_STYLE_OPTIONS,
  OPSEC_CHECKLIST_ITEMS,
  POOL_STATISTICS,
  PersonaGeneratorConfig,
  generateAdvancedPersona
} from "../data/personaPools";
import {
  BurnerDomain,
  BurnerMailboxSession,
  BurnerMessageSummary,
  BurnerMessageDetail,
  OpsecChecklistState,
  SockPuppetPersona
} from "../types";
import {
  generateVaultPassword,
  generateTotpCode,
  encryptVaultPersonas,
  decryptVaultPersonas,
  EncryptedVaultEnvelope,
  PasswordGenOptions
} from "../utils/cryptoVault";
import {
  getBurnerDomains,
  createBurnerMailbox,
  fetchBurnerMessages,
  fetchBurnerMessageDetail,
  burnMailbox,
  scanUsername,
  downloadExportFile
} from "../services/osintService";
import { copyToClipboard } from "../utils/clipboard";

type LabSection = "generator" | "burner" | "vault" | "opsec";

const PLATFORM_PRESETS = [
  "Telegram",
  "Twitter (X)",
  "Instagram",
  "Facebook",
  "TikTok",
  "GitHub",
  "Reddit",
  "LinkedIn",
  "Discord",
  "Forum Publik"
];

function generateRandomBase32(length = 16): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export default function SockPuppetLab() {
  const [section, setSection] = useState<LabSection>("generator");
  const [statusMessage, setStatusMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [confirmPanic, setConfirmPanic] = useState(false);

  // Copied helper state
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyText = async (key: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } else {
      setStatusMessage({ type: "err", text: "Gagal menyalin ke clipboard browser." });
    }
  };

  // ==================== 1. GENERATOR STATE ====================
  const [genConfig, setGenConfig] = useState<PersonaGeneratorConfig>({
    regionId: "random",
    gender: "Acak",
    ageRange: "25-32",
    professionId: "random",
    toneId: "random",
    usernameStyle: "auto",
    pinnedInterest: "random"
  });
  const [activePersona, setActivePersona] = useState<SockPuppetPersona>(() =>
    generateAdvancedPersona({
      regionId: "random",
      gender: "Acak",
      ageRange: "25-32",
      professionId: "random",
      toneId: "random",
      usernameStyle: "auto",
      pinnedInterest: "random"
    })
  );
  const [collisionCheck, setCollisionCheck] = useState<{
    handle: string;
    loading: boolean;
    foundCount?: number;
    blockedCount?: number;
    matchedPlatforms?: string[];
    error?: string;
  } | null>(null);

  // ==================== 2. BURNER EMAIL STATE ====================
  const [domains, setDomains] = useState<BurnerDomain[]>([]);
  const [domainsLoading, setDomainsLoading] = useState(false);
  const [selectedDomain, setSelectedDomain] = useState("");
  const [localPartInput, setLocalPartInput] = useState("");
  const [mailboxPasswordInput, setMailboxPasswordInput] = useState(
    () => generateVaultPassword({ mode: "characters", length: 16, uppercase: true, lowercase: true, digits: true, symbols: false, wordCount: 4 }).value
  );
  const [burnerSession, setBurnerSession] = useState<BurnerMailboxSession | null>(null);
  const [burnerBusy, setBurnerBusy] = useState(false);
  const [messages, setMessages] = useState<BurnerMessageSummary[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [autoPoll, setAutoPoll] = useState(true);
  const [selectedMessage, setSelectedMessage] = useState<BurnerMessageDetail | null>(null);
  const [messageDetailLoading, setMessageDetailLoading] = useState(false);

  // ==================== 3. VAULT & TOTP STATE ====================
  const [vaultPersonas, setVaultPersonas] = useState<SockPuppetPersona[]>([]);
  const [pwOpts, setPwOpts] = useState<PasswordGenOptions>({
    mode: "characters",
    length: 20,
    uppercase: true,
    lowercase: true,
    digits: true,
    symbols: true,
    wordCount: 5
  });
  const [generatedPw, setGeneratedPw] = useState(() =>
    generateVaultPassword({
      mode: "characters",
      length: 20,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      wordCount: 5
    })
  );
  const [totpInput, setTotpInput] = useState(() => generateRandomBase32(16));
  const [totpLive, setTotpLive] = useState<{
    code: string;
    remainingSeconds: number;
    period: number;
    label?: string;
    issuer?: string;
    error?: string;
  }>({ code: "------", remainingSeconds: 30, period: 30 });
  const [masterPassphrase, setMasterPassphrase] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ==================== 4. OPSEC CHECKLIST STATE ====================
  const [customPlatformInput, setCustomPlatformInput] = useState("");

  // Sync active persona updates into vault if already stored there
  const syncPersonaUpdate = (updated: SockPuppetPersona) => {
    setActivePersona(updated);
    setVaultPersonas((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id);
      if (idx === -1) return prev;
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  };

  // Load active domains (Mail.tm & Mail.gw) when entering Burner section
  const handleLoadDomains = async () => {
    setDomainsLoading(true);
    setStatusMessage(null);
    try {
      const list = await getBurnerDomains();
      const safeList = Array.isArray(list) ? list : [];
      setDomains(safeList);
      if (safeList.length > 0 && (!selectedDomain || !safeList.some((d) => d.domain === selectedDomain))) {
        setSelectedDomain(safeList[0].domain);
      }
      if (!localPartInput) {
        const seedHandle = (activePersona.usernameCandidates[0] || "opsec")
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, "");
        const suffix = String(100 + Math.floor(Math.random() * 899));
        setLocalPartInput(`${seedHandle}${suffix}`);
      }
    } catch (err: any) {
      setStatusMessage({
        type: "err",
        text: err?.response?.data?.error || err?.message || "Gagal mengambil domain Mail.tm / Mail.gw."
      });
    } finally {
      setDomainsLoading(false);
    }
  };

  useEffect(() => {
    if (section === "burner" && domains.length === 0 && !domainsLoading) {
      void handleLoadDomains();
    }
  }, [section]);

  // Live TOTP ticker
  useEffect(() => {
    let cancelled = false;
    const refreshTotp = async () => {
      if (!totpInput.trim()) {
        setTotpLive({ code: "------", remainingSeconds: 30, period: 30 });
        return;
      }
      try {
        const res = await generateTotpCode(totpInput, Date.now());
        if (!cancelled) {
          setTotpLive({ ...res, error: undefined });
        }
      } catch (err: any) {
        if (!cancelled) {
          setTotpLive({
            code: "------",
            remainingSeconds: 30,
            period: 30,
            error: err?.message || "Format secret TOTP tidak valid."
          });
        }
      }
    };
    void refreshTotp();
    const interval = setInterval(() => {
      void refreshTotp();
    }, 1000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [totpInput]);

  // Burner Inbox Auto-Poll
  const refreshInbox = async (silent = false) => {
    if (!burnerSession?.token) return;
    if (!silent) setInboxLoading(true);
    try {
      const list = await fetchBurnerMessages(burnerSession.token, burnerSession.provider);
      setMessages(Array.isArray(list) ? list : []);
    } catch (err: any) {
      const errMsg = String(err?.response?.data?.error || err?.message || "");
      const isAuthExpired =
        err?.response?.status === 401 || /kedaluwarsa|401|unauthorized/i.test(errMsg);
      if (isAuthExpired) {
        setAutoPoll(false);
        setStatusMessage({
          type: "err",
          text: "Sesi token burner telah kedaluwarsa (401). Auto-sync dihentikan; aktifkan ulang atau buat mailbox baru."
        });
      } else if (!silent) {
        setStatusMessage({ type: "err", text: errMsg || "Gagal menyinkronkan kotak masuk." });
      }
    } finally {
      if (!silent) setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (!burnerSession?.token || !autoPoll) return;
    const timer = setInterval(() => {
      void refreshInbox(true);
    }, 8000);
    return () => clearInterval(timer);
  }, [burnerSession?.token, burnerSession?.provider, autoPoll]);

  // Handlers
  const handleGeneratePersona = () => {
    const next = generateAdvancedPersona(genConfig);
    setActivePersona(next);
    setCollisionCheck(null);
    setStatusMessage({ type: "ok", text: `Persona baru ${next.codename} (${next.fullName}) siap digunakan.` });
  };

  const handleCheckHandleCollision = async (handle: string) => {
    setCollisionCheck({ handle, loading: true });
    try {
      const res = await scanUsername(handle, {
        mode: "standard",
        categories: ["Social", "Developer", "Security"]
      });
      const found = res.filter((r) => r.exists);
      const blocked = res.filter((r) => r.blocked);
      setCollisionCheck({
        handle,
        loading: false,
        foundCount: found.length,
        blockedCount: blocked.length,
        matchedPlatforms: found.map((f) => f.name)
      });
    } catch (err: any) {
      setCollisionCheck({
        handle,
        loading: false,
        error: err?.message || "Gagal melakukan pengecekan tabrakan handle."
      });
    }
  };

  const handleSendPersonaToBurner = () => {
    const baseHandle = (activePersona.usernameCandidates[0] || "persona")
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const suffix = String(100 + Math.floor(Math.random() * 899));
    setLocalPartInput(`${baseHandle}${suffix}`);
    setSection("burner");
  };

  const handleCreateMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    const localClean = localPartInput.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
    const safeDomains = Array.isArray(domains) ? domains : [];
    const domainObj =
      safeDomains.find((d) => d.domain === (selectedDomain || safeDomains[0]?.domain)) || safeDomains[0];
    const domain = domainObj?.domain;
    if (!localClean || !domain) {
      setStatusMessage({ type: "err", text: "Pilih domain aktif dan isi nama alamat email." });
      return;
    }
    setBurnerBusy(true);
    setStatusMessage(null);
    try {
      const session = await createBurnerMailbox(
        `${localClean}@${domain}`,
        mailboxPasswordInput,
        domainObj?.provider
      );
      setBurnerSession(session);
      setMessages([]);
      setSelectedMessage(null);
      setStatusMessage({ type: "ok", text: `Burner mailbox aktif (${session.provider || "mail.tm"}): ${session.address}` });
      // Auto-link to active persona
      syncPersonaUpdate({
        ...activePersona,
        burnerEmail: session.address,
        burnerPassword: session.password,
        opsecChecklist: { ...activePersona.opsecChecklist, uniqueEmailIsolated: true }
      });
    } catch (err: any) {
      setStatusMessage({ type: "err", text: err?.response?.data?.error || err?.message || "Gagal membuat mailbox." });
    } finally {
      setBurnerBusy(false);
    }
  };

  const handleOpenMessage = async (msgId: string) => {
    if (!burnerSession?.token) return;
    setMessageDetailLoading(true);
    try {
      const detail = await fetchBurnerMessageDetail(burnerSession.token, msgId, burnerSession.provider);
      setSelectedMessage(detail);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, seen: true } : m)));
    } catch (err: any) {
      setStatusMessage({ type: "err", text: err?.response?.data?.error || err?.message || "Gagal membuka pesan." });
    } finally {
      setMessageDetailLoading(false);
    }
  };

  const handleBurnCurrentMailbox = async () => {
    if (!burnerSession) return;
    setBurnerBusy(true);
    try {
      await burnMailbox(burnerSession.accountId, burnerSession.token, burnerSession.provider);
      setBurnerSession(null);
      setMessages([]);
      setSelectedMessage(null);
      setStatusMessage({ type: "ok", text: "Mailbox burner berhasil dihapus permanen dari server email." });
    } catch (err: any) {
      setStatusMessage({ type: "err", text: err?.response?.data?.error || err?.message || "Gagal menghapus mailbox." });
    } finally {
      setBurnerBusy(false);
    }
  };

  const handleSaveActiveToVault = () => {
    setVaultPersonas((prev) => {
      const existsIdx = prev.findIndex((p) => p.id === activePersona.id);
      if (existsIdx >= 0) {
        const next = [...prev];
        next[existsIdx] = activePersona;
        return next;
      }
      return [activePersona, ...prev];
    });
    setStatusMessage({ type: "ok", text: `Persona ${activePersona.codename} (${activePersona.fullName}) disimpan ke Vault RAM.` });
  };

  const handleRegeneratePassword = () => {
    const next = generateVaultPassword(pwOpts);
    setGeneratedPw(next);
  };

  const handleApplyPasswordToPersona = () => {
    const updated: SockPuppetPersona = {
      ...activePersona,
      vaultPassword: generatedPw.value,
      opsecChecklist: { ...activePersona.opsecChecklist, uniquePasswordStored: true }
    };
    setActivePersona(updated);
    setVaultPersonas((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
    setStatusMessage({ type: "ok", text: `Password unik ditautkan ke ${updated.codename} dan disimpan di Vault.` });
  };

  const handleApplyTotpToPersona = () => {
    if (totpLive.error || !totpInput.trim()) {
      setStatusMessage({ type: "err", text: "Masukkan secret Base32 / otpauth URI yang valid terlebih dahulu." });
      return;
    }
    const updated: SockPuppetPersona = {
      ...activePersona,
      totpSecret: totpInput.trim(),
      opsecChecklist: { ...activePersona.opsecChecklist, totp2faEnabled: true }
    };
    setActivePersona(updated);
    setVaultPersonas((prev) => {
      const idx = prev.findIndex((p) => p.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
    setStatusMessage({ type: "ok", text: `Secret TOTP 2FA ditautkan ke ${updated.codename}.` });
  };

  const handleExportEncryptedVault = async () => {
    if (vaultPersonas.length === 0) {
      setStatusMessage({ type: "err", text: "Vault masih kosong. Simpan minimal 1 persona terlebih dahulu." });
      return;
    }
    setVaultBusy(true);
    setStatusMessage(null);
    try {
      const envelope = await encryptVaultPersonas(vaultPersonas, masterPassphrase);
      downloadExportFile(
        `jst-sockpuppet-vault-${new Date().toISOString().slice(0, 10)}.jstvault.json`,
        JSON.stringify(envelope, null, 2),
        "application/json"
      );
      setStatusMessage({
        type: "ok",
        text: `Vault terenkripsi (${envelope.alg}) berisi ${vaultPersonas.length} persona berhasil diekspor.`
      });
    } catch (err: any) {
      setStatusMessage({ type: "err", text: err?.message || "Gagal mengenkripsi vault." });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleImportEncryptedVault = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setVaultBusy(true);
    setStatusMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EncryptedVaultEnvelope;
      const decrypted = await decryptVaultPersonas(parsed, masterPassphrase);
      setVaultPersonas(decrypted);
      if (decrypted[0]) {
        setActivePersona(decrypted[0]);
      }
      setStatusMessage({ type: "ok", text: `Vault dibuka: ${decrypted.length} persona dimuat ke memori sesi.` });
    } catch (err: any) {
      setStatusMessage({ type: "err", text: err?.message || "Gagal membuka berkas vault terenkripsi." });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleToggleChecklistItem = (key: keyof OpsecChecklistState) => {
    const updated: SockPuppetPersona = {
      ...activePersona,
      opsecChecklist: {
        ...activePersona.opsecChecklist,
        [key]: !activePersona.opsecChecklist[key]
      }
    };
    syncPersonaUpdate(updated);
  };

  const handleToggleAssignedPlatform = (platform: string) => {
    const clean = platform.trim();
    if (!clean) return;
    const exists = activePersona.assignedPlatforms.includes(clean);
    const nextPlatforms = exists
      ? activePersona.assignedPlatforms.filter((p) => p !== clean)
      : [...activePersona.assignedPlatforms, clean];
    syncPersonaUpdate({ ...activePersona, assignedPlatforms: nextPlatforms });
  };

  const handlePanicWipe = () => {
    if (!confirmPanic) {
      setConfirmPanic(true);
      setTimeout(() => setConfirmPanic(false), 5000);
      return;
    }
    setConfirmPanic(false);
    setVaultPersonas([]);
    setBurnerSession(null);
    setMessages([]);
    setSelectedMessage(null);
    setMasterPassphrase("");
    setTotpInput(generateRandomBase32(16));
    setCollisionCheck(null);
    setActivePersona(generateAdvancedPersona(genConfig));
    setStatusMessage({ type: "ok", text: "PANIC WIPE SELESAI: Seluruh persona, vault RAM, dan sesi burner telah dibersihkan." });
  };

  const checklistCompletion = useMemo(() => {
    const values = Object.values(activePersona.opsecChecklist);
    const done = values.filter(Boolean).length;
    return { done, total: values.length, percent: Math.round((done / values.length) * 100) };
  }, [activePersona.opsecChecklist]);

  const platformOverlaps = useMemo(() => {
    const overlaps: { platform: string; otherCodename: string }[] = [];
    for (const p of vaultPersonas) {
      if (p.id === activePersona.id) continue;
      for (const plat of activePersona.assignedPlatforms) {
        if (p.assignedPlatforms.includes(plat)) {
          overlaps.push({ platform: plat, otherCodename: p.codename });
        }
      }
    }
    return overlaps;
  }, [vaultPersonas, activePersona]);

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Header */}
      <div className="text-center space-y-2">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.3em] text-white">
          Sock Puppet Lab
        </h2>
        <p className="text-[11px] sm:text-xs text-gray-400 font-mono uppercase tracking-widest">
          Persona Generator ({POOL_STATISTICS.totalCuratedOptions} Pilihan Pool) · Burner Email Live · Vault AES-GCM &amp; TOTP · Isolasi OPSEC
        </p>
      </div>

      {/* Sub-Nav + Panic Bar */}
      <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-black/70 border border-cyber-border p-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "generator", label: "1. Generator Persona", icon: UserCog },
            { id: "burner", label: "2. Burner Email Live", icon: Mail },
            { id: "vault", label: `3. Vault & 2FA (${vaultPersonas.length})`, icon: KeyRound },
            { id: "opsec", label: `4. Isolasi OPSEC (${checklistCompletion.done}/${checklistCompletion.total})`, icon: ShieldCheck }
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id as LabSection)}
              className={`min-h-[40px] px-3.5 py-2 font-mono text-[11px] uppercase tracking-wider border transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                section === item.id
                  ? "bg-cyber-red text-black border-cyber-red font-bold"
                  : "bg-black/60 text-gray-300 border-cyber-border hover:text-white hover:border-gray-500"
              }`}
            >
              <item.icon className="size-3.5" />
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handlePanicWipe}
          className={`min-h-[40px] px-4 py-2 font-mono text-[11px] uppercase tracking-wider border transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            confirmPanic
              ? "bg-red-600 text-white border-red-400 font-bold"
              : "bg-red-950/40 text-red-400 border-red-500/40 hover:bg-red-600 hover:text-white"
          }`}
        >
          <Flame className="size-3.5" />
          {confirmPanic ? "KLIK SEKALI LAGI: WIPE SEMUA" : "PANIC WIPE SESI"}
        </button>
      </div>

      {statusMessage && (
        <div
          className={`max-w-6xl mx-auto font-mono text-xs p-3.5 border ${
            statusMessage.type === "ok"
              ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-300"
              : "bg-red-950/30 border-red-500/40 text-red-300"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* ==================== SECTION 1: GENERATOR PERSONA ==================== */}
      {section === "generator" && (
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Pool Breakdown Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 font-mono">
            {[
              { label: "Wilayah & Timezone", value: POOL_STATISTICS.regions },
              { label: "Basis Nama Unik", value: POOL_STATISTICS.names },
              { label: "Arketipe Profesi", value: POOL_STATISTICS.professions },
              { label: "Minat & Hobi", value: POOL_STATISTICS.interests },
              { label: "Gaya Bahasa", value: POOL_STATISTICS.tones },
              { label: "Token Alias", value: POOL_STATISTICS.aliasTokens }
            ].map((stat) => (
              <div key={stat.label} className="bg-black/60 border border-cyber-border p-3">
                <div className="text-[11px] text-gray-400 uppercase">{stat.label}</div>
                <div className="text-lg font-bold text-white tabular-nums mt-0.5">{stat.value}</div>
              </div>
            ))}
          </div>

          {/* Filter & Parameter Controls */}
          <div className="tactical-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cyber-border pb-4">
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">
                  Parameter Sintesis Identitas
                </h3>
                <p className="font-mono text-xs text-gray-400 mt-1">
                  Total {POOL_STATISTICS.totalCuratedOptions} pilihan pool kurasi dengan pengacakan CSPRNG (WebCrypto).
                </p>
              </div>
              <button
                type="button"
                onClick={handleGeneratePersona}
                className="tactical-btn py-3 px-6 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="size-4" />
                GENERATE PERSONA
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Wilayah / Kota</span>
                <select
                  value={genConfig.regionId}
                  onChange={(e) => setGenConfig({ ...genConfig, regionId: e.target.value })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="random">Acak ({REGION_PROFILES.length} Wilayah)</option>
                  {REGION_PROFILES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Presentasi Gender</span>
                <select
                  value={genConfig.gender}
                  onChange={(e) => setGenConfig({ ...genConfig, gender: e.target.value as PersonaGeneratorConfig["gender"] })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="Acak">Acak (Pria / Wanita)</option>
                  <option value="Pria">Pria</option>
                  <option value="Wanita">Wanita</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Rentang Usia</span>
                <select
                  value={genConfig.ageRange}
                  onChange={(e) => setGenConfig({ ...genConfig, ageRange: e.target.value as PersonaGeneratorConfig["ageRange"] })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="19-24">19 - 24 Tahun</option>
                  <option value="25-32">25 - 32 Tahun</option>
                  <option value="33-42">33 - 42 Tahun</option>
                  <option value="43-55">43 - 55 Tahun</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Pola Username</span>
                <select
                  value={genConfig.usernameStyle}
                  onChange={(e) =>
                    setGenConfig({ ...genConfig, usernameStyle: e.target.value as PersonaGeneratorConfig["usernameStyle"] })
                  }
                  className="tactical-input py-2.5 text-xs"
                >
                  {USERNAME_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 sm:col-span-2">
                <span className="text-gray-300 text-[11px] uppercase block">Profesi / Arketipe</span>
                <select
                  value={genConfig.professionId}
                  onChange={(e) => setGenConfig({ ...genConfig, professionId: e.target.value })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="random">Acak ({PROFESSIONS.length} Profesi)</option>
                  {PROFESSIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Minat Utama</span>
                <select
                  value={genConfig.pinnedInterest || "random"}
                  onChange={(e) => setGenConfig({ ...genConfig, pinnedInterest: e.target.value })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="random">Acak ({INTERESTS.length} Minat)</option>
                  {INTERESTS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-gray-300 text-[11px] uppercase block">Gaya Penulisan</span>
                <select
                  value={genConfig.toneId}
                  onChange={(e) => setGenConfig({ ...genConfig, toneId: e.target.value })}
                  className="tactical-input py-2.5 text-xs"
                >
                  <option value="random">Acak ({COMMUNICATION_TONES.length} Gaya)</option>
                  {COMMUNICATION_TONES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Generated Persona Dossier */}
          <motion.div
            key={activePersona.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="tactical-card p-6 md:p-8 space-y-6"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyber-border pb-5">
              <div>
                <div className="flex items-center gap-3 font-mono text-xs text-cyber-red">
                  <span>{activePersona.codename}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activePersona.gender}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activePersona.age} Tahun ({activePersona.birthDate})</span>
                </div>
                <h3 className="text-2xl md:text-3xl font-bold text-white mt-1">{activePersona.fullName}</h3>
                <p className="font-mono text-xs text-gray-400 mt-1">
                  {activePersona.profession} · {activePersona.workplaceContext}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSendPersonaToBurner}
                  className="min-h-[40px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-cyber-red font-mono text-xs uppercase flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Mail className="size-4" />
                  Buat Burner Email
                </button>
                <button
                  type="button"
                  onClick={handleSaveActiveToVault}
                  className="min-h-[40px] px-4 py-2 bg-cyber-red text-black font-bold hover:bg-white font-mono text-xs uppercase flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <KeyRound className="size-4" />
                  Simpan ke Vault
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 font-mono text-xs">
              {/* Lingkungan & Locale */}
              <div className="bg-black/60 border border-cyber-border p-4 space-y-3">
                <div className="text-cyber-red uppercase tracking-wider font-bold">
                  Parameter Lingkungan &amp; Konsistensi Lokasi
                </div>
                <div className="space-y-2 text-gray-300">
                  <div className="flex justify-between gap-4 border-b border-cyber-border/50 pb-1.5">
                    <span className="text-gray-400">Domisili / Kode Pos</span>
                    <span className="text-right text-white">{activePersona.city}, {activePersona.country} ({activePersona.postalArea})</span>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-cyber-border/50 pb-1.5">
                    <span className="text-gray-400">Timezone / Offset</span>
                    <span className="text-right text-white">{activePersona.timezone} ({activePersona.utcOffset})</span>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-cyber-border/50 pb-1.5">
                    <span className="text-gray-400">Jam Aktif Wajar</span>
                    <span className="text-right text-white">{activePersona.activeWindow}</span>
                  </div>
                  <div className="flex justify-between gap-4 border-b border-cyber-border/50 pb-1.5">
                    <span className="text-gray-400">Locale / Keyboard</span>
                    <span className="text-right text-white">{activePersona.locale} · {activePersona.keyboardLayout}</span>
                  </div>
                  <div className="pt-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-400">Rekomendasi User-Agent</span>
                      <button
                        type="button"
                        onClick={() => void copyText("ua", activePersona.suggestedUserAgent)}
                        className="min-h-[32px] px-2.5 py-1 text-cyber-red hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === "ua" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                        Salin
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-400 break-all bg-black p-2 border border-cyber-border/60">
                      {activePersona.suggestedUserAgent}
                    </p>
                  </div>
                </div>
              </div>

              {/* Bio, Minat & Backstory */}
              <div className="bg-black/60 border border-cyber-border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-cyber-red uppercase tracking-wider font-bold">Bio &amp; Latar Belakang</span>
                  <button
                    type="button"
                    onClick={() => void copyText("bio", activePersona.bio)}
                    className="min-h-[32px] px-2.5 py-1 text-cyber-red hover:text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === "bio" ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    Salin Bio
                  </button>
                </div>

                <div className="bg-black border border-cyber-border/70 p-3 text-white leading-relaxed">
                  {activePersona.bio}
                </div>

                <div className="space-y-1">
                  <div className="text-gray-500">Minat Konsisten:</div>
                  <div className="text-gray-200">{activePersona.interests.join(" · ")}</div>
                </div>

                <div className="space-y-1">
                  <div className="text-gray-500">Gaya Komunikasi:</div>
                  <div className="text-gray-300">{activePersona.toneStyle}</div>
                </div>

                <div className="space-y-1">
                  <div className="text-gray-500">Catatan Backstory:</div>
                  <p className="text-gray-400 leading-relaxed">{activePersona.backstoryNote}</p>
                </div>
              </div>
            </div>

            {/* Username Handle Candidates + Live Collision Check */}
            <div className="bg-black/60 border border-cyber-border p-4 space-y-4 font-mono text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-cyber-red uppercase tracking-wider font-bold">
                  8 Kandidat Handle Penyamaran (Klik Cek untuk Anti-Collision)
                </span>
                <span className="text-[11px] text-gray-500">
                  Pastikan handle belum dipakai akun asli target atau persona lain
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {activePersona.usernameCandidates.map((handle) => (
                  <div
                    key={handle}
                    className="flex items-center justify-between gap-2 bg-black border border-cyber-border px-3 py-2"
                  >
                    <span className="text-white truncate">{handle}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void copyText(`h-${handle}`, handle)}
                        className="min-h-[34px] min-w-[34px] p-1.5 text-gray-300 hover:text-white flex items-center justify-center cursor-pointer"
                        title="Salin handle"
                        aria-label={`Salin handle ${handle}`}
                      >
                        {copiedKey === `h-${handle}` ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCheckHandleCollision(handle)}
                        className="min-h-[34px] px-2.5 py-1 border border-cyber-border text-[11px] text-cyber-red hover:bg-cyber-red hover:text-black transition-colors flex items-center gap-1 cursor-pointer"
                        title="Cek bentrok username di internet"
                      >
                        <Search className="size-3" />
                        Cek
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {collisionCheck && (
                <div className="border border-cyber-border bg-black p-3.5 space-y-2">
                  {collisionCheck.loading ? (
                    <div className="flex items-center gap-2 text-gray-300">
                      <Loader2 className="size-4 animate-spin text-cyber-red" />
                      Memeriksa potensi bentrokan handle "{collisionCheck.handle}" di platform inti...
                    </div>
                  ) : collisionCheck.error ? (
                    <div className="text-red-400">{collisionCheck.error}</div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-white font-bold tabular-nums">
                          Hasil Anti-Collision "{collisionCheck.handle}": {collisionCheck.foundCount} ditemukan aktif · {collisionCheck.blockedCount} login wall
                        </span>
                        <span
                          className={
                            (collisionCheck.foundCount || 0) === 0 ? "text-emerald-400" : "text-yellow-400"
                          }
                        >
                          {(collisionCheck.foundCount || 0) === 0
                            ? "BERSIH — Aman Dipakai"
                            : "ADA BENTROKAN — Pertimbangkan Varian Lain"}
                        </span>
                      </div>
                      {collisionCheck.matchedPlatforms && collisionCheck.matchedPlatforms.length > 0 && (
                        <div className="text-gray-300">
                          Terdeteksi aktif di: {collisionCheck.matchedPlatforms.join(", ")}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* ==================== SECTION 2: BURNER EMAIL LIVE ==================== */}
      {section === "burner" && (
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="tactical-card p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cyber-border pb-4">
              <div>
                <h3 className="text-lg font-bold text-white uppercase tracking-wider">
                  Burner Email &amp; Live Inbox (Mail.tm API)
                </h3>
                <p className="font-mono text-xs text-gray-400 mt-1">
                  Alamat email sementara nyata yang terisolasi untuk registrasi &amp; penerimaan OTP verifikasi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleLoadDomains()}
                disabled={domainsLoading}
                className="px-3.5 py-2 border border-cyber-border bg-black text-gray-300 hover:border-cyber-red hover:text-cyber-red font-mono text-xs uppercase flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {domainsLoading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                Muat Domain
              </button>
            </div>

            {!burnerSession ? (
              <form onSubmit={handleCreateMailbox} className="space-y-4 font-mono text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <label className="space-y-1.5">
                    <span className="text-gray-300 text-[11px] uppercase block">Nama Lokal Email</span>
                    <input
                      type="text"
                      value={localPartInput}
                      onChange={(e) => setLocalPartInput(e.target.value)}
                      placeholder="contoh: raka.pratama842"
                      className="tactical-input py-3 text-xs"
                    />
                  </label>

                  <label className="space-y-1.5">
                    <span className="text-gray-300 text-[11px] uppercase block">Domain Aktif (Mail.tm / Mail.gw)</span>
                    <select
                      value={selectedDomain}
                      onChange={(e) => setSelectedDomain(e.target.value)}
                      className="tactical-input py-3 text-xs"
                    >
                      {!Array.isArray(domains) || domains.length === 0 ? (
                        <option value="">
                          {domainsLoading ? "Memuat domain aktif..." : "Domain belum termuat — klik Muat Domain"}
                        </option>
                      ) : (
                        domains.map((d) => (
                          <option key={d.id} value={d.domain}>
                            @{d.domain} ({d.provider || "mail.tm"})
                          </option>
                        ))
                      )}
                    </select>
                  </label>

                  <label className="space-y-1.5">
                    <span className="text-gray-300 text-[11px] uppercase block">Password Mailbox</span>
                    <input
                      type="text"
                      value={mailboxPasswordInput}
                      onChange={(e) => setMailboxPasswordInput(e.target.value)}
                      className="tactical-input py-3 text-xs"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <span className="text-gray-400">
                    Akan ditautkan otomatis ke persona aktif: <strong className="text-white">{activePersona.codename}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={burnerBusy || domains.length === 0}
                    className="tactical-btn py-3 px-6 whitespace-nowrap cursor-pointer"
                  >
                    {burnerBusy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
                    AKTIFKAN BURNER MAILBOX
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-5 font-mono text-xs">
                {/* Active Mailbox Bar */}
                <div className="bg-black border border-cyber-red/40 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] text-cyber-red uppercase font-semibold">Mailbox Burner Aktif</div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-white break-all">{burnerSession.address}</span>
                      <button
                        type="button"
                        onClick={() => void copyText("burner-addr", burnerSession.address)}
                        className="min-h-[34px] px-2.5 py-1 border border-cyber-border text-gray-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKey === "burner-addr" ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                        Salin Email
                      </button>
                    </div>
                    <div className="text-[11px] text-gray-400">
                      Provider: {burnerSession.provider || "mail.tm"} · Password sesi: {burnerSession.password} · Tertaut ke {activePersona.codename}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAutoPoll((v) => !v)}
                      className={`min-h-[38px] px-3.5 py-2 border text-[11px] uppercase cursor-pointer tabular-nums ${
                        autoPoll
                          ? "border-emerald-500/40 text-emerald-300 bg-emerald-950/20"
                          : "border-cyber-border text-gray-300 bg-black"
                      }`}
                    >
                      Auto-Sync: {autoPoll ? "ON (8s)" : "OFF"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void refreshInbox(false)}
                      disabled={inboxLoading}
                      className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red flex items-center gap-1.5 cursor-pointer"
                    >
                      {inboxLoading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                      Cek Inbox
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBurnCurrentMailbox()}
                      disabled={burnerBusy}
                      className="min-h-[38px] px-3.5 py-2 border border-red-500/50 bg-red-950/40 text-red-300 hover:bg-red-600 hover:text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flame className="size-3.5" />
                      Hanguskan
                    </button>
                  </div>
                </div>

                {/* Inbox Split View */}
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
                  <div className="lg:col-span-2 bg-black/70 border border-cyber-border p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-cyber-border pb-2">
                      <span className="text-white font-bold flex items-center gap-2 tabular-nums">
                        <Inbox className="size-4 text-cyber-red" />
                        Kotak Masuk ({messages.length})
                      </span>
                    </div>

                    {!Array.isArray(messages) || messages.length === 0 ? (
                      <div className="py-10 text-center text-gray-400 space-y-2">
                        <p>Belum ada pesan masuk.</p>
                        <p className="text-[11px]">Gunakan alamat di atas untuk registrasi; inbox otomatis mengecek setiap 8 detik.</p>
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-96 overflow-y-auto">
                        {messages.map((msg) => (
                          <button
                            key={msg.id}
                            type="button"
                            onClick={() => void handleOpenMessage(msg.id)}
                            className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                              selectedMessage?.id === msg.id
                                ? "border-cyber-red bg-cyber-red/10"
                                : "border-cyber-border bg-black hover:border-gray-600"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white font-bold truncate">{msg.fromName}</span>
                              {!msg.seen && <span className="text-[11px] text-cyber-red font-bold">BARU</span>}
                            </div>
                            <div className="text-gray-200 truncate mt-1">{msg.subject}</div>
                            <div className="text-gray-400 truncate text-[11px] mt-0.5">{msg.intro}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-3 bg-black/70 border border-cyber-border p-4 space-y-4">
                    {messageDetailLoading ? (
                      <div className="py-14 flex items-center justify-center gap-2 text-gray-400">
                        <Loader2 className="size-5 animate-spin text-cyber-red" />
                        Memuat isi pesan...
                      </div>
                    ) : !selectedMessage ? (
                      <div className="py-14 text-center text-gray-500">
                        Pilih pesan dari daftar kotak masuk untuk membaca isi &amp; mengekstrak kode OTP.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="border-b border-cyber-border pb-3 space-y-1">
                          <h4 className="text-base font-bold text-white">{selectedMessage.subject}</h4>
                          <div className="text-gray-400 text-[11px]">
                            Dari: {selectedMessage.fromName} &lt;{selectedMessage.fromAddress}&gt;
                          </div>
                          <div className="text-gray-500 text-[11px]">
                            Diterima: {selectedMessage.createdAt ? new Date(selectedMessage.createdAt).toLocaleString("id-ID") : "-"}
                          </div>
                        </div>

                        {selectedMessage.detectedCodes.length > 0 && (
                          <div className="bg-cyber-red/10 border border-cyber-red/40 p-3 space-y-2">
                            <div className="text-[11px] text-cyber-red font-bold uppercase">
                              Deteksi Kode Verifikasi / OTP
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {selectedMessage.detectedCodes.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => void copyText(`otp-${code}`, code)}
                                  className="min-h-[36px] px-3 py-1.5 bg-black border border-cyber-red text-white font-bold tracking-widest flex items-center gap-2 hover:bg-cyber-red hover:text-black transition-colors cursor-pointer"
                                >
                                  {code}
                                  {copiedKey === `otp-${code}` ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <pre className="whitespace-pre-wrap break-words font-mono text-xs text-gray-200 bg-black border border-cyber-border p-4 max-h-80 overflow-y-auto leading-relaxed">
                          {selectedMessage.text}
                        </pre>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION 3: VAULT & TOTP 2FA ==================== */}
      {section === "vault" && (
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Password Generator */}
            <div className="tactical-card p-6 space-y-5 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                <h3 className="text-base font-bold text-white uppercase tracking-wider">
                  Generator Password CSPRNG
                </h3>
                <span className="text-cyber-red tabular-nums">{generatedPw.entropyBits} bit entropi</span>
              </div>

              <div className="bg-black border border-cyber-border p-3.5 flex items-center justify-between gap-3">
                <span className="text-sm text-white break-all select-all">{generatedPw.value}</span>
                <button
                  type="button"
                  onClick={() => void copyText("gen-pw", generatedPw.value)}
                  className="min-h-[36px] min-w-[36px] p-2 border border-cyber-border text-gray-300 hover:text-white shrink-0 inline-flex items-center justify-center cursor-pointer"
                  title="Salin password"
                  aria-label="Salin password"
                >
                  {copiedKey === "gen-pw" ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextOpts: PasswordGenOptions = { ...pwOpts, mode: "characters" };
                    setPwOpts(nextOpts);
                    setGeneratedPw(generateVaultPassword(nextOpts));
                  }}
                  className={`min-h-[38px] flex-1 py-2 border uppercase cursor-pointer ${
                    pwOpts.mode === "characters"
                      ? "bg-cyber-red text-black border-cyber-red font-bold"
                      : "bg-black text-gray-300 border-cyber-border"
                  }`}
                >
                  Karakter Kompleks
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextOpts: PasswordGenOptions = { ...pwOpts, mode: "passphrase" };
                    setPwOpts(nextOpts);
                    setGeneratedPw(generateVaultPassword(nextOpts));
                  }}
                  className={`min-h-[38px] flex-1 py-2 border uppercase cursor-pointer ${
                    pwOpts.mode === "passphrase"
                      ? "bg-cyber-red text-black border-cyber-red font-bold"
                      : "bg-black text-gray-300 border-cyber-border"
                  }`}
                >
                  Passphrase Kata
                </button>
              </div>

              {pwOpts.mode === "characters" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-gray-400">Panjang: {pwOpts.length} karakter</span>
                    <input
                      type="range"
                      min={12}
                      max={48}
                      value={pwOpts.length}
                      onChange={(e) => {
                        const nextOpts = { ...pwOpts, length: Number(e.target.value) };
                        setPwOpts(nextOpts);
                        setGeneratedPw(generateVaultPassword(nextOpts));
                      }}
                      className="w-40 accent-red-500"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: "uppercase", label: "Huruf Besar (A-Z)" },
                      { key: "lowercase", label: "Huruf Kecil (a-z)" },
                      { key: "digits", label: "Angka (2-9)" },
                      { key: "symbols", label: "Simbol (!@#)" }
                    ].map((opt) => (
                      <label key={opt.key} className="flex items-center gap-2 bg-black/60 border border-cyber-border p-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(pwOpts[opt.key as keyof PasswordGenOptions])}
                          onChange={() => {
                            const nextOpts = {
                              ...pwOpts,
                              [opt.key]: !pwOpts[opt.key as keyof PasswordGenOptions]
                            };
                            setPwOpts(nextOpts);
                            setGeneratedPw(generateVaultPassword(nextOpts));
                          }}
                          className="accent-red-500"
                        />
                        <span className="text-gray-300">{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-gray-400">Jumlah Kata: {pwOpts.wordCount} kata + angka</span>
                  <input
                    type="range"
                    min={3}
                    max={8}
                    value={pwOpts.wordCount}
                    onChange={(e) => {
                      const nextOpts = { ...pwOpts, wordCount: Number(e.target.value) };
                      setPwOpts(nextOpts);
                      setGeneratedPw(generateVaultPassword(nextOpts));
                    }}
                    className="w-40 accent-red-500"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRegeneratePassword}
                  className="min-h-[40px] px-4 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red flex items-center gap-2 uppercase cursor-pointer"
                >
                  <RefreshCw className="size-3.5" /> Acak Ulang
                </button>
                <button
                  type="button"
                  onClick={handleApplyPasswordToPersona}
                  className="min-h-[40px] px-4 py-2 bg-cyber-red text-black font-bold hover:bg-white flex items-center gap-2 uppercase cursor-pointer"
                >
                  <KeyRound className="size-3.5" /> Simpan ke {activePersona.codename}
                </button>
              </div>
            </div>

            {/* Live RFC 6238 TOTP Authenticator */}
            <div className="tactical-card p-6 space-y-5 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                <h3 className="text-base font-bold text-white uppercase tracking-wider">
                  Authenticator TOTP 2FA (RFC 6238)
                </h3>
                <span className="flex items-center gap-1.5 text-cyber-red tabular-nums">
                  <Timer className="size-3.5" /> {totpLive.remainingSeconds}s
                </span>
              </div>

              <div className="bg-black border border-cyber-border p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] text-gray-400 uppercase">
                    {totpLive.issuer || totpLive.label || "Kode 2FA Saat Ini"}
                  </div>
                  <div className="text-3xl font-bold tracking-[0.25em] text-white tabular-nums mt-1">
                    {totpLive.code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("totp-code", totpLive.code)}
                  disabled={Boolean(totpLive.error)}
                  className="min-h-[38px] px-3.5 py-2 border border-cyber-border text-gray-200 hover:border-cyber-red hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === "totp-code" ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                  Salin
                </button>
              </div>

              <div className="w-full h-1.5 bg-black border border-cyber-border overflow-hidden">
                <div
                  className="h-full bg-cyber-red transition-all duration-500"
                  style={{ width: `${Math.round((totpLive.remainingSeconds / totpLive.period) * 100)}%` }}
                />
              </div>

              <label className="space-y-1.5 block">
                <span className="text-gray-300 text-[11px] uppercase block">
                  Secret Base32 atau URI otpauth://totp/...
                </span>
                <input
                  type="text"
                  value={totpInput}
                  onChange={(e) => setTotpInput(e.target.value)}
                  placeholder="Contoh: JBSWY3DPEHPK3PXP atau otpauth://..."
                  className="tactical-input py-3 text-xs"
                />
              </label>

              {totpLive.error && <p className="text-red-400 text-[11px]">{totpLive.error}</p>}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTotpInput(generateRandomBase32(16))}
                  className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red flex items-center gap-2 uppercase cursor-pointer"
                >
                  <RefreshCw className="size-3.5" /> Buat Secret Uji
                </button>
                <button
                  type="button"
                  onClick={handleApplyTotpToPersona}
                  className="min-h-[38px] px-4 py-2 bg-cyber-red text-black font-bold hover:bg-white flex items-center gap-2 uppercase cursor-pointer"
                >
                  <ShieldCheck className="size-3.5" /> Tautkan ke {activePersona.codename}
                </button>
              </div>
            </div>
          </div>

          {/* Compartmentalized Vault Export / Import & Stored Personas */}
          <div className="tactical-card p-6 space-y-5 font-mono text-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyber-border pb-4">
              <div>
                <h3 className="text-base font-bold text-white uppercase tracking-wider">
                  Compartmentalized Persona Vault (AES-256-GCM + PBKDF2)
                </h3>
                <p className="text-gray-400 mt-1">
                  Data disimpan hanya di RAM sesi dan diekspor sebagai berkas terenkripsi <code className="text-white">.jstvault.json</code>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={masterPassphrase}
                  onChange={(e) => setMasterPassphrase(e.target.value)}
                  placeholder="Master Passphrase (min. 6)"
                  className="min-h-[38px] bg-black border border-cyber-border px-3 py-2 text-xs text-white focus:border-cyber-red focus:outline-none w-52"
                />
                <button
                  type="button"
                  onClick={() => void handleExportEncryptedVault()}
                  disabled={vaultBusy}
                  className="min-h-[38px] px-3.5 py-2 bg-cyber-red text-black font-bold hover:bg-white flex items-center gap-1.5 uppercase cursor-pointer"
                >
                  <Download className="size-3.5" /> Ekspor Vault
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={vaultBusy}
                  className="min-h-[38px] px-3.5 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red flex items-center gap-1.5 uppercase cursor-pointer"
                >
                  <Upload className="size-3.5" /> Buka Vault
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.jstvault.json"
                  onChange={handleImportEncryptedVault}
                  className="hidden"
                />
              </div>
            </div>

            {vaultPersonas.length === 0 ? (
              <div className="py-10 text-center text-gray-400 space-y-2">
                <Lock className="size-8 mx-auto text-gray-500" />
                <p>Belum ada persona yang disimpan ke Vault RAM sesi ini.</p>
                <p className="text-[11px]">
                  Klik &quot;Simpan ke Vault&quot; di tab Generator atau buka berkas <code className="text-gray-200">.jstvault.json</code> menggunakan Master Passphrase.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {vaultPersonas.map((vp) => {
                  const revealed = Boolean(revealedIds[vp.id]);
                  const isActive = vp.id === activePersona.id;
                  return (
                    <div
                      key={vp.id}
                      className={`border p-4 space-y-3 ${
                        isActive ? "border-cyber-red bg-cyber-red/5" : "border-cyber-border bg-black/70"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-cyber-red font-bold">{vp.codename}</span>
                            <span className="text-white font-bold">{vp.fullName}</span>
                            {isActive && <span className="text-[11px] text-emerald-400">[AKTIF]</span>}
                          </div>
                          <div className="text-gray-400 text-[11px] mt-0.5">
                            {vp.city} ({vp.timezone}) · Handle utama: {vp.usernameCandidates[0]}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActivePersona(vp)}
                            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red flex items-center gap-1 cursor-pointer"
                          >
                            <Unlock className="size-3.5" /> Pilih
                          </button>
                          <button
                            type="button"
                            onClick={() => setRevealedIds((r) => ({ ...r, [vp.id]: !r[vp.id] }))}
                            className="min-h-[36px] px-3 py-1.5 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red flex items-center gap-1 cursor-pointer"
                          >
                            {revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                            {revealed ? "Tutup Rahasia" : "Lihat Kredensial"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setVaultPersonas((prev) => prev.filter((item) => item.id !== vp.id))}
                            className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 border border-red-500/40 text-red-400 hover:bg-red-600 hover:text-white flex items-center justify-center cursor-pointer"
                            title="Hapus dari Vault"
                            aria-label={`Hapus ${vp.codename} dari Vault`}
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>

                      {revealed && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-t border-cyber-border pt-3 text-[11px]">
                          <div className="bg-black border border-cyber-border p-2.5">
                            <div className="text-gray-400">Burner Email</div>
                            <div className="text-white break-all mt-0.5">{vp.burnerEmail || "Belum ditautkan"}</div>
                          </div>
                          <div className="bg-black border border-cyber-border p-2.5">
                            <div className="text-gray-400">Vault Password</div>
                            <div className="text-white break-all mt-0.5">{vp.vaultPassword || "Belum dibuat"}</div>
                          </div>
                          <div className="bg-black border border-cyber-border p-2.5">
                            <div className="text-gray-400">TOTP Secret</div>
                            <div className="text-white break-all mt-0.5">{vp.totpSecret || "Belum ditautkan"}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SECTION 4: OPSEC ISOLATION CHECKLIST ==================== */}
      {section === "opsec" && (
        <div className="max-w-6xl mx-auto space-y-6 font-mono text-xs">
          {/* Active Persona Switcher & Progress */}
          <div className="tactical-card p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-cyber-border pb-4">
              <div>
                <div className="text-[11px] text-cyber-red uppercase font-semibold">Audit Kompartementalisasi Persona</div>
                <h3 className="text-xl font-bold text-white mt-0.5">
                  {activePersona.codename} — {activePersona.fullName}
                </h3>
                <p className="text-gray-400 mt-1">
                  {activePersona.city} · {activePersona.timezone} · Jendela Aktif: {activePersona.activeWindow}
                </p>
              </div>

              <div className="bg-black border border-cyber-border px-4 py-3 min-w-52">
                <div className="flex justify-between text-[11px]">
                  <span className="text-gray-400">Kepatuhan Isolasi</span>
                  <span className="text-white font-bold tabular-nums">
                    {checklistCompletion.done}/{checklistCompletion.total} ({checklistCompletion.percent}%)
                  </span>
                </div>
                <div className="w-full h-1.5 bg-neutral-900 mt-2 overflow-hidden">
                  <div
                    className="h-full bg-cyber-red transition-all duration-300"
                    style={{ width: `${checklistCompletion.percent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Platform Compartmentalization */}
            <div className="space-y-3">
              <div className="text-white font-bold uppercase tracking-wider">
                Alokasi Platform Khusus Persona Ini (Anti Cross-Contamination)
              </div>
              <div className="flex flex-wrap gap-2">
                {PLATFORM_PRESETS.map((plat) => {
                  const selected = activePersona.assignedPlatforms.includes(plat);
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => handleToggleAssignedPlatform(plat)}
                      className={`min-h-[36px] px-3 py-1.5 border transition-colors cursor-pointer ${
                        selected
                          ? "bg-cyber-red text-black border-cyber-red font-bold"
                          : "bg-black text-gray-300 border-cyber-border hover:text-white hover:border-gray-500"
                      }`}
                    >
                      {plat}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={customPlatformInput}
                  onChange={(e) => setCustomPlatformInput(e.target.value)}
                  placeholder="Tambah forum/platform spesifik..."
                  className="tactical-input py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    handleToggleAssignedPlatform(customPlatformInput);
                    setCustomPlatformInput("");
                  }}
                  className="min-h-[38px] px-4 py-2 border border-cyber-border bg-black text-white hover:border-cyber-red flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="size-3.5" /> Tambah
                </button>
              </div>

              {platformOverlaps.length > 0 && (
                <div className="bg-yellow-950/30 border border-yellow-500/50 p-3 text-yellow-300 flex items-start gap-2.5">
                  <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Peringatan Overlap Platform Antar-Persona:</div>
                    <div className="text-[11px] mt-0.5">
                      {platformOverlaps
                        .map((o) => `${o.platform} juga dipakai oleh ${o.otherCodename}`)
                        .join(" · ")}
                      . Pastikan tidak terjadi interaksi langsung antar-persona di platform tersebut.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 12-Point Operational Discipline Checklist */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {OPSEC_CHECKLIST_ITEMS.map((item) => {
              const checked = activePersona.opsecChecklist[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleToggleChecklistItem(item.key)}
                  className={`text-left p-5 border transition-colors flex items-start gap-3.5 cursor-pointer ${
                    checked
                      ? "bg-cyber-red/5 border-cyber-red/60"
                      : "bg-cyber-card/70 border-cyber-border hover:border-gray-600"
                  }`}
                >
                  <div
                    className={`size-5 mt-0.5 border shrink-0 flex items-center justify-center ${
                      checked ? "bg-cyber-red border-cyber-red text-black" : "border-gray-600 bg-black"
                    }`}
                  >
                    {checked && <Check className="size-3.5 stroke-[3]" />}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-cyber-red uppercase font-semibold">{item.phase}</span>
                    </div>
                    <div className="text-white font-bold leading-snug">{item.label}</div>
                    <p className="text-[11px] text-gray-300 leading-relaxed">{item.hint}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
