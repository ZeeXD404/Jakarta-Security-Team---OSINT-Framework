import CryptoJS from "crypto-js";
import { SockPuppetPersona } from "../types";

export interface PasswordGenOptions {
  mode: "characters" | "passphrase";
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  digits: boolean;
  symbols: boolean;
  wordCount: number;
}

const PASSPHRASE_WORDS = [
  "kabut", "senja", "baris", "aksara", "sinyal", "nadi", "delta", "orbit", "jejak", "ruang",
  "garis", "titik", "karang", "ombak", "angin", "loka", "karsa", "pusat", "teras", "bayang",
  "kilat", "gema", "lampu", "roda", "kunci", "peta", "kota", "hutan", "sungai", "puncak",
  "pasir", "batu", "besi", "perak", "emas", "kaca", "kertas", "pena", "tinta", "buku",
  "kopi", "teh", "roti", "daun", "akar", "ranting", "bunga", "buah", "awan", "hujan",
  "bintang", "bulan", "surya", "fajar", "malam", "pagi", "siang", "sore", "utara", "selatan",
  "timur", "barat", "tengah", "lintas", "gerak", "diam", "tenang", "tajam", "halus", "kuat",
  "cepat", "lambat", "dekat", "jauh", "dalam", "luas", "tinggi", "rendah", "penuh", "kosong"
];

function secureRandomInt(max: number): number {
  if (max <= 1) return 0;
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xffffffff / max) * max;
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val >= limit);
  return val % max;
}

export function generateVaultPassword(opts: PasswordGenOptions): { value: string; entropyBits: number } {
  if (opts.mode === "passphrase") {
    const count = Math.max(3, Math.min(10, opts.wordCount));
    const words: string[] = [];
    for (let i = 0; i < count; i++) {
      words.push(PASSPHRASE_WORDS[secureRandomInt(PASSPHRASE_WORDS.length)]);
    }
    const suffixNum = String(10 + secureRandomInt(90));
    const value = `${words.join("-")}-${suffixNum}`;
    const entropyBits = Math.round(count * Math.log2(PASSPHRASE_WORDS.length) + Math.log2(90));
    return { value, entropyBits };
  }

  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digit = "23456789";
  const symbol = "!@#$%^&*_-+=";

  let charset = "";
  const requiredChars: string[] = [];
  if (opts.uppercase) {
    charset += upper;
    requiredChars.push(upper[secureRandomInt(upper.length)]);
  }
  if (opts.lowercase) {
    charset += lower;
    requiredChars.push(lower[secureRandomInt(lower.length)]);
  }
  if (opts.digits) {
    charset += digit;
    requiredChars.push(digit[secureRandomInt(digit.length)]);
  }
  if (opts.symbols) {
    charset += symbol;
    requiredChars.push(symbol[secureRandomInt(symbol.length)]);
  }

  if (!charset) {
    charset = lower + digit;
    requiredChars.push(lower[secureRandomInt(lower.length)]);
  }

  const targetLen = Math.max(12, Math.min(64, opts.length));
  const chars: string[] = [...requiredChars];
  while (chars.length < targetLen) {
    chars.push(charset[secureRandomInt(charset.length)]);
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  const entropyBits = Math.round(targetLen * Math.log2(charset.length));
  return { value: chars.join(""), entropyBits };
}

export interface ParsedTotpSpec {
  secret: string;
  label?: string;
  issuer?: string;
  digits: number;
  period: number;
}

export function parseTotpInput(rawInput: string): ParsedTotpSpec {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("Secret TOTP tidak boleh kosong.");
  }

  if (trimmed.toLowerCase().startsWith("otpauth://")) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error("Format URI otpauth:// tidak valid.");
    }
    const secret = (parsed.searchParams.get("secret") || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    if (!secret || secret.length < 8) {
      throw new Error("Parameter secret Base32 di URI otpauth tidak ditemukan.");
    }
    const digitsRaw = Number(parsed.searchParams.get("digits") || 6);
    const periodRaw = Number(parsed.searchParams.get("period") || 30);
    return {
      secret,
      label: decodeURIComponent(parsed.pathname.replace(/^\/+/, "")),
      issuer: parsed.searchParams.get("issuer") || undefined,
      digits: digitsRaw === 8 ? 8 : 6,
      period: Number.isFinite(periodRaw) && periodRaw >= 10 && periodRaw <= 120 ? periodRaw : 30
    };
  }

  const cleanSecret = trimmed.toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z2-7]{8,}$/.test(cleanSecret)) {
    throw new Error("Secret harus berupa Base32 valid (A-Z, 2-7, minimal 8 karakter) atau URI otpauth://.");
  }

  return { secret: cleanSecret, digits: 6, period: 30 };
}

