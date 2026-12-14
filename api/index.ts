import "dotenv/config";
import express from "express";
import path from "path";
import axios from "axios";
import dns from "dns";
import net from "net";
import tls from "tls";
import cors from "cors";
import { promisify } from "util";
import crypto from "crypto";
import zlib from "zlib";
import fs from "fs";

import {
  scanUsernameSites,
  isPrivateOrReservedIp,
  resolvePublicDomain,
  sanitizeHttpUrl,
  getServerGitHubHeaders
} from "./osint.js";
import { buildDeepSocialIntel } from "../src/shared/socialAnalyzer";
import {
  HostPacer,
  buildBrowserHtmlHeaders,
  buildBrowserJsonHeaders,
  buildPlatformApiHeaders
} from "../src/shared/httpStealth";
import { PLATFORM_KEYS } from "../src/shared/platformKeys";
import { runWebDossierEngine, isSafePublicHttpUrl } from "../src/shared/webDossier";
import { MmdbReader, ipToBytes } from "../src/shared/mmdbReader";
import { IpIntelLists, lookupOfflineIp, OfflineIpMatch } from "../src/shared/ipIntelligenceDb";
import { analyzeUrlWithThreatDb, UrlThreatDbSets } from "../src/shared/urlThreatAnalyzer";
import {
  EXPANDED_DISPOSABLE_DOMAINS,
  buildEmailPlatformProbes,
  buildGoogleEcosystemIntel,
  detectEmailProviderAdvanced,
  normalizeCanonicalEmail,
  parseBloggerProfileHtml,
  parseGoogleCalendarIcs,
  parseGoogleMapsContribHtml,
  parseHudsonRockEmailResponse,
  parsePksMachineReadable,
  parseSilentAccountProbes,
  parseSpfAndDmarc,
  parseYouTubeChannelHtml
} from "../src/shared/emailForensics";
import {
  buildTelegramBotInspectionResult,
  classifyTelegramInput,
  estimateTelegramIdCreation,
  extractGitHubCommitsList,
  parseDuolingoUserJson,
  parseGravatarProfileEntry,
  parseSpotifyPublicProfile,
  parseTelegramPublicHtml
} from "../src/shared/deepProbers";
import {
  ANICHIN_BASE_CANDIDATES,
  buildAnichinPosterCandidates,
  extractDirectStreamUrlsFromHtml,
  extractParentSeriesSlugFromHtml,
  parseAnichinHomeHtml,
  parseAnichinSearchHtml,
  parseAnichinSeriesHtml,
  parseAnichinWatchHtml,
  sanitizeAndRankMirrors,
  sanitizeExternalMediaUrl
} from "../src/shared/anichinParser";
import {
  SANKA_API_BASE,
  interleaveCardLists,
  normalizeProviderParam,
  normalizeSankaDonghuaHome,
  normalizeSankaDonghuaSearch,
  normalizeSankaDonghuaSeries,
  normalizeSankaDonghuaWatch,
  normalizeSankaOploverzList,
  normalizeSankaOploverzSeries,
  normalizeSankaOploverzWatch,
  normalizeSankaOtakudesuHome,
  normalizeSankaOtakudesuSearch,
  normalizeSankaOtakudesuSeries,
  normalizeSankaOtakudesuWatch,
  normalizeSankaSamehadakuHome,
  normalizeSankaSamehadakuSearch,
  normalizeSankaSamehadakuSeries,
  normalizeSankaSamehadakuWatch
} from "../src/shared/animeSources";
import {
  DRAKORCUTE_BASE_URL,
  DRAKORINDO_BASE_URL,
  DRAKOR_PROVIDER_ORDER,
  DUTAFILM_BASE_URL,
  MOVIE_PROVIDER_ORDER,
  OPPADRAMA_BASE_URL,
  REBAHIN_BASE_URL,
  SOHIB21_BASE_URL,
  decodeStructuredMediaPath,
  extractIdmuviMirrorsFromHtml,
  extractSearchQueryFromSlug,
  getMovieOrDrakorProviderBase,
  normalizeSamehadakuMoviesList,
  parseDrakorindoCardsHtml,
  parseDrakorindoDetailAndWatch,
  parseIdmuviCardsHtml,
  parseIdmuviPlayerTabUrls,
  parseIdmuviSeriesHtml,
  parseIdmuviWatchHtml,
  parseRebahinCardsHtml,
  parseRebahinSeriesAndWatchHtml
} from "../src/shared/movieDrakorSources";
import type {
  ComicCardItem,
  ComicChapterData,
  ComicChapterMirrorInfo,
  ComicHomePayload,
  ComicKindFilter,
  ComicProviderId,
  ComicSearchPayload,
  ComicSeriesDetail,
  ComicSortMode,
  ComicStatusFilter
} from "../src/shared/comicTypes";
import {
  BACAKOMIK_WEB_BASE,
  COMIC_PROVIDER_LABELS,
  COMIC_SANKA_BASE,
  KOMIKINDO_WEB_BASE,
  KOMIKU_API_BASE,
  KOMIKU_WEB_BASE,
  buildComicCoverCandidates,
  cleanComicTitle,
  extractChapterNumeric,
  findComicGenreOption,
  interleaveComicCards,
  mergeComicSeriesDetails,
  normalizeComicGenreSlug,
  normalizeComicSlug,
  normalizeComicSortMode,
  normalizeComicStatusFilter,
  normalizeSankaBacakomikChapter,
  normalizeSankaBacakomikDetail,
  normalizeSankaBacakomikFeed,
  normalizeSankaKomikindoChapter,
  normalizeSankaKomikindoDetail,
  normalizeSankaKomikindoFeed,
  normalizeSankaKomikuChapter,
  normalizeSankaKomikuDetail,
  normalizeSankaKomikuFeed,
  normalizeSankaShinigamiDetail,
  normalizeSankaShinigamiFeed,
  normalizeTitleMatchKey,
  parseDirectBacakomikChapterHtml,
  parseDirectBacakomikDetailHtml,
  parseDirectKomikindoChapterHtml,
  parseDirectKomikindoDetailHtml,
  parseDirectKomikuChapterHtml,
  parseDirectKomikuDetailHtml,
  parseDirectKomikuListHtml,
  sanitizeComicImageUrl
} from "../src/shared/comicSources";
import type {
  AnimeCardItem,
  AnimeHomePayload,
  AnimeMediaKind,
  AnimeProviderId,
  AnimeSearchPayload,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData
} from "../src/shared/anichinTypes";
import type {
  CensysHostIntel,
  CensysHostService,
  DeepLifestyleProbeResult,
  EmailIntelResult,
  GitHubDeepCommitRecord,
  PgpKeyRecord,
  TelegramForensicsResult
} from "../src/types";
import {
  type MusicLyricsPayload,
  type MusicTrackItem,
  parseLrcLyrics
} from "../src/shared/musicRoom";

let serverCityV4Reader: MmdbReader | null | undefined;
let serverCityV6Reader: MmdbReader | null | undefined;
let serverAsnReader: MmdbReader | null | undefined;
let serverIpLists: { lists: IpIntelLists; torSet: Set<string> } | null | undefined;
let serverKemendagri: { p: Record<string, string>; r: Record<string, string>; d: Record<string, string>; v?: Record<string, string[]> } | null | undefined;
let serverUrlThreatDb: UrlThreatDbSets | null | undefined;

function resolveDbAssetPath(filename: string): string | null {
  const candidates = [
    path.join(process.cwd(), "public", "assets", "db", filename),
    path.join(process.cwd(), "dist", "assets", "db", filename)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function getServerMmdb(kind: "city4" | "city6" | "asn"): MmdbReader | null {
  if (kind === "city4") {
    if (serverCityV4Reader === undefined) {
      const p = resolveDbAssetPath("geolite2-city-ipv4.mmdb");
      serverCityV4Reader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
    }
    return serverCityV4Reader;
  }
  if (kind === "city6") {
    if (serverCityV6Reader === undefined) {
      const p = resolveDbAssetPath("geolite2-city-ipv6.mmdb");
      serverCityV6Reader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
    }
    return serverCityV6Reader;
  }
  if (serverAsnReader === undefined) {
    const p = resolveDbAssetPath("asn.mmdb");
    serverAsnReader = p ? new MmdbReader(new Uint8Array(fs.readFileSync(p))) : null;
  }
  return serverAsnReader;
}

function getServerIpLists(): { lists: IpIntelLists; torSet: Set<string> } | null {
  if (serverIpLists === undefined) {
    const p = resolveDbAssetPath("ip-intel-lists.json");
    if (!p) {
      serverIpLists = null;
    } else {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as IpIntelLists;
      serverIpLists = {
        lists: parsed,
        torSet: new Set((parsed.torExits || []).map((x) => x.toLowerCase()))
      };
    }
  }
  return serverIpLists;
}

function lookupOfflineIpServer(ip: string): OfflineIpMatch | null {
  const parsed = ipToBytes(ip);
  if (!parsed) return null;
  const listsBundle = getServerIpLists();
  return lookupOfflineIp(ip, {
    cityV4Reader: parsed.version === 4 ? getServerMmdb("city4") : null,
    cityV6Reader: parsed.version === 6 ? getServerMmdb("city6") : null,
    asnReader: getServerMmdb("asn"),
    lists: listsBundle?.lists ?? null,
    torSet: listsBundle?.torSet
  });
}

function getServerUrlThreatDb(): UrlThreatDbSets | null {
  if (serverUrlThreatDb === undefined) {
    const p = resolveDbAssetPath("url-intel-db.json");
    if (!p) {
      serverUrlThreatDb = null;
    } else {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as {
        maliciousHosts?: string[];
        shorteners?: string[];
        trackers?: string[];
      };
      serverUrlThreatDb = {
        maliciousSet: new Set((parsed.maliciousHosts || []).map((x) => x.toLowerCase())),
        shortenersSet: new Set((parsed.shorteners || []).map((x) => x.toLowerCase())),
        trackersSet: new Set((parsed.trackers || []).map((x) => x.toLowerCase()))
      };
    }
  }
  return serverUrlThreatDb;
}

function getServerKemendagri() {
  if (serverKemendagri === undefined) {
    const p = resolveDbAssetPath("kemendagri-wilayah.json");
    serverKemendagri = p ? JSON.parse(fs.readFileSync(p, "utf-8")) : null;
  }
  return serverKemendagri;
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.disable("x-powered-by");
app.set("trust proxy", 1);

const resolveMxAsync = promisify(dns.resolveMx);
const resolveTxtAsync = promisify(dns.resolveTxt);
const reverseDnsAsync = promisify(dns.reverse);
const resolve4Async = promisify(dns.resolve4);

const EXTRA_ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

function isAllowedCorsOrigin(origin: string | undefined, requestHost?: string): boolean {
  if (!origin) return true;
  if (origin === "null") return false;
  if (EXTRA_ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (requestHost && parsed.host.toLowerCase() === requestHost.toLowerCase()) {
      return true;
    }
    if (parsed.protocol === "capacitor:" && host === "localhost") return true;
    if (parsed.protocol === "ionic:" && host === "localhost") return true;
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && (host === "localhost" || host === "127.0.0.1")) {
      return true;
    }
    if (parsed.protocol === "https:") {
      if (
        host.endsWith(".run.app") ||
        host.endsWith(".aistudio.google.com") ||
        host === "aistudio.google.com" ||
        host.endsWith(".googleusercontent.com") ||
        host.endsWith(".vercel.app") ||
        host.endsWith(".web.app") ||
        host.endsWith(".firebaseapp.com")
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(), payment=()");
  next();
});

const corsAllowWithOrigin = cors({
  origin: true,
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
});

const corsWithoutOrigin = cors({
  origin: false,
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
});

app.use((req, res, next) => {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
  if (origin && !isAllowedCorsOrigin(origin, hostHeader)) {
    return res.status(403).json({ error: "CORS_ORIGIN_DENIED" });
  }
  return (origin ? corsAllowWithOrigin : corsWithoutOrigin)(req, res, next);
});

app.use(express.json({ limit: "256kb" }));
app.use(express.urlencoded({ extended: false, limit: "64kb" }));

const apiRateBuckets = new Map<string, { count: number; resetAt: number }>();

function getRateClientKey(req: express.Request): string {
  const cfIp = typeof req.headers["cf-connecting-ip"] === "string" ? req.headers["cf-connecting-ip"].trim() : "";
  const realIp = typeof req.headers["x-real-ip"] === "string" ? req.headers["x-real-ip"].trim() : "";
  const fwd = typeof req.headers["x-forwarded-for"] === "string" ? req.headers["x-forwarded-for"].split(",")[0]?.trim() || "" : "";
  return cfIp || realIp || fwd || req.ip || req.socket.remoteAddress || "unknown";
}

function createApiRateLimiter(bucketName: string, maxRequests: number, windowMs: number): express.RequestHandler {
  return (req, res, next) => {
    if (req.method === "OPTIONS") return next();
    const now = Date.now();
    const key = `${bucketName}:${getRateClientKey(req)}`;
    if (apiRateBuckets.size > 4000) {
      for (const [k, v] of apiRateBuckets.entries()) {
        if (now > v.resetAt) apiRateBuckets.delete(k);
      }
    }
    const existing = apiRateBuckets.get(key);
    if (!existing || now > existing.resetAt) {
      apiRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= maxRequests) {
      res.setHeader("Retry-After", String(Math.max(1, Math.ceil((existing.resetAt - now) / 1000))));
      return res.status(429).json({ error: "RATE_LIMIT_EXCEEDED" });
    }
    existing.count += 1;
    return next();
  };
}

const standardApiLimiter = createApiRateLimiter("std", 90, 60_000);
const heavyOsintLimiter = createApiRateLimiter("heavy", 20, 60_000);
const imageProxyLimiter = createApiRateLimiter("img", 280, 60_000);

app.use("/api/osint/web-dossier", heavyOsintLimiter);
app.use("/api/osint/download-pdf", heavyOsintLimiter);
app.use("/api/osint/google-gaia", heavyOsintLimiter);
app.use("/api/anime/image-proxy", imageProxyLimiter);
app.use("/api/comic/image-proxy", imageProxyLimiter);
app.use(["/api/osint", "/api/anime", "/api/comic", "/api/music"], (req, res, next) => {
  if (req.path === "/image-proxy") return next();
  return standardApiLimiter(req, res, next);
});

async function fetchPublicStrictResponse(
  initialUrl: string,
  options: {
    timeoutMs?: number;
    maxHops?: number;
    maxBytes?: number;
    responseType: "text";
    headers?: Record<string, string>;
  }
): Promise<{ status: number; finalUrl: string; data: string; headers: Record<string, any> } | null>;
async function fetchPublicStrictResponse(
  initialUrl: string,
  options: {
    timeoutMs?: number;
    maxHops?: number;
    maxBytes?: number;
    responseType: "arraybuffer";
    headers?: Record<string, string>;
  }
): Promise<{ status: number; finalUrl: string; data: ArrayBuffer; headers: Record<string, any> } | null>;
async function fetchPublicStrictResponse(
  initialUrl: string,
  options: {
    timeoutMs?: number;
    maxHops?: number;
    maxBytes?: number;
    responseType: "text" | "arraybuffer";
    headers?: Record<string, string>;
  }
): Promise<{ status: number; finalUrl: string; data: any; headers: Record<string, any> } | null> {
  const maxHops = options.maxHops ?? 4;
  const maxBytes = options.maxBytes ?? (options.responseType === "text" ? 2 * 1024 * 1024 : 5 * 1024 * 1024);
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxHops; hop += 1) {
    if (!isSafePublicHttpUrl(currentUrl)) return null;
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    if (net.isIP(parsed.hostname)) {
      if (isPrivateOrReservedIp(parsed.hostname)) return null;
    } else {
      const publicIp = await resolvePublicDomain(parsed.hostname);
      if (!publicIp || isPrivateOrReservedIp(publicIp)) return null;
    }

    try {
      const resp = await axios.get(currentUrl, {
        timeout: options.timeoutMs ?? 6000,
        family: 4,
        maxRedirects: 0,
        maxContentLength: maxBytes,
        maxBodyLength: maxBytes,
        responseType: options.responseType,
        ...(options.responseType === "text"
          ? { transformResponse: [(d: unknown) => (typeof d === "string" ? d : String(d ?? ""))] }
          : {}),
        validateStatus: () => true,
        headers: options.headers || {}
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers?.location;
        if (typeof loc === "string" && loc.trim() && hop < maxHops) {
          try {
            currentUrl = new URL(loc.trim(), currentUrl).toString();
            continue;
          } catch {
            return null;
          }
        }
      }

      return {
        status: resp.status,
        finalUrl: currentUrl,
        data: resp.data,
        headers: (resp.headers || {}) as Record<string, any>
      };
    } catch {
      return null;
    }
  }
  return null;
}

const SAFE_RASTER_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/x-icon",
  "image/vnd.microsoft.icon"
]);

function normalizeSafeRasterImageMime(rawContentType: string): string | null {
  const mime = rawContentType.split(";")[0]?.trim().toLowerCase() || "";
  if (mime === "application/octet-stream") return "image/jpeg";
  if (SAFE_RASTER_IMAGE_MIMES.has(mime)) return mime === "image/jpg" ? "image/jpeg" : mime;
  return null;
}

// API Routes
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

function sanitizeDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split("?")[0]
    .split(":")[0]
    .toLowerCase();
}

function probePort(ip: string, port: number, timeoutMs = 1200): Promise<{ port: number; service: string; open: boolean }> {
  const serviceMap: Record<number, string> = {
    21: "FTP",
    22: "SSH",
    25: "SMTP",
    53: "DNS",
    80: "HTTP",
    443: "HTTPS",
    3306: "MySQL",
    3389: "RDP",
    8080: "HTTP-ALT"
  };

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ port, service: serviceMap[port] || "TCP", open });
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, ip);
  });
}

async function checkDnsBlacklists(ip: string) {
  if (!net.isIPv4(ip) || isPrivateOrReservedIp(ip)) return [];
  const reversed = ip.split(".").reverse().join(".");
  const zones = [
    { zone: "zen.spamhaus.org", name: "Spamhaus ZEN" },
    { zone: "bl.spamcop.net", name: "SpamCop" },
    { zone: "b.barracudacentral.org", name: "Barracuda" }
  ];

  return Promise.all(
    zones.map(async (item) => {
      try {
        const result = await Promise.race([
          resolve4Async(`${reversed}.${item.zone}`),
          new Promise<string[]>((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000))
        ]);
        return { provider: item.name, listed: Array.isArray(result) && result.length > 0 };
      } catch {
        return { provider: item.name, listed: false };
      }
    })
  );
}

// Username Search
app.post("/api/osint/username", async (req, res) => {
  const { username, mode, categories } = req.body ?? {};
  if (!username || typeof username !== "string" || !username.trim()) {
    return res.status(400).json({ error: "Username is required" });
  }

  const safeMode = mode === "deep" ? "deep" : "standard";
  const safeCategories = Array.isArray(categories)
    ? categories.filter((c): c is string => typeof c === "string" && c.trim().length > 0).slice(0, 12)
    : undefined;

  try {
    const results = await scanUsernameSites(username, {
      mode: safeMode,
      categories: safeCategories && safeCategories.length > 0 ? safeCategories : undefined
    });
    res.json(results);
  } catch {
    res.status(500).json({ error: "USERNAME_SCAN_FAILED" });
  }
});

async function fetchCensysHostIntel(ip: string): Promise<CensysHostIntel | null> {
  const token = (process.env.CENSYS_API_TOKEN || PLATFORM_KEYS.CENSYS_API_TOKEN || "").trim();
  if (!token) return null;
  const orgId = (process.env.CENSYS_ORG_ID || "").trim();
  const baseUrl = `https://api.platform.censys.io/v3/global/asset/host/${encodeURIComponent(ip)}`;
  const url = orgId ? `${baseUrl}?organization_id=${encodeURIComponent(orgId)}` : baseUrl;

  try {
    const resp = await axios.get(url, {
      timeout: 5500,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      },
      validateStatus: () => true
    });
    if (resp.status !== 200 || !resp.data?.result?.resource) return null;
    const r = resp.data.result.resource;

    const rawServices = Array.isArray(r.services) ? r.services : [];
    const services: CensysHostService[] = rawServices.slice(0, 25).map((s: any) => {
      const software = Array.isArray(s.software)
        ? s.software
            .map((sw: any) => [sw.vendor, sw.product, sw.version].filter(Boolean).join(" "))
            .filter(Boolean)
            .slice(0, 4)
        : undefined;
      const certNames = Array.isArray(s.cert?.names)
        ? s.cert.names.map((n: any) => String(n)).slice(0, 8)
        : undefined;
      const bannerPreview =
        typeof s.banner === "string" && s.banner.trim() ? s.banner.trim().slice(0, 140) : undefined;
      return {
        port: Number(s.port || 0),
        protocol: String(s.protocol || "UNKNOWN"),
        transport: String(s.transport_protocol || "tcp").toUpperCase(),
        software: software && software.length > 0 ? software : undefined,
        certNames: certNames && certNames.length > 0 ? certNames : undefined,
        tlsVersion: s.tls?.version_selected ? String(s.tls.version_selected) : undefined,
        bannerPreview
      };
    });

    const reverseDnsNames: string[] = Array.isArray(r.dns?.reverse_dns?.names)
      ? r.dns.reverse_dns.names.map((x: any) => String(x)).slice(0, 15)
      : [];

    const forwardSet = new Set<string>();
    if (Array.isArray(r.dns?.names)) {
      for (const n of r.dns.names) forwardSet.add(String(n));
    }
    if (r.dns?.forward_dns && typeof r.dns.forward_dns === "object") {
      for (const k of Object.keys(r.dns.forward_dns)) forwardSet.add(k);
    }
    const forwardDnsNames = Array.from(forwardSet).slice(0, 35);

    const abuseSet = new Set<string>();
    const orgContacts = r.whois?.organization?.abuse_contacts;
    if (Array.isArray(orgContacts)) {
      for (const c of orgContacts) {
        if (c?.email) abuseSet.add(String(c.email));
      }
    }

    return {
      source: "Censys Platform v3",
      bgpPrefix: r.autonomous_system?.bgp_prefix ? String(r.autonomous_system.bgp_prefix) : undefined,
      serviceCount: Number(r.service_count ?? rawServices.length),
      services,
      reverseDnsNames,
      forwardDnsNames,
      whoisNetName: r.whois?.network?.name ? String(r.whois.network.name) : undefined,
      whoisCidrs: Array.isArray(r.whois?.network?.cidrs)
        ? r.whois.network.cidrs.map((c: any) => String(c)).slice(0, 8)
        : undefined,
      abuseEmails: Array.from(abuseSet)
    };
  } catch {
    return null;
  }
}

// Advanced IP Intelligence
app.get("/api/osint/ip/:ip", async (req, res) => {
  const ip = req.params.ip.trim();
  if (!net.isIP(ip)) {
    return res.status(400).json({ error: "INVALID_IP_FORMAT" });
  }

  const isPublic = !isPrivateOrReservedIp(ip);
  const encodedIp = encodeURIComponent(ip);
  const offline = lookupOfflineIpServer(ip);

  try {
    const [geoPrimary, geoFallback, reverseDns, blacklists, openPorts, censysRes] = await Promise.allSettled([
      isPublic ? axios.get(`https://ipapi.co/${encodedIp}/json/`, { timeout: 4500 }) : Promise.resolve(null),
      isPublic
        ? axios.get(
            `http://ip-api.com/json/${encodedIp}?fields=status,message,continent,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query`,
            { timeout: 3500 }
          )
        : Promise.resolve(null),
      isPublic ? reverseDnsAsync(ip) : Promise.resolve([]),
      isPublic ? checkDnsBlacklists(ip) : Promise.resolve([]),
      isPublic
        ? Promise.all([21, 22, 25, 53, 80, 443, 3306, 3389, 8080].map((p) => probePort(ip, p)))
        : Promise.resolve([]),
      isPublic ? fetchCensysHostIntel(ip) : Promise.resolve(null)
    ]);

    const pData =
      geoPrimary.status === "fulfilled" && geoPrimary.value && !geoPrimary.value.data?.error
        ? geoPrimary.value.data
        : null;
    const fData =
      geoFallback.status === "fulfilled" && geoFallback.value && geoFallback.value.data?.status === "success"
        ? geoFallback.value.data
        : null;
    const censys = censysRes.status === "fulfilled" ? censysRes.value : null;

    if (!offline && !pData && !fData && !censys && isPublic) {
      return res.status(502).json({ error: "NODE_CONN_TIMEOUT" });
    }

    const rdns = reverseDns.status === "fulfilled" && Array.isArray(reverseDns.value) ? reverseDns.value : [];
    if (rdns.length === 0 && fData?.reverse) {
      rdns.push(fData.reverse);
    }
    if (rdns.length === 0 && censys?.reverseDnsNames?.length) {
      rdns.push(...censys.reverseDnsNames);
    }

    const baseGeoSource =
      offline && (pData || fData)
        ? "MaxMind GeoLite2 + ASN Offline + Live Probe"
        : offline
        ? offline.geo_source
        : "Live Geo API";

    res.json({
      ip: pData?.ip || fData?.query || offline?.ip || ip,
      city: pData?.city || fData?.city || offline?.city || (!isPublic ? "JARINGAN LOKAL / PRIVAT" : ""),
      region: pData?.region || fData?.regionName || offline?.region || "",
      country_name: pData?.country_name || fData?.country || offline?.country_name || (!isPublic ? "RFC1918 / Loopback" : ""),
      country_code: pData?.country_code || fData?.countryCode || offline?.country_code || "",
      continent: fData?.continent || "",
      latitude: pData?.latitude ?? fData?.lat ?? offline?.latitude ?? null,
      longitude: pData?.longitude ?? fData?.lon ?? offline?.longitude ?? null,
      org: offline?.org || pData?.org || fData?.org || fData?.isp || censys?.whoisNetName || (!isPublic ? "Private Network Space" : ""),
      isp: offline?.isp || fData?.isp || pData?.org || censys?.whoisNetName || "",
      asn: offline?.asn || pData?.asn || (fData?.as ? String(fData.as).split(" ")[0] : ""),
      asname: offline?.asname || fData?.asname || fData?.as || "",
      timezone: offline?.timezone || pData?.timezone || fData?.timezone || "",
      postal: offline?.postal || pData?.postal || fData?.zip || "",
      is_public: isPublic,
      is_proxy: Boolean(offline?.is_proxy || fData?.proxy),
      is_hosting: Boolean(offline?.is_hosting || fData?.hosting),
      is_mobile: Boolean(offline?.is_mobile || fData?.mobile),
      is_tor: Boolean(offline?.is_tor),
      cloud_provider: offline?.cloud_provider || null,
      geo_source: censys ? `${baseGeoSource} + Censys v3` : baseGeoSource,
      reverse_dns: rdns,
      blacklists: blacklists.status === "fulfilled" ? blacklists.value : [],
      open_ports: openPorts.status === "fulfilled" ? openPorts.value : [],
      censys
    });
  } catch {
    if (offline) {
      return res.json({
        ...offline,
        continent: "",
        is_public: isPublic,
        reverse_dns: [],
        blacklists: [],
        open_ports: []
      });
    }
    res.status(500).json({ error: "NODE_CONN_TIMEOUT" });
  }
});

// DNS Lookup
app.get("/api/osint/dns/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  try {
    const types: (keyof typeof dns)[] = [
      "resolve4",
      "resolve6",
      "resolveMx",
      "resolveTxt",
      "resolveNs",
      "resolveCname"
    ];
    const results = await Promise.all(
      types.map(async (type) => {
        try {
          const resolver = promisify(dns[type] as any);
          const data = await resolver(domain);
          const typeLabel = type.replace("resolve", "").toUpperCase();
          if (Array.isArray(data)) {
            return data.map((val: any) => ({
              type: typeLabel === "4" ? "A" : typeLabel === "6" ? "AAAA" : typeLabel,
              value: typeof val === "string" ? val : JSON.stringify(val)
            }));
          }
          return [];
        } catch {
          return [];
        }
      })
    );

    const flatResults = results.flat();
    if (flatResults.length === 0) {
      const lookup = promisify(dns.lookup);
      const { address } = await lookup(domain);
      return res.json([{ type: "A", value: address }]);
    }

    res.json(flatResults);
  } catch {
    res.status(500).json({ error: "DNS_UNRESOLVABLE_OR_TIMEOUT" });
  }
});

// WHOIS / RDAP
app.get("/api/osint/whois/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  const encodedDomain = encodeURIComponent(domain);
  const providers = [
    `https://rdap.org/domain/${encodedDomain}`,
    `https://whoisjs.com/api/v1/whois?domain=${encodedDomain}`
  ];

  for (const url of providers) {
    try {
      const response = await axios.get(url, { timeout: 15000 });
      if (response.data && Object.keys(response.data).length > 0) {
        return res.json(response.data);
      }
    } catch {
      continue;
    }
  }

  res.status(500).json({ error: "REGISTRY_TIMEOUT_OR_BLOCKED" });
});

