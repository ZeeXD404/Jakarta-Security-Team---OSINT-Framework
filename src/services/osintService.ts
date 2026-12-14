import axios from "axios";
import { Capacitor } from "@capacitor/core";
import {
  UsernameScanOptions,
  UsernameScanResult,
  IPInfo,
  DNSRecord,
  WhoisResult,
  DomainIntelResult,
  EmailIntelResult,
  SocialIntelResult,
  DomainReconResult,
  NikRegionResult,
  UrlInspectResult,
  CryptoWalletResult,
  PwnedRangeResult,
  BurnerDomain,
  BurnerProvider,
  BurnerMailboxSession,
  BurnerMessageSummary,
  BurnerMessageDetail,
  WebDossierResult,
  GoogleGaiaIntelResult,
  TelegramForensicsResult,
  DeepLifestyleProbeResult
} from "../types";
import {
  nativeScanUsername,
  nativeGetIPInfo,
  nativeGetDNSRecords,
  nativeGetWhoisInfo,
  nativeGetDomainIntel,
  nativeGetEmailIntel,
  nativeGetSocialIntel,
  nativeRunDomainRecon,
  nativeGetNikRegion,
  nativeInspectUrl,
  nativeTraceCryptoWallet,
  nativeFetchPwnedRange,
  nativeGetBurnerDomains,
  nativeCreateBurnerMailbox,
  nativeFetchBurnerMessages,
  nativeFetchBurnerMessageDetail,
  nativeBurnMailbox,
  nativeScanWebDossier,
  nativeFetchPdfBytes,
  nativeResolveGoogleGaia,
  nativeGeocodeLocation,
  nativeRunTelegramForensics,
  nativeRunDeepLifestyleProbe
} from "./nativeOsint";
import { loadKemendagriDataset } from "./offlineDbLoader";

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function assertPlainObject<T extends Record<string, any>>(val: unknown, endpointName: string): T {
  if (!isPlainObject(val)) {
    throw new Error(`Respons server untuk ${endpointName} tidak valid (bukan objek JSON).`);
  }
  return val as T;
}

function assertArray<T>(val: unknown, endpointName: string): T[] {
  if (!Array.isArray(val)) {
    throw new Error(`Respons server untuk ${endpointName} tidak valid (bukan daftar JSON).`);
  }
  return val as T[];
}

function isClientErrorStatus(err: unknown): boolean {
  const status = (err as any)?.response?.status;
  return typeof status === "number" && status >= 400 && status < 500;
}

function buildNormalizedApiError(err: unknown, fallbackMessage: string): Error {
  const anyErr = err as any;
  const serverMsg =
    typeof anyErr?.response?.data?.error === "string" && anyErr.response.data.error.trim()
      ? anyErr.response.data.error.trim()
      : null;
  const msg = serverMsg || (err instanceof Error && err.message ? err.message : fallbackMessage);
  const out = new Error(msg) as Error & { response?: any; status?: number };
  if (anyErr?.response) {
    out.response = anyErr.response;
    out.status = anyErr.response.status;
  }
  return out;
}

export const getApiBaseUrl = (): string => {
  // In web browser preview, always use relative path "" so calls stay on the active server without CORS or dead URL issues.
  if (typeof window !== "undefined" && !Capacitor.isNativePlatform()) {
    return "";
  }
  if (typeof localStorage !== "undefined") {
    const custom = localStorage.getItem("JST_API_BASE_URL");
    if (custom && custom.trim().startsWith("http")) return custom.trim().replace(/\/+$/, "");
  }
  const envUrl = (import.meta.env.VITE_API_URL || "").trim();
  if (envUrl.startsWith("http")) return envUrl.replace(/\/+$/, "");
  return "https://ais-pre-faum33tc7svfhqeq3algvf-125749415297.asia-southeast1.run.app";
};

export const resolveApiUrl = (endpoint: string): string => {
  const base = getApiBaseUrl();
  const cleanPath = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  return `${base}${cleanPath}`;
};