function decodeBase32(base32: string): Uint8Array {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = base32.toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (let i = 0; i < cleaned.length; i++) {
    const idx = alphabet.indexOf(cleaned[i]);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, "0");
  }
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  }
  return bytes;
}

function uint8ToWordArray(u8: Uint8Array): CryptoJS.lib.WordArray {
  const words: number[] = [];
  for (let i = 0; i < u8.length; i++) {
    words[i >>> 2] |= (u8[i] & 0xff) << (24 - (i % 4) * 8);
  }
  return CryptoJS.lib.WordArray.create(words, u8.length);
}

function wordArrayToUint8(wa: CryptoJS.lib.WordArray): Uint8Array {
  const { words, sigBytes } = wa;
  const u8 = new Uint8Array(sigBytes);
  for (let i = 0; i < sigBytes; i++) {
    u8[i] = (words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff;
  }
  return u8;
}

export async function generateTotpCode(
  rawSecretOrUri: string,
  nowMs = Date.now()
): Promise<{ code: string; remainingSeconds: number; period: number; label?: string; issuer?: string }> {
  const spec = parseTotpInput(rawSecretOrUri);
  const keyBytes = decodeBase32(spec.secret);
  const epochSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSec / spec.period);
  const remainingSeconds = spec.period - (epochSec % spec.period);

  const counterBuf = new Uint8Array(8);
  let tempCounter = counter;
  for (let i = 7; i >= 0; i--) {
    counterBuf[i] = tempCounter & 0xff;
    tempCounter = Math.floor(tempCounter / 256);
  }

  let hmacBytes: Uint8Array;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const keyCopy = new Uint8Array(keyBytes.length);
    keyCopy.set(keyBytes);
    const msgCopy = new Uint8Array(counterBuf.length);
    msgCopy.set(counterBuf);
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyCopy.buffer,
      { name: "HMAC", hash: { name: "SHA-1" } },
      false,
      ["sign"]
    );
    const sig = await crypto.subtle.sign("HMAC", cryptoKey, msgCopy.buffer);
    hmacBytes = new Uint8Array(sig);
  } else {
    const keyWa = uint8ToWordArray(keyBytes);
    const msgWa = uint8ToWordArray(counterBuf);
    const digest = CryptoJS.HmacSHA1(msgWa, keyWa);
    hmacBytes = wordArrayToUint8(digest);
  }

  const offset = hmacBytes[hmacBytes.length - 1] & 0x0f;
  const binary =
    ((hmacBytes[offset] & 0x7f) << 24) |
    ((hmacBytes[offset + 1] & 0xff) << 16) |
    ((hmacBytes[offset + 2] & 0xff) << 8) |
    (hmacBytes[offset + 3] & 0xff);

  const mod = Math.pow(10, spec.digits);
  const code = String(binary % mod).padStart(spec.digits, "0");

  return {
    code,
    remainingSeconds,
    period: spec.period,
    label: spec.label,
    issuer: spec.issuer
  };
}