function inspectTlsCertificate(domain: string, resolvedIp: string): Promise<any> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      {
        host: resolvedIp,
        port: 443,
        servername: domain,
        rejectUnauthorized: false
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(true);
          const protocol = socket.getProtocol();
          const cipher = socket.getCipher();
          if (!cert || Object.keys(cert).length === 0) {
            socket.end();
            return resolve(null);
          }

          const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;

          const sans = cert.subjectaltname
            ? cert.subjectaltname
                .split(",")
                .map((s) => s.trim().replace(/^DNS:/i, ""))
                .slice(0, 30)
            : [];

          socket.end();
          resolve({
            subject: cert.subject?.CN || domain,
            issuer: cert.issuer?.O || cert.issuer?.CN || "Unknown",
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
            authorized: socket.authorized,
            protocol: protocol || null,
            cipher: cipher?.name || null,
            serialNumber: cert.serialNumber || null,
            sans
          });
        } catch {
          socket.destroy();
          resolve(null);
        }
      }
    );

    socket.setTimeout(5000);
    socket.on("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}

// Advanced Domain Intelligence (SSL, HTTP Security Headers, Subdomains via crt.sh, robots.txt/security.txt)
app.get("/api/osint/domain-intel/:domain", async (req, res) => {
  const domain = sanitizeDomain(req.params.domain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "INVALID_DOMAIN_FORMAT" });
  }

  const resolvedIp = await resolvePublicDomain(domain);
  if (!resolvedIp) {
    return res.status(400).json({ error: "DOMAIN_UNRESOLVABLE_OR_PRIVATE" });
  }

  const [sslRes, httpRes, crtRes, robotsRes, secTxtRes] = await Promise.allSettled([
    inspectTlsCertificate(domain, resolvedIp),
    fetchPublicStrictResponse(`https://${domain}/`, {
      timeoutMs: 6000,
      maxHops: 3,
      maxBytes: 1024 * 1024,
      responseType: "text",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; JST-OSINT/1.0)" }
    }),
    axios.get(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`, {
      timeout: 8000,
      maxRedirects: 0,
      headers: { Accept: "application/json" }
    }),
    fetchPublicStrictResponse(`https://${domain}/robots.txt`, {
      timeoutMs: 4000,
      maxHops: 2,
      maxBytes: 256 * 1024,
      responseType: "text"
    }),
    fetchPublicStrictResponse(`https://${domain}/.well-known/security.txt`, {
      timeoutMs: 4000,
      maxHops: 2,
      maxBytes: 256 * 1024,
      responseType: "text"
    })
  ]);

  let httpInfo: any = null;
  if (httpRes.status === "fulfilled" && httpRes.value) {
    const headers = httpRes.value.headers || {};
    const headerChecklist = [
      { key: "strict-transport-security", label: "HSTS", present: Boolean(headers["strict-transport-security"]), value: headers["strict-transport-security"] || null },
      { key: "content-security-policy", label: "CSP", present: Boolean(headers["content-security-policy"]), value: headers["content-security-policy"] || null },
      { key: "x-frame-options", label: "X-Frame-Options", present: Boolean(headers["x-frame-options"]), value: headers["x-frame-options"] || null },
      { key: "x-content-type-options", label: "X-Content-Type-Options", present: Boolean(headers["x-content-type-options"]), value: headers["x-content-type-options"] || null },
      { key: "referrer-policy", label: "Referrer-Policy", present: Boolean(headers["referrer-policy"]), value: headers["referrer-policy"] || null },
      { key: "permissions-policy", label: "Permissions-Policy", present: Boolean(headers["permissions-policy"]), value: headers["permissions-policy"] || null }
    ];
    const presentCount = headerChecklist.filter((h) => h.present).length;
    httpInfo = {
      statusCode: httpRes.value.status,
      finalUrl: httpRes.value.finalUrl || `https://${domain}/`,
      server: headers["server"] || null,
      poweredBy: headers["x-powered-by"] || null,
      securityScore: Math.round((presentCount / headerChecklist.length) * 100),
      securityHeaders: headerChecklist
    };
  }

  let subdomains: string[] = [];
  if (crtRes.status === "fulfilled" && Array.isArray(crtRes.value.data)) {
    const subSet = new Set<string>();
    for (const entry of crtRes.value.data) {
      const nameVal = String(entry?.name_value || "");
      for (const line of nameVal.split("\n")) {
        const cleaned = line.trim().toLowerCase().replace(/^\*\./, "");
        if (cleaned && cleaned.endsWith(domain) && cleaned !== domain) {
          subSet.add(cleaned);
        }
      }
      if (subSet.size >= 100) break;
    }
    subdomains = Array.from(subSet).sort();
  }

  let robotsDisallow: string[] = [];
  let sitemaps: string[] = [];
  if (
    robotsRes.status === "fulfilled" &&
    robotsRes.value &&
    robotsRes.value.status === 200 &&
    typeof robotsRes.value.data === "string"
  ) {
    const lines = robotsRes.value.data.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^disallow:/i.test(trimmed)) {
        const val = trimmed.replace(/^disallow:\s*/i, "").trim();
        if (val) robotsDisallow.push(val);
      } else if (/^sitemap:/i.test(trimmed)) {
        const val = trimmed.replace(/^sitemap:\s*/i, "").trim();
        if (val) sitemaps.push(val);
      }
    }
    robotsDisallow = Array.from(new Set(robotsDisallow)).slice(0, 30);
    sitemaps = Array.from(new Set(sitemaps)).slice(0, 10);
  }

  const securityTxt =
    secTxtRes.status === "fulfilled" &&
    secTxtRes.value &&
    secTxtRes.value.status === 200 &&
    typeof secTxtRes.value.data === "string" &&
    secTxtRes.value.data.toLowerCase().includes("contact:")
      ? secTxtRes.value.data.slice(0, 1000)
      : null;

  const offlineIp = lookupOfflineIpServer(resolvedIp);

  res.json({
    domain,
    resolvedIp,
    resolvedIpInfo: offlineIp
      ? {
          country_code: offlineIp.country_code,
          country_name: offlineIp.country_name,
          city: offlineIp.city,
          asn: offlineIp.asn,
          org: offlineIp.org,
          cloud_provider: offlineIp.cloud_provider,
          is_tor: offlineIp.is_tor
        }
      : null,
    ssl: sslRes.status === "fulfilled" ? sslRes.value : null,
    http: httpInfo,
    subdomains,
    robotsDisallow,
    sitemaps,
    securityTxt
  });
});

// Advanced OSINT Industries-Grade Reverse Email Lookup
async function runServerEmailIntel(email: string): Promise<EmailIntelResult> {
  const norm = normalizeCanonicalEmail(email);
  const domain = norm.domain;
  const encodedEmail = encodeURIComponent(norm.rawLower);
  const encodedCanonical = encodeURIComponent(norm.canonicalEmail);
  const md5 = crypto.createHash("md5").update(norm.rawLower).digest("hex");
  const sha1 = crypto.createHash("sha1").update(norm.rawLower).digest("hex");
  const sha256 = crypto.createHash("sha256").update(norm.rawLower).digest("hex");
  const canonicalMd5 = crypto.createHash("md5").update(norm.canonicalEmail).digest("hex");

  const [
    mxRes,
    txtRes,
    dmarcRes,
    mtaStsRes,
    gravatarRes,
    libravatarRes,
    analyticsRes,
    checkEmailRes,
    githubUsersRes,
    githubCommitsRes,
    gitlabRes,
    openPgpRes,
    ubuntuPgpRes,
    protonPksRes,
    googleCalRes,
    msAuthRes,
    duolingoRes,
    hudsonRes,
    emailRepRes,
    twitterRes,
    spotifySignupRes,
    adobeRes,
    anydoRes,
    plurkRes,
    mailruRes,
    ramblerRes
  ] = await Promise.allSettled([
    resolveMxAsync(domain),
    resolveTxtAsync(domain).catch(() => []),
    resolveTxtAsync(`_dmarc.${domain}`).catch(() => []),
    resolveTxtAsync(`_mta-sts.${domain}`).catch(() => []),
    axios.get(`https://en.gravatar.com/${canonicalMd5}.json`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      timeout: 5000,
      validateStatus: () => true
    }),
    axios.get(`https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`, {
      timeout: 4500,
      responseType: "arraybuffer",
      validateStatus: () => true
    }),
    axios.get(`https://api.xposedornot.com/v1/breach-analytics?email=${encodedEmail}`, {
      timeout: 11000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/json"
      }
    }),
    axios.get(`https://api.xposedornot.com/v1/check-email/${encodedEmail}`, {
      timeout: 11000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/json"
      }
    }),
    axios.get(`https://api.github.com/search/users?q=${encodeURIComponent(`${norm.rawLower} in:email`)}`, {
      timeout: 5500,
      headers: getServerGitHubHeaders(),
      validateStatus: () => true
    }),
    axios.get(`https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${norm.rawLower}`)}&per_page=5`, {
      timeout: 6000,
      headers: getServerGitHubHeaders("application/vnd.github.cloak-preview+json,application/vnd.github+json"),
      validateStatus: () => true
    }),
    axios.get(`https://gitlab.com/api/v4/users?search=${encodedEmail}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?search=${encodedEmail}`),
      validateStatus: () => true
    }),
    axios.get(`https://keys.openpgp.org/vks/v1/by-email/${encodedEmail}`, {
      timeout: 4500,
      validateStatus: () => true
    }),
    axios.get(`https://keyserver.ubuntu.com/pks/lookup?op=index&options=mr&search=${encodedEmail}`, {
      timeout: 6000,
      responseType: "text",
      validateStatus: () => true
    }),
    axios.get(`https://api.protonmail.ch/pks/lookup?op=index&search=${encodedEmail}`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true
    }),
    axios.get(`https://calendar.google.com/calendar/ical/${encodedCanonical}/public/basic.ics`, {
      timeout: 5500,
      responseType: "text",
      validateStatus: () => true,
      headers: { "User-Agent": "Mozilla/5.0" }
    }),
    axios.post(
      "https://login.microsoftonline.com/common/GetCredentialType",
      { username: norm.rawLower, isOtherIdpSupported: true, checkPhones: false, isRemoteNGCSupported: false },
      {
        timeout: 5500,
        validateStatus: () => true,
        headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0" }
      }
    ),
    axios.get(`https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders(`https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`)
    }),
    axios.get(`https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodedEmail}`, {
      timeout: 7500,
      validateStatus: () => true,
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
    }),
    axios.get(`https://emailrep.io/${encodedEmail}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT-Suite" }
    }),
    axios.get(`https://api.twitter.com/i/users/email_available.json?email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://api.twitter.com/i/users/email_available.json")
    }),
    axios.get(`https://spclient.wg.spotify.com/signup/public/v1/account?validate=1&email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://spclient.wg.spotify.com/signup/public/v1/account")
    }),
    axios.post(
      "https://auth.services.adobe.com/signin/v2/users/accounts",
      { username: norm.rawLower },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://auth.services.adobe.com/signin/v2/users/accounts"),
          "Content-Type": "application/json",
          "x-ims-clientid": "SunbreakWebUI1"
        }
      }
    ),
    axios.post(
      "https://sm-prod2.any.do/check_email",
      { email: norm.rawLower },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://sm-prod2.any.do/check_email"),
          "Content-Type": "application/json"
        }
      }
    ),
    axios.post("https://www.plurk.com/Users/isEmailFound", `email=${encodedEmail}`, {
      timeout: 5000,
      responseType: "text",
      validateStatus: () => true,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36"
      }
    }),
    axios.get(`https://account.mail.ru/api/v1/user/exists?email=${encodedEmail}`, {
      timeout: 5000,
      validateStatus: () => true,
      headers: buildBrowserJsonHeaders("https://account.mail.ru/api/v1/user/exists")
    }),
    axios.post(
      "https://id.rambler.ru/jsonrpc",
      { method: "Rambler::Id::get_email_account_info", params: [{ email: norm.rawLower }], rpc: "2.0" },
      {
        timeout: 5000,
        validateStatus: () => true,
        headers: {
          ...buildBrowserJsonHeaders("https://id.rambler.ru/jsonrpc"),
          "Content-Type": "application/json"
        }
      }
    )
  ]);

  const mxRecords =
    mxRes.status === "fulfilled" && Array.isArray(mxRes.value)
      ? mxRes.value.sort((a, b) => a.priority - b.priority).map((m) => `${m.exchange} (prio ${m.priority})`)
      : [];
  const mxHosts = mxRes.status === "fulfilled" && Array.isArray(mxRes.value) ? mxRes.value.map((m) => m.exchange) : [];

  const flatTxt =
    txtRes.status === "fulfilled" && Array.isArray(txtRes.value)
      ? txtRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const flatDmarc =
    dmarcRes.status === "fulfilled" && Array.isArray(dmarcRes.value)
      ? dmarcRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const flatMtaSts =
    mtaStsRes.status === "fulfilled" && Array.isArray(mtaStsRes.value)
      ? mtaStsRes.value.map((chunks) => (Array.isArray(chunks) ? chunks.join("") : String(chunks)))
      : [];
  const { spf, dmarc, dmarcPolicy } = parseSpfAndDmarc(flatTxt, flatDmarc);
  const hasMtaSts = flatMtaSts.some((r) => /v=STSv1/i.test(r));

  const provider = detectEmailProviderAdvanced(domain, mxHosts);

  const gravatar =
    gravatarRes.status === "fulfilled" &&
    gravatarRes.value.status === 200 &&
    gravatarRes.value.data?.entry?.length > 0
      ? gravatarRes.value.data.entry[0]
      : null;

  const libravatarUrl = `https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`;
  const libravatarFound = libravatarRes.status === "fulfilled" && libravatarRes.value.status === 200;

  let breaches: string[] = [];
  let breachDetails: NonNullable<EmailIntelResult["breachDetails"]> = [];
  let riskScore: number | null = null;
  let riskLabel: string | null = null;

  if (analyticsRes.status === "fulfilled" && analyticsRes.value.data) {
    const aData = analyticsRes.value.data;
    const exposedDetails = aData?.ExposedBreaches?.breaches_details;
    if (Array.isArray(exposedDetails)) {
      breachDetails = exposedDetails.map((b: any) => ({
        name: b.breach || b.domain || "Unknown",
        domain: b.domain || "",
        date: b.xposed_date || "",
        records: b.xposed_records || 0,
        dataClasses: b.xposed_data || "",
        industry: b.industry || "",
        passwordRisk: b.password_risk || "",
        details: b.details || ""
      }));
      breaches = breachDetails.map((b) => b.name);
    }
    const risk = aData?.BreachMetrics?.risk?.[0];
    if (risk) {
      riskScore = risk.risk_score ?? null;
      riskLabel = risk.risk_label ?? null;
    }
  }

  if (breaches.length === 0 && checkEmailRes.status === "fulfilled" && checkEmailRes.value.data?.breaches) {
    breaches = Array.isArray(checkEmailRes.value.data.breaches)
      ? checkEmailRes.value.data.breaches.flat()
      : [];
  }

  // GitHub User + Commit Search correlation
  let githubProfile: EmailIntelResult["githubProfile"] = null;
  const commitAuthors: { name: string; repo: string; date?: string }[] = [];
  if (githubCommitsRes.status === "fulfilled" && githubCommitsRes.value.status === 200 && Array.isArray(githubCommitsRes.value.data?.items)) {
    for (const item of githubCommitsRes.value.data.items.slice(0, 5)) {
      const name = item?.commit?.author?.name;
      const repo = item?.repository?.full_name;
      const date = item?.commit?.author?.date;
      if (name && repo) commitAuthors.push({ name: String(name), repo: String(repo), date: date ? String(date) : undefined });
      if (!githubProfile && item?.author?.login) {
        githubProfile = {
          login: String(item.author.login),
          name: name ? String(name) : undefined,
          avatarUrl: sanitizeHttpUrl(item.author.avatar_url),
          profileUrl: sanitizeHttpUrl(item.author.html_url)
        };
      }
    }
  }
  if (githubUsersRes.status === "fulfilled" && githubUsersRes.value.status === 200 && githubUsersRes.value.data?.items?.length > 0) {
    const gh = githubUsersRes.value.data.items[0];
    githubProfile = {
      login: gh.login,
      name: githubProfile?.name,
      avatarUrl: sanitizeHttpUrl(gh.avatar_url),
      profileUrl: sanitizeHttpUrl(gh.html_url),
      commitAuthors: commitAuthors.length > 0 ? commitAuthors : undefined
    };
  } else if (githubProfile && commitAuthors.length > 0) {
    githubProfile.commitAuthors = commitAuthors;
  }

  // GitLab correlation
  let gitlabProfile: EmailIntelResult["gitlabProfile"] = null;
  if (gitlabRes.status === "fulfilled" && gitlabRes.value.status === 200 && Array.isArray(gitlabRes.value.data) && gitlabRes.value.data.length > 0) {
    const exactOrFirst =
      gitlabRes.value.data.find((u: any) => String(u?.username || "").toLowerCase() === norm.localPart) ||
      gitlabRes.value.data[0];
    if (exactOrFirst?.username) {
      gitlabProfile = {
        id: Number(exactOrFirst.id || 0),
        username: String(exactOrFirst.username),
        name: String(exactOrFirst.name || exactOrFirst.username),
        state: String(exactOrFirst.state || "active"),
        avatarUrl: sanitizeHttpUrl(exactOrFirst.avatar_url),
        profileUrl: sanitizeHttpUrl(exactOrFirst.web_url)
      };
    }
  }

  // PGP Keyservers (Ubuntu + OpenPGP.org + Proton PKS)
  const pgpKeys: PgpKeyRecord[] = [];
  if (ubuntuPgpRes.status === "fulfilled" && ubuntuPgpRes.value.status === 200 && typeof ubuntuPgpRes.value.data === "string") {
    pgpKeys.push(...parsePksMachineReadable(ubuntuPgpRes.value.data, "Ubuntu Keyserver"));
  }
  let protonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let protonKeyInfo: EmailIntelResult["protonKeyInfo"] = { found: false };
  if (protonPksRes.status === "fulfilled") {
    if (protonPksRes.value.status === 200 && typeof protonPksRes.value.data === "string") {
      const protonKeys = parsePksMachineReadable(protonPksRes.value.data, "ProtonMail Keyserver");
      if (protonKeys.length > 0) {
        protonStatus = "found";
        protonKeyInfo = {
          found: true,
          fingerprint: protonKeys[0].fingerprint,
          createdAt: protonKeys[0].createdAt,
          keyBits: protonKeys[0].algorithm
        };
        pgpKeys.push(...protonKeys);
      }
    } else if (protonPksRes.value.status === 429) {
      protonStatus = "rate_limited";
    }
  } else {
    protonStatus = "error";
  }

  const openPgpFound =
    openPgpRes.status === "fulfilled" &&
    openPgpRes.value.status === 200 &&
    typeof openPgpRes.value.data === "string" &&
    openPgpRes.value.data.includes("BEGIN PGP PUBLIC KEY BLOCK");
  if (openPgpFound && pgpKeys.length === 0) {
    pgpKeys.push({
      source: "OpenPGP.org",
      keyId: "Verified VKS Key",
      fingerprint: "Tersedia di keys.openpgp.org",
      uids: [norm.rawLower],
      emailsFound: [norm.rawLower]
    });
  }

  // Microsoft Auth Check
  let microsoftAuth: EmailIntelResult["microsoftAuth"] = { checked: false, exists: false };
  if (msAuthRes.status === "fulfilled" && msAuthRes.value.status === 200 && msAuthRes.value.data) {
    const ms = msAuthRes.value.data;
    const ifExists = Number(ms.IfExistsResult);
    const exists = ifExists === 0 || ifExists === 5 || ifExists === 6;
    const accountType: NonNullable<EmailIntelResult["microsoftAuth"]>["accountType"] =
      ifExists === 0
        ? ms.EstsProperties?.UserTenantBranding
          ? "Managed/EntraID"
          : "Personal"
        : ifExists === 5 || ifExists === 6
        ? "Federated"
        : "Unknown";
    microsoftAuth = {
      checked: true,
      exists,
      accountType,
      federationBrand: ms.Credentials?.FederationRedirectUrl ? "Federated IdP" : ms.FederationBrandName || undefined
    };
  }

  // Duolingo Check
  let duolingoStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let duolingoProfile: EmailIntelResult["duolingoProfile"] = null;
  if (duolingoRes.status === "fulfilled") {
    if (duolingoRes.value.status === 200 && Array.isArray(duolingoRes.value.data?.users)) {
      if (duolingoRes.value.data.users.length > 0) {
        const u = duolingoRes.value.data.users[0];
        duolingoStatus = "found";
        duolingoProfile = {
          username: String(u.username || ""),
          name: u.name ? String(u.name) : undefined,
          id: u.id ? Number(u.id) : undefined,
          creationDate: u.creationDate ? new Date(Number(u.creationDate) * 1000).toISOString() : undefined,
          streak: typeof u.streak === "number" ? u.streak : undefined,
          learningLanguage: u.learningLanguageString ? String(u.learningLanguageString) : undefined,
          avatarUrl: sanitizeHttpUrl(u.picture ? `https:${u.picture}/xxlarge` : undefined)
        };
      }
    } else if (duolingoRes.value.status === 403 || duolingoRes.value.status === 429) {
      duolingoStatus = "rate_limited";
    }
  } else {
    duolingoStatus = "error";
  }

  // Hudson Rock Cavalier Infostealer Check
  let hudsonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let infostealerIntel: EmailIntelResult["infostealerIntel"] = {
    checked: false,
    compromised: false,
    totalLogs: 0,
    logs: []
  };
  if (hudsonRes.status === "fulfilled") {
    if (hudsonRes.value.status === 200 && hudsonRes.value.data) {
      const parsedHr = parseHudsonRockEmailResponse(hudsonRes.value.data);
      infostealerIntel = { checked: true, ...parsedHr };
      hudsonStatus = parsedHr.compromised ? "found" : "not_found";
    } else if (hudsonRes.value.status === 429) {
      hudsonStatus = "rate_limited";
    }
  } else {
    hudsonStatus = "error";
  }

  // EmailRep.io
  let emailRepStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let emailRep: EmailIntelResult["emailRep"] = null;
  let emailRepSummary: string | undefined;
  if (emailRepRes.status === "fulfilled") {
    if (emailRepRes.value.status === 200 && emailRepRes.value.data?.reputation) {
      const er = emailRepRes.value.data;
      const det = er.details || {};
      emailRepStatus = "found";
      emailRep = {
        reputation: String(er.reputation),
        suspicious: Boolean(er.suspicious),
        references: Number(er.references || 0),
        blacklisted: Boolean(det.blacklisted),
        maliciousActivity: Boolean(det.malicious_activity),
        credentialsLeaked: Boolean(det.credentials_leaked),
        dataBreach: Boolean(det.data_breach),
        domainExists: Boolean(det.domain_exists),
        domainReputation: String(det.domain_reputation || "unknown"),
        firstSeen: det.first_seen || undefined,
        lastSeen: det.last_seen || undefined,
        profiles: Array.isArray(det.profiles) ? det.profiles.map(String) : []
      };
      emailRepSummary = `Reputasi: ${er.reputation.toUpperCase()} · ${er.references || 0} referensi${
        emailRep.profiles.length > 0 ? ` · Profil: ${emailRep.profiles.join(", ")}` : ""
      }`;
    } else if (emailRepRes.value.status === 429) {
      emailRepStatus = "rate_limited";
    }
  } else {
    emailRepStatus = "error";
  }

  // Google Calendar & Ecosystem
  const calIcs =
    googleCalRes.status === "fulfilled" && googleCalRes.value.status === 200 && typeof googleCalRes.value.data === "string"
      ? googleCalRes.value.data
      : null;
  const calParsed = calIcs ? parseGoogleCalendarIcs(calIcs) : { found: false, calendarName: null, calendarTimezone: null, events: [] };

  const googleEcosystem = buildGoogleEcosystemIntel({
    query: norm.rawLower,
    queryType: "email",
    email: norm.canonicalEmail,
    gaiaId: null,
    isGoogleHosted: provider.includes("Google"),
    calendarIcsText: calIcs,
    gravatar,
    pgpKeys
  });

  const toSilentRaw = (res: PromiseSettledResult<{ status: number; data: any }>) =>
    res.status === "fulfilled" ? { status: res.value.status, data: res.value.data } : null;

  const extraSilentProbes = parseSilentAccountProbes({
    twitter: toSilentRaw(twitterRes),
    spotify: toSilentRaw(spotifySignupRes),
    adobe: toSilentRaw(adobeRes),
    anydo: toSilentRaw(anydoRes),
    plurk: toSilentRaw(plurkRes),
    mailru: toSilentRaw(mailruRes),
    rambler: toSilentRaw(ramblerRes)
  });

  const accountChecks = buildEmailPlatformProbes({
    email: norm.rawLower,
    gravatar,
    libravatarFound,
    libravatarUrl,
    githubProfile,
    gitlabProfile,
    duolingoStatus,
    duolingoProfile,
    microsoftAuth,
    protonStatus,
    protonKeyInfo,
    ubuntuPgpCount: pgpKeys.filter((k) => k.source === "Ubuntu Keyserver").length,
    openPgpFound,
    googleCalendarFound: calParsed.found,
    googleCalendarName: calParsed.calendarName,
    hudsonStatus,
    hudsonTotalLogs: infostealerIntel.totalLogs,
    emailRepStatus,
    emailRepSummary,
    extraSilentProbes
  });

  const payload: EmailIntelResult = {
    email: norm.rawLower,
    localPart: norm.localPart,
    canonicalEmail: norm.canonicalEmail,
    hashes: { md5, sha1, sha256 },
    breaches,
    breachDetails,
    riskScore,
    riskLabel,
    gravatar,
    libravatarUrl: libravatarFound ? libravatarUrl : null,
    githubProfile,
    gitlabProfile,
    duolingoProfile,
    microsoftAuth,
    protonKeyInfo,
    emailRep,
    infostealerIntel,
    pgpKeyFound: pgpKeys.length > 0 || openPgpFound,
    pgpKeys,
    accountChecks,
    googleEcosystem,
    derivedHandles: norm.derivedHandles,
    validation: {
      domain,
      hasMx: mxRecords.length > 0,
      mxRecords,
      isDisposable: EXPANDED_DISPOSABLE_DOMAINS.has(domain),
      provider,
      spf,
      dmarc,
      dmarcPolicy,
      hasMtaSts
    }
  };

  return payload;
}

app.get("/api/osint/email/:email", async (req, res) => {
  const email = req.params.email.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Format email tidak valid." });
  }
  const payload = await runServerEmailIntel(email);
  res.json(payload);
});

async function probeServerYouTubeChannel(localPart: string) {
  const cleaned = localPart.replace(/[^a-zA-Z0-9._-]/g, "");
  const stripped = cleaned.replace(/[._-]/g, "");
  const candidates = Array.from(new Set([cleaned, stripped].filter((s) => s.length >= 3))).slice(0, 2);
  for (const handle of candidates) {
    try {
      const resp = await axios.get(`https://www.youtube.com/@${encodeURIComponent(handle)}`, {
        timeout: 6500,
        responseType: "text",
        validateStatus: () => true,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      const parsed = parseYouTubeChannelHtml(String(resp.data || ""), handle, resp.status);
      if (parsed.found) return parsed;
    } catch {
      // try next candidate
    }
  }
  return { checked: true, found: false };
}

async function probeServerGoogleMapsContrib(gaiaId: string) {
  try {
    const resp = await axios.get(`https://www.google.com/maps/contrib/${encodeURIComponent(gaiaId)}?hl=en`, {
      timeout: 7000,
      responseType: "text",
      validateStatus: () => true,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "CONSENT=YES+cb.20210720-07-p0.en+FX+410; SOCS=CAISHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg"
      }
    });
    return parseGoogleMapsContribHtml(String(resp.data || ""), gaiaId, resp.status);
  } catch {
    return { checked: true, found: false, profileUrl: `https://www.google.com/maps/contrib/${gaiaId}` };
  }
}

async function probeServerBloggerProfile(gaiaId: string) {
  try {
    const resp = await axios.get(`https://www.blogger.com/profile/${encodeURIComponent(gaiaId)}`, {
      timeout: 6000,
      responseType: "text",
      validateStatus: () => true,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36"
      }
    });
    return parseBloggerProfileHtml(String(resp.data || ""), gaiaId, resp.status);
  } catch {
    return { checked: true, found: false, url: `https://www.blogger.com/profile/${gaiaId}` };
  }
}