export const scanUsername = async (
  username: string,
  options?: UsernameScanOptions
): Promise<UsernameScanResult[]> => {
  try {
    const response = await axios.post(
      resolveApiUrl(`/api/osint/username`),
      {
        username,
        mode: options?.mode,
        categories: options?.categories
      },
      { timeout: 45000 }
    );
    return assertArray<UsernameScanResult>(response.data, "pemindaian username");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeScanUsername(username, options);
    }
    throw buildNormalizedApiError(err, "Gagal memindai username di server.");
  }
};

export const scanWebDossier = async (
  target: string,
  profileUrls?: { name: string; url: string }[]
): Promise<WebDossierResult> => {
  try {
    const response = await axios.post(
      resolveApiUrl(`/api/osint/web-dossier`),
      { target, profileUrls },
      { timeout: 35000 }
    );
    return assertPlainObject<WebDossierResult>(response.data, "web dossier");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeScanWebDossier(target, profileUrls);
    }
    throw buildNormalizedApiError(err, "Gagal menarik dossier web & dokumen PDF.");
  }
};

export const downloadPdfDocument = async (url: string, title: string): Promise<void> => {
  const safeBase =
    title
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 75) || "dokumen";
  const filename = safeBase.toLowerCase().endsWith(".pdf") ? safeBase : `${safeBase}.pdf`;

  if (Capacitor.isNativePlatform()) {
    const bytes = await nativeFetchPdfBytes(url);
    const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    const objUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objUrl);
    return;
  }

  const proxyUrl = resolveApiUrl(`/api/osint/download-pdf?url=${encodeURIComponent(url)}&name=${encodeURIComponent(filename)}`);
  const link = document.createElement("a");
  link.href = proxyUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const getIPInfo = async (ip: string): Promise<IPInfo> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/ip/${encodeURIComponent(ip.trim())}`), {
      timeout: 18000
    });
    return assertPlainObject<IPInfo>(response.data, "pelacakan IP");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Format alamat IP tidak valid.");
    }
    return nativeGetIPInfo(ip);
  }
};

export const getDNSRecords = async (domain: string): Promise<DNSRecord[]> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/dns/${encodeURIComponent(domain.trim())}`), { timeout: 18000 });
    return assertArray<DNSRecord>(response.data, "DNS lookup");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Nama domain tidak valid.");
    }
    return nativeGetDNSRecords(domain);
  }
};

export const getWhoisInfo = async (domain: string): Promise<WhoisResult> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/whois/${encodeURIComponent(domain.trim())}`), { timeout: 18000 });
    return assertPlainObject<WhoisResult>(response.data, "WHOIS/RDAP");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeGetWhoisInfo(domain);
    }
    throw buildNormalizedApiError(err, "Gagal mengambil data WHOIS/RDAP domain.");
  }
};

export const getDomainIntel = async (domain: string): Promise<DomainIntelResult> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/domain-intel/${encodeURIComponent(domain.trim())}`), {
      timeout: 25000
    });
    return assertPlainObject<DomainIntelResult>(response.data, "intelijen domain");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeGetDomainIntel(domain);
    }
    throw buildNormalizedApiError(err, "Gagal menarik intelijen SSL/subdomain domain.");
  }
};

export const getEmailIntel = async (email: string): Promise<EmailIntelResult> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/email/${encodeURIComponent(email.trim())}`), {
      timeout: 24000
    });
    return assertPlainObject<EmailIntelResult>(response.data, "intelijen email");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeGetEmailIntel(email);
    }
    throw buildNormalizedApiError(err, "Gagal memeriksa intelijen email.");
  }
};

export const resolveGoogleGaia = async (query: string): Promise<GoogleGaiaIntelResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/google-gaia`), { query }, { timeout: 22000 });
    return assertPlainObject<GoogleGaiaIntelResult>(response.data, "Google GAIA resolver");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeResolveGoogleGaia(query);
    }
    throw buildNormalizedApiError(err, "Gagal menganalisis profil Google GAIA.");
  }
};

