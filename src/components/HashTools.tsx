import React, { useState, useEffect } from "react";
import CryptoJS from "crypto-js";
import {
  Hash,
  KeyRound,
  Copy,
  Check,
  Download,
  SearchCode,
  ShieldCheck,
  AlertTriangle,
  Database,
  Loader2,
  ShieldAlert
} from "lucide-react";
import { motion } from "motion/react";
import { downloadExportFile } from "../services/osintService";
import { copyToClipboard } from "../utils/clipboard";
import { loadPasswordAuditList } from "../services/offlineDbLoader";

interface HashMatch {
  algorithm: string;
  bits: string;
  confidence: "TINGGI" | "SEDANG";
  details: string;
  auditSupportedAlgo?: "MD5" | "SHA1" | "SHA256" | "SHA512";
}

interface JwtDecoded {
  header: Record<string, any>;
  payload: Record<string, any>;
  signaturePresent: boolean;
  isExpired: boolean | null;
  expDate: string | null;
  iatDate: string | null;
}

interface PasswordEntropyReport {
  length: number;
  poolSize: number;
  entropyBits: number;
  rating: "KRITIS" | "LEMAH" | "SEDANG" | "KUAT" | "SANGAT KUAT";
  crackTimeFastGpu: string;
  crackTimeKdf: string;
  hasLower: boolean;
  hasUpper: boolean;
  hasDigit: boolean;
  hasSymbol: boolean;
  inTop100k: boolean | null;
}

function decodeBase64Url(str: string): string {
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function tryParseJwt(token: string): JwtDecoded | null {
  const parts = token.trim().split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(decodeBase64Url(parts[0]));
    const payload = JSON.parse(decodeBase64Url(parts[1]));
    if (typeof header !== "object" || header === null || typeof payload !== "object" || payload === null) {
      return null;
    }

    let isExpired: boolean | null = null;
    let expDate: string | null = null;
    let iatDate: string | null = null;

    if (typeof payload.exp === "number") {
      const expMs = payload.exp * 1000;
      isExpired = Date.now() > expMs;
      expDate = new Date(expMs).toLocaleString("id-ID");
    }
    if (typeof payload.iat === "number") {
      iatDate = new Date(payload.iat * 1000).toLocaleString("id-ID");
    }

    return {
      header,
      payload,
      signaturePresent: parts[2].length > 0,
      isExpired,
      expDate,
      iatDate
    };
  } catch {
    return null;
  }
}