// Google GAIA ID & Ecosystem Forensics Endpoint
app.post("/api/osint/google-gaia", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw) {
    return res.status(400).json({ error: "Masukkan Email Google/Gmail atau 21-digit GAIA ID." });
  }

  const isGaia = /^\d{18,23}$/.test(raw);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  if (!isGaia && !isEmail) {
    return res.status(400).json({ error: "Format tidak valid. Gunakan alamat email atau ID numerik GAIA Google (18–23 digit)." });
  }

  if (isGaia) {
    const [mapsContrib, blogger, wbPlusRes, wbMapsRes] = await Promise.all([
      probeServerGoogleMapsContrib(raw),
      probeServerBloggerProfile(raw),
      axios
        .get(
          `https://web.archive.org/cdx/search/cdx?url=plus.google.com/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
          { timeout: 6500, validateStatus: () => true }
        )
        .catch(() => null),
      axios
        .get(
          `https://web.archive.org/cdx/search/cdx?url=google.com/maps/contrib/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
          { timeout: 6500, validateStatus: () => true }
        )
        .catch(() => null)
    ]);

    return res.json(
      buildGoogleEcosystemIntel({
        query: raw,
        queryType: "gaia_id",
        email: null,
        gaiaId: raw,
        googleMapsContrib: mapsContrib,
        bloggerProfile: blogger,
        waybackResponses: [
          {
            label: "Wayback Google+ Legacy Profile",
            targetUrl: `https://plus.google.com/${raw}`,
            data: wbPlusRes && wbPlusRes.status === 200 ? wbPlusRes.data : null
          },
          {
            label: "Wayback Google Maps Contributor",
            targetUrl: `https://www.google.com/maps/contrib/${raw}`,
            data: wbMapsRes && wbMapsRes.status === 200 ? wbMapsRes.data : null
          }
        ]
      })
    );
  }

  const norm = normalizeCanonicalEmail(raw);
  const [emailIntel, ytChannel] = await Promise.all([
    runServerEmailIntel(norm.rawLower),
    probeServerYouTubeChannel(norm.localPart)
  ]);

  const discoveredGaia = emailIntel.googleEcosystem?.gaiaId || null;
  let mapsContrib = null;
  let bloggerProfile = null;
  if (discoveredGaia) {
    [mapsContrib, bloggerProfile] = await Promise.all([
      probeServerGoogleMapsContrib(discoveredGaia),
      probeServerBloggerProfile(discoveredGaia)
    ]);
  }

  res.json(
    buildGoogleEcosystemIntel({
      query: norm.rawLower,
      queryType: "email",
      email: norm.canonicalEmail,
      gaiaId: discoveredGaia,
      isGoogleHosted: Boolean(emailIntel.validation?.provider?.includes("Google")),
      providerLabel: emailIntel.validation?.provider,
      calendarParsed: emailIntel.googleEcosystem
        ? {
            found: emailIntel.googleEcosystem.publicCalendarFound,
            calendarName: emailIntel.googleEcosystem.calendarName || null,
            calendarTimezone: emailIntel.googleEcosystem.calendarTimezone || null,
            events: emailIntel.googleEcosystem.calendarEvents || []
          }
        : null,
      gravatar: emailIntel.gravatar,
      libravatarUrl: emailIntel.libravatarUrl,
      pgpKeys: emailIntel.pgpKeys,
      youtubeChannel: ytChannel,
      googleMapsContrib: mapsContrib,
      bloggerProfile,
      githubProfile: emailIntel.githubProfile,
      gitlabProfile: emailIntel.gitlabProfile,
      duolingoProfile: emailIntel.duolingoProfile,
      platformHits: emailIntel.accountChecks,
      breaches: emailIntel.breaches,
      infostealerCount: emailIntel.infostealerIntel?.totalLogs || 0
    })
  );
});

// Nominatim OpenStreetMap Geocoder Proxy for Location Strings discovered on profiles
app.get("/api/osint/geocode", async (req, res) => {
  const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";
  if (!q || q.length < 2) {
    return res.status(400).json({ error: "Query lokasi tidak valid." });
  }
  try {
    const resp = await axios.get(
      `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(q)}`,
      {
        timeout: 6000,
        headers: {
          "User-Agent": "JST-OSINT-Geospatial/1.0",
          Accept: "application/json"
        }
      }
    );
    const items = Array.isArray(resp.data)
      ? resp.data.map((it: any) => ({
          displayName: String(it.display_name || q),
          lat: Number(it.lat),
          lon: Number(it.lon),
          type: String(it.type || "place")
        }))
      : [];
    res.json(items.filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lon)));
  } catch {
    res.status(502).json({ error: "GEOCODER_UNAVAILABLE" });
  }
});

// Telegram Forensics Prober (Bot Token getMe/getWebhookInfo/getUpdates, Numeric ID Estimator, Public Profile/Invite)
app.post("/api/osint/telegram-forensics", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw) {
    return res.status(400).json({ error: "Masukkan Bot Token, Telegram User ID, @username, atau link t.me/+invite." });
  }

  const parsed = classifyTelegramInput(raw);

  if (parsed.type === "bot_token" && parsed.botToken) {
    const token = parsed.botToken;
    const base = `https://api.telegram.org/bot${token}`;
    const [meRes, whRes, updRes] = await Promise.allSettled([
      axios.get(`${base}/getMe`, { timeout: 6500, validateStatus: () => true }),
      axios.get(`${base}/getWebhookInfo`, { timeout: 6500, validateStatus: () => true }),
      axios.get(`${base}/getUpdates?limit=25`, { timeout: 6500, validateStatus: () => true })
    ]);

    const meData = meRes.status === "fulfilled" ? meRes.value.data : null;
    const whData = whRes.status === "fulfilled" ? whRes.value.data : null;
    const updData = updRes.status === "fulfilled" ? updRes.value.data : null;
    const result: TelegramForensicsResult = buildTelegramBotInspectionResult(token, meData, whData, updData);
    return res.json(result);
  }

  if (parsed.type === "numeric_id" && parsed.numericId) {
    const result: TelegramForensicsResult = {
      query: parsed.numericId,
      inputType: "numeric_id",
      status: "found",
      numericIdAnalysis: estimateTelegramIdCreation(parsed.numericId)
    };
    return res.json(result);
  }

  if (parsed.type === "invite_link" && parsed.inviteUrl) {
    try {
      const resp = await axios.get(parsed.inviteUrl, {
        timeout: 6500,
        responseType: "text",
        headers: buildBrowserHtmlHeaders(parsed.inviteUrl),
        validateStatus: () => true
      });
      const profile =
        resp.status === 200 && typeof resp.data === "string"
          ? parseTelegramPublicHtml(resp.data, parsed.inviteUrl, "invite_link")
          : null;
      const result: TelegramForensicsResult = {
        query: parsed.inviteUrl,
        inputType: "invite_link",
        status: profile ? "found" : "not_found",
        publicProfile: profile,
        errorDetail: profile ? undefined : "Tautan undangan tidak valid, sudah kedaluwarsa, atau diblokir oleh Telegram."
      };
      return res.json(result);
    } catch {
      return res.status(502).json({ error: "Gagal mengakses pratinjau tautan Telegram." });
    }
  }

  const handle = parsed.handle || "";
  if (!/^[A-Za-z0-9_]{3,36}$/.test(handle)) {
    return res.status(400).json({ error: "Format username/handle Telegram tidak valid." });
  }

  const pageUrl = `https://t.me/${encodeURIComponent(handle)}`;
  const feedUrl = `https://t.me/s/${encodeURIComponent(handle)}`;
  const [pageRes, feedRes] = await Promise.allSettled([
    axios.get(pageUrl, {
      timeout: 6500,
      responseType: "text",
      headers: buildBrowserHtmlHeaders(pageUrl),
      validateStatus: () => true
    }),
    axios.get(feedUrl, {
      timeout: 6500,
      responseType: "text",
      headers: buildBrowserHtmlHeaders(feedUrl),
      validateStatus: () => true
    })
  ]);

  const html = pageRes.status === "fulfilled" && pageRes.value.status === 200 ? String(pageRes.value.data || "") : "";
  const feedHtml = feedRes.status === "fulfilled" && feedRes.value.status === 200 ? String(feedRes.value.data || "") : null;
  const publicProfile = html ? parseTelegramPublicHtml(html, pageUrl, "handle", feedHtml) : null;

  const result: TelegramForensicsResult = {
    query: `@${handle}`,
    inputType: "handle",
    status: publicProfile ? "found" : "not_found",
    publicProfile,
    errorDetail: publicProfile ? undefined : `Handle @${handle} tidak memiliki halaman profil publik di t.me.`
  };
  res.json(result);
});

// Deep Developer & Lifestyle Probers (GitHub Commit Email Leaks, Gravatar Hash, Spotify, Duolingo)
app.post("/api/osint/lifestyle-probe", async (req, res) => {
  const raw = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (!raw || raw.length < 2) {
    return res.status(400).json({ error: "Masukkan username, alamat email, atau hash MD5/SHA256." });
  }

  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  const isMd5 = /^[a-fA-F0-9]{32}$/.test(raw);
  const isSha256 = /^[a-fA-F0-9]{64}$/.test(raw);
  const queryType: DeepLifestyleProbeResult["queryType"] = isEmail ? "email" : isMd5 || isSha256 ? "hash" : "username";

  const normalizedEmail = isEmail ? normalizeCanonicalEmail(raw).canonicalEmail : "";
  const cleanHandle = isEmail
    ? normalizedEmail.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "")
    : raw.replace(/^@+/, "");

  const md5Hash = isMd5
    ? raw.toLowerCase()
    : crypto.createHash("md5").update(isEmail ? normalizedEmail : raw.toLowerCase()).digest("hex");
  const sha256Hash = isSha256
    ? raw.toLowerCase()
    : crypto.createHash("sha256").update(isEmail ? normalizedEmail : raw.toLowerCase()).digest("hex");

  const ghHeaders = getServerGitHubHeaders();

  // 1. Gravatar lookup
  const gravUrl = isSha256
    ? `https://en.gravatar.com/${sha256Hash}.json`
    : `https://en.gravatar.com/${md5Hash}.json`;

  // 2. Spotify & Duolingo queries
  const spotifyUserUrl = `https://open.spotify.com/user/${encodeURIComponent(cleanHandle)}`;
  const spotifyOembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUserUrl)}`;
  const duoUrl = isEmail
    ? `https://www.duolingo.com/2017-06-30/users?email=${encodeURIComponent(normalizedEmail)}`
    : `https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(cleanHandle)}`;

  const [gravRes, spotifyHtmlRes, spotifyOembedRes, duoRes] = await Promise.allSettled([
    axios.get(gravUrl, { timeout: 5500, validateStatus: () => true }),
    queryType !== "hash" && cleanHandle
      ? axios.get(spotifyUserUrl, { timeout: 6500, responseType: "text", headers: buildBrowserHtmlHeaders(spotifyUserUrl), validateStatus: () => true })
      : Promise.resolve({ status: 404, data: "" }),
    queryType !== "hash" && cleanHandle
      ? axios.get(spotifyOembedUrl, { timeout: 5500, validateStatus: () => true })
      : Promise.resolve({ status: 404, data: null }),
    queryType !== "hash" && (isEmail || cleanHandle)
      ? axios.get(duoUrl, { timeout: 6000, headers: buildBrowserJsonHeaders(duoUrl), validateStatus: () => true })
      : Promise.resolve({ status: 404, data: null })
  ]);

  // Gravatar result
  let gravatar: DeepLifestyleProbeResult["gravatar"] = {
    status: "not_found",
    md5: md5Hash,
    sha256: sha256Hash,
    accounts: [],
    urls: []
  };
  if (gravRes.status === "fulfilled" && gravRes.value.status === 200 && gravRes.value.data?.entry?.length > 0) {
    gravatar = parseGravatarProfileEntry(gravRes.value.data.entry[0], md5Hash, sha256Hash);
  }

  // Spotify result + playlist oEmbed enrichment
  const spHtml =
    spotifyHtmlRes.status === "fulfilled" && typeof spotifyHtmlRes.value.data === "string" ? spotifyHtmlRes.value.data : null;
  const spStatus = spotifyHtmlRes.status === "fulfilled" ? spotifyHtmlRes.value.status : 500;
  const spOembed = spotifyOembedRes.status === "fulfilled" && spotifyOembedRes.value.status === 200 ? spotifyOembedRes.value.data : null;
  const spotify = parseSpotifyPublicProfile(spHtml, spStatus, spOembed, cleanHandle);
  if (spotify.status === "found" && spotify.playlists.length > 0) {
    const plSettled = await Promise.allSettled(
      spotify.playlists.slice(0, 4).map((pl) =>
        axios.get(`https://open.spotify.com/oembed?url=${encodeURIComponent(pl.url)}`, { timeout: 4500, validateStatus: () => true })
      )
    );
    spotify.playlists = spotify.playlists.map((pl, idx) => {
      const r = plSettled[idx];
      if (r && r.status === "fulfilled" && r.value.status === 200 && r.value.data?.title) {
        return {
          ...pl,
          title: String(r.value.data.title),
          thumbnailUrl: sanitizeHttpUrl(r.value.data.thumbnail_url)
        };
      }
      return pl;
    });
  }

  // Duolingo result
  const duoStatusCode = duoRes.status === "fulfilled" ? duoRes.value.status : 500;
  const duoData = duoRes.status === "fulfilled" ? duoRes.value.data : null;
  const duolingo =
    queryType === "hash" ? { status: "not_found" as const, courses: [] } : parseDuolingoUserJson(duoData, duoStatusCode);

  // 3. GitHub Deep Commit Email Leak Extractor
  let githubLeaks: DeepLifestyleProbeResult["githubLeaks"] = {
    status: "not_found",
    uniqueEmails: [],
    commits: []
  };

  if (queryType === "email") {
    const [uRes, cRes] = await Promise.allSettled([
      axios.get(`https://api.github.com/search/users?q=${encodeURIComponent(normalizedEmail)}+in:email`, {
        timeout: 6500,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/search/commits?q=author-email:${encodeURIComponent(normalizedEmail)}&per_page=12`, {
        timeout: 6500,
        headers: { ...ghHeaders, Accept: "application/vnd.github.cloak-preview+json" },
        validateStatus: () => true
      })
    ]);

    const uMatch = uRes.status === "fulfilled" && uRes.value.status === 200 ? uRes.value.data?.items?.[0] : null;
    const cItems = cRes.status === "fulfilled" && cRes.value.status === 200 && Array.isArray(cRes.value.data?.items)
      ? cRes.value.data.items
      : [];

    const seenEmailCommits = new Set<string>();
    const commits: GitHubDeepCommitRecord[] = [];
    for (const it of cItems) {
      const sha = String(it.sha || "").slice(0, 10);
      const repo = String(it.repository?.full_name || "unknown");
      const dedupKey = `${sha}:${repo}`;
      if (seenEmailCommits.has(dedupKey)) continue;
      seenEmailCommits.add(dedupKey);
      commits.push({
        sha,
        repo,
        authorName: String(it.commit?.author?.name || ""),
        authorEmail: String(it.commit?.author?.email || normalizedEmail).toLowerCase(),
        committerEmail: it.commit?.committer?.email ? String(it.commit.committer.email).toLowerCase() : undefined,
        date: it.commit?.author?.date ? String(it.commit.author.date) : undefined,
        message: String(it.commit?.message || "").split("\n")[0].slice(0, 120),
        isNoReply: String(it.commit?.author?.email || "").includes("noreply"),
        url: sanitizeHttpUrl(it.html_url) || "https://github.com"
      });
    }

    const emailSet = new Set<string>(commits.map((c) => c.authorEmail).filter(Boolean));
    if (uMatch || commits.length > 0) {
      githubLeaks = {
        status: "found",
        login: uMatch?.login ? String(uMatch.login) : undefined,
        avatarUrl: sanitizeHttpUrl(uMatch?.avatar_url),
        profileUrl: sanitizeHttpUrl(uMatch?.html_url),
        uniqueEmails: Array.from(emailSet),
        commits
      };
    } else if (
      (uRes.status === "fulfilled" && (uRes.value.status === 403 || uRes.value.status === 429)) ||
      (cRes.status === "fulfilled" && (cRes.value.status === 403 || cRes.value.status === 429))
    ) {
      githubLeaks = { status: "rate_limited", uniqueEmails: [], commits: [], note: "GitHub API rate limit tercapai." };
    }
  } else if (queryType === "username" && /^[A-Za-z0-9-]{1,39}$/.test(cleanHandle)) {
    const encUser = encodeURIComponent(cleanHandle);
    const [userRes, reposRes, eventsRes, keysRes, gpgRes] = await Promise.allSettled([
      axios.get(`https://api.github.com/users/${encUser}`, { timeout: 6000, headers: ghHeaders, validateStatus: () => true }),
      axios.get(`https://api.github.com/users/${encUser}/repos?sort=pushed&per_page=8&type=owner`, {
        timeout: 6000,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/users/${encUser}/events/public?per_page=40`, {
        timeout: 6000,
        headers: ghHeaders,
        validateStatus: () => true
      }),
      axios.get(`https://api.github.com/users/${encUser}/keys`, { timeout: 5000, headers: ghHeaders, validateStatus: () => true }),
      axios.get(`https://api.github.com/users/${encUser}/gpg_keys`, { timeout: 5000, headers: ghHeaders, validateStatus: () => true })
    ]);

    const uStatus = userRes.status === "fulfilled" ? userRes.value.status : 500;
    if (uStatus === 403 || uStatus === 429) {
      githubLeaks = {
        status: "rate_limited",
        uniqueEmails: [],
        commits: [],
        note: "GitHub REST API sedang terkena rate limit (HTTP 403/429)."
      };
    } else if (uStatus === 200 && userRes.status === "fulfilled" && userRes.value.data?.login) {
      const u = userRes.value.data;
      const commits: GitHubDeepCommitRecord[] = [];
      const seenKey = new Set<string>();

      const pushCommit = (c: GitHubDeepCommitRecord) => {
        const k = `${c.sha}:${c.authorEmail}`;
        if (!seenKey.has(k)) {
          seenKey.add(k);
          commits.push(c);
        }
      };

      // Extract from PushEvents
      const events = eventsRes.status === "fulfilled" && Array.isArray(eventsRes.value.data) ? eventsRes.value.data : [];
      for (const ev of events) {
        if (ev?.type === "PushEvent" && Array.isArray(ev?.payload?.commits)) {
          const repoName = String(ev.repo?.name || "");
          for (const c of ev.payload.commits) {
            const em = String(c?.author?.email || "").trim().toLowerCase();
            if (!em || !em.includes("@")) continue;
            pushCommit({
              sha: String(c.sha || "").slice(0, 10),
              repo: repoName,
              authorName: String(c.author?.name || u.login),
              authorEmail: em,
              date: ev.created_at ? String(ev.created_at) : undefined,
              message: String(c.message || "").split("\n")[0].slice(0, 120),
              isNoReply: em.includes("noreply"),
              githubIdHint: em.match(/^(\d+)\+/)?.[1],
              url: `https://github.com/${repoName}/commit/${c.sha || ""}`
            });
          }
        }
      }

      // Inspect commits directly inside up to 4 non-fork repos
      const repos = reposRes.status === "fulfilled" && Array.isArray(reposRes.value.data) ? reposRes.value.data : [];
      const ownRepos = repos.filter((r: any) => !r.fork && r.full_name).slice(0, 4);
      const repoCommitSettled = await Promise.allSettled(
        ownRepos.map((r: any) =>
          axios.get(`https://api.github.com/repos/${r.full_name}/commits?per_page=10`, {
            timeout: 5500,
            headers: ghHeaders,
            validateStatus: () => true
          })
        )
      );
      repoCommitSettled.forEach((rc, idx) => {
        if (rc.status === "fulfilled" && rc.value.status === 200) {
          const list = extractGitHubCommitsList(String(ownRepos[idx].full_name), rc.value.data);
          for (const item of list) pushCommit(item);
        }
      });

      const uniqueEmails = Array.from(new Set(commits.map((c) => c.authorEmail)));
      githubLeaks = {
        status: "found",
        login: String(u.login),
        name: u.name ? String(u.name) : undefined,
        avatarUrl: sanitizeHttpUrl(u.avatar_url),
        profileUrl: sanitizeHttpUrl(u.html_url),
        createdAt: u.created_at ? String(u.created_at) : undefined,
        location: u.location ? String(u.location) : undefined,
        publicRepos: Number(u.public_repos || 0),
        followers: Number(u.followers || 0),
        sshKeysCount: keysRes.status === "fulfilled" && Array.isArray(keysRes.value.data) ? keysRes.value.data.length : 0,
        gpgKeysCount: gpgRes.status === "fulfilled" && Array.isArray(gpgRes.value.data) ? gpgRes.value.data.length : 0,
        uniqueEmails,
        commits: commits.slice(0, 30)
      };
    }
  }

  const result: DeepLifestyleProbeResult = {
    query: raw,
    queryType,
    githubLeaks,
    gravatar,
    spotify,
    duolingo
  };
  res.json(result);
});

// Live Deep Social Intelligence (GitHub, Reddit, Keybase, GitLab, Dev.to, Linktree, Mastodon, HackerNews, Telegram, Wayback)
app.post("/api/osint/social", async (req, res) => {
  const raw = req.body?.username;
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    return res.status(400).json({ error: "Username is required" });
  }
  const username = raw.trim().replace(/^@+/, "");
  const encoded = encodeURIComponent(username);
  const pacer = new HostPacer();
  const ghHeaders = getServerGitHubHeaders();
  const redditHeaders = buildPlatformApiHeaders("reddit", "web");

  const pacedGet = async (
    url: string,
    opts: {
      timeout: number;
      headers?: Record<string, string>;
      validateStatus?: (status: number) => boolean;
      minGapMs?: number;
      jitterMs?: number;
    }
  ) => {
    await pacer.pace(url, opts.minGapMs ?? 150, opts.jitterMs ?? 180);
    return axios.get(url, {
      timeout: opts.timeout,
      validateStatus: opts.validateStatus,
      headers: opts.headers
    });
  };

  const [
    ghUserRes,
    ghReposRes,
    ghEventsRes,
    ghOrgsRes,
    ghKeysRes,
    ghGpgRes,
    ghHtmlRes,
    ghAtomRes,
    ghRawKeysRes,
    ghRawGpgRes,
    redditAboutRes,
    redditCommentsRes,
    redditSubmittedRes,
    hnRes,
    tgRes,
    keybaseRes,
    gitlabRes,
    devtoUserRes,
    devtoArticlesRes,
    linktreeRes,
    mastodonRes,
    wbIgRes,
    wbXRes,
    wbGhRes
  ] = await Promise.allSettled([
    pacedGet(`https://api.github.com/users/${encoded}`, { timeout: 5500, validateStatus: () => true, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/repos?sort=updated&per_page=8`, { timeout: 5500, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/events/public?per_page=40`, { timeout: 6000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/orgs`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/keys`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://api.github.com/users/${encoded}/gpg_keys`, { timeout: 5000, headers: ghHeaders, minGapMs: 90, jitterMs: 110 }),
    pacedGet(`https://github.com/${encoded}`, { timeout: 6000, validateStatus: () => true, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.atom`, { timeout: 6000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.atom`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.keys`, { timeout: 5000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.keys`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://github.com/${encoded}.gpg`, { timeout: 5000, headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.gpg`), minGapMs: 120, jitterMs: 140 }),
    pacedGet(`https://www.reddit.com/user/${encoded}/about.json`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    pacedGet(`https://www.reddit.com/user/${encoded}/comments.json?limit=25`, {
      timeout: 5500,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    pacedGet(`https://www.reddit.com/user/${encoded}/submitted.json?limit=15`, {
      timeout: 5500,
      headers: redditHeaders,
      minGapMs: 260,
      jitterMs: 220
    }),
    axios.get(`https://hacker-news.firebaseio.com/v0/user/${encoded}.json`, { timeout: 5000 }),
    axios.get(`https://t.me/${encoded}`, {
      timeout: 5000,
      headers: buildBrowserHtmlHeaders(`https://t.me/${encoded}`)
    }),
    axios.get(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`)
    }),
    axios.get(`https://gitlab.com/api/v4/users?username=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?username=${encoded}`)
    }),
    pacedGet(`https://dev.to/api/users/by_username?url=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://dev.to/api/users/by_username?url=${encoded}`),
      minGapMs: 150,
      jitterMs: 140
    }),
    pacedGet(`https://dev.to/api/articles?username=${encoded}&per_page=5`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://dev.to/api/articles?username=${encoded}&per_page=5`),
      minGapMs: 150,
      jitterMs: 140
    }),
    axios.get(`https://linktr.ee/${encoded}`, {
      timeout: 5500,
      validateStatus: () => true,
      headers: buildBrowserHtmlHeaders(`https://linktr.ee/${encoded}`)
    }),
    axios.get(`https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`, {
      timeout: 5500,
      headers: buildBrowserJsonHeaders(`https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`)
    }),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=instagram.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    ),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=x.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    ),
    pacedGet(
      `https://web.archive.org/cdx/search/cdx?url=github.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      { timeout: 5000, minGapMs: 260, jitterMs: 220 }
    )
  ]);

  const ghStatus = ghUserRes.status === "fulfilled" ? ghUserRes.value.status : undefined;
  const rdStatus = redditAboutRes.status === "fulfilled" ? redditAboutRes.value.status : undefined;

  const result = buildDeepSocialIntel({
    username,
    ghUser: ghStatus === 200 ? (ghUserRes as PromiseFulfilledResult<any>).value.data : null,
    ghUserStatus: ghStatus,
    ghRepos: ghReposRes.status === "fulfilled" ? ghReposRes.value.data : null,
    ghEvents: ghEventsRes.status === "fulfilled" ? ghEventsRes.value.data : null,
    ghOrgs: ghOrgsRes.status === "fulfilled" ? ghOrgsRes.value.data : null,
    ghSshKeys: ghKeysRes.status === "fulfilled" ? ghKeysRes.value.data : null,
    ghGpgKeys: ghGpgRes.status === "fulfilled" ? ghGpgRes.value.data : null,
    ghHtml:
      ghHtmlRes.status === "fulfilled" && typeof ghHtmlRes.value.data === "string"
        ? ghHtmlRes.value.data
        : null,
    ghHtmlStatus: ghHtmlRes.status === "fulfilled" ? ghHtmlRes.value.status : undefined,
    ghAtomXml:
      ghAtomRes.status === "fulfilled" && typeof ghAtomRes.value.data === "string"
        ? ghAtomRes.value.data
        : null,
    ghRawKeys:
      ghRawKeysRes.status === "fulfilled" && typeof ghRawKeysRes.value.data === "string"
        ? ghRawKeysRes.value.data
        : null,
    ghRawGpg:
      ghRawGpgRes.status === "fulfilled" && typeof ghRawGpgRes.value.data === "string"
        ? ghRawGpgRes.value.data
        : null,
    redditAbout: rdStatus === 200 ? (redditAboutRes as PromiseFulfilledResult<any>).value.data : null,
    redditStatus: rdStatus,
    redditComments: redditCommentsRes.status === "fulfilled" ? redditCommentsRes.value.data : null,
    redditSubmitted: redditSubmittedRes.status === "fulfilled" ? redditSubmittedRes.value.data : null,
    hnUser: hnRes.status === "fulfilled" ? hnRes.value.data : null,
    telegramHtml:
      tgRes.status === "fulfilled" && typeof tgRes.value.data === "string" ? tgRes.value.data : null,
    keybaseJson: keybaseRes.status === "fulfilled" ? keybaseRes.value.data : null,
    gitlabJson: gitlabRes.status === "fulfilled" ? gitlabRes.value.data : null,
    devtoUser: devtoUserRes.status === "fulfilled" ? devtoUserRes.value.data : null,
    devtoArticles: devtoArticlesRes.status === "fulfilled" ? devtoArticlesRes.value.data : null,
    linktreeHtml:
      linktreeRes.status === "fulfilled" &&
      linktreeRes.value.status === 200 &&
      typeof linktreeRes.value.data === "string"
        ? linktreeRes.value.data
        : null,
    mastodonJson: mastodonRes.status === "fulfilled" ? mastodonRes.value.data : null,
    waybackResponses: [
      {
        platform: "Instagram",
        targetUrl: `https://instagram.com/${encoded}`,
        data: wbIgRes.status === "fulfilled" ? wbIgRes.value.data : null
      },
      {
        platform: "X / Twitter",
        targetUrl: `https://x.com/${encoded}`,
        data: wbXRes.status === "fulfilled" ? wbXRes.value.data : null
      },
      {
        platform: "GitHub",
        targetUrl: `https://github.com/${encoded}`,
        data: wbGhRes.status === "fulfilled" ? wbGhRes.value.data : null
      }
    ]
  });

  res.json(result);
});

// Live Domain Path Recon for Google Dorker
app.post("/api/osint/recon", async (req, res) => {
  const rawDomain = req.body?.domain;
  if (!rawDomain || typeof rawDomain !== "string") {
    return res.status(400).json({ error: "Domain target is required" });
  }
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    return res.status(400).json({ error: "Target bukan format domain valid." });
  }

  const resolvedIp = await resolvePublicDomain(domain);
  if (!resolvedIp) {
    return res.status(400).json({ error: "Domain tidak dapat diresolusi atau mengarah ke alamat privat." });
  }

  const probes = [
    { path: "/robots.txt", label: "Robots.txt" },
    { path: "/sitemap.xml", label: "Sitemap XML" },
    { path: "/.well-known/security.txt", label: "Security.txt" },
    { path: "/.git/HEAD", label: "Exposed .git/HEAD" },
    { path: "/.env", label: "Exposed .env" },
    { path: "/phpinfo.php", label: "PHPInfo" },
    { path: "/wp-login.php", label: "WordPress Login" },
    { path: "/admin", label: "Admin Path" }
  ];

  const probeResults = await Promise.all(
    probes.map(async (p) => {
      try {
        const resp = await fetchPublicStrictResponse(`https://${domain}${p.path}`, {
          timeoutMs: 4500,
          maxHops: 2,
          maxBytes: 512 * 1024,
          responseType: "text",
          headers: { "User-Agent": "Mozilla/5.0 (compatible; JST-OSINT/1.0)" }
        });
        if (!resp) {
          return { path: p.path, label: p.label, status: 0, accessible: false, confirmedExposed: false };
        }
        const bodyStr = typeof resp.data === "string" ? resp.data : "";
        let confirmedExposed = false;
        if (resp.status === 200) {
          if (p.path === "/.git/HEAD") confirmedExposed = bodyStr.includes("ref: refs/");
          else if (p.path === "/.env") confirmedExposed = /^[A-Z0-9_]+=/m.test(bodyStr) && !bodyStr.includes("<!DOCTYPE");
          else if (p.path === "/phpinfo.php") confirmedExposed = bodyStr.includes("PHP Version");
          else confirmedExposed = true;
        }
        return {
          path: p.path,
          label: p.label,
          status: resp.status,
          accessible: resp.status >= 200 && resp.status < 400,
          confirmedExposed
        };
      } catch {
        return { path: p.path, label: p.label, status: 0, accessible: false, confirmedExposed: false };
      }
    })
  );

  res.json({ domain, resolvedIp, probes: probeResults });
});

// NIK Region Lookup (Kemendagri via wilayah.id + emsifa fallback)
app.get("/api/osint/nik-region/:prov/:city/:dist", async (req, res) => {
  const { prov, city, dist } = req.params;
  if (!/^\d{2}$/.test(prov) || !/^\d{2}$/.test(city) || !/^\d{2}$/.test(dist)) {
    return res.status(400).json({ error: "Format kode wilayah NIK tidak valid." });
  }

  const kemendagriCity = `${prov}.${city}`;
  const kemendagriDist = `${prov}.${city}.${dist}`;
  const bpsCity = `${prov}${city}`;
  const bpsDistPrefix = `${prov}${city}${dist}`;

  let provName: string | null = null;
  let cityName: string | null = null;
  let distName: string | null = null;
  let villages: string[] = [];
  let source = "fallback";

  // 0. Instant Offline Kemendagri Database Lookup (38 prov, 514 kab/kota, 7.285 kec, 83.762 kel/desa)
  const offlineWilayah = getServerKemendagri();
  if (offlineWilayah) {
    if (offlineWilayah.p?.[prov]) provName = offlineWilayah.p[prov];
    if (offlineWilayah.r?.[kemendagriCity]) cityName = offlineWilayah.r[kemendagriCity];
    if (offlineWilayah.d?.[kemendagriDist]) {
      distName = offlineWilayah.d[kemendagriDist];
      villages = offlineWilayah.v?.[kemendagriDist] || [];
      source = "kemendagri-offline";
    }
  }

  // 1. Live Kemendagri-aligned wilayah.id fallback if missing from local file
  if (!provName || !cityName || !distName) {
    try {
      const [pRes, rRes, dRes] = await Promise.allSettled([
        axios.get("https://wilayah.id/api/provinces.json", { timeout: 5000 }),
        axios.get(`https://wilayah.id/api/regencies/${prov}.json`, { timeout: 5000 }),
        axios.get(`https://wilayah.id/api/districts/${kemendagriCity}.json`, { timeout: 5000 })
      ]);

      if (!provName && pRes.status === "fulfilled" && Array.isArray(pRes.value.data?.data)) {
        const foundProv = pRes.value.data.data.find((p: any) => p.code === prov);
        if (foundProv?.name) provName = foundProv.name;
      }
      if (!cityName && rRes.status === "fulfilled" && Array.isArray(rRes.value.data?.data)) {
        const foundCity = rRes.value.data.data.find((r: any) => r.code === kemendagriCity);
        if (foundCity?.name) cityName = foundCity.name;
      }
      if (!distName && dRes.status === "fulfilled" && Array.isArray(dRes.value.data?.data)) {
        const foundDist = dRes.value.data.data.find((d: any) => d.code === kemendagriDist);
        if (foundDist?.name) {
          distName = foundDist.name;
          source = "kemendagri";
        }
      }
    } catch {
      // Fallback below
    }
  }

  // 2. Fallback to emsifa.com (handles 7-digit BPS district IDs via startsWith)
  if (!cityName || !distName) {
    try {
      const [eReg, eDist] = await Promise.allSettled([
        axios.get(`https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${prov}.json`, { timeout: 5000 }),
        axios.get(`https://www.emsifa.com/api-wilayah-indonesia/api/districts/${bpsCity}.json`, { timeout: 5000 })
      ]);

      if (!cityName && eReg.status === "fulfilled" && Array.isArray(eReg.value.data)) {
        const foundCity = eReg.value.data.find((r: any) => r.id === bpsCity);
        if (foundCity?.name) cityName = foundCity.name;
      }
      if (!distName && eDist.status === "fulfilled" && Array.isArray(eDist.value.data)) {
        const list = eDist.value.data;
        const foundDist =
          list.find((d: any) => d.id === bpsDistPrefix || d.id.startsWith(bpsDistPrefix)) ||
          list[parseInt(dist, 10) - 1];
        if (foundDist?.name) {
          distName = foundDist.name;
          source = source === "kemendagri" || source === "kemendagri-offline" ? source : "emsifa";
        }
      }
    } catch {
      // Ignore fallback error
    }
  }

  res.json({
    provCode: prov,
    cityCode: city,
    distCode: dist,
    provName,
    cityName,
    distName,
    villages,
    source
  });
});

// Helper: TLS Certificate Inspection for a verified public hostname
function inspectTlsCert(hostname: string): Promise<{
  issuer: string;
  subject: string;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  authorized: boolean;
} | null> {
  return new Promise((resolve) => {
    const socket = tls.connect(
      { host: hostname, port: 443, servername: hostname, rejectUnauthorized: false, timeout: 4000 },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          socket.end();
          if (!cert || Object.keys(cert).length === 0) {
            resolve(null);
            return;
          }
          const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
          const daysRemaining =
            validToDate && !Number.isNaN(validToDate.getTime())
              ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
              : null;
          resolve({
            issuer: String(cert.issuer?.O || cert.issuer?.CN || "Unknown"),
            subject: String(cert.subject?.CN || hostname),
            validFrom: cert.valid_from || null,
            validTo: cert.valid_to || null,
            daysRemaining,
            authorized
          });
        } catch {
          socket.destroy();
          resolve(null);
        }
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}

// URL & Phishing Inspector (Redirect tracer + SSRF-safe hop validation + heuristics)
app.post("/api/osint/url-inspect", async (req, res) => {
  const rawInput = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!rawInput) {
    return res.status(400).json({ error: "URL target wajib diisi." });
  }

  const withScheme = /^https?:\/\//i.test(rawInput) ? rawInput : `https://${rawInput}`;
  const safeInitial = sanitizeHttpUrl(withScheme);
  if (!safeInitial) {
    return res.status(400).json({ error: "Format URL tidak valid. Gunakan protokol HTTP atau HTTPS." });
  }

  const initialParsed = new URL(safeInitial);
  if (initialParsed.username || initialParsed.password) {
    return res.status(400).json({ error: "URL mengandung kredensial tersemat (@) yang tidak diizinkan." });
  }

  const hops: {
    step: number;
    url: string;
    host: string;
    resolvedIp: string | null;
    status: number;
    server: string | null;
    location: string | null;
  }[] = [];

  const visited = new Set<string>();
  let currentUrl = safeInitial;
  let finalHtmlTitle: string | null = null;
  let finalMetaDesc: string | null = null;
  let hasPasswordForm = false;
  let formCount = 0;
  let externalScripts: string[] = [];
  let blockedReason: string | null = null;

  for (let step = 1; step <= 10; step++) {
    if (visited.has(currentUrl)) {
      blockedReason = "Terdeteksi loop redirect berulang.";
      break;
    }
    visited.add(currentUrl);

    const parsed = new URL(currentUrl);
    if (parsed.username || parsed.password) {
      blockedReason = "Redirect menuju URL berkredensial (@) diblokir.";
      break;
    }

    let resolvedIp: string | null = null;
    if (net.isIP(parsed.hostname)) {
      if (isPrivateOrReservedIp(parsed.hostname)) {
        blockedReason = "Target mengarah ke alamat IP internal/privat (SSRF diblokir).";
        break;
      }
      resolvedIp = parsed.hostname;
    } else {
      resolvedIp = await resolvePublicDomain(parsed.hostname);
      if (!resolvedIp) {
        blockedReason = `Domain ${parsed.hostname} tidak dapat diresolusi atau mengarah ke IP privat.`;
        break;
      }
    }

    try {
      const response = await axios.get(currentUrl, {
        maxRedirects: 0,
        timeout: 5500,
        maxContentLength: 512 * 1024,
        maxBodyLength: 512 * 1024,
        validateStatus: () => true,
        responseType: "text",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; JST-URLInspector/1.0)"
        }
      });

      const locationRaw = typeof response.headers?.location === "string" ? response.headers.location : null;
      hops.push({
        step,
        url: currentUrl,
        host: parsed.hostname,
        resolvedIp,
        status: response.status,
        server: typeof response.headers?.server === "string" ? response.headers.server : null,
        location: locationRaw
      });

      if (response.status >= 300 && response.status < 400 && locationRaw) {
        try {
          const nextParsed = new URL(locationRaw, currentUrl);
          if (nextParsed.protocol !== "http:" && nextParsed.protocol !== "https:") {
            blockedReason = `Redirect ke protokol tidak didukung (${nextParsed.protocol}).`;
            break;
          }
          currentUrl = nextParsed.toString();
          continue;
        } catch {
          blockedReason = "Header redirect Location tidak valid.";
          break;
        }
      }

      const contentType = String(response.headers?.["content-type"] || "").toLowerCase();
      if (contentType.includes("text/html") && typeof response.data === "string") {
        const html = response.data.slice(0, 250_000);
        const titleMatch = html.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
        if (titleMatch?.[1]) finalHtmlTitle = titleMatch[1].trim();

        const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,250})["']/i);
        if (descMatch?.[1]) finalMetaDesc = descMatch[1].trim();

        const forms = html.match(/<form\b/gi);
        formCount = forms ? forms.length : 0;
        hasPasswordForm = /<input[^>]+type=["']?password["']?/i.test(html);

        const scriptMatches = Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi));
        const extSet = new Set<string>();
        for (const m of scriptMatches) {
          try {
            const sUrl = new URL(m[1], currentUrl);
            if (sUrl.hostname !== parsed.hostname) {
              extSet.add(sUrl.hostname);
            }
          } catch {
            // ignore invalid script src
          }
        }
        externalScripts = Array.from(extSet).slice(0, 12);
      }
      break;
    } catch (err: any) {
      blockedReason = err?.code === "ECONNABORTED" ? "Koneksi timeout saat menghubungi target." : "Gagal menghubungi host target.";
      break;
    }
  }

  if (hops.length === 0 && blockedReason) {
    return res.status(400).json({ error: blockedReason });
  }

  const finalHop = hops[hops.length - 1];
  const finalParsed = new URL(finalHop ? finalHop.url : currentUrl);
  const finalHost = finalParsed.hostname.toLowerCase();

  const tlsInfo = finalParsed.protocol === "https:" ? await inspectTlsCert(finalHost) : null;

  // Risk & Phishing Heuristics
  const findings: { severity: "TINGGI" | "SEDANG" | "RENDAH"; label: string; detail: string }[] = [];
  let riskScore = 0;

  if (finalParsed.protocol !== "https:") {
    riskScore += 20;
    findings.push({
      severity: "SEDANG",
      label: "Koneksi Tanpa HTTPS",
      detail: "Tujuan akhir menggunakan HTTP tanpa enkripsi TLS."
    });
  } else if (tlsInfo && !tlsInfo.authorized) {
    riskScore += 25;
    findings.push({
      severity: "TINGGI",
      label: "Sertifikat TLS Tidak Terpercaya",
      detail: "Sertifikat SSL gagal validasi otoritas atau sudah kedaluwarsa."
    });
  } else if (tlsInfo && typeof tlsInfo.daysRemaining === "number" && tlsInfo.daysRemaining < 0) {
    riskScore += 25;
    findings.push({
      severity: "TINGGI",
      label: "Sertifikat SSL Kedaluwarsa",
      detail: `Sertifikat kedaluwarsa sejak ${Math.abs(tlsInfo.daysRemaining)} hari lalu.`
    });
  }

  if (net.isIP(finalHost)) {
    riskScore += 35;
    findings.push({
      severity: "TINGGI",
      label: "Hostname Berupa Alamat IP",
      detail: "Tautan mengarah langsung ke alamat IP tanpa nama domain resmi."
    });
  }

  if (finalHost.includes("xn--") || /[^\x00-\x7F]/.test(finalHost)) {
    riskScore += 30;
    findings.push({
      severity: "TINGGI",
      label: "Indikasi IDN Homograph / Punycode",
      detail: "Domain menggunakan karakter non-ASCII atau punycode (xn--) yang kerap dipakai untuk meniru domain asli."
    });
  }

  const dotCount = (finalHost.match(/\./g) || []).length;
  if (dotCount >= 4) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "Subdomain Berlebihan",
      detail: `Struktur hostname memiliki ${dotCount + 1} level subdomain.`
    });
  }

  const riskyTlds = [".tk", ".ml", ".ga", ".cf", ".gq", ".zip", ".mov", ".top", ".click", ".xyz"];
  if (riskyTlds.some((tld) => finalHost.endsWith(tld))) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "TLD Sering Disalahgunakan",
      detail: "Ekstensi domain termasuk kategori yang sering dipakai dalam kampanye phishing."
    });
  }

  const officialDomains: Record<string, string[]> = {
    bca: ["bca.co.id", "klikbca.com"],
    mandiri: ["bankmandiri.co.id", "mandiri.co.id"],
    bri: ["bri.co.id"],
    bni: ["bni.co.id"],
    dana: ["dana.id"],
    ovo: ["ovo.id"],
    gopay: ["gopay.co.id", "gojek.com"],
    shopee: ["shopee.co.id", "shopee.com"],
    tokopedia: ["tokopedia.com"],
    paypal: ["paypal.com"],
    google: ["google.com", "google.co.id", "accounts.google.com"],
    microsoft: ["microsoft.com", "live.com", "office.com"],
    whatsapp: ["whatsapp.com", "wa.me"],
    telegram: ["telegram.org", "t.me"],
    instagram: ["instagram.com"],
    facebook: ["facebook.com", "fb.com"],
    dukcapil: ["kemendagri.go.id"],
    pajak: ["pajak.go.id"]
  };

  for (const [brand, allowed] of Object.entries(officialDomains)) {
    const keywordRegex = new RegExp(`(^|[.-])${brand}([.-]|$)`, "i");
    const isOfficial = allowed.some((d) => finalHost === d || finalHost.endsWith(`.${d}`));
    if (keywordRegex.test(finalHost) && !isOfficial) {
      riskScore += 35;
      findings.push({
        severity: "TINGGI",
        label: `Indikasi Peniruan Brand (${brand.toUpperCase()})`,
        detail: `Hostname menyebut kata "${brand}" namun bukan milik domain resmi (${allowed.join(", ")}).`
      });
      break;
    }
  }

  if (hops.length >= 3) {
    riskScore += 10;
    findings.push({
      severity: "RENDAH",
      label: "Rantai Redirect Panjang",
      detail: `URL melewati ${hops.length} lompatan sebelum mencapai tujuan akhir.`
    });
  }

  if (hasPasswordForm && finalParsed.protocol !== "https:") {
    riskScore += 30;
    findings.push({
      severity: "TINGGI",
      label: "Form Password Tanpa Enkripsi",
      detail: "Halaman meminta input kata sandi di atas koneksi HTTP tidak terenkripsi."
    });
  } else if (hasPasswordForm && riskScore >= 20) {
    riskScore += 15;
    findings.push({
      severity: "SEDANG",
      label: "Form Login Terdeteksi pada Domain Berisiko",
      detail: "Halaman memiliki kolom input password yang perlu diverifikasi keasliannya."
    });
  }

  const threatIntel = analyzeUrlWithThreatDb(
    finalHost,
    hops.map((h) => h.host),
    externalScripts,
    getServerUrlThreatDb()
  );
  for (const tf of threatIntel.findings) {
    riskScore += tf.scoreDelta;
    findings.push({
      severity: tf.severity,
      label: tf.label,
      detail: tf.detail
    });
  }

  const clampedScore = Math.min(100, riskScore);
  const riskLevel = clampedScore >= 50 ? "RISIKO TINGGI" : clampedScore >= 20 ? "PERLU WASPADA" : "RENDAH / NORMAL";

  res.json({
    inputUrl: safeInitial,
    finalUrl: finalHop?.url || currentUrl,
    finalHost,
    registrableDomain: threatIntel.registrableDomain,
    resolvedIp: finalHop?.resolvedIp || null,
    redirectCount: Math.max(0, hops.length - 1),
    hops,
    tls: tlsInfo,
    page: {
      title: finalHtmlTitle,
      description: finalMetaDesc,
      formCount,
      hasPasswordForm,
      externalScripts
    },
    riskScore: clampedScore,
    riskLevel,
    findings,
    blockedReason
  });
});

