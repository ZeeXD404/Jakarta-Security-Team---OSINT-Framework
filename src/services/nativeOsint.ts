import { CapacitorHttp, HttpOptions, HttpResponse } from "@capacitor/core";
import CryptoJS from "crypto-js";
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
  PgpKeyRecord,
  TelegramForensicsResult,
  DeepLifestyleProbeResult,
  GitHubDeepCommitRecord,
  CensysHostIntel,
  CensysHostService
} from "../types";
import { PLATFORM_KEYS } from "../shared/platformKeys";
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
} from "../shared/emailForensics";
import {
  buildTelegramBotInspectionResult,
  classifyTelegramInput,
  estimateTelegramIdCreation,
  extractGitHubCommitsList,
  parseDuolingoUserJson,
  parseGravatarProfileEntry,
  parseSpotifyPublicProfile,
  parseTelegramPublicHtml
} from "../shared/deepProbers";
import {
  USERNAME_CATALOG,
  CalibratedSiteDef,
  HandlePlan,
  buildAdvancedHandlePlan,
  evaluateCalibratedSite,
  extractMetaShared,
  extractPivotsFromText,
  extractTitleShared,
  matchesStrictTargetScope,
  runWithConcurrency,
  sanitizeHttpUrlShared
} from "../shared/usernameCatalog";
import { buildDeepSocialIntel } from "../shared/socialAnalyzer";
import {
  HostCookieJar,
  HostPacer,
  buildBrowserHtmlHeaders,
  buildBrowserJsonHeaders,
  buildPlatformApiHeaders,
  pickStealthProfile
} from "../shared/httpStealth";
import { runWebDossierEngine, isSafePublicHttpUrl } from "../shared/webDossier";
import { analyzeUrlWithThreatDb } from "../shared/urlThreatAnalyzer";
import { loadKemendagriDataset, loadUrlIntelDb, lookupOfflineIpClient } from "./offlineDbLoader";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

function getHeader(headers: Record<string, string> | undefined, target: string): string | null {
  if (!headers) return null;
  const lower = target.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return typeof v === "string" ? v : String(v);
    }
  }
  return null;
}

function asJson<T = any>(data: any): T | null {
  if (data === null || data === undefined) return null;
  if (typeof data === "object") return data as T;
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as T;
    } catch {
      return null;
    }
  }
  return null;
}

function asText(data: any): string {
  if (typeof data === "string") return data;
  if (data === null || data === undefined) return "";
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

async function nativeRequest(options: HttpOptions): Promise<HttpResponse> {
  return CapacitorHttp.request({
    connectTimeout: 6500,
    readTimeout: 8500,
    ...options
  });
}

function sanitizeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function sanitizeDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .split("/")[0]
    .split("?")[0]
    .split(":")[0]
    .toLowerCase();
}

function isIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isIpLiteral(host: string): boolean {
  return isIpv4(host) || host.includes(":");
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (isIpv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
    return true;
  }
  if (lower.startsWith("::ffff:")) {
    return isPrivateOrReservedIp(lower.replace("::ffff:", ""));
  }
  return lower.includes(":");
}

interface DohAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

async function dohQuery(name: string, type: string): Promise<DohAnswer[]> {
  const endpoints = [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`,
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
  ];

  for (const url of endpoints) {
    try {
      const res = await nativeRequest({
        url,
        method: "GET",
        headers: { Accept: "application/dns-json" }
      });
      if (res.status === 200) {
        const json = asJson<{ Answer?: DohAnswer[] }>(res.data);
        if (json && Array.isArray(json.Answer)) {
          return json.Answer;
        }
        return [];
      }
    } catch {
      continue;
    }
  }
  return [];
}

async function resolvePublicDomainDoh(domain: string): Promise<string | null> {
  const answers = await dohQuery(domain, "A");
  const ips = answers.filter((a) => a.type === 1 && isIpv4(a.data)).map((a) => a.data);
  if (ips.length === 0) return null;
  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) return null;
  }
  return ips[0];
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function extractMeta(content: string, prop: string): string | undefined {
  const regex1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i");
  const regex2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
  const match = content.match(regex1) || content.match(regex2);
  return match?.[1] ? decodeHtmlEntities(match[1]).slice(0, 220) : undefined;
}

function extractTitle(content: string): string | undefined {
  const ogTitle = extractMeta(content, "og:title");
  if (ogTitle) return ogTitle;
  const match = content.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1]).slice(0, 120) : undefined;
}

// ==================== 1. USERNAME SCAN ====================

async function nativeProbeInstagram(
  handle: string,
  cookieJar: HostCookieJar,
  pacer: HostPacer
): Promise<UsernameScanResult> {
  const start = Date.now();
  const encoded = encodeURIComponent(handle);
  const profileUrl = `https://www.instagram.com/${encoded}/`;
  const apiUrl = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encoded}`;
  const profile = pickStealthProfile(true);

  const tryNativeWebApi = async (): Promise<UsernameScanResult | "fallback" | "retry_with_cookie"> => {
    try {
      await pacer.pace(apiUrl, 320, 320);
      const apiRes = await nativeRequest({
        url: apiUrl,
        method: "GET",
        headers: buildBrowserJsonHeaders(apiUrl, {
          profile,
          referer: "https://www.instagram.com/",
          origin: "https://www.instagram.com",
          cookie: cookieJar.getHeader(apiUrl),
          extra: {
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest"
          }
        })
      });
      const setCookie = getHeader(apiRes.headers, "set-cookie");
      cookieJar.capture(apiUrl, setCookie);

      const json = asJson<any>(apiRes.data);
      const user = json?.data?.user;
      if (apiRes.status === 200 && user?.username) {
        const bio = typeof user.biography === "string" && user.biography ? user.biography.slice(0, 220) : undefined;
        const extUrl = sanitizeHttpUrlShared(user.external_url);
        const bioUrls = Array.isArray(user.bio_links) ? user.bio_links.map((l: any) => l?.url).filter(Boolean) : [];
        const pivots = extractPivotsFromText(
          [user.full_name, user.biography],
          "instagram.com",
          [...(extUrl ? [extUrl] : []), ...bioUrls]
        );
        if (user.full_name) pivots.realName = String(user.full_name);

        return {
          name: "Instagram",
          url: `https://www.instagram.com/${encodeURIComponent(user.username)}/`,
          exists: true,
          matchedHandle: user.username,
          category: "Social",
          status: 200,
          latencyMs: Date.now() - start,
          title: user.full_name ? `${user.full_name} (@${user.username})` : `@${user.username}`,
          bio,
          avatar: sanitizeHttpUrlShared(user.profile_pic_url_hd || user.profile_pic_url),
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          pivots
        };
      }
      if (apiRes.status === 404) {
        return {
          name: "Instagram",
          url: profileUrl,
          exists: false,
          category: "Social",
          status: 404,
          latencyMs: Date.now() - start,
          confidence: 0,
          proofLevel: "NOT_FOUND"
        };
      }
      if (!cookieJar.getHeader(apiUrl) && Boolean(setCookie)) {
        return "retry_with_cookie";
      }
    } catch {
      // fallback below
    }
    return "fallback";
  };

  const firstApi = await tryNativeWebApi();
  if (typeof firstApi === "object") return firstApi;
  if (firstApi === "retry_with_cookie") {
    const secondApi = await tryNativeWebApi();
    if (typeof secondApi === "object") return secondApi;
  }

  try {
    const hadCookieBefore = Boolean(cookieJar.getHeader(profileUrl));
    await pacer.pace(profileUrl, 320, 320);
    const res = await nativeRequest({
      url: profileUrl,
      method: "GET",
      headers: buildBrowserHtmlHeaders(profileUrl, {
        profile,
        referer: "https://www.google.com/",
        cookie: cookieJar.getHeader(profileUrl)
      })
    });
    cookieJar.capture(profileUrl, getHeader(res.headers, "set-cookie"));

    const content = asText(res.data);
    const lower = content.toLowerCase();
    const ogTitle = extractMetaShared(content, "og:title") || extractTitleShared(content);
    const ogDesc = extractMetaShared(content, "og:description") || extractMetaShared(content, "description");
    const ogImg = sanitizeHttpUrlShared(extractMetaShared(content, "og:image"));

    const hasProfileMarkers =
      Boolean(ogTitle && ogTitle.toLowerCase().includes(`(@${handle.toLowerCase()})`)) ||
      Boolean(ogDesc && /followers|pengikut|posts|kiriman/i.test(ogDesc));

    if (res.status === 200 && hasProfileMarkers && !lower.includes("page not found")) {
      return {
        name: "Instagram",
        url: profileUrl,
        exists: true,
        matchedHandle: handle,
        category: "Social",
        status: res.status,
        latencyMs: Date.now() - start,
        title: ogTitle,
        bio: ogDesc,
        avatar: ogImg,
        confidence: 92,
        proofLevel: "MARKER_VERIFIED",
        pivots: extractPivotsFromText([ogTitle, ogDesc], "instagram.com")
      };
    }

    if (
      res.status === 404 ||
      lower.includes("page not found") ||
      lower.includes("halaman ini tidak tersedia") ||
      lower.includes("sorry, this page isn't available")
    ) {
      return {
        name: "Instagram",
        url: profileUrl,
        exists: false,
        category: "Social",
        status: 404,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "NOT_FOUND"
      };
    }

    if (!hadCookieBefore && Boolean(cookieJar.getHeader(apiUrl))) {
      const cookieRetry = await tryNativeWebApi();
      if (typeof cookieRetry === "object") return cookieRetry;
    }

    const decodedLowerTitle = (ogTitle || "").toLowerCase();
    if (
      res.url?.toLowerCase().includes("accounts/login") ||
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      decodedLowerTitle.includes("login • instagram") ||
      decodedLowerTitle.includes("masuk • instagram") ||
      lower.includes("login • instagram") ||
      lower.includes("masuk • instagram")
    ) {
      return {
        name: "Instagram",
        url: profileUrl,
        exists: false,
        blocked: true,
        note: "Dibatasi login wall Instagram — verifikasi manual atau via Google",
        category: "Social",
        status: res.status,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "LOGIN_WALL"
      };
    }
  } catch {
    // fall through
  }

  return {
    name: "Instagram",
    url: profileUrl,
    exists: false,
    blocked: true,
    note: "Koneksi Instagram dibatasi/timeout — cek langsung atau via Google",
    category: "Social",
    latencyMs: Date.now() - start,
    confidence: 0,
    proofLevel: "LOGIN_WALL"
  };
}