function identifyHash(raw: string): { matches: HashMatch[]; jwt: JwtDecoded | null } {
  const val = raw.trim();
  if (!val) return { matches: [], jwt: null };

  const jwt = tryParseJwt(val);
  const matches: HashMatch[] = [];

  if (jwt) {
    matches.push({
      algorithm: "JSON Web Token (JWT)",
      bits: "3 Segmen Base64URL",
      confidence: "TINGGI",
      details: `Algoritma header: ${String(jwt.header.alg || "tidak diketahui")}`
    });
  }

  // Modular crypt, KDF, Cisco, CMS, LDAP, SRI & UUID signatures (50+ patterns)
  if (/^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(val)) {
    const cost = val.slice(4, 6);
    matches.push({
      algorithm: "bcrypt / OpenBSD Blowfish",
      bits: "Modular Crypt (60 chars)",
      confidence: "TINGGI",
      details: `Work factor / cost = ${cost} (2^${cost} iterasi)`
    });
  } else if (/^\$argon2(id|i|d)\$/.test(val)) {
    matches.push({
      algorithm: `Argon2${val.match(/^\$argon2(id|i|d)/)?.[1] || ""}`,
      bits: "Memory-Hard KDF",
      confidence: "TINGGI",
      details: "Password hashing modern berbasis memori (PHC winner)"
    });
  } else if (/^\$y\$/.test(val)) {
    matches.push({ algorithm: "yescrypt ($y$)", bits: "Memory-Hard KDF", confidence: "TINGGI", details: "Format shadow default Debian/Ubuntu modern" });
  } else if (/^\$7\$/.test(val) || /^scrypt\$/.test(val)) {
    matches.push({ algorithm: "scrypt", bits: "Memory-Hard KDF", confidence: "TINGGI", details: "KDF berbasis memori dengan parameter N/r/p" });
  } else if (/^\$1\$[./A-Za-z0-9]{1,8}\$[./A-Za-z0-9]{22}$/.test(val)) {
    matches.push({ algorithm: "MD5-Crypt ($1$)", bits: "128-bit salted", confidence: "TINGGI", details: "Format shadow Unix klasik" });
  } else if (/^\$apr1\$[./A-Za-z0-9]{1,8}\$[./A-Za-z0-9]{22}$/.test(val)) {
    matches.push({ algorithm: "Apache APR1 MD5 ($apr1$)", bits: "128-bit salted", confidence: "TINGGI", details: "Hash autentikasi .htpasswd Apache HTTP Server" });
  } else if (/^\$5\$/.test(val)) {
    matches.push({ algorithm: "SHA-256-Crypt ($5$)", bits: "256-bit salted", confidence: "TINGGI", details: "Format shadow Linux" });
  } else if (/^\$6\$/.test(val)) {
    matches.push({ algorithm: "SHA-512-Crypt ($6$)", bits: "512-bit salted", confidence: "TINGGI", details: "Format shadow Linux modern" });
  } else if (/^\$[PH]\$[./A-Za-z0-9]{31}$/.test(val)) {
    matches.push({ algorithm: "WordPress / phpBB phpass ($P$ / $H$)", bits: "Iterated MD5 salted", confidence: "TINGGI", details: "Portable PHP password hashing framework" });
  } else if (/^\$S\$[./A-Za-z0-9]{52}$/.test(val)) {
    matches.push({ algorithm: "Drupal 7+ ($S$)", bits: "512-bit iterated salted", confidence: "TINGGI", details: "Format hash bawaan Drupal 7" });
  } else if (/^pbkdf2_(sha256|sha1|sha512)\$\d+\$/.test(val) || /^\$pbkdf2-(sha256|sha512)\$/.test(val)) {
    matches.push({ algorithm: "PBKDF2 (Django / Passlib)", bits: "Iterated HMAC KDF", confidence: "TINGGI", details: "Key derivation berbasis HMAC iteratif" });
  } else if (/^\{SSHA\}[A-Za-z0-9+/=]{28,}$/.test(val)) {
    matches.push({ algorithm: "LDAP Salted SHA-1 ({SSHA})", bits: "160-bit + salt", confidence: "TINGGI", details: "Direktori OpenLDAP / Active Directory" });
  } else if (/^\{SHA\}[A-Za-z0-9+/=]{28}$/.test(val)) {
    matches.push({ algorithm: "LDAP SHA-1 ({SHA})", bits: "160-bit Base64", confidence: "TINGGI", details: "Digest SHA-1 berkode Base64" });
  } else if (/^\{MD5\}[A-Za-z0-9+/=]{24}$/.test(val)) {
    matches.push({ algorithm: "LDAP MD5 ({MD5})", bits: "128-bit Base64", confidence: "TINGGI", details: "Digest MD5 berkode Base64" });
  } else if (/^\*?[A-Fa-f0-9]{40}$/.test(val) && val.startsWith("*")) {
    matches.push({ algorithm: "MySQL 4.1+ / MariaDB", bits: "160-bit double SHA-1", confidence: "TINGGI", details: "Hash password MySQL (* + 40 hex)" });
  } else if (/^md5[a-f0-9]{32}$/i.test(val)) {
    matches.push({ algorithm: "PostgreSQL MD5 Auth", bits: "128-bit", confidence: "TINGGI", details: "Prefix 'md5' + 32 hex (md5(password + username))" });
  } else if (/^SCRAM-SHA-256\$\d+:/.test(val)) {
    matches.push({ algorithm: "PostgreSQL / SASL SCRAM-SHA-256", bits: "256-bit", confidence: "TINGGI", details: "Salted Challenge Response Authentication Mechanism" });
  } else if (/^\$4\$[./A-Za-z0-9]{43}$/.test(val)) {
    matches.push({ algorithm: "Cisco IOS Type 4 (PBKDF2-SHA256)", bits: "256-bit", confidence: "TINGGI", details: "Hash secret perangkat jaringan Cisco IOS" });
  } else if (/^\$8\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/.test(val)) {
    matches.push({ algorithm: "Cisco IOS Type 8 (PBKDF2-SHA256)", bits: "256-bit", confidence: "TINGGI", details: "Autentikasi secret Cisco Type 8" });
  } else if (/^\$9\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/.test(val)) {
    matches.push({ algorithm: "Cisco IOS Type 9 (scrypt)", bits: "scrypt", confidence: "TINGGI", details: "Autentikasi secret modern Cisco Type 9" });
  } else if (/^0[0-9A-Fa-f]{4,}$/.test(val) && val.length % 2 === 0 && val.length >= 8 && val.length <= 52) {
    matches.push({ algorithm: "Kandidat Cisco Type 7", bits: "Vigenere reversible", confidence: "SEDANG", details: "Enkripsi Vigenere lemah pada konfigurasi router Cisco" });
  } else if (/^sha(256|384|512)-[A-Za-z0-9+/=]{32,}$/.test(val)) {
    matches.push({ algorithm: "Subresource Integrity (SRI)", bits: "Base64 Digest", confidence: "TINGGI", details: "Checksum integritas skrip/aset web HTML" });
  } else if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-7][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val)) {
    const ver = val[14];
    matches.push({ algorithm: `UUID v${ver}`, bits: "128-bit RFC 4122/9562", confidence: "TINGGI", details: `Unique Identifier versi ${ver}` });
  } else if (/^[./A-Za-z0-9]{13}$/.test(val) && !/^[A-Za-z0-9]+$/.test(val)) {
    matches.push({ algorithm: "Unix DES Crypt", bits: "56-bit salted", confidence: "SEDANG", details: "Format crypt 13 karakter tradisional" });
  }

  if (/^[A-Fa-f0-9]+$/.test(val)) {
    switch (val.length) {
      case 8:
        matches.push({ algorithm: "CRC32 / CRC32B / Adler-32", bits: "32-bit", confidence: "SEDANG", details: "Checksum integritas non-kriptografis (atau FNV-1 32)" });
        break;
      case 16:
        matches.push({ algorithm: "MySQL323 / xxHash64 / Half-MD5 / SipHash", bits: "64-bit", confidence: "SEDANG", details: "Hash 64-bit heksadesimal" });
        break;
      case 24:
        matches.push({ algorithm: "CRC-96 / Tiger-128 (96-bit slice)", bits: "96-bit", confidence: "SEDANG", details: "Digest 96-bit heksadesimal" });
        break;
      case 32:
        matches.push({ algorithm: "MD5", bits: "128-bit", confidence: "TINGGI", details: "Digest MD5 standar (rentan collision & dictionary audit)", auditSupportedAlgo: "MD5" });
        matches.push({ algorithm: "NTLM / LM / MD4", bits: "128-bit", confidence: "SEDANG", details: "Digest autentikasi Windows SAM / Active Directory" });
        matches.push({ algorithm: "RIPEMD-128 / Tiger-128", bits: "128-bit", confidence: "SEDANG", details: "Kandidat digest 128-bit alternatif" });
        break;
      case 40:
        matches.push({ algorithm: "SHA-1", bits: "160-bit", confidence: "TINGGI", details: "Digest SHA-1 / Git commit hash", auditSupportedAlgo: "SHA1" });
        matches.push({ algorithm: "RIPEMD-160 / HAS-160", bits: "160-bit", confidence: "SEDANG", details: "Digunakan di alamat kripto Bitcoin & PKI" });
        matches.push({ algorithm: "MySQL5 (tanpa asterisk)", bits: "160-bit", confidence: "SEDANG", details: "Double SHA-1 MySQL versi 4.1+" });
        break;
      case 48:
        matches.push({ algorithm: "Tiger-192 / Haval-192", bits: "192-bit", confidence: "TINGGI", details: "Digest 192-bit standar Tiger" });
        break;
      case 56:
        matches.push({ algorithm: "SHA-224 / SHA3-224", bits: "224-bit", confidence: "TINGGI", details: "Keluarga SHA-2 / SHA-3 terpotong" });
        matches.push({ algorithm: "Keccak-224 / Haval-224", bits: "224-bit", confidence: "SEDANG", details: "Kandidat digest 224-bit alternatif" });
        break;
      case 64:
        matches.push({ algorithm: "SHA-256", bits: "256-bit", confidence: "TINGGI", details: "Standar integritas file, TLS & blockchain modern", auditSupportedAlgo: "SHA256" });
        matches.push({ algorithm: "SHA3-256 / Keccak-256", bits: "256-bit", confidence: "SEDANG", details: "Keluarga sponge Keccak / Ethereum" });
        matches.push({ algorithm: "BLAKE2s-256 / BLAKE3 / GOST R 34.11-94", bits: "256-bit", confidence: "SEDANG", details: "Digest kecepatan tinggi 256-bit" });
        break;
      case 96:
        matches.push({ algorithm: "SHA-384 / SHA3-384", bits: "384-bit", confidence: "TINGGI", details: "Keluarga SHA-2 / SHA-3 384-bit" });
        break;
      case 128:
        matches.push({ algorithm: "SHA-512", bits: "512-bit", confidence: "TINGGI", details: "Digest SHA-2 512-bit", auditSupportedAlgo: "SHA512" });
        matches.push({ algorithm: "SHA3-512 / Keccak-512", bits: "512-bit", confidence: "SEDANG", details: "Keluarga sponge Keccak 512-bit" });
        matches.push({ algorithm: "Whirlpool / BLAKE2b-512 / Skein-512", bits: "512-bit", confidence: "SEDANG", details: "Digest 512-bit alternatif" });
        break;
      default:
        matches.push({
          algorithm: `Hex String (${val.length} chars)`,
          bits: `${val.length * 4}-bit`,
          confidence: "SEDANG",
          details: "String heksadesimal kustom atau potongan digest"
        });
    }
  } else if (!jwt && matches.length === 0 && /^[A-Za-z0-9+/=_-]{8,}$/.test(val)) {
    matches.push({
      algorithm: "Base64 / Base64URL / Token",
      bits: `${val.length} chars`,
      confidence: "SEDANG",
      details: "Format encoding Base64 atau token aplikasi"
    });
  }

  return { matches, jwt };
}