// Helper: Exact BigInt division for wei / satoshi formatting
function formatUnits(rawBigIntStr: string, decimals: number, precision = 6): string {
  try {
    const val = BigInt(rawBigIntStr);
    const divisor = BigInt(10) ** BigInt(decimals);
    const whole = val / divisor;
    const rem = val % divisor;
    if (rem === BigInt(0)) return whole.toString();
    const frac = rem.toString().padStart(decimals, "0").slice(0, precision).replace(/0+$/, "");
    return frac ? `${whole.toString()}.${frac}` : whole.toString();
  } catch {
    return "0";
  }
}

// Crypto Wallet & Transaction Tracer (BTC, ETH, TRX, SOL)
app.post("/api/osint/crypto", async (req, res) => {
  const address = typeof req.body?.address === "string" ? req.body.address.trim() : "";
  const requestedChain = typeof req.body?.chain === "string" ? req.body.chain.toLowerCase() : "auto";

  if (!address) {
    return res.status(400).json({ error: "Alamat wallet wajib diisi." });
  }

  const isBtc = /^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[ac-hj-np-z02-9]{11,71}$/.test(address);
  const isEth = /^0x[a-fA-F0-9]{40}$/.test(address);
  const isTrx = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
  const isSol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && !isBtc && !isEth && !isTrx;

  let chain = requestedChain;
  if (chain === "auto") {
    if (isBtc) chain = "btc";
    else if (isEth) chain = "eth";
    else if (isTrx) chain = "trx";
    else if (isSol) chain = "sol";
    else {
      return res.status(400).json({ error: "Format alamat wallet tidak dikenali (mendukung BTC, ETH, TRX, SOL)." });
    }
  }

  try {
    if (chain === "btc") {
      if (!isBtc) return res.status(400).json({ error: "Format alamat Bitcoin tidak valid." });
      const [infoRes, txsRes] = await Promise.all([
        axios.get(`https://blockstream.info/api/address/${encodeURIComponent(address)}`, { timeout: 7000 }),
        axios.get(`https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`, { timeout: 7000 })
      ]);

      const stats = infoRes.data?.chain_stats || {};
      const mempool = infoRes.data?.mempool_stats || {};
      const funded = BigInt(stats.funded_txo_sum || 0) + BigInt(mempool.funded_txo_sum || 0);
      const spent = BigInt(stats.spent_txo_sum || 0) + BigInt(mempool.spent_txo_sum || 0);
      const balanceSat = funded - spent;

      const txs = Array.isArray(txsRes.data)
        ? txsRes.data.slice(0, 10).map((tx: any) => {
            const received = (tx.vout || [])
              .filter((v: any) => v.scriptpubkey_address === address)
              .reduce((acc: number, v: any) => acc + Number(v.value || 0), 0);
            const sent = (tx.vin || [])
              .filter((v: any) => v.prevout?.scriptpubkey_address === address)
              .reduce((acc: number, v: any) => acc + Number(v.prevout?.value || 0), 0);
            const netSat = received - sent;
            return {
              hash: tx.txid,
              timestamp: tx.status?.block_time ? new Date(tx.status.block_time * 1000).toISOString() : null,
              confirmed: Boolean(tx.status?.confirmed),
              direction: netSat >= 0 ? "IN" : "OUT",
              amount: `${formatUnits(String(Math.abs(netSat)), 8, 8)} BTC`,
              explorerUrl: `https://blockstream.info/tx/${tx.txid}`
            };
          })
        : [];

      return res.json({
        chain: "BTC",
        network: "Bitcoin Mainnet",
        address,
        walletType: address.startsWith("bc1") ? "SegWit (Bech32)" : address.startsWith("3") ? "P2SH Multisig/SegWit" : "Legacy (P2PKH)",
        balance: `${formatUnits(balanceSat.toString(), 8, 8)} BTC`,
        totalReceived: `${formatUnits(funded.toString(), 8, 8)} BTC`,
        totalSent: `${formatUnits(spent.toString(), 8, 8)} BTC`,
        txCount: Number(stats.tx_count || 0) + Number(mempool.tx_count || 0),
        tokens: [],
        recentTxs: txs,
        explorerUrl: `https://blockstream.info/address/${address}`
      });
    }

    if (chain === "eth") {
      if (!isEth) return res.status(400).json({ error: "Format alamat Ethereum (0x...) tidak valid." });

      const [blockscoutInfo, blockscoutTxs, rpcBal] = await Promise.allSettled([
        axios.get(`https://eth.blockscout.com/api/v2/addresses/${address}`, { timeout: 6500 }),
        axios.get(`https://eth.blockscout.com/api/v2/addresses/${address}/transactions`, { timeout: 6500 }),
        axios.post(
          "https://ethereum-rpc.publicnode.com",
          { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] },
          { timeout: 5000 }
        )
      ]);

      const bsData = blockscoutInfo.status === "fulfilled" ? blockscoutInfo.value.data : null;
      const rpcWeiHex = rpcBal.status === "fulfilled" ? rpcBal.value.data?.result : null;
      const rawWei = bsData?.coin_balance || (rpcWeiHex ? BigInt(rpcWeiHex).toString() : "0");

      if (!bsData && !rpcWeiHex) {
        return res.status(502).json({ error: "Node Ethereum gagal merespons." });
      }

      const txItems =
        blockscoutTxs.status === "fulfilled" && Array.isArray(blockscoutTxs.value.data?.items)
          ? blockscoutTxs.value.data.items.slice(0, 10).map((tx: any) => ({
              hash: tx.hash,
              timestamp: tx.timestamp || null,
              confirmed: tx.status === "ok" || tx.result === "success",
              direction: tx.to?.hash?.toLowerCase() === address.toLowerCase() ? "IN" : "OUT",
              amount: `${formatUnits(String(tx.value || "0"), 18, 6)} ETH`,
              explorerUrl: `https://etherscan.io/tx/${tx.hash}`
            }))
          : [];

      return res.json({
        chain: "ETH",
        network: "Ethereum Mainnet",
        address,
        walletType: bsData?.is_contract ? `Smart Contract${bsData?.name ? ` (${bsData.name})` : ""}` : "EOA (User Wallet)",
        ensName: bsData?.ens_domain_name || null,
        balance: `${formatUnits(String(rawWei), 18, 6)} ETH`,
        totalReceived: null,
        totalSent: null,
        txCount: Number(bsData?.transactions_count || txItems.length || 0),
        tokens: [],
        recentTxs: txItems,
        explorerUrl: `https://etherscan.io/address/${address}`
      });
    }

    if (chain === "trx") {
      if (!isTrx) return res.status(400).json({ error: "Format alamat TRON (T...) tidak valid." });

      const [accRes, txRes] = await Promise.allSettled([
        axios.get(`https://apilist.tronscanapi.com/api/accountv2?address=${encodeURIComponent(address)}`, { timeout: 6500 }),
        axios.get(
          `https://apilist.tronscanapi.com/api/transaction?sort=-timestamp&count=true&limit=10&start=0&address=${encodeURIComponent(address)}`,
          { timeout: 6500 }
        )
      ]);

      if (accRes.status !== "fulfilled") {
        return res.status(502).json({ error: "API Tronscan sedang sibuk/tidak merespons." });
      }

      const acc = accRes.value.data || {};
      const trc20Tokens = Array.isArray(acc.trc20token_balances)
        ? acc.trc20token_balances.slice(0, 8).map((t: any) => ({
            symbol: t.tokenAbbr || "TOKEN",
            name: t.tokenName || "TRC20",
            balance: formatUnits(String(t.balance || "0"), Number(t.tokenDecimal || 6), 4)
          }))
        : [];

      const txs =
        txRes.status === "fulfilled" && Array.isArray(txRes.value.data?.data)
          ? txRes.value.data.data.slice(0, 10).map((tx: any) => ({
              hash: tx.hash,
              timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
              confirmed: Boolean(tx.confirmed),
              direction: tx.toAddress === address ? "IN" : "OUT",
              amount: `${formatUnits(String(tx.amount || "0"), 6, 4)} ${tx.tokenInfo?.tokenAbbr || "TRX"}`,
              explorerUrl: `https://tronscan.org/#/transaction/${tx.hash}`
            }))
          : [];

      return res.json({
        chain: "TRX",
        network: "TRON Mainnet (TRC-20)",
        address,
        walletType: acc.accountType === 2 ? "Smart Contract" : "TRON Account",
        balance: `${formatUnits(String(acc.balance || 0), 6, 4)} TRX`,
        totalReceived: null,
        totalSent: null,
        txCount: Number(
          acc.totalTransactionCount ??
            (txRes.status === "fulfilled" ? txRes.value.data?.total ?? txs.length : txs.length)
        ),
        tokens: trc20Tokens,
        recentTxs: txs,
        explorerUrl: `https://tronscan.org/#/address/${address}`
      });
    }

    if (chain === "sol") {
      if (!isSol) return res.status(400).json({ error: "Format alamat Solana tidak valid." });

      const [balRes, sigRes, accInfoRes] = await Promise.all([
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 1, method: "getBalance", params: [address] },
          { timeout: 6500 }
        ),
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 2, method: "getSignaturesForAddress", params: [address, { limit: 10 }] },
          { timeout: 6500 }
        ),
        axios.post(
          "https://api.mainnet-beta.solana.com",
          { jsonrpc: "2.0", id: 3, method: "getAccountInfo", params: [address, { encoding: "base64" }] },
          { timeout: 6500 }
        )
      ]);

      const lamports = balRes.data?.result?.value ?? 0;
      const isExecutable = Boolean(accInfoRes.data?.result?.value?.executable);
      const sigList = Array.isArray(sigRes.data?.result) ? sigRes.data.result : [];

      const txs = sigList.map((s: any) => ({
        hash: s.signature,
        timestamp: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
        confirmed: s.err === null,
        direction: "TX",
        amount: s.err ? "FAILED" : "SUCCESS",
        explorerUrl: `https://solscan.io/tx/${s.signature}`
      }));

      return res.json({
        chain: "SOL",
        network: "Solana Mainnet-Beta",
        address,
        walletType: isExecutable ? "Program / Smart Contract" : "Solana Wallet",
        balance: `${formatUnits(String(lamports), 9, 6)} SOL`,
        totalReceived: null,
        totalSent: null,
        txCount: sigList.length,
        tokens: [],
        recentTxs: txs,
        explorerUrl: `https://solscan.io/account/${address}`
      });
    }

    return res.status(400).json({ error: "Jaringan blockchain tidak didukung." });
  } catch (err: any) {
    console.error("Crypto tracer error:", err?.message || err);
    return res.status(502).json({ error: "Gagal mengambil data blockchain publik (timeout atau rate limit)." });
  }
});

// HIBP Pwned Passwords k-Anonymity Range Proxy (receives ONLY 5-char SHA-1 prefix)
app.get("/api/osint/pwned-range/:prefix", async (req, res) => {
  const prefix = (req.params.prefix || "").trim().toUpperCase();
  if (!/^[A-F0-9]{5}$/.test(prefix)) {
    return res.status(400).json({ error: "Prefix SHA-1 harus tepat 5 karakter hex." });
  }

  try {
    const response = await axios.get(`https://api.pwnedpasswords.com/range/${prefix}`, {
      timeout: 6000,
      responseType: "text",
      headers: {
        "Add-Padding": "true",
        "User-Agent": "JST-OSINT-Suite"
      }
    });
    res.json({ prefix, rangeText: response.data });
  } catch {
    res.status(502).json({ error: "Gagal menghubungi database Pwned Passwords." });
  }
});

// ==================== BURNER EMAIL (MAIL.TM + MAIL.GW DUAL PROVIDER PROXY) ====================

const MAIL_PROVIDER_BASES: Record<"mail.tm" | "mail.gw", string> = {
  "mail.tm": "https://api.mail.tm",
  "mail.gw": "https://api.mail.gw"
};

const GUERRILLA_API_BASE = "https://api.guerrillamail.com/ajax.php";

