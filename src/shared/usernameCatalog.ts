import type { ProfilePivotData, UsernameProofLevel, UsernameScanResult } from "../types";

export type HandleGroup = "general" | "noDot" | "subdomain" | "alnum";

export interface HandlePlan {
  hasSpaces: boolean;
  fullName: string;
  generalHandles: string[];
  noDotHandles: string[];
  subdomainHandles: string[];
  alnumHandles: string[];
}

export interface SiteProbeInput {
  status: number;
  finalUrl: string;
  rawData: unknown;
  text: string;
  json: any;
  handle: string;
  targetUrl: string;
  displayUrl: string;
  latencyMs: number;
}

export interface CalibratedSiteDef {
  name: string;
  category: "Social" | "Developer" | "Media" | "Community" | "Commerce" | "Security";
  handleGroup: HandleGroup;
  ownHost: string;
  buildUrl: (encodedHandle: string, rawHandle: string) => string;
  buildDisplayUrl?: (encodedHandle: string, rawHandle: string) => string;
  acceptJson?: boolean;
  /** Higher priority sites run first and get deeper permutation checks in deep mode */
  priority?: "core" | "extended";
  evaluate: (ctx: SiteProbeInput) => {
    exists: boolean;
    blocked?: boolean;
    confidence: number;
    proofLevel: UsernameProofLevel;
    note?: string;
    title?: string;
    bio?: string;
    avatar?: string;
    extraUrls?: string[];
  };
}

export function sanitizeHttpUrlShared(raw?: string | null): string | undefined {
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

export function decodeHtmlEntitiesShared(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#x2022;|&bull;/gi, "•")
    .trim();
}

export function extractMetaShared(content: string, prop: string): string | undefined {
  const regex1 = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i");
  const regex2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i");
  const match = content.match(regex1) || content.match(regex2);
  return match?.[1] ? decodeHtmlEntitiesShared(match[1]).slice(0, 240) : undefined;
}

export function extractTitleShared(content: string): string | undefined {
  const ogTitle = extractMetaShared(content, "og:title");
  if (ogTitle) return ogTitle;
  const match = content.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match?.[1] ? decodeHtmlEntitiesShared(match[1]).slice(0, 140) : undefined;
}

const NOISE_HOSTS = new Set([
  "w3.org",
  "schema.org",
  "ogp.me",
  "xmlns.com",
  "googleapis.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "gstatic.com",
  "cloudflare.com",
  "cdnjs.cloudflare.com",
  "jsdelivr.net",
  "unpkg.com",
  "googletagmanager.com",
  "google-analytics.com",
  "doubleclick.net",
  "sentry.io",
  "ingest.sentry.io",
  "statuspage.io",
  "newrelic.com",
  "js-agent.newrelic.com",
  "nr-data.net",
  "atl-paas.net",
  "atlassian.com",
  "atlassian.net",
  "supplyframe.com",
  "ubuntu.com",
  "canonical.com",
  "wikimedia.org",
  "wikipedia.org",
  "vk-portal.net",
  "twimg.com",
  "abs.twimg.com",
  "pbs.twimg.com",
  "fbcdn.net",
  "hcaptcha.com",
  "recaptcha.net",
  "example.com",
  "apple.com",
  "play.google.com",
  "apps.apple.com",
  "creativecommons.org",
  "gravatar.com"
]);

const NOISE_HOST_SUFFIXES = [
  ".sentry.io",
  ".statuspage.io",
  ".newrelic.com",
  ".nr-data.net",
  ".atl-paas.net",
  ".atlassian.com",
  ".atlassian.net",
  ".vk-portal.net",
  ".twimg.com",
  ".fbcdn.net",
  ".cloudflare.com",
  ".googleapis.com",
  ".gstatic.com",
  ".onion"
];

const NOISE_EMAIL_DOMAINS = new Set([
  "example.com",
  "example.org",
  "sentry.io",
  "ingest.sentry.io",
  "wixpress.com",
  "schema.org",
  "w3.org",
  "domain.com",
  "hf.co",
  "hackaday.com",
  "vk-portal.net",
  "noreply.github.com",
  "users.noreply.github.com"
]);

function stripHtmlAndScripts(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isNoisyHost(host: string, ownClean: string): boolean {
  if (!host) return true;
  if (host === ownClean || host.endsWith(`.${ownClean}`)) return true;
  if (NOISE_HOSTS.has(host)) return true;
  if (NOISE_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx))) return true;
  if (/^(?:cdn|static|assets|media|img|images|api|fonts|pixel|analytics)\./i.test(host)) return true;
  return false;
}

export function extractPivotsFromText(
  sources: (string | undefined)[],
  ownHost: string,
  extraUrls: string[] = []
): ProfilePivotData {
  const combined = sources
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map(stripHtmlAndScripts)
    .join("\n");
  const emails = new Set<string>();
  const urls = new Set<string>();
  const handles = new Set<string>();
  const ownClean = ownHost.toLowerCase().replace(/^www\./, "");

  if (combined) {
    const emailMatches = combined.match(/\b[a-zA-Z0-9._%+-]{2,40}@[a-zA-Z0-9.-]{2,60}\.[a-zA-Z]{2,12}\b/g) || [];
    for (const rawMail of emailMatches) {
      const m = rawMail.toLowerCase();
      const [localPart, dom = ""] = m.split("@");
      const isHexSentryKey = /^[0-9a-f]{24,}$/i.test(localPart);
      const isGenericContact = /^(noreply|no-reply|donotreply|support|contact|projects-contact|info|hello|abuse|privacy|security|webmaster|admin)$/.test(localPart) &&
        (dom === ownClean || dom.endsWith(`.${ownClean}`));
      if (
        !isHexSentryKey &&
        !isGenericContact &&
        !NOISE_EMAIL_DOMAINS.has(dom) &&
        !NOISE_HOST_SUFFIXES.some((sfx) => `.${dom}`.endsWith(sfx) || dom.endsWith(sfx)) &&
        !m.includes("noreply") &&
        !m.includes("no-reply") &&
        !/\.(png|jpg|jpeg|svg|webp|gif|css|js)$/i.test(m)
      ) {
        emails.add(m);
      }
      if (emails.size >= 5) break;
    }

    const urlMatches = combined.match(/https?:\/\/[^\s"'<>()[\]]{6,160}/gi) || [];
    for (const u of [...extraUrls, ...urlMatches]) {
      const safe = sanitizeHttpUrlShared(u.replace(/[.,;)]+$/, ""));
      if (!safe) continue;
      try {
        const parsed = new URL(safe);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
        if (
          isNoisyHost(host, ownClean) ||
          /\.(css|js|png|jpg|jpeg|svg|ico|woff2?|ttf|webp)(\?|$)/i.test(parsed.pathname)
        ) {
          continue;
        }
        urls.add(safe);
      } catch {
        continue;
      }
      if (urls.size >= 8) break;
    }

    const mentionMatches = combined.match(/(?:^|[\s(,])@([a-zA-Z0-9_.-]{3,32})\b/g) || [];
    for (const m of mentionMatches) {
      const clean = m.replace(/^[^@]*@/, "").replace(/[.,;:!?)]+$/, "").trim();
      if (
        clean &&
        !/^(everyone|here|channel|import|media|keyframes|__pure__|author|copyright|license|param|returns|typedef|ts-ignore)$/i.test(clean) &&
        !/^__.*__$/.test(clean) &&
        !/^\d+$/.test(clean)
      ) {
        handles.add(clean);
      }
      if (handles.size >= 6) break;
    }
  } else {
    for (const u of extraUrls) {
      const safe = sanitizeHttpUrlShared(u);
      if (!safe) continue;
      try {
        const parsed = new URL(safe);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
        if (!isNoisyHost(host, ownClean)) {
          urls.add(safe);
        }
      } catch {
        continue;
      }
      if (urls.size >= 8) break;
    }
  }

  return {
    emails: Array.from(emails),
    urls: Array.from(urls),
    handles: Array.from(handles)
  };
}

function escapeRegexShared(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildStrictScopeRegex(target: string): RegExp | null {
  const normalized = target.trim().replace(/^@+/, "").replace(/\s+/g, " ");
  if (!normalized) return null;

  if (/\s/.test(normalized)) {
    const tokens = normalized
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ""))
      .filter(Boolean);
    if (tokens.length === 0) return null;
    if (tokens.length === 1) {
      return new RegExp(`(?<![a-z0-9])${escapeRegexShared(tokens[0])}(?![a-z0-9])`, "i");
    }
    const sepPattern = tokens.map(escapeRegexShared).join("[\\s._-]+");
    const joinedPattern = tokens.map(escapeRegexShared).join("");
    return new RegExp(`(?<![a-z0-9])(?:${sepPattern}|${joinedPattern})(?![a-z0-9])`, "i");
  }

  const clean = normalized.toLowerCase();
  const alnumTokens = clean.split(/[._-]+/).filter(Boolean);
  if (alnumTokens.length >= 2) {
    const sepPattern = alnumTokens.map(escapeRegexShared).join("[\\s._-]*");
    return new RegExp(`(?<![a-z0-9])(?:${escapeRegexShared(clean)}|${sepPattern})(?![a-z0-9])`, "i");
  }
  return new RegExp(`(?<![a-z0-9])${escapeRegexShared(clean)}(?![a-z0-9])`, "i");
}

export function matchesStrictTargetScope(text: string | undefined | null, target: string): boolean {
  if (!text) return false;
  const rx = buildStrictScopeRegex(target);
  if (!rx) return false;
  return rx.test(text);
}

export function findStrictScopeMatchIndex(text: string | undefined | null, target: string): number {
  if (!text) return -1;
  const rx = buildStrictScopeRegex(target);
  if (!rx) return -1;
  const m = rx.exec(text);
  return m ? m.index : -1;
}

export function buildAdvancedHandlePlan(rawInput: string, mode: "standard" | "deep" = "standard"): HandlePlan {
  const normalized = rawInput.trim().replace(/\s+/g, " ");
  const hasSpaces = /\s/.test(normalized);
  const dedupe = (list: string[]) => Array.from(new Set(list.filter((s) => s.length >= 2)));

  if (!hasSpaces) {
    const clean = normalized.replace(/^@+/, "");
    const lower = clean.toLowerCase();
    const safeNoDot = clean.replace(/[^a-zA-Z0-9_-]/g, "");
    const safeSub = lower.replace(/[^a-z0-9-]/g, "");
    const safeAlnum = lower.replace(/[^a-z0-9]/g, "");

    if (mode === "deep" && /[._-]/.test(clean)) {
      const parts = lower.split(/[._-]+/).filter(Boolean);
      const joined = parts.join("");
      const dotted = parts.join(".");
      const underscored = parts.join("_");
      const dashed = parts.join("-");
      return {
        hasSpaces: false,
        fullName: clean,
        generalHandles: dedupe([clean, joined, dotted, underscored, dashed]),
        noDotHandles: dedupe([safeNoDot || clean, joined, underscored, dashed]),
        subdomainHandles: dedupe([safeSub, joined, dashed]),
        alnumHandles: dedupe([safeAlnum, joined])
      };
    }

    return {
      hasSpaces: false,
      fullName: clean,
      generalHandles: [clean],
      noDotHandles: [safeNoDot || clean],
      subdomainHandles: safeSub ? [safeSub] : [],
      alnumHandles: safeAlnum ? [safeAlnum] : []
    };
  }

  const tokens = normalized
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      hasSpaces: true,
      fullName: normalized,
      generalHandles: [],
      noDotHandles: [],
      subdomainHandles: [],
      alnumHandles: []
    };
  }

  const joined = tokens.join("");
  const dotted = tokens.join(".");
  const underscored = tokens.join("_");
  const dashed = tokens.join("-");

  if (mode === "deep") {
    return {
      hasSpaces: true,
      fullName: normalized,
      generalHandles: dedupe([joined, dotted, underscored, dashed]),
      noDotHandles: dedupe([joined, underscored, dashed]),
      subdomainHandles: dedupe([joined, dashed]),
      alnumHandles: dedupe([joined])
    };
  }

  return {
    hasSpaces: true,
    fullName: normalized,
    generalHandles: dedupe([joined, dotted, underscored]),
    noDotHandles: dedupe([joined, underscored, dashed]),
    subdomainHandles: dedupe([joined, dashed]),
    alnumHandles: dedupe([joined])
  };
}

function isWafOrChallenge(status: number, lowerBody: string, finalUrl: string): boolean {
  const lowerUrl = finalUrl.toLowerCase();
  if (status === 401 || status === 403 || status === 429 || status === 503 || status === 999) {
    return true;
  }
  if (status === 202 && lowerBody.trim().length < 500) {
    return true;
  }
  if (
    lowerUrl.includes("login") ||
    lowerUrl.includes("authwall") ||
    lowerUrl.includes("signin") ||
    lowerUrl.includes("checkpoint") ||
    lowerUrl.includes("challenge") ||
    lowerUrl.includes("consent.youtube.com") ||
    lowerUrl.includes("_____tmd_____/punish")
  ) {
    return true;
  }
  if (
    lowerBody.includes("cf-browser-verification") ||
    lowerBody.includes("just a moment...") ||
    lowerBody.includes("verifying your browser") ||
    lowerBody.includes("checking your browser") ||
    lowerBody.includes("challenge_required") ||
    lowerBody.includes("ddos-guard") ||
    lowerBody.includes("incapsula") ||
    lowerBody.includes("attention required! | cloudflare") ||
    lowerBody.includes("enable javascript and cookies to continue") ||
    lowerBody.includes("log into facebook") ||
    lowerBody.includes("you must log in to continue") ||
    lowerBody.includes("masuk ke facebook") ||
    lowerBody.includes("g-recaptcha") ||
    lowerBody.includes("_____tmd_____/punish") ||
    lowerBody.includes("x5referer") ||
    lowerBody.includes("aws-waf")
  ) {
    return true;
  }
  return false;
}