async function webCryptoDigest(algo: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512", text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof crypto.subtle.digest === "function") {
    const encoded = new TextEncoder().encode(text);
    const buffer = await crypto.subtle.digest(algo, encoded);
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  if (algo === "SHA-1") return CryptoJS.SHA1(text).toString();
  if (algo === "SHA-256") return CryptoJS.SHA256(text).toString();
  if (algo === "SHA-384") return CryptoJS.SHA384(text).toString();
  return CryptoJS.SHA512(text).toString();
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 1) return "< 1 detik";
  if (seconds < 60) return `${Math.round(seconds)} detik`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} menit`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} jam`;
  if (seconds < 31536000) return `${Math.round(seconds / 86400)} hari`;
  const years = seconds / 31536000;
  if (years < 1000) return `${years.toFixed(1)} tahun`;
  if (years < 1_000_000) return `${Math.round(years / 1000)} ribu tahun`;
  if (years < 1_000_000_000) return `${Math.round(years / 1_000_000)} juta tahun`;
  return "> 1 miliar tahun";
}

function analyzePasswordStrength(password: string, dictSet: Set<string> | null): PasswordEntropyReport {
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  let poolSize = 0;
  if (hasLower) poolSize += 26;
  if (hasUpper) poolSize += 26;
  if (hasDigit) poolSize += 10;
  if (hasSymbol) poolSize += 33;
  if (poolSize === 0) poolSize = 1;

  const entropyBits = Math.round(password.length * Math.log2(poolSize) * 10) / 10;
  const inTop100k = dictSet ? dictSet.has(password) : null;

  let rating: PasswordEntropyReport["rating"] = "SEDANG";
  if (inTop100k) rating = "KRITIS";
  else if (entropyBits < 32) rating = "LEMAH";
  else if (entropyBits < 56) rating = "SEDANG";
  else if (entropyBits < 80) rating = "KUAT";
  else rating = "SANGAT KUAT";

  const combinations = Math.pow(poolSize, Math.min(password.length, 40));
  const crackTimeFastGpu = inTop100k ? "Instan (< 0.01 detik — ada di kamus 100k)" : formatDuration(combinations / 1e10);
  const crackTimeKdf = inTop100k ? "Instan (< 0.5 detik — ada di kamus 100k)" : formatDuration(combinations / 1e5);

  return {
    length: password.length,
    poolSize,
    entropyBits,
    rating,
    crackTimeFastGpu,
    crackTimeKdf,
    hasLower,
    hasUpper,
    hasDigit,
    hasSymbol,
    inTop100k
  };
}