type ResolvedMailProvider =
  | { provider: "mail.tm" | "mail.gw"; baseUrl: string }
  | { provider: "guerrillamail"; baseUrl: string };

function resolveMailProvider(raw?: unknown): ResolvedMailProvider {
  if (raw === "guerrillamail") {
    return { provider: "guerrillamail", baseUrl: GUERRILLA_API_BASE };
  }
  if (raw === "mail.gw") {
    return { provider: "mail.gw", baseUrl: MAIL_PROVIDER_BASES["mail.gw"] };
  }
  return { provider: "mail.tm", baseUrl: MAIL_PROVIDER_BASES["mail.tm"] };
}

function buildMailLoginCandidates(rawAddress: string, canonicalAddress?: string): string[] {
  const candidates: string[] = [];
  const pushUnique = (val?: string) => {
    const clean = (val || "").trim().toLowerCase();
    if (clean && clean.includes("@") && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };
  pushUnique(canonicalAddress);
  pushUnique(rawAddress);
  const atIdx = rawAddress.indexOf("@");
  if (atIdx > 0) {
    const local = rawAddress.slice(0, atIdx);
    const domain = rawAddress.slice(atIdx + 1);
    // Mail.tm strips dots from local part upon registration (e.g. "a.b" -> "ab")
    pushUnique(`${local.replace(/\./g, "")}@${domain}`);
  }
  return candidates;
}

function stripHtmlToPlainText(rawHtml: unknown): string {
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

function extractOtpCandidates(subject: string, text: string): string[] {
  const combined = `${subject}\n${text}`;
  const matches: string[] = combined.match(/\b\d{4,8}\b/g) || [];
  const filtered = matches.filter((m) => !(m.length === 4 && (m.startsWith("19") || m.startsWith("20"))));
  return Array.from(new Set(filtered)).slice(0, 6);
}

async function fetchDomainsFromProvider(provider: "mail.tm" | "mail.gw") {
  const baseUrl = MAIL_PROVIDER_BASES[provider];
  const response = await axios.get(`${baseUrl}/domains`, {
    timeout: 7000,
    headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
  });
  const list = response.data?.["hydra:member"] ?? (Array.isArray(response.data) ? response.data : []);
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`No active domains from ${provider}`);
  }
  const active = list
    .filter((d: any) => d && d.domain && d.isActive !== false)
    .map((d: any) => ({
      id: `${provider}:${String(d.id || d.domain)}`,
      domain: String(d.domain),
      isActive: Boolean(d.isActive ?? true),
      provider
    }));
  if (active.length === 0) {
    throw new Error(`Empty active domains from ${provider}`);
  }
  return active;
}

const GUERRILLA_BACKUP_DOMAINS = [
  { id: "guerrillamail:guerrillamailblock.com", domain: "guerrillamailblock.com", isActive: true, provider: "guerrillamail" as const },
  { id: "guerrillamail:sharklasers.com", domain: "sharklasers.com", isActive: true, provider: "guerrillamail" as const }
];

app.get("/api/osint/burner-mail/domains", async (_req, res) => {
  const settled = await Promise.allSettled([
    fetchDomainsFromProvider("mail.tm"),
    fetchDomainsFromProvider("mail.gw")
  ]);
  const combined: Array<{ id: string; domain: string; isActive: boolean; provider: "mail.tm" | "mail.gw" | "guerrillamail" }> = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      combined.push(...r.value);
    }
  }
  combined.push(...GUERRILLA_BACKUP_DOMAINS);
  res.json(combined);
});

async function attemptMailTmTokenLogin(baseUrl: string, candidates: string[], password: string) {
  const retryDelays = [350, 750, 1400];
  let lastStatus = 0;
  for (const delay of retryDelays) {
    await new Promise((r) => setTimeout(r, delay));
    for (const candidateAddr of candidates) {
      try {
        const tokenRes = await axios.post(
          `${baseUrl}/token`,
          { address: candidateAddr, password },
          {
            timeout: 8000,
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            validateStatus: () => true
          }
        );
        lastStatus = tokenRes.status;
        if (tokenRes.status >= 200 && tokenRes.status < 300 && tokenRes.data?.token) {
          return {
            token: String(tokenRes.data.token),
            id: String(tokenRes.data?.id || ""),
            loginAddress: candidateAddr,
            lastStatus
          };
        }
        // Only try next candidate immediately on 401; otherwise break inner loop to back off
        if (tokenRes.status !== 401) {
          break;
        }
      } catch {
        // retry on transient error
      }
    }
  }
  return { token: "", id: "", loginAddress: candidates[0] || "", lastStatus };
}

app.post("/api/osint/burner-mail/create", async (req, res) => {
  const address = typeof req.body?.address === "string" ? req.body.address.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const resolved = resolveMailProvider(req.body?.provider);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
    return res.status(400).json({ error: "Format alamat email burner tidak valid." });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: "Password mailbox harus 8-128 karakter." });
  }

  if (resolved.provider === "guerrillamail") {
    const localUser = address.split("@")[0].replace(/[^a-z0-9._-]/g, "") || `jst${Date.now().toString().slice(-6)}`;
    try {
      const initRes = await axios.get(`${GUERRILLA_API_BASE}?f=get_email_address`, {
        timeout: 9000,
        headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
      });
      const sidToken = String(initRes.data?.sid_token || "").trim();
      if (!sidToken) {
        return res.status(502).json({ error: "Gagal menginisialisasi sesi GuerrillaMail." });
      }
      const setRes = await axios.get(
        `${GUERRILLA_API_BASE}?f=set_email_user&email_user=${encodeURIComponent(localUser)}&lang=en&sid_token=${encodeURIComponent(sidToken)}`,
        {
          timeout: 9000,
          headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
        }
      );
      const finalToken = String(setRes.data?.sid_token || sidToken);
      const finalEmail = String(setRes.data?.email_addr || `${localUser}@guerrillamailblock.com`);
      return res.json({
        accountId: finalToken,
        address: finalEmail,
        password,
        token: finalToken,
        provider: "guerrillamail",
        createdAt: new Date().toISOString()
      });
    } catch {
      return res.status(502).json({ error: "Gagal terhubung ke server GuerrillaMail. Coba domain lain atau ulangi." });
    }
  }

  const { provider, baseUrl } = resolved;
  try {
    let accData: any = null;
    try {
      const accRes = await axios.post(
        `${baseUrl}/accounts`,
        { address, password },
        { timeout: 10000, headers: { "Content-Type": "application/json", Accept: "application/json" } }
      );
      accData = accRes.data;
    } catch (accErr: any) {
      if (accErr?.response?.status !== 422) {
        throw accErr;
      }
    }

    const candidates = buildMailLoginCandidates(address, accData?.address);
    const loginRes = await attemptMailTmTokenLogin(baseUrl, candidates, password);
    if (loginRes.token) {
      return res.json({
        accountId: String(accData?.id || loginRes.id || ""),
        address: String(accData?.address || loginRes.loginAddress || address),
        password,
        token: loginRes.token,
        provider,
        createdAt: new Date().toISOString()
      });
    }

    if (!accData) {
      return res.status(422).json({ error: "Alamat email sudah digunakan atau domain tidak tersedia. Gunakan nama alias lain." });
    }
    return res.status(502).json({ error: `Mailbox dibuat, tetapi gagal mengambil token sesi (HTTP ${loginRes.lastStatus || "ERR"}).` });
  } catch (err: any) {
    const status = err?.response?.status;
    if (status === 422) {
      return res.status(422).json({ error: "Alamat email sudah digunakan atau domain tidak tersedia. Gunakan nama alias lain." });
    }
    if (status === 429) {
      return res.status(429).json({ error: `Batas permintaan ${provider} tercapai (maks 2/menit). Pilih domain @guerrillamailblock.com untuk langsung membuat email.` });
    }
    return res.status(502).json({ error: `Gagal membuat burner mailbox di ${provider}. Pilih domain @guerrillamailblock.com sebagai alternatif.` });
  }
});

app.post("/api/osint/burner-mail/messages", async (req, res) => {
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const resolved = resolveMailProvider(req.body?.provider);
  if (!token || token.length < 8) {
    return res.status(400).json({ error: "Token sesi mailbox tidak valid." });
  }

  if (resolved.provider === "guerrillamail") {
    try {
      const response = await axios.get(
        `${GUERRILLA_API_BASE}?f=get_email_list&offset=0&sid_token=${encodeURIComponent(token)}`,
        { timeout: 10000, headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" } }
      );
      const list = Array.isArray(response.data?.list) ? response.data.list : [];
      const messages = list.map((m: any) => {
        const tsNum = Number(m.mail_timestamp);
        const createdAt =
          Number.isFinite(tsNum) && tsNum > 0
            ? new Date(tsNum * 1000).toISOString()
            : String(m.mail_date || new Date().toISOString());
        return {
          id: String(m.mail_id || ""),
          fromAddress: String(m.mail_from || ""),
          fromName: String(m.mail_from || "Unknown"),
          subject: String(m.mail_subject || "(Tanpa Subjek)"),
          intro: stripHtmlToPlainText(m.mail_excerpt || "").slice(0, 140),
          seen: Number(m.mail_read) === 1,
          hasAttachments: false,
          createdAt
        };
      });
      return res.json(messages);
    } catch {
      return res.status(502).json({ error: "Gagal menyinkronkan kotak masuk GuerrillaMail." });
    }
  }

  try {
    const response = await axios.get(`${resolved.baseUrl}/messages?page=1`, {
      timeout: 11000,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    const list = response.data?.["hydra:member"] ?? (Array.isArray(response.data) ? response.data : []);
    const messages = Array.isArray(list)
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
    res.json(messages);
  } catch (err: any) {
    if (err?.response?.status === 401) {
      return res.status(401).json({ error: "Sesi mailbox sudah kedaluwarsa atau telah dihapus." });
    }
    res.status(502).json({ error: "Gagal menyinkronkan kotak masuk burner email." });
  }
});

app.post("/api/osint/burner-mail/message/:id", async (req, res) => {
  const msgId = String(req.params.id || "").trim();
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const resolved = resolveMailProvider(req.body?.provider);
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(msgId)) {
    return res.status(400).json({ error: "ID pesan tidak valid." });
  }
  if (!token || token.length < 8) {
    return res.status(400).json({ error: "Token sesi mailbox tidak valid." });
  }

  if (resolved.provider === "guerrillamail") {
    try {
      const response = await axios.get(
        `${GUERRILLA_API_BASE}?f=fetch_email&email_id=${encodeURIComponent(msgId)}&sid_token=${encodeURIComponent(token)}`,
        { timeout: 10000, headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" } }
      );
      const m = response.data || {};
      const subject = String(m.mail_subject || "(Tanpa Subjek)");
      const plain = stripHtmlToPlainText(m.mail_body || m.mail_excerpt || "");
      const tsNum = Number(m.mail_timestamp);
      return res.json({
        id: String(m.mail_id || msgId),
        fromAddress: String(m.mail_from || ""),
        fromName: String(m.mail_from || "Unknown"),
        toAddress: String(m.mail_recipient || ""),
        subject,
        text: plain || "(Isi pesan kosong)",
        createdAt: Number.isFinite(tsNum) && tsNum > 0 ? new Date(tsNum * 1000).toISOString() : String(m.mail_date || ""),
        detectedCodes: extractOtpCandidates(subject, plain)
      });
    } catch {
      return res.status(502).json({ error: "Gagal memuat detail pesan masuk GuerrillaMail." });
    }
  }

  try {
    const response = await axios.get(`${resolved.baseUrl}/messages/${encodeURIComponent(msgId)}`, {
      timeout: 11000,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    });
    const m = response.data || {};
    const subject = String(m.subject || "(Tanpa Subjek)");
    const plain =
      typeof m.text === "string" && m.text.trim()
        ? m.text.trim()
        : stripHtmlToPlainText(m.html);
    const toList = Array.isArray(m.to) ? m.to.map((t: any) => t?.address).filter(Boolean).join(", ") : "";

    res.json({
      id: String(m.id || msgId),
      fromAddress: String(m.from?.address || ""),
      fromName: String(m.from?.name || m.from?.address || "Unknown"),
      toAddress: toList,
      subject,
      text: plain || "(Isi pesan kosong)",
      createdAt: String(m.createdAt || ""),
      detectedCodes: extractOtpCandidates(subject, plain)
    });
  } catch {
    res.status(502).json({ error: "Gagal memuat detail pesan masuk." });
  }
});

app.post("/api/osint/burner-mail/burn", async (req, res) => {
  const accountId = typeof req.body?.accountId === "string" ? req.body.accountId.trim() : "";
  const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
  const resolved = resolveMailProvider(req.body?.provider);
  if (!token || token.length < 8) {
    return res.status(400).json({ error: "Token sesi tidak valid." });
  }

  if (resolved.provider === "guerrillamail") {
    try {
      await axios.get(`${GUERRILLA_API_BASE}?f=forget_me&sid_token=${encodeURIComponent(token)}`, {
        timeout: 9000,
        headers: { Accept: "application/json", "User-Agent": "JST-OSINT/1.0" }
      });
    } catch {
      // session already forgotten/expired
    }
    return res.json({ burned: true });
  }

  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(accountId) || token.length < 20) {
    return res.status(400).json({ error: "Parameter akun atau token tidak valid." });
  }

  try {
    await axios.delete(`${resolved.baseUrl}/accounts/${encodeURIComponent(accountId)}`, {
      timeout: 10000,
      headers: { Authorization: `Bearer ${token}` }
    });
    res.json({ burned: true });
  } catch {
    res.status(502).json({ error: "Gagal menghapus akun burner dari server email." });
  }
});

// Web & PDF Deep Dossier Crawler
app.post("/api/osint/web-dossier", async (req, res) => {
  const target = typeof req.body?.target === "string" ? req.body.target.trim() : "";
  if (!target) {
    return res.status(400).json({ error: "Target is required" });
  }
  const rawProfiles = Array.isArray(req.body?.profileUrls) ? req.body.profileUrls : [];
  const profileUrls = rawProfiles
    .filter(
      (p: any): p is { name: string; url: string } =>
        Boolean(p && typeof p.name === "string" && typeof p.url === "string" && isSafePublicHttpUrl(p.url))
    )
    .slice(0, 10);

  try {
    const result = await runWebDossierEngine(
      target,
      {
        fetchText: async (url, opts) => {
          const resp = await fetchPublicStrictResponse(url, {
            timeoutMs: opts?.timeoutMs ?? 6000,
            maxHops: 4,
            maxBytes: 1024 * 1024,
            responseType: "text",
            headers: opts?.headers || {}
          });
          if (!resp) return null;
          return {
            status: resp.status,
            finalUrl: resp.finalUrl,
            text: typeof resp.data === "string" ? resp.data.slice(0, 350_000) : "",
            contentType: String(resp.headers?.["content-type"] || "")
          };
        },
        fetchBinary: async (url, opts) => {
          const resp = await fetchPublicStrictResponse(url, {
            timeoutMs: opts?.timeoutMs ?? 8000,
            maxHops: 4,
            maxBytes: opts?.maxBytes ?? 3 * 1024 * 1024,
            responseType: "arraybuffer",
            headers: opts?.headers || {}
          });
          if (!resp) return null;
          return {
            status: resp.status,
            finalUrl: resp.finalUrl,
            data: new Uint8Array(resp.data),
            contentType: String(resp.headers?.["content-type"] || "")
          };
        },
        inflate: async (compressed) => {
          try {
            const out = zlib.inflateSync(compressed);
            return new Uint8Array(out);
          } catch {
            try {
              const outRaw = zlib.inflateRawSync(compressed);
              return new Uint8Array(outRaw);
            } catch {
              return null;
            }
          }
        },
        pdfFallbackExtractor: async (bytes) => {
          try {
            const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
            const task = pdfjs.getDocument({
              data: new Uint8Array(bytes),
              useSystemFonts: true,
              verbosity: 0
            });
            const doc = await task.promise;
            const meta = await doc.getMetadata().catch(() => null);
            const info = (meta?.info || {}) as Record<string, unknown>;
            const pages = Math.min(doc.numPages, 20);
            const parts: string[] = [];
            for (let i = 1; i <= pages; i++) {
              const p = await doc.getPage(i);
              const c = await p.getTextContent();
              const txt = c.items.map((it: any) => (typeof it?.str === "string" ? it.str : "")).join(" ").trim();
              if (txt) parts.push(txt);
            }
            const pageCount = doc.numPages;
            await doc.cleanup().catch(() => undefined);
            await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.().catch(() => undefined);
            return {
              text: parts.join(" ").replace(/\s+/g, " ").trim(),
              pageCount,
              title: typeof info.Title === "string" ? info.Title : undefined,
              author: typeof info.Author === "string" ? info.Author : undefined,
              creator: typeof info.Creator === "string" ? info.Creator : undefined,
              producer: typeof info.Producer === "string" ? info.Producer : undefined
            };
          } catch {
            return null;
          }
        }
      },
      { profileUrls }
    );
    res.json(result);
  } catch {
    res.status(500).json({ error: "WEB_DOSSIER_FAILED" });
  }
});

// Safe CORS-free PDF Download Proxy
app.get("/api/osint/download-pdf", async (req, res) => {
  const url = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const rawName = typeof req.query?.name === "string" ? req.query.name.trim() : "dokumen.pdf";
  if (!url || !isSafePublicHttpUrl(url)) {
    return res.status(400).json({ error: "INVALID_PDF_URL" });
  }

  try {
    const resp = await fetchPublicStrictResponse(url, {
      timeoutMs: 15000,
      maxHops: 4,
      maxBytes: 15 * 1024 * 1024,
      responseType: "arraybuffer",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
        Accept: "application/pdf,*/*"
      }
    });
    if (!resp || resp.status < 200 || resp.status >= 300) {
      return res.status(403).json({ error: "BLOCKED_OR_UNREACHABLE_PDF" });
    }

    const buf = Buffer.from(resp.data);
    const ct = String(resp.headers?.["content-type"] || "").toLowerCase();
    const isPdfMagic = buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
    if (!isPdfMagic && !ct.includes("application/pdf")) {
      return res.status(415).json({ error: "UNSUPPORTED_NON_PDF_RESPONSE" });
    }

    const safeFilename =
      rawName.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "dokumen";
    const finalFilename = safeFilename.toLowerCase().endsWith(".pdf") ? safeFilename : `${safeFilename}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("Content-Disposition", `attachment; filename="${finalFilename}"`);
    res.send(buf);
  } catch {
    res.status(502).json({ error: "PDF_DOWNLOAD_FAILED" });
  }
});

// ==========================================
// ANIME & DONGHUA SUB INDO MULTI-SOURCE API
// ==========================================

const ANIME_CACHE_TTL_MS = 3 * 60 * 1000;
const animeServerCache = new Map<string, { expiresAt: number; payload: unknown }>();

function getCachedAnimePayload<T>(key: string): T | null {
  const hit = animeServerCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    animeServerCache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function setCachedAnimePayload(key: string, payload: unknown): void {
  if (animeServerCache.size > 150) {
    const oldestKey = animeServerCache.keys().next().value;
    if (oldestKey) animeServerCache.delete(oldestKey);
  }
  animeServerCache.set(key, { expiresAt: Date.now() + ANIME_CACHE_TTL_MS, payload });
}

function sanitizeAnimeSlugParam(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  const cleaned = s.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 140);
  if (!cleaned || cleaned === "." || cleaned === "..") return "";
  return cleaned;
}

async function fetchPublicHtmlStrict(
  url: string,
  timeoutMs = 9500,
  customReferer?: string
): Promise<{ html: string; finalUrl: string } | null> {
  let currentUrl = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isSafePublicHttpUrl(currentUrl)) return null;
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    const publicIp = await resolvePublicDomain(parsed.hostname);
    if (!publicIp || isPrivateOrReservedIp(publicIp)) return null;

    try {
      const resp = await axios.get<string>(currentUrl, {
        timeout: timeoutMs,
        family: 4,
        maxRedirects: 0,
        maxContentLength: 4 * 1024 * 1024,
        responseType: "text",
        validateStatus: (status) => status >= 200 && status < 400,
        headers: {
          ...buildBrowserHtmlHeaders(customReferer || parsed.origin),
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
        }
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers?.location;
        if (typeof loc !== "string" || !loc.trim()) return null;
        try {
          currentUrl = new URL(loc.trim(), currentUrl).toString();
        } catch {
          return null;
        }
        continue;
      }

      const html = typeof resp.data === "string" ? resp.data : String(resp.data || "");
      if (!html || html.length < 250) return null;
      if (/Just a moment\.\.\.|cf-browser-verification|Attention Required!\s*\|\s*Cloudflare/i.test(html)) {
        return null;
      }
      return { html, finalUrl: currentUrl };
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchPublicJsonStrict(url: string, timeoutMs = 8500): Promise<any | null> {
  let currentUrl = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isSafePublicHttpUrl(currentUrl)) return null;
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    const publicIp = await resolvePublicDomain(parsed.hostname);
    if (!publicIp || isPrivateOrReservedIp(publicIp)) return null;

    try {
      const resp = await axios.get(currentUrl, {
        timeout: timeoutMs,
        family: 4,
        maxRedirects: 0,
        maxContentLength: 2 * 1024 * 1024,
        responseType: "json",
        validateStatus: (status) => status >= 200 && status < 400,
        headers: {
          ...buildBrowserJsonHeaders(parsed.origin),
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8"
        }
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers?.location;
        if (typeof loc !== "string" || !loc.trim()) return null;
        try {
          currentUrl = new URL(loc.trim(), currentUrl).toString();
        } catch {
          return null;
        }
        continue;
      }

      if (!resp.data || typeof resp.data !== "object") return null;
      return resp.data;
    } catch {
      return null;
    }
  }
  return null;
}

async function fetchPublicImageBinaryStrict(
  url: string,
  timeoutMs = 7000
): Promise<{ data: Buffer; contentType: string } | null> {
  let currentUrl = url;
  for (let hop = 0; hop < 3; hop += 1) {
    if (!isSafePublicHttpUrl(currentUrl)) return null;
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }

    const publicIp = await resolvePublicDomain(parsed.hostname);
    if (!publicIp || isPrivateOrReservedIp(publicIp)) return null;

    try {
      const resp = await axios.get<ArrayBuffer>(currentUrl, {
        timeout: timeoutMs,
        family: 4,
        maxRedirects: 0,
        maxContentLength: 5 * 1024 * 1024,
        responseType: "arraybuffer",
        validateStatus: (status) => status >= 200 && status < 400,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          Referer: `${parsed.origin}/`,
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8"
        }
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers?.location;
        if (typeof loc !== "string" || !loc.trim()) return null;
        try {
          currentUrl = new URL(loc.trim(), currentUrl).toString();
        } catch {
          return null;
        }
        continue;
      }

      const safeMime = normalizeSafeRasterImageMime(String(resp.headers?.["content-type"] || ""));
      if (!safeMime) {
        return null;
      }
      const buf = Buffer.from(resp.data);
      if (buf.length < 120) return null;
      return {
        data: buf,
        contentType: safeMime
      };
    } catch {
      return null;
    }
  }
  return null;
}

app.get("/api/anime/image-proxy", async (req, res) => {
  const rawUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const safeInput = sanitizeExternalMediaUrl(rawUrl, undefined, { preserveHttpForIp: true });
  if (!safeInput || !isSafePublicHttpUrl(safeInput)) {
    return res.status(400).end();
  }

  const candidates = buildAnichinPosterCandidates(safeInput);
  if (safeInput.startsWith("http://") && !candidates.includes(safeInput)) {
    candidates.unshift(safeInput);
  }

  for (const cand of candidates) {
    const fetched = await fetchPublicImageBinaryStrict(cand, 6500);
    if (fetched) {
      res.setHeader("Content-Type", fetched.contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "sandbox");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      return res.send(fetched.data);
    }
  }

  return res.status(404).end();
});

async function fetchThemesiaValidated<T>(
  pathSuffix: string,
  validator: (html: string, baseUrl: string) => T | null
): Promise<T | null> {
  const cleanSuffix = pathSuffix.startsWith("/") ? pathSuffix : `/${pathSuffix}`;
  for (const base of ANICHIN_BASE_CANDIDATES) {
    const fetched = await fetchPublicHtmlStrict(`${base}${cleanSuffix}`, 8500);
    if (!fetched) continue;
    let resolvedBase: string = base;
    try {
      resolvedBase = new URL(fetched.finalUrl).origin;
    } catch {
      resolvedBase = base;
    }
    const parsed = validator(fetched.html, resolvedBase);
    if (parsed !== null) {
      return parsed;
    }
  }
  return null;
}

function enrichDonghuaCardPostersFromThemesia(cards: AnimeCardItem[], themesiaCards: AnimeCardItem[]): AnimeCardItem[] {
  if (themesiaCards.length === 0) return cards;
  const posterMap = new Map<string, string>();
  for (const tc of themesiaCards) {
    if (!tc.posterUrl) continue;
    const slugKey = (tc.seriesSlug || tc.slug).toLowerCase();
    const titleKey = tc.title.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (slugKey) posterMap.set(slugKey, tc.posterUrl);
    if (titleKey) posterMap.set(titleKey, tc.posterUrl);
  }
  return cards.map((card) => {
    const slugKey = (card.seriesSlug || card.slug).toLowerCase();
    const titleKey = card.title.toLowerCase().replace(/[^a-z0-9]+/g, "");
    const matched = posterMap.get(slugKey) || posterMap.get(titleKey);
    if (matched) return { ...card, posterUrl: matched };
    if (/anichin\.(moe|cafe|vip|team)/i.test(card.posterUrl)) {
      const cands = buildAnichinPosterCandidates(card.posterUrl);
      return { ...card, posterUrl: cands[0] || card.posterUrl };
    }
    return card;
  });
}

async function resolveLazyServerUrlServer(
  provider: AnimeProviderId,
  serverId: string
): Promise<{ embedUrl: string; streamUrl: string; kind: "hls" | "mp4" | "iframe" }> {
  const cleanSrv = serverId.replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 128);
  if (!cleanSrv) return { embedUrl: "", streamUrl: "", kind: "iframe" };

  const endpoint =
    provider === "sanka-samehadaku"
      ? `${SANKA_API_BASE}/anime/samehadaku/server/${encodeURIComponent(cleanSrv)}`
      : provider === "sanka-otakudesu"
        ? `${SANKA_API_BASE}/anime/server/${encodeURIComponent(cleanSrv)}`
        : "";
  if (!endpoint) return { embedUrl: "", streamUrl: "", kind: "iframe" };

  const json = await fetchPublicJsonStrict(endpoint, 5500);
  const rawUrl = typeof json?.data?.url === "string" ? json.data.url : "";
  const safeEmbed = sanitizeExternalMediaUrl(rawUrl);
  if (!safeEmbed) return { embedUrl: "", streamUrl: "", kind: "iframe" };

  if (/\.(m3u8|mp4)(\?|$|#)/i.test(safeEmbed)) {
    return {
      embedUrl: safeEmbed,
      streamUrl: safeEmbed,
      kind: /\.m3u8/i.test(safeEmbed) ? "hls" : "mp4"
    };
  }

  const fetched = await fetchPublicHtmlStrict(safeEmbed, 4500);
  if (fetched) {
    const direct = extractDirectStreamUrlsFromHtml(fetched.html, fetched.finalUrl);
    if (direct.length > 0) {
      return { embedUrl: safeEmbed, streamUrl: direct[0].url, kind: direct[0].kind };
    }
  }

  return { embedUrl: safeEmbed, streamUrl: "", kind: "iframe" };
}

async function enrichWatchMirrorsServer(watchData: AnimeWatchData): Promise<AnimeWatchData> {
  const chosenResolutions = new Set<string>();
  const lazyIndices: number[] = [];
  watchData.mirrors.forEach((m, idx) => {
    if (!m.embedUrl && m.lazyServerId && m.lazyProvider && !chosenResolutions.has(m.resolution) && lazyIndices.length < 4) {
      chosenResolutions.add(m.resolution);
      lazyIndices.push(idx);
    }
  });

  if (lazyIndices.length > 0) {
    await Promise.allSettled(
      lazyIndices.map(async (idx) => {
        const m = watchData.mirrors[idx];
        if (!m.lazyServerId || !m.lazyProvider) return;
        const resolved = await resolveLazyServerUrlServer(m.lazyProvider, m.lazyServerId);
        if (resolved.embedUrl) {
          watchData.mirrors[idx] = {
            ...m,
            embedUrl: resolved.embedUrl,
            directVideoUrl: resolved.streamUrl,
            streamKind: resolved.kind
          };
        }
      })
    );
  }

  const probeIndices = watchData.mirrors
    .map((m, idx) => ({ m, idx }))
    .filter((entry) => entry.m.streamKind === "iframe" && Boolean(entry.m.embedUrl))
    .slice(0, 4);

  await Promise.allSettled(
    probeIndices.map(async ({ m, idx }) => {
      const fetched = await fetchPublicHtmlStrict(m.embedUrl, 4500, watchData.sourceBaseUrl);
      if (!fetched) return;
      if (/<title>\s*Upcoming\s*<\/title>/i.test(fetched.html)) {
        watchData.mirrors[idx] = {
          ...m,
          embedUrl: "",
          directVideoUrl: "",
          lazyServerId: ""
        };
        return;
      }
      const directList = extractDirectStreamUrlsFromHtml(fetched.html, fetched.finalUrl);
      if (directList.length > 0) {
        watchData.mirrors[idx] = {
          ...m,
          directVideoUrl: directList[0].url,
          streamKind: directList[0].kind
        };
      }
    })
  );

  watchData.mirrors = sanitizeAndRankMirrors(
    watchData.mirrors.filter((m) => Boolean(m.embedUrl || m.directVideoUrl || m.lazyServerId)),
    20
  );
  return watchData;
}

async function fetchMovieProviderCatalogServer(
  provider: AnimeProviderId,
  pageNum: number
): Promise<{ label: string; cards: AnimeCardItem[] } | null> {
  if (provider === "dutafilm-movie") {
    const primaryUrl =
      pageNum > 1 ? `${DUTAFILM_BASE_URL}/year/2025/page/${pageNum}/` : `${DUTAFILM_BASE_URL}/year/2025/`;
    const fetched = await fetchPublicHtmlStrict(primaryUrl, 9000);
    let cards = fetched
      ? parseIdmuviCardsHtml(fetched.html, DUTAFILM_BASE_URL, "dutafilm-movie", "Dutafilm Movie", "Movie", 28).filter(
          (c) => c.type === "Movie"
        )
      : [];
    if (pageNum === 1 && cards.length < 16) {
      const yr24 = await fetchPublicHtmlStrict(`${DUTAFILM_BASE_URL}/year/2024/`, 8500);
      if (yr24) {
        const extra = parseIdmuviCardsHtml(yr24.html, DUTAFILM_BASE_URL, "dutafilm-movie", "Dutafilm Movie", "Movie", 24).filter(
          (c) => c.type === "Movie"
        );
        cards = interleaveCardLists([cards, extra], 24);
      }
    }
    return cards.length > 0 ? { label: "Dutafilm Movie", cards } : null;
  }

  if (provider === "sohib21-movie") {
    const primaryUrl =
      pageNum > 1 ? `${SOHIB21_BASE_URL}/year/2025/page/${pageNum}/` : `${SOHIB21_BASE_URL}/year/2025/`;
    const fetched = await fetchPublicHtmlStrict(primaryUrl, 9000);
    let cards = fetched
      ? parseIdmuviCardsHtml(fetched.html, SOHIB21_BASE_URL, "sohib21-movie", "Sohib21 Movie", "Movie", 24).filter(
          (c) => c.type === "Movie"
        )
      : [];
    if (pageNum === 1 && cards.length < 12) {
      const yr24 = await fetchPublicHtmlStrict(`${SOHIB21_BASE_URL}/year/2024/`, 8500);
      if (yr24) {
        const extra = parseIdmuviCardsHtml(yr24.html, SOHIB21_BASE_URL, "sohib21-movie", "Sohib21 Movie", "Movie", 20).filter(
          (c) => c.type === "Movie"
        );
        cards = interleaveCardLists([cards, extra], 24);
      }
    }
    return cards.length > 0 ? { label: "Sohib21 Movie", cards } : null;
  }

  if (provider === "oppadrama-movie") {
    const primaryUrl =
      pageNum > 1 ? `${OPPADRAMA_BASE_URL}/year/2025/page/${pageNum}/` : `${OPPADRAMA_BASE_URL}/year/2025/`;
    const fetched = await fetchPublicHtmlStrict(primaryUrl, 9000);
    if (!fetched) return null;
    const cards = parseIdmuviCardsHtml(fetched.html, OPPADRAMA_BASE_URL, "oppadrama-movie", "Oppadrama Movie", "Movie", 24).filter(
      (c) => c.type === "Movie"
    );
    return cards.length > 0 ? { label: "Oppadrama Movie", cards } : null;
  }

  if (provider === "rebahin-movie") {
    const suffix = pageNum > 1 ? `/page/${pageNum}/` : "/";
    const fetched = await fetchPublicHtmlStrict(`${REBAHIN_BASE_URL}${suffix}`, 9500);
    if (!fetched) return null;
    const cards = parseRebahinCardsHtml(fetched.html, 24);
    return cards.length > 0 ? { label: "Rebahin Movie", cards } : null;
  }

  if (provider === "drakorcute-movie") {
    const suffix = pageNum > 1 ? `/page/${pageNum}/` : "/year/2026/";
    const fetched = await fetchPublicHtmlStrict(`${DRAKORCUTE_BASE_URL}${suffix}`, 9500);
    if (!fetched) return null;
    const cards = parseIdmuviCardsHtml(fetched.html, DRAKORCUTE_BASE_URL, "drakorcute-movie", "DrakorCute Movie", "Movie", 24)
      .filter((c) => c.type === "Movie");
    return cards.length > 0 ? { label: "DrakorCute Movie", cards } : null;
  }

  if (provider === "samehadaku-movie") {
    if (pageNum > 1) return null;
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/movies`, 8500);
    const cards = normalizeSamehadakuMoviesList(json);
    return cards.length > 0 ? { label: "Samehadaku Movie", cards } : null;
  }

  return null;
}

async function fetchDrakorProviderCatalogServer(
  provider: AnimeProviderId,
  pageNum: number
): Promise<{ label: string; cards: AnimeCardItem[] } | null> {
  if (provider === "drakorcute-drakor") {
    const path = pageNum > 1 ? `/country/south-korea/page/${pageNum}/` : "/country/south-korea/";
    const fetched = await fetchPublicHtmlStrict(`${DRAKORCUTE_BASE_URL}${path}`, 9500);
    if (fetched) {
      const cards = parseIdmuviCardsHtml(fetched.html, DRAKORCUTE_BASE_URL, "drakorcute-drakor", "DrakorCute", "Drakor", 24);
      if (cards.length > 0) return { label: "DrakorCute (Utama)", cards };
    }
    return null;
  }

  if (provider === "oppadrama-drakor") {
    const path = pageNum > 1 ? `/page/${pageNum}/` : "/";
    const fetched = await fetchPublicHtmlStrict(`${OPPADRAMA_BASE_URL}${path}`, 9500);
    if (!fetched) return null;
    const cards = parseIdmuviCardsHtml(fetched.html, OPPADRAMA_BASE_URL, "oppadrama-drakor", "Oppadrama", "Drakor", 24);
    return cards.length > 0 ? { label: "Oppadrama", cards } : null;
  }

  if (provider === "dutafilm-drakor") {
    const path = pageNum > 1 ? `/drama-korea/page/${pageNum}/` : "/drama-korea/";
    const fetched = await fetchPublicHtmlStrict(`${DUTAFILM_BASE_URL}${path}`, 9500);
    if (!fetched) return null;
    const cards = parseIdmuviCardsHtml(fetched.html, DUTAFILM_BASE_URL, "dutafilm-drakor", "Dutafilm Drakor", "Drakor", 24);
    return cards.length > 0 ? { label: "Dutafilm Drakor", cards } : null;
  }

  if (provider === "sohib21-drakor") {
    const paths = pageNum > 1
      ? [`/category/drama-korea/page/${pageNum}/`, `/tv/page/${pageNum}/`]
      : ["/category/drama-korea/", "/tv/"];
    for (const p of paths) {
      const fetched = await fetchPublicHtmlStrict(`${SOHIB21_BASE_URL}${p}`, 8500);
      if (!fetched) continue;
      const cards = parseIdmuviCardsHtml(fetched.html, SOHIB21_BASE_URL, "sohib21-drakor", "Sohib21 Drakor", "Drakor", 24);
      if (cards.length > 0) return { label: "Sohib21 Drakor", cards };
    }
    return null;
  }

  if (provider === "drakorindo-drakor") {
    const path = pageNum > 1 ? `/page/${pageNum}/` : "/";
    const fetched = await fetchPublicHtmlStrict(`${DRAKORINDO_BASE_URL}${path}`, 9500);
    if (!fetched) return null;
    const cards = parseDrakorindoCardsHtml(fetched.html, 20);
    return cards.length > 0 ? { label: "DrakorIndo", cards } : null;
  }

  return null;
}

async function fetchSeriesFromProviderServer(
  provider: AnimeProviderId,
  slug: string
): Promise<AnimeSeriesDetail | null> {
  if (provider === "rebahin-movie") {
    const relPath = decodeStructuredMediaPath(slug);
    const paths = relPath.startsWith("/nonton/") || relPath.startsWith("/film/") ? [relPath] : [`/nonton/${slug}/`, `/film/${slug}/`];
    for (const p of paths) {
      const fetched = await fetchPublicHtmlStrict(`${REBAHIN_BASE_URL}${p}`, 9500);
      if (fetched) {
        const { detail } = parseRebahinSeriesAndWatchHtml(fetched.html, slug);
        if (detail.episodes.length > 0) return detail;
      }
    }
    return null;
  }

  if (
    provider === "dutafilm-movie" ||
    provider === "sohib21-movie" ||
    provider === "oppadrama-movie" ||
    provider === "drakorcute-movie" ||
    provider === "drakorcute-drakor" ||
    provider === "oppadrama-drakor" ||
    provider === "dutafilm-drakor" ||
    provider === "sohib21-drakor"
  ) {
    const info = getMovieOrDrakorProviderBase(provider);
    if (!info) return null;
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchPublicHtmlStrict(`${info.baseUrl}${relPath}`, 9500);
    if (!fetched) return null;
    const detail = parseIdmuviSeriesHtml(fetched.html, info.baseUrl, provider, info.label, slug, info.kind);
    return detail.episodes.length > 0 || detail.synopsis !== "Sinopsis belum tersedia." ? detail : null;
  }

  if (provider === "drakorindo-drakor") {
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchPublicHtmlStrict(`${DRAKORINDO_BASE_URL}${relPath}`, 9500);
    if (!fetched) return null;
    const { detail } = parseDrakorindoDetailAndWatch(fetched.html, slug);
    return detail;
  }

  if (provider === "samehadaku-movie") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/anime/${encodeURIComponent(slug)}`);
    const detail = normalizeSankaSamehadakuSeries(json, slug);
    if (!detail) return null;
    return {
      ...detail,
      type: "Movie",
      provider: "samehadaku-movie",
      sourceLabel: "Samehadaku Movie",
      episodes: detail.episodes.map((ep) => ({ ...ep, provider: "samehadaku-movie" }))
    };
  }

  if (provider === "sanka-donghua") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(slug)}`);
    const detail = normalizeSankaDonghuaSeries(json, slug);
    if (detail && detail.episodes.length > 0) {
      const cands = buildAnichinPosterCandidates(detail.posterUrl);
      return { ...detail, posterUrl: cands[0] || detail.posterUrl };
    }
    const epJson = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    const parentSlug = sanitizeAnimeSlugParam(epJson?.donghua_details?.slug || epJson?.navigation?.all_episodes?.slug);
    if (parentSlug && parentSlug !== slug) {
      const parentJson = await fetchPublicJsonStrict(
        `${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(parentSlug)}`
      );
      const parentDetail = normalizeSankaDonghuaSeries(parentJson, parentSlug);
      if (parentDetail) {
        const cands = buildAnichinPosterCandidates(parentDetail.posterUrl);
        return { ...parentDetail, posterUrl: cands[0] || parentDetail.posterUrl };
      }
    }
    return detail;
  }

  if (provider === "sanka-otakudesu") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/anime/${encodeURIComponent(slug)}`);
    return normalizeSankaOtakudesuSeries(json, slug);
  }

  if (provider === "sanka-samehadaku") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/anime/${encodeURIComponent(slug)}`);
    return normalizeSankaSamehadakuSeries(json, slug);
  }

  if (provider === "sanka-oploverz") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/oploverz/anime/${encodeURIComponent(slug)}`);
    const direct = normalizeSankaOploverzSeries(json, slug);
    if (direct && direct.episodes.length > 0) return direct;
    const stripped = slug.replace(/-(?:episode|ep)-\d+.*$/i, "");
    if (stripped && stripped !== slug) {
      const strippedJson = await fetchPublicJsonStrict(
        `${SANKA_API_BASE}/anime/oploverz/anime/${encodeURIComponent(stripped)}`
      );
      const strippedDetail = normalizeSankaOploverzSeries(strippedJson, stripped);
      if (strippedDetail) return strippedDetail;
    }
    return direct;
  }

  const validator = (html: string, baseUrl: string) => {
    const parsed = parseAnichinSeriesHtml(html, baseUrl, slug);
    if (parsed.episodes.length > 0) return parsed;
    const parentSlug = sanitizeAnimeSlugParam(extractParentSeriesSlugFromHtml(html));
    if (parentSlug && parentSlug !== slug) {
      return { redirectSlug: parentSlug, fallbackDetail: parsed };
    }
    return /entry-title|eplister/i.test(html) ? parsed : null;
  };

  for (const prefix of [`/seri/${slug}/`, `/${slug}/`]) {
    const res = await fetchThemesiaValidated<AnimeSeriesDetail | { redirectSlug: string; fallbackDetail: AnimeSeriesDetail }>(
      prefix,
      validator
    );
    if (!res) continue;
    if ("redirectSlug" in res) {
      for (const pPrefix of [`/seri/${res.redirectSlug}/`, `/${res.redirectSlug}/`]) {
        const parentDetail = await fetchThemesiaValidated(pPrefix, (h, b) => {
          const pd = parseAnichinSeriesHtml(h, b, res.redirectSlug);
          return pd.episodes.length > 0 ? pd : null;
        });
        if (parentDetail) return parentDetail;
      }
      return res.fallbackDetail;
    }
    return res;
  }
  return null;
}

async function fetchWatchFromProviderServer(
  provider: AnimeProviderId,
  slug: string
): Promise<AnimeWatchData | null> {
  if (provider === "rebahin-movie") {
    const relPath = decodeStructuredMediaPath(slug);
    const paths = relPath.startsWith("/nonton/") || relPath.startsWith("/film/") ? [relPath] : [`/nonton/${slug}/`, `/film/${slug}/`];
    for (const p of paths) {
      const fetched = await fetchPublicHtmlStrict(`${REBAHIN_BASE_URL}${p}`, 9500);
      if (fetched) {
        const { watch } = parseRebahinSeriesAndWatchHtml(fetched.html, slug);
        if (watch && watch.mirrors.length > 0) return watch;
      }
    }
    return null;
  }

  if (
    provider === "dutafilm-movie" ||
    provider === "sohib21-movie" ||
    provider === "oppadrama-movie" ||
    provider === "drakorcute-movie" ||
    provider === "drakorcute-drakor" ||
    provider === "oppadrama-drakor" ||
    provider === "dutafilm-drakor" ||
    provider === "sohib21-drakor"
  ) {
    const info = getMovieOrDrakorProviderBase(provider);
    if (!info) return null;
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchPublicHtmlStrict(`${info.baseUrl}${relPath}`, 9500);
    if (!fetched) return null;

    const tabUrls = parseIdmuviPlayerTabUrls(fetched.html, info.baseUrl);
    const extraMirrors: AnimeStreamMirror[] = [];
    if (tabUrls.length > 1) {
      await Promise.allSettled(
        tabUrls.slice(1, 4).map(async (tabUrl) => {
          const tabFetched = await fetchPublicHtmlStrict(tabUrl, 6000);
          if (tabFetched) {
            extraMirrors.push(...extractIdmuviMirrorsFromHtml(tabFetched.html, info.baseUrl));
          }
        })
      );
    }

    return parseIdmuviWatchHtml(fetched.html, info.baseUrl, provider, info.label, slug, extraMirrors);
  }

  if (provider === "drakorindo-drakor") {
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchPublicHtmlStrict(`${DRAKORINDO_BASE_URL}${relPath}`, 9500);
    if (!fetched) return null;
    return parseDrakorindoDetailAndWatch(fetched.html, slug).watch;
  }

  if (provider === "samehadaku-movie") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/episode/${encodeURIComponent(slug)}`);
    const w = normalizeSankaSamehadakuWatch(json, slug);
    return w ? { ...w, provider: "samehadaku-movie", sourceLabel: "Samehadaku Movie" } : null;
  }

  if (provider === "sanka-donghua") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    const w = normalizeSankaDonghuaWatch(json, slug);
    if (w) {
      const cands = buildAnichinPosterCandidates(w.posterUrl);
      return { ...w, posterUrl: cands[0] || w.posterUrl };
    }
    return null;
  }
  if (provider === "sanka-otakudesu") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaOtakudesuWatch(json, slug);
  }
  if (provider === "sanka-samehadaku") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaSamehadakuWatch(json, slug);
  }
  if (provider === "sanka-oploverz") {
    const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/oploverz/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaOploverzWatch(json, slug);
  }
  return await fetchThemesiaValidated(`/${slug}/`, (html, baseUrl) => {
    const w = parseAnichinWatchHtml(html, baseUrl, slug);
    return w.mirrors.length > 0 ? w : null;
  });
}