function makeMarkerSite(cfg: {
  name: string;
  category: CalibratedSiteDef["category"];
  handleGroup: HandleGroup;
  ownHost: string;
  buildUrl: (e: string, raw: string) => string;
  buildDisplayUrl?: (e: string, raw: string) => string;
  priority?: "core" | "extended";
  notFoundPhrases?: string[];
  positiveMarkers?: string[];
  genericTitles?: string[];
  requireHandleInBodyOrUrl?: boolean;
  strictStatusOnly?: boolean;
}): CalibratedSiteDef {
  return {
    name: cfg.name,
    category: cfg.category,
    handleGroup: cfg.handleGroup,
    ownHost: cfg.ownHost,
    buildUrl: cfg.buildUrl,
    buildDisplayUrl: cfg.buildDisplayUrl,
    priority: cfg.priority || "extended",
    evaluate: ({ status, finalUrl, text, handle, targetUrl }) => {
      const lower = text.toLowerCase();
      const lowerHandle = handle.toLowerCase();

      if (status === 404 || status === 410) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }

      if (cfg.notFoundPhrases) {
        for (const phrase of cfg.notFoundPhrases) {
          if (lower.includes(phrase.toLowerCase())) {
            return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
          }
        }
      }

      if (isWafOrChallenge(status, lower, finalUrl)) {
        return {
          exists: false,
          blocked: true,
          confidence: 0,
          proofLevel: "LOGIN_WALL",
          note: `Dibatasi WAF / login wall ${cfg.name} (HTTP ${status})`
        };
      }

      if (status !== 200) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }

      // Reject generic redirect to homepage or search page
      try {
        const origPath = new URL(targetUrl).pathname.toLowerCase();
        const finalParsed = new URL(finalUrl);
        const finalPath = finalParsed.pathname.toLowerCase();
        if (
          finalUrl !== targetUrl &&
          origPath.length > 2 &&
          (finalPath === "/" || finalPath === "") &&
          !finalParsed.hostname.toLowerCase().includes(lowerHandle)
        ) {
          return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
        }
      } catch {
        // ignore URL parse error
      }

      const ogTitle = extractMetaShared(text, "og:title") || extractTitleShared(text);
      const ogDesc = extractMetaShared(text, "og:description") || extractMetaShared(text, "description");
      const ogImg = sanitizeHttpUrlShared(extractMetaShared(text, "og:image"));

      if (cfg.genericTitles && ogTitle) {
        const lowerTitle = ogTitle.trim().toLowerCase();
        if (cfg.genericTitles.some((gt) => lowerTitle === gt.toLowerCase() || lowerTitle.includes(gt.toLowerCase()))) {
          return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
        }
      }

      if (cfg.positiveMarkers && cfg.positiveMarkers.length > 0) {
        const hitMarker = cfg.positiveMarkers.some((m) => lower.includes(m.toLowerCase()));
        if (!hitMarker) {
          return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
        }
        return {
          exists: true,
          confidence: 88,
          proofLevel: "MARKER_VERIFIED",
          title: ogTitle,
          bio: ogDesc,
          avatar: ogImg
        };
      }

      if (cfg.requireHandleInBodyOrUrl) {
        const handlePresent =
          lower.includes(`/${lowerHandle}`) ||
          lower.includes(`@${lowerHandle}`) ||
          lower.includes(`"${lowerHandle}"`) ||
          Boolean(ogTitle && ogTitle.toLowerCase().includes(lowerHandle));
        if (!handlePresent) {
          return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
        }
        return {
          exists: true,
          confidence: 78,
          proofLevel: "HTML_MATCH",
          title: ogTitle,
          bio: ogDesc,
          avatar: ogImg
        };
      }

      if (cfg.strictStatusOnly) {
        return {
          exists: true,
          confidence: 64,
          proofLevel: "STATUS_STRICT",
          note: "Verifikasi status HTTP 200 ketat (SPA/dinamis — cek manual bila ragu)",
          title: ogTitle,
          bio: ogDesc,
          avatar: ogImg
        };
      }

      return {
        exists: true,
        confidence: 76,
        proofLevel: "HTML_MATCH",
        title: ogTitle,
        bio: ogDesc,
        avatar: ogImg
      };
    }
  };
}