export default function HashTools() {
  const [mode, setMode] = useState<"identify" | "generate">("identify");
  const [hashInput, setHashInput] = useState("");
  const [plainInput, setPlainInput] = useState("");
  const [digests, setDigests] = useState<{
    md5: string;
    sha1: string;
    sha256: string;
    sha384: string;
    sha512: string;
    base64: string;
    hex: string;
  } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  // Offline 100k dictionary audit state
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditProgress, setAuditProgress] = useState(0);
  const [auditResult, setAuditResult] = useState<{
    status: "FOUND" | "NOT_FOUND";
    plaintext?: string;
    algo?: string;
    checkedCount: number;
  } | null>(null);

  // Lazy cached Set for instant password-strength check in Generator tab
  const [passwordSet, setPasswordSet] = useState<Set<string> | null>(null);

  const auditRunIdRef = React.useRef(0);

  useEffect(() => {
    if (mode === "generate" && !passwordSet) {
      loadPasswordAuditList().then((list) => {
        if (list) setPasswordSet(new Set(list));
      });
    }
  }, [mode, passwordSet]);

  const analysis = identifyHash(hashInput);
  const auditableAlgo = analysis.matches.find((m) => m.auditSupportedAlgo)?.auditSupportedAlgo;
  const entropyReport = plainInput ? analyzePasswordStrength(plainInput, passwordSet) : null;

  const handleDictionaryAudit = async () => {
    const targetHex = hashInput.trim().toLowerCase();
    if (!targetHex || !auditableAlgo || auditRunning) return;

    const runId = ++auditRunIdRef.current;
    setAuditRunning(true);
    setAuditProgress(0);
    setAuditResult(null);

    try {
      const words = await loadPasswordAuditList();
      if (auditRunIdRef.current !== runId) return;
      if (!words || words.length === 0) {
        setAuditResult({ status: "NOT_FOUND", checkedCount: 0 });
        return;
      }

      const total = words.length;
      const chunkSize = 2500;
      const hashFn =
        auditableAlgo === "MD5"
          ? (s: string) => CryptoJS.MD5(s).toString()
          : auditableAlgo === "SHA1"
          ? (s: string) => CryptoJS.SHA1(s).toString()
          : auditableAlgo === "SHA256"
          ? (s: string) => CryptoJS.SHA256(s).toString()
          : (s: string) => CryptoJS.SHA512(s).toString();

      for (let i = 0; i < total; i += chunkSize) {
        if (auditRunIdRef.current !== runId) return;
        const end = Math.min(total, i + chunkSize);
        for (let j = i; j < end; j++) {
          const word = words[j];
          if (hashFn(word) === targetHex) {
            if (auditRunIdRef.current !== runId) return;
            setAuditResult({
              status: "FOUND",
              plaintext: word,
              algo: auditableAlgo,
              checkedCount: j + 1
            });
            setAuditProgress(100);
            setAuditRunning(false);
            return;
          }
        }
        if (auditRunIdRef.current !== runId) return;
        setAuditProgress(Math.round((end / total) * 100));
        await new Promise((r) => setTimeout(r, 0));
      }

      if (auditRunIdRef.current !== runId) return;
      setAuditResult({
        status: "NOT_FOUND",
        algo: auditableAlgo,
        checkedCount: total
      });
    } finally {
      if (auditRunIdRef.current === runId) {
        setAuditRunning(false);
      }
    }
  };

  const handleGenerate = async (text: string) => {
    setPlainInput(text);
    if (!text) {
      setDigests(null);
      return;
    }

    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    const [sha1, sha256, sha384, sha512] = await Promise.all([
      webCryptoDigest("SHA-1", text),
      webCryptoDigest("SHA-256", text),
      webCryptoDigest("SHA-384", text),
      webCryptoDigest("SHA-512", text)
    ]);

    setDigests({
      md5: CryptoJS.MD5(text).toString(),
      sha1,
      sha256,
      sha384,
      sha512,
      base64,
      hex
    });
  };

  const copyValue = async (key: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    }
  };

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="text-center">
        <h2 className="text-2xl sm:text-4xl font-sans uppercase tracking-[0.2em] sm:tracking-[0.25em] text-white">
          Hash &amp; Token Lab
        </h2>
        <p className="text-xs text-gray-400 mt-2 font-mono uppercase tracking-widest">
          50+ Signature Identifier, Offline 100k Password Audit, JWT Inspector &amp; Entropy Analyzer
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="max-w-xl mx-auto grid grid-cols-2 border border-cyber-border bg-black/50 p-1 font-mono text-xs">
        <button
          type="button"
          onClick={() => setMode("identify")}
          className={`min-h-[42px] py-2.5 uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === "identify" ? "bg-cyber-red text-black font-bold" : "text-gray-300 hover:text-white"
          }`}
        >
          <SearchCode className="size-4" /> IDENTIFIKASI &amp; AUDIT
        </button>
        <button
          type="button"
          onClick={() => {
            auditRunIdRef.current++;
            setAuditRunning(false);
            setMode("generate");
          }}
          className={`min-h-[42px] py-2.5 uppercase tracking-widest flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            mode === "generate" ? "bg-cyber-red text-black font-bold" : "text-gray-300 hover:text-white"
          }`}
        >
          <KeyRound className="size-4" /> GENERATOR &amp; ENTROPI
        </button>
      </div>

      {mode === "identify" ? (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="tactical-card p-5 sm:p-6 space-y-4">
            <label className="text-[11px] font-mono text-gray-300 uppercase tracking-widest flex items-center justify-between tabular-nums">
              <span>TEMPEL HASH (MD5/SHA/BCRYPT/ARGON2/CISCO/LDAP) ATAU JWT</span>
              <span className="text-gray-400">{hashInput.trim().length} KARAKTER</span>
            </label>
            <textarea
              rows={3}
              value={hashInput}
              onChange={(e) => {
                auditRunIdRef.current++;
                setAuditRunning(false);
                setAuditProgress(0);
                setHashInput(e.target.value);
                setAuditResult(null);
              }}
              placeholder="Contoh: 5d41402abc4b2a76b9719d911017c592 atau eyJhbGciOiJIUzI1NiIs..."
              className="w-full bg-black/60 border border-cyber-border p-4 font-mono text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-cyber-red transition-colors"
            />

            {auditableAlgo && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="font-mono text-[11px] text-gray-400">
                  Hash {auditableAlgo} terdeteksi — uji kekuatan terhadap 100.005 kamus password offline:
                </span>
                <button
                  type="button"
                  onClick={handleDictionaryAudit}
                  disabled={auditRunning}
                  className="min-h-[40px] px-4 py-2 bg-amber-500/15 border border-amber-500/50 hover:bg-amber-500 hover:text-black text-amber-300 font-mono text-[11px] uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {auditRunning ? <Loader2 className="size-3.5 animate-spin" /> : <Database className="size-3.5" />}
                  {auditRunning ? `AUDIT KAMUS (${auditProgress}%)` : "AUDIT KAMUS OFFLINE (100K)"}
                </button>
              </div>
            )}

            {auditResult && (
              <div
                className={`p-4 border font-mono text-xs flex flex-wrap items-center justify-between gap-3 ${
                  auditResult.status === "FOUND"
                    ? "border-red-500/50 bg-red-500/10 text-red-200"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {auditResult.status === "FOUND" ? (
                    <ShieldAlert className="size-4 text-red-400 shrink-0" />
                  ) : (
                    <ShieldCheck className="size-4 text-emerald-400 shrink-0" />
                  )}
                  {auditResult.status === "FOUND" ? (
                    <div>
                      <span className="uppercase font-bold text-red-400 mr-2">KEBOCORAN KAMUS DITEMUKAN ({auditResult.algo}):</span>
                      <span className="px-2 py-0.5 bg-black/60 border border-red-500/40 text-white select-all">
                        {auditResult.plaintext}
                      </span>
                    </div>
                  ) : (
                    <span>
                      Aman dari kamus umum: tidak ditemukan dalam {auditResult.checkedCount.toLocaleString("id-ID")} entri wordlist ({auditResult.algo}).
                    </span>
                  )}
                </div>
                <span className="text-[11px] opacity-80 tabular-nums">
                  {auditResult.checkedCount.toLocaleString("id-ID")} ENTITIES SCANNED
                </span>
              </div>
            )}
          </div>

          {hashInput.trim() && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div className="tactical-card p-5 sm:p-6 space-y-4">
                <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest flex items-center gap-2 tabular-nums">
                  <Hash className="size-4" /> KANDIDAT_ALGORITMA ({analysis.matches.length})
                </h3>
                {analysis.matches.length > 0 ? (
                  <div className="space-y-3">
                    {analysis.matches.map((m, idx) => (
                      <div
                        key={`${m.algorithm}-${idx}`}
                        className="p-4 bg-black/40 border border-cyber-border/70 flex flex-wrap items-center justify-between gap-4 font-mono"
                      >
                        <div>
                          <div className="text-sm font-bold text-white">{m.algorithm}</div>
                          <div className="text-xs text-gray-400 mt-1">{m.details}</div>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span className="px-2.5 py-1 border border-cyber-border bg-black text-gray-200">
                            {m.bits}
                          </span>
                          <span
                            className={`px-2.5 py-1 border ${
                              m.confidence === "TINGGI"
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                                : "border-yellow-500/40 bg-yellow-500/10 text-yellow-400"
                            }`}
                          >
                            KEYAKINAN {m.confidence}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 bg-black/30 border border-cyber-border text-xs font-mono text-gray-400">
                    Pola tidak cocok dengan 50+ signature hash standar. Pastikan tidak ada spasi atau karakter tambahan.
                  </div>
                )}
              </div>

              {analysis.jwt && (
                <div className="tactical-card p-5 sm:p-6 space-y-4 border-cyber-red/40">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-xs font-mono font-bold text-white uppercase tracking-widest flex items-center gap-2">
                      <ShieldCheck className="size-4 text-cyber-red" /> DEKODE_PAYLOAD_JWT
                    </h3>
                    {analysis.jwt.isExpired !== null && (
                      <span
                        className={`px-3 py-1 text-[11px] font-mono uppercase border flex items-center gap-1.5 ${
                          analysis.jwt.isExpired
                            ? "border-red-500/40 bg-red-500/10 text-red-400"
                            : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                        }`}
                      >
                        {analysis.jwt.isExpired ? <AlertTriangle className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                        {analysis.jwt.isExpired ? "TOKEN KADALUWARSA" : "TOKEN MASIH AKTIF"}
                      </span>
                    )}
                  </div>

                  {(analysis.jwt.iatDate || analysis.jwt.expDate) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs tabular-nums">
                      {analysis.jwt.iatDate && (
                        <div className="p-3 bg-black/30 border border-cyber-border/50">
                          <span className="text-gray-400 block text-[11px] uppercase">DITERBITKAN (IAT)</span>
                          <span className="text-white mt-0.5 block">{analysis.jwt.iatDate}</span>
                        </div>
                      )}
                      {analysis.jwt.expDate && (
                        <div className="p-3 bg-black/30 border border-cyber-border/50">
                          <span className="text-gray-400 block text-[11px] uppercase">KADALUWARSA (EXP)</span>
                          <span className="text-white mt-0.5 block">{analysis.jwt.expDate}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                    <div className="bg-black/50 border border-cyber-border p-4">
                      <div className="text-[11px] text-cyber-red uppercase mb-2 font-semibold">HEADER</div>
                      <pre className="text-gray-200 overflow-x-auto whitespace-pre-wrap break-all">
                        {JSON.stringify(analysis.jwt.header, null, 2)}
                      </pre>
                    </div>
                    <div className="bg-black/50 border border-cyber-border p-4">
                      <div className="text-[11px] text-cyber-red uppercase mb-2 font-semibold">PAYLOAD</div>
                      <pre className="text-gray-200 overflow-x-auto whitespace-pre-wrap break-all">
                        {JSON.stringify(analysis.jwt.payload, null, 2)}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </div>
      ) : (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="tactical-card p-5 sm:p-6 space-y-4">
            <label className="text-[11px] font-mono text-gray-300 uppercase tracking-widest block">
              INPUT TEKS / PASSWORD UNTUK DIGEST KRIPTOGRAFI &amp; AUDIT ENTROPI REAL-TIME
            </label>
            <textarea
              rows={3}
              value={plainInput}
              onChange={(e) => handleGenerate(e.target.value)}
              placeholder="Ketik teks, password uji coba, atau string di sini..."
              className="w-full bg-black/60 border border-cyber-border p-4 font-mono text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-cyber-red transition-colors"
            />
          </div>

          {entropyReport && (
            <div className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyber-border pb-3">
                <h3 className="text-xs font-mono font-bold text-white uppercase tracking-widest flex items-center gap-2">
                  <Database className="size-4 text-cyber-red" /> ANALISIS_ENTROPI &amp; KAMUS_100K
                </h3>
                <span
                  className={`px-3 py-1 text-[11px] font-mono uppercase border ${
                    entropyReport.rating === "KRITIS" || entropyReport.rating === "LEMAH"
                      ? "border-red-500/50 bg-red-500/15 text-red-400"
                      : entropyReport.rating === "SEDANG"
                      ? "border-yellow-500/40 bg-yellow-500/15 text-yellow-300"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  KEKUATAN: {entropyReport.rating} ({entropyReport.entropyBits} BITS)
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
                <div className="p-3 bg-black/40 border border-cyber-border/60">
                  <div className="text-[11px] text-gray-400 uppercase">Status Kamus 100k</div>
                  <div
                    className={`mt-1 font-bold ${
                      entropyReport.inTop100k
                        ? "text-red-400"
                        : entropyReport.inTop100k === false
                        ? "text-emerald-400"
                        : "text-gray-400"
                    }`}
                  >
                    {entropyReport.inTop100k
                      ? "RENTAN: ADA DI TOP 100K"
                      : entropyReport.inTop100k === false
                      ? "TIDAK ADA DI KAMUS 100K"
                      : "MEMUAT KAMUS..."}
                  </div>
                </div>
                <div className="p-3 bg-black/40 border border-cyber-border/60">
                  <div className="text-[11px] text-gray-400 uppercase">Est. Crack GPU (Unsalted)</div>
                  <div className="mt-1 text-white">{entropyReport.crackTimeFastGpu}</div>
                </div>
                <div className="p-3 bg-black/40 border border-cyber-border/60">
                  <div className="text-[11px] text-gray-400 uppercase">Est. Crack Argon2/bcrypt</div>
                  <div className="mt-1 text-white">{entropyReport.crackTimeKdf}</div>
                </div>
              </div>
            </div>
          )}

          {digests && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="tactical-card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-cyber-border pb-3">
                <h3 className="text-xs font-mono font-bold text-cyber-red uppercase tracking-widest">
                  OUTPUT_DIGEST_&_ENCODING
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    downloadExportFile("hash_digests.json", JSON.stringify(digests, null, 2), "application/json")
                  }
                  className="min-h-[38px] px-4 py-2 bg-cyber-red/10 border border-cyber-red/40 hover:bg-cyber-red hover:text-black text-cyber-red font-mono text-[11px] uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download className="size-3.5" /> EXPORT_JSON
                </button>
              </div>

              <div className="space-y-3 font-mono text-xs">
                {[
                  { label: "MD5 (128-bit)", val: digests.md5 },
                  { label: "SHA-1 (160-bit)", val: digests.sha1 },
                  { label: "SHA-256 (256-bit)", val: digests.sha256 },
                  { label: "SHA-384 (384-bit)", val: digests.sha384 },
                  { label: "SHA-512 (512-bit)", val: digests.sha512 },
                  { label: "BASE64 (UTF-8)", val: digests.base64 },
                  { label: "HEXADECIMAL", val: digests.hex }
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-3.5 bg-black/40 border border-cyber-border/60 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-gray-400 uppercase">{item.label}</div>
                      <div className="text-white break-all mt-0.5 select-all">{item.val}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyValue(item.label, item.val)}
                      className="p-2.5 border border-cyber-border text-gray-300 hover:text-cyber-red hover:border-cyber-red shrink-0 transition-colors cursor-pointer"
                      title="Salin"
                    >
                      {copied === item.label ? <Check className="size-4 text-emerald-400" /> : <Copy className="size-4" />}
                    </button>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}