function parseNativeGitHubHtmlProfile(html: string, handle: string, latencyMs: number): UsernameScanResult | null {
  const lower = html.toLowerCase();
  if (lower.includes("page not found") || lower.includes("this is not the web page you are looking for")) {
    return null;
  }
  const ogTitle = extractMetaShared(html, "og:title") || extractTitleShared(html);
  const ogImg = sanitizeHttpUrlShared(extractMetaShared(html, "og:image"));
  const ogDesc = extractMetaShared(html, "description") || extractMetaShared(html, "og:description");
  const nameMatch = html.match(/itemprop=["']name["'][^>]*>\s*([^<]+?)\s*<\/span>/i);
  const bioAttrMatch = html.match(/data-bio-text=["']([^"']+)["']/i);
  const bioDivMatch = html.match(/<div[^>]+class=["'][^"']*user-profile-bio[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const locLiMatch = html.match(/<li[^>]+itemprop=["']homeLocation["'][^>]*>([\s\S]*?)<\/li>/i);
  const orgLiMatch = html.match(/<li[^>]+itemprop=["']worksFor["'][^>]*>([\s\S]*?)<\/li>/i);
  const urlLiMatch = html.match(/<li[^>]+itemprop=["']url["'][^>]*>([\s\S]*?)<\/li>/i);
  const locMatch = locLiMatch?.[1]?.match(/<(?:span|div)[^>]*>\s*([^<]+?)\s*<\/(?:span|div)>/i) || locLiMatch?.[0]?.match(/aria-label=["']Home location:\s*([^"']+)["']/i);
  const orgWorkMatch = orgLiMatch?.[1]?.match(/<(?:span|div)[^>]*>\s*([^<]+?)\s*<\/(?:span|div)>/i) || orgLiMatch?.[0]?.match(/aria-label=["']Organization:\s*([^"']+)["']/i);
  const urlItemMatch = urlLiMatch?.[1]?.match(/href=["'](https?:\/\/[^"']+)["']/i);
  const xLinkMatch = html.match(/href=["']https?:\/\/(?:twitter\.com|x\.com)\/([A-Za-z0-9_]{1,20})["']/i);

  const realName = nameMatch?.[1]?.trim();
  const bio = bioAttrMatch?.[1]?.trim() || bioDivMatch?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || ogDesc;
  const location = locMatch?.[1]?.trim();
  const company = orgWorkMatch?.[1]?.trim();
  const extraUrls: string[] = [];
  if (urlItemMatch?.[1]) extraUrls.push(urlItemMatch[1]);
  if (xLinkMatch?.[1]) extraUrls.push(`https://x.com/${xLinkMatch[1]}`);

  const pivots = extractPivotsFromText([realName, bio, company, location], "github.com", extraUrls);
  if (realName) pivots.realName = realName;
  if (location) pivots.location = location;
  if (xLinkMatch?.[1] && !pivots.handles.includes(xLinkMatch[1])) {
    pivots.handles.unshift(xLinkMatch[1]);
  }

  return {
    name: "GitHub",
    url: `https://github.com/${encodeURIComponent(handle)}`,
    exists: true,
    matchedHandle: handle,
    category: "Developer",
    status: 200,
    latencyMs,
    title: realName ? `${realName} (@${handle})` : ogTitle || `@${handle}`,
    bio: bio?.slice(0, 220),
    avatar: ogImg,
    confidence: 95,
    proofLevel: "MARKER_VERIFIED",
    note: "Verifikasi HTML publik (fallback limit API GitHub)",
    pivots
  };
}

async function nativeProbeGitHub(
  plan: HandlePlan,
  mode: "standard" | "deep",
  pacer: HostPacer
): Promise<UsernameScanResult> {
  const start = Date.now();
  const limit = mode === "deep" ? 5 : 3;
  const ghHeaders = buildPlatformApiHeaders("github", "android");
  let apiRateLimited = false;

  for (const handle of plan.noDotHandles.slice(0, limit)) {
    try {
      const apiUrl = `https://api.github.com/users/${encodeURIComponent(handle)}`;
      await pacer.pace(apiUrl, 120, 140);
      const res = await nativeRequest({
        url: apiUrl,
        method: "GET",
        headers: ghHeaders
      });
      const json = asJson<any>(res.data);
      if (res.status === 200 && json?.login) {
        const extraUrls: string[] = [];
        if (json.blog) extraUrls.push(String(json.blog));
        if (json.twitter_username) extraUrls.push(`https://x.com/${json.twitter_username}`);
        const pivots = extractPivotsFromText(
          [json.name, json.bio, json.email, json.company, json.location],
          "github.com",
          extraUrls
        );
        if (json.name) pivots.realName = String(json.name);
        if (json.location) pivots.location = String(json.location);
        if (json.email && !pivots.emails.includes(String(json.email).toLowerCase())) {
          pivots.emails.unshift(String(json.email).toLowerCase());
        }
        if (json.twitter_username && !pivots.handles.includes(String(json.twitter_username))) {
          pivots.handles.unshift(String(json.twitter_username));
        }

        return {
          name: "GitHub",
          url: sanitizeHttpUrlShared(json.html_url) || `https://github.com/${encodeURIComponent(json.login)}`,
          exists: true,
          matchedHandle: json.login,
          category: "Developer",
          status: 200,
          latencyMs: Date.now() - start,
          title: json.name ? `${json.name} (@${json.login})` : json.login,
          bio: json.bio || `${json.public_repos ?? 0} repos · ${json.followers ?? 0} followers`,
          avatar: sanitizeHttpUrlShared(json.avatar_url),
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          pivots
        };
      }
      if (res.status === 403 || res.status === 429) {
        apiRateLimited = true;
        break;
      }
    } catch {
      apiRateLimited = true;
      break;
    }
  }

  if (apiRateLimited) {
    for (const handle of plan.noDotHandles.slice(0, limit)) {
      try {
        const htmlUrl = `https://github.com/${encodeURIComponent(handle)}`;
        await pacer.pace(htmlUrl, 180, 200);
        const htmlRes = await nativeRequest({
          url: htmlUrl,
          method: "GET",
          headers: buildBrowserHtmlHeaders(htmlUrl)
        });
        if (htmlRes.status === 200) {
          const parsed = parseNativeGitHubHtmlProfile(asText(htmlRes.data), handle, Date.now() - start);
          if (parsed) return parsed;
        }
      } catch {
        continue;
      }
    }
  }

  if (!apiRateLimited && plan.hasSpaces) {
    try {
      const quoted = `"${plan.fullName}"`;
      const searchUrl = `https://api.github.com/search/users?q=${encodeURIComponent(quoted)}&per_page=3`;
      await pacer.pace(searchUrl, 120, 140);
      const sRes = await nativeRequest({
        url: searchUrl,
        method: "GET",
        headers: ghHeaders
      });
      const items = Array.isArray(asJson<any>(sRes.data)?.items) ? asJson<any>(sRes.data).items : [];
      if (sRes.status === 200 && items.length > 0) {
        for (const item of items) {
          if (!item?.login) continue;
          let matched = matchesStrictTargetScope(item.login, plan.fullName);
          let resolvedName = item.login;
          let avatar = sanitizeHttpUrlShared(item.avatar_url);
          if (!matched) {
            try {
              const profRes = await nativeRequest({
                url: `https://api.github.com/users/${encodeURIComponent(item.login)}`,
                method: "GET",
                headers: ghHeaders
              });
              const prof = asJson<any>(profRes.data);
              if (profRes.status === 200 && prof) {
                const candidateText = [prof.login, prof.name].filter(Boolean).join(" ");
                if (matchesStrictTargetScope(candidateText, plan.fullName)) {
                  matched = true;
                  resolvedName = prof.name ? `${prof.name} (@${item.login})` : `@${item.login}`;
                  avatar = sanitizeHttpUrlShared(prof.avatar_url) || avatar;
                }
              }
            } catch {
              // ignore
            }
          }
          if (matched) {
            return {
              name: "GitHub",
              url: sanitizeHttpUrlShared(item.html_url) || `https://github.com/${encodeURIComponent(item.login)}`,
              exists: true,
              matchedHandle: item.login,
              note: `Cocok persis dengan "${plan.fullName}"`,
              category: "Developer",
              status: 200,
              latencyMs: Date.now() - start,
              title: resolvedName,
              avatar,
              confidence: 92,
              proofLevel: "API_CONFIRMED"
            };
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    name: "GitHub",
    url: `https://github.com/${encodeURIComponent(plan.noDotHandles[0] || plan.fullName)}`,
    exists: false,
    category: "Developer",
    status: 404,
    latencyMs: Date.now() - start,
    confidence: 0,
    proofLevel: "NOT_FOUND"
  };
}

export async function nativeScanUsername(
  rawUsername: string,
  options?: UsernameScanOptions
): Promise<UsernameScanResult[]> {
  const mode: "standard" | "deep" = options?.mode === "deep" ? "deep" : "standard";
  const plan = buildAdvancedHandlePlan(rawUsername, mode);
  if (plan.generalHandles.length === 0) return [];

  const cookieJar = new HostCookieJar();
  const pacer = new HostPacer();

  const categoryFilter =
    Array.isArray(options?.categories) && options.categories.length > 0
      ? new Set(options.categories)
      : null;

  const includeSocialBatch = !categoryFilter || categoryFilter.has("Social");
  const includeDevBatch = !categoryFilter || categoryFilter.has("Developer");

  const filteredCatalog = categoryFilter
    ? USERNAME_CATALOG.filter((site) => categoryFilter.has(site.category))
    : USERNAME_CATALOG;

  const probeSingle = async (site: CalibratedSiteDef, handle: string): Promise<UsernameScanResult> => {
    const start = Date.now();
    const encoded = encodeURIComponent(handle);
    const targetUrl = site.buildUrl(encoded, handle);
    const displayUrl = site.buildDisplayUrl ? site.buildDisplayUrl(encoded, handle) : targetUrl;

    await pacer.pace(targetUrl, site.priority === "core" ? 260 : 180, 240);

    try {
      const timeoutMs = site.priority === "core" ? 7500 : 5800;
      const headers = site.acceptJson
        ? buildBrowserJsonHeaders(targetUrl, {
            cookie: cookieJar.getHeader(targetUrl)
          })
        : buildBrowserHtmlHeaders(targetUrl, {
            cookie: cookieJar.getHeader(targetUrl)
          });

      const response = await nativeRequest({
        url: targetUrl,
        method: "GET",
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
        headers
      });
      cookieJar.capture(targetUrl, getHeader(response.headers, "set-cookie"));

      const latencyMs = Date.now() - start;
      const text = asText(response.data);
      const json = asJson<any>(response.data);
      const finalUrl = response.url || targetUrl;

      return evaluateCalibratedSite(site, {
        status: response.status,
        finalUrl,
        rawData: response.data,
        text,
        json,
        handle,
        targetUrl,
        displayUrl,
        latencyMs
      });
    } catch {
      return {
        name: site.name,
        url: displayUrl,
        exists: false,
        category: site.category,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "NOT_FOUND"
      };
    }
  };

  const scanSiteVariants = async (site: CalibratedSiteDef): Promise<UsernameScanResult> => {
    const list =
      site.handleGroup === "subdomain"
        ? plan.subdomainHandles
        : site.handleGroup === "noDot"
        ? plan.noDotHandles
        : site.handleGroup === "alnum"
        ? plan.alnumHandles
        : plan.generalHandles;
    const maxVariants = mode === "deep" ? (site.priority === "core" ? 4 : 2) : plan.hasSpaces ? 3 : 1;
    const candidates = list.slice(0, maxVariants);
    let best: UsernameScanResult | null = null;

    for (const h of candidates) {
      const res = await probeSingle(site, h);
      if (res.exists) return res;
      if (!best || (res.blocked && !best.blocked)) best = res;
      if (res.blocked && !plan.hasSpaces) break;
    }

    const fallback = plan.generalHandles[0] || plan.fullName;
    return (
      best || {
        name: site.name,
        url: site.buildDisplayUrl
          ? site.buildDisplayUrl(encodeURIComponent(fallback), fallback)
          : site.buildUrl(encodeURIComponent(fallback), fallback),
        exists: false,
        category: site.category,
        confidence: 0,
        proofLevel: "NOT_FOUND"
      }
    );
  };

  const scanIgVariants = async (): Promise<UsernameScanResult> => {
    const limit = mode === "deep" ? 4 : plan.hasSpaces ? 3 : 1;
    const candidates = plan.generalHandles.slice(0, limit);
    let best: UsernameScanResult | null = null;
    for (const h of candidates) {
      const res = await nativeProbeInstagram(h, cookieJar, pacer);
      if (res.exists) return res;
      if (!best || (res.blocked && !best.blocked)) best = res;
      if (res.blocked && !plan.hasSpaces) break;
    }
    return best!;
  };

  const [igRes, ghRes, catalogResults] = await Promise.all([
    includeSocialBatch ? scanIgVariants() : Promise.resolve(null),
    includeDevBatch ? nativeProbeGitHub(plan, mode, pacer) : Promise.resolve(null),
    runWithConcurrency(filteredCatalog, 10, scanSiteVariants)
  ]);

  const combined: UsernameScanResult[] = [];
  if (igRes) combined.push(igRes);
  if (ghRes) combined.push(ghRes);
  combined.push(...catalogResults);
  return combined;
}

// ==================== 2. IP INTELLIGENCE ====================

async function fetchNativeCensysIntel(ip: string): Promise<CensysHostIntel | null> {
  const token = (PLATFORM_KEYS.CENSYS_API_TOKEN || "").trim();
  if (!token) return null;
  const url = `https://api.platform.censys.io/v3/global/asset/host/${encodeURIComponent(ip)}`;
  try {
    const res = await nativeRequest({
      url,
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });
    if (!res || res.status !== 200) return null;
    const json = asJson<any>(res.data);
    const r = json?.result?.resource;
    if (!r) return null;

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

export async function nativeGetIPInfo(rawIp: string): Promise<IPInfo> {
  const ip = rawIp.trim();
  if (!isIpLiteral(ip)) {
    throw new Error("INVALID_IP_FORMAT");
  }
  const isPublic = !isPrivateOrReservedIp(ip);
  const encodedIp = encodeURIComponent(ip);
  const reversedPtr = isIpv4(ip) ? `${ip.split(".").reverse().join(".")}.in-addr.arpa` : "";
  const reversedDnsbl = isIpv4(ip) ? ip.split(".").reverse().join(".") : "";

  const offline = await lookupOfflineIpClient(ip).catch(() => null);

  const [geoPrimarySettled, geoFallbackSettled, ptrSettled, shodanSettled, dnsblSettled, censysSettled] = await Promise.allSettled([
    isPublic ? nativeRequest({ url: `https://ipapi.co/${encodedIp}/json/`, method: "GET" }) : Promise.resolve(null),
    isPublic
      ? nativeRequest({
          url: `http://ip-api.com/json/${encodedIp}?fields=status,message,continent,country,countryCode,region,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query`,
          method: "GET"
        })
      : Promise.resolve(null),
    isPublic && reversedPtr ? dohQuery(reversedPtr, "PTR") : Promise.resolve([]),
    isPublic && isIpv4(ip)
      ? nativeRequest({ url: `https://internetdb.shodan.io/${encodedIp}`, method: "GET" })
      : Promise.resolve(null),
    isPublic && reversedDnsbl
      ? Promise.all([
          { zone: "zen.spamhaus.org", name: "Spamhaus ZEN" },
          { zone: "bl.spamcop.net", name: "SpamCop" },
          { zone: "b.barracudacentral.org", name: "Barracuda" }
        ].map(async (item) => {
          const ans = await dohQuery(`${reversedDnsbl}.${item.zone}`, "A");
          return { provider: item.name, listed: ans.length > 0 };
        }))
      : Promise.resolve([]),
    isPublic ? fetchNativeCensysIntel(ip) : Promise.resolve(null)
  ]);

  const pRaw =
    geoPrimarySettled.status === "fulfilled" && geoPrimarySettled.value
      ? asJson<any>(geoPrimarySettled.value.data)
      : null;
  const pData = pRaw && !pRaw.error ? pRaw : null;
  const fRaw =
    geoFallbackSettled.status === "fulfilled" && geoFallbackSettled.value
      ? asJson<any>(geoFallbackSettled.value.data)
      : null;
  const fData = fRaw && fRaw.status === "success" ? fRaw : null;

  if (!offline && !pData && !fData && isPublic) {
    throw new Error("NODE_CONN_TIMEOUT");
  }

  const censysData = censysSettled.status === "fulfilled" ? censysSettled.value : null;

  const rdns: string[] = [];
  if (ptrSettled.status === "fulfilled" && Array.isArray(ptrSettled.value)) {
    for (const ans of ptrSettled.value) {
      if (ans.data) rdns.push(String(ans.data).replace(/\.$/, ""));
    }
  }
  if (rdns.length === 0 && fData?.reverse) {
    rdns.push(fData.reverse);
  }
  if (censysData?.reverseDnsNames) {
    for (const rName of censysData.reverseDnsNames) {
      if (!rdns.includes(rName)) rdns.push(rName);
    }
  }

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

  let openPorts: { port: number; service: string; open: boolean }[] = [];
  if (shodanSettled.status === "fulfilled" && shodanSettled.value && shodanSettled.value.status === 200) {
    const sJson = asJson<{ ports?: number[] }>(shodanSettled.value.data);
    if (sJson && Array.isArray(sJson.ports)) {
      openPorts = sJson.ports.slice(0, 12).map((port) => ({
        port,
        service: serviceMap[port] || "TCP",
        open: true
      }));
    }
  }
  if (openPorts.length === 0 && censysData?.services && censysData.services.length > 0) {
    openPorts = censysData.services.slice(0, 15).map((s) => ({
      port: s.port,
      service: s.protocol || serviceMap[s.port] || "TCP",
      open: true
    }));
  }

  return {
    ip: pData?.ip || fData?.query || offline?.ip || ip,
    city: pData?.city || fData?.city || offline?.city || (!isPublic ? "JARINGAN LOKAL / PRIVAT" : ""),
    region: pData?.region || fData?.regionName || offline?.region || "",
    country_name:
      pData?.country_name || fData?.country || offline?.country_name || (!isPublic ? "RFC1918 / Loopback" : ""),
    country_code: pData?.country_code || fData?.countryCode || offline?.country_code || "",
    continent: fData?.continent || "",
    latitude: pData?.latitude ?? fData?.lat ?? offline?.latitude ?? null,
    longitude: pData?.longitude ?? fData?.lon ?? offline?.longitude ?? null,
    org: offline?.org || pData?.org || fData?.org || fData?.isp || (!isPublic ? "Private Network Space" : ""),
    isp: offline?.isp || fData?.isp || pData?.org || "",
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
    geo_source:
      censysData
        ? "Censys Platform v3 + MaxMind GeoLite2"
        : offline && (pData || fData)
        ? "MaxMind GeoLite2 + ASN Offline + Live Probe"
        : offline
        ? offline.geo_source
        : "Live Geo API",
    reverse_dns: rdns,
    blacklists: dnsblSettled.status === "fulfilled" ? dnsblSettled.value : [],
    open_ports: openPorts,
    censys: censysData
  };
}

// ==================== 3. DNS & WHOIS & DOMAIN INTEL ====================

export async function nativeGetDNSRecords(rawDomain: string): Promise<DNSRecord[]> {
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    throw new Error("INVALID_DOMAIN_FORMAT");
  }

  const recordTypes = ["A", "AAAA", "MX", "TXT", "NS", "CNAME"];
  const results = await Promise.all(
    recordTypes.map(async (type) => {
      const answers = await dohQuery(domain, type);
      return answers.map((ans) => ({
        type,
        value: String(ans.data).replace(/^"|"$/g, "")
      }));
    })
  );

  const flat = results.flat();
  if (flat.length === 0) {
    throw new Error("DNS_UNRESOLVABLE_OR_TIMEOUT");
  }
  return flat;
}

export async function nativeGetWhoisInfo(rawDomain: string): Promise<WhoisResult> {
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    throw new Error("INVALID_DOMAIN_FORMAT");
  }

  const encoded = encodeURIComponent(domain);
  const providers = [`https://rdap.org/domain/${encoded}`];
  if (domain.endsWith(".id")) {
    providers.unshift(`https://rdap.pandi.id/rdap/domain/${encoded}`);
  }

  for (const url of providers) {
    try {
      const res = await nativeRequest({ url, method: "GET", headers: { Accept: "application/rdap+json,application/json" } });
      const json = asJson<WhoisResult>(res.data);
      if (res.status === 200 && json && Object.keys(json).length > 0) {
        return json;
      }
    } catch {
      continue;
    }
  }
  throw new Error("REGISTRY_TIMEOUT_OR_BLOCKED");
}

export async function nativeGetDomainIntel(rawDomain: string): Promise<DomainIntelResult> {
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    throw new Error("INVALID_DOMAIN_FORMAT");
  }

  const resolvedIp = await resolvePublicDomainDoh(domain);
  if (!resolvedIp) {
    throw new Error("DOMAIN_UNRESOLVABLE_OR_PRIVATE");
  }

  const [httpRes, crtRes, robotsRes, secTxtRes] = await Promise.allSettled([
    nativeRequest({
      url: `https://${domain}/`,
      method: "GET",
      headers: { "User-Agent": BROWSER_UA }
    }),
    nativeRequest({
      url: `https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`,
      method: "GET",
      readTimeout: 10000,
      headers: { Accept: "application/json" }
    }),
    nativeRequest({ url: `https://${domain}/robots.txt`, method: "GET" }),
    nativeRequest({ url: `https://${domain}/.well-known/security.txt`, method: "GET" })
  ]);

  let http: DomainIntelResult["http"] = null;
  if (httpRes.status === "fulfilled") {
    const h = httpRes.value.headers || {};
    const checklist = [
      { key: "strict-transport-security", label: "HSTS", val: getHeader(h, "strict-transport-security") },
      { key: "content-security-policy", label: "CSP", val: getHeader(h, "content-security-policy") },
      { key: "x-frame-options", label: "X-Frame-Options", val: getHeader(h, "x-frame-options") },
      { key: "x-content-type-options", label: "X-Content-Type-Options", val: getHeader(h, "x-content-type-options") },
      { key: "referrer-policy", label: "Referrer-Policy", val: getHeader(h, "referrer-policy") },
      { key: "permissions-policy", label: "Permissions-Policy", val: getHeader(h, "permissions-policy") }
    ].map((item) => ({
      key: item.key,
      label: item.label,
      present: Boolean(item.val),
      value: item.val
    }));
    const presentCount = checklist.filter((c) => c.present).length;
    http = {
      statusCode: httpRes.value.status,
      finalUrl: httpRes.value.url || `https://${domain}/`,
      server: getHeader(h, "server"),
      poweredBy: getHeader(h, "x-powered-by"),
      securityScore: Math.round((presentCount / checklist.length) * 100),
      securityHeaders: checklist
    };
  }

  let subdomains: string[] = [];
  let ssl: DomainIntelResult["ssl"] = null;
  if (crtRes.status === "fulfilled") {
    const entries = asJson<any[]>(crtRes.value.data);
    if (Array.isArray(entries)) {
      const subSet = new Set<string>();
      for (const entry of entries) {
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

      const sortedCerts = [...entries]
        .filter((e) => e?.not_after)
        .sort((a, b) => new Date(b.not_after).getTime() - new Date(a.not_after).getTime());
      const latest = sortedCerts[0] || entries[0];
      if (latest) {
        const validToDate = latest.not_after ? new Date(latest.not_after) : null;
        const daysRemaining =
          validToDate && !Number.isNaN(validToDate.getTime())
            ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : null;
        ssl = {
          subject: String(latest.common_name || domain),
          issuer: String(latest.issuer_name || "Certificate Transparency"),
          validFrom: latest.not_before || null,
          validTo: latest.not_after || null,
          daysRemaining,
          authorized: daysRemaining !== null ? daysRemaining >= 0 : true,
          protocol: "TLS (CT Log)",
          cipher: null,
          serialNumber: latest.serial_number || null,
          sans: subdomains.slice(0, 20)
        };
      }
    }
  }

  let robotsDisallow: string[] = [];
  let sitemaps: string[] = [];
  if (robotsRes.status === "fulfilled" && robotsRes.value.status === 200) {
    const txt = asText(robotsRes.value.data);
    for (const line of txt.split(/\r?\n/)) {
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

  const secBody = secTxtRes.status === "fulfilled" && secTxtRes.value.status === 200 ? asText(secTxtRes.value.data) : "";
  const securityTxt = secBody.toLowerCase().includes("contact:") ? secBody.slice(0, 1000) : null;

  const offlineIp = await lookupOfflineIpClient(resolvedIp).catch(() => null);

  return {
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
    ssl,
    http,
    subdomains,
    robotsDisallow,
    sitemaps,
    securityTxt
  };
}

export async function nativeGetEmailIntel(rawEmail: string): Promise<EmailIntelResult> {
  const email = rawEmail.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Format email tidak valid.");
  }

  const norm = normalizeCanonicalEmail(email);
  const domain = norm.domain;
  const encodedEmail = encodeURIComponent(norm.rawLower);
  const encodedCanonical = encodeURIComponent(norm.canonicalEmail);
  const md5 = CryptoJS.MD5(norm.rawLower).toString();
  const sha1 = CryptoJS.SHA1(norm.rawLower).toString();
  const sha256 = CryptoJS.SHA256(norm.rawLower).toString();
  const canonicalMd5 = CryptoJS.MD5(norm.canonicalEmail).toString();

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
    dohQuery(domain, "MX"),
    dohQuery(domain, "TXT"),
    dohQuery(`_dmarc.${domain}`, "TXT"),
    dohQuery(`_mta-sts.${domain}`, "TXT"),
    nativeRequest({ url: `https://en.gravatar.com/${canonicalMd5}.json`, method: "GET", headers: { "User-Agent": "Mozilla/5.0" } }),
    nativeRequest({ url: `https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`, method: "GET" }),
    nativeRequest({
      url: `https://api.xposedornot.com/v1/breach-analytics?email=${encodedEmail}`,
      method: "GET",
      readTimeout: 11000,
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" }
    }),
    nativeRequest({
      url: `https://api.xposedornot.com/v1/check-email/${encodedEmail}`,
      method: "GET",
      readTimeout: 11000,
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" }
    }),
    nativeRequest({
      url: `https://api.github.com/search/users?q=${encodeURIComponent(`${norm.rawLower} in:email`)}`,
      method: "GET",
      headers: buildPlatformApiHeaders("github", "android")
    }),
    nativeRequest({
      url: `https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${norm.rawLower}`)}&per_page=5`,
      method: "GET",
      headers: {
        ...buildPlatformApiHeaders("github", "android"),
        Accept: "application/vnd.github.cloak-preview+json,application/vnd.github+json"
      }
    }),
    nativeRequest({
      url: `https://gitlab.com/api/v4/users?search=${encodedEmail}`,
      method: "GET",
      headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?search=${encodedEmail}`)
    }),
    nativeRequest({ url: `https://keys.openpgp.org/vks/v1/by-email/${encodedEmail}`, method: "GET" }),
    nativeRequest({ url: `https://keyserver.ubuntu.com/pks/lookup?op=index&options=mr&search=${encodedEmail}`, method: "GET" }),
    nativeRequest({ url: `https://api.protonmail.ch/pks/lookup?op=index&search=${encodedEmail}`, method: "GET" }),
    nativeRequest({
      url: `https://calendar.google.com/calendar/ical/${encodedCanonical}/public/basic.ics`,
      method: "GET",
      headers: { "User-Agent": "Mozilla/5.0" }
    }),
    nativeRequest({
      url: "https://login.microsoftonline.com/common/GetCredentialType",
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": "Mozilla/5.0" },
      data: { username: norm.rawLower, isOtherIdpSupported: true, checkPhones: false, isRemoteNGCSupported: false }
    }),
    nativeRequest({
      url: `https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`,
      method: "GET",
      headers: buildBrowserJsonHeaders(`https://www.duolingo.com/2017-06-30/users?email=${encodedEmail}`)
    }),
    nativeRequest({
      url: `https://cavalier.hudsonrock.com/api/json/v2/osint-tools/search-by-email?email=${encodedEmail}`,
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT-APK/1.0" }
    }),
    nativeRequest({
      url: `https://emailrep.io/${encodedEmail}`,
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "JST-OSINT-APK" }
    }),
    nativeRequest({
      url: `https://api.twitter.com/i/users/email_available.json?email=${encodedEmail}`,
      method: "GET",
      readTimeout: 5000,
      headers: buildBrowserJsonHeaders("https://api.twitter.com/i/users/email_available.json")
    }),
    nativeRequest({
      url: `https://spclient.wg.spotify.com/signup/public/v1/account?validate=1&email=${encodedEmail}`,
      method: "GET",
      readTimeout: 5000,
      headers: buildBrowserJsonHeaders("https://spclient.wg.spotify.com/signup/public/v1/account")
    }),
    nativeRequest({
      url: "https://auth.services.adobe.com/signin/v2/users/accounts",
      method: "POST",
      readTimeout: 5000,
      headers: {
        ...buildBrowserJsonHeaders("https://auth.services.adobe.com/signin/v2/users/accounts"),
        "Content-Type": "application/json",
        "x-ims-clientid": "SunbreakWebUI1"
      },
      data: { username: norm.rawLower }
    }),
    nativeRequest({
      url: "https://sm-prod2.any.do/check_email",
      method: "POST",
      readTimeout: 5000,
      headers: {
        ...buildBrowserJsonHeaders("https://sm-prod2.any.do/check_email"),
        "Content-Type": "application/json"
      },
      data: { email: norm.rawLower }
    }),
    nativeRequest({
      url: "https://www.plurk.com/Users/isEmailFound",
      method: "POST",
      readTimeout: 5000,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": BROWSER_UA
      },
      data: `email=${encodedEmail}`
    }),
    nativeRequest({
      url: `https://account.mail.ru/api/v1/user/exists?email=${encodedEmail}`,
      method: "GET",
      readTimeout: 5000,
      headers: buildBrowserJsonHeaders("https://account.mail.ru/api/v1/user/exists")
    }),
    nativeRequest({
      url: "https://id.rambler.ru/jsonrpc",
      method: "POST",
      readTimeout: 5000,
      headers: {
        ...buildBrowserJsonHeaders("https://id.rambler.ru/jsonrpc"),
        "Content-Type": "application/json"
      },
      data: { method: "Rambler::Id::get_email_account_info", params: [{ email: norm.rawLower }], rpc: "2.0" }
    })
  ]);

  const mxAnswers = mxRes.status === "fulfilled" ? mxRes.value : [];
  const parsedMx = mxAnswers
    .map((ans) => {
      const parts = String(ans.data).trim().split(/\s+/);
      const priority = parts.length > 1 ? Number(parts[0]) || 10 : 10;
      const exchange = (parts.length > 1 ? parts[1] : parts[0]).replace(/\.$/, "");
      return { priority, exchange };
    })
    .sort((a, b) => a.priority - b.priority);

  const mxRecords = parsedMx.map((m) => `${m.exchange} (prio ${m.priority})`);
  const mxHosts = parsedMx.map((m) => m.exchange);

  const flatTxt = (txtRes.status === "fulfilled" ? txtRes.value : []).map((a) => String(a.data || "").replace(/^"|"$/g, ""));
  const flatDmarc = (dmarcRes.status === "fulfilled" ? dmarcRes.value : []).map((a) => String(a.data || "").replace(/^"|"$/g, ""));
  const flatMtaSts = (mtaStsRes.status === "fulfilled" ? mtaStsRes.value : []).map((a) => String(a.data || "").replace(/^"|"$/g, ""));
  const { spf, dmarc, dmarcPolicy } = parseSpfAndDmarc(flatTxt, flatDmarc);
  const hasMtaSts = flatMtaSts.some((r) => /v=STSv1/i.test(r));
  const provider = detectEmailProviderAdvanced(domain, mxHosts);

  const gravJson = gravatarRes.status === "fulfilled" && gravatarRes.value.status === 200 ? asJson<any>(gravatarRes.value.data) : null;
  const gravatar = gravJson?.entry?.length > 0 ? gravJson.entry[0] : null;
  const libravatarUrl = `https://seccdn.libravatar.org/avatar/${md5}?d=404&s=160`;
  const libravatarFound = libravatarRes.status === "fulfilled" && libravatarRes.value.status === 200;

  let breaches: string[] = [];
  let breachDetails: NonNullable<EmailIntelResult["breachDetails"]> = [];
  let riskScore: number | null = null;
  let riskLabel: string | null = null;

  const aData = analyticsRes.status === "fulfilled" && analyticsRes.value.status === 200 ? asJson<any>(analyticsRes.value.data) : null;
  if (aData) {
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

  const cData = checkEmailRes.status === "fulfilled" && checkEmailRes.value.status === 200 ? asJson<any>(checkEmailRes.value.data) : null;
  if (breaches.length === 0 && cData?.breaches) {
    breaches = Array.isArray(cData.breaches) ? cData.breaches.flat() : [];
  }

  let githubProfile: EmailIntelResult["githubProfile"] = null;
  const commitAuthors: { name: string; repo: string; date?: string }[] = [];
  const ghCommitsJson = githubCommitsRes.status === "fulfilled" && githubCommitsRes.value.status === 200 ? asJson<any>(githubCommitsRes.value.data) : null;
  if (Array.isArray(ghCommitsJson?.items)) {
    for (const item of ghCommitsJson.items.slice(0, 5)) {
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
  const ghJson = githubUsersRes.status === "fulfilled" && githubUsersRes.value.status === 200 ? asJson<any>(githubUsersRes.value.data) : null;
  if (ghJson?.items?.length > 0) {
    const gh = ghJson.items[0];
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

  let gitlabProfile: EmailIntelResult["gitlabProfile"] = null;
  const glList = gitlabRes.status === "fulfilled" && gitlabRes.value.status === 200 ? asJson<any[]>(gitlabRes.value.data) : null;
  if (Array.isArray(glList) && glList.length > 0) {
    const exactOrFirst = glList.find((u) => String(u?.username || "").toLowerCase() === norm.localPart) || glList[0];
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

  const pgpKeys: PgpKeyRecord[] = [];
  if (ubuntuPgpRes.status === "fulfilled" && ubuntuPgpRes.value.status === 200) {
    pgpKeys.push(...parsePksMachineReadable(asText(ubuntuPgpRes.value.data), "Ubuntu Keyserver"));
  }
  let protonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let protonKeyInfo: EmailIntelResult["protonKeyInfo"] = { found: false };
  if (protonPksRes.status === "fulfilled") {
    if (protonPksRes.value.status === 200) {
      const protonKeys = parsePksMachineReadable(asText(protonPksRes.value.data), "ProtonMail Keyserver");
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
    asText(openPgpRes.value.data).includes("BEGIN PGP PUBLIC KEY BLOCK");
  if (openPgpFound && pgpKeys.length === 0) {
    pgpKeys.push({
      source: "OpenPGP.org",
      keyId: "Verified VKS Key",
      fingerprint: "Tersedia di keys.openpgp.org",
      uids: [norm.rawLower],
      emailsFound: [norm.rawLower]
    });
  }

  let microsoftAuth: EmailIntelResult["microsoftAuth"] = { checked: false, exists: false };
  const msJson = msAuthRes.status === "fulfilled" && msAuthRes.value.status === 200 ? asJson<any>(msAuthRes.value.data) : null;
  if (msJson) {
    const ifExists = Number(msJson.IfExistsResult);
    const exists = ifExists === 0 || ifExists === 5 || ifExists === 6;
    const accountType: NonNullable<EmailIntelResult["microsoftAuth"]>["accountType"] =
      ifExists === 0
        ? msJson.EstsProperties?.UserTenantBranding
          ? "Managed/EntraID"
          : "Personal"
        : ifExists === 5 || ifExists === 6
        ? "Federated"
        : "Unknown";
    microsoftAuth = {
      checked: true,
      exists,
      accountType,
      federationBrand: msJson.Credentials?.FederationRedirectUrl ? "Federated IdP" : msJson.FederationBrandName || undefined
    };
  }

  let duolingoStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let duolingoProfile: EmailIntelResult["duolingoProfile"] = null;
  if (duolingoRes.status === "fulfilled") {
    if (duolingoRes.value.status === 200) {
      const dJson = asJson<any>(duolingoRes.value.data);
      if (Array.isArray(dJson?.users) && dJson.users.length > 0) {
        const u = dJson.users[0];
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

  let hudsonStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let infostealerIntel: EmailIntelResult["infostealerIntel"] = {
    checked: false,
    compromised: false,
    totalLogs: 0,
    logs: []
  };
  if (hudsonRes.status === "fulfilled") {
    if (hudsonRes.value.status === 200) {
      const hrJson = asJson<any>(hudsonRes.value.data);
      if (hrJson) {
        const parsedHr = parseHudsonRockEmailResponse(hrJson);
        infostealerIntel = { checked: true, ...parsedHr };
        hudsonStatus = parsedHr.compromised ? "found" : "not_found";
      }
    } else if (hudsonRes.value.status === 429) {
      hudsonStatus = "rate_limited";
    }
  } else {
    hudsonStatus = "error";
  }

  let emailRepStatus: "found" | "not_found" | "rate_limited" | "error" = "not_found";
  let emailRep: EmailIntelResult["emailRep"] = null;
  let emailRepSummary: string | undefined;
  if (emailRepRes.status === "fulfilled") {
    if (emailRepRes.value.status === 200) {
      const er = asJson<any>(emailRepRes.value.data);
      if (er?.reputation) {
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
      }
    } else if (emailRepRes.value.status === 429) {
      emailRepStatus = "rate_limited";
    }
  } else {
    emailRepStatus = "error";
  }

  const calIcs = googleCalRes.status === "fulfilled" && googleCalRes.value.status === 200 ? asText(googleCalRes.value.data) : null;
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

  const toSilentJsonRaw = (res: PromiseSettledResult<HttpResponse>) =>
    res.status === "fulfilled"
      ? { status: res.value.status, data: asJson(res.value.data) ?? res.value.data }
      : null;

  const extraSilentProbes = parseSilentAccountProbes({
    twitter: toSilentJsonRaw(twitterRes),
    spotify: toSilentJsonRaw(spotifySignupRes),
    adobe: toSilentJsonRaw(adobeRes),
    anydo: toSilentJsonRaw(anydoRes),
    plurk: plurkRes.status === "fulfilled" ? { status: plurkRes.value.status, data: plurkRes.value.data } : null,
    mailru: toSilentJsonRaw(mailruRes),
    rambler: toSilentJsonRaw(ramblerRes)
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

  return {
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
}

async function nativeProbeYouTubeChannel(localPart: string) {
  const cleaned = localPart.replace(/[^a-zA-Z0-9._-]/g, "");
  const stripped = cleaned.replace(/[._-]/g, "");
  const candidates = Array.from(new Set([cleaned, stripped].filter((s) => s.length >= 3))).slice(0, 2);
  for (const handle of candidates) {
    try {
      const resp = await nativeRequest({
        url: `https://www.youtube.com/@${encodeURIComponent(handle)}`,
        method: "GET",
        readTimeout: 7500,
        headers: {
          "User-Agent": BROWSER_UA,
          "Accept-Language": "en-US,en;q=0.9"
        }
      });
      const parsed = parseYouTubeChannelHtml(asText(resp.data), handle, resp.status);
      if (parsed.found) return parsed;
    } catch {
      // try next candidate
    }
  }
  return { checked: true, found: false };
}

async function nativeProbeGoogleMapsContrib(gaiaId: string) {
  try {
    const resp = await nativeRequest({
      url: `https://www.google.com/maps/contrib/${encodeURIComponent(gaiaId)}?hl=en`,
      method: "GET",
      readTimeout: 8000,
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "en-US,en;q=0.9",
        Cookie: "CONSENT=YES+cb.20210720-07-p0.en+FX+410; SOCS=CAISHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg"
      }
    });
    return parseGoogleMapsContribHtml(asText(resp.data), gaiaId, resp.status);
  } catch {
    return { checked: true, found: false, profileUrl: `https://www.google.com/maps/contrib/${gaiaId}` };
  }
}

async function nativeProbeBloggerProfile(gaiaId: string) {
  try {
    const resp = await nativeRequest({
      url: `https://www.blogger.com/profile/${encodeURIComponent(gaiaId)}`,
      method: "GET",
      readTimeout: 7000,
      headers: { "User-Agent": BROWSER_UA }
    });
    return parseBloggerProfileHtml(asText(resp.data), gaiaId, resp.status);
  } catch {
    return { checked: true, found: false, url: `https://www.blogger.com/profile/${gaiaId}` };
  }
}

export async function nativeResolveGoogleGaia(rawQuery: string): Promise<GoogleGaiaIntelResult> {
  const raw = rawQuery.trim();
  const isGaia = /^\d{18,23}$/.test(raw);
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  if (!isGaia && !isEmail) {
    throw new Error("Format tidak valid. Gunakan email atau GAIA ID numerik Google (18–23 digit).");
  }

  if (isGaia) {
    const [mapsContrib, blogger, wbPlusRes, wbMapsRes] = await Promise.all([
      nativeProbeGoogleMapsContrib(raw),
      nativeProbeBloggerProfile(raw),
      nativeRequest({
        url: `https://web.archive.org/cdx/search/cdx?url=plus.google.com/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
        method: "GET"
      }).catch(() => null),
      nativeRequest({
        url: `https://web.archive.org/cdx/search/cdx?url=google.com/maps/contrib/${encodeURIComponent(raw)}*&output=json&fl=timestamp,original&limit=10`,
        method: "GET"
      }).catch(() => null)
    ]);

    return buildGoogleEcosystemIntel({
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
          data: wbPlusRes && wbPlusRes.status === 200 ? asJson(wbPlusRes.data) : null
        },
        {
          label: "Wayback Google Maps Contributor",
          targetUrl: `https://www.google.com/maps/contrib/${raw}`,
          data: wbMapsRes && wbMapsRes.status === 200 ? asJson(wbMapsRes.data) : null
        }
      ]
    });
  }

  const norm = normalizeCanonicalEmail(raw);
  const [emailIntel, ytChannel] = await Promise.all([
    nativeGetEmailIntel(norm.rawLower),
    nativeProbeYouTubeChannel(norm.localPart)
  ]);

  const discoveredGaia = emailIntel.googleEcosystem?.gaiaId || null;
  let mapsContrib = null;
  let bloggerProfile = null;
  if (discoveredGaia) {
    [mapsContrib, bloggerProfile] = await Promise.all([
      nativeProbeGoogleMapsContrib(discoveredGaia),
      nativeProbeBloggerProfile(discoveredGaia)
    ]);
  }

  return buildGoogleEcosystemIntel({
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
  });
}

export async function nativeGeocodeLocation(q: string): Promise<{ displayName: string; lat: number; lon: number; type: string }[]> {
  const resp = await nativeRequest({
    url: `https://nominatim.openstreetmap.org/search?format=json&limit=3&q=${encodeURIComponent(q.trim())}`,
    method: "GET",
    headers: { "User-Agent": "JST-OSINT-Geospatial/1.0", Accept: "application/json" }
  });
  const list = asJson<any[]>(resp.data);
  if (!Array.isArray(list)) return [];
  return list
    .map((it) => ({
      displayName: String(it.display_name || q),
      lat: Number(it.lat),
      lon: Number(it.lon),
      type: String(it.type || "place")
    }))
    .filter((i) => Number.isFinite(i.lat) && Number.isFinite(i.lon));
}

export async function nativeRunTelegramForensics(rawQuery: string): Promise<TelegramForensicsResult> {
  const raw = rawQuery.trim();
  const parsed = classifyTelegramInput(raw);

  if (parsed.type === "bot_token" && parsed.botToken) {
    const base = `https://api.telegram.org/bot${parsed.botToken}`;
    const [meRes, whRes, updRes] = await Promise.allSettled([
      nativeRequest({ url: `${base}/getMe`, method: "GET" }),
      nativeRequest({ url: `${base}/getWebhookInfo`, method: "GET" }),
      nativeRequest({ url: `${base}/getUpdates?limit=25`, method: "GET" })
    ]);
    const meData = meRes.status === "fulfilled" ? asJson(meRes.value.data) : null;
    const whData = whRes.status === "fulfilled" ? asJson(whRes.value.data) : null;
    const updData = updRes.status === "fulfilled" ? asJson(updRes.value.data) : null;
    return buildTelegramBotInspectionResult(parsed.botToken, meData, whData, updData);
  }

  if (parsed.type === "numeric_id" && parsed.numericId) {
    return {
      query: parsed.numericId,
      inputType: "numeric_id",
      status: "found",
      numericIdAnalysis: estimateTelegramIdCreation(parsed.numericId)
    };
  }

  if (parsed.type === "invite_link" && parsed.inviteUrl) {
    const res = await nativeRequest({
      url: parsed.inviteUrl,
      method: "GET",
      headers: buildBrowserHtmlHeaders(parsed.inviteUrl)
    });
    const html = res.status === 200 ? asText(res.data) : "";
    const profile = html ? parseTelegramPublicHtml(html, parsed.inviteUrl, "invite_link") : null;
    return {
      query: parsed.inviteUrl,
      inputType: "invite_link",
      status: profile ? "found" : "not_found",
      publicProfile: profile,
      errorDetail: profile ? undefined : "Tautan undangan tidak valid atau kedaluwarsa."
    };
  }

  const handle = parsed.handle || "";
  if (!/^[A-Za-z0-9_]{3,36}$/.test(handle)) {
    throw new Error("Format username/handle Telegram tidak valid.");
  }
  const pageUrl = `https://t.me/${encodeURIComponent(handle)}`;
  const feedUrl = `https://t.me/s/${encodeURIComponent(handle)}`;
  const [pageRes, feedRes] = await Promise.allSettled([
    nativeRequest({ url: pageUrl, method: "GET", headers: buildBrowserHtmlHeaders(pageUrl) }),
    nativeRequest({ url: feedUrl, method: "GET", headers: buildBrowserHtmlHeaders(feedUrl) })
  ]);
  const html = pageRes.status === "fulfilled" && pageRes.value.status === 200 ? asText(pageRes.value.data) : "";
  const feedHtml = feedRes.status === "fulfilled" && feedRes.value.status === 200 ? asText(feedRes.value.data) : null;
  const publicProfile = html ? parseTelegramPublicHtml(html, pageUrl, "handle", feedHtml) : null;

  return {
    query: `@${handle}`,
    inputType: "handle",
    status: publicProfile ? "found" : "not_found",
    publicProfile,
    errorDetail: publicProfile ? undefined : `Handle @${handle} tidak ditemukan di halaman publik t.me.`
  };
}

export async function nativeRunDeepLifestyleProbe(rawQuery: string): Promise<DeepLifestyleProbeResult> {
  const raw = rawQuery.trim();
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
  const isMd5 = /^[a-fA-F0-9]{32}$/.test(raw);
  const isSha256 = /^[a-fA-F0-9]{64}$/.test(raw);
  const queryType: DeepLifestyleProbeResult["queryType"] = isEmail ? "email" : isMd5 || isSha256 ? "hash" : "username";

  const normalizedEmail = isEmail ? normalizeCanonicalEmail(raw).canonicalEmail : "";
  const cleanHandle = isEmail ? normalizedEmail.split("@")[0].replace(/[^A-Za-z0-9._-]/g, "") : raw.replace(/^@+/, "");

  const md5Hash = isMd5
    ? raw.toLowerCase()
    : CryptoJS.MD5(isEmail ? normalizedEmail : raw.toLowerCase()).toString();
  const sha256Hash = isSha256
    ? raw.toLowerCase()
    : CryptoJS.SHA256(isEmail ? normalizedEmail : raw.toLowerCase()).toString();

  const ghHeaders = buildPlatformApiHeaders("github", "android");
  const gravUrl = isSha256 ? `https://en.gravatar.com/${sha256Hash}.json` : `https://en.gravatar.com/${md5Hash}.json`;
  const spotifyUserUrl = `https://open.spotify.com/user/${encodeURIComponent(cleanHandle)}`;
  const spotifyOembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUserUrl)}`;
  const duoUrl = isEmail
    ? `https://www.duolingo.com/2017-06-30/users?email=${encodeURIComponent(normalizedEmail)}`
    : `https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(cleanHandle)}`;

  const [gravRes, spHtmlRes, spOembedRes, duoRes] = await Promise.allSettled([
    nativeRequest({ url: gravUrl, method: "GET" }),
    queryType !== "hash" && cleanHandle
      ? nativeRequest({ url: spotifyUserUrl, method: "GET", headers: buildBrowserHtmlHeaders(spotifyUserUrl) })
      : Promise.resolve({ status: 404, data: "" } as HttpResponse),
    queryType !== "hash" && cleanHandle
      ? nativeRequest({ url: spotifyOembedUrl, method: "GET" })
      : Promise.resolve({ status: 404, data: null } as HttpResponse),
    queryType !== "hash" && (isEmail || cleanHandle)
      ? nativeRequest({ url: duoUrl, method: "GET", headers: buildBrowserJsonHeaders(duoUrl) })
      : Promise.resolve({ status: 404, data: null } as HttpResponse)
  ]);

  let gravatar: DeepLifestyleProbeResult["gravatar"] = {
    status: "not_found",
    md5: md5Hash,
    sha256: sha256Hash,
    accounts: [],
    urls: []
  };
  if (gravRes.status === "fulfilled" && gravRes.value.status === 200) {
    const gj = asJson<any>(gravRes.value.data);
    if (gj?.entry?.length > 0) gravatar = parseGravatarProfileEntry(gj.entry[0], md5Hash, sha256Hash);
  }

  const spHtml = spHtmlRes.status === "fulfilled" ? asText(spHtmlRes.value.data) : null;
  const spStatus = spHtmlRes.status === "fulfilled" ? spHtmlRes.value.status : 500;
  const spOembed = spOembedRes.status === "fulfilled" && spOembedRes.value.status === 200 ? asJson(spOembedRes.value.data) : null;
  const spotify = parseSpotifyPublicProfile(spHtml, spStatus, spOembed, cleanHandle);
  if (spotify.status === "found" && spotify.playlists.length > 0) {
    const plSettled = await Promise.allSettled(
      spotify.playlists.slice(0, 4).map((pl) =>
        nativeRequest({ url: `https://open.spotify.com/oembed?url=${encodeURIComponent(pl.url)}`, method: "GET" })
      )
    );
    spotify.playlists = spotify.playlists.map((pl, idx) => {
      const r = plSettled[idx];
      if (r && r.status === "fulfilled" && r.value.status === 200) {
        const d = asJson<any>(r.value.data);
        if (d?.title) return { ...pl, title: String(d.title), thumbnailUrl: sanitizeHttpUrl(d.thumbnail_url) };
      }
      return pl;
    });
  }

  const duoStatus = duoRes.status === "fulfilled" ? duoRes.value.status : 500;
  const duoData = duoRes.status === "fulfilled" ? asJson(duoRes.value.data) : null;
  const duolingo =
    queryType === "hash" ? { status: "not_found" as const, courses: [] } : parseDuolingoUserJson(duoData, duoStatus);

  let githubLeaks: DeepLifestyleProbeResult["githubLeaks"] = {
    status: "not_found",
    uniqueEmails: [],
    commits: []
  };

  if (queryType === "email") {
    const [uRes, cRes] = await Promise.allSettled([
      nativeRequest({ url: `https://api.github.com/search/users?q=${encodeURIComponent(normalizedEmail)}+in:email`, method: "GET", headers: ghHeaders }),
      nativeRequest({
        url: `https://api.github.com/search/commits?q=author-email:${encodeURIComponent(normalizedEmail)}&per_page=12`,
        method: "GET",
        headers: { ...ghHeaders, Accept: "application/vnd.github.cloak-preview+json" }
      })
    ]);
    const uMatch = uRes.status === "fulfilled" && uRes.value.status === 200 ? asJson<any>(uRes.value.data)?.items?.[0] : null;
    const cItems = cRes.status === "fulfilled" && cRes.value.status === 200 ? asJson<any>(cRes.value.data)?.items || [] : [];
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
    if (uMatch || commits.length > 0) {
      githubLeaks = {
        status: "found",
        login: uMatch?.login ? String(uMatch.login) : undefined,
        avatarUrl: sanitizeHttpUrl(uMatch?.avatar_url),
        profileUrl: sanitizeHttpUrl(uMatch?.html_url),
        uniqueEmails: Array.from(new Set(commits.map((c) => c.authorEmail).filter(Boolean))),
        commits
      };
    }
  } else if (queryType === "username" && /^[A-Za-z0-9-]{1,39}$/.test(cleanHandle)) {
    const encUser = encodeURIComponent(cleanHandle);
    const [userRes, reposRes, eventsRes, keysRes, gpgRes] = await Promise.allSettled([
      nativeRequest({ url: `https://api.github.com/users/${encUser}`, method: "GET", headers: ghHeaders }),
      nativeRequest({ url: `https://api.github.com/users/${encUser}/repos?sort=pushed&per_page=8&type=owner`, method: "GET", headers: ghHeaders }),
      nativeRequest({ url: `https://api.github.com/users/${encUser}/events/public?per_page=40`, method: "GET", headers: ghHeaders }),
      nativeRequest({ url: `https://api.github.com/users/${encUser}/keys`, method: "GET", headers: ghHeaders }),
      nativeRequest({ url: `https://api.github.com/users/${encUser}/gpg_keys`, method: "GET", headers: ghHeaders })
    ]);
    const uStatus = userRes.status === "fulfilled" ? userRes.value.status : 500;
    const u = userRes.status === "fulfilled" ? asJson<any>(userRes.value.data) : null;
    if (uStatus === 403 || uStatus === 429) {
      githubLeaks = { status: "rate_limited", uniqueEmails: [], commits: [], note: "GitHub REST API rate limit." };
    } else if (uStatus === 200 && u?.login) {
      const commits: GitHubDeepCommitRecord[] = [];
      const seenKey = new Set<string>();
      const pushCommit = (c: GitHubDeepCommitRecord) => {
        const k = `${c.sha}:${c.authorEmail}`;
        if (!seenKey.has(k)) {
          seenKey.add(k);
          commits.push(c);
        }
      };
      const events = eventsRes.status === "fulfilled" ? asJson<any[]>(eventsRes.value.data) || [] : [];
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
      const repos = reposRes.status === "fulfilled" ? asJson<any[]>(reposRes.value.data) || [] : [];
      const ownRepos = repos.filter((r) => !r.fork && r.full_name).slice(0, 4);
      const rcList = await Promise.allSettled(
        ownRepos.map((r) => nativeRequest({ url: `https://api.github.com/repos/${r.full_name}/commits?per_page=10`, method: "GET", headers: ghHeaders }))
      );
      rcList.forEach((rc, idx) => {
        if (rc.status === "fulfilled" && rc.value.status === 200) {
          for (const item of extractGitHubCommitsList(String(ownRepos[idx].full_name), asJson(rc.value.data))) {
            pushCommit(item);
          }
        }
      });
      const sshArr = keysRes.status === "fulfilled" ? asJson<any[]>(keysRes.value.data) : null;
      const gpgArr = gpgRes.status === "fulfilled" ? asJson<any[]>(gpgRes.value.data) : null;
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
        sshKeysCount: Array.isArray(sshArr) ? sshArr.length : 0,
        gpgKeysCount: Array.isArray(gpgArr) ? gpgArr.length : 0,
        uniqueEmails: Array.from(new Set(commits.map((c) => c.authorEmail))),
        commits: commits.slice(0, 30)
      };
    }
  }

  return { query: raw, queryType, githubLeaks, gravatar, spotify, duolingo };
}

// ==================== 5. SOCIAL INTELLIGENCE ====================

export async function nativeGetSocialIntel(raw: string): Promise<SocialIntelResult> {
  const username = raw.trim().replace(/^@+/, "");
  const encoded = encodeURIComponent(username);
  const pacer = new HostPacer();
  const ghHeaders = buildPlatformApiHeaders("github", "android");
  const redditHeaders = buildPlatformApiHeaders("reddit", "android");

  const pacedNative = async (options: HttpOptions, minGapMs = 140, jitterMs = 160) => {
    await pacer.pace(options.url, minGapMs, jitterMs);
    return nativeRequest(options);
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
    pacedNative({ url: `https://api.github.com/users/${encoded}`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://api.github.com/users/${encoded}/repos?sort=updated&per_page=8`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://api.github.com/users/${encoded}/events/public?per_page=40`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://api.github.com/users/${encoded}/orgs`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://api.github.com/users/${encoded}/keys`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://api.github.com/users/${encoded}/gpg_keys`, method: "GET", headers: ghHeaders }, 90, 110),
    pacedNative({ url: `https://github.com/${encoded}`, method: "GET", headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}`) }, 120, 140),
    pacedNative({ url: `https://github.com/${encoded}.atom`, method: "GET", headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.atom`) }, 120, 140),
    pacedNative({ url: `https://github.com/${encoded}.keys`, method: "GET", headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.keys`) }, 120, 140),
    pacedNative({ url: `https://github.com/${encoded}.gpg`, method: "GET", headers: buildBrowserHtmlHeaders(`https://github.com/${encoded}.gpg`) }, 120, 140),
    pacedNative({ url: `https://www.reddit.com/user/${encoded}/about.json`, method: "GET", headers: redditHeaders }, 260, 220),
    pacedNative({ url: `https://www.reddit.com/user/${encoded}/comments.json?limit=25`, method: "GET", headers: redditHeaders }, 260, 220),
    pacedNative({ url: `https://www.reddit.com/user/${encoded}/submitted.json?limit=15`, method: "GET", headers: redditHeaders }, 260, 220),
    nativeRequest({ url: `https://hacker-news.firebaseio.com/v0/user/${encoded}.json`, method: "GET" }),
    nativeRequest({ url: `https://t.me/${encoded}`, method: "GET", headers: buildBrowserHtmlHeaders(`https://t.me/${encoded}`) }),
    nativeRequest({ url: `https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`, method: "GET", headers: buildBrowserJsonHeaders(`https://keybase.io/_/api/1.0/user/lookup.json?username=${encoded}`) }),
    nativeRequest({ url: `https://gitlab.com/api/v4/users?username=${encoded}`, method: "GET", headers: buildBrowserJsonHeaders(`https://gitlab.com/api/v4/users?username=${encoded}`) }),
    pacedNative({ url: `https://dev.to/api/users/by_username?url=${encoded}`, method: "GET", headers: buildBrowserJsonHeaders(`https://dev.to/api/users/by_username?url=${encoded}`) }, 150, 140),
    pacedNative({ url: `https://dev.to/api/articles?username=${encoded}&per_page=5`, method: "GET", headers: buildBrowserJsonHeaders(`https://dev.to/api/articles?username=${encoded}&per_page=5`) }, 150, 140),
    nativeRequest({ url: `https://linktr.ee/${encoded}`, method: "GET", headers: buildBrowserHtmlHeaders(`https://linktr.ee/${encoded}`) }),
    nativeRequest({ url: `https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`, method: "GET", headers: buildBrowserJsonHeaders(`https://mastodon.social/api/v1/accounts/lookup?acct=${encoded}`) }),
    pacedNative({
      url: `https://web.archive.org/cdx/search/cdx?url=instagram.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      method: "GET"
    }, 260, 220),
    pacedNative({
      url: `https://web.archive.org/cdx/search/cdx?url=x.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      method: "GET"
    }, 260, 220),
    pacedNative({
      url: `https://web.archive.org/cdx/search/cdx?url=github.com/${encoded}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=10`,
      method: "GET"
    }, 260, 220)
  ]);

  const ghStatus = ghUserRes.status === "fulfilled" ? ghUserRes.value.status : undefined;
  const rdStatus = redditAboutRes.status === "fulfilled" ? redditAboutRes.value.status : undefined;

  return buildDeepSocialIntel({
    username,
    ghUser: ghStatus === 200 ? asJson((ghUserRes as PromiseFulfilledResult<HttpResponse>).value.data) : null,
    ghUserStatus: ghStatus,
    ghRepos: ghReposRes.status === "fulfilled" && ghReposRes.value.status === 200 ? asJson(ghReposRes.value.data) : null,
    ghEvents: ghEventsRes.status === "fulfilled" && ghEventsRes.value.status === 200 ? asJson(ghEventsRes.value.data) : null,
    ghOrgs: ghOrgsRes.status === "fulfilled" && ghOrgsRes.value.status === 200 ? asJson(ghOrgsRes.value.data) : null,
    ghSshKeys: ghKeysRes.status === "fulfilled" && ghKeysRes.value.status === 200 ? asJson(ghKeysRes.value.data) : null,
    ghGpgKeys: ghGpgRes.status === "fulfilled" && ghGpgRes.value.status === 200 ? asJson(ghGpgRes.value.data) : null,
    ghHtml: ghHtmlRes.status === "fulfilled" ? asText(ghHtmlRes.value.data) : null,
    ghHtmlStatus: ghHtmlRes.status === "fulfilled" ? ghHtmlRes.value.status : undefined,
    ghAtomXml: ghAtomRes.status === "fulfilled" && ghAtomRes.value.status === 200 ? asText(ghAtomRes.value.data) : null,
    ghRawKeys: ghRawKeysRes.status === "fulfilled" && ghRawKeysRes.value.status === 200 ? asText(ghRawKeysRes.value.data) : null,
    ghRawGpg: ghRawGpgRes.status === "fulfilled" && ghRawGpgRes.value.status === 200 ? asText(ghRawGpgRes.value.data) : null,
    redditAbout: rdStatus === 200 ? asJson((redditAboutRes as PromiseFulfilledResult<HttpResponse>).value.data) : null,
    redditStatus: rdStatus,
    redditComments: redditCommentsRes.status === "fulfilled" && redditCommentsRes.value.status === 200 ? asJson(redditCommentsRes.value.data) : null,
    redditSubmitted: redditSubmittedRes.status === "fulfilled" && redditSubmittedRes.value.status === 200 ? asJson(redditSubmittedRes.value.data) : null,
    hnUser: hnRes.status === "fulfilled" && hnRes.value.status === 200 ? asJson(hnRes.value.data) : null,
    telegramHtml: tgRes.status === "fulfilled" && tgRes.value.status === 200 ? asText(tgRes.value.data) : null,
    keybaseJson: keybaseRes.status === "fulfilled" && keybaseRes.value.status === 200 ? asJson(keybaseRes.value.data) : null,
    gitlabJson: gitlabRes.status === "fulfilled" && gitlabRes.value.status === 200 ? asJson(gitlabRes.value.data) : null,
    devtoUser: devtoUserRes.status === "fulfilled" && devtoUserRes.value.status === 200 ? asJson(devtoUserRes.value.data) : null,
    devtoArticles: devtoArticlesRes.status === "fulfilled" && devtoArticlesRes.value.status === 200 ? asJson(devtoArticlesRes.value.data) : null,
    linktreeHtml: linktreeRes.status === "fulfilled" && linktreeRes.value.status === 200 ? asText(linktreeRes.value.data) : null,
    mastodonJson: mastodonRes.status === "fulfilled" && mastodonRes.value.status === 200 ? asJson(mastodonRes.value.data) : null,
    waybackResponses: [
      {
        platform: "Instagram",
        targetUrl: `https://instagram.com/${encoded}`,
        data: wbIgRes.status === "fulfilled" && wbIgRes.value.status === 200 ? asJson(wbIgRes.value.data) : null
      },
      {
        platform: "X / Twitter",
        targetUrl: `https://x.com/${encoded}`,
        data: wbXRes.status === "fulfilled" && wbXRes.value.status === 200 ? asJson(wbXRes.value.data) : null
      },
      {
        platform: "GitHub",
        targetUrl: `https://github.com/${encoded}`,
        data: wbGhRes.status === "fulfilled" && wbGhRes.value.status === 200 ? asJson(wbGhRes.value.data) : null
      }
    ]
  });
}

// ==================== 6. DOMAIN RECON (DORKER) ====================

export async function nativeRunDomainRecon(rawDomain: string): Promise<DomainReconResult> {
  const domain = sanitizeDomain(rawDomain);
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) {
    throw new Error("Target bukan format domain valid.");
  }

  const resolvedIp = await resolvePublicDomainDoh(domain);
  if (!resolvedIp) {
    throw new Error("Domain tidak dapat diresolusi atau mengarah ke alamat privat.");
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
        const resp = await nativeRequest({
          url: `https://${domain}${p.path}`,
          method: "GET",
          headers: { "User-Agent": BROWSER_UA }
        });
        const bodyStr = asText(resp.data);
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

  return { domain, resolvedIp, probes: probeResults };
}

// ==================== 7. NIK REGION LOOKUP ====================

export async function nativeGetNikRegion(prov: string, city: string, dist: string): Promise<NikRegionResult> {
  if (!/^\d{2}$/.test(prov) || !/^\d{2}$/.test(city) || !/^\d{2}$/.test(dist)) {
    throw new Error("Format kode wilayah NIK tidak valid.");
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

  // 0. Instant Offline Kemendagri Database Lookup
  const offlineWilayah = await loadKemendagriDataset().catch(() => null);
  if (offlineWilayah) {
    if (offlineWilayah.p?.[prov]) provName = offlineWilayah.p[prov];
    if (offlineWilayah.r?.[kemendagriCity]) cityName = offlineWilayah.r[kemendagriCity];
    if (offlineWilayah.d?.[kemendagriDist]) {
      distName = offlineWilayah.d[kemendagriDist];
      villages = offlineWilayah.v?.[kemendagriDist] || [];
      source = "kemendagri-offline";
    }
  }

  if (!provName || !cityName || !distName) {
    try {
      const [pRes, rRes, dRes] = await Promise.allSettled([
        nativeRequest({ url: "https://wilayah.id/api/provinces.json", method: "GET" }),
        nativeRequest({ url: `https://wilayah.id/api/regencies/${prov}.json`, method: "GET" }),
        nativeRequest({ url: `https://wilayah.id/api/districts/${kemendagriCity}.json`, method: "GET" })
      ]);

      if (!provName && pRes.status === "fulfilled" && pRes.value.status === 200) {
        const list = asJson<{ data?: any[] }>(pRes.value.data)?.data;
        const found = Array.isArray(list) ? list.find((p) => p.code === prov) : null;
        if (found?.name) provName = found.name;
      }
      if (!cityName && rRes.status === "fulfilled" && rRes.value.status === 200) {
        const list = asJson<{ data?: any[] }>(rRes.value.data)?.data;
        const found = Array.isArray(list) ? list.find((r) => r.code === kemendagriCity) : null;
        if (found?.name) cityName = found.name;
      }
      if (!distName && dRes.status === "fulfilled" && dRes.value.status === 200) {
        const list = asJson<{ data?: any[] }>(dRes.value.data)?.data;
        const found = Array.isArray(list) ? list.find((d) => d.code === kemendagriDist) : null;
        if (found?.name) {
          distName = found.name;
          source = "kemendagri";
        }
      }
    } catch {
      // fallback below
    }
  }

  if (!cityName || !distName) {
    try {
      const [eReg, eDist] = await Promise.allSettled([
        nativeRequest({ url: `https://www.emsifa.com/api-wilayah-indonesia/api/regencies/${prov}.json`, method: "GET" }),
        nativeRequest({ url: `https://www.emsifa.com/api-wilayah-indonesia/api/districts/${bpsCity}.json`, method: "GET" })
      ]);

      if (!cityName && eReg.status === "fulfilled" && eReg.value.status === 200) {
        const list = asJson<any[]>(eReg.value.data);
        const found = Array.isArray(list) ? list.find((r) => r.id === bpsCity) : null;
        if (found?.name) cityName = found.name;
      }
      if (!distName && eDist.status === "fulfilled" && eDist.value.status === 200) {
        const list = asJson<any[]>(eDist.value.data);
        if (Array.isArray(list)) {
          const found =
            list.find((d) => d.id === bpsDistPrefix || String(d.id).startsWith(bpsDistPrefix)) ||
            list[parseInt(dist, 10) - 1];
          if (found?.name) {
            distName = found.name;
            source = source === "kemendagri" || source === "kemendagri-offline" ? source : "emsifa";
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return { provCode: prov, cityCode: city, distCode: dist, provName, cityName, distName, villages, source };
}

// ==================== 8. URL & PHISHING INSPECTOR ====================

export async function nativeInspectUrl(rawInput: string): Promise<UrlInspectResult> {
  const cleaned = rawInput.trim();
  if (!cleaned) throw new Error("URL target wajib diisi.");

  const withScheme = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  const safeInitial = sanitizeHttpUrl(withScheme);
  if (!safeInitial) throw new Error("Format URL tidak valid. Gunakan protokol HTTP atau HTTPS.");

  const initialParsed = new URL(safeInitial);
  if (initialParsed.username || initialParsed.password) {
    throw new Error("URL mengandung kredensial tersemat (@) yang tidak diizinkan.");
  }

  const hops: UrlInspectResult["hops"] = [];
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
    if (isIpLiteral(parsed.hostname)) {
      if (isPrivateOrReservedIp(parsed.hostname)) {
        blockedReason = "Target mengarah ke alamat IP internal/privat (SSRF diblokir).";
        break;
      }
      resolvedIp = parsed.hostname;
    } else {
      resolvedIp = await resolvePublicDomainDoh(parsed.hostname);
      if (!resolvedIp) {
        blockedReason = `Domain ${parsed.hostname} tidak dapat diresolusi atau mengarah ke IP privat.`;
        break;
      }
    }

    try {
      const response = await nativeRequest({
        url: currentUrl,
        method: "GET",
        disableRedirects: true,
        responseType: "text",
        headers: { "User-Agent": BROWSER_UA }
      });

      const locationRaw = getHeader(response.headers, "location");
      hops.push({
        step,
        url: currentUrl,
        host: parsed.hostname,
        resolvedIp,
        status: response.status,
        server: getHeader(response.headers, "server"),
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

      const contentType = (getHeader(response.headers, "content-type") || "").toLowerCase();
      if (contentType.includes("text/html") || typeof response.data === "string") {
        const html = asText(response.data).slice(0, 250_000);
        const titleMatch = html.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
        if (titleMatch?.[1]) finalHtmlTitle = decodeHtmlEntities(titleMatch[1]);

        const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,250})["']/i);
        if (descMatch?.[1]) finalMetaDesc = decodeHtmlEntities(descMatch[1]);

        const forms = html.match(/<form\b/gi);
        formCount = forms ? forms.length : 0;
        hasPasswordForm = /<input[^>]+type=["']?password["']?/i.test(html);

        const scriptMatches = Array.from(html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi));
        const extSet = new Set<string>();
        for (const m of scriptMatches) {
          try {
            const sUrl = new URL(m[1], currentUrl);
            if (sUrl.hostname !== parsed.hostname) extSet.add(sUrl.hostname);
          } catch {
            // ignore
          }
        }
        externalScripts = Array.from(extSet).slice(0, 12);
      }
      break;
    } catch {
      blockedReason = "Gagal menghubungi host target (timeout atau TLS ditolak).";
      break;
    }
  }

  if (hops.length === 0 && blockedReason) {
    throw new Error(blockedReason);
  }

  const finalHop = hops[hops.length - 1];
  const finalParsed = new URL(finalHop ? finalHop.url : currentUrl);
  const finalHost = finalParsed.hostname.toLowerCase();

  let tlsInfo: UrlInspectResult["tls"] = null;
  if (finalParsed.protocol === "https:" && !isIpLiteral(finalHost)) {
    try {
      const crt = await nativeRequest({
        url: `https://crt.sh/?q=${encodeURIComponent(finalHost)}&output=json`,
        method: "GET",
        headers: { Accept: "application/json" }
      });
      const list = asJson<any[]>(crt.data);
      const latest = Array.isArray(list)
        ? [...list]
            .filter((e) => e?.not_after)
            .sort((a, b) => new Date(b.not_after).getTime() - new Date(a.not_after).getTime())[0] || list[0]
        : null;
      if (latest) {
        const validToDate = latest.not_after ? new Date(latest.not_after) : null;
        const daysRemaining =
          validToDate && !Number.isNaN(validToDate.getTime())
            ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
            : null;
        tlsInfo = {
          issuer: String(latest.issuer_name || "Trusted CA"),
          subject: String(latest.common_name || finalHost),
          validFrom: latest.not_before || null,
          validTo: latest.not_after || null,
          daysRemaining,
          authorized: daysRemaining !== null ? daysRemaining >= 0 : true
        };
      }
    } catch {
      // ignore CT failure
    }
  }

  const findings: UrlInspectResult["findings"] = [];
  let riskScore = 0;

  if (finalParsed.protocol !== "https:") {
    riskScore += 20;
    findings.push({ severity: "SEDANG", label: "Koneksi Tanpa HTTPS", detail: "Tujuan akhir menggunakan HTTP tanpa enkripsi TLS." });
  } else if (tlsInfo && typeof tlsInfo.daysRemaining === "number" && tlsInfo.daysRemaining < 0) {
    riskScore += 25;
    findings.push({
      severity: "TINGGI",
      label: "Sertifikat SSL Kedaluwarsa",
      detail: `Sertifikat kedaluwarsa sejak ${Math.abs(tlsInfo.daysRemaining)} hari lalu.`
    });
  }

  if (isIpLiteral(finalHost)) {
    riskScore += 35;
    findings.push({ severity: "TINGGI", label: "Hostname Berupa Alamat IP", detail: "Tautan mengarah langsung ke alamat IP tanpa domain resmi." });
  }

  if (finalHost.includes("xn--") || /[^\x00-\x7F]/.test(finalHost)) {
    riskScore += 30;
    findings.push({
      severity: "TINGGI",
      label: "Indikasi IDN Homograph / Punycode",
      detail: "Domain memakai karakter non-ASCII atau punycode (xn--) yang kerap dipakai untuk meniru domain asli."
    });
  }

  if ((finalHost.match(/\./g) || []).length >= 4) {
    riskScore += 15;
    findings.push({ severity: "SEDANG", label: "Subdomain Berlebihan", detail: "Struktur hostname memiliki 5+ level subdomain." });
  }

  if ([".tk", ".ml", ".ga", ".cf", ".gq", ".zip", ".mov", ".top", ".click", ".xyz"].some((tld) => finalHost.endsWith(tld))) {
    riskScore += 15;
    findings.push({ severity: "SEDANG", label: "TLD Sering Disalahgunakan", detail: "Ekstensi domain kerap dipakai pada kampanye phishing." });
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
    apple: ["apple.com", "icloud.com"],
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
        detail: `Hostname menyebut "${brand}" namun bukan milik domain resmi (${allowed.join(", ")}).`
      });
      break;
    }
  }

  if (hops.length >= 3) {
    riskScore += 10;
    findings.push({ severity: "RENDAH", label: "Rantai Redirect Panjang", detail: `URL melewati ${hops.length} lompatan.` });
  }

  if (hasPasswordForm && finalParsed.protocol !== "https:") {
    riskScore += 30;
    findings.push({ severity: "TINGGI", label: "Form Password Tanpa Enkripsi", detail: "Halaman meminta password di atas HTTP." });
  } else if (hasPasswordForm && riskScore >= 20) {
    riskScore += 15;
    findings.push({ severity: "SEDANG", label: "Form Login pada Domain Berisiko", detail: "Verifikasi keaslian domain sebelum login." });
  }

  const threatDb = await loadUrlIntelDb().catch(() => null);
  const threatIntel = analyzeUrlWithThreatDb(
    finalHost,
    hops.map((h) => h.host),
    externalScripts,
    threatDb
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

  return {
    inputUrl: safeInitial,
    finalUrl: finalHop?.url || currentUrl,
    finalHost,
    registrableDomain: threatIntel.registrableDomain,
    resolvedIp: finalHop?.resolvedIp || null,
    redirectCount: Math.max(0, hops.length - 1),
    hops,
    tls: tlsInfo,
    page: { title: finalHtmlTitle, description: finalMetaDesc, formCount, hasPasswordForm, externalScripts },
    riskScore: clampedScore,
    riskLevel,
    findings,
    blockedReason
  };
}

// ==================== 9. CRYPTO WALLET TRACER ====================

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

export async function nativeTraceCryptoWallet(rawAddress: string, requestedChain = "auto"): Promise<CryptoWalletResult> {
  const address = rawAddress.trim();
  if (!address) throw new Error("Alamat wallet wajib diisi.");

  const isBtc = /^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[ac-hj-np-z02-9]{11,71}$/.test(address);
  const isEth = /^0x[a-fA-F0-9]{40}$/.test(address);
  const isTrx = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address);
  const isSol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && !isBtc && !isEth && !isTrx;

  let chain = requestedChain.toLowerCase();
  if (chain === "auto") {
    if (isBtc) chain = "btc";
    else if (isEth) chain = "eth";
    else if (isTrx) chain = "trx";
    else if (isSol) chain = "sol";
    else throw new Error("Format alamat wallet tidak dikenali (mendukung BTC, ETH, TRX, SOL).");
  }

  if (chain === "btc") {
    if (!isBtc) throw new Error("Format alamat Bitcoin tidak valid.");
    const [infoRes, txsRes] = await Promise.all([
      nativeRequest({ url: `https://blockstream.info/api/address/${encodeURIComponent(address)}`, method: "GET" }),
      nativeRequest({ url: `https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`, method: "GET" })
    ]);
    const info = asJson<any>(infoRes.data) || {};
    const stats = info.chain_stats || {};
    const mempool = info.mempool_stats || {};
    const funded = BigInt(stats.funded_txo_sum || 0) + BigInt(mempool.funded_txo_sum || 0);
    const spent = BigInt(stats.spent_txo_sum || 0) + BigInt(mempool.spent_txo_sum || 0);
    const rawTxs = asJson<any[]>(txsRes.data);
    const txs = Array.isArray(rawTxs)
      ? rawTxs.slice(0, 10).map((tx: any) => {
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

    return {
      chain: "BTC",
      network: "Bitcoin Mainnet",
      address,
      walletType: address.startsWith("bc1") ? "SegWit (Bech32)" : address.startsWith("3") ? "P2SH Multisig/SegWit" : "Legacy (P2PKH)",
      balance: `${formatUnits((funded - spent).toString(), 8, 8)} BTC`,
      totalReceived: `${formatUnits(funded.toString(), 8, 8)} BTC`,
      totalSent: `${formatUnits(spent.toString(), 8, 8)} BTC`,
      txCount: Number(stats.tx_count || 0) + Number(mempool.tx_count || 0),
      tokens: [],
      recentTxs: txs,
      explorerUrl: `https://blockstream.info/address/${address}`
    };
  }

  if (chain === "eth") {
    if (!isEth) throw new Error("Format alamat Ethereum (0x...) tidak valid.");
    const [bsInfo, bsTxs, rpcBal] = await Promise.allSettled([
      nativeRequest({ url: `https://eth.blockscout.com/api/v2/addresses/${address}`, method: "GET" }),
      nativeRequest({ url: `https://eth.blockscout.com/api/v2/addresses/${address}/transactions`, method: "GET" }),
      nativeRequest({
        url: "https://ethereum-rpc.publicnode.com",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] }
      })
    ]);

    const bsData = bsInfo.status === "fulfilled" && bsInfo.value.status === 200 ? asJson<any>(bsInfo.value.data) : null;
    const rpcHex = rpcBal.status === "fulfilled" && rpcBal.value.status === 200 ? asJson<any>(rpcBal.value.data)?.result : null;
    if (!bsData && !rpcHex) throw new Error("Node Ethereum gagal merespons.");

    const rawWei = bsData?.coin_balance || (rpcHex ? BigInt(rpcHex).toString() : "0");
    const txItemsRaw = bsTxs.status === "fulfilled" && bsTxs.value.status === 200 ? asJson<any>(bsTxs.value.data)?.items : [];
    const recentTxs = Array.isArray(txItemsRaw)
      ? txItemsRaw.slice(0, 10).map((tx: any) => ({
          hash: tx.hash,
          timestamp: tx.timestamp || null,
          confirmed: tx.status === "ok" || tx.result === "success",
          direction: tx.to?.hash?.toLowerCase() === address.toLowerCase() ? "IN" : "OUT",
          amount: `${formatUnits(String(tx.value || "0"), 18, 6)} ETH`,
          explorerUrl: `https://etherscan.io/tx/${tx.hash}`
        }))
      : [];

    return {
      chain: "ETH",
      network: "Ethereum Mainnet",
      address,
      walletType: bsData?.is_contract ? `Smart Contract${bsData?.name ? ` (${bsData.name})` : ""}` : "EOA (User Wallet)",
      ensName: bsData?.ens_domain_name || null,
      balance: `${formatUnits(String(rawWei), 18, 6)} ETH`,
      totalReceived: null,
      totalSent: null,
      txCount: Number(bsData?.transactions_count || recentTxs.length || 0),
      tokens: [],
      recentTxs,
      explorerUrl: `https://etherscan.io/address/${address}`
    };
  }

  if (chain === "trx") {
    if (!isTrx) throw new Error("Format alamat TRON (T...) tidak valid.");
    const [accRes, txRes] = await Promise.allSettled([
      nativeRequest({ url: `https://apilist.tronscanapi.com/api/accountv2?address=${encodeURIComponent(address)}`, method: "GET" }),
      nativeRequest({
        url: `https://apilist.tronscanapi.com/api/transaction?sort=-timestamp&count=true&limit=10&start=0&address=${encodeURIComponent(address)}`,
        method: "GET"
      })
    ]);
    if (accRes.status !== "fulfilled" || accRes.value.status !== 200) {
      throw new Error("API Tronscan sedang sibuk/tidak merespons.");
    }
    const acc = asJson<any>(accRes.value.data) || {};
    const txJson = txRes.status === "fulfilled" && txRes.value.status === 200 ? asJson<any>(txRes.value.data) : null;
    const tokens = Array.isArray(acc.trc20token_balances)
      ? acc.trc20token_balances.slice(0, 8).map((t: any) => ({
          symbol: t.tokenAbbr || "TOKEN",
          name: t.tokenName || "TRC20",
          balance: formatUnits(String(t.balance || "0"), Number(t.tokenDecimal || 6), 4)
        }))
      : [];
    const recentTxs = Array.isArray(txJson?.data)
      ? txJson.data.slice(0, 10).map((tx: any) => ({
          hash: tx.hash,
          timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : null,
          confirmed: Boolean(tx.confirmed),
          direction: tx.toAddress === address ? "IN" : "OUT",
          amount: `${formatUnits(String(tx.amount || "0"), 6, 4)} ${tx.tokenInfo?.tokenAbbr || "TRX"}`,
          explorerUrl: `https://tronscan.org/#/transaction/${tx.hash}`
        }))
      : [];

    return {
      chain: "TRX",
      network: "TRON Mainnet (TRC-20)",
      address,
      walletType: acc.accountType === 2 ? "Smart Contract" : "TRON Account",
      balance: `${formatUnits(String(acc.balance || 0), 6, 4)} TRX`,
      totalReceived: null,
      totalSent: null,
      txCount: Number(acc.totalTransactionCount ?? txJson?.total ?? recentTxs.length),
      tokens,
      recentTxs,
      explorerUrl: `https://tronscan.org/#/address/${address}`
    };
  }

  if (chain === "sol") {
    if (!isSol) throw new Error("Format alamat Solana tidak valid.");
    const [balRes, sigRes, accRes] = await Promise.all([
      nativeRequest({
        url: "https://api.mainnet-beta.solana.com",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { jsonrpc: "2.0", id: 1, method: "getBalance", params: [address] }
      }),
      nativeRequest({
        url: "https://api.mainnet-beta.solana.com",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { jsonrpc: "2.0", id: 2, method: "getSignaturesForAddress", params: [address, { limit: 10 }] }
      }),
      nativeRequest({
        url: "https://api.mainnet-beta.solana.com",
        method: "POST",
        headers: { "Content-Type": "application/json" },
        data: { jsonrpc: "2.0", id: 3, method: "getAccountInfo", params: [address, { encoding: "base64" }] }
      })
    ]);

    const lamports = asJson<any>(balRes.data)?.result?.value ?? 0;
    const isExec = Boolean(asJson<any>(accRes.data)?.result?.value?.executable);
    const sigList = asJson<any>(sigRes.data)?.result;
    const txs = Array.isArray(sigList)
      ? sigList.map((s: any) => ({
          hash: s.signature,
          timestamp: s.blockTime ? new Date(s.blockTime * 1000).toISOString() : null,
          confirmed: s.err === null,
          direction: "TX",
          amount: s.err ? "FAILED" : "SUCCESS",
          explorerUrl: `https://solscan.io/tx/${s.signature}`
        }))
      : [];

    return {
      chain: "SOL",
      network: "Solana Mainnet-Beta",
      address,
      walletType: isExec ? "Program / Smart Contract" : "Solana Wallet",
      balance: `${formatUnits(String(lamports), 9, 6)} SOL`,
      totalReceived: null,
      totalSent: null,
      txCount: txs.length,
      tokens: [],
      recentTxs: txs,
      explorerUrl: `https://solscan.io/account/${address}`
    };
  }

  throw new Error("Jaringan blockchain tidak didukung.");
}

// ==================== 10. HIBP K-ANONYMITY RANGE ====================

export async function nativeFetchPwnedRange(rawPrefix: string): Promise<PwnedRangeResult> {
  const prefix = rawPrefix.trim().toUpperCase();
  if (!/^[A-F0-9]{5}$/.test(prefix)) {
    throw new Error("Prefix SHA-1 harus tepat 5 karakter hex.");
  }

  const res = await nativeRequest({
    url: `https://api.pwnedpasswords.com/range/${prefix}`,
    method: "GET",
    responseType: "text",
    headers: {
      "Add-Padding": "true",
      "User-Agent": "JST-OSINT-APK"
    }
  });

  if (res.status !== 200) {
    throw new Error("Gagal menghubungi database Pwned Passwords.");
  }

  return { prefix, rangeText: asText(res.data) };
}

// ==================== 11. BURNER EMAIL (MAIL.TM + MAIL.GW + GUERRILLAMAIL NATIVE) ====================

const NATIVE_MAIL_BASES: Record<"mail.tm" | "mail.gw", string> = {
  "mail.tm": "https://api.mail.tm",
  "mail.gw": "https://api.mail.gw"
};
const NATIVE_GUERRILLA_BASE = "https://api.guerrillamail.com/ajax.php";

type NativeResolvedProvider =
  | { provider: "mail.tm" | "mail.gw"; baseUrl: string }
  | { provider: "guerrillamail"; baseUrl: string };

function resolveNativeMailProvider(provider?: BurnerProvider): NativeResolvedProvider {
  if (provider === "guerrillamail") {
    return { provider: "guerrillamail", baseUrl: NATIVE_GUERRILLA_BASE };
  }
  if (provider === "mail.gw") {
    return { provider: "mail.gw", baseUrl: NATIVE_MAIL_BASES["mail.gw"] };
  }
  return { provider: "mail.tm", baseUrl: NATIVE_MAIL_BASES["mail.tm"] };
}

function buildNativeMailLoginCandidates(rawAddress: string, canonicalAddress?: string): string[] {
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
    pushUnique(`${local.replace(/\./g, "")}@${domain}`);
  }
  return candidates;
}

function stripHtmlPlain(rawHtml: unknown): string {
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

function extractCodes(subject: string, text: string): string[] {
  const matches: string[] = `${subject}\n${text}`.match(/\b\d{4,8}\b/g) || [];
  const filtered = matches.filter((m) => !(m.length === 4 && (m.startsWith("19") || m.startsWith("20"))));
  return Array.from(new Set(filtered)).slice(0, 6);
}

async function nativeFetchDomainsFromProvider(provider: "mail.tm" | "mail.gw"): Promise<BurnerDomain[]> {
  const res = await nativeRequest({
    url: `${NATIVE_MAIL_BASES[provider]}/domains`,
    method: "GET",
    connectTimeout: 7000,
    readTimeout: 8000,
    headers: { Accept: "application/json" }
  });
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status} from ${provider}`);
  }
  const json = asJson<any>(res.data);
  const list = json?.["hydra:member"] ?? (Array.isArray(json) ? json : []);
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

export async function nativeGetBurnerDomains(): Promise<BurnerDomain[]> {
  const settled = await Promise.allSettled([
    nativeFetchDomainsFromProvider("mail.tm"),
    nativeFetchDomainsFromProvider("mail.gw")
  ]);
  const combined: BurnerDomain[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && Array.isArray(r.value)) {
      combined.push(...r.value);
    }
  }
  combined.push(
    { id: "guerrillamail:guerrillamailblock.com", domain: "guerrillamailblock.com", isActive: true, provider: "guerrillamail" },
    { id: "guerrillamail:sharklasers.com", domain: "sharklasers.com", isActive: true, provider: "guerrillamail" }
  );
  return combined;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestNativeBurnerToken(
  baseUrl: string,
  candidates: string[],
  password: string
): Promise<{ token: string; id: string; loginAddress: string }> {
  const retryDelays = [350, 750, 1400];
  let lastStatus = 0;
  let lastDetail = "";

  for (let attempt = 0; attempt < retryDelays.length; attempt++) {
    if (retryDelays[attempt] > 0) {
      await sleepMs(retryDelays[attempt]);
    }
    for (const candidateAddr of candidates) {
      try {
        const tokenRes = await nativeRequest({
          url: `${baseUrl}/token`,
          method: "POST",
          connectTimeout: 8000,
          readTimeout: 10000,
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          data: { address: candidateAddr, password }
        });
        lastStatus = tokenRes.status || 0;
        const rawData =
          typeof tokenRes.data === "string" ? tokenRes.data.replace(/^\uFEFF/, "").trim() : tokenRes.data;
        const tokenJson = asJson<any>(rawData) || {};
        if (lastStatus >= 200 && lastStatus < 300 && typeof tokenJson.token === "string" && tokenJson.token.trim()) {
          return {
            token: tokenJson.token.trim(),
            id: String(tokenJson.id || ""),
            loginAddress: candidateAddr
          };
        }
        lastDetail = String(tokenJson?.detail || tokenJson?.message || tokenJson?.error || "").trim();
        if (lastStatus === 429) {
          const retryAfter = Number(getHeader(tokenRes.headers, "retry-after") || "0");
          if (Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 4) {
            await sleepMs(retryAfter * 1000);
          }
          break;
        }
        if (lastStatus !== 401) {
          break;
        }
      } catch (err: any) {
        lastDetail = err?.message || "Network timeout";
      }
    }
  }

  throw new Error(
    `Mailbox dibuat tetapi gagal mengambil token sesi (${lastStatus ? `HTTP ${lastStatus}` : "timeout"}${
      lastDetail ? `: ${lastDetail}` : ""
    }).`
  );
}

export async function nativeCreateBurnerMailbox(
  address: string,
  password: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMailboxSession> {
  const resolved = resolveNativeMailProvider(requestedProvider);
  const cleanAddr = address.trim().toLowerCase();

  if (resolved.provider === "guerrillamail") {
    const localUser = cleanAddr.split("@")[0].replace(/[^a-z0-9._-]/g, "") || `jst${Date.now().toString().slice(-6)}`;
    const initRes = await nativeRequest({
      url: `${NATIVE_GUERRILLA_BASE}?f=get_email_address`,
      method: "GET",
      connectTimeout: 8000,
      readTimeout: 10000,
      headers: { Accept: "application/json" }
    });
    const initJson = asJson<any>(initRes.data) || {};
    const sidToken = String(initJson.sid_token || "").trim();
    if (initRes.status !== 200 || !sidToken) {
      throw new Error("Gagal menginisialisasi sesi GuerrillaMail.");
    }
    const setRes = await nativeRequest({
      url: `${NATIVE_GUERRILLA_BASE}?f=set_email_user&email_user=${encodeURIComponent(localUser)}&lang=en&sid_token=${encodeURIComponent(sidToken)}`,
      method: "GET",
      connectTimeout: 8000,
      readTimeout: 10000,
      headers: { Accept: "application/json" }
    });
    const setJson = asJson<any>(setRes.data) || {};
    const finalToken = String(setJson.sid_token || sidToken);
    const finalAddr = String(setJson.email_addr || `${localUser}@guerrillamailblock.com`);
    return {
      accountId: finalToken,
      address: finalAddr,
      password,
      token: finalToken,
      provider: "guerrillamail",
      createdAt: new Date().toISOString()
    };
  }

  const { provider, baseUrl } = resolved;
  let accRes = await nativeRequest({
    url: `${baseUrl}/accounts`,
    method: "POST",
    connectTimeout: 10000,
    readTimeout: 12000,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    data: { address: cleanAddr, password }
  });

  if (accRes.status === 429) {
    await sleepMs(1200);
    accRes = await nativeRequest({
      url: `${baseUrl}/accounts`,
      method: "POST",
      connectTimeout: 10000,
      readTimeout: 12000,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      data: { address: cleanAddr, password }
    });
  }

  if (accRes.status === 422) {
    try {
      const recovered = await requestNativeBurnerToken(baseUrl, buildNativeMailLoginCandidates(cleanAddr), password);
      return {
        accountId: recovered.id,
        address: recovered.loginAddress || cleanAddr,
        password,
        token: recovered.token,
        provider,
        createdAt: new Date().toISOString()
      };
    } catch {
      throw new Error("Alamat email sudah dipakai atau domain tidak tersedia. Coba varian alias lain.");
    }
  }
  if (accRes.status === 429) {
    throw new Error(`Batas permintaan ${provider} tercapai (maks 2/menit). Pilih domain @guerrillamailblock.com untuk langsung membuat email.`);
  }
  if (accRes.status < 200 || accRes.status >= 300) {
    throw new Error(`Gagal membuat burner mailbox di ${provider} (HTTP ${accRes.status || "ERR"}).`);
  }

  const accJson = asJson<any>(accRes.data) || {};
  const candidates = buildNativeMailLoginCandidates(cleanAddr, accJson.address);
  const tokenOut = await requestNativeBurnerToken(baseUrl, candidates, password);

  return {
    accountId: String(accJson.id || tokenOut.id || ""),
    address: String(accJson.address || tokenOut.loginAddress || cleanAddr),
    password,
    token: tokenOut.token,
    provider,
    createdAt: new Date().toISOString()
  };
}

export async function nativeFetchBurnerMessages(
  token: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageSummary[]> {
  const resolved = resolveNativeMailProvider(requestedProvider);
  if (resolved.provider === "guerrillamail") {
    const res = await nativeRequest({
      url: `${NATIVE_GUERRILLA_BASE}?f=get_email_list&offset=0&sid_token=${encodeURIComponent(token)}`,
      method: "GET",
      connectTimeout: 10000,
      readTimeout: 12000,
      headers: { Accept: "application/json" }
    });
    if (res.status !== 200) {
      throw new Error("Gagal memuat kotak masuk GuerrillaMail.");
    }
    const json = asJson<any>(res.data) || {};
    const list = Array.isArray(json.list) ? json.list : [];
    return list.map((m: any) => {
      const tsNum = Number(m.mail_timestamp);
      return {
        id: String(m.mail_id || ""),
        fromAddress: String(m.mail_from || ""),
        fromName: String(m.mail_from || "Unknown"),
        subject: String(m.mail_subject || "(Tanpa Subjek)"),
        intro: stripHtmlPlain(m.mail_excerpt || "").slice(0, 140),
        seen: Number(m.mail_read) === 1,
        hasAttachments: false,
        createdAt: Number.isFinite(tsNum) && tsNum > 0 ? new Date(tsNum * 1000).toISOString() : String(m.mail_date || "")
      };
    });
  }

  const res = await nativeRequest({
    url: `${resolved.baseUrl}/messages?page=1`,
    method: "GET",
    connectTimeout: 10000,
    readTimeout: 12000,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  if (res.status === 401) {
    throw new Error("Sesi mailbox kedaluwarsa atau telah dihapus.");
  }
  if (res.status !== 200) {
    throw new Error("Gagal memuat kotak masuk burner email.");
  }
  const json = asJson<any>(res.data);
  const list = json?.["hydra:member"] ?? (Array.isArray(json) ? json : []);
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
}

export async function nativeFetchBurnerMessageDetail(
  token: string,
  messageId: string,
  requestedProvider?: BurnerProvider
): Promise<BurnerMessageDetail> {
  const resolved = resolveNativeMailProvider(requestedProvider);
  if (resolved.provider === "guerrillamail") {
    const res = await nativeRequest({
      url: `${NATIVE_GUERRILLA_BASE}?f=fetch_email&email_id=${encodeURIComponent(messageId)}&sid_token=${encodeURIComponent(token)}`,
      method: "GET",
      connectTimeout: 10000,
      readTimeout: 12000,
      headers: { Accept: "application/json" }
    });
    if (res.status !== 200) {
      throw new Error("Gagal memuat detail pesan GuerrillaMail.");
    }
    const m = asJson<any>(res.data) || {};
    const subject = String(m.mail_subject || "(Tanpa Subjek)");
    const plain = stripHtmlPlain(m.mail_body || m.mail_excerpt || "");
    const tsNum = Number(m.mail_timestamp);
    return {
      id: String(m.mail_id || messageId),
      fromAddress: String(m.mail_from || ""),
      fromName: String(m.mail_from || "Unknown"),
      toAddress: String(m.mail_recipient || ""),
      subject,
      text: plain || "(Isi pesan kosong)",
      createdAt: Number.isFinite(tsNum) && tsNum > 0 ? new Date(tsNum * 1000).toISOString() : String(m.mail_date || ""),
      detectedCodes: extractCodes(subject, plain)
    };
  }

  const res = await nativeRequest({
    url: `${resolved.baseUrl}/messages/${encodeURIComponent(messageId)}`,
    method: "GET",
    connectTimeout: 10000,
    readTimeout: 12000,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  });
  if (res.status !== 200) {
    throw new Error("Gagal memuat detail pesan.");
  }
  const m = asJson<any>(res.data) || {};
  const subject = String(m.subject || "(Tanpa Subjek)");
  const plain = typeof m.text === "string" && m.text.trim() ? m.text.trim() : stripHtmlPlain(m.html);
  const toList = Array.isArray(m.to) ? m.to.map((t: any) => t?.address).filter(Boolean).join(", ") : "";
  return {
    id: String(m.id || messageId),
    fromAddress: String(m.from?.address || ""),
    fromName: String(m.from?.name || m.from?.address || "Unknown"),
    toAddress: toList,
    subject,
    text: plain || "(Isi pesan kosong)",
    createdAt: String(m.createdAt || ""),
    detectedCodes: extractCodes(subject, plain)
  };
}

export async function nativeBurnMailbox(
  accountId: string,
  token: string,
  requestedProvider?: BurnerProvider
): Promise<void> {
  const resolved = resolveNativeMailProvider(requestedProvider);
  if (resolved.provider === "guerrillamail") {
    try {
      await nativeRequest({
        url: `${NATIVE_GUERRILLA_BASE}?f=forget_me&sid_token=${encodeURIComponent(token)}`,
        method: "GET",
        connectTimeout: 8000,
        readTimeout: 8000,
        headers: { Accept: "application/json" }
      });
    } catch {
      // session disposed
    }
    return;
  }

  const res = await nativeRequest({
    url: `${resolved.baseUrl}/accounts/${encodeURIComponent(accountId)}`,
    method: "DELETE",
    connectTimeout: 10000,
    readTimeout: 12000,
    headers: { Authorization: `Bearer ${token}` }
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error("Gagal menghapus akun burner dari server email.");
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(",") ? b64.split(",")[1] : b64;
  const binStr = atob(clean);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

async function browserInflate(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      const ds = new DecompressionStream(format);
      const copy = new Uint8Array(compressed);
      const stream = new Blob([copy]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      // try next format
    }
  }
  return null;
}

export async function nativeFetchPdfBytes(url: string): Promise<Uint8Array> {
  if (!isSafePublicHttpUrl(url)) {
    throw new Error("URL PDF tidak valid.");
  }
  const res = await nativeRequest({
    url,
    method: "GET",
    responseType: "arraybuffer",
    connectTimeout: 10000,
    readTimeout: 15000,
    headers: {
      "User-Agent": BROWSER_UA,
      Accept: "application/pdf,*/*"
    }
  });
  if (res.status < 200 || res.status >= 400) {
    throw new Error(`Gagal mengunduh PDF (HTTP ${res.status}).`);
  }
  if (typeof res.data === "string") {
    return base64ToBytes(res.data);
  }
  if (res.data instanceof ArrayBuffer) {
    return new Uint8Array(res.data);
  }
  throw new Error("Format respons PDF tidak dikenali.");
}

export async function nativeScanWebDossier(
  target: string,
  profileUrls?: { name: string; url: string }[]
): Promise<WebDossierResult> {
  return runWebDossierEngine(
    target,
    {
      fetchText: async (url, opts) => {
        if (!isSafePublicHttpUrl(url)) return null;
        try {
          const res = await nativeRequest({
            url,
            method: "GET",
            connectTimeout: opts?.timeoutMs ?? 6000,
            readTimeout: opts?.timeoutMs ?? 6500,
            headers: opts?.headers || { "User-Agent": BROWSER_UA }
          });
          return {
            status: res.status,
            finalUrl: res.url || url,
            text: asText(res.data).slice(0, 350_000),
            contentType: getHeader(res.headers, "content-type") || ""
          };
        } catch {
          return null;
        }
      },
      fetchBinary: async (url, opts) => {
        if (!isSafePublicHttpUrl(url)) return null;
        try {
          const res = await nativeRequest({
            url,
            method: "GET",
            responseType: "arraybuffer",
            connectTimeout: opts?.timeoutMs ?? 8000,
            readTimeout: opts?.timeoutMs ?? 9000,
            headers: opts?.headers || { "User-Agent": BROWSER_UA, Accept: "application/pdf,*/*" }
          });
          let data: Uint8Array;
          if (typeof res.data === "string") {
            data = base64ToBytes(res.data);
          } else if (res.data instanceof ArrayBuffer) {
            data = new Uint8Array(res.data);
          } else {
            return null;
          }
          if (opts?.maxBytes && data.length > opts.maxBytes) {
            data = data.slice(0, opts.maxBytes);
          }
          return {
            status: res.status,
            finalUrl: res.url || url,
            data,
            contentType: getHeader(res.headers, "content-type") || ""
          };
        } catch {
          return null;
        }
      },
      inflate: browserInflate,
      pdfFallbackExtractor: async (bytes) => {
        try {
          const { analyzePdfForensics } = await import("../utils/forensicPdfOcr");
          const rep = await analyzePdfForensics(bytes);
          return {
            text: rep.extractedText,
            pageCount: rep.pageCount,
            title: rep.metadata.Title,
            author: rep.metadata.Author,
            creator: rep.metadata.Creator,
            producer: rep.metadata.Producer
          };
        } catch {
          return null;
        }
      }
    },
    { profileUrls }
  );
}