function normalizeCategoryParam(raw: unknown): "Semua" | AnimeMediaKind {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "donghua") return "Donghua";
  if (s === "anime") return "Anime";
  if (s === "movie") return "Movie";
  if (s === "drakor") return "Drakor";
  return "Semua";
}

app.get("/api/anime/home", async (req, res) => {
  const pageNum = Math.max(1, Math.min(30, Math.floor(Number(req.query?.page) || 1)));
  const category = normalizeCategoryParam(req.query?.category);
  const cacheKey = `home:${category}:${pageNum}`;
  const cached = getCachedAnimePayload<AnimeHomePayload>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const activeSources: string[] = [];
    const failedSources: string[] = [];
    const latestBuckets: AnimeCardItem[][] = [];
    const popularBuckets: AnimeCardItem[][] = [];

    const wantDonghua = category === "Semua" || category === "Donghua";
    const wantAnime = category === "Semua" || category === "Anime";
    const wantMovie = category === "Semua" || category === "Movie";
    const wantDrakor = category === "Semua" || category === "Drakor";

    const donghuaPromise = wantDonghua
      ? (async () => {
          const suffix = pageNum > 1 ? `/page/${pageNum}/` : "/";
          const [themesiaRes, sankaRes] = await Promise.allSettled([
            fetchThemesiaValidated(suffix, (html, baseUrl) => {
              const p = parseAnichinHomeHtml(html, baseUrl, pageNum);
              return p.latest.length > 0 || p.popular.length > 0 ? p : null;
            }),
            fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/donghua/home/${pageNum}`, 7500)
          ]);

          const themesia = themesiaRes.status === "fulfilled" ? themesiaRes.value : null;
          const sankaJson = sankaRes.status === "fulfilled" ? sankaRes.value : null;
          const sankaParsed = sankaJson ? normalizeSankaDonghuaHome(sankaJson, pageNum) : { latest: [], popular: [] };

          if (themesia && (themesia.latest.length > 0 || themesia.popular.length > 0)) {
            return {
              label: `${themesia.activeSources?.[0] || "Donghua Mirror"} (Donghua)`,
              latest: themesia.latest,
              popular: themesia.popular
            };
          }

          if (sankaParsed.latest.length > 0 || sankaParsed.popular.length > 0) {
            return {
              label: "Anichin API (Donghua)",
              latest: enrichDonghuaCardPostersFromThemesia(sankaParsed.latest, []),
              popular: enrichDonghuaCardPostersFromThemesia(sankaParsed.popular, [])
            };
          }
          throw new Error("Donghua sources unavailable");
        })()
      : Promise.resolve(null);

    const otakuPromise = wantAnime
      ? (async () => {
          const url =
            pageNum === 1
              ? `${SANKA_API_BASE}/anime/home`
              : `${SANKA_API_BASE}/anime/ongoing-anime?page=${pageNum}`;
          const json = await fetchPublicJsonStrict(url);
          const parsed = normalizeSankaOtakudesuHome(json, pageNum);
          if (parsed.latest.length === 0 && parsed.popular.length === 0) {
            throw new Error("Otakudesu empty");
          }
          return { label: "Otakudesu (Anime)", ...parsed };
        })()
      : Promise.resolve(null);

    const samehadakuPromise = wantAnime
      ? (async () => {
          if (pageNum > 1) throw new Error("Samehadaku page 1 feed only");
          const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/home`);
          const parsed = normalizeSankaSamehadakuHome(json);
          if (parsed.latest.length === 0 && parsed.popular.length === 0) {
            throw new Error("Samehadaku empty");
          }
          return { label: "Samehadaku (Anime)", ...parsed };
        })()
      : Promise.resolve(null);

    const moviePromise = wantMovie
      ? (async () => {
          const hits: { label: string; cards: AnimeCardItem[] }[] = [];
          const missed: string[] = [];
          const maxProviders = category === "Movie" ? 3 : 2;
          for (const prov of MOVIE_PROVIDER_ORDER) {
            const res = await fetchMovieProviderCatalogServer(prov, pageNum);
            if (res && res.cards.length > 0) {
              hits.push(res);
              if (hits.length >= maxProviders) break;
            } else if (!(prov === "samehadaku-movie" && pageNum > 1)) {
              const info = getMovieOrDrakorProviderBase(prov);
              missed.push(info?.label || prov);
            }
          }
          if (hits.length === 0) {
            throw new Error("Movie sources unavailable");
          }
          return { hits, missed };
        })()
      : Promise.resolve(null);

    const drakorPromise = wantDrakor
      ? (async () => {
          const hits: { label: string; cards: AnimeCardItem[] }[] = [];
          const missed: string[] = [];
          const maxProviders = category === "Drakor" ? 4 : 2;
          for (const prov of DRAKOR_PROVIDER_ORDER) {
            const res = await fetchDrakorProviderCatalogServer(prov, pageNum);
            if (res && res.cards.length > 0) {
              hits.push(res);
              if (hits.length >= maxProviders) break;
            } else {
              const info = getMovieOrDrakorProviderBase(prov);
              missed.push(info?.label || prov);
            }
          }
          if (hits.length === 0) {
            throw new Error("Drakor sources unavailable");
          }
          return { hits, missed };
        })()
      : Promise.resolve(null);

    const [donghuaRes, otakuRes, samehadakuRes, movieRes, drakorRes] = await Promise.allSettled([
      donghuaPromise,
      otakuPromise,
      samehadakuPromise,
      moviePromise,
      drakorPromise
    ]);

    if (wantDonghua) {
      if (donghuaRes.status === "fulfilled" && donghuaRes.value) {
        activeSources.push(donghuaRes.value.label);
        if (donghuaRes.value.latest.length > 0) latestBuckets.push(donghuaRes.value.latest);
        if (donghuaRes.value.popular.length > 0) popularBuckets.push(donghuaRes.value.popular);
      } else {
        failedSources.push("Donghua (Anichin/Donghive)");
      }
    }

    if (wantAnime) {
      if (otakuRes.status === "fulfilled" && otakuRes.value) {
        activeSources.push(otakuRes.value.label);
        if (otakuRes.value.latest.length > 0) latestBuckets.push(otakuRes.value.latest);
        if (otakuRes.value.popular.length > 0) popularBuckets.push(otakuRes.value.popular);
      } else {
        failedSources.push("Otakudesu");
      }

      if (samehadakuRes.status === "fulfilled" && samehadakuRes.value) {
        activeSources.push(samehadakuRes.value.label);
        if (samehadakuRes.value.latest.length > 0) latestBuckets.push(samehadakuRes.value.latest);
        if (samehadakuRes.value.popular.length > 0) popularBuckets.push(samehadakuRes.value.popular);
      } else if (pageNum === 1) {
        failedSources.push("Samehadaku");
      }

      if (otakuRes.status === "rejected" && samehadakuRes.status === "rejected") {
        const oploverzJson = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/oploverz/home`);
        const oploverzList = normalizeSankaOploverzList(oploverzJson);
        if (oploverzList.length > 0) {
          activeSources.push("Oploverz (Anime Cadangan)");
          latestBuckets.push(oploverzList);
        } else {
          failedSources.push("Oploverz");
        }
      }
    }

    if (wantMovie) {
      if (movieRes.status === "fulfilled" && movieRes.value) {
        for (const h of movieRes.value.hits) {
          activeSources.push(h.label);
          latestBuckets.push(h.cards);
          popularBuckets.push(h.cards.slice(0, 8));
        }
        failedSources.push(...movieRes.value.missed);
      } else {
        failedSources.push("Movie Sub Indo");
      }
    }

    if (wantDrakor) {
      if (drakorRes.status === "fulfilled" && drakorRes.value) {
        for (const h of drakorRes.value.hits) {
          activeSources.push(h.label);
          latestBuckets.push(h.cards);
          popularBuckets.push(h.cards.slice(0, 8));
        }
        failedSources.push(...drakorRes.value.missed);
      } else {
        failedSources.push("Drakor Sub Indo");
      }
    }

    const latest = interleaveCardLists(latestBuckets, 48);
    const popular = interleaveCardLists(popularBuckets, 16);

    if (latest.length === 0 && popular.length === 0) {
      return res.status(502).json({
        error: "Semua API Streaming Sub Indo sedang sibuk atau diblokir sementara. Klik Muat Ulang."
      });
    }

    const payload: AnimeHomePayload = {
      popular: popular.length > 0 ? popular : latest.slice(0, 8),
      latest,
      page: pageNum,
      hasNextPage: pageNum < 15 && latest.length >= 8,
      sourceBaseUrl: SANKA_API_BASE,
      activeSources,
      failedSources
    };

    setCachedAnimePayload(cacheKey, payload);
    res.json(payload);
  } catch {
    res.status(502).json({ error: "ANIME_HOME_FAILED" });
  }
});

app.get("/api/anime/search", async (req, res) => {
  const q = typeof req.query?.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  const pageNum = Math.max(1, Math.min(20, Math.floor(Number(req.query?.page) || 1)));
  if (!q) {
    return res.status(400).json({ error: "Kata kunci pencarian anime/donghua/movie/drakor wajib diisi." });
  }

  const cacheKey = `search:${q.toLowerCase()}:${pageNum}`;
  const cached = getCachedAnimePayload<AnimeSearchPayload>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const encoded = encodeURIComponent(q);
    const [
      donghuaRes,
      otakuRes,
      sameRes,
      oploverzRes,
      rebahinRes,
      dutafilmSearchRes,
      drakorcuteSearchRes,
      oppadramaSearchRes,
      sohibSearchRes
    ] = await Promise.allSettled([
      (async () => {
        const th = await fetchThemesiaValidated(`/?s=${encoded}`, (html, baseUrl) => {
          const p = parseAnichinSearchHtml(html, baseUrl, q, pageNum);
          return p.items.length > 0 ? p : null;
        });
        if (th && th.items.length > 0) {
          return { label: th.activeSources?.[0] || "Donghua Mirror", items: th.items };
        }
        const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/donghua/search/${encoded}`);
        return {
          label: "Anichin API",
          items: enrichDonghuaCardPostersFromThemesia(normalizeSankaDonghuaSearch(json), [])
        };
      })(),
      (async () => {
        const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/search/${encoded}`);
        return { label: "Otakudesu", items: normalizeSankaOtakudesuSearch(json) };
      })(),
      (async () => {
        const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/samehadaku/search?q=${encoded}`);
        return { label: "Samehadaku", items: normalizeSankaSamehadakuSearch(json) };
      })(),
      (async () => {
        const json = await fetchPublicJsonStrict(`${SANKA_API_BASE}/anime/oploverz/search/${encoded}`);
        return { label: "Oploverz", items: normalizeSankaOploverzList(json) };
      })(),
      (async () => {
        const fetched = await fetchPublicHtmlStrict(`${REBAHIN_BASE_URL}/?s=${encoded}`, 8500);
        return { label: "Rebahin Movie", items: fetched ? parseRebahinCardsHtml(fetched.html, 16) : [] };
      })(),
      (async () => {
        const fetched = await fetchPublicHtmlStrict(`${DUTAFILM_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: "Dutafilm",
          items: fetched
            ? parseIdmuviCardsHtml(fetched.html, DUTAFILM_BASE_URL, "dutafilm-movie", "Dutafilm", "Movie", 16)
            : []
        };
      })(),
      (async () => {
        const fetched = await fetchPublicHtmlStrict(`${DRAKORCUTE_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: "DrakorCute",
          items: fetched
            ? parseIdmuviCardsHtml(fetched.html, DRAKORCUTE_BASE_URL, "drakorcute-drakor", "DrakorCute", "Drakor", 16)
            : []
        };
      })(),
      (async () => {
        const fetched = await fetchPublicHtmlStrict(`${OPPADRAMA_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: "Oppadrama",
          items: fetched
            ? parseIdmuviCardsHtml(fetched.html, OPPADRAMA_BASE_URL, "oppadrama-drakor", "Oppadrama", "Drakor", 16)
            : []
        };
      })(),
      (async () => {
        const fetched = await fetchPublicHtmlStrict(`${SOHIB21_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: "Sohib21 Drakor",
          items: fetched
            ? parseIdmuviCardsHtml(fetched.html, SOHIB21_BASE_URL, "sohib21-drakor", "Sohib21 Drakor", "Drakor", 16)
            : []
        };
      })()
    ]);

    const buckets: AnimeCardItem[][] = [];
    const activeSources: string[] = [];
    for (const r of [
      donghuaRes,
      otakuRes,
      sameRes,
      oploverzRes,
      dutafilmSearchRes,
      sohibSearchRes,
      oppadramaSearchRes,
      rebahinRes,
      drakorcuteSearchRes
    ]) {
      if (r.status === "fulfilled" && r.value.items.length > 0) {
        activeSources.push(r.value.label);
        buckets.push(r.value.items);
      }
    }

    const items = interleaveCardLists(buckets, 60);
    const payload: AnimeSearchPayload = {
      items,
      query: q,
      page: pageNum,
      hasNextPage: false,
      sourceBaseUrl: SANKA_API_BASE,
      activeSources
    };

    if (items.length > 0) {
      setCachedAnimePayload(cacheKey, payload);
    }
    res.json(payload);
  } catch {
    res.status(502).json({ error: "ANIME_SEARCH_FAILED" });
  }
});

