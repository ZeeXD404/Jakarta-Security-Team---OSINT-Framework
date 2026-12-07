import axios from "axios";
import dns from "dns";
import net from "net";
import { promisify } from "util";
import type { UsernameScanOptions, UsernameScanResult } from "../src/types";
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
} from "../src/shared/usernameCatalog";
import {
  HostCookieJar,
  HostPacer,
  buildBrowserHtmlHeaders,
  buildBrowserJsonHeaders,
  buildPlatformApiHeaders,
  pickStealthProfile
} from "../src/shared/httpStealth";

export type { UsernameScanResult, UsernameScanOptions };

export function getServerGitHubHeaders(extraAccept?: string): Record<string, string> {
  const headers = buildPlatformApiHeaders("github", "web");
  const token = (process.env.GITHUB_TOKEN || process.env.GITHUB_PAT || "").trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (extraAccept) {
    headers.Accept = extraAccept;
  }
  return headers;
}

const lookupAll = promisify(dns.lookup);

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(lower.replace("::ffff:", ""));
    }
    return false;
  }
  return true;
}

export async function resolvePublicDomain(domain: string): Promise<string | null> {
  try {
    const records = await lookupAll(domain, { all: true });
    if (!Array.isArray(records) || records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return records[0].address;
  } catch {
    return null;
  }
}

export function sanitizeHttpUrl(raw?: string | null): string | undefined {
  return sanitizeHttpUrlShared(raw);
}

const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
};

