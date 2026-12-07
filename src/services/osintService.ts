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
  return "";
};

export const scanUsername = async (
  username: string,
  options?: UsernameScanOptions
): Promise<UsernameScanResult[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeScanUsername(username, options);
  }
  try {
    const response = await axios.post(
      `/api/osint/username`,
      {
        username,
        mode: options?.mode,
        categories: options?.categories
      },
      { timeout: 45000 }
    );
    return assertArray<UsernameScanResult>(response.data, "pemindaian username");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal memindai username di server.");
  }
};

export const scanWebDossier = async (
  target: string,
  profileUrls?: { name: string; url: string }[]
): Promise<WebDossierResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeScanWebDossier(target, profileUrls);
  }
  try {
    const response = await axios.post(
      `/api/osint/web-dossier`,
      { target, profileUrls },
      { timeout: 35000 }
    );
    return assertPlainObject<WebDossierResult>(response.data, "web dossier");
  } catch (err) {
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

  const proxyUrl = `/api/osint/download-pdf?url=${encodeURIComponent(url)}&name=${encodeURIComponent(filename)}`;
  const link = document.createElement("a");
  link.href = proxyUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

export const getIPInfo = async (ip: string): Promise<IPInfo> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetIPInfo(ip);
  }
  try {
    const response = await axios.get(`/api/osint/ip/${encodeURIComponent(ip.trim())}`, {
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
  if (Capacitor.isNativePlatform()) {
    return nativeGetDNSRecords(domain);
  }
  try {
    const response = await axios.get(`/api/osint/dns/${encodeURIComponent(domain.trim())}`, { timeout: 18000 });
    return assertArray<DNSRecord>(response.data, "DNS lookup");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Nama domain tidak valid.");
    }
    return nativeGetDNSRecords(domain);
  }
};

export const getWhoisInfo = async (domain: string): Promise<WhoisResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetWhoisInfo(domain);
  }
  try {
    const response = await axios.get(`/api/osint/whois/${encodeURIComponent(domain.trim())}`, { timeout: 18000 });
    return assertPlainObject<WhoisResult>(response.data, "WHOIS/RDAP");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal mengambil data WHOIS/RDAP domain.");
  }
};

export const getDomainIntel = async (domain: string): Promise<DomainIntelResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetDomainIntel(domain);
  }
  try {
    const response = await axios.get(`/api/osint/domain-intel/${encodeURIComponent(domain.trim())}`, {
      timeout: 25000
    });
    return assertPlainObject<DomainIntelResult>(response.data, "intelijen domain");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menarik intelijen SSL/subdomain domain.");
  }
};

export const getEmailIntel = async (email: string): Promise<EmailIntelResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetEmailIntel(email);
  }
  try {
    const response = await axios.get(`/api/osint/email/${encodeURIComponent(email.trim())}`, {
      timeout: 24000
    });
    return assertPlainObject<EmailIntelResult>(response.data, "intelijen email");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal memeriksa intelijen email.");
  }
};

export const resolveGoogleGaia = async (query: string): Promise<GoogleGaiaIntelResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeResolveGoogleGaia(query);
  }
  try {
    const response = await axios.post(`/api/osint/google-gaia`, { query }, { timeout: 22000 });
    return assertPlainObject<GoogleGaiaIntelResult>(response.data, "Google GAIA resolver");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menganalisis profil Google GAIA.");
  }
};

export const geocodeLocation = async (
  q: string
): Promise<{ displayName: string; lat: number; lon: number; type: string }[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGeocodeLocation(q);
  }
  try {
    const response = await axios.get(`/api/osint/geocode`, {
      params: { q },
      timeout: 10000
    });
    return Array.isArray(response.data) ? response.data : [];
  } catch {
    return nativeGeocodeLocation(q);
  }
};

export const runTelegramForensics = async (query: string): Promise<TelegramForensicsResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeRunTelegramForensics(query);
  }
  try {
    const response = await axios.post(`/api/osint/telegram-forensics`, { query }, { timeout: 18000 });
    return assertPlainObject<TelegramForensicsResult>(response.data, "Telegram forensics");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menjalankan analisis forensik Telegram.");
  }
};

export const runDeepLifestyleProbe = async (query: string): Promise<DeepLifestyleProbeResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeRunDeepLifestyleProbe(query);
  }
  try {
    const response = await axios.post(`/api/osint/lifestyle-probe`, { query }, { timeout: 24000 });
    return assertPlainObject<DeepLifestyleProbeResult>(response.data, "Lifestyle & Commit probe");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menjalankan probe developer & lifestyle.");
  }
};

export const getSocialIntel = async (username: string): Promise<SocialIntelResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetSocialIntel(username);
  }
  try {
    const response = await axios.post(`/api/osint/social`, { username }, { timeout: 25000 });
    return assertPlainObject<SocialIntelResult>(response.data, "intelijen sosial");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal mengambil intelijen sosial.");
  }
};