function buildProviderFailoverOrder(slug: string, requestedProvider?: AnimeProviderId): AnimeProviderId[] {
  const animeDonghuaOrder: AnimeProviderId[] = /-sub-indo$/i.test(slug)
    ? ["sanka-otakudesu", "sanka-samehadaku", "sanka-oploverz", "themesia-donghua", "sanka-donghua"]
    : ["themesia-donghua", "sanka-donghua", "sanka-samehadaku", "sanka-oploverz", "sanka-otakudesu"];

  if (!requestedProvider) {
    return slug.includes("__")
      ? [...MOVIE_PROVIDER_ORDER, ...DRAKOR_PROVIDER_ORDER, ...animeDonghuaOrder]
      : [...animeDonghuaOrder, ...MOVIE_PROVIDER_ORDER, ...DRAKOR_PROVIDER_ORDER];
  }

  if ((MOVIE_PROVIDER_ORDER as readonly string[]).includes(requestedProvider)) {
    return [requestedProvider, ...MOVIE_PROVIDER_ORDER.filter((p) => p !== requestedProvider)];
  }
  if ((DRAKOR_PROVIDER_ORDER as readonly string[]).includes(requestedProvider)) {
    return [requestedProvider, ...DRAKOR_PROVIDER_ORDER.filter((p) => p !== requestedProvider)];
  }
  return [requestedProvider, ...animeDonghuaOrder.filter((p) => p !== requestedProvider)];
}

app.get("/api/anime/series", async (req, res) => {
  const slug = sanitizeAnimeSlugParam(req.query?.slug);
  const requestedProvider = normalizeProviderParam(req.query?.provider);
  if (!slug) {
    return res.status(400).json({ error: "Slug seri tidak valid." });
  }

  const cacheKey = `series:${requestedProvider || "auto"}:${slug}`;
  const cached = getCachedAnimePayload<AnimeSeriesDetail>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const order = buildProviderFailoverOrder(slug, requestedProvider);

    let detail: AnimeSeriesDetail | null = null;
    for (const prov of order) {
      detail = await fetchSeriesFromProviderServer(prov, slug);
      if (detail && (detail.episodes.length > 0 || detail.synopsis !== "Sinopsis belum tersedia.")) {
        break;
      }
    }

    if (!detail) {
      return res.status(404).json({ error: "Judul tidak ditemukan di seluruh sumber utama maupun cadangan." });
    }

    setCachedAnimePayload(cacheKey, detail);
    res.json(detail);
  } catch {
    res.status(502).json({ error: "ANIME_SERIES_FAILED" });
  }
});

async function searchCrossProviderWatchFallbackServer(
  slug: string,
  requestedProvider?: AnimeProviderId
): Promise<AnimeWatchData | null> {
  const query = extractSearchQueryFromSlug(slug);
  if (!query || query.length < 3) return null;

  const encoded = encodeURIComponent(query);
  const searchTargets: { provider: AnimeProviderId; baseUrl: string; label: string; kind: AnimeMediaKind }[] = [
    { provider: "dutafilm-movie", baseUrl: DUTAFILM_BASE_URL, label: "Dutafilm Movie", kind: "Movie" },
    { provider: "sohib21-movie", baseUrl: SOHIB21_BASE_URL, label: "Sohib21 Movie", kind: "Movie" },
    { provider: "oppadrama-movie", baseUrl: OPPADRAMA_BASE_URL, label: "Oppadrama Movie", kind: "Movie" }
  ];

  const orderedTargets = requestedProvider
    ? searchTargets.filter((t) => t.provider !== requestedProvider)
    : searchTargets;

  const searchResults = await Promise.allSettled(
    orderedTargets.map(async (target) => {
      const fetched = await fetchPublicHtmlStrict(`${target.baseUrl}/?s=${encoded}`, 7000);
      if (!fetched) return [];
      return parseIdmuviCardsHtml(fetched.html, target.baseUrl, target.provider, target.label, target.kind, 6);
    })
  );

  const queryWords = query.toLowerCase().split(" ").filter((w) => w.length >= 3);
  const candidates: AnimeCardItem[] = [];
  for (const res of searchResults) {
    if (res.status === "fulfilled") {
      candidates.push(...res.value);
    }
  }

  // Sort candidates by how many words from slug query match the card title
  candidates.sort((a, b) => {
    const scoreA = queryWords.filter((w) => a.title.toLowerCase().includes(w)).length;
    const scoreB = queryWords.filter((w) => b.title.toLowerCase().includes(w)).length;
    return scoreB - scoreA;
  });

  for (const cand of candidates.slice(0, 4)) {
    const matchCount = queryWords.filter((w) => cand.title.toLowerCase().includes(w)).length;
    if (queryWords.length >= 2 && matchCount < Math.min(2, queryWords.length)) continue;
    if (!cand.provider) continue;

    const candidateWatch = await fetchWatchFromProviderServer(cand.provider, cand.slug);
    if (candidateWatch && candidateWatch.mirrors.length > 0) {
      const enriched = await enrichWatchMirrorsServer(candidateWatch);
      if (enriched.mirrors.length > 0) return enriched;
    }
  }

  return null;
}

app.get("/api/anime/watch", async (req, res) => {
  const slug = sanitizeAnimeSlugParam(req.query?.slug);
  const requestedProvider = normalizeProviderParam(req.query?.provider);
  if (!slug) {
    return res.status(400).json({ error: "Slug episode tidak valid." });
  }

  const cacheKey = `watch:${requestedProvider || "auto"}:${slug}`;
  const cached = getCachedAnimePayload<AnimeWatchData>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const order = buildProviderFailoverOrder(slug, requestedProvider);

    let enrichedWatch: AnimeWatchData | null = null;
    for (const prov of order) {
      const candidate = await fetchWatchFromProviderServer(prov, slug);
      if (candidate && candidate.mirrors.length > 0) {
        const enriched = await enrichWatchMirrorsServer(candidate);
        if (enriched.mirrors.length > 0) {
          enrichedWatch = enriched;
          break;
        }
      }
    }

    if (!enrichedWatch) {
      enrichedWatch = await searchCrossProviderWatchFallbackServer(slug, requestedProvider);
    }

    if (!enrichedWatch) {
      return res.status(404).json({ error: "Stream episode belum tersedia di seluruh mirror maupun API cadangan." });
    }

    setCachedAnimePayload(cacheKey, enrichedWatch);
    res.json(enrichedWatch);
  } catch {
    res.status(502).json({ error: "ANIME_WATCH_FAILED" });
  }
});

app.get("/api/anime/resolve-server", async (req, res) => {
  const provider = normalizeProviderParam(req.query?.provider);
  const serverId = typeof req.query?.serverId === "string" ? req.query.serverId.trim() : "";
  if (
    !provider ||
    (provider !== "sanka-otakudesu" && provider !== "sanka-samehadaku") ||
    !/^[a-zA-Z0-9._-]{2,128}$/.test(serverId)
  ) {
    return res.status(400).json({ error: "Parameter server stream tidak valid." });
  }

  try {
    const resolved = await resolveLazyServerUrlServer(provider, serverId);
    res.json(resolved);
  } catch {
    res.json({ embedUrl: "", streamUrl: "", kind: "iframe" });
  }
});

app.get("/api/anime/resolve-stream", async (req, res) => {
  const rawUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const safeUrl = sanitizeExternalMediaUrl(rawUrl);
  if (!safeUrl || !isSafePublicHttpUrl(safeUrl)) {
    return res.status(400).json({ error: "URL mirror tidak valid." });
  }

  if (/\.(m3u8|mp4)(\?|$|#)/i.test(safeUrl)) {
    return res.json({
      streamUrl: safeUrl,
      kind: /\.m3u8/i.test(safeUrl) ? "hls" : "mp4"
    });
  }

  try {
    const fetched = await fetchPublicHtmlStrict(safeUrl, 6000);
    if (!fetched) {
      return res.json({ streamUrl: "", kind: "iframe" });
    }
    const directList = extractDirectStreamUrlsFromHtml(fetched.html, fetched.finalUrl);
    if (directList.length > 0) {
      return res.json({ streamUrl: directList[0].url, kind: directList[0].kind });
    }
    return res.json({ streamUrl: "", kind: "iframe" });
  } catch {
    return res.json({ streamUrl: "", kind: "iframe" });
  }
});

// ==================== JST READERS (INDONESIAN MANGA / MANHWA / MANHUA ENGINE) ====================

const COMIC_CACHE_TTL_MS = 4 * 60 * 1000;
const comicServerCache = new Map<string, { expiresAt: number; payload: unknown }>();

function getCachedComicPayload<T>(key: string): T | null {
  const hit = comicServerCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    comicServerCache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function setCachedComicPayload(key: string, payload: unknown): void {
  if (comicServerCache.size > 200) {
    const oldest = comicServerCache.keys().next().value;
    if (oldest) comicServerCache.delete(oldest);
  }
  comicServerCache.set(key, { expiresAt: Date.now() + COMIC_CACHE_TTL_MS, payload });
}

function normalizeComicFilterParam(raw: unknown): ComicKindFilter {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "manhwa") return "Manhwa";
  if (s === "manga") return "Manga";
  if (s === "manhua") return "Manhua";
  if (s === "berwarna" || s === "color" || s === "warna") return "Berwarna";
  return "Semua";
}

function normalizeComicProviderParam(raw: unknown): ComicProviderId | undefined {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    s === "sanka-komiku" ||
    s === "direct-komiku" ||
    s === "sanka-komikindo" ||
    s === "direct-komikindo" ||
    s === "sanka-bacakomik" ||
    s === "direct-bacakomik" ||
    s === "sanka-shinigami"
  ) {
    return s;
  }
  return undefined;
}

function buildComicRefererCandidates(imageUrl: string, customReferer?: string): string[] {
  const refs: string[] = [];
  if (customReferer && /^https?:\/\//i.test(customReferer)) {
    refs.push(customReferer);
  }
  try {
    const u = new URL(imageUrl);
    const host = u.hostname.toLowerCase();
    const full = imageUrl.toLowerCase();
    if (host.includes("komiku") || host.includes("mangaku")) {
      refs.push(`${KOMIKU_WEB_BASE}/`);
    }
    if (host.includes("komikindo") || full.includes("mi_revision")) {
      refs.push(`${KOMIKINDO_WEB_BASE}/`);
    }
    if (
      host.includes("bacakomik") ||
      host.includes("indocontent") ||
      host.includes("aicontent") ||
      host.includes("contentkerewn") ||
      host.includes("wp.com") ||
      full.includes("mi_cors")
    ) {
      refs.push(`${BACAKOMIK_WEB_BASE}/`);
    }
    if (host.endsWith(".lol")) {
      refs.push(`${KOMIKINDO_WEB_BASE}/`);
      refs.push(`${BACAKOMIK_WEB_BASE}/`);
    }
    if (host.includes("shinigami") || host.includes("shngm")) {
      refs.push("https://shinigami.asia/");
    }
    refs.push(`${u.origin}/`);
  } catch {
    // ignore
  }
  refs.push("");
  return Array.from(new Set(refs));
}

async function fetchComicImageBinaryStrict(
  url: string,
  customReferer?: string,
  timeoutMs = 8000
): Promise<{ data: Buffer; contentType: string } | null> {
  const referers = buildComicRefererCandidates(url, customReferer);
  for (const ref of referers) {
    let currentUrl = url;
    for (let hop = 0; hop < 3; hop += 1) {
      if (!isSafePublicHttpUrl(currentUrl)) break;
      let parsed: URL;
      try {
        parsed = new URL(currentUrl);
      } catch {
        break;
      }
      const publicIp = await resolvePublicDomain(parsed.hostname);
      if (!publicIp || isPrivateOrReservedIp(publicIp)) break;

      try {
        const headers: Record<string, string> = {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8"
        };
        if (ref) headers.Referer = ref;

        const resp = await axios.get<ArrayBuffer>(currentUrl, {
          timeout: timeoutMs,
          family: 4,
          maxRedirects: 0,
          maxContentLength: 10 * 1024 * 1024,
          responseType: "arraybuffer",
          validateStatus: (status) => status >= 200 && status < 400,
          headers
        });

        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers?.location;
          if (typeof loc !== "string" || !loc.trim()) break;
          currentUrl = new URL(loc.trim(), currentUrl).toString();
          continue;
        }

        const safeMime = normalizeSafeRasterImageMime(String(resp.headers?.["content-type"] || ""));
        if (!safeMime) {
          break;
        }
        const buf = Buffer.from(resp.data);
        if (buf.length < 100) break;
        return {
          data: buf,
          contentType: safeMime
        };
      } catch {
        break;
      }
    }
  }
  return null;
}

app.get("/api/comic/image-proxy", async (req, res) => {
  const rawUrl = typeof req.query?.url === "string" ? req.query.url.trim() : "";
  const customRef = typeof req.query?.referer === "string" ? req.query.referer.trim() : "";
  const safeInput = sanitizeComicImageUrl(rawUrl);
  if (!safeInput || !isSafePublicHttpUrl(safeInput)) {
    return res.status(400).end();
  }

  const candidates = buildComicCoverCandidates(safeInput);
  if (!candidates.includes(safeInput)) {
    candidates.unshift(safeInput);
  }

  for (const cand of candidates) {
    const fetched = await fetchComicImageBinaryStrict(cand, customRef, 8500);
    if (fetched) {
      res.setHeader("Content-Type", fetched.contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "sandbox");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      return res.send(fetched.data);
    }
  }

  return res.status(404).end();
});

async function fetchComicSeriesFromProviderServer(
  provider: ComicProviderId,
  slug: string
): Promise<ComicSeriesDetail | null> {
  const clean = normalizeComicSlug(slug);
  if (!clean) return null;

  if (provider === "sanka-komiku") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/comic/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikuDetail(json, clean);
    if (parsed && parsed.chapters.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKU_WEB_BASE}/manga/${encodeURIComponent(clean)}/`, 8500);
    return htmlFetched ? parseDirectKomikuDetailHtml(htmlFetched.html, clean) : parsed;
  }

  if (provider === "direct-komiku") {
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKU_WEB_BASE}/manga/${encodeURIComponent(clean)}/`, 8500);
    return htmlFetched ? parseDirectKomikuDetailHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "sanka-komikindo") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/komikindo/detail/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikindoDetail(json, clean);
    if (parsed && parsed.chapters.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKINDO_WEB_BASE}/komik/${encodeURIComponent(clean)}/`, 8500, `${KOMIKINDO_WEB_BASE}/`);
    return htmlFetched ? parseDirectKomikindoDetailHtml(htmlFetched.html, clean) : parsed;
  }

  if (provider === "direct-komikindo") {
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKINDO_WEB_BASE}/komik/${encodeURIComponent(clean)}/`, 8500, `${KOMIKINDO_WEB_BASE}/`);
    return htmlFetched ? parseDirectKomikindoDetailHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "sanka-bacakomik") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/bacakomik/detail/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaBacakomikDetail(json, clean);
    if (parsed && parsed.chapters.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${BACAKOMIK_WEB_BASE}/komik/${encodeURIComponent(clean)}/`, 8500, `${BACAKOMIK_WEB_BASE}/`);
    return htmlFetched ? parseDirectBacakomikDetailHtml(htmlFetched.html, clean) : parsed;
  }

  if (provider === "direct-bacakomik") {
    const htmlFetched = await fetchPublicHtmlStrict(`${BACAKOMIK_WEB_BASE}/komik/${encodeURIComponent(clean)}/`, 8500, `${BACAKOMIK_WEB_BASE}/`);
    return htmlFetched ? parseDirectBacakomikDetailHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "sanka-shinigami") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/shinigami/detail/${encodeURIComponent(clean)}`, 7500);
    return normalizeSankaShinigamiDetail(json, clean);
  }

  return null;
}

async function fetchComicChapterFromProviderServer(
  provider: ComicProviderId,
  chSlug: string
): Promise<ComicChapterData | null> {
  const clean = normalizeComicSlug(chSlug);
  if (!clean) return null;

  if (provider === "sanka-komiku") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/chapter/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikuChapter(json, clean);
    if (parsed && parsed.images.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKU_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return htmlFetched ? parseDirectKomikuChapterHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "direct-komiku") {
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKU_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return htmlFetched ? parseDirectKomikuChapterHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "sanka-komikindo") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/komikindo/chapter/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikindoChapter(json, clean);
    if (parsed && parsed.images.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKINDO_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500, `${KOMIKINDO_WEB_BASE}/`);
    return htmlFetched ? parseDirectKomikindoChapterHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "direct-komikindo") {
    const htmlFetched = await fetchPublicHtmlStrict(`${KOMIKINDO_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500, `${KOMIKINDO_WEB_BASE}/`);
    return htmlFetched ? parseDirectKomikindoChapterHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "sanka-bacakomik") {
    const json = await fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/bacakomik/chapter/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaBacakomikChapter(json, clean);
    if (parsed && parsed.images.length > 0) return parsed;
    const htmlFetched = await fetchPublicHtmlStrict(`${BACAKOMIK_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500, `${BACAKOMIK_WEB_BASE}/`);
    return htmlFetched ? parseDirectBacakomikChapterHtml(htmlFetched.html, clean) : null;
  }

  if (provider === "direct-bacakomik") {
    const htmlFetched = await fetchPublicHtmlStrict(`${BACAKOMIK_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500, `${BACAKOMIK_WEB_BASE}/`);
    return htmlFetched ? parseDirectBacakomikChapterHtml(htmlFetched.html, clean) : null;
  }

  return null;
}

async function searchComicAcrossProvidersServer(q: string): Promise<ComicCardItem[][]> {
  const encoded = encodeURIComponent(q);
  const [komikuRes, kindoRes, bkRes] = await Promise.allSettled([
    fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/search?q=${encoded}`, 7500).then((j) => normalizeSankaKomikuFeed(j)),
    fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/komikindo/search/${encoded}`, 7500).then((j) => normalizeSankaKomikindoFeed(j)),
    fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/bacakomik/search/${encoded}`, 7500).then((j) => normalizeSankaBacakomikFeed(j))
  ]);

  const buckets: ComicCardItem[][] = [];
  if (kindoRes.status === "fulfilled" && kindoRes.value.length > 0) buckets.push(kindoRes.value);
  if (bkRes.status === "fulfilled" && bkRes.value.length > 0) buckets.push(bkRes.value);
  if (komikuRes.status === "fulfilled" && komikuRes.value.length > 0) buckets.push(komikuRes.value);
  return buckets;
}

app.get("/api/comic/home", async (req, res) => {
  const pageNum = Math.max(1, Math.min(25, Math.floor(Number(req.query?.page) || 1)));
  const category = normalizeComicFilterParam(req.query?.category);
  const providerFilter = normalizeComicProviderParam(req.query?.provider);
  const genreSlug = normalizeComicGenreSlug(req.query?.genre);
  const statusFilter: ComicStatusFilter = normalizeComicStatusFilter(req.query?.status);
  const sortMode: ComicSortMode = normalizeComicSortMode(req.query?.sort);

  const cacheKey = `comic:home:${providerFilter || "all"}:${category}:${genreSlug || "all"}:${statusFilter}:${sortMode}:${pageNum}`;
  const cached = getCachedComicPayload<ComicHomePayload>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const activeSources: string[] = [];
    const failedSources: string[] = [];
    const latestBuckets: ComicCardItem[][] = [];
    const popularBuckets: ComicCardItem[][] = [];

    const wantAll = !providerFilter;
    const wantKomiku = wantAll || providerFilter === "sanka-komiku" || providerFilter === "direct-komiku";
    const wantKindo = wantAll || providerFilter === "sanka-komikindo" || providerFilter === "direct-komikindo";
    const wantBacakomik = wantAll || providerFilter === "sanka-bacakomik" || providerFilter === "direct-bacakomik";
    // Shinigami upstream chapter backend (shngm.io) is unavailable; keep excluded from 'all' feed so catalog cards always have chapters
    const wantShinigami = providerFilter === "sanka-shinigami";

    const genreOpt = genreSlug ? findComicGenreOption(genreSlug) : undefined;
    const komikuGenre = genreOpt?.komikuSlug || genreSlug;
    const kindoGenre = genreOpt?.komikindoSlug || genreSlug;
    const bkGenre = genreOpt?.bacakomikSlug || genreSlug;

    const komikuDirectTipe =
      category === "Manhwa" ? "manhwa" : category === "Manga" ? "manga" : category === "Manhua" ? "manhua" : "";
    const kindoType =
      category === "Manhwa" ? "Manhwa" : category === "Manga" ? "Manga" : category === "Manhua" ? "Manhua" : "";
    const kindoStatus = statusFilter === "Tamat" ? "Completed" : statusFilter === "Ongoing" ? "Ongoing" : "";

    const komikuDirectQs = new URLSearchParams();
    if (komikuDirectTipe) komikuDirectQs.set("tipe", komikuDirectTipe);
    if (komikuGenre) komikuDirectQs.set("genre", komikuGenre);
    if (statusFilter === "Tamat") komikuDirectQs.set("status", "completed");

    const kindoLibQs = new URLSearchParams({ page: String(pageNum) });
    if (kindoGenre) kindoLibQs.set("genre", kindoGenre);
    if (kindoType) kindoLibQs.set("type", kindoType);

    const kindoListQs = new URLSearchParams({ page: String(pageNum) });
    if (kindoGenre) kindoListQs.set("genre", kindoGenre);
    if (kindoType) kindoListQs.set("type", kindoType);
    if (kindoStatus) kindoListQs.set("status", kindoStatus);
    if (sortMode === "popular") kindoListQs.set("order", "popular");

    const needKindoList = Boolean(kindoStatus || sortMode === "popular");
    const needKindoLib = Boolean(kindoGenre || kindoType || pageNum > 1);

    const [
      komikuLatestRes,
      komikuPopularRes,
      komikuDirectRes,
      kindoLatestRes,
      kindoPopularRes,
      kindoFilteredRes,
      bkLatestRes,
      bkPopularRes,
      shinigamiRes
    ] = await Promise.allSettled([
      wantKomiku
        ? fetchPublicJsonStrict(
            komikuGenre
              ? `${COMIC_SANKA_BASE}/comic/genre/${encodeURIComponent(komikuGenre)}${pageNum > 1 ? `?page=${pageNum}` : ""}`
              : pageNum > 1
                ? `${COMIC_SANKA_BASE}/comic/terbaru?page=${pageNum}`
                : `${COMIC_SANKA_BASE}/comic/terbaru`,
            8000
          ).then((j) => normalizeSankaKomikuFeed(j, false))
        : Promise.resolve([]),
      wantKomiku && pageNum === 1 && !genreSlug
        ? fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/populer`, 7500).then((j) => normalizeSankaKomikuFeed(j, true))
        : Promise.resolve([]),
      wantKomiku && (komikuDirectTipe || komikuGenre || statusFilter === "Tamat")
        ? fetchPublicHtmlStrict(
            `${KOMIKU_API_BASE}/manga/${pageNum > 1 ? `page/${pageNum}/` : ""}?${komikuDirectQs.toString()}`,
            8000,
            `${KOMIKU_WEB_BASE}/`
          ).then((f) =>
            f
              ? parseDirectKomikuListHtml(
                  f.html,
                  category === "Manhwa" || category === "Manga" || category === "Manhua" ? category : undefined
                )
              : []
          )
        : Promise.resolve([]),
      wantKindo && !genreSlug
        ? fetchPublicJsonStrict(
            pageNum > 1
              ? `${COMIC_SANKA_BASE}/comic/komikindo/latest?page=${pageNum}`
              : `${COMIC_SANKA_BASE}/comic/komikindo/latest`,
            8500
          ).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantKindo && pageNum === 1 && !genreSlug
        ? fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/komikindo/populer`, 7500).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantKindo && (needKindoList || needKindoLib)
        ? fetchPublicJsonStrict(
            needKindoList
              ? `${COMIC_SANKA_BASE}/comic/komikindo/list?${kindoListQs.toString()}`
              : `${COMIC_SANKA_BASE}/comic/komikindo/library?${kindoLibQs.toString()}`,
            8500
          ).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantBacakomik
        ? fetchPublicJsonStrict(
            bkGenre
              ? `${COMIC_SANKA_BASE}/comic/bacakomik/genre/${encodeURIComponent(bkGenre)}${pageNum > 1 ? `?page=${pageNum}` : ""}`
              : pageNum > 1
                ? `${COMIC_SANKA_BASE}/comic/bacakomik/latest?page=${pageNum}`
                : `${COMIC_SANKA_BASE}/comic/bacakomik/latest`,
            8500
          ).then((j) => normalizeSankaBacakomikFeed(j))
        : Promise.resolve([]),
      wantBacakomik && pageNum === 1 && !genreSlug
        ? fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/bacakomik/populer`, 7500).then((j) => normalizeSankaBacakomikFeed(j))
        : Promise.resolve([]),
      wantShinigami && pageNum === 1 && !genreSlug
        ? fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/shinigami/latest`, 6000).then((j) => normalizeSankaShinigamiFeed(j))
        : Promise.resolve([])
    ]);

    if (wantKindo) {
      const latest = kindoLatestRes.status === "fulfilled" ? kindoLatestRes.value : [];
      const filtered = kindoFilteredRes.status === "fulfilled" ? kindoFilteredRes.value : [];
      const pop = kindoPopularRes.status === "fulfilled" ? kindoPopularRes.value : [];
      if (filtered.length > 0 || latest.length > 0 || pop.length > 0) {
        activeSources.push("Komikindo");
        if (filtered.length > 0) latestBuckets.push(filtered);
        if (latest.length > 0) latestBuckets.push(latest);
        if (pop.length > 0) popularBuckets.push(pop);
      } else {
        failedSources.push("Komikindo");
      }
    }

    if (wantBacakomik) {
      const latest = bkLatestRes.status === "fulfilled" ? bkLatestRes.value : [];
      const pop = bkPopularRes.status === "fulfilled" ? bkPopularRes.value : [];
      if (latest.length > 0 || pop.length > 0) {
        activeSources.push("Bacakomik");
        if (latest.length > 0) latestBuckets.push(latest);
        if (pop.length > 0) popularBuckets.push(pop);
      } else {
        failedSources.push("Bacakomik");
      }
    }

    if (wantKomiku) {
      const directList = komikuDirectRes.status === "fulfilled" ? komikuDirectRes.value : [];
      const latest = komikuLatestRes.status === "fulfilled" ? komikuLatestRes.value : [];
      const pop = komikuPopularRes.status === "fulfilled" ? komikuPopularRes.value : [];
      if (directList.length > 0 || latest.length > 0 || pop.length > 0) {
        activeSources.push("Komiku");
        if (directList.length > 0) latestBuckets.push(directList);
        if (latest.length > 0) latestBuckets.push(latest);
        if (pop.length > 0) popularBuckets.push(pop);
      } else {
        failedSources.push("Komiku");
      }
    }

    if (wantShinigami) {
      const sh = shinigamiRes.status === "fulfilled" ? shinigamiRes.value : [];
      if (sh.length > 0) {
        activeSources.push("Shinigami");
        latestBuckets.push(sh);
      }
    }

    const combinedBuckets =
      sortMode === "popular" && popularBuckets.length > 0
        ? [...popularBuckets, ...latestBuckets]
        : latestBuckets;

    const latest = interleaveComicCards(combinedBuckets, 60, category, statusFilter, sortMode);
    let popular = interleaveComicCards(popularBuckets, 20, category, statusFilter);
    if (popular.length === 0) {
      popular = latest.slice(0, 12);
    }

    if (latest.length === 0 && popular.length === 0 && !genreSlug && statusFilter === "Semua") {
      return res.status(502).json({
        error: "Semua sumber katalog komik sedang sibuk. Silakan klik Muat Ulang."
      });
    }

    const payload: ComicHomePayload = {
      popular,
      latest,
      page: pageNum,
      hasNextPage: pageNum < 20 && latest.length >= 6,
      activeSources,
      failedSources,
      activeGenre: genreSlug || undefined,
      activeStatus: statusFilter,
      activeSort: sortMode
    };

    if (latest.length > 0 || popular.length > 0) {
      setCachedComicPayload(cacheKey, payload);
    }
    res.json(payload);
  } catch {
    res.status(502).json({ error: "COMIC_HOME_FAILED" });
  }
});

