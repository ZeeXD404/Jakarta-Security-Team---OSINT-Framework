export interface BrowserProfile {
  id: string;
  userAgent: string;
  secChUa: string;
  secChUaMobile: string;
  secChUaPlatform: string;
  acceptLanguage: string;
}

export const BROWSER_PROFILES: BrowserProfile[] = [
  {
    id: "chrome-win-133",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    secChUa: '"Not(A:Brand";v="99", "Google Chrome";v="133", "Chromium";v="133"',
    secChUaMobile: "?0",
    secChUaPlatform: '"Windows"',
    acceptLanguage: "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
  },
  {
    id: "chrome-mac-132",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    secChUa: '"Not A(Brand";v="24", "Chromium";v="132", "Google Chrome";v="132"',
    secChUaMobile: "?0",
    secChUaPlatform: '"macOS"',
    acceptLanguage: "en-US,en;q=0.9,id;q=0.8"
  },
  {
    id: "edge-win-133",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0",
    secChUa: '"Not(A:Brand";v="99", "Microsoft Edge";v="133", "Chromium";v="133"',
    secChUaMobile: "?0",
    secChUaPlatform: '"Windows"',
    acceptLanguage: "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
  },
  {
    id: "chrome-android-133",
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.6943.89 Mobile Safari/537.36",
    secChUa: '"Not(A:Brand";v="99", "Google Chrome";v="133", "Chromium";v="133"',
    secChUaMobile: "?1",
    secChUaPlatform: '"Android"',
    acceptLanguage: "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7"
  }
];

let profileCursor = 0;

export function pickStealthProfile(preferDesktop = false): BrowserProfile {
  const pool = preferDesktop
    ? BROWSER_PROFILES.filter((p) => p.secChUaMobile === "?0")
    : BROWSER_PROFILES;
  const idx = profileCursor % pool.length;
  profileCursor = (profileCursor + 1) % 10000;
  return pool[idx];
}

export function normalizeRootHost(urlOrHost: string): string {
  try {
    const raw = urlOrHost.includes("://") ? new URL(urlOrHost).hostname : urlOrHost;
    const host = raw.toLowerCase().replace(/^www\./, "").split(":")[0];
    const parts = host.split(".");
    if (parts.length >= 3) {
      const sld = parts[parts.length - 2];
      const tld = parts[parts.length - 1];
      if (sld.length <= 3 && tld.length <= 2) {
        return parts.slice(-3).join(".");
      }
      return parts.slice(-2).join(".");
    }
    return host;
  } catch {
    return urlOrHost.toLowerCase();
  }
}

export function buildBrowserHtmlHeaders(
  targetUrl: string,
  options?: {
    profile?: BrowserProfile;
    referer?: string;
    cookie?: string;
    preferDesktop?: boolean;
    acceptLanguage?: string;
  }
): Record<string, string> {
  const profile = options?.profile ?? pickStealthProfile(options?.preferDesktop ?? false);
  const headers: Record<string, string> = {
    "User-Agent": profile.userAgent,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "Accept-Language": options?.acceptLanguage || profile.acceptLanguage,
    "Sec-CH-UA": profile.secChUa,
    "Sec-CH-UA-Mobile": profile.secChUaMobile,
    "Sec-CH-UA-Platform": profile.secChUaPlatform,
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": options?.referer ? "cross-site" : "none",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
    "Cache-Control": "max-age=0"
  };

  if (options?.referer) {
    headers.Referer = options.referer;
  } else {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.protocol === "https:") {
        headers.Referer = "https://www.google.com/";
        headers["Sec-Fetch-Site"] = "cross-site";
      }
    } catch {
      // ignore invalid URL
    }
  }

  if (options?.cookie) {
    headers.Cookie = options.cookie;
  }

  return headers;
}

export function buildBrowserJsonHeaders(
  targetUrl: string,
  options?: {
    profile?: BrowserProfile;
    referer?: string;
    origin?: string;
    cookie?: string;
    extra?: Record<string, string>;
  }
): Record<string, string> {
  const profile = options?.profile ?? pickStealthProfile(true);
  let origin = options?.origin;
  let referer = options?.referer;
  try {
    const parsed = new URL(targetUrl);
    if (!origin) origin = parsed.origin;
    if (!referer) referer = `${parsed.origin}/`;
  } catch {
    // ignore
  }

  const headers: Record<string, string> = {
    "User-Agent": profile.userAgent,
    Accept: "application/json, text/plain, */*",
    "Accept-Language": profile.acceptLanguage,
    "Sec-CH-UA": profile.secChUa,
    "Sec-CH-UA-Mobile": profile.secChUaMobile,
    "Sec-CH-UA-Platform": profile.secChUaPlatform,
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin"
  };

  if (referer) headers.Referer = referer;
  if (origin) headers.Origin = origin;
  if (options?.cookie) headers.Cookie = options.cookie;
  if (options?.extra) {
    Object.assign(headers, options.extra);
  }
  return headers;
}