export interface EncryptedVaultEnvelope {
  app: "JST-OSINT-VAULT";
  version: 1;
  kdf: "PBKDF2-SHA256" | "CRYPTOJS-EVP";
  alg: "AES-256-GCM" | "AES-CBC";
  iterations?: number;
  salt?: string;
  iv?: string;
  ciphertext: string;
  exportedAt: string;
  personaCount: number;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptVaultPersonas(
  personas: SockPuppetPersona[],
  passphrase: string
): Promise<EncryptedVaultEnvelope> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error("Master passphrase minimal 6 karakter.");
  }

  const plaintext = JSON.stringify({ personas, timestamp: new Date().toISOString() });

  if (typeof crypto !== "undefined" && crypto.subtle) {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const iterations = 120000;

    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"]
    );

    const aesKey = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"]
    );

    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aesKey,
      enc.encode(plaintext)
    );

    return {
      app: "JST-OSINT-VAULT",
      version: 1,
      kdf: "PBKDF2-SHA256",
      alg: "AES-256-GCM",
      iterations,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(encrypted)),
      exportedAt: new Date().toISOString(),
      personaCount: personas.length
    };
  }

  const ciphertext = CryptoJS.AES.encrypt(plaintext, passphrase).toString();
  return {
    app: "JST-OSINT-VAULT",
    version: 1,
    kdf: "CRYPTOJS-EVP",
    alg: "AES-CBC",
    ciphertext,
    exportedAt: new Date().toISOString(),
    personaCount: personas.length
  };
}

export async function decryptVaultPersonas(
  envelope: EncryptedVaultEnvelope,
  passphrase: string
): Promise<SockPuppetPersona[]> {
  if (!envelope || envelope.app !== "JST-OSINT-VAULT" || !envelope.ciphertext) {
    throw new Error("Format berkas vault tidak dikenali.");
  }
  if (!passphrase) {
    throw new Error("Masukkan master passphrase untuk membuka vault.");
  }

  let decryptedJson = "";
  if (envelope.alg === "AES-256-GCM" && envelope.kdf === "PBKDF2-SHA256") {
    if (typeof crypto === "undefined" || !crypto.subtle) {
      throw new Error("Browser ini tidak mendukung WebCrypto AES-GCM untuk membuka vault.");
    }
    if (!envelope.salt || !envelope.iv) {
      throw new Error("Header kriptografi vault (salt/iv) tidak lengkap.");
    }

    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const saltBytes = base64ToBytes(envelope.salt);
    const ivBytes = base64ToBytes(envelope.iv);
    const cipherBytes = base64ToBytes(envelope.ciphertext);

    const saltBuf = new Uint8Array(saltBytes.length);
    saltBuf.set(saltBytes);
    const ivBuf = new Uint8Array(ivBytes.length);
    ivBuf.set(ivBytes);
    const cipherBuf = new Uint8Array(cipherBytes.length);
    cipherBuf.set(cipherBytes);

    const baseKey = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    const aesKey = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBuf, iterations: envelope.iterations || 120000, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );

    try {
      const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ivBuf }, aesKey, cipherBuf);
      decryptedJson = dec.decode(plainBuf);
    } catch {
      throw new Error("Master passphrase salah atau berkas vault telah dimodifikasi.");
    }
  } else {
    try {
      const bytes = CryptoJS.AES.decrypt(envelope.ciphertext, passphrase);
      decryptedJson = bytes.toString(CryptoJS.enc.Utf8);
    } catch {
      throw new Error("Master passphrase salah atau gagal mendekripsi vault.");
    }
  }

  if (!decryptedJson) {
    throw new Error("Master passphrase salah atau berkas vault rusak.");
  }

  const parsed = JSON.parse(decryptedJson);
  if (!Array.isArray(parsed?.personas)) {
    throw new Error("Struktur data persona di dalam vault tidak valid.");
  }
  return parsed.personas as SockPuppetPersona[];
}