export const runDomainRecon = async (domain: string): Promise<DomainReconResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeRunDomainRecon(domain);
  }
  try {
    const response = await axios.post(`/api/osint/recon`, { domain }, { timeout: 18000 });
    return assertPlainObject<DomainReconResult>(response.data, "recon domain");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menjalankan pemindaian path sensitif.");
  }
};

export const getNikRegion = async (prov: string, city: string, dist: string): Promise<NikRegionResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetNikRegion(prov, city, dist);
  }
  try {
    const response = await axios.get(
      `/api/osint/nik-region/${encodeURIComponent(prov)}/${encodeURIComponent(city)}/${encodeURIComponent(dist)}`,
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
  if (Capacitor.isNativePlatform()) {
    return nativeInspectUrl(url);
  }
  try {
    const response = await axios.post(`/api/osint/url-inspect`, { url }, { timeout: 22000 });
    return assertPlainObject<UrlInspectResult>(response.data, "inspeksi URL");
  } catch (err) {
    throw buildNormalizedApiError(err, "Gagal menganalisis tautan URL.");
  }
};

export const traceCryptoWallet = async (address: string, chain: string = "auto"): Promise<CryptoWalletResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeTraceCryptoWallet(address, chain);
  }
  try {
    const response = await axios.post(`/api/osint/crypto`, { address, chain }, { timeout: 18000 });
    return assertPlainObject<CryptoWalletResult>(response.data, "pelacakan blockchain");
  } catch (err) {
    if (isClientErrorStatus(err)) {
      throw buildNormalizedApiError(err, "Format alamat wallet kripto tidak valid.");
    }
    throw buildNormalizedApiError(err, "Gagal melacak alamat blockchain.");
  }
};