export const USERNAME_CATALOG: CalibratedSiteDef[] = [
  // ==================== JSON / API-CONFIRMED PLATFORMS (94-99% CONFIDENCE) ====================
  {
    name: "Reddit",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "reddit.com",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://www.reddit.com/user/${e}/about.json`,
    buildDisplayUrl: (e) => `https://www.reddit.com/user/${e}`,
    evaluate: ({ status, json }) => {
      const rd = json?.data;
      if (status === 200 && rd?.name) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: rd.subreddit?.title ? `${rd.subreddit.title} (u/${rd.name})` : `u/${rd.name}`,
          bio:
            rd.subreddit?.public_description ||
            (typeof rd.total_karma === "number" ? `Karma: ${rd.total_karma}` : undefined),
          avatar: sanitizeHttpUrlShared(rd.icon_img?.split("?")[0])
        };
      }
      if (status === 403 || status === 429) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "Rate-limit Reddit API" };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "GitLab",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "gitlab.com",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://gitlab.com/api/v4/users?username=${e}`,
    buildDisplayUrl: (e) => `https://gitlab.com/${e}`,
    evaluate: ({ status, json }) => {
      const u = Array.isArray(json) ? json[0] : null;
      if (status === 200 && u?.username) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: u.name ? `${u.name} (@${u.username})` : `@${u.username}`,
          bio: `Status: ${u.state || "active"}${u.web_url ? ` · ${u.web_url}` : ""}`,
          avatar: sanitizeHttpUrlShared(u.avatar_url)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Dev.to",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "dev.to",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://dev.to/api/users/by_username?url=${e}`,
    buildDisplayUrl: (e) => `https://dev.to/${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.username) {
        const extraUrls: string[] = [];
        if (json.website_url) extraUrls.push(String(json.website_url));
        if (json.github_username) extraUrls.push(`https://github.com/${json.github_username}`);
        if (json.twitter_username) extraUrls.push(`https://x.com/${json.twitter_username}`);
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: json.name ? `${json.name} (@${json.username})` : `@${json.username}`,
          bio: json.summary || (json.location ? `Lokasi: ${json.location}` : undefined),
          avatar: sanitizeHttpUrlShared(json.profile_image),
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "HackerNews",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "news.ycombinator.com",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://hacker-news.firebaseio.com/v0/user/${e}.json`,
    buildDisplayUrl: (e) => `https://news.ycombinator.com/user?id=${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.id) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: `HN: ${json.id}`,
          bio: `Karma: ${json.karma ?? 0}${json.about ? ` · ${String(json.about).replace(/<[^>]+>/g, " ").slice(0, 140)}` : ""}`
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Keybase",
    category: "Security",
    handleGroup: "noDot",
    ownHost: "keybase.io",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://keybase.io/_/api/1.0/user/lookup.json?username=${e}`,
    buildDisplayUrl: (e) => `https://keybase.io/${e}`,
    evaluate: ({ status, json }) => {
      const them = json?.them;
      if (status === 200 && them?.basics?.username) {
        const proofs = Array.isArray(them.proofs_summary?.all) ? them.proofs_summary.all : [];
        const extraUrls = proofs.map((p: any) => p?.human_url || p?.service_url).filter(Boolean);
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: them.profile?.full_name
            ? `${them.profile.full_name} (@${them.basics.username})`
            : `@${them.basics.username}`,
          bio: `${proofs.length} bukti terverifikasi${them.profile?.bio ? ` · ${them.profile.bio}` : ""}`,
          avatar: sanitizeHttpUrlShared(them.pictures?.primary?.url),
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Bluesky",
    category: "Social",
    handleGroup: "general",
    ownHost: "bsky.app",
    priority: "core",
    acceptJson: true,
    buildUrl: (_e, raw) =>
      `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(
        raw.includes(".") ? raw : `${raw}.bsky.social`
      )}`,
    buildDisplayUrl: (_e, raw) => `https://bsky.app/profile/${encodeURIComponent(raw.includes(".") ? raw : `${raw}.bsky.social`)}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.handle) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: json.displayName ? `${json.displayName} (@${json.handle})` : `@${json.handle}`,
          bio: json.description || `${json.followersCount ?? 0} followers · ${json.postsCount ?? 0} posts`,
          avatar: sanitizeHttpUrlShared(json.avatar)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Mastodon",
    category: "Social",
    handleGroup: "noDot",
    ownHost: "mastodon.social",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://mastodon.social/api/v1/accounts/lookup?acct=${e}`,
    buildDisplayUrl: (e) => `https://mastodon.social/@${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.acct) {
        const extraUrls = Array.isArray(json.fields)
          ? json.fields.flatMap((f: any) => String(f?.value || "").match(/https?:\/\/[^\s"'<>]+/gi) || [])
          : [];
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: json.display_name ? `${json.display_name} (@${json.acct})` : `@${json.acct}`,
          bio: String(json.note || "").replace(/<[^>]+>/g, " ").trim().slice(0, 180) || undefined,
          avatar: sanitizeHttpUrlShared(json.avatar),
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Gravatar",
    category: "Commerce",
    handleGroup: "alnum",
    ownHost: "gravatar.com",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://en.gravatar.com/${e}.json`,
    buildDisplayUrl: (e) => `https://gravatar.com/${e}`,
    evaluate: ({ status, json }) => {
      const entry = json?.entry?.[0];
      if (status === 200 && entry) {
        const extraUrls = Array.isArray(entry.urls) ? entry.urls.map((u: any) => u?.value).filter(Boolean) : [];
        return {
          exists: true,
          confidence: 96,
          proofLevel: "API_CONFIRMED",
          title: entry.displayName || entry.preferredUsername,
          bio: entry.aboutMe || entry.currentLocation,
          avatar: sanitizeHttpUrlShared(entry.thumbnailUrl),
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "DockerHub",
    category: "Developer",
    handleGroup: "alnum",
    ownHost: "hub.docker.com",
    priority: "core",
    acceptJson: true,
    buildUrl: (e) => `https://hub.docker.com/v2/users/${e}/`,
    buildDisplayUrl: (e) => `https://hub.docker.com/u/${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.username) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: json.full_name ? `${json.full_name} (${json.username})` : json.username,
          bio: json.company || json.location || `Tipe: ${json.type || "User"}`,
          avatar: sanitizeHttpUrlShared(json.gravatar_url)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "PyPI",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "pypi.org",
    priority: "core",
    buildUrl: (e) => `https://pypi.org/user/${e}/`,
    evaluate: ({ status, text }) => {
      if (status === 200 && text.includes("author-profile__name")) {
        const title = extractTitleShared(text);
        return { exists: true, confidence: 94, proofLevel: "MARKER_VERIFIED", title };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "npm",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "npmjs.com",
    priority: "core",
    buildUrl: (e) => `https://www.npmjs.com/~${e}`,
    evaluate: ({ status, text, handle }) => {
      const lower = text.toLowerCase();
      if (status === 404 || lower.includes("not found") || lower.includes("package or user not found")) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (status === 403 || status === 429 || lower.includes("just a moment")) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "Proteksi Cloudflare npmjs" };
      }
      if (status === 200 && lower.includes(`~${handle.toLowerCase()}`)) {
        return { exists: true, confidence: 88, proofLevel: "MARKER_VERIFIED", title: extractTitleShared(text) };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Crates.io",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "crates.io",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://crates.io/api/v1/users/${e}`,
    buildDisplayUrl: (e) => `https://crates.io/users/${e}`,
    evaluate: ({ status, json }) => {
      const u = json?.user;
      if (status === 200 && u?.login) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: u.name ? `${u.name} (${u.login})` : u.login,
          avatar: sanitizeHttpUrlShared(u.avatar),
          extraUrls: u.url ? [String(u.url)] : []
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "RubyGems",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "rubygems.org",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://rubygems.org/api/v1/profiles/${e}.json`,
    buildDisplayUrl: (e) => `https://rubygems.org/profiles/${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.handle) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: `@${json.handle}`,
          bio: json.email ? `Email publik: ${json.email}` : undefined
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Codeforces",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "codeforces.com",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://codeforces.com/api/user.info?handles=${e}`,
    buildDisplayUrl: (e) => `https://codeforces.com/profile/${e}`,
    evaluate: ({ status, json }) => {
      const u = json?.status === "OK" ? json?.result?.[0] : null;
      if (status === 200 && u?.handle) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: `${u.handle} (${u.rank || "unrated"})`,
          bio: [u.country, u.city, u.organization, u.rating ? `Rating ${u.rating}` : null].filter(Boolean).join(" · "),
          avatar: sanitizeHttpUrlShared(u.titlePhoto)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Chess.com",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "chess.com",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://api.chess.com/pub/player/${e}`,
    buildDisplayUrl: (e) => `https://www.chess.com/member/${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.username) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: json.name ? `${json.name} (${json.username})` : json.username,
          bio: [json.status, json.location, json.followers ? `${json.followers} followers` : null].filter(Boolean).join(" · "),
          avatar: sanitizeHttpUrlShared(json.avatar)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Lichess",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "lichess.org",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://lichess.org/api/user/${e}`,
    buildDisplayUrl: (e) => `https://lichess.org/@/${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.username && !json?.disabled) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: json.username,
          bio: json.profile?.bio || [json.profile?.country, json.profile?.location].filter(Boolean).join(" · ")
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Scratch",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "scratch.mit.edu",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://api.scratch.mit.edu/users/${e}`,
    buildDisplayUrl: (e) => `https://scratch.mit.edu/users/${e}/`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json?.username) {
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: json.username,
          bio: [json.profile?.country, json.profile?.bio].filter(Boolean).join(" · "),
          avatar: sanitizeHttpUrlShared(json.profile?.images?.["90x90"])
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Speedrun.com",
    category: "Media",
    handleGroup: "noDot",
    ownHost: "speedrun.com",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://www.speedrun.com/api/v1/users/${e}`,
    buildDisplayUrl: (e) => `https://www.speedrun.com/users/${e}`,
    evaluate: ({ status, json }) => {
      const u = json?.data;
      if (status === 200 && u?.names?.international) {
        const extraUrls = [u.twitch?.uri, u.youtube?.uri, u.twitter?.uri].filter(Boolean);
        return {
          exists: true,
          confidence: 99,
          proofLevel: "API_CONFIRMED",
          title: u.names.international,
          bio: u.location?.country?.names?.international,
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Duolingo",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "duolingo.com",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://www.duolingo.com/2017-06-30/users?username=${e}`,
    buildDisplayUrl: (e) => `https://www.duolingo.com/profile/${e}`,
    evaluate: ({ status, json }) => {
      const u = json?.users?.[0];
      if (status === 200 && u?.username) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: u.name ? `${u.name} (${u.username})` : u.username,
          bio: [u.learningLanguage ? `Belajar: ${u.learningLanguage}` : null, u.streak ? `Streak ${u.streak}` : null]
            .filter(Boolean)
            .join(" · "),
          avatar: sanitizeHttpUrlShared(u.picture ? `https:${u.picture}/xxlarge` : undefined)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "AniList",
    category: "Community",
    handleGroup: "alnum",
    ownHost: "anilist.co",
    priority: "extended",
    buildUrl: (e) => `https://anilist.co/user/${e}/`,
    evaluate: ({ status, text, handle }) => {
      const lower = text.toLowerCase();
      if (status === 404 || lower.includes("page not found") || lower.includes("user not found")) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (status === 200 && lower.includes(handle.toLowerCase())) {
        return {
          exists: true,
          confidence: 86,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },

  // ==================== CORE SOCIAL & BIO-LINK PLATFORMS (MARKER VERIFIED) ====================
  {
    name: "TikTok",
    category: "Social",
    handleGroup: "general",
    ownHost: "tiktok.com",
    priority: "core",
    buildUrl: (e) => `https://www.tiktok.com/@${e}`,
    evaluate: ({ status, text, finalUrl }) => {
      const lower = text.toLowerCase();
      if (lower.includes("couldn't find this account") || lower.includes("page not available")) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (isWafOrChallenge(status, lower, finalUrl)) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "Proteksi anti-bot TikTok" };
      }
      if (status === 200 && (lower.includes(`"uniqueid"`) || lower.includes("followers"))) {
        return {
          exists: true,
          confidence: 91,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description") || extractMetaShared(text, "description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Twitter (X)",
    category: "Social",
    handleGroup: "noDot",
    ownHost: "x.com",
    priority: "core",
    buildUrl: (e) => `https://x.com/${e}`,
    evaluate: ({ status, text, finalUrl, handle }) => {
      const lower = text.toLowerCase();
      if (lower.includes("this account doesn’t exist") || lower.includes("this account doesn't exist")) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (isWafOrChallenge(status, lower, finalUrl) || finalUrl.toLowerCase().includes("/i/flow/login")) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "X/Twitter membutuhkan login" };
      }
      const title = extractTitleShared(text);
      const lowerTitle = (title || "").toLowerCase();
      const hasProfileMeta =
        Boolean(title) &&
        !["x", "twitter", "explore", "log in to x", "sign up for x"].includes(lowerTitle.trim()) &&
        (lowerTitle.includes(`(@${handle.toLowerCase()})`) || lowerTitle.includes("/ x") || lowerTitle.includes("on x"));
      if (status === 200 && hasProfileMeta && !lower.includes("something went wrong")) {
        return {
          exists: true,
          confidence: 88,
          proofLevel: "MARKER_VERIFIED",
          title,
          bio: extractMetaShared(text, "og:description")
        };
      }
      if (status === 200) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "X/Twitter hanya menampilkan shell JS tanpa sesi" };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Facebook",
    category: "Social",
    handleGroup: "general",
    ownHost: "facebook.com",
    priority: "core",
    buildUrl: (e) => `https://www.facebook.com/${e}`,
    evaluate: ({ status, text, finalUrl, handle }) => {
      const lower = text.toLowerCase();
      if (text.includes("This page isn't available") || lower.includes("halaman ini tidak tersedia")) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (isWafOrChallenge(status, lower, finalUrl)) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "Dibatasi login wall Facebook" };
      }
      if (status === 200 && lower.includes(handle.toLowerCase())) {
        return {
          exists: true,
          confidence: 84,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Telegram",
    category: "Social",
    handleGroup: "noDot",
    ownHost: "t.me",
    priority: "core",
    buildUrl: (e) => `https://t.me/${e}`,
    evaluate: ({ status, text }) => {
      if (
        status === 200 &&
        !text.includes('<meta property="og:title" content="Telegram: Contact">') &&
        (text.includes("tgme_page_title") || text.includes("tgme_page_extra"))
      ) {
        return {
          exists: true,
          confidence: 95,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Linktree",
    category: "Commerce",
    handleGroup: "general",
    ownHost: "linktr.ee",
    priority: "core",
    buildUrl: (e) => `https://linktr.ee/${e}`,
    evaluate: ({ status, text }) => {
      const lower = text.toLowerCase();
      if (
        status === 404 ||
        lower.includes("the page you’re looking for doesn’t exist") ||
        lower.includes("the page you're looking for doesn't exist")
      ) {
        return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
      }
      if (status === 200 && (text.includes("__NEXT_DATA__") || text.includes("profile-"))) {
        const extraUrls: string[] = [];
        const nextMatch = text.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
        if (nextMatch?.[1]) {
          try {
            const parsed = JSON.parse(nextMatch[1]);
            const links = parsed?.props?.pageProps?.links;
            if (Array.isArray(links)) {
              for (const l of links) {
                if (l?.url) extraUrls.push(String(l.url));
              }
            }
          } catch {
            // ignore JSON parse failure
          }
        }
        return {
          exists: true,
          confidence: 94,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image")),
          extraUrls
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "YouTube",
    category: "Media",
    handleGroup: "general",
    ownHost: "youtube.com",
    priority: "core",
    buildUrl: (e) => `https://www.youtube.com/@${e}`,
    evaluate: ({ status, text, finalUrl }) => {
      const lower = text.toLowerCase();
      if (status === 200 && !text.includes("404 Not Found") && !text.includes("This page isn't available") && text.includes("ytInitialData")) {
        return {
          exists: true,
          confidence: 94,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description") || extractMetaShared(text, "description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      if (isWafOrChallenge(status, lower, finalUrl)) {
        return {
          exists: false,
          blocked: true,
          confidence: 0,
          proofLevel: "LOGIN_WALL",
          note: "Dibatasi consent/rate-limit YouTube"
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Twitch",
    category: "Media",
    handleGroup: "noDot",
    ownHost: "twitch.tv",
    priority: "core",
    buildUrl: (e) => `https://www.twitch.tv/${e}`,
    evaluate: ({ status, text, handle }) => {
      const lower = text.toLowerCase();
      if (status === 200 && lower.includes(`"${handle.toLowerCase()}"`) && !lower.includes("unless you’ve got a time machine")) {
        return {
          exists: true,
          confidence: 86,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "LinkedIn",
    category: "Social",
    handleGroup: "noDot",
    ownHost: "linkedin.com",
    priority: "core",
    buildUrl: (e) => `https://www.linkedin.com/in/${e}/`,
    evaluate: ({ status, text, finalUrl }) => {
      if (isWafOrChallenge(status, text.toLowerCase(), finalUrl)) {
        return { exists: false, blocked: true, confidence: 0, proofLevel: "LOGIN_WALL", note: "Authwall LinkedIn — cek via Google Dork" };
      }
      if (status === 200 && text.toLowerCase().includes("linkedin.com/in/")) {
        return {
          exists: true,
          confidence: 88,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description")
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  {
    name: "Steam",
    category: "Media",
    handleGroup: "noDot",
    ownHost: "steamcommunity.com",
    priority: "core",
    buildUrl: (e) => `https://steamcommunity.com/id/${e}`,
    evaluate: ({ status, text }) => {
      if (status === 200 && !text.includes("The specified profile could not be found") && text.includes("actual_persona_name")) {
        return {
          exists: true,
          confidence: 95,
          proofLevel: "MARKER_VERIFIED",
          title: extractTitleShared(text),
          bio: extractMetaShared(text, "og:description"),
          avatar: sanitizeHttpUrlShared(extractMetaShared(text, "og:image"))
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },

  // ==================== EXTENDED CALIBRATED CATALOG (80+ ADDITIONAL SITES) ====================
  makeMarkerSite({ name: "Threads", category: "Social", handleGroup: "general", ownHost: "threads.net", priority: "core", buildUrl: (e) => `https://www.threads.net/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["sorry, this page isn't available", "page not found"] }),
  makeMarkerSite({ name: "SnackVideo", category: "Social", handleGroup: "general", ownHost: "snackvideo.com", priority: "core", buildUrl: (e) => `https://www.snackvideo.com/@${e}`, genericTitles: ["make everyone shine"], positiveMarkers: ["snackvideo"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["user not found"] }),
  makeMarkerSite({ name: "Likee", category: "Social", handleGroup: "general", ownHost: "likee.video", buildUrl: (e) => `https://likee.video/@${e}`, genericTitles: ["likee - short video community"], positiveMarkers: ["likee"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["user not found"] }),
  makeMarkerSite({ name: "Snapchat", category: "Social", handleGroup: "general", ownHost: "snapchat.com", buildUrl: (e) => `https://www.snapchat.com/add/${e}`, positiveMarkers: ["snapcode", "add me on snapchat", "bitmoji"], notFoundPhrases: ["sorry, we couldn't find"] }),
  makeMarkerSite({ name: "Tumblr", category: "Social", handleGroup: "subdomain", ownHost: "tumblr.com", buildUrl: (e) => `https://${e}.tumblr.com/`, notFoundPhrases: ["there's nothing here", "whatever you were looking for doesn't currently exist"], requireHandleInBodyOrUrl: true }),
  makeMarkerSite({ name: "VK", category: "Social", handleGroup: "noDot", ownHost: "vk.com", buildUrl: (e) => `https://vk.com/${e}`, notFoundPhrases: ["page not found", "404 not found"], requireHandleInBodyOrUrl: true }),
  makeMarkerSite({ name: "Minds", category: "Social", handleGroup: "noDot", ownHost: "minds.com", buildUrl: (e) => `https://www.minds.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Gab", category: "Social", handleGroup: "noDot", ownHost: "gab.com", buildUrl: (e) => `https://gab.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["the page you were looking for doesn't exist"] }),
  makeMarkerSite({ name: "Disqus", category: "Social", handleGroup: "noDot", ownHost: "disqus.com", buildUrl: (e) => `https://disqus.com/by/${e}/`, positiveMarkers: ["disqus-data", "user-profile"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Ask.fm", category: "Social", handleGroup: "noDot", ownHost: "ask.fm", buildUrl: (e) => `https://ask.fm/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["user not found"] }),
  makeMarkerSite({ name: "SlideShare", category: "Social", handleGroup: "noDot", ownHost: "slideshare.net", buildUrl: (e) => `https://www.slideshare.net/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "About.me", category: "Commerce", handleGroup: "general", ownHost: "about.me", priority: "core", buildUrl: (e) => `https://about.me/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Carrd", category: "Commerce", handleGroup: "subdomain", ownHost: "carrd.co", priority: "core", buildUrl: (e) => `https://${e}.carrd.co/`, strictStatusOnly: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Bento.me", category: "Commerce", handleGroup: "noDot", ownHost: "bento.me", priority: "core", buildUrl: (e) => `https://bento.me/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found", "bento doesn't exist"] }),
  makeMarkerSite({ name: "Bio.link", category: "Commerce", handleGroup: "noDot", ownHost: "bio.link", buildUrl: (e) => `https://bio.link/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Beacons.ai", category: "Commerce", handleGroup: "noDot", ownHost: "beacons.ai", buildUrl: (e) => `https://beacons.ai/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Substack", category: "Community", handleGroup: "subdomain", ownHost: "substack.com", priority: "core", buildUrl: (e) => `https://${e}.substack.com/`, positiveMarkers: ["substack", "subscribe"], notFoundPhrases: ["publication not found", "page not found"] }),
  makeMarkerSite({ name: "Medium", category: "Community", handleGroup: "general", ownHost: "medium.com", priority: "core", buildUrl: (e) => `https://medium.com/@${e}`, positiveMarkers: ["medium.com/@", "followers"], notFoundPhrases: ["404", "page not found", "user not found"] }),
  makeMarkerSite({ name: "Hashnode", category: "Developer", handleGroup: "noDot", ownHost: "hashnode.com", buildUrl: (e) => `https://hashnode.com/@${e}`, positiveMarkers: ["hashnode", "followers"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "WordPress", category: "Community", handleGroup: "subdomain", ownHost: "wordpress.com", buildUrl: (e) => `https://${e}.wordpress.com/`, notFoundPhrases: ["doesn’t exist", "doesn't exist", "do you want to register"], strictStatusOnly: true }),
  makeMarkerSite({ name: "Blogger", category: "Community", handleGroup: "subdomain", ownHost: "blogspot.com", buildUrl: (e) => `https://${e}.blogspot.com/`, positiveMarkers: ["blogger", "blogspot"], notFoundPhrases: ["blog not found"] }),
  makeMarkerSite({ name: "Wikipedia", category: "Community", handleGroup: "general", ownHost: "en.wikipedia.org", buildUrl: (e) => `https://en.wikipedia.org/wiki/User:${e}`, positiveMarkers: ["user:", "mediawiki"], notFoundPhrases: ["wikipedia does not have a user page with this exact name", "user account"] }),
  makeMarkerSite({ name: "Quora", category: "Community", handleGroup: "noDot", ownHost: "quora.com", buildUrl: (e) => `https://www.quora.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Wattpad", category: "Community", handleGroup: "noDot", ownHost: "wattpad.com", buildUrl: (e) => `https://www.wattpad.com/user/${e}`, positiveMarkers: ["wattpad", "followers"], notFoundPhrases: ["user not found", "page not found"] }),
  makeMarkerSite({ name: "Goodreads", category: "Community", handleGroup: "noDot", ownHost: "goodreads.com", buildUrl: (e) => `https://www.goodreads.com/${e}`, positiveMarkers: ["goodreads", "books"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "ProductHunt", category: "Community", handleGroup: "noDot", ownHost: "producthunt.com", buildUrl: (e) => `https://www.producthunt.com/@${e}`, positiveMarkers: ["product hunt"], notFoundPhrases: ["page not found", "we couldn't find"] }),
  {
    name: "Archive.org",
    category: "Community",
    handleGroup: "noDot",
    ownHost: "archive.org",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://archive.org/metadata/@${e}`,
    buildDisplayUrl: (e) => `https://archive.org/details/@${e}`,
    evaluate: ({ status, json }) => {
      if (status === 200 && json && !json.error && (json.created || json.dir || json.metadata?.identifier)) {
        return {
          exists: true,
          confidence: 97,
          proofLevel: "API_CONFIRMED",
          title: json.metadata?.title ? String(json.metadata.title) : `@${json.metadata?.identifier || ""}`,
          bio: json.metadata?.description ? String(json.metadata.description).slice(0, 180) : undefined
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  makeMarkerSite({ name: "Kaskus", category: "Community", handleGroup: "noDot", ownHost: "kaskus.co.id", priority: "core", buildUrl: (e) => `https://www.kaskus.co.id/profile/${e}`, genericTitles: ["berbagi hobi, berkomunitas", "kaskus - forum"], positiveMarkers: ["profile_id", "kaskuser", "cendol"], notFoundPhrases: ["halaman tidak ditemukan", "not found", "berbagi hobi, berkomunitas"] }),
  makeMarkerSite({ name: "Kumparan", category: "Community", handleGroup: "noDot", ownHost: "kumparan.com", priority: "core", buildUrl: (e) => `https://kumparan.com/${e}`, positiveMarkers: ["kumparan"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "halaman tidak ditemukan"] }),
  makeMarkerSite({ name: "Kompasiana", category: "Community", handleGroup: "noDot", ownHost: "kompasiana.com", priority: "core", buildUrl: (e) => `https://www.kompasiana.com/${e}`, positiveMarkers: ["kompasiana"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Vidio", category: "Media", handleGroup: "noDot", ownHost: "vidio.com", priority: "core", buildUrl: (e) => `https://www.vidio.com/@${e}`, positiveMarkers: ["vidio"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "halaman tidak ditemukan"] }),
  makeMarkerSite({ name: "MyAnimeList", category: "Community", handleGroup: "noDot", ownHost: "myanimelist.net", buildUrl: (e) => `https://myanimelist.net/profile/${e}`, positiveMarkers: ["anime list", "statistics"], notFoundPhrases: ["404 not found", "invalid profile"] }),
  makeMarkerSite({ name: "BoardGameGeek", category: "Community", handleGroup: "noDot", ownHost: "boardgamegeek.com", buildUrl: (e) => `https://boardgamegeek.com/user/${e}`, positiveMarkers: ["boardgamegeek"], notFoundPhrases: ["user not found"] }),
  makeMarkerSite({ name: "Roblox", category: "Media", handleGroup: "noDot", ownHost: "roblox.com", buildUrl: (e) => `https://www.roblox.com/user.aspx?username=${e}`, positiveMarkers: ["roblox"], notFoundPhrases: ["page cannot be found", "user not found"] }),
  makeMarkerSite({ name: "NameMC", category: "Media", handleGroup: "noDot", ownHost: "namemc.com", buildUrl: (e) => `https://namemc.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),

  // Developer Extended
  makeMarkerSite({ name: "CodePen", category: "Developer", handleGroup: "noDot", ownHost: "codepen.io", priority: "core", buildUrl: (e) => `https://codepen.io/${e}`, positiveMarkers: ["codepen"], notFoundPhrases: ["404", "sorry, couldn't find that pen"] }),
  makeMarkerSite({ name: "Replit", category: "Developer", handleGroup: "noDot", ownHost: "replit.com", priority: "core", buildUrl: (e) => `https://replit.com/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found", "404"] }),
  makeMarkerSite({ name: "Kaggle", category: "Developer", handleGroup: "alnum", ownHost: "kaggle.com", buildUrl: (e) => `https://www.kaggle.com/${e}`, positiveMarkers: ["kaggle"], notFoundPhrases: ["404 - page not found"] }),
  makeMarkerSite({ name: "HuggingFace", category: "Developer", handleGroup: "noDot", ownHost: "huggingface.co", priority: "core", buildUrl: (e) => `https://huggingface.co/${e}`, positiveMarkers: ["hugging face", "models"], notFoundPhrases: ["sorry, we can't find the page"] }),
  makeMarkerSite({ name: "Bitbucket", category: "Developer", handleGroup: "noDot", ownHost: "bitbucket.org", buildUrl: (e) => `https://bitbucket.org/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["that link has no power here", "page not found"] }),
  makeMarkerSite({ name: "SourceForge", category: "Developer", handleGroup: "alnum", ownHost: "sourceforge.net", buildUrl: (e) => `https://sourceforge.net/u/${e}/profile/`, positiveMarkers: ["sourceforge"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Gitee", category: "Developer", handleGroup: "noDot", ownHost: "gitee.com", buildUrl: (e) => `https://gitee.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Codeberg", category: "Developer", handleGroup: "noDot", ownHost: "codeberg.org", buildUrl: (e) => `https://codeberg.org/${e}`, positiveMarkers: ["codeberg", "repositories"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Launchpad", category: "Developer", handleGroup: "noDot", ownHost: "launchpad.net", buildUrl: (e) => `https://launchpad.net/~${e}`, positiveMarkers: ["launchpad"], notFoundPhrases: ["does not exist"] }),
  makeMarkerSite({ name: "LeetCode", category: "Developer", handleGroup: "noDot", ownHost: "leetcode.com", buildUrl: (e) => `https://leetcode.com/u/${e}/`, positiveMarkers: ["leetcode"], notFoundPhrases: ["page not found", "user does not exist"] }),
  {
    name: "HackerRank",
    category: "Developer",
    handleGroup: "noDot",
    ownHost: "hackerrank.com",
    priority: "extended",
    acceptJson: true,
    buildUrl: (e) => `https://www.hackerrank.com/rest/contests/master/hackers/${e}/profile`,
    buildDisplayUrl: (e) => `https://www.hackerrank.com/profile/${e}`,
    evaluate: ({ status, json }) => {
      const m = json?.model;
      if (status === 200 && m?.username) {
        return {
          exists: true,
          confidence: 98,
          proofLevel: "API_CONFIRMED",
          title: m.name ? `${m.name} (@${m.username})` : `@${m.username}`,
          bio: m.short_bio || [m.country, m.school, m.company].filter(Boolean).join(" · ") || undefined,
          avatar: sanitizeHttpUrlShared(m.avatar),
          extraUrls: [m.website, m.linkedin_url, m.github_url].filter(Boolean)
        };
      }
      return { exists: false, confidence: 0, proofLevel: "NOT_FOUND" };
    }
  },
  makeMarkerSite({ name: "TryHackMe", category: "Security", handleGroup: "noDot", ownHost: "tryhackme.com", priority: "core", buildUrl: (e) => `https://tryhackme.com/p/${e}`, positiveMarkers: ["tryhackme"], notFoundPhrases: ["user does not exist", "page not found"] }),
  makeMarkerSite({ name: "HackerOne", category: "Security", handleGroup: "noDot", ownHost: "hackerone.com", priority: "core", buildUrl: (e) => `https://hackerone.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Bugcrowd", category: "Security", handleGroup: "noDot", ownHost: "bugcrowd.com", buildUrl: (e) => `https://bugcrowd.com/${e}`, positiveMarkers: ["bugcrowd"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Pastebin", category: "Security", handleGroup: "noDot", ownHost: "pastebin.com", priority: "core", buildUrl: (e) => `https://pastebin.com/u/${e}`, positiveMarkers: ["pastebin", "public pastes"], notFoundPhrases: ["this page is no longer available", "not found"] }),
  makeMarkerSite({ name: "Rentry", category: "Security", handleGroup: "noDot", ownHost: "rentry.co", buildUrl: (e) => `https://rentry.co/${e}`, strictStatusOnly: true, notFoundPhrases: ["404 not found"] }),
  makeMarkerSite({ name: "Hackaday", category: "Developer", handleGroup: "noDot", ownHost: "hackaday.io", buildUrl: (e) => `https://hackaday.io/${e}`, positiveMarkers: ["hackaday"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Instructables", category: "Developer", handleGroup: "noDot", ownHost: "instructables.com", buildUrl: (e) => `https://www.instructables.com/member/${e}/`, positiveMarkers: ["instructables"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Exercism", category: "Developer", handleGroup: "noDot", ownHost: "exercism.org", buildUrl: (e) => `https://exercism.org/profiles/${e}`, positiveMarkers: ["exercism"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Observable", category: "Developer", handleGroup: "noDot", ownHost: "observablehq.com", buildUrl: (e) => `https://observablehq.com/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Glitch", category: "Developer", handleGroup: "noDot", ownHost: "glitch.com", buildUrl: (e) => `https://glitch.com/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),

  // Media Extended
  makeMarkerSite({ name: "Pinterest", category: "Media", handleGroup: "noDot", ownHost: "pinterest.com", priority: "core", buildUrl: (e) => `https://www.pinterest.com/${e}/`, positiveMarkers: ["pinterest"], notFoundPhrases: ["user not found", "page not found"] }),
  makeMarkerSite({ name: "Spotify", category: "Media", handleGroup: "general", ownHost: "open.spotify.com", buildUrl: (e) => `https://open.spotify.com/user/${e}`, genericTitles: ["spotify – web player", "spotify - web player", "web player: music for everyone"], positiveMarkers: ['property="og:type" content="profile"', "open.spotify.com/user/"], notFoundPhrases: ["page not found", "couldn't find that page"] }),
  makeMarkerSite({ name: "SoundCloud", category: "Media", handleGroup: "noDot", ownHost: "soundcloud.com", buildUrl: (e) => `https://soundcloud.com/${e}`, positiveMarkers: ["soundcloud://users:", "followers"], notFoundPhrases: ["we can’t find that user", "we can't find that user"] }),
  makeMarkerSite({ name: "Bandcamp", category: "Media", handleGroup: "subdomain", ownHost: "bandcamp.com", buildUrl: (e) => `https://${e}.bandcamp.com/`, positiveMarkers: ["bandcamp"], notFoundPhrases: ["sorry, that something isn't here"] }),
  makeMarkerSite({ name: "Mixcloud", category: "Media", handleGroup: "noDot", ownHost: "mixcloud.com", buildUrl: (e) => `https://www.mixcloud.com/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Behance", category: "Media", handleGroup: "noDot", ownHost: "behance.net", priority: "core", buildUrl: (e) => `https://www.behance.net/${e}`, positiveMarkers: ["behance"], notFoundPhrases: ["oops! we can’t find that page", "oops! we can't find that page"] }),
  makeMarkerSite({ name: "Dribbble", category: "Media", handleGroup: "noDot", ownHost: "dribbble.com", priority: "core", buildUrl: (e) => `https://dribbble.com/${e}`, positiveMarkers: ["dribbble"], notFoundPhrases: ["whoops, that page is gone"] }),
  makeMarkerSite({ name: "DeviantArt", category: "Media", handleGroup: "noDot", ownHost: "deviantart.com", buildUrl: (e) => `https://www.deviantart.com/${e}`, positiveMarkers: ["deviantart"], notFoundPhrases: ["deviantart: 404", "llama not found"] }),
  makeMarkerSite({ name: "ArtStation", category: "Media", handleGroup: "noDot", ownHost: "artstation.com", buildUrl: (e) => `https://www.artstation.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Flickr", category: "Media", handleGroup: "general", ownHost: "flickr.com", buildUrl: (e) => `https://www.flickr.com/people/${e}/`, positiveMarkers: ["flickr"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "500px", category: "Media", handleGroup: "noDot", ownHost: "500px.com", buildUrl: (e) => `https://500px.com/p/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Unsplash", category: "Media", handleGroup: "noDot", ownHost: "unsplash.com", buildUrl: (e) => `https://unsplash.com/@${e}`, positiveMarkers: ["unsplash"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Pexels", category: "Media", handleGroup: "noDot", ownHost: "pexels.com", buildUrl: (e) => `https://www.pexels.com/@${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Vimeo", category: "Media", handleGroup: "noDot", ownHost: "vimeo.com", buildUrl: (e) => `https://vimeo.com/${e}`, positiveMarkers: ["vimeo"], notFoundPhrases: ["sorry, we couldn’t find that page", "sorry, we couldn't find that page"] }),
  makeMarkerSite({ name: "Dailymotion", category: "Media", handleGroup: "noDot", ownHost: "dailymotion.com", buildUrl: (e) => `https://www.dailymotion.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Rumble", category: "Media", handleGroup: "noDot", ownHost: "rumble.com", buildUrl: (e) => `https://rumble.com/user/${e}`, positiveMarkers: ["rumble"], notFoundPhrases: ["404 - not found"] }),
  makeMarkerSite({ name: "Last.fm", category: "Media", handleGroup: "noDot", ownHost: "last.fm", buildUrl: (e) => `https://www.last.fm/user/${e}`, positiveMarkers: ["scrobbles", "last.fm"], notFoundPhrases: ["user not found"] }),
  makeMarkerSite({ name: "Letterboxd", category: "Media", handleGroup: "noDot", ownHost: "letterboxd.com", buildUrl: (e) => `https://letterboxd.com/${e}/`, positiveMarkers: ["letterboxd", "films"], notFoundPhrases: ["sorry, we can’t find the page", "page not found"] }),
  makeMarkerSite({ name: "Trakt", category: "Media", handleGroup: "noDot", ownHost: "trakt.tv", buildUrl: (e) => `https://trakt.tv/users/${e}`, positiveMarkers: ["trakt"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Imgur", category: "Media", handleGroup: "noDot", ownHost: "imgur.com", buildUrl: (e) => `https://imgur.com/user/${e}`, genericTitles: ["imgur: the magic of the internet"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["Zoinks! You've taken a wrong turn"] }),
  makeMarkerSite({ name: "Giphy", category: "Media", handleGroup: "noDot", ownHost: "giphy.com", buildUrl: (e) => `https://giphy.com/${e}`, genericTitles: ["gifs - find & share on giphy", "giphy - be animated"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "gifs - find & share on giphy"] }),
  makeMarkerSite({ name: "Pixiv", category: "Media", handleGroup: "alnum", ownHost: "pixiv.net", buildUrl: (e) => `https://www.pixiv.net/en/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["user has left pixiv", "error has occurred"] }),
  makeMarkerSite({ name: "Newgrounds", category: "Media", handleGroup: "subdomain", ownHost: "newgrounds.com", buildUrl: (e) => `https://${e}.newgrounds.com/`, positiveMarkers: ["newgrounds"], notFoundPhrases: ["could not find a user"] }),
  makeMarkerSite({ name: "Sketchfab", category: "Media", handleGroup: "noDot", ownHost: "sketchfab.com", buildUrl: (e) => `https://sketchfab.com/${e}`, positiveMarkers: ["sketchfab"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Thingiverse", category: "Media", handleGroup: "noDot", ownHost: "thingiverse.com", buildUrl: (e) => `https://www.thingiverse.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404"] }),
  makeMarkerSite({ name: "AudioMack", category: "Media", handleGroup: "noDot", ownHost: "audiomack.com", buildUrl: (e) => `https://audiomack.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),

  // Commerce & Creator Platforms
  makeMarkerSite({ name: "Patreon", category: "Commerce", handleGroup: "noDot", ownHost: "patreon.com", priority: "core", buildUrl: (e) => `https://www.patreon.com/${e}`, positiveMarkers: ["patreon"], notFoundPhrases: ["that page couldn't be found", "page not found"] }),
  makeMarkerSite({ name: "Ko-fi", category: "Commerce", handleGroup: "noDot", ownHost: "ko-fi.com", priority: "core", buildUrl: (e) => `https://ko-fi.com/${e}`, positiveMarkers: ["ko-fi"], notFoundPhrases: ["page could not be found"] }),
  makeMarkerSite({ name: "BuyMeACoffee", category: "Commerce", handleGroup: "noDot", ownHost: "buymeacoffee.com", buildUrl: (e) => `https://www.buymeacoffee.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Gumroad", category: "Commerce", handleGroup: "subdomain", ownHost: "gumroad.com", buildUrl: (e) => `https://${e}.gumroad.com/`, positiveMarkers: ["gumroad"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Fiverr", category: "Commerce", handleGroup: "noDot", ownHost: "fiverr.com", buildUrl: (e) => `https://www.fiverr.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Etsy", category: "Commerce", handleGroup: "alnum", ownHost: "etsy.com", buildUrl: (e) => `https://www.etsy.com/shop/${e}`, positiveMarkers: ["etsy.com/shop/"], notFoundPhrases: ["uh oh! sorry, the page you were looking for was not found"] }),
  makeMarkerSite({ name: "Tokopedia", category: "Commerce", handleGroup: "noDot", ownHost: "tokopedia.com", priority: "core", buildUrl: (e) => `https://www.tokopedia.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "waduh, tujuanmu nggak ada"] }),
  makeMarkerSite({ name: "Bukalapak", category: "Commerce", handleGroup: "noDot", ownHost: "bukalapak.com", buildUrl: (e) => `https://www.bukalapak.com/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "pelapak tidak ditemukan"] }),
  makeMarkerSite({ name: "Shopee ID", category: "Commerce", handleGroup: "noDot", ownHost: "shopee.co.id", priority: "core", buildUrl: (e) => `https://shopee.co.id/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["toko tidak ditemukan", "page not found"] }),
  makeMarkerSite({ name: "Lazada ID", category: "Commerce", handleGroup: "noDot", ownHost: "lazada.co.id", buildUrl: (e) => `https://www.lazada.co.id/shop/${e}`, positiveMarkers: ["lazada"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "toko tidak ditemukan", "page not found"] }),
  makeMarkerSite({ name: "Blibli", category: "Commerce", handleGroup: "noDot", ownHost: "blibli.com", buildUrl: (e) => `https://www.blibli.com/merchant/${e}`, positiveMarkers: ["blibli"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Carousell ID", category: "Commerce", handleGroup: "noDot", ownHost: "id.carousell.com", priority: "core", buildUrl: (e) => `https://id.carousell.com/u/${e}/`, positiveMarkers: ["carousell"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Itemku", category: "Commerce", handleGroup: "noDot", ownHost: "itemku.com", buildUrl: (e) => `https://itemku.com/t/${e}`, positiveMarkers: ["itemku"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["toko tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Fastwork ID", category: "Commerce", handleGroup: "noDot", ownHost: "fastwork.id", buildUrl: (e) => `https://fastwork.id/user/${e}`, positiveMarkers: ["fastwork"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Sribu", category: "Commerce", handleGroup: "noDot", ownHost: "sribu.com", buildUrl: (e) => `https://www.sribu.com/id/users/${e}`, positiveMarkers: ["sribu"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "KaryaKarsa", category: "Commerce", handleGroup: "noDot", ownHost: "karyakarsa.com", priority: "core", buildUrl: (e) => `https://karyakarsa.com/${e}`, genericTitles: ["404 not found"], positiveMarkers: ["karyakarsa"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404 not found", "halaman tidak ditemukan"] }),
  makeMarkerSite({ name: "Lynk.id", category: "Commerce", handleGroup: "noDot", ownHost: "lynk.id", priority: "core", buildUrl: (e) => `https://lynk.id/${e}`, genericTitles: ["not found | lynk"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found | lynk", "page not found"] }),
  makeMarkerSite({ name: "S.id", category: "Commerce", handleGroup: "noDot", ownHost: "s.id", priority: "core", buildUrl: (e) => `https://s.id/${e}`, positiveMarkers: ["s.id"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found", "halaman tidak ditemukan"] }),
  makeMarkerSite({ name: "Milkshake", category: "Commerce", handleGroup: "noDot", ownHost: "msha.ke", buildUrl: (e) => `https://msha.ke/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Saweria", category: "Commerce", handleGroup: "noDot", ownHost: "saweria.co", priority: "core", buildUrl: (e) => `https://saweria.co/${e}`, positiveMarkers: ["saweria"], notFoundPhrases: ["user not found", "tidak ditemukan"] }),
  makeMarkerSite({ name: "Trakteer", category: "Commerce", handleGroup: "noDot", ownHost: "trakteer.id", priority: "core", buildUrl: (e) => `https://trakteer.id/${e}`, positiveMarkers: ["trakteer"], notFoundPhrases: ["halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Itch.io", category: "Commerce", handleGroup: "subdomain", ownHost: "itch.io", buildUrl: (e) => `https://${e}.itch.io/`, positiveMarkers: ["itch.io"], notFoundPhrases: ["404", "couldn't find that page"] }),
  makeMarkerSite({ name: "OpenSea", category: "Commerce", handleGroup: "noDot", ownHost: "opensea.io", buildUrl: (e) => `https://opensea.io/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["this page is lost"] }),
  makeMarkerSite({ name: "Poshmark", category: "Commerce", handleGroup: "noDot", ownHost: "poshmark.com", buildUrl: (e) => `https://poshmark.com/closet/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Sociabuzz", category: "Commerce", handleGroup: "noDot", ownHost: "sociabuzz.com", buildUrl: (e) => `https://sociabuzz.com/${e}`, positiveMarkers: ["sociabuzz"], notFoundPhrases: ["tidak ditemukan", "404"] }),

  // Additional Community & Tech Sites
  makeMarkerSite({ name: "SpeakerDeck", category: "Community", handleGroup: "noDot", ownHost: "speakerdeck.com", buildUrl: (e) => `https://speakerdeck.com/${e}`, positiveMarkers: ["speaker deck"], notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Slides.com", category: "Community", handleGroup: "noDot", ownHost: "slides.com", buildUrl: (e) => `https://slides.com/${e}`, positiveMarkers: ["slides.com"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Grabcad", category: "Developer", handleGroup: "noDot", ownHost: "grabcad.com", buildUrl: (e) => `https://grabcad.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "Flipboard", category: "Community", handleGroup: "noDot", ownHost: "flipboard.com", buildUrl: (e) => `https://flipboard.com/@${e}`, positiveMarkers: ["flipboard"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Issuu", category: "Media", handleGroup: "noDot", ownHost: "issuu.com", buildUrl: (e) => `https://issuu.com/${e}`, positiveMarkers: ["issuu"], notFoundPhrases: ["we couldn't find the page"] }),
  makeMarkerSite({ name: "Scribd", category: "Community", handleGroup: "noDot", ownHost: "scribd.com", buildUrl: (e) => `https://www.scribd.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Genius", category: "Media", handleGroup: "noDot", ownHost: "genius.com", buildUrl: (e) => `https://genius.com/${e}`, positiveMarkers: ["genius"], notFoundPhrases: ["404", "oops! page not found"] }),
  makeMarkerSite({ name: "Discogs", category: "Media", handleGroup: "noDot", ownHost: "discogs.com", buildUrl: (e) => `https://www.discogs.com/user/${e}`, positiveMarkers: ["discogs"], notFoundPhrases: ["404! oh no", "user not found"] }),
  makeMarkerSite({ name: "Untappd", category: "Community", handleGroup: "noDot", ownHost: "untappd.com", buildUrl: (e) => `https://untappd.com/user/${e}`, positiveMarkers: ["untappd"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Strava", category: "Community", handleGroup: "noDot", ownHost: "strava.com", buildUrl: (e) => `https://www.strava.com/athletes/${e}`, positiveMarkers: ["strava"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "Sporcle", category: "Community", handleGroup: "noDot", ownHost: "sporcle.com", buildUrl: (e) => `https://www.sporcle.com/user/${e}/`, positiveMarkers: ["sporcle"], notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "BoredPanda", category: "Community", handleGroup: "noDot", ownHost: "boredpanda.com", buildUrl: (e) => `https://www.boredpanda.com/author/${e}/`, positiveMarkers: ["bored panda"], notFoundPhrases: ["page not found"] }),

  // ==================== BATCH 2: +165 CALIBRATED GLOBAL & INDONESIA PLATFORMS (310+ TOTAL) ====================
  // Developer, DevOps & Academic (+55)
  makeMarkerSite({ name: "Dicoding ID", category: "Developer", handleGroup: "noDot", ownHost: "dicoding.com", priority: "core", buildUrl: (e) => `https://www.dicoding.com/users/${e}`, positiveMarkers: ["dicoding"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan", "page not found"] }),
  makeMarkerSite({ name: "BuildWithAngga", category: "Developer", handleGroup: "noDot", ownHost: "buildwithangga.com", buildUrl: (e) => `https://buildwithangga.com/${e}`, positiveMarkers: ["buildwithangga"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "CodePolitan", category: "Developer", handleGroup: "noDot", ownHost: "codepolitan.com", buildUrl: (e) => `https://www.codepolitan.com/user/${e}`, positiveMarkers: ["codepolitan"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "Figma", category: "Developer", handleGroup: "noDot", ownHost: "figma.com", priority: "core", buildUrl: (e) => `https://www.figma.com/@${e}`, positiveMarkers: ["figma"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "CodeSandbox", category: "Developer", handleGroup: "noDot", ownHost: "codesandbox.io", buildUrl: (e) => `https://codesandbox.io/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found", "404"] }),
  makeMarkerSite({ name: "StackBlitz", category: "Developer", handleGroup: "noDot", ownHost: "stackblitz.com", buildUrl: (e) => `https://stackblitz.com/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "JSFiddle", category: "Developer", handleGroup: "noDot", ownHost: "jsfiddle.net", buildUrl: (e) => `https://jsfiddle.net/user/${e}/`, positiveMarkers: ["jsfiddle"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Daily.dev", category: "Developer", handleGroup: "noDot", ownHost: "app.daily.dev", buildUrl: (e) => `https://app.daily.dev/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Peerlist", category: "Developer", handleGroup: "noDot", ownHost: "peerlist.io", buildUrl: (e) => `https://peerlist.io/${e}`, positiveMarkers: ["peerlist"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Holopin", category: "Developer", handleGroup: "noDot", ownHost: "holopin.io", buildUrl: (e) => `https://holopin.io/@${e}`, positiveMarkers: ["holopin"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "user not found"] }),
  makeMarkerSite({ name: "Packagist", category: "Developer", handleGroup: "noDot", ownHost: "packagist.org", buildUrl: (e) => `https://packagist.org/users/${e}/`, positiveMarkers: ["packagist"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "NuGet", category: "Developer", handleGroup: "noDot", ownHost: "nuget.org", buildUrl: (e) => `https://www.nuget.org/profiles/${e}`, positiveMarkers: ["nuget"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Hex.pm", category: "Developer", handleGroup: "noDot", ownHost: "hex.pm", buildUrl: (e) => `https://hex.pm/users/${e}`, positiveMarkers: ["hex.pm", "packages"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Pub.dev", category: "Developer", handleGroup: "noDot", ownHost: "pub.dev", buildUrl: (e) => `https://pub.dev/publishers/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Snapcraft", category: "Developer", handleGroup: "noDot", ownHost: "snapcraft.io", buildUrl: (e) => `https://snapcraft.io/publisher/${e}`, positiveMarkers: ["snapcraft"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Arch AUR", category: "Developer", handleGroup: "noDot", ownHost: "aur.archlinux.org", buildUrl: (e) => `https://aur.archlinux.org/account/${e}`, positiveMarkers: ["aur"], notFoundPhrases: ["account could not be found"] }),
  makeMarkerSite({ name: "Fedora", category: "Developer", handleGroup: "noDot", ownHost: "fedoraproject.org", buildUrl: (e) => `https://accounts.fedoraproject.org/user/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found", "404"] }),
  makeMarkerSite({ name: "Debian Salsa", category: "Developer", handleGroup: "noDot", ownHost: "salsa.debian.org", buildUrl: (e) => `https://salsa.debian.org/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "NotABug", category: "Developer", handleGroup: "noDot", ownHost: "notabug.org", buildUrl: (e) => `https://notabug.org/${e}`, positiveMarkers: ["repositories"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Framagit", category: "Developer", handleGroup: "noDot", ownHost: "framagit.org", buildUrl: (e) => `https://framagit.org/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "GitFlic", category: "Developer", handleGroup: "noDot", ownHost: "gitflic.ru", buildUrl: (e) => `https://gitflic.ru/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "AtCoder", category: "Developer", handleGroup: "noDot", ownHost: "atcoder.jp", buildUrl: (e) => `https://atcoder.jp/users/${e}`, positiveMarkers: ["atcoder"], notFoundPhrases: ["404", "user not found"] }),
  makeMarkerSite({ name: "CodeChef", category: "Developer", handleGroup: "noDot", ownHost: "codechef.com", buildUrl: (e) => `https://www.codechef.com/users/${e}`, positiveMarkers: ["codechef"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Topcoder", category: "Developer", handleGroup: "noDot", ownHost: "topcoder.com", buildUrl: (e) => `https://www.topcoder.com/members/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "GeeksforGeeks", category: "Developer", handleGroup: "noDot", ownHost: "geeksforgeeks.org", buildUrl: (e) => `https://www.geeksforgeeks.org/user/${e}/`, positiveMarkers: ["geeksforgeeks"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Spoj", category: "Developer", handleGroup: "noDot", ownHost: "spoj.com", buildUrl: (e) => `https://www.spoj.com/users/${e}/`, positiveMarkers: ["spoj"], notFoundPhrases: ["does not exist", "404"] }),
  makeMarkerSite({ name: "Coderwall", category: "Developer", handleGroup: "noDot", ownHost: "coderwall.com", buildUrl: (e) => `https://coderwall.com/${e}`, positiveMarkers: ["coderwall"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Sourcerer", category: "Developer", handleGroup: "noDot", ownHost: "sourcerer.io", buildUrl: (e) => `https://sourcerer.io/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Postman", category: "Developer", handleGroup: "noDot", ownHost: "postman.com", buildUrl: (e) => `https://www.postman.com/${e}`, positiveMarkers: ["postman"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Streamlit", category: "Developer", handleGroup: "noDot", ownHost: "share.streamlit.io", buildUrl: (e) => `https://share.streamlit.io/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Weights&Biases", category: "Developer", handleGroup: "noDot", ownHost: "wandb.ai", buildUrl: (e) => `https://wandb.ai/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Civitai", category: "Developer", handleGroup: "noDot", ownHost: "civitai.com", buildUrl: (e) => `https://civitai.com/user/${e}`, positiveMarkers: ["civitai"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "user not found"] }),
  makeMarkerSite({ name: "Roboflow", category: "Developer", handleGroup: "noDot", ownHost: "universe.roboflow.com", buildUrl: (e) => `https://universe.roboflow.com/${e}`, positiveMarkers: ["roboflow"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "OpenCollective", category: "Developer", handleGroup: "noDot", ownHost: "opencollective.com", buildUrl: (e) => `https://opencollective.com/${e}`, positiveMarkers: ["open collective"], notFoundPhrases: ["page not found", "not found"] }),
  makeMarkerSite({ name: "Modrinth", category: "Developer", handleGroup: "noDot", ownHost: "modrinth.com", buildUrl: (e) => `https://modrinth.com/user/${e}`, positiveMarkers: ["modrinth"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "CurseForge", category: "Developer", handleGroup: "noDot", ownHost: "curseforge.com", buildUrl: (e) => `https://www.curseforge.com/members/${e}`, positiveMarkers: ["curseforge"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "NexusMods", category: "Developer", handleGroup: "noDot", ownHost: "nexusmods.com", buildUrl: (e) => `https://www.nexusmods.com/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found", "could not be found"] }),
  makeMarkerSite({ name: "LottieFiles", category: "Developer", handleGroup: "noDot", ownHost: "lottiefiles.com", buildUrl: (e) => `https://lottiefiles.com/${e}`, positiveMarkers: ["lottiefiles"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Devpost", category: "Developer", handleGroup: "noDot", ownHost: "devpost.com", buildUrl: (e) => `https://devpost.com/${e}`, positiveMarkers: ["devpost"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Hackster.io", category: "Developer", handleGroup: "noDot", ownHost: "hackster.io", buildUrl: (e) => `https://www.hackster.io/${e}`, positiveMarkers: ["hackster"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "ArduinoHub", category: "Developer", handleGroup: "noDot", ownHost: "projecthub.arduino.cc", buildUrl: (e) => `https://projecthub.arduino.cc/${e}`, positiveMarkers: ["arduino"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Cults3D", category: "Developer", handleGroup: "noDot", ownHost: "cults3d.com", buildUrl: (e) => `https://cults3d.com/en/users/${e}`, positiveMarkers: ["cults"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Printables", category: "Developer", handleGroup: "noDot", ownHost: "printables.com", buildUrl: (e) => `https://www.printables.com/@${e}`, positiveMarkers: ["printables"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "MyMiniFactory", category: "Developer", handleGroup: "noDot", ownHost: "myminifactory.com", buildUrl: (e) => `https://www.myminifactory.com/users/${e}`, positiveMarkers: ["myminifactory"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Credly", category: "Developer", handleGroup: "noDot", ownHost: "credly.com", buildUrl: (e) => `https://www.credly.com/users/${e}`, positiveMarkers: ["credly"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Academia.edu", category: "Developer", handleGroup: "noDot", ownHost: "independent.academia.edu", buildUrl: (e) => `https://independent.academia.edu/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "ResearchGate", category: "Developer", handleGroup: "noDot", ownHost: "researchgate.net", buildUrl: (e) => `https://www.researchgate.net/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "OSF.io", category: "Developer", handleGroup: "noDot", ownHost: "osf.io", buildUrl: (e) => `https://osf.io/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "DZone", category: "Developer", handleGroup: "noDot", ownHost: "dzone.com", buildUrl: (e) => `https://dzone.com/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "SitePoint", category: "Developer", handleGroup: "noDot", ownHost: "sitepoint.com", buildUrl: (e) => `https://www.sitepoint.com/community/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["oops! that page doesn't exist", "not found"] }),
  makeMarkerSite({ name: "WordPress.org", category: "Developer", handleGroup: "noDot", ownHost: "profiles.wordpress.org", buildUrl: (e) => `https://profiles.wordpress.org/${e}/`, positiveMarkers: ["wordpress.org"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "user not found"] }),
  makeMarkerSite({ name: "CPAN", category: "Developer", handleGroup: "noDot", ownHost: "metacpan.org", buildUrl: (e) => `https://metacpan.org/author/${e.toUpperCase()}`, positiveMarkers: ["metacpan"], notFoundPhrases: ["not found", "404"] }),
  makeMarkerSite({ name: "Terraform", category: "Developer", handleGroup: "noDot", ownHost: "registry.terraform.io", buildUrl: (e) => `https://registry.terraform.io/namespaces/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "HuggingFace Spaces", category: "Developer", handleGroup: "noDot", ownHost: "huggingface.co", buildUrl: (e) => `https://huggingface.co/${e}/spaces`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["sorry, we can't find"] }),
  makeMarkerSite({ name: "ReverbNation", category: "Media", handleGroup: "noDot", ownHost: "reverbnation.com", buildUrl: (e) => `https://www.reverbnation.com/${e}`, positiveMarkers: ["reverbnation"], notFoundPhrases: ["page not found", "404"] }),

  // Security, CTF & Threat Intel (+22)
  makeMarkerSite({ name: "HackTheBox", category: "Security", handleGroup: "noDot", ownHost: "app.hackthebox.com", priority: "core", buildUrl: (e) => `https://app.hackthebox.com/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "RootMe", category: "Security", handleGroup: "noDot", ownHost: "root-me.org", buildUrl: (e) => `https://www.root-me.org/${e}`, positiveMarkers: ["root-me"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Intigriti", category: "Security", handleGroup: "noDot", ownHost: "app.intigriti.com", buildUrl: (e) => `https://app.intigriti.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "YesWeHack", category: "Security", handleGroup: "noDot", ownHost: "yeswehack.com", buildUrl: (e) => `https://yeswehack.com/hunters/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Immunefi", category: "Security", handleGroup: "noDot", ownHost: "immunefi.com", buildUrl: (e) => `https://immunefi.com/profile/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "CTFtime", category: "Security", handleGroup: "noDot", ownHost: "ctftime.org", buildUrl: (e) => `https://ctftime.org/user/${e}`, positiveMarkers: ["ctftime"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "PentesterLab", category: "Security", handleGroup: "noDot", ownHost: "pentesterlab.com", buildUrl: (e) => `https://pentesterlab.com/profile/${e}`, positiveMarkers: ["pentesterlab"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "PicoCTF", category: "Security", handleGroup: "noDot", ownHost: "play.picoctf.org", buildUrl: (e) => `https://play.picoctf.org/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "RingZer0", category: "Security", handleGroup: "noDot", ownHost: "ringzer0ctf.com", buildUrl: (e) => `https://ringzer0ctf.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "WeChall", category: "Security", handleGroup: "noDot", ownHost: "wechall.net", buildUrl: (e) => `https://www.wechall.net/profile/${e}`, positiveMarkers: ["wechall"], notFoundPhrases: ["user unknown", "not found"] }),
  makeMarkerSite({ name: "Ghostbin", category: "Security", handleGroup: "noDot", ownHost: "ghostbin.site", buildUrl: (e) => `https://ghostbin.site/${e}`, strictStatusOnly: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Doxbin", category: "Security", handleGroup: "noDot", ownHost: "doxbin.org", buildUrl: (e) => `https://doxbin.org/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "HackerTarget", category: "Security", handleGroup: "noDot", ownHost: "hackertarget.com", buildUrl: (e) => `https://hackertarget.com/author/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Launchpad PGP", category: "Security", handleGroup: "noDot", ownHost: "keyserver.ubuntu.com", buildUrl: (e) => `https://keyserver.ubuntu.com/pks/lookup?search=${e}&op=index`, positiveMarkers: ["public key server", "pub  "], notFoundPhrases: ["no results found", "not found"] }),
  makeMarkerSite({ name: "Proton", category: "Security", handleGroup: "noDot", ownHost: "proton.me", buildUrl: (e) => `https://api.protonmail.ch/pks/lookup?op=get&search=${e}@proton.me`, positiveMarkers: ["begin pgp public key block"], notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "HackerOne Disclosed", category: "Security", handleGroup: "noDot", ownHost: "hackerone.com", buildUrl: (e) => `https://hackerone.com/${e}/thanks`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "SecurityTrails", category: "Security", handleGroup: "noDot", ownHost: "securitytrails.com", buildUrl: (e) => `https://securitytrails.com/domain/${e}.com`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "BleepingComputer", category: "Security", handleGroup: "noDot", ownHost: "bleepingcomputer.com", buildUrl: (e) => `https://www.bleepingcomputer.com/forums/user/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["we could not find", "404"] }),
  makeMarkerSite({ name: "WildersSecurity", category: "Security", handleGroup: "noDot", ownHost: "wilderssecurity.com", buildUrl: (e) => `https://www.wilderssecurity.com/members/${e}/`, positiveMarkers: ["wilders security"], notFoundPhrases: ["requested member could not be found"] }),
  makeMarkerSite({ name: "NullByte", category: "Security", handleGroup: "noDot", ownHost: "null-byte.wonderhowto.com", buildUrl: (e) => `https://wonderhowto.com/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found"] }),
  makeMarkerSite({ name: "OpenBugBounty", category: "Security", handleGroup: "noDot", ownHost: "openbugbounty.org", buildUrl: (e) => `https://www.openbugbounty.org/researchers/${e}/`, positiveMarkers: ["open bug bounty"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "CrackStation", category: "Security", handleGroup: "noDot", ownHost: "defuse.ca", buildUrl: (e) => `https://defuse.ca/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),

  // Social & Indonesian Creator/Community Platforms (+40)
  makeMarkerSite({ name: "Mastodon.online", category: "Social", handleGroup: "noDot", ownHost: "mastodon.online", buildUrl: (e) => `https://mastodon.online/@${e}`, positiveMarkers: ["mastodon"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["the page you are looking for isn't here", "404"] }),
  makeMarkerSite({ name: "Fosstodon", category: "Social", handleGroup: "noDot", ownHost: "fosstodon.org", buildUrl: (e) => `https://fosstodon.org/@${e}`, positiveMarkers: ["fosstodon"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["the page you are looking for isn't here", "404"] }),
  makeMarkerSite({ name: "Infosec.exchange", category: "Social", handleGroup: "noDot", ownHost: "infosec.exchange", buildUrl: (e) => `https://infosec.exchange/@${e}`, positiveMarkers: ["infosec"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["the page you are looking for isn't here", "404"] }),
  makeMarkerSite({ name: "Pixelfed", category: "Social", handleGroup: "noDot", ownHost: "pixelfed.social", buildUrl: (e) => `https://pixelfed.social/${e}`, positiveMarkers: ["pixelfed"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["sorry, this page isn't available", "404"] }),
  makeMarkerSite({ name: "Lemmy.world", category: "Social", handleGroup: "noDot", ownHost: "lemmy.world", buildUrl: (e) => `https://lemmy.world/u/${e}`, positiveMarkers: ["lemmy"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "could not find"] }),
  makeMarkerSite({ name: "Gettr", category: "Social", handleGroup: "noDot", ownHost: "gettr.com", buildUrl: (e) => `https://gettr.com/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "TruthSocial", category: "Social", handleGroup: "noDot", ownHost: "truthsocial.com", buildUrl: (e) => `https://truthsocial.com/@${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Vero", category: "Social", handleGroup: "noDot", ownHost: "vero.co", buildUrl: (e) => `https://vero.co/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Ello", category: "Social", handleGroup: "noDot", ownHost: "ello.co", buildUrl: (e) => `https://ello.co/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["couldn't find that page", "404"] }),
  makeMarkerSite({ name: "LiveJournal", category: "Social", handleGroup: "subdomain", ownHost: "livejournal.com", buildUrl: (e) => `https://${e}.livejournal.com/`, positiveMarkers: ["livejournal"], notFoundPhrases: ["unknown user", "404"] }),
  makeMarkerSite({ name: "Dreamwidth", category: "Social", handleGroup: "subdomain", ownHost: "dreamwidth.org", buildUrl: (e) => `https://${e}.dreamwidth.org/`, positiveMarkers: ["dreamwidth"], notFoundPhrases: ["unknown journal", "404"] }),
  makeMarkerSite({ name: "Taringa", category: "Social", handleGroup: "noDot", ownHost: "taringa.net", buildUrl: (e) => `https://www.taringa.net/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "no existe"] }),
  makeMarkerSite({ name: "Lemon8", category: "Social", handleGroup: "general", ownHost: "lemon8-app.com", priority: "core", buildUrl: (e) => `https://www.lemon8-app.com/@${e}`, positiveMarkers: ["lemon8"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "user not found"] }),
  makeMarkerSite({ name: "HelloTalk", category: "Social", handleGroup: "noDot", ownHost: "hellotalk.com", buildUrl: (e) => `https://www.hellotalk.com/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "BigoLive", category: "Social", handleGroup: "noDot", ownHost: "bigo.tv", priority: "core", buildUrl: (e) => `https://www.bigo.tv/${e}`, positiveMarkers: ["bigo"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "NimoTV", category: "Media", handleGroup: "noDot", ownHost: "nimo.tv", buildUrl: (e) => `https://www.nimo.tv/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "IDN Times", category: "Community", handleGroup: "noDot", ownHost: "idntimes.com", priority: "core", buildUrl: (e) => `https://www.idntimes.com/${e}`, positiveMarkers: ["idntimes"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "halaman tidak ditemukan"] }),
  makeMarkerSite({ name: "Hipwee", category: "Community", handleGroup: "noDot", ownHost: "hipwee.com", buildUrl: (e) => `https://www.hipwee.com/author/${e}/`, positiveMarkers: ["hipwee"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "Mojok.co", category: "Community", handleGroup: "noDot", ownHost: "mojok.co", buildUrl: (e) => `https://mojok.co/author/${e}/`, positiveMarkers: ["mojok"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "GoodNewsFromID", category: "Community", handleGroup: "noDot", ownHost: "goodnewsfromindonesia.id", buildUrl: (e) => `https://www.goodnewsfromindonesia.id/author/${e}`, positiveMarkers: ["goodnewsfromindonesia"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "YourSay ID", category: "Community", handleGroup: "noDot", ownHost: "yoursay.suara.com", buildUrl: (e) => `https://yoursay.suara.com/author/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "Retizen Republika", category: "Community", handleGroup: "noDot", ownHost: "retizen.republika.co.id", buildUrl: (e) => `https://retizen.republika.co.id/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "FemaleDaily", category: "Community", handleGroup: "noDot", ownHost: "femaledaily.com", buildUrl: (e) => `https://reviews.femaledaily.com/user/${e}`, positiveMarkers: ["female daily"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "SOCO Sociolla", category: "Commerce", handleGroup: "noDot", ownHost: "soco.id", buildUrl: (e) => `https://www.soco.id/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Karyakarsa Creator", category: "Commerce", handleGroup: "noDot", ownHost: "karyakarsa.com", buildUrl: (e) => `https://karyakarsa.com/${e}/posts`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "Kalibrr", category: "Commerce", handleGroup: "noDot", ownHost: "kalibrr.com", buildUrl: (e) => `https://www.kalibrr.com/c/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Glints", category: "Commerce", handleGroup: "noDot", ownHost: "glints.com", buildUrl: (e) => `https://glints.com/id/companies/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "OLX ID", category: "Commerce", handleGroup: "noDot", ownHost: "olx.co.id", buildUrl: (e) => `https://www.olx.co.id/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Kitabisa", category: "Commerce", handleGroup: "noDot", ownHost: "kitabisa.com", priority: "core", buildUrl: (e) => `https://kitabisa.com/orang/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["halaman tidak ditemukan", "404"] }),
  makeMarkerSite({ name: "Mayar ID", category: "Commerce", handleGroup: "noDot", ownHost: "mayar.id", buildUrl: (e) => `https://${e}.mayar.link/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "BagiBagi", category: "Commerce", handleGroup: "noDot", ownHost: "bagibagi.co", buildUrl: (e) => `https://bagibagi.co/${e}`, positiveMarkers: ["bagibagi"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Tako ID", category: "Commerce", handleGroup: "noDot", ownHost: "tako.id", buildUrl: (e) => `https://tako.id/${e}`, positiveMarkers: ["tako"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "tidak ditemukan"] }),
  makeMarkerSite({ name: "TipTap", category: "Commerce", handleGroup: "noDot", ownHost: "tiptap.gg", buildUrl: (e) => `https://tiptap.gg/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Linkr.bio", category: "Commerce", handleGroup: "noDot", ownHost: "linkr.bio", buildUrl: (e) => `https://linkr.bio/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Taplink", category: "Commerce", handleGroup: "noDot", ownHost: "taplink.cc", buildUrl: (e) => `https://taplink.cc/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "campsite.bio", category: "Commerce", handleGroup: "noDot", ownHost: "campsite.bio", buildUrl: (e) => `https://campsite.bio/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "AllMyLinks", category: "Commerce", handleGroup: "noDot", ownHost: "allmylinks.com", buildUrl: (e) => `https://allmylinks.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Solo.to", category: "Commerce", handleGroup: "noDot", ownHost: "solo.to", buildUrl: (e) => `https://solo.to/${e}`, positiveMarkers: ["solo.to"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Hoo.be", category: "Commerce", handleGroup: "noDot", ownHost: "hoo.be", buildUrl: (e) => `https://hoo.be/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Polywork", category: "Social", handleGroup: "noDot", ownHost: "polywork.com", buildUrl: (e) => `https://www.polywork.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),

  // Media, Gaming, Anime, Literature & Hobbies (+48)
  makeMarkerSite({ name: "Kick", category: "Media", handleGroup: "noDot", ownHost: "kick.com", priority: "core", buildUrl: (e) => `https://kick.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Odysee", category: "Media", handleGroup: "noDot", ownHost: "odysee.com", buildUrl: (e) => `https://odysee.com/@${e}`, positiveMarkers: ["odysee"], notFoundPhrases: ["404", "channel not found"] }),
  makeMarkerSite({ name: "BitChute", category: "Media", handleGroup: "noDot", ownHost: "bitchute.com", buildUrl: (e) => `https://www.bitchute.com/channel/${e}/`, positiveMarkers: ["bitchute"], notFoundPhrases: ["404", "channel not found"] }),
  makeMarkerSite({ name: "PeerTube", category: "Media", handleGroup: "noDot", ownHost: "peertube.tv", buildUrl: (e) => `https://peertube.tv/accounts/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Pixabay", category: "Media", handleGroup: "noDot", ownHost: "pixabay.com", buildUrl: (e) => `https://pixabay.com/users/${e}/`, positiveMarkers: ["pixabay"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Freesound", category: "Media", handleGroup: "noDot", ownHost: "freesound.org", buildUrl: (e) => `https://freesound.org/people/${e}/`, positiveMarkers: ["freesound"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "BandLab", category: "Media", handleGroup: "noDot", ownHost: "bandlab.com", buildUrl: (e) => `https://www.bandlab.com/${e}`, positiveMarkers: ["bandlab"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "MuseScore", category: "Media", handleGroup: "noDot", ownHost: "musescore.com", buildUrl: (e) => `https://musescore.com/${e}`, positiveMarkers: ["musescore"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "RateYourMusic", category: "Media", handleGroup: "noDot", ownHost: "rateyourmusic.com", buildUrl: (e) => `https://rateyourmusic.com/~${e}`, positiveMarkers: ["rate your music"], notFoundPhrases: ["page not found", "user not found"] }),
  makeMarkerSite({ name: "AlbumOfTheYear", category: "Media", handleGroup: "noDot", ownHost: "albumoftheyear.org", buildUrl: (e) => `https://www.albumoftheyear.org/user/${e}/`, positiveMarkers: ["album of the year"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "MyDramaList", category: "Community", handleGroup: "noDot", ownHost: "mydramalist.com", buildUrl: (e) => `https://mydramalist.com/profile/${e}`, positiveMarkers: ["mydramalist"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Kitsu", category: "Community", handleGroup: "noDot", ownHost: "kitsu.app", buildUrl: (e) => `https://kitsu.app/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "MangaDex", category: "Community", handleGroup: "noDot", ownHost: "mangadex.org", buildUrl: (e) => `https://mangadex.org/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "ArchiveOfOurOwn", category: "Community", handleGroup: "noDot", ownHost: "archiveofourown.org", buildUrl: (e) => `https://archiveofourown.org/users/${e}`, positiveMarkers: ["archive of our own"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "RoyalRoad", category: "Community", handleGroup: "noDot", ownHost: "royalroad.com", buildUrl: (e) => `https://www.royalroad.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Tapas", category: "Media", handleGroup: "noDot", ownHost: "tapas.io", buildUrl: (e) => `https://tapas.io/${e}`, positiveMarkers: ["tapas"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Webtoons", category: "Media", handleGroup: "noDot", ownHost: "webtoons.com", buildUrl: (e) => `https://www.webtoons.com/en/creator/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "ScribbleHub", category: "Community", handleGroup: "noDot", ownHost: "scribblehub.com", buildUrl: (e) => `https://www.scribblehub.com/profile/${e}/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "TMDB", category: "Media", handleGroup: "noDot", ownHost: "themoviedb.org", buildUrl: (e) => `https://www.themoviedb.org/u/${e}`, positiveMarkers: ["themoviedb"], notFoundPhrases: ["oops! we can't find the page", "404"] }),
  makeMarkerSite({ name: "TVTime", category: "Media", handleGroup: "noDot", ownHost: "tvtime.com", buildUrl: (e) => `https://www.tvtime.com/en/user/${e}/profile`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Serializd", category: "Media", handleGroup: "noDot", ownHost: "serializd.com", buildUrl: (e) => `https://www.serializd.com/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "user not found"] }),
  makeMarkerSite({ name: "Backloggd", category: "Media", handleGroup: "noDot", ownHost: "backloggd.com", buildUrl: (e) => `https://www.backloggd.com/u/${e}/`, positiveMarkers: ["backloggd"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "HowLongToBeat", category: "Media", handleGroup: "noDot", ownHost: "howlongtobeat.com", buildUrl: (e) => `https://howlongtobeat.com/user/${e}`, positiveMarkers: ["howlongtobeat"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "GOG.com", category: "Media", handleGroup: "noDot", ownHost: "gog.com", buildUrl: (e) => `https://www.gog.com/u/${e}`, positiveMarkers: ["gog"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Osu!", category: "Media", handleGroup: "noDot", ownHost: "osu.ppy.sh", buildUrl: (e) => `https://osu.ppy.sh/users/${e}`, positiveMarkers: ["osu!"], notFoundPhrases: ["user not found", "404"] }),
  makeMarkerSite({ name: "TETR.IO", category: "Media", handleGroup: "noDot", ownHost: "ch.tetr.io", buildUrl: (e) => `https://ch.tetr.io/u/${e}`, positiveMarkers: ["tetr.io"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["no such user", "404"] }),
  makeMarkerSite({ name: "Kongregate", category: "Media", handleGroup: "noDot", ownHost: "kongregate.com", buildUrl: (e) => `https://www.kongregate.com/accounts/${e}`, positiveMarkers: ["kongregate"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "GeoCaching", category: "Community", handleGroup: "noDot", ownHost: "geocaching.com", buildUrl: (e) => `https://www.geocaching.com/p/default.aspx?u=${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["not found"] }),
  makeMarkerSite({ name: "AllTrails", category: "Community", handleGroup: "noDot", ownHost: "alltrails.com", buildUrl: (e) => `https://www.alltrails.com/members/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Komoot", category: "Community", handleGroup: "noDot", ownHost: "komoot.com", buildUrl: (e) => `https://www.komoot.com/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Chess24", category: "Community", handleGroup: "noDot", ownHost: "chess.com", buildUrl: (e) => `https://www.chess.com/members/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Instructables Author", category: "Community", handleGroup: "noDot", ownHost: "instructables.com", buildUrl: (e) => `https://www.instructables.com/member/${e}/instructables/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "ImgBB", category: "Media", handleGroup: "noDot", ownHost: "ibb.co", buildUrl: (e) => `https://${e}.imgbb.com/`, positiveMarkers: ["imgbb"], notFoundPhrases: ["that page doesn't exist", "404"] }),
  makeMarkerSite({ name: "Postimages", category: "Media", handleGroup: "noDot", ownHost: "postimg.cc", buildUrl: (e) => `https://postimg.cc/user/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Vsco", category: "Media", handleGroup: "noDot", ownHost: "vsco.co", buildUrl: (e) => `https://vsco.co/${e}/gallery`, positiveMarkers: ["vsco"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "EyeEm", category: "Media", handleGroup: "noDot", ownHost: "eyeem.com", buildUrl: (e) => `https://www.eyeem.com/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Carbonmade", category: "Media", handleGroup: "subdomain", ownHost: "carbonmade.com", buildUrl: (e) => `https://${e}.carbonmade.com/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Coroflot", category: "Media", handleGroup: "noDot", ownHost: "coroflot.com", buildUrl: (e) => `https://www.coroflot.com/${e}`, positiveMarkers: ["coroflot"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Cara.app", category: "Media", handleGroup: "noDot", ownHost: "cara.app", buildUrl: (e) => `https://cara.app/${e}`, positiveMarkers: ["cara"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "VGen", category: "Commerce", handleGroup: "noDot", ownHost: "vgen.co", buildUrl: (e) => `https://vgen.co/${e}`, positiveMarkers: ["vgen"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Redbubble", category: "Commerce", handleGroup: "noDot", ownHost: "redbubble.com", buildUrl: (e) => `https://www.redbubble.com/people/${e}/shop`, positiveMarkers: ["redbubble"], notFoundPhrases: ["we couldn't find", "404"] }),
  makeMarkerSite({ name: "Society6", category: "Commerce", handleGroup: "noDot", ownHost: "society6.com", buildUrl: (e) => `https://society6.com/${e}`, positiveMarkers: ["society6"], notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Threadless", category: "Commerce", handleGroup: "subdomain", ownHost: "threadless.com", buildUrl: (e) => `https://${e}.threadless.com/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Teepublic", category: "Commerce", handleGroup: "noDot", ownHost: "teepublic.com", buildUrl: (e) => `https://www.teepublic.com/user/${e}`, positiveMarkers: ["teepublic"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Printful", category: "Commerce", handleGroup: "noDot", ownHost: "printful.com", buildUrl: (e) => `https://www.printful.com/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Payhip", category: "Commerce", handleGroup: "noDot", ownHost: "payhip.com", buildUrl: (e) => `https://payhip.com/${e}`, positiveMarkers: ["payhip"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "LemonSqueezy", category: "Commerce", handleGroup: "subdomain", ownHost: "lemonsqueezy.com", buildUrl: (e) => `https://${e}.lemonsqueezy.com/`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Substack Notes", category: "Social", handleGroup: "noDot", ownHost: "substack.com", buildUrl: (e) => `https://substack.com/@${e}`, positiveMarkers: ["substack"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),

  // Additional Global & Technical Directories (+15 to cleanly cross 310+)
  makeMarkerSite({ name: "StackOverflow", category: "Developer", handleGroup: "noDot", ownHost: "stackoverflow.com", buildUrl: (e) => `https://stackoverflow.com/users/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Codingame", category: "Developer", handleGroup: "noDot", ownHost: "codingame.com", buildUrl: (e) => `https://www.codingame.com/profile/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "DMOJ", category: "Developer", handleGroup: "noDot", ownHost: "dmoj.ca", buildUrl: (e) => `https://dmoj.ca/user/${e}`, positiveMarkers: ["dmoj"], notFoundPhrases: ["no such user", "404"] }),
  makeMarkerSite({ name: "Codewars", category: "Developer", handleGroup: "noDot", ownHost: "codewars.com", priority: "core", buildUrl: (e) => `https://www.codewars.com/users/${e}`, positiveMarkers: ["codewars"], notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Kaggle Notebooks", category: "Developer", handleGroup: "alnum", ownHost: "kaggle.com", buildUrl: (e) => `https://www.kaggle.com/${e}/code`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "not found"] }),
  makeMarkerSite({ name: "Wikimedia Commons", category: "Community", handleGroup: "general", ownHost: "commons.wikimedia.org", buildUrl: (e) => `https://commons.wikimedia.org/wiki/User:${e}`, positiveMarkers: ["wikimedia"], notFoundPhrases: ["does not have a user page", "user account"] }),
  makeMarkerSite({ name: "Wikidata", category: "Community", handleGroup: "general", ownHost: "wikidata.org", buildUrl: (e) => `https://www.wikidata.org/wiki/User:${e}`, positiveMarkers: ["wikidata"], notFoundPhrases: ["does not have a user page", "user account"] }),
  makeMarkerSite({ name: "OpenStreetMap", category: "Community", handleGroup: "general", ownHost: "openstreetmap.org", buildUrl: (e) => `https://www.openstreetmap.org/user/${e}`, positiveMarkers: ["openstreetmap"], notFoundPhrases: ["does not exist", "404"] }),
  makeMarkerSite({ name: "iNaturalist", category: "Community", handleGroup: "noDot", ownHost: "inaturalist.org", buildUrl: (e) => `https://www.inaturalist.org/people/${e}`, positiveMarkers: ["inaturalist"], notFoundPhrases: ["page not found", "404"] }),
  makeMarkerSite({ name: "Thingiverse Collections", category: "Media", handleGroup: "noDot", ownHost: "thingiverse.com", buildUrl: (e) => `https://www.thingiverse.com/${e}/collections`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404"] }),
  makeMarkerSite({ name: "Arduino Forum", category: "Developer", handleGroup: "noDot", ownHost: "forum.arduino.cc", buildUrl: (e) => `https://forum.arduino.cc/u/${e}`, positiveMarkers: ["arduino"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["oops! that page doesn't exist", "not found"] }),
  makeMarkerSite({ name: "Rust Users", category: "Developer", handleGroup: "noDot", ownHost: "users.rust-lang.org", buildUrl: (e) => `https://users.rust-lang.org/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["oops! that page doesn't exist", "not found"] }),
  makeMarkerSite({ name: "Swift Forums", category: "Developer", handleGroup: "noDot", ownHost: "forums.swift.org", buildUrl: (e) => `https://forums.swift.org/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["oops! that page doesn't exist", "not found"] }),
  makeMarkerSite({ name: "Elixir Forum", category: "Developer", handleGroup: "noDot", ownHost: "elixirforum.com", buildUrl: (e) => `https://elixirforum.com/u/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["oops! that page doesn't exist", "not found"] }),
  makeMarkerSite({ name: "DockerHub Repos", category: "Developer", handleGroup: "alnum", ownHost: "hub.docker.com", buildUrl: (e) => `https://hub.docker.com/r/${e}`, requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "Gist GitHub", category: "Developer", handleGroup: "noDot", ownHost: "gist.github.com", priority: "core", buildUrl: (e) => `https://gist.github.com/${e}`, positiveMarkers: ["gist"], requireHandleInBodyOrUrl: true, notFoundPhrases: ["404", "page not found"] }),
  makeMarkerSite({ name: "GitHub Pages", category: "Developer", handleGroup: "subdomain", ownHost: "github.io", priority: "core", buildUrl: (e) => `https://${e}.github.io/`, strictStatusOnly: true, notFoundPhrases: ["there isn't a github pages site here", "site not found"] })
];

export function evaluateCalibratedSite(
  site: CalibratedSiteDef,
  ctx: SiteProbeInput
): UsernameScanResult {
  const evalOut = site.evaluate(ctx);
  const pivots = evalOut.exists
    ? extractPivotsFromText(
        [evalOut.title, evalOut.bio],
        site.ownHost,
        evalOut.extraUrls || []
      )
    : undefined;

  return {
    name: site.name,
    url: ctx.displayUrl,
    exists: evalOut.exists,
    matchedHandle: evalOut.exists ? ctx.handle : undefined,
    blocked: Boolean(evalOut.blocked),
    note: evalOut.note,
    category: site.category,
    status: ctx.status,
    latencyMs: ctx.latencyMs,
    title: evalOut.title,
    bio: evalOut.bio,
    avatar: evalOut.avatar,
    confidence: evalOut.confidence,
    proofLevel: evalOut.proofLevel,
    pivots
  };
}

export async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));

  const runWorker = async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx]);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}