export const geocodeLocation = async (
  q: string
): Promise<{ displayName: string; lat: number; lon: number; type: string }[]> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/geocode`), {
      params: { q },
      timeout: 10000
    });
    return Array.isArray(response.data) ? response.data : [];
  } catch {
    return nativeGeocodeLocation(q);
  }
};

export const runTelegramForensics = async (query: string): Promise<TelegramForensicsResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/telegram-forensics`), { query }, { timeout: 18000 });
    return assertPlainObject<TelegramForensicsResult>(response.data, "Telegram forensics");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeRunTelegramForensics(query);
    }
    throw buildNormalizedApiError(err, "Gagal menjalankan analisis forensik Telegram.");
  }
};

export const runDeepLifestyleProbe = async (query: string): Promise<DeepLifestyleProbeResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/lifestyle-probe`), { query }, { timeout: 24000 });
    return assertPlainObject<DeepLifestyleProbeResult>(response.data, "Lifestyle & Commit probe");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeRunDeepLifestyleProbe(query);
    }
    throw buildNormalizedApiError(err, "Gagal menjalankan probe developer & lifestyle.");
  }
};

export const getSocialIntel = async (username: string): Promise<SocialIntelResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/social`), { username }, { timeout: 25000 });
    return assertPlainObject<SocialIntelResult>(response.data, "intelijen sosial");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeGetSocialIntel(username);
    }
    throw buildNormalizedApiError(err, "Gagal mengambil intelijen sosial.");
  }
};

export const runDomainRecon = async (domain: string): Promise<DomainReconResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/recon`), { domain }, { timeout: 18000 });
    return assertPlainObject<DomainReconResult>(response.data, "recon domain");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeRunDomainRecon(domain);
    }
    throw buildNormalizedApiError(err, "Gagal menjalankan pemindaian path sensitif.");
  }
};

export const getNikRegion = async (prov: string, city: string, dist: string): Promise<NikRegionResult> => {
  try {
    const response = await axios.get(
      resolveApiUrl(`/api/osint/nik-region/${encodeURIComponent(prov)}/${encodeURIComponent(city)}/${encodeURIComponent(dist)}`),
      { timeout: 18000 }
    );
    return assertPlainObject<NikRegionResult>(response.data, "wilayah NIK");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Kode wilayah NIK tidak valid.");
    }
    const db = await loadKemendagriDataset().catch(() => null);
    if (db) {
      const kCity = `${prov}.${city}`;
      const kDist = `${prov}.${city}.${dist}`;
      return {
        provCode: prov,
        cityCode: city,
        distCode: dist,
        provName: db.p?.[prov] || null,
        cityName: db.r?.[kCity] || null,
        distName: db.d?.[kDist] || null,
        villages: db.v?.[kDist] || [],
        source: db.d?.[kDist] ? "kemendagri-offline" : "fallback"
      };
    }
    return nativeGetNikRegion(prov, city, dist);
  }
};

export const inspectUrl = async (url: string): Promise<UrlInspectResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/url-inspect`), { url }, { timeout: 22000 });
    return assertPlainObject<UrlInspectResult>(response.data, "inspeksi URL");
  } catch (err) {
    if (Capacitor.isNativePlatform()) {
      return nativeInspectUrl(url);
    }
    throw buildNormalizedApiError(err, "Gagal menganalisis tautan URL.");
  }
};

export const traceCryptoWallet = async (address: string, chain: string = "auto"): Promise<CryptoWalletResult> => {
  try {
    const response = await axios.post(resolveApiUrl(`/api/osint/crypto`), { address, chain }, { timeout: 18000 });
    return assertPlainObject<CryptoWalletResult>(response.data, "pelacakan blockchain");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Format alamat wallet kripto tidak valid.");
    }
    if (Capacitor.isNativePlatform()) {
      return nativeTraceCryptoWallet(address, chain);
    }
    throw buildNormalizedApiError(err, "Gagal melacak alamat blockchain.");
  }
};

export const fetchPwnedRange = async (prefix5: string): Promise<PwnedRangeResult> => {
  try {
    const response = await axios.get(resolveApiUrl(`/api/osint/pwned-range/${encodeURIComponent(prefix5)}`), {
      timeout: 18000
    });
    const data = assertPlainObject<PwnedRangeResult>(response.data, "audit password k-Anonymity");
    if (typeof data.rangeText !== "string") {
      throw new Error("Format respons k-Anonymity tidak valid.");
    }
    return data;
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Prefix hash k-Anonymity tidak valid.");
    }
    return nativeFetchPwnedRange(prefix5);
  }
};