export const fetchPwnedRange = async (prefix5: string): Promise<PwnedRangeResult> => {
  if (Capacitor.isNativePlatform()) {
    return nativeFetchPwnedRange(prefix5);
  }
  try {
    const response = await axios.get(`/api/osint/pwned-range/${encodeURIComponent(prefix5)}`, {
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

const MAIL_PROVIDER_PUBLIC: Record<BurnerProvider, string> = {
  "mail.tm": "https://api.mail.tm",
  "mail.gw": "https://api.mail.gw"
};

function resolvePublicMailBase(provider?: BurnerProvider): { provider: BurnerProvider; baseUrl: string } {
  if (provider === "mail.gw") {
    return { provider: "mail.gw", baseUrl: MAIL_PROVIDER_PUBLIC["mail.gw"] };
  }
  return { provider: "mail.tm", baseUrl: MAIL_PROVIDER_PUBLIC["mail.tm"] };
}

function stripHtmlClient(rawHtml: unknown): string {
  const joined = Array.isArray(rawHtml) ? rawHtml.join("\n") : typeof rawHtml === "string" ? rawHtml : "";
  return joined
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractOtpClient(subject: string, text: string): string[] {
  const matches: string[] = `${subject}\n${text}`.match(/\b\d{4,8}\b/g) || [];
  const filtered = matches.filter((m) => !(m.length === 4 && (m.startsWith("19") || m.startsWith("20"))));
  return Array.from(new Set(filtered)).slice(0, 6);
}

async function fetchDirectProviderDomains(provider: BurnerProvider): Promise<BurnerDomain[]> {
  const direct = await axios.get(`${MAIL_PROVIDER_PUBLIC[provider]}/domains`, {
    timeout: 12000,
    headers: { Accept: "application/json" }
  });
  const list = direct.data?.["hydra:member"] ?? (Array.isArray(direct.data) ? direct.data : []);
  const active = Array.isArray(list)
    ? list
        .filter((d: any) => d && d.domain && d.isActive !== false)
        .map((d: any) => ({
          id: `${provider}:${String(d.id || d.domain)}`,
          domain: String(d.domain),
          isActive: Boolean(d.isActive ?? true),
          provider
        }))
    : [];
  if (active.length === 0) {
    throw new Error(`No domains from ${provider}`);
  }
  return active;
}

export const getBurnerDomains = async (): Promise<BurnerDomain[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeGetBurnerDomains();
  }
  try {
    const response = await axios.get(`${getApiBaseUrl()}/api/osint/burner-mail/domains`, { timeout: 13000 });
    if (Array.isArray(response.data) && response.data.length > 0) {
      return response.data;
    }
  } catch {
    // Fall back to direct Mail.tm / Mail.gw API race below
  }

  try {
    return await Promise.any([
      fetchDirectProviderDomains("mail.tm"),
      fetchDirectProviderDomains("mail.gw")
    ]);
  } catch {
    throw new Error("Server Mail.tm & Mail.gw sedang lambat atau tidak merespons. Coba klik Muat Domain lagi.");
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
  const { provider, baseUrl } = resolvePublicMailBase(requestedProvider);
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/create`,
      { address, password, provider },
      { timeout: 14000 }
    );
    if (response.data && typeof response.data === "object" && typeof response.data.token === "string") {
      return response.data;
    }
  } catch (err: any) {
    const st = err?.response?.status;
    if (st === 400 || st === 422 || st === 429) {
      throw err;
    }
  }

  const cleanAddr = address.trim().toLowerCase();
  const accRes = await axios.post(
    `${baseUrl}/accounts`,
    { address: cleanAddr, password },
    { timeout: 12000, headers: { "Content-Type": "application/json", Accept: "application/json" } }
  );
  const tokenRes = await axios.post(
    `${baseUrl}/token`,
    { address: cleanAddr, password },
    { timeout: 12000, headers: { "Content-Type": "application/json", Accept: "application/json" } }
  );
  if (!tokenRes.data?.token) {
    throw new Error("Mailbox dibuat tetapi gagal mendapatkan token sesi.");
  }
  return {
    accountId: String(accRes.data?.id || tokenRes.data?.id || ""),
    address: String(accRes.data?.address || cleanAddr),
    password,
    token: String(tokenRes.data.token),
    provider,
    createdAt: new Date().toISOString()
  };
};

export const fetchBurnerMessages = async (
  token: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageSummary[]> => {
  if (Capacitor.isNativePlatform()) {
    return nativeFetchBurnerMessages(token, requestedProvider);
  }
  const { provider, baseUrl } = resolvePublicMailBase(requestedProvider);
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/messages`,
      { token, provider },
      { timeout: 13000 }
    );
    if (Array.isArray(response.data)) {
      return response.data;
    }
  } catch (err: any) {
    if (err?.response?.status === 401) throw err;
  }

  const direct = await axios.get(`${baseUrl}/messages?page=1`, {
    timeout: 12000,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  const list = direct.data?.["hydra:member"] ?? (Array.isArray(direct.data) ? direct.data : []);
  return Array.isArray(list)
    ? list.map((m: any) => ({
        id: String(m.id || ""),
        fromAddress: String(m.from?.address || ""),
        fromName: String(m.from?.name || m.from?.address || "Unknown"),
        subject: String(m.subject || "(Tanpa Subjek)"),
        intro: String(m.intro || ""),
        seen: Boolean(m.seen),
        hasAttachments: Boolean(m.hasAttachments),
        createdAt: String(m.createdAt || "")
      }))
    : [];
};

export const fetchBurnerMessageDetail = async (
  token: string,
  messageId: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageDetail> => {
  if (Capacitor.isNativePlatform()) {
    return nativeFetchBurnerMessageDetail(token, messageId, requestedProvider);
  }
  const { provider, baseUrl } = resolvePublicMailBase(requestedProvider);
  try {
    const response = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/message/${encodeURIComponent(messageId)}`,
      { token, provider },
      { timeout: 13000 }
    );
    if (response.data && typeof response.data === "object" && typeof response.data.text === "string") {
      return response.data;
    }
  } catch {
    // fallback below
  }

  const direct = await axios.get(`${baseUrl}/messages/${encodeURIComponent(messageId)}`, {
    timeout: 12000,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  const m = direct.data || {};
  const subject = String(m.subject || "(Tanpa Subjek)");
  const plain = typeof m.text === "string" && m.text.trim() ? m.text.trim() : stripHtmlClient(m.html);
  const toList = Array.isArray(m.to) ? m.to.map((t: any) => t?.address).filter(Boolean).join(", ") : "";
  return {
    id: String(m.id || messageId),
    fromAddress: String(m.from?.address || ""),
    fromName: String(m.from?.name || m.from?.address || "Unknown"),
    toAddress: toList,
    subject,
    text: plain || "(Isi pesan kosong)",
    createdAt: String(m.createdAt || ""),
    detectedCodes: extractOtpClient(subject, plain)
  };
};

export const burnMailbox = async (
  accountId: string,
  token: string,
  requestedProvider?: BurnerProvider
): Promise<void> => {
  if (Capacitor.isNativePlatform()) {
    return nativeBurnMailbox(accountId, token, requestedProvider);
  }
  const { provider, baseUrl } = resolvePublicMailBase(requestedProvider);
  try {
    const res = await axios.post(
      `${getApiBaseUrl()}/api/osint/burner-mail/burn`,
      { accountId, token, provider },
      { timeout: 12000 }
    );
    if (res.data && typeof res.data === "object" && res.data.burned) return;
  } catch {
    // fallback below
  }
  await axios.delete(`${baseUrl}/accounts/${encodeURIComponent(accountId)}`, {
    timeout: 12000,
    headers: { Authorization: `Bearer ${token}` }
  });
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