import { PLATFORM_KEYS } from "./platformKeys";

export function buildPlatformApiHeaders(
  platform: "github" | "reddit" | "json",
  runtime: "web" | "android"
): Record<string, string> {
  if (platform === "github") {
    const headers: Record<string, string> = {
      "User-Agent": runtime === "android" ? "JST-OSINT-APK/1.0" : "JST-OSINT-Web/1.0",
      Accept: "application/vnd.github+json"
    };
    if (PLATFORM_KEYS.GITHUB_PAT) {
      headers.Authorization = `Bearer ${PLATFORM_KEYS.GITHUB_PAT}`;
    }
    return headers;
  }
  if (platform === "reddit") {
    return {
      "User-Agent":
        runtime === "android"
          ? "android:com.jstosint.app:v1.0 (public-osint-lookup)"
          : "web:jst-osint-suite:v1.0 (public-osint-lookup)",
      Accept: "application/json"
    };
  }
  return {
    "User-Agent": pickStealthProfile(true).userAgent,
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9"
  };
}

/**
 * Ephemeral in-memory cookie jar keyed by normalized root host.
 * Captures anonymous session/CSRF cookies returned by sites during a scan
 * and forwards them on follow-up probes to the same host.
 */
export class HostCookieJar {
  private readonly store = new Map<string, Map<string, string>>();
  private readonly maxHosts: number;

  constructor(maxHosts = 60) {
    this.maxHosts = maxHosts;
  }

  capture(url: string, rawSetCookie: string | string[] | undefined | null): void {
    if (!rawSetCookie) return;
    const list = Array.isArray(rawSetCookie)
      ? rawSetCookie
      : rawSetCookie.split(/,(?=\s*[a-zA-Z0-9_.-]+=)/);
    if (list.length === 0) return;

    const rootHost = normalizeRootHost(url);
    if (!rootHost) return;

    let bag = this.store.get(rootHost);
    if (!bag) {
      if (this.store.size >= this.maxHosts) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey) this.store.delete(oldestKey);
      }
      bag = new Map<string, string>();
      this.store.set(rootHost, bag);
    }

    for (const entry of list) {
      const firstPart = String(entry).split(";")[0]?.trim();
      if (!firstPart) continue;
      const eqIdx = firstPart.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (!key || val === "deleted" || val === '""') continue;
      if (bag.size >= 20 && !bag.has(key)) {
        const firstCookieKey = bag.keys().next().value;
        if (firstCookieKey) bag.delete(firstCookieKey);
      }
      bag.set(key, val);
    }
  }

  getHeader(url: string): string | undefined {
    const rootHost = normalizeRootHost(url);
    const bag = this.store.get(rootHost);
    if (!bag || bag.size === 0) return undefined;
    return Array.from(bag.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
  }

  clear(): void {
    this.store.clear();
  }
}

/**
 * Serializes and paces consecutive requests targeting the same root domain
 * with a human-like minimum interval + random jitter, while letting requests
 * to distinct domains execute concurrently.
 */
export class HostPacer {
  private readonly lastAt = new Map<string, number>();
  private readonly chains = new Map<string, Promise<void>>();

  async pace(urlOrHost: string, minGapMs = 260, jitterMs = 340): Promise<void> {
    const host = normalizeRootHost(urlOrHost);
    if (!host) return;

    const prev = this.chains.get(host) || Promise.resolve();
    const next = prev.then(async () => {
      const now = Date.now();
      const last = this.lastAt.get(host) ?? 0;
      const jitter = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
      const waitMs = last > 0 ? Math.max(0, last + minGapMs + jitter - now) : 0;
      if (waitMs > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, waitMs));
      }
      this.lastAt.set(host, Date.now());
    });

    const tail = next.catch(() => undefined);
    this.chains.set(host, tail);
    await next;
  }
}