function unwrapBurnerError(err: any, fallbackMessage: string): Error {
  if (typeof err?.response?.data?.error === "string" && err.response.data.error.trim()) {
    return buildNormalizedApiError(err, err.response.data.error.trim());
  }
  if (!err?.response) {
    if (err?.code === "ECONNABORTED" || /timeout/i.test(String(err?.message || ""))) {
      return new Error("Server burner email lambat merespons (timeout). Coba klik ulang dalam beberapa detik.");
    }
    return new Error("Koneksi ke server proxy burner email terputus. Periksa jaringan lalu coba lagi.");
  }
  return buildNormalizedApiError(err, fallbackMessage);
}

export const getBurnerDomains = async (): Promise<BurnerDomain[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetBurnerDomains();
  }
  try {
    const response = await axios.get(`${getApiBaseUrl()}/api/osint/burner-mail/domains`, { timeout: 15000 });
    if (Array.isArray(response.data) && response.data.length > 0) {
      return response.data;
    }
    throw new Error("Daftar domain burner email kosong.");
  } catch (err: any) {
    throw unwrapBurnerError(err, "Server layanan email sementara sedang lambat atau tidak merespons. Coba klik Muat Domain lagi.");
  }
};

export const createBurnerMailbox = async (
  address: string,
  password: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMailboxSession> => {
  if (Capacitor.isNativePlatform()) {
    return nativeCreateBurnerMailbox(address, password, requestedProvider);
  }
  const provider: BurnerProvider =
    requestedProvider === "mail.gw" || requestedProvider === "guerrillamail" ? requestedProvider : "mail.tm";
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/create`,
      { address, password, provider },
      { timeout: 24000 }
    );
    if (response.data && typeof response.data === "object" && typeof response.data.token === "string") {
      return response.data;
    }
    throw new Error("Respons pembuatan burner mailbox tidak valid.");
  } catch (err: any) {
    throw unwrapBurnerError(err, "Gagal mengaktifkan burner mailbox.");
  }
};

export const fetchBurnerMessages = async (
  token: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageSummary[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeFetchBurnerMessages(token, requestedProvider);
  }
  const provider: BurnerProvider =
    requestedProvider === "mail.gw" || requestedProvider === "guerrillamail" ? requestedProvider : "mail.tm";
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/messages`,
      { token, provider },
      { timeout: 15000 }
    );
    if (Array.isArray(response.data)) {
      return response.data;
    }
    return [];
  } catch (err: any) {
    throw unwrapBurnerError(err, "Gagal menyinkronkan kotak masuk burner email.");
  }
};

export const fetchBurnerMessageDetail = async (
  token: string,
  messageId: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageDetail> => {
  if (Capacitor.isNativePlatform()) {
    return nativeFetchBurnerMessageDetail(token, messageId, requestedProvider);
  }
  const provider: BurnerProvider =
    requestedProvider === "mail.gw" || requestedProvider === "guerrillamail" ? requestedProvider : "mail.tm";
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/message/${encodeURIComponent(messageId)}`,
      { token, provider },
      { timeout: 15000 }
    );
    if (response.data && typeof response.data === "object" && typeof response.data.text === "string") {
      return response.data;
    }
    throw new Error("Format pesan masuk tidak valid.");
  } catch (err: any) {
    throw unwrapBurnerError(err, "Gagal membuka detail pesan masuk.");
  }
};

export const burnMailbox = async (
  accountId: string,
  token: string,
  requestedProvider?: BurnerProvider
): Promise<void> => {
  if (Capacitor.isNativePlatform()) {
    return nativeBurnMailbox(accountId, token, requestedProvider);
  }
  const provider: BurnerProvider =
    requestedProvider === "mail.gw" || requestedProvider === "guerrillamail" ? requestedProvider : "mail.tm";
  try {
    await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/burn`,
      { accountId, token, provider },
      { timeout: 14000 }
    );
  } catch (err: any) {
    throw unwrapBurnerError(err, "Gagal menghapus akun burner dari server email.");
  }
};

export function downloadExportFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