app.get("/api/comic/search", async (req, res) => {
  const q = typeof req.query?.q === "string" ? req.query.q.trim().slice(0, 80) : "";
  const pageNum = Math.max(1, Math.min(10, Math.floor(Number(req.query?.page) || 1)));
  if (!q) {
    return res.status(400).json({ error: "Kata kunci pencarian komik wajib diisi." });
  }

  const cacheKey = `comic:search:${q.toLowerCase()}:${pageNum}`;
  const cached = getCachedComicPayload<ComicSearchPayload>(cacheKey);
  if (cached) return res.json(cached);

  try {
    const encoded = encodeURIComponent(q);
    const [kindoRes, bkRes, komikuRes, directKomikuRes] = await Promise.allSettled([
      fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/komikindo/search/${encoded}`, 8000).then((j) =>
        normalizeSankaKomikindoFeed(j)
      ),
      fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/bacakomik/search/${encoded}`, 8000).then((j) =>
        normalizeSankaBacakomikFeed(j)
      ),
      fetchPublicJsonStrict(`${COMIC_SANKA_BASE}/comic/search?q=${encoded}`, 8000).then((j) =>
        normalizeSankaKomikuFeed(j)
      ),
      fetchPublicHtmlStrict(`${KOMIKU_API_BASE}/?post_type=manga&s=${encoded}`, 8000, `${KOMIKU_WEB_BASE}/`).then((f) =>
        f ? parseDirectKomikuListHtml(f.html) : []
      )
    ]);

    const buckets: ComicCardItem[][] = [];
    const activeSources: string[] = [];

    if (kindoRes.status === "fulfilled" && kindoRes.value.length > 0) {
      activeSources.push("Komikindo");
      buckets.push(kindoRes.value);
    }
    if (bkRes.status === "fulfilled" && bkRes.value.length > 0) {
      activeSources.push("Bacakomik");
      buckets.push(bkRes.value);
    }
    if (komikuRes.status === "fulfilled" && komikuRes.value.length > 0) {
      activeSources.push("Komiku");
      buckets.push(komikuRes.value);
    } else if (directKomikuRes.status === "fulfilled" && directKomikuRes.value.length > 0) {
      activeSources.push("Komiku Mirror");
      buckets.push(directKomikuRes.value);
    }

    const items = interleaveComicCards(buckets, 60);
    const payload: ComicSearchPayload = {
      items,
      query: q,
      page: pageNum,
      hasNextPage: false,
      activeSources
    };

    if (items.length > 0) {
      setCachedComicPayload(cacheKey, payload);
    }
    res.json(payload);
  } catch {
    res.status(502).json({ error: "COMIC_SEARCH_FAILED" });
  }
});

app.get("/api/comic/series", async (req, res) => {
  const slug = normalizeComicSlug(req.query?.slug);
  const requestedProvider = normalizeComicProviderParam(req.query?.provider);
  const titleHint = typeof req.query?.title === "string" ? cleanComicTitle(req.query.title) : "";
  if (!slug) {
    return res.status(400).json({ error: "Slug komik tidak valid." });
  }

  const cacheKey = `comic:series:${requestedProvider || "auto"}:${slug}`;
  const cached = getCachedComicPayload<ComicSeriesDetail>(cacheKey);
  if (cached && cached.chapters.length > 0) return res.json(cached);

  try {
    const baseProviders: ComicProviderId[] = [
      "sanka-komikindo",
      "sanka-bacakomik",
      "sanka-komiku",
      "direct-komikindo",
      "direct-bacakomik",
      "direct-komiku"
    ];
    const providerOrder: ComicProviderId[] = requestedProvider
      ? [requestedProvider, ...baseProviders.filter((p) => p !== requestedProvider)]
      : baseProviders;

    let primary: ComicSeriesDetail | null = null;
    for (const prov of providerOrder) {
      const det = await fetchComicSeriesFromProviderServer(prov, slug);
      if (det && det.chapters.length > 0) {
        primary = det;
        break;
      }
      if (!primary && det) {
        primary = det;
      }
    }

    // Cross-provider title search if slug resolved to 0 chapters OR didn't resolve at all
    const effectiveTitle = titleHint || primary?.title || (!/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(slug) ? slug.replace(/-/g, " ") : "");
    if ((!primary || primary.chapters.length === 0) && effectiveTitle) {
      const buckets = await searchComicAcrossProvidersServer(effectiveTitle);
      const targetKey = normalizeTitleMatchKey(effectiveTitle);
      for (const bucket of buckets) {
        const candidates = bucket
          .filter((c) => {
            const k = normalizeTitleMatchKey(c.title);
            return k && targetKey && (k === targetKey || k.includes(targetKey) || targetKey.includes(k));
          })
          .slice(0, 2);
        const searchList = candidates.length > 0 ? candidates : bucket.slice(0, 1);
        for (const match of searchList) {
          const det = await fetchComicSeriesFromProviderServer(match.provider, match.slug);
          if (det && det.chapters.length > 0) {
            primary = primary ? mergeComicSeriesDetails(det, [primary]) : det;
            break;
          }
        }
        if (primary && primary.chapters.length > 0) break;
      }
    }

    if (!primary) {
      return res.status(404).json({ error: "Komik tidak ditemukan di seluruh sumber." });
    }

    // Enrich missing chapters & cover from sibling providers in parallel (best-effort)
    const secondaryDetails: ComicSeriesDetail[] = [];
    const altProviders = ["sanka-komikindo", "sanka-bacakomik", "sanka-komiku"]
      .filter((p): p is ComicProviderId => p !== primary!.provider)
      .slice(0, 2);
    const enrichSlugTasks = altProviders.map(async (prov) => {
      const directDet = await fetchComicSeriesFromProviderServer(prov, slug);
      if (directDet && directDet.chapters.length > 0) {
        const keyA = normalizeTitleMatchKey(primary!.title);
        const keyB = normalizeTitleMatchKey(directDet.title);
        if (keyA && keyB && (keyA === keyB || keyA.includes(keyB) || keyB.includes(keyA))) {
          return directDet;
        }
      }
      return null;
    });

    const enrichRes = await Promise.allSettled(enrichSlugTasks);
    for (const r of enrichRes) {
      if (r.status === "fulfilled" && r.value) {
        secondaryDetails.push(r.value);
      }
    }

    const merged = mergeComicSeriesDetails(primary, secondaryDetails);
    if (merged.chapters.length > 0) {
      setCachedComicPayload(cacheKey, merged);
    }
    res.json(merged);
  } catch {
    res.status(502).json({ error: "COMIC_SERIES_FAILED" });
  }
});

app.get("/api/comic/chapter", async (req, res) => {
  const chSlug = normalizeComicSlug(req.query?.slug);
  const requestedProvider = normalizeComicProviderParam(req.query?.provider);
  const seriesSlugHint = normalizeComicSlug(req.query?.seriesSlug);
  const seriesTitleHint = typeof req.query?.seriesTitle === "string" ? cleanComicTitle(req.query.seriesTitle) : "";
  const chNumHint = Number(req.query?.chNum || 0) || extractChapterNumeric("", chSlug);

  if (!chSlug) {
    return res.status(400).json({ error: "Slug chapter komik tidak valid." });
  }

  const cacheKey = `comic:chapter:${requestedProvider || "auto"}:${chSlug}`;
  const cached = getCachedComicPayload<ComicChapterData>(cacheKey);
  if (cached && cached.images.length > 0) return res.json(cached);

  try {
    const defaultOrder: ComicProviderId[] = [
      "sanka-komikindo",
      "sanka-bacakomik",
      "sanka-komiku",
      "direct-komikindo",
      "direct-bacakomik",
      "direct-komiku"
    ];
    const order: ComicProviderId[] = requestedProvider
      ? [
          requestedProvider,
          ...(requestedProvider === "sanka-komiku" ? (["direct-komiku"] as ComicProviderId[]) : []),
          ...(requestedProvider === "sanka-komikindo" ? (["direct-komikindo"] as ComicProviderId[]) : []),
          ...(requestedProvider === "sanka-bacakomik" ? (["direct-bacakomik"] as ComicProviderId[]) : []),
          ...defaultOrder.filter((p) => p !== requestedProvider)
        ]
      : defaultOrder;

    let chapterData: ComicChapterData | null = null;
    for (const prov of order) {
      const cand = await fetchComicChapterFromProviderServer(prov, chSlug);
      if (cand && cand.images.length > 0) {
        chapterData = cand;
        break;
      }
    }

    // Cross-provider title + chapterNumber fallback so no chapter is ever missing
    const effectiveSeriesTitle =
      seriesTitleHint ||
      (seriesSlugHint ? seriesSlugHint.replace(/-/g, " ") : chSlug.replace(/-chapter-\d+.*$/i, "").replace(/-/g, " "));
    if (!chapterData && effectiveSeriesTitle && chNumHint > 0) {
      const searchBuckets = await searchComicAcrossProvidersServer(effectiveSeriesTitle);
      const targetKey = normalizeTitleMatchKey(effectiveSeriesTitle);
      for (const bucket of searchBuckets) {
        const match =
          bucket.find((c) => {
            const k = normalizeTitleMatchKey(c.title);
            return k && targetKey && (k === targetKey || k.includes(targetKey) || targetKey.includes(k));
          }) || bucket[0];
        if (!match) continue;
        const det = await fetchComicSeriesFromProviderServer(match.provider, match.slug);
        if (!det) continue;
        const matchedCh = det.chapters.find((c) => Math.abs(c.chapterNumeric - chNumHint) < 0.01);
        if (!matchedCh) continue;
        const cand = await fetchComicChapterFromProviderServer(matchedCh.provider, matchedCh.slug);
        if (cand && cand.images.length > 0) {
          chapterData = {
            ...cand,
            chapters: det.chapters,
            coverUrl: cand.coverUrl || det.coverUrl
          };
          break;
        }
      }
    }

    if (!chapterData || chapterData.images.length === 0) {
      return res.status(404).json({ error: "Halaman chapter belum tersedia di seluruh sumber." });
    }

    // Hydrate chapter list + prev/next + mirrors from series detail when missing
    const effectiveSeriesSlug = chapterData.seriesSlug || seriesSlugHint;
    if (effectiveSeriesSlug && (chapterData.chapters.length === 0 || !chapterData.prevChapterSlug || !chapterData.nextChapterSlug)) {
      const seriesDet = await fetchComicSeriesFromProviderServer(chapterData.provider, effectiveSeriesSlug);
      if (seriesDet && seriesDet.chapters.length > 0) {
        const idx = seriesDet.chapters.findIndex(
          (c) =>
            c.slug === chSlug ||
            (chNumHint > 0 && Math.abs(c.chapterNumeric - chNumHint) < 0.01)
        );
        // chapters sorted desc (newest first at 0)
        const nextLink = idx > 0 ? seriesDet.chapters[idx - 1] : undefined;
        const prevLink = idx >= 0 && idx + 1 < seriesDet.chapters.length ? seriesDet.chapters[idx + 1] : undefined;

        const mirrors: ComicChapterMirrorInfo[] = [
          {
            provider: chapterData.provider,
            sourceLabel: COMIC_PROVIDER_LABELS[chapterData.provider],
            chapterSlug: chapterData.chapterSlug,
            imageCount: chapterData.images.length
          }
        ];
        if (idx >= 0 && seriesDet.chapters[idx]?.alternateSources) {
          for (const alt of seriesDet.chapters[idx].alternateSources!) {
            mirrors.push({
              provider: alt.provider,
              sourceLabel: alt.sourceLabel,
              chapterSlug: alt.slug,
              imageCount: 0
            });
          }
        }

        chapterData = {
          ...chapterData,
          seriesSlug: seriesDet.slug,
          seriesTitle: chapterData.seriesTitle || seriesDet.title,
          coverUrl: chapterData.coverUrl || seriesDet.coverUrl,
          chapters: seriesDet.chapters,
          prevChapterSlug: chapterData.prevChapterSlug || prevLink?.slug || "",
          prevChapterProvider: chapterData.prevChapterProvider || prevLink?.provider,
          nextChapterSlug: chapterData.nextChapterSlug || nextLink?.slug || "",
          nextChapterProvider: chapterData.nextChapterProvider || nextLink?.provider,
          mirrors
        };
      }
    }

    setCachedComicPayload(cacheKey, chapterData);
    res.json(chapterData);
  } catch {
    res.status(502).json({ error: "COMIC_CHAPTER_FAILED" });
  }
});

function extractPublicClientIpFromRequest(req: express.Request): { ip: string; source: string } {
  const candidates: Array<{ raw: unknown; source: string }> = [
    { raw: req.headers["cf-connecting-ip"], source: "cf-connecting-ip" },
    { raw: req.headers["x-real-ip"], source: "x-real-ip" },
    { raw: req.headers["x-forwarded-for"], source: "x-forwarded-for" },
    { raw: req.socket?.remoteAddress || req.ip, source: "socket" }
  ];

  for (const entry of candidates) {
    const val = Array.isArray(entry.raw) ? entry.raw[0] : entry.raw;
    if (typeof val !== "string" || !val.trim()) continue;
    const parts = val.split(",");
    for (const part of parts) {
      let candidate = part.trim();
      if (!candidate) continue;
      if (candidate.startsWith("::ffff:")) {
        candidate = candidate.slice(7);
      }
      if (net.isIP(candidate) > 0 && !isPrivateOrReservedIp(candidate)) {
        return { ip: candidate.slice(0, 64), source: entry.source };
      }
    }
  }
  return { ip: "", source: "private" };
}

const musicSearchCache = new Map<string, { expiresAt: number; data: MusicTrackItem[] }>();
const musicLyricsCache = new Map<string, { expiresAt: number; data: MusicLyricsPayload }>();

function sanitizeMusicQuery(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().replace(/\s+/g, " ").slice(0, 120);
}

function stripTrackDecorators(title: string): string {
  return title
    .replace(/\([^)]*(official|lyric|video|audio|live|feat\.|ft\.|remix|version)[^)]*\)/gi, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\s+-\s+(single|ep|live|remastered).*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseYouTubeDurationText(str: string): number {
  const parts = String(str || "")
    .trim()
    .split(/[:.]/)
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function cleanYouTubeMusicMeta(rawTitle: string, channelName: string): { title: string; artist: string } {
  const cleanChannel = channelName
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\s*Official$/i, "")
    .trim();
  const stripped = rawTitle
    .replace(/\s*[\(\[]([^)\]]*(official|lyric|lirik|audio|music|video|mv|hd|4k|visualizer|full|track|live|cover|explicit|remaster)[^)\]]*)[\)\]]/gi, "")
    .replace(/\s*\|\s*.*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const dashIdx = stripped.indexOf(" - ");
  if (dashIdx > 0 && dashIdx < 55) {
    const left = stripped.slice(0, dashIdx).trim();
    const right = stripped.slice(dashIdx + 3).trim();
    const chanLower = cleanChannel.toLowerCase();
    const leftLower = left.toLowerCase();
    const rightLower = right.toLowerCase();
    // If channel name matches right side (e.g. "Satu Bulan - Bernadya" on Bernadya channel), treat right as artist
    if (
      chanLower.length >= 3 &&
      (rightLower === chanLower || rightLower.includes(chanLower) || chanLower.includes(rightLower)) &&
      !(leftLower === chanLower || leftLower.includes(chanLower))
    ) {
      return {
        artist: right.slice(0, 110) || cleanChannel || "Artis",
        title: left.slice(0, 150) || stripped.slice(0, 150)
      };
    }
    return {
      artist: left.slice(0, 110) || cleanChannel || "Artis",
      title: right.slice(0, 150) || stripped.slice(0, 150)
    };
  }
  return {
    artist: cleanChannel.slice(0, 110) || "Musik",
    title: (stripped || rawTitle).slice(0, 150)
  };
}

async function isYouTubeEmbeddable(videoId: string): Promise<boolean> {
  try {
    const resp = await axios.get("https://www.youtube.com/oembed", {
      params: { format: "json", url: `https://www.youtube.com/watch?v=${videoId}` },
      timeout: 3500,
      validateStatus: () => true
    });
    return resp.status === 200;
  } catch {
    return true;
  }
}

async function queryYouTubeFullMusic(query: string, limit = 14): Promise<MusicTrackItem[]> {
  try {
    const resp = await axios.get("https://www.youtube.com/results", {
      params: { search_query: query },
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      },
      timeout: 7500,
      validateStatus: () => true
    });
    if (resp.status !== 200 || typeof resp.data !== "string") return [];
    const match = resp.data.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!match) return [];
    const initialData = JSON.parse(match[1]);
    const sections =
      initialData?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const candidates: Array<MusicTrackItem & { score: number; videoId: string }> = [];
    const seenIds = new Set<string>();

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const vr = item?.videoRenderer;
        const videoId = String(vr?.videoId || "").trim();
        if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seenIds.has(videoId)) continue;
        const durationSec = parseYouTubeDurationText(String(vr?.lengthText?.simpleText || ""));
        // Skip shorts (<65s) and giant 2-hour compilations (>20m) so every entry is a real full song
        if (durationSec < 65 || durationSec > 1200) continue;

        const rawTitle = Array.isArray(vr?.title?.runs)
          ? vr.title.runs.map((r: any) => String(r?.text || "")).join("")
          : String(vr?.title?.simpleText || "");
        if (!rawTitle.trim()) continue;
        const channelName = String(vr?.ownerText?.runs?.[0]?.text || "Music");
        const { title, artist } = cleanYouTubeMusicMeta(rawTitle, channelName);

        seenIds.add(videoId);
        const lower = `${rawTitle} ${channelName}`.toLowerCase();
        const qLower = query.toLowerCase();
        const qTokens = qLower.split(/\s+/).filter((w) => w.length >= 2);
        const isTopic = /\s*-\s*topic$/i.test(channelName);
        let score = 0;
        let tokenHits = 0;
        for (const tok of qTokens) {
          if (lower.includes(tok)) {
            score += 5;
            tokenHits += 1;
          }
        }
        // Studio masters (- Topic & Official Audio) align 1:1 with LRCLIB LRC timestamps when relevant to query
        if (isTopic && tokenHits >= Math.max(1, qTokens.length - 1)) score += 6;
        else if (isTopic) score += 2;
        if (lower.includes("official audio")) score += 5;
        if (lower.includes("audio")) score += 2;
        if (lower.includes("official")) score += 2;
        if (lower.includes("lyric") || lower.includes("lirik")) score += 2;
        for (const bad of ["cover", "remix", "bootleg", "nightcore", "reverb", "koplo", "karaoke", "sped up", "slowed", "mashup", "instrumental", "tiktok", "live", "playlist", "full album", "mix"]) {
          if (lower.includes(bad) && !qLower.includes(bad)) score -= 6;
        }

        candidates.push({
          id: `yt_${videoId}`,
          videoId,
          score,
          source: "youtube",
          title,
          artist,
          album: channelName.replace(/\s*-\s*Topic$/i, " · Audio").slice(0, 110),
          durationSec,
          artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          audioUrl: `https://www.youtube.com/watch?v=${videoId}`,
          isFullTrack: true
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const pool = candidates.slice(0, Math.min(candidates.length, limit + 4));
    const embedFlags = await Promise.all(pool.map((c) => isYouTubeEmbeddable(c.videoId)));
    const verified: MusicTrackItem[] = [];
    for (let i = 0; i < pool.length && verified.length < limit; i += 1) {
      if (!embedFlags[i]) continue;
      const { score: _s, videoId: _v, ...track } = pool[i];
      verified.push(track);
    }
    return verified;
  } catch {
    return [];
  }
}

async function queryAudiusMusic(query: string, limit = 6): Promise<MusicTrackItem[]> {
  try {
    const resp = await axios.get("https://api.audius.co/v1/tracks/search", {
      params: { query, app_name: "JSTApp", limit },
      timeout: 7000,
      validateStatus: () => true
    });
    if (resp.status !== 200 || !Array.isArray(resp.data?.data)) return [];
    const tracks: MusicTrackItem[] = [];
    for (const r of resp.data.data) {
      const trackId = String(r?.id || "").trim();
      if (!trackId || r?.is_streamable === false) continue;
      const dur = Math.round(Number(r.duration || 180));
      if (dur < 60) continue;
      const artworkCandidate = r?.artwork?.["480x480"] || r?.artwork?.["150x150"] || "";
      const artworkUrl = sanitizeExternalMediaUrl(String(artworkCandidate || "")) || "";
      tracks.push({
        id: `audius_${trackId}`,
        source: "audius",
        title: String(r.title || "Tanpa Judul").slice(0, 150),
        artist: String(r.user?.name || r.user?.handle || "Audius Artist").slice(0, 110),
        album: String(r.genre || r.mood || "Audius Full Stream").slice(0, 110),
        durationSec: Math.max(60, Math.min(3600, dur)),
        artworkUrl,
        audioUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(trackId)}/stream?app_name=JSTApp`,
        isFullTrack: true
      });
    }
    return tracks;
  } catch {
    return [];
  }
}

app.get("/api/music/search", async (req, res) => {
  const rawQuery = sanitizeMusicQuery(req.query?.q);
  const queryText = rawQuery || "Bernadya Tulus Mahalini Hindia Indonesia";
  const cacheKey = `full_v4_${queryText.toLowerCase()}`;
  const cached = musicSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ tracks: cached.data });
  }

  try {
    const searchCalls = rawQuery
      ? [
          queryYouTubeFullMusic(queryText, 14),
          queryAudiusMusic(queryText, 4)
        ]
      : [
          queryYouTubeFullMusic("Bernadya Satu Bulan", 5),
          queryYouTubeFullMusic("Tulus Mahalini Hindia Indonesia Pop", 7),
          queryAudiusMusic("Indonesian Pop Indie", 3)
        ];

    const settled = await Promise.allSettled(searchCalls);
    const combined: MusicTrackItem[] = [];
    const seenKeys = new Set<string>();

    for (const item of settled) {
      if (item.status !== "fulfilled") continue;
      for (const track of item.value) {
        if (!track.isFullTrack || track.durationSec < 60) continue;
        const dedupeKey = `${track.id}::${track.title.toLowerCase()}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);
        combined.push(track);
      }
    }

    musicSearchCache.set(cacheKey, {
      expiresAt: Date.now() + 5 * 60 * 1000,
      data: combined
    });

    res.json({ tracks: combined });
  } catch {
    res.status(502).json({ error: "MUSIC_SEARCH_FAILED", tracks: [] });
  }
});

function pickBestLrclibCandidate(
  entries: any[],
  titleHint: string,
  artistHint: string,
  durationSec: number
): any | null {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const tLow = titleHint.toLowerCase();
  const aLow = artistHint.toLowerCase();
  let best: any = null;
  let bestScore = -Infinity;

  for (const entry of entries) {
    const hasSynced = typeof entry?.syncedLyrics === "string" && entry.syncedLyrics.trim().length > 0;
    const hasPlain = typeof entry?.plainLyrics === "string" && entry.plainLyrics.trim().length > 0;
    if (!hasSynced && !hasPlain) continue;

    let score = hasSynced ? 1000 : 100;
    const eTitle = String(entry?.trackName || "").toLowerCase();
    const eArtist = String(entry?.artistName || "").toLowerCase();
    if (eTitle && tLow && (eTitle === tLow || eTitle.includes(tLow) || tLow.includes(eTitle))) score += 40;
    if (eArtist && aLow && (eArtist === aLow || eArtist.includes(aLow) || aLow.includes(eArtist))) score += 40;

    const eDur = Number(entry?.duration || 0);
    if (durationSec >= 30 && eDur >= 30) {
      const diff = Math.abs(eDur - durationSec);
      score -= diff * 6;
      if (diff <= 2) score += 80;
      else if (diff <= 5) score += 35;
    }

    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best;
}

app.get("/api/music/lyrics", async (req, res) => {
  const titleRaw = sanitizeMusicQuery(req.query?.title);
  const artistRaw = sanitizeMusicQuery(req.query?.artist);
  const durationRaw = Number(req.query?.duration || 0);

  if (!titleRaw) {
    return res.status(400).json({ error: "Judul lagu diperlukan." });
  }

  const cleanTitle = stripTrackDecorators(titleRaw) || titleRaw;
  const cleanArtist = stripTrackDecorators(artistRaw) || artistRaw;
  const durBucket = durationRaw >= 30 ? Math.round(durationRaw / 3) * 3 : 0;
  const cacheKey = `lyr_v3_${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}::${durBucket}`;
  const cached = musicLyricsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.data);
  }

  try {
    let bestHit: any = null;

    const tryGet = async (t: string, a: string) => {
      if (!t || !a) return null;
      const resp = await axios.get("https://lrclib.net/api/get", {
        params: {
          track_name: t,
          artist_name: a,
          ...(durationRaw >= 30 && durationRaw <= 3600 ? { duration: Math.round(durationRaw) } : {})
        },
        timeout: 5500,
        validateStatus: () => true
      });
      if (resp.status === 200 && resp.data?.syncedLyrics) {
        return resp.data;
      }
      return null;
    };

    if (cleanArtist) {
      bestHit = await tryGet(cleanTitle, cleanArtist);
      // Fallback if YouTube title had "Song - Artist" swapped
      if (!bestHit) {
        bestHit = await tryGet(cleanArtist, cleanTitle);
      }
    }

    if (!bestHit || !bestHit.syncedLyrics) {
      const searchQ = cleanArtist ? `${cleanTitle} ${cleanArtist}` : cleanTitle;
      const searchResp = await axios.get("https://lrclib.net/api/search", {
        params: { q: searchQ },
        timeout: 6500,
        validateStatus: () => true
      });
      if (searchResp.status === 200 && Array.isArray(searchResp.data) && searchResp.data.length > 0) {
        const picked = pickBestLrclibCandidate(searchResp.data, cleanTitle, cleanArtist, durationRaw);
        if (picked && (!bestHit || picked.syncedLyrics)) {
          bestHit = picked;
        }
      }
    }

    // Secondary fallback: if channel/uploader name poisoned artist search, query by track title only and match by duration
    if ((!bestHit || !bestHit.syncedLyrics) && cleanArtist) {
      const titleOnlyResp = await axios.get("https://lrclib.net/api/search", {
        params: { q: cleanTitle },
        timeout: 6000,
        validateStatus: () => true
      });
      if (titleOnlyResp.status === 200 && Array.isArray(titleOnlyResp.data) && titleOnlyResp.data.length > 0) {
        const picked = pickBestLrclibCandidate(titleOnlyResp.data, cleanTitle, "", durationRaw);
        if (picked && (!bestHit || picked.syncedLyrics)) {
          bestHit = picked;
        }
      }
    }

    const syncedLyrics = typeof bestHit?.syncedLyrics === "string" ? bestHit.syncedLyrics.slice(0, 15500) : "";
    const plainLyrics = typeof bestHit?.plainLyrics === "string" ? bestHit.plainLyrics.slice(0, 15500) : "";
    const payload: MusicLyricsPayload = {
      title: String(bestHit?.trackName || cleanTitle),
      artist: String(bestHit?.artistName || cleanArtist),
      syncedLyrics,
      plainLyrics,
      parsedLines: parseLrcLyrics(syncedLyrics)
    };

    musicLyricsCache.set(cacheKey, {
      expiresAt: Date.now() + 30 * 60 * 1000,
      data: payload
    });

    res.json(payload);
  } catch {
    res.json({
      title: cleanTitle,
      artist: cleanArtist,
      syncedLyrics: "",
      plainLyrics: "",
      parsedLines: []
    } satisfies MusicLyricsPayload);
  }
});

app.get("/api/security/my-ip", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  const detected = extractPublicClientIpFromRequest(req);
  res.json(detected);
});

async function startServer() {
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  const runningCompiledBundle =
    typeof __filename === "string" && path.basename(__filename) === "server.cjs";
  const isProdMode = process.env.NODE_ENV === "production" || runningCompiledBundle;

  let viteMiddlewareReady: Promise<express.RequestHandler> | null = null;

  if (!isProdMode) {
    viteMiddlewareReady = import("vite").then(async (vite) => {
      const viteServer = await vite.createServer({
        server: {
          middlewareMode: true,
          hmr: false,
          allowedHosts: true
        },
        appType: "spa"
      });
      return viteServer.middlewares;
    });

    app.use((req, res, next) => {
      viteMiddlewareReady!
        .then((mw) => mw(req, res, next))
        .catch(next);
    });
  } else {
    const cwdDist = path.join(process.cwd(), "dist");
    const distPath = fs.existsSync(path.join(cwdDist, "index.html"))
      ? cwdDist
      : typeof __dirname === "string"
        ? __dirname
        : cwdDist;
    app.use((req, res, next) => {
      if (req.path === "/server.cjs" || req.path.endsWith(".map")) {
        return res.status(404).end();
      }
      next();
    });
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  process.on("unhandledRejection", (reason) => {
    console.error("[server] unhandledRejection:", reason instanceof Error ? reason.message : String(reason));
  });
  process.on("uncaughtException", (err) => {
    console.error("[server] uncaughtException:", err instanceof Error ? err.message : String(err));
  });
  startServer().catch((err) => {
    console.error("[server] startServer failed:", err);
    process.exit(1);
  });
}

export default app;