async function probeInstagramHandle(
  handle: string,
  cookieJar: HostCookieJar,
  pacer: HostPacer
): Promise<UsernameScanResult> {
  const start = Date.now();
  const encoded = encodeURIComponent(handle);
  const profileUrl = `https://www.instagram.com/${encoded}/`;
  const apiUrl = `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encoded}`;
  const profile = pickStealthProfile(true);

  const tryWebProfileApi = async (): Promise<UsernameScanResult | "fallback" | "retry_with_cookie"> => {
    try {
      await pacer.pace(apiUrl, 320, 320);
      const apiRes = await axios.get(apiUrl, {
        timeout: 6500,
        validateStatus: () => true,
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
      cookieJar.capture(apiUrl, apiRes.headers?.["set-cookie"]);

      const user = apiRes.data?.data?.user;
      if (apiRes.status === 200 && user && user.username) {
        const bio = typeof user.biography === "string" && user.biography ? user.biography.slice(0, 220) : undefined;
        const extUrl = sanitizeHttpUrlShared(user.external_url);
        const bioUrls = Array.isArray(user.bio_links)
          ? user.bio_links.map((l: any) => l?.url).filter(Boolean)
          : [];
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
          status: apiRes.status,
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

      if (!cookieJar.getHeader(apiUrl) && Boolean(apiRes.headers?.["set-cookie"])) {
        return "retry_with_cookie";
      }
    } catch {
      // Fallback to browser HTML profile probe
    }
    return "fallback";
  };

  // 1. Try Instagram Web Profile Info API with coherent browser XHR headers + cookie capture
  const firstApiAttempt = await tryWebProfileApi();
  if (typeof firstApiAttempt === "object") return firstApiAttempt;
  if (firstApiAttempt === "retry_with_cookie") {
    const secondApiAttempt = await tryWebProfileApi();
    if (typeof secondApiAttempt === "object") return secondApiAttempt;
  }

  // 2. Fallback: Profile HTML probe with full coherent browser navigation headers (captures csrf/mid cookies too)
  try {
    const hadCookieBefore = Boolean(cookieJar.getHeader(profileUrl));
    await pacer.pace(profileUrl, 320, 320);
    const res = await axios.get(profileUrl, {
      timeout: 6500,
      maxRedirects: 4,
      validateStatus: () => true,
      headers: buildBrowserHtmlHeaders(profileUrl, {
        profile,
        referer: "https://www.google.com/",
        cookie: cookieJar.getHeader(profileUrl)
      })
    });
    cookieJar.capture(profileUrl, res.headers?.["set-cookie"]);

    const content = typeof res.data === "string" ? res.data : "";
    const lower = content.toLowerCase();
    const finalUrl = res.request?.res?.responseUrl ? String(res.request.res.responseUrl) : profileUrl;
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
        status: res.status === 200 ? 404 : res.status,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "NOT_FOUND"
      };
    }

    // If HTML visit freshly populated anonymous cookies (csrftoken/mid), try web_profile_info once with those cookies
    if (!hadCookieBefore && Boolean(cookieJar.getHeader(apiUrl))) {
      const cookieRetry = await tryWebProfileApi();
      if (typeof cookieRetry === "object") return cookieRetry;
    }

    const decodedLowerTitle = (ogTitle || "").toLowerCase();
    const isLoginWalled =
      finalUrl.toLowerCase().includes("accounts/login") ||
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      res.status === 302 ||
      decodedLowerTitle.includes("login • instagram") ||
      decodedLowerTitle.includes("masuk • instagram") ||
      lower.includes("login • instagram") ||
      lower.includes("masuk • instagram");

    if (isLoginWalled) {
      return {
        name: "Instagram",
        url: profileUrl,
        exists: false,
        blocked: true,
        matchedHandle: handle,
        note: "Dibatasi login wall Instagram dari IP server — verifikasi manual atau via Google",
        category: "Social",
        status: res.status,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "LOGIN_WALL"
      };
    }
  } catch {
    // Fall through
  }

  return {
    name: "Instagram",
    url: profileUrl,
    exists: false,
    blocked: true,
    matchedHandle: handle,
    note: "Koneksi Instagram dibatasi/timeout — cek langsung atau via Google",
    category: "Social",
    latencyMs: Date.now() - start,
    confidence: 0,
    proofLevel: "LOGIN_WALL"
  };
}

function parseGitHubHtmlProfile(html: string, handle: string, latencyMs: number): UsernameScanResult | null {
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

async function probeGitHub(
  plan: HandlePlan,
  mode: "standard" | "deep",
  pacer: HostPacer
): Promise<UsernameScanResult> {
  const start = Date.now();
  const limit = mode === "deep" ? 5 : 3;
  const ghHeaders = getServerGitHubHeaders();
  let apiRateLimited = false;

  // 1. Check direct handle variants via GitHub REST API
  for (const handle of plan.noDotHandles.slice(0, limit)) {
    try {
      const apiUrl = `https://api.github.com/users/${encodeURIComponent(handle)}`;
      await pacer.pace(apiUrl, 120, 140);
      const res = await axios.get(apiUrl, {
        timeout: 5500,
        validateStatus: () => true,
        headers: ghHeaders
      });
      if (res.status === 200 && res.data?.login) {
        const u = res.data;
        const extraUrls: string[] = [];
        if (u.blog) extraUrls.push(String(u.blog));
        if (u.twitter_username) extraUrls.push(`https://x.com/${u.twitter_username}`);
        const pivots = extractPivotsFromText(
          [u.name, u.bio, u.email, u.company, u.location],
          "github.com",
          extraUrls
        );
        if (u.name) pivots.realName = String(u.name);
        if (u.location) pivots.location = String(u.location);
        if (u.email && !pivots.emails.includes(String(u.email).toLowerCase())) {
          pivots.emails.unshift(String(u.email).toLowerCase());
        }
        if (u.twitter_username && !pivots.handles.includes(String(u.twitter_username))) {
          pivots.handles.unshift(String(u.twitter_username));
        }

        return {
          name: "GitHub",
          url: sanitizeHttpUrlShared(u.html_url) || `https://github.com/${encodeURIComponent(u.login)}`,
          exists: true,
          matchedHandle: u.login,
          category: "Developer",
          status: 200,
          latencyMs: Date.now() - start,
          title: u.name ? `${u.name} (@${u.login})` : u.login,
          bio: u.bio || `${u.public_repos ?? 0} repos · ${u.followers ?? 0} followers`,
          avatar: sanitizeHttpUrlShared(u.avatar_url),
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

  // 2. HTML Fallback if GitHub REST API is rate-limited
  if (apiRateLimited) {
    for (const handle of plan.noDotHandles.slice(0, limit)) {
      try {
        const htmlUrl = `https://github.com/${encodeURIComponent(handle)}`;
        await pacer.pace(htmlUrl, 180, 200);
        const htmlRes = await axios.get(htmlUrl, {
          timeout: 6000,
          validateStatus: () => true,
          headers: buildBrowserHtmlHeaders(htmlUrl)
        });
        if (htmlRes.status === 200 && typeof htmlRes.data === "string") {
          const parsed = parseGitHubHtmlProfile(htmlRes.data, handle, Date.now() - start);
          if (parsed) return parsed;
        }
      } catch {
        continue;
      }
    }
  }

  // 3. If user searched a full name with spaces, search GitHub users by exact quoted name & verify strict scope
  if (!apiRateLimited && plan.hasSpaces) {
    try {
      const quoted = `"${plan.fullName}"`;
      const searchUrl = `https://api.github.com/search/users?q=${encodeURIComponent(quoted)}&per_page=3`;
      await pacer.pace(searchUrl, 120, 140);
      const searchRes = await axios.get(searchUrl, {
        timeout: 5500,
        validateStatus: () => true,
        headers: ghHeaders
      });
      const items = Array.isArray(searchRes.data?.items) ? searchRes.data.items : [];
      if (searchRes.status === 200 && items.length > 0) {
        for (const item of items) {
          if (!item?.login) continue;
          let matched = matchesStrictTargetScope(item.login, plan.fullName);
          let resolvedName = item.login;
          let avatar = sanitizeHttpUrlShared(item.avatar_url);
          if (!matched) {
            try {
              const profRes = await axios.get(`https://api.github.com/users/${encodeURIComponent(item.login)}`, {
                timeout: 4500,
                validateStatus: () => true,
                headers: ghHeaders
              });
              if (profRes.status === 200 && profRes.data) {
                const candidateText = [profRes.data.login, profRes.data.name].filter(Boolean).join(" ");
                if (matchesStrictTargetScope(candidateText, plan.fullName)) {
                  matched = true;
                  resolvedName = profRes.data.name ? `${profRes.data.name} (@${item.login})` : `@${item.login}`;
                  avatar = sanitizeHttpUrlShared(profRes.data.avatar_url) || avatar;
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

  const fallbackHandle = plan.noDotHandles[0] || plan.fullName;
  return {
    name: "GitHub",
    url: `https://github.com/${encodeURIComponent(fallbackHandle)}`,
    exists: false,
    category: "Developer",
    status: 404,
    latencyMs: Date.now() - start,
    confidence: 0,
    proofLevel: "NOT_FOUND"
  };
}

export async function scanUsernameSites(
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

    const controller = new AbortController();
    const timeoutMs = site.priority === "core" ? 7500 : 5800;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = site.acceptJson
        ? buildBrowserJsonHeaders(targetUrl, {
            cookie: cookieJar.getHeader(targetUrl)
          })
        : buildBrowserHtmlHeaders(targetUrl, {
            cookie: cookieJar.getHeader(targetUrl)
          });

      const response = await axios.get(targetUrl, {
        signal: controller.signal,
        headers,
        maxRedirects: 5,
        maxContentLength: 900 * 1024,
        validateStatus: (status) => status < 500 || status === 999 || status === 503
      });

      cookieJar.capture(targetUrl, response.headers?.["set-cookie"]);

      const latencyMs = Date.now() - start;
      const rawData = response.data;
      const text = typeof rawData === "string" ? rawData : JSON.stringify(rawData ?? "");
      const json = typeof rawData === "object" && rawData !== null ? rawData : null;
      const finalUrl = response.request?.res?.responseUrl ? response.request.res.responseUrl.toString() : targetUrl;

      return evaluateCalibratedSite(site, {
        status: response.status,
        finalUrl,
        rawData,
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
        matchedHandle: handle,
        category: site.category,
        latencyMs: Date.now() - start,
        confidence: 0,
        proofLevel: "NOT_FOUND"
      };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  const scanSiteWithVariants = async (site: CalibratedSiteDef): Promise<UsernameScanResult> => {
    const candidates =
      site.handleGroup === "subdomain"
        ? plan.subdomainHandles
        : site.handleGroup === "noDot"
        ? plan.noDotHandles
        : site.handleGroup === "alnum"
        ? plan.alnumHandles
        : plan.generalHandles;

    const maxVariants = mode === "deep" ? (site.priority === "core" ? 4 : 2) : plan.hasSpaces ? 3 : 1;
    const toCheck = candidates.slice(0, maxVariants);
    let lastResult: UsernameScanResult | null = null;

    for (const handle of toCheck) {
      const res = await probeSingle(site, handle);
      if (res.exists) return res;
      if (!lastResult || (res.blocked && !lastResult.blocked)) {
        lastResult = res;
      }
      if (res.blocked && !plan.hasSpaces) {
        break;
      }
    }

    const fallback = plan.generalHandles[0] || plan.fullName;
    return (
      lastResult || {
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

  const scanInstagramVariants = async (): Promise<UsernameScanResult> => {
    const limit = mode === "deep" ? 4 : plan.hasSpaces ? 3 : 1;
    const candidates = plan.generalHandles.slice(0, limit);
    let lastRes: UsernameScanResult | null = null;
    for (const handle of candidates) {
      const res = await probeInstagramHandle(handle, cookieJar, pacer);
      if (res.exists) return res;
      if (!lastRes || (res.blocked && !lastRes.blocked)) {
        lastRes = res;
      }
      if (res.blocked && !plan.hasSpaces) {
        break;
      }
    }
    return lastRes!;
  };

  const [igRes, ghRes, catalogResults] = await Promise.all([
    includeSocialBatch ? scanInstagramVariants() : Promise.resolve(null),
    includeDevBatch ? probeGitHub(plan, mode, pacer) : Promise.resolve(null),
    runWithConcurrency(filteredCatalog, 10, scanSiteWithVariants)
  ]);

  const combined: UsernameScanResult[] = [];
  if (igRes) combined.push(igRes);
  if (ghRes) combined.push(ghRes);
  combined.push(...catalogResults);
  return combined;
}
