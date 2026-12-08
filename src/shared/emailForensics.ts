import type {
  BloggerProfileSummary,
  EmailIntelResult,
  EmailPlatformProbe,
  GoogleCalendarEventSummary,
  GoogleGaiaIntelResult,
  GoogleMapsContribSummary,
  InfostealerRecord,
  PgpKeyRecord,
  YouTubeChannelProbeSummary
} from "../types";

export const EXPANDED_DISPOSABLE_DOMAINS = new Set<string>([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "guerrillamail.org",
  "guerrillamailblock.com",
  "10minutemail.com",
  "10minutemail.net",
  "tempmail.com",
  "temp-mail.org",
  "temp-mail.io",
  "yopmail.com",
  "yopmail.fr",
  "yopmail.net",
  "throwawaymail.com",
  "trashmail.com",
  "trashmail.net",
  "getnada.com",
  "nada.email",
  "sharklasers.com",
  "maildrop.cc",
  "mohmal.com",
  "dispostable.com",
  "fakeinbox.com",
  "mailnesia.com",
  "mintemail.com",
  "mytemp.email",
  "emailondeck.com",
  "burnermail.io",
  "mailcatch.com",
  "inboxkitten.com",
  "moakt.com",
  "tmail.ws",
  "dropmail.me",
  "crazymailing.com",
  "spamgourmet.com",
  "33mail.com",
  "anonaddy.me",
  "simplelogin.co",
  "duck.com",
  "relay.firefox.com",
  "tempmailo.com",
  "tmpmail.org",
  "tmpmail.net",
  "fakemail.net",
  "harakirimail.com",
  "incognitomail.org",
  "jetable.org",
  "mail-temp.com",
  "mailtemp.net",
  "spambox.us",
  "spambog.com",
  "tempail.com",
  "tempinbox.com",
  "wegwerfemail.de",
  "mail.tm",
  "mail.gw"
]);

export function detectEmailProviderAdvanced(domain: string, mxHosts: string[]): string {
  const joined = [domain, ...mxHosts].join(" ").toLowerCase();
  if (joined.includes("google.com") || joined.includes("gmail.com") || joined.includes("googlemail.com") || joined.includes("aspmx.l.google")) {
    return domain === "gmail.com" || domain === "googlemail.com" ? "Google / Gmail" : "Google Workspace (Custom Domain)";
  }
  if (joined.includes("outlook.com") || joined.includes("protection.outlook.com") || joined.includes("hotmail") || joined.includes("live.com")) {
    return domain.includes("outlook") || domain.includes("hotmail") || domain.includes("live.") ? "Microsoft Outlook / Live" : "Microsoft 365 (Exchange Online)";
  }
  if (joined.includes("yahoodns.net") || joined.includes("yahoo")) return "Yahoo Mail";
  if (joined.includes("protonmail") || joined.includes("proton.ch") || domain === "pm.me" || domain === "proton.me" || domain === "protonmail.com") {
    return "Proton Mail";
  }
  if (joined.includes("icloud.com") || joined.includes("me.com")) return "Apple iCloud";
  if (joined.includes("zoho")) return "Zoho Mail";
  if (joined.includes("yandex")) return "Yandex Mail";
  if (joined.includes("messagingengine.com") || domain === "fastmail.com") return "Fastmail";
  if (joined.includes("tutanota") || domain === "tuta.io" || domain === "tuta.com") return "Tuta (Tutanota)";
  if (joined.includes("mimecast")) return "Mimecast Enterprise Gateway";
  if (joined.includes("pphosted") || joined.includes("proofpoint")) return "Proofpoint Enterprise Gateway";
  if (joined.includes("improvmx") || joined.includes("forwardemail")) return "Email Forwarding Proxy";
  return mxHosts.length > 0 ? "Custom Mail Server" : "Tidak Terverifikasi";
}

export function normalizeCanonicalEmail(email: string): {
  rawLower: string;
  localPart: string;
  domain: string;
  canonicalEmail: string;
  derivedHandles: string[];
} {
  const rawLower = email.trim().toLowerCase();
  const [localRaw = "", domain = ""] = rawLower.split("@");
  const plusBase = localRaw.split("+")[0] || localRaw;

  let canonicalLocal = plusBase;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    canonicalLocal = plusBase.replace(/\./g, "");
  }
  const canonicalDomain = domain === "googlemail.com" ? "gmail.com" : domain;
  const canonicalEmail = `${canonicalLocal}@${canonicalDomain}`;

  const handleSet = new Set<string>();
  if (localRaw && /^[a-z0-9._-]{3,36}$/i.test(localRaw)) handleSet.add(localRaw);
  if (plusBase && /^[a-z0-9._-]{3,36}$/i.test(plusBase)) handleSet.add(plusBase);
  if (canonicalLocal && /^[a-z0-9._-]{3,36}$/i.test(canonicalLocal)) handleSet.add(canonicalLocal);
  const nodot = plusBase.replace(/[^a-z0-9]/g, "");
  if (nodot.length >= 4 && nodot.length <= 30) handleSet.add(nodot);

  return {
    rawLower,
    localPart: localRaw,
    domain,
    canonicalEmail,
    derivedHandles: Array.from(handleSet).slice(0, 4)
  };
}

export function parseSpfAndDmarc(
  txtRecords: string[],
  dmarcRecords: string[]
): {
  spf: string | null;
  dmarc: string | null;
  dmarcPolicy: string | null;
} {
  const spf = txtRecords.find((t) => /^v=spf1\b/i.test(t.trim()))?.trim() || null;
  const dmarc = dmarcRecords.find((t) => /^v=dmarc1\b/i.test(t.trim()))?.trim() || null;
  let dmarcPolicy: string | null = null;
  if (dmarc) {
    const pMatch = dmarc.match(/\bp=([a-z]+)/i);
    if (pMatch?.[1]) dmarcPolicy = pMatch[1].toLowerCase();
  }
  return { spf, dmarc, dmarcPolicy };
}

function pksAlgoName(algoNum: string): string {
  switch (algoNum) {
    case "1":
      return "RSA";
    case "17":
      return "DSA";
    case "18":
      return "ECDH";
    case "19":
      return "ECDSA";
    case "22":
      return "EdDSA (Ed25519)";
    default:
      return `Algo-${algoNum}`;
  }
}

function unixSecToIso(raw: string): string | undefined {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return new Date(num * 1000).toISOString();
}

export function parsePksMachineReadable(
  rawText: string,
  source: PgpKeyRecord["source"]
): PgpKeyRecord[] {
  if (!rawText || typeof rawText !== "string") return [];
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const keys: PgpKeyRecord[] = [];
  let current: PgpKeyRecord | null = null;

  for (const line of lines) {
    if (line.startsWith("pub:")) {
      // pub:<keyid>:<algo>:<keylen>:<creationdate>:<expirationdate>:<flags>
      const parts = line.split(":");
      const fp = (parts[1] || "").trim();
      const algo = pksAlgoName(parts[2] || "");
      const bits = parts[3] ? `${parts[3]}-bit` : "";
      const createdAt = unixSecToIso(parts[4] || "");
      const expiresAt = unixSecToIso(parts[5] || "");
      const flags = parts[6] || "";
      current = {
        source,
        keyId: fp.length > 16 ? fp.slice(-16) : fp,
        fingerprint: fp,
        algorithm: [algo, bits].filter(Boolean).join(" "),
        createdAt,
        expiresAt,
        revoked: flags.includes("r"),
        uids: [],
        emailsFound: []
      };
      keys.push(current);
    } else if (line.startsWith("uid:") && current) {
      // uid:<escaped_uid>:<creationdate>:<expirationdate>:<flags>
      const parts = line.split(":");
      let uid = parts[1] || "";
      try {
        uid = decodeURIComponent(uid);
      } catch {
        // keep raw
      }
      if (uid) {
        current.uids.push(uid);
        const emails = uid.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
        for (const em of emails) {
          const low = em.toLowerCase();
          if (!current.emailsFound.includes(low)) current.emailsFound.push(low);
        }
      }
    }
  }

  return keys;
}

function formatIcsDate(raw: string): string {
  const clean = raw.trim();
  const m = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!m) return clean;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h && mi && s) {
    return `${y}-${mo}-${d}T${h}:${mi}:${s}${z || ""}`;
  }
  return `${y}-${mo}-${d}`;
}

export function parseGoogleCalendarIcs(icsText: string): {
  found: boolean;
  calendarName: string | null;
  calendarTimezone: string | null;
  events: GoogleCalendarEventSummary[];
} {
  if (!icsText || !icsText.includes("BEGIN:VCALENDAR")) {
    return { found: false, calendarName: null, calendarTimezone: null, events: [] };
  }

  // Unfold RFC 5545 folded lines
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  let calendarName: string | null = null;
  let calendarTimezone: string | null = null;
  const events: GoogleCalendarEventSummary[] = [];

  let inEvent = false;
  let curEvent: Partial<GoogleCalendarEventSummary> = {};

  for (const line of lines) {
    if (line.startsWith("X-WR-CALNAME:")) {
      calendarName = line.slice("X-WR-CALNAME:".length).trim() || null;
    } else if (line.startsWith("X-WR-TIMEZONE:")) {
      calendarTimezone = line.slice("X-WR-TIMEZONE:".length).trim() || null;
    } else if (line === "BEGIN:VEVENT") {
      inEvent = true;
      curEvent = {};
    } else if (line === "END:VEVENT") {
      if (inEvent && curEvent.summary && curEvent.start) {
        events.push({
          summary: curEvent.summary,
          start: curEvent.start,
          end: curEvent.end,
          location: curEvent.location,
          organizer: curEvent.organizer
        });
      }
      inEvent = false;
      curEvent = {};
    } else if (inEvent) {
      if (line.startsWith("SUMMARY:")) {
        curEvent.summary = line.slice("SUMMARY:".length).replace(/\\,/g, ",").replace(/\\n/g, " ").trim();
      } else if (line.startsWith("DTSTART")) {
        const val = line.split(":").slice(1).join(":").trim();
        curEvent.start = formatIcsDate(val);
      } else if (line.startsWith("DTEND")) {
        const val = line.split(":").slice(1).join(":").trim();
        curEvent.end = formatIcsDate(val);
      } else if (line.startsWith("LOCATION:")) {
        const val = line.slice("LOCATION:".length).replace(/\\,/g, ",").trim();
        if (val) curEvent.location = val;
      } else if (line.startsWith("ORGANIZER")) {
        const val = line.split(":").slice(1).join(":").replace(/^mailto:/i, "").trim();
        if (val) curEvent.organizer = val;
      }
    }
  }

  events.sort((a, b) => b.start.localeCompare(a.start));
  return {
    found: true,
    calendarName,
    calendarTimezone,
    events: events.slice(0, 12)
  };
}

export function extractGaiaIdsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/\b1\d{20}\b/g) || [];
  return Array.from(new Set(matches));
}

export function parseHudsonRockEmailResponse(raw: any): {
  compromised: boolean;
  totalLogs: number;
  logs: InfostealerRecord[];
} {
  const stealers = Array.isArray(raw?.stealers) ? raw.stealers : [];
  if (stealers.length === 0) {
    return { compromised: false, totalLogs: 0, logs: [] };
  }
  const logs: InfostealerRecord[] = stealers.slice(0, 10).map((s: any) => ({
    stealerFamily: String(s.stealer_family || s.malware_name || "Infostealer"),
    dateCompromised: String(s.date_compromised || s.date || "Tidak diketahui"),
    computerName: s.computer_name ? String(s.computer_name) : undefined,
    operatingSystem: s.operating_system ? String(s.operating_system) : undefined,
    ip: s.ip ? String(s.ip) : undefined,
    malwarePath: s.malware_path ? String(s.malware_path) : undefined,
    antiviruses: Array.isArray(s.antiviruses) ? s.antiviruses.map(String).slice(0, 5) : undefined,
    topLogins: Array.isArray(s.top_logins) ? s.top_logins.map(String).slice(0, 8) : undefined,
    topPasswords: Array.isArray(s.top_passwords) ? s.top_passwords.map(String).slice(0, 5) : undefined
  }));
  return {
    compromised: logs.length > 0,
    totalLogs: Number(raw?.total_corporate_services || raw?.total_user_services || logs.length),
    logs
  };
}

function decodeBasicHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003d/g, "=")
    .trim();
}

export function parseGoogleMapsContribHtml(
  html: string,
  gaiaId: string,
  status = 200
): GoogleMapsContribSummary {
  const profileUrl = `https://www.google.com/maps/contrib/${gaiaId}`;
  if (status === 429 || status === 403 || html.includes("/sorry/index")) {
    return { checked: true, found: false, rateLimited: true, profileUrl };
  }
  if (status < 200 || status >= 400 || !html) {
    return { checked: true, found: false, profileUrl };
  }

  let name: string | null = null;
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const titleTag = html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const rawTitle = decodeBasicHtmlEntities(ogTitle || titleTag || "");
  const cleanedTitle = rawTitle
    .replace(/^Contributions by\s+/i, "")
    .replace(/^Kontribusi oleh\s+/i, "")
    .replace(/\s*-\s*Google Maps$/i, "")
    .trim();
  if (cleanedTitle && !/^google maps$/i.test(cleanedTitle)) {
    name = cleanedTitle;
  }

  const avatarMatch =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/lh\d+\.googleusercontent\.com\/[^"']+)["']/i)?.[1] ||
    html.match(/(https:\/\/lh\d+\.googleusercontent\.com\/a\/[A-Za-z0-9_=-]+)/i)?.[1] ||
    null;

  const levelMatch = html.match(/Local Guide Level\s*(\d+)/i)?.[1] || html.match(/Local Guide Tingkat\s*(\d+)/i)?.[1];
  const reviewsRaw = html.match(/(\d[\d,\.]*)\s+(?:reviews?|ulasan)\b/i)?.[1];
  const photosRaw = html.match(/(\d[\d,\.]*)\s+(?:photos?|foto)\b/i)?.[1];
  const pointsRaw = html.match(/(\d[\d,\.]*)\s+(?:points?|poin)\b/i)?.[1];

  const toInt = (val?: string) => {
    if (!val) return null;
    const n = parseInt(val.replace(/[.,]/g, ""), 10);
    return Number.isFinite(n) ? n : null;
  };

  const reviewsCount = toInt(reviewsRaw);
  const photosCount = toInt(photosRaw);
  const points = toInt(pointsRaw);
  const found = Boolean(name || avatarMatch || levelMatch || reviewsCount !== null || photosCount !== null);

  return {
    checked: true,
    found,
    profileUrl,
    name,
    avatarUrl: avatarMatch ? decodeBasicHtmlEntities(avatarMatch) : null,
    localGuideLevel: levelMatch ? `Level ${levelMatch}` : null,
    reviewsCount,
    photosCount,
    points
  };
}

export function parseYouTubeChannelHtml(
  html: string,
  handleCandidate: string,
  status = 200
): YouTubeChannelProbeSummary {
  if (status !== 200 || !html) {
    return { checked: true, found: false };
  }
  const channelId =
    html.match(/"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{18,30})"/)?.[1] ||
    html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]+)["']/i)?.[1] ||
    null;
  if (!channelId) {
    return { checked: true, found: false };
  }

  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const pageTitle = html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const title = decodeBasicHtmlEntities((ogTitle || pageTitle || "").replace(/\s*-\s*YouTube$/i, "").trim()) || null;

  const vanity = html.match(/"canonicalBaseUrl"\s*:\s*"(\/@[^"]+)"/)?.[1];
  const handle = vanity ? vanity.slice(1) : handleCandidate.startsWith("@") ? handleCandidate : `@${handleCandidate}`;
  const url = `https://www.youtube.com/${handle}`;

  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const ytAvatar = html.match(/"url"\s*:\s*"(https:\/\/yt3\.googleusercontent\.com\/[^"]+)"/)?.[1];
  const avatarUrl = decodeBasicHtmlEntities(ogImage || ytAvatar || "") || null;

  const subText =
    html.match(/"subscriberCountText"\s*:\s*\{\s*"simpleText"\s*:\s*"([^"]+)"/)?.[1] ||
    html.match(/"text"\s*:\s*"([\d.,]+\s*(?:rb|jt|K|M|subscribers?|subscriber))"/i)?.[1] ||
    null;

  const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const description = ogDesc ? decodeBasicHtmlEntities(ogDesc).slice(0, 220) : null;

  return {
    checked: true,
    found: true,
    channelId,
    title,
    handle,
    url,
    avatarUrl,
    subscribers: subText ? decodeBasicHtmlEntities(subText) : null,
    description
  };
}

export function parseBloggerProfileHtml(html: string, gaiaId: string, status = 200): BloggerProfileSummary {
  const url = `https://www.blogger.com/profile/${gaiaId}`;
  if (status !== 200 || !html || /Error 404/i.test(html)) {
    return { checked: true, found: false, url };
  }
  const h1 = html.match(/<h1[^>]*>([^<]+)<\/h1>/i)?.[1];
  const title = html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const rawName = decodeBasicHtmlEntities((h1 || title || "").replace(/^Blogger:\s*User Profile:\s*/i, "").trim());
  const name = rawName && !/^(Blogger|User Profile)$/i.test(rawName) ? rawName : null;

  const blogs: { title: string; url: string }[] = [];
  const blogMatches = html.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+\.blogspot\.com[^"']*)["'][^>]*>([^<]+)<\/a>/gi);
  const seenUrls = new Set<string>();
  for (const m of blogMatches) {
    const bUrl = m[1];
    const bTitle = decodeBasicHtmlEntities(m[2]);
    if (bUrl && bTitle && !seenUrls.has(bUrl) && blogs.length < 6) {
      seenUrls.add(bUrl);
      blogs.push({ title: bTitle, url: bUrl });
    }
  }

  return {
    checked: true,
    found: Boolean(name || blogs.length > 0),
    url,
    name,
    blogs
  };
}

export function buildGoogleEcosystemIntel(params: {
  query: string;
  queryType: "email" | "gaia_id";
  email: string | null;
  gaiaId: string | null;
  isGoogleHosted?: boolean;
  providerLabel?: string;
  calendarIcsText?: string | null;
  calendarParsed?: {
    found: boolean;
    calendarName: string | null;
    calendarTimezone: string | null;
    events: GoogleCalendarEventSummary[];
  } | null;
  gravatar?: any;
  libravatarUrl?: string | null;
  pgpKeys?: PgpKeyRecord[];
  waybackResponses?: { label: string; targetUrl: string; data: any }[];
  youtubeChannel?: YouTubeChannelProbeSummary | null;
  googleMapsContrib?: GoogleMapsContribSummary | null;
  bloggerProfile?: BloggerProfileSummary | null;
  githubProfile?: EmailIntelResult["githubProfile"];
  gitlabProfile?: EmailIntelResult["gitlabProfile"];
  duolingoProfile?: EmailIntelResult["duolingoProfile"];
  platformHits?: EmailPlatformProbe[];
  breaches?: string[];
  infostealerCount?: number;
}): GoogleGaiaIntelResult {
  const cal = params.calendarParsed
    ? params.calendarParsed
    : params.calendarIcsText
    ? parseGoogleCalendarIcs(params.calendarIcsText)
    : { found: false, calendarName: null, calendarTimezone: null, events: [] };

  const pgpNames = new Set<string>();
  const pgpEmails = new Set<string>();
  for (const key of params.pgpKeys || []) {
    for (const uid of key.uids) {
      const cleanedName = uid.replace(/<[^>]+>/g, "").trim();
      if (cleanedName) pgpNames.add(cleanedName);
    }
    for (const em of key.emailsFound) {
      pgpEmails.add(em);
    }
  }

  let detectedGaia = params.gaiaId;
  if (!detectedGaia && params.gravatar) {
    const rawStr = JSON.stringify(params.gravatar);
    const found = extractGaiaIdsFromText(rawStr);
    if (found.length > 0) detectedGaia = found[0];
  }

  const waybackSnapshots: GoogleGaiaIntelResult["waybackSnapshots"] = [];
  for (const wb of params.waybackResponses || []) {
    if (Array.isArray(wb.data) && wb.data.length > 1) {
      const rows = wb.data.slice(1);
      const timestamps = rows.map((r: any) => String(r?.[0] || "")).filter(Boolean).sort();
      if (timestamps.length > 0) {
        waybackSnapshots.push({
          label: wb.label,
          targetUrl: wb.targetUrl,
          snapshotsCount: timestamps.length,
          firstTimestamp: timestamps[0],
          lastTimestamp: timestamps[timestamps.length - 1],
          archiveUrl: `https://web.archive.org/web/*/${wb.targetUrl}`
        });
      }
    }
  }

  // Synthesize primary identity profile from real verified hits (zero dorks, zero synthetic values)
  const aliasesSet = new Set<string>();
  const addAlias = (v?: string | null) => {
    const clean = (v || "").trim();
    if (clean) aliasesSet.add(clean);
  };
  addAlias(params.googleMapsContrib?.name);
  addAlias(params.gravatar?.displayName);
  addAlias(params.gravatar?.preferredUsername);
  addAlias(params.githubProfile?.name);
  addAlias(params.githubProfile?.login);
  addAlias(params.gitlabProfile?.name);
  addAlias(params.gitlabProfile?.username);
  addAlias(params.duolingoProfile?.name);
  addAlias(params.duolingoProfile?.username);
  addAlias(params.youtubeChannel?.title);
  addAlias(params.bloggerProfile?.name);
  for (const n of pgpNames) addAlias(n);

  const displayName =
    params.googleMapsContrib?.name ||
    params.gravatar?.displayName ||
    params.githubProfile?.name ||
    params.gitlabProfile?.name ||
    params.duolingoProfile?.name ||
    params.bloggerProfile?.name ||
    Array.from(pgpNames)[0] ||
    (cal.found && cal.calendarName && cal.calendarName !== params.email ? cal.calendarName : null) ||
    params.youtubeChannel?.title ||
    null;

  const avatarUrl =
    params.googleMapsContrib?.avatarUrl ||
    params.gravatar?.thumbnailUrl ||
    params.githubProfile?.avatarUrl ||
    params.gitlabProfile?.avatarUrl ||
    params.duolingoProfile?.avatarUrl ||
    params.youtubeChannel?.avatarUrl ||
    params.libravatarUrl ||
    null;

  const location = params.gravatar?.currentLocation || params.bloggerProfile?.location || null;
  const bio = params.gravatar?.aboutMe || params.youtubeChannel?.description || params.bloggerProfile?.bio || null;

  const combinedPlatformHits: EmailPlatformProbe[] = [...(params.platformHits || [])];
  if (params.youtubeChannel?.checked && !combinedPlatformHits.some((p) => p.id === "youtube-channel")) {
    combinedPlatformHits.unshift({
      id: "youtube-channel",
      platform: "YouTube Channel & Handle",
      category: "Google",
      status: params.youtubeChannel.found ? "found" : "not_found",
      detail: params.youtubeChannel.found
        ? `${params.youtubeChannel.title || params.youtubeChannel.handle} (${params.youtubeChannel.channelId})${
            params.youtubeChannel.subscribers ? ` · ${params.youtubeChannel.subscribers}` : ""
          }`
        : "Tidak ada channel YouTube publik yang cocok langsung dengan local-part email",
      url: params.youtubeChannel.url || undefined,
      avatar: params.youtubeChannel.avatarUrl || undefined
    });
  }

  if (params.googleMapsContrib?.checked && !combinedPlatformHits.some((p) => p.id === "google-maps-contrib")) {
    combinedPlatformHits.unshift({
      id: "google-maps-contrib",
      platform: "Google Maps Contributor",
      category: "Google",
      status: params.googleMapsContrib.rateLimited
        ? "rate_limited"
        : params.googleMapsContrib.found
        ? "found"
        : "not_found",
      detail: params.googleMapsContrib.rateLimited
        ? "Google Maps membatasi scraping sementara (429); buka tautan profil langsung jika diperlukan"
        : params.googleMapsContrib.found
        ? `${params.googleMapsContrib.name || `GAIA ${detectedGaia}`}${
            params.googleMapsContrib.localGuideLevel ? ` · ${params.googleMapsContrib.localGuideLevel}` : ""
          }${
            typeof params.googleMapsContrib.reviewsCount === "number"
              ? ` · ${params.googleMapsContrib.reviewsCount} ulasan`
              : ""
          }`
        : "Profil kontributor Google Maps privat atau kosong",
      url: params.googleMapsContrib.profileUrl,
      avatar: params.googleMapsContrib.avatarUrl || undefined
    });
  }

  if (params.bloggerProfile?.checked && !combinedPlatformHits.some((p) => p.id === "blogger")) {
    combinedPlatformHits.push({
      id: "blogger",
      platform: "Google Blogger Profile",
      category: "Google",
      status: params.bloggerProfile.found ? "found" : "not_found",
      detail: params.bloggerProfile.found
        ? `${params.bloggerProfile.name || "Profil aktif"} · ${params.bloggerProfile.blogs?.length || 0} blog`
        : "Tidak ada profil Blogger publik untuk GAIA ID ini",
      url: params.bloggerProfile.url
    });
  }

  // Verified live artifact links ONLY (zero generic Google Search dorks!)
  const pivotLinks: GoogleGaiaIntelResult["pivotLinks"] = [];
  if (detectedGaia) {
    pivotLinks.push({
      label: "Google Maps Contributor Profile",
      description: `Profil langsung kontributor Google Maps untuk GAIA ID ${detectedGaia}`,
      url: `https://www.google.com/maps/contrib/${detectedGaia}`,
      category: "Maps"
    });
  }
  if (cal.found && params.email) {
    pivotLinks.push({
      label: "Google Calendar Public ICS Feed",
      description: `Umpan kalender publik aktif (${cal.events.length} agenda)`,
      url: `https://calendar.google.com/calendar/ical/${encodeURIComponent(params.email)}/public/basic.ics`,
      category: "Calendar"
    });
  }
  if (params.youtubeChannel?.found && params.youtubeChannel.url) {
    pivotLinks.push({
      label: `YouTube: ${params.youtubeChannel.title || params.youtubeChannel.handle}`,
      description: `Channel terverifikasi (${params.youtubeChannel.channelId})`,
      url: params.youtubeChannel.url,
      category: "Profile"
    });
  }
  if (params.gravatar?.profileUrl) {
    pivotLinks.push({
      label: `Gravatar: ${params.gravatar.displayName || params.gravatar.preferredUsername || "Profil"}`,
      description: "Profil identitas Gravatar terverifikasi dari hash MD5 email",
      url: params.gravatar.profileUrl,
      category: "Profile"
    });
  }
  if (params.githubProfile?.profileUrl) {
    pivotLinks.push({
      label: `GitHub: @${params.githubProfile.login}`,
      description: "Akun & riwayat commit terverifikasi dengan alamat email ini",
      url: params.githubProfile.profileUrl,
      category: "Profile"
    });
  }
  if (params.gitlabProfile?.profileUrl) {
    pivotLinks.push({
      label: `GitLab: @${params.gitlabProfile.username}`,
      description: "Profil developer publik GitLab yang cocok dengan email",
      url: params.gitlabProfile.profileUrl,
      category: "Profile"
    });
  }
  if (params.bloggerProfile?.found) {
    pivotLinks.push({
      label: `Blogger: ${params.bloggerProfile.name || detectedGaia}`,
      description: "Profil Blogger publik terkait GAIA ID",
      url: params.bloggerProfile.url,
      category: "Profile"
    });
  }

  return {
    query: params.query,
    queryType: params.queryType,
    gaiaId: detectedGaia,
    email: params.email,
    isGoogleHosted: params.isGoogleHosted,
    providerLabel: params.providerLabel,
    publicCalendarFound: cal.found,
    calendarName: cal.calendarName,
    calendarTimezone: cal.calendarTimezone,
    calendarEvents: cal.events,
    gravatarMatch: params.gravatar
      ? {
          displayName: params.gravatar.displayName,
          preferredUsername: params.gravatar.preferredUsername,
          thumbnailUrl: params.gravatar.thumbnailUrl,
          profileUrl: params.gravatar.profileUrl
        }
      : null,
    resolvedProfile:
      displayName || avatarUrl || aliasesSet.size > 0 || location || bio
        ? {
            displayName,
            avatarUrl,
            location,
            bio,
            aliases: Array.from(aliasesSet)
          }
        : null,
    youtubeChannel: params.youtubeChannel || null,
    googleMapsContrib: params.googleMapsContrib || null,
    bloggerProfile: params.bloggerProfile || null,
    platformHits: combinedPlatformHits,
    breaches: params.breaches || [],
    infostealerCount: params.infostealerCount || 0,
    pgpLinkedNames: Array.from(pgpNames),
    pgpLinkedEmails: Array.from(pgpEmails),
    waybackSnapshots,
    pivotLinks
  };
}

export function buildEmailPlatformProbes(params: {
  email: string;
  gravatar: any;
  libravatarFound: boolean;
  libravatarUrl: string;
  githubProfile: EmailIntelResult["githubProfile"];
  gitlabProfile: EmailIntelResult["gitlabProfile"];
  duolingoStatus: "found" | "not_found" | "rate_limited" | "error";
  duolingoProfile: EmailIntelResult["duolingoProfile"];
  microsoftAuth: EmailIntelResult["microsoftAuth"];
  protonStatus: "found" | "not_found" | "rate_limited" | "error";
  protonKeyInfo: EmailIntelResult["protonKeyInfo"];
  ubuntuPgpCount: number;
  openPgpFound: boolean;
  googleCalendarFound: boolean;
  googleCalendarName: string | null;
  hudsonStatus: "found" | "not_found" | "rate_limited" | "error";
  hudsonTotalLogs: number;
  emailRepStatus: "found" | "not_found" | "rate_limited" | "error";
  emailRepSummary?: string;
  extraSilentProbes?: EmailPlatformProbe[];
}): EmailPlatformProbe[] {
  const probes: EmailPlatformProbe[] = [
    {
      id: "google-calendar",
      platform: "Google Calendar Public ICS",
      category: "Google",
      status: params.googleCalendarFound ? "found" : "not_found",
      detail: params.googleCalendarFound
        ? `Kalender publik aktif${params.googleCalendarName ? `: "${params.googleCalendarName}"` : ""}`
        : "Kalender publik disetel privat atau tidak aktif",
      url: `https://calendar.google.com/calendar/ical/${encodeURIComponent(params.email)}/public/basic.ics`
    },
    {
      id: "microsoft",
      platform: "Microsoft / Outlook / Azure AD",
      category: "Identity",
      status: !params.microsoftAuth?.checked
        ? "error"
        : params.microsoftAuth.exists
        ? "found"
        : "not_found",
      detail: !params.microsoftAuth?.checked
        ? "Endpoint Microsoft tidak merespons"
        : params.microsoftAuth.exists
        ? `Akun terdaftar (${params.microsoftAuth.accountType || "Verified"}${
            params.microsoftAuth.federationBrand ? ` · ${params.microsoftAuth.federationBrand}` : ""
          })`
        : "Email tidak terdaftar pada direktori Microsoft"
    },
    {
      id: "protonmail",
      platform: "ProtonMail Keyserver (PKS)",
      category: "Security",
      status: params.protonStatus,
      detail: params.protonKeyInfo?.found
        ? `Kunci PGP ditemukan · Dibuat ${params.protonKeyInfo.createdAt?.slice(0, 10) || "tercatat"}`
        : params.protonStatus === "rate_limited"
        ? "Server PKS membatasi permintaan sementara"
        : "Tidak ada kunci PGP Proton terdaftar",
      createdAt: params.protonKeyInfo?.createdAt
    },
    {
      id: "github",
      platform: "GitHub Account & Commit Email",
      category: "Developer",
      status: params.githubProfile ? "found" : "not_found",
      detail: params.githubProfile
        ? `Cocok dengan @${params.githubProfile.login}${params.githubProfile.name ? ` (${params.githubProfile.name})` : ""}`
        : "Tidak ditemukan akun/commit publik dengan email ini",
      url: params.githubProfile?.profileUrl,
      avatar: params.githubProfile?.avatarUrl,
      createdAt: params.githubProfile?.createdAt
    },
    {
      id: "gitlab",
      platform: "GitLab Public Directory",
      category: "Developer",
      status: params.gitlabProfile ? "found" : "not_found",
      detail: params.gitlabProfile
        ? `Cocok dengan @${params.gitlabProfile.username} (${params.gitlabProfile.name})`
        : "Tidak ditemukan pada pencarian publik GitLab",
      url: params.gitlabProfile?.profileUrl,
      avatar: params.gitlabProfile?.avatarUrl
    },
    {
      id: "gravatar",
      platform: "Gravatar Profile (Automattic)",
      category: "Identity",
      status: params.gravatar ? "found" : "not_found",
      detail: params.gravatar
        ? `${params.gravatar.displayName || params.gravatar.preferredUsername || "Profil aktif"}${
            params.gravatar.currentLocation ? ` · ${params.gravatar.currentLocation}` : ""
          }`
        : "Hash MD5 email tidak terdaftar di Gravatar",
      url: params.gravatar?.profileUrl,
      avatar: params.gravatar?.thumbnailUrl
    },
    {
      id: "libravatar",
      platform: "Libravatar Open Avatar",
      category: "Identity",
      status: params.libravatarFound ? "found" : "not_found",
      detail: params.libravatarFound ? "Avatar publik tersedia via hash MD5" : "Tidak ada avatar Libravatar",
      avatar: params.libravatarFound ? params.libravatarUrl : undefined
    },
    {
      id: "duolingo",
      platform: "Duolingo User Lookup",
      category: "Lifestyle",
      status: params.duolingoStatus,
      detail:
        params.duolingoStatus === "found" && params.duolingoProfile
          ? `@${params.duolingoProfile.username}${
              params.duolingoProfile.learningLanguage ? ` · Belajar ${params.duolingoProfile.learningLanguage}` : ""
            }`
          : params.duolingoStatus === "rate_limited"
          ? "Duolingo membatasi kueri (Cloudflare/429)"
          : "Akun Duolingo tidak ditemukan",
      avatar: params.duolingoProfile?.avatarUrl,
      createdAt: params.duolingoProfile?.creationDate
    },
    ...(params.extraSilentProbes || []),
    {
      id: "pgp-keyservers",
      platform: "Ubuntu & OpenPGP Keyservers",
      category: "Security",
      status: params.ubuntuPgpCount > 0 || params.openPgpFound ? "found" : "not_found",
      detail:
        params.ubuntuPgpCount > 0 || params.openPgpFound
          ? `${params.ubuntuPgpCount + (params.openPgpFound && params.ubuntuPgpCount === 0 ? 1 : 0)} kunci PGP publik ditemukan (Nama/UID terekam)`
          : "Tidak ada kunci PGP publik pada Ubuntu/OpenPGP keyserver"
    },
    {
      id: "hudsonrock",
      platform: "Hudson Rock Infostealer Intel",
      category: "Security",
      status: params.hudsonStatus,
      detail:
        params.hudsonStatus === "found"
          ? `TERKOMPROMI INFOSTEALER (${params.hudsonTotalLogs} log malware terindeks)`
          : params.hudsonStatus === "rate_limited"
          ? "API Cavalier membatasi kuota sementara"
          : "Tidak ditemukan infeksi stealer pada indeks publik Hudson Rock"
    },
    {
      id: "emailrep",
      platform: "EmailRep Reputation & Profiles",
      category: "Reputation",
      status: params.emailRepStatus,
      detail: params.emailRepSummary || (params.emailRepStatus === "rate_limited" ? "Limit kueri harian EmailRep tercapai" : "Tidak ada data reputasi")
    }
  ];

  return probes;
}

export interface SilentProbeRawResponse {
  status: number;
  data: any;
}

export function parseSilentAccountProbes(input: {
  twitter?: SilentProbeRawResponse | null;
  spotify?: SilentProbeRawResponse | null;
  adobe?: SilentProbeRawResponse | null;
  anydo?: SilentProbeRawResponse | null;
  plurk?: SilentProbeRawResponse | null;
  mailru?: SilentProbeRawResponse | null;
  rambler?: SilentProbeRawResponse | null;
}): EmailPlatformProbe[] {
  const out: EmailPlatformProbe[] = [];

  // 1. X / Twitter (silent signup email_available check)
  if (input.twitter) {
    const { status, data } = input.twitter;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint X/Twitter tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Endpoint X/Twitter membatasi permintaan (rate limit)";
    } else if (status === 200 && typeof data?.taken === "boolean") {
      probeStatus = data.taken ? "found" : "not_found";
      detail = data.taken
        ? "Email terdaftar pada akun X / Twitter (silent check)"
        : "Email belum terdaftar di X / Twitter";
    }
    out.push({ id: "x-twitter", platform: "X / Twitter Account", category: "Identity", status: probeStatus, detail });
  }

  // 2. Spotify (silent signup validator)
  if (input.spotify) {
    const { status, data } = input.spotify;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Validator Spotify tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Spotify membatasi kueri sementara";
    } else if (status === 200 && typeof data?.status === "number") {
      if (data.status === 20) {
        probeStatus = "found";
        detail = "Email sudah terdaftar pada akun Spotify";
      } else if (data.status === 1) {
        probeStatus = "not_found";
        detail = "Email belum terdaftar di Spotify";
      } else if (data.status === 130) {
        probeStatus = "not_found";
        detail = String(data?.errors?.email || "Ditolak validator Spotify");
      } else {
        probeStatus = "not_found";
        detail = `Status Spotify: ${data.status}`;
      }
    }
    out.push({ id: "spotify-signup", platform: "Spotify Account", category: "Lifestyle", status: probeStatus, detail });
  }

  // 3. Adobe Creative Cloud (silent signin account & OAuth method resolver)
  if (input.adobe) {
    const { status, data } = input.adobe;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint Adobe IMS tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Adobe IMS membatasi kueri sementara";
    } else if (status === 200 && Array.isArray(data)) {
      if (data.length > 0) {
        probeStatus = "found";
        const types = Array.from(new Set(data.map((a: any) => String(a?.type || "individual")))).join(", ");
        const methods = Array.from(
          new Set(
            data.flatMap((a: any) =>
              Array.isArray(a?.authenticationMethods) ? a.authenticationMethods.map((m: any) => String(m?.id || "")) : []
            )
          )
        )
          .filter(Boolean)
          .join(", ");
        detail = `Akun Adobe terdaftar (${types})${methods ? ` · Metode: ${methods}` : ""}`;
      } else {
        probeStatus = "not_found";
        detail = "Tidak ada akun Adobe untuk email ini";
      }
    }
    out.push({ id: "adobe-ims", platform: "Adobe Creative Cloud", category: "Developer", status: probeStatus, detail });
  }

  // 4. Any.do (silent check_email)
  if (input.anydo) {
    const { status, data } = input.anydo;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint Any.do tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Any.do membatasi kueri sementara";
    } else if (status === 200 && typeof data?.user_exists === "boolean") {
      probeStatus = data.user_exists ? "found" : "not_found";
      detail = data.user_exists ? "Email terdaftar pada akun Any.do" : "Email tidak terdaftar di Any.do";
    }
    out.push({ id: "anydo", platform: "Any.do Workspace", category: "Lifestyle", status: probeStatus, detail });
  }

  // 5. Plurk (silent isEmailFound)
  if (input.plurk) {
    const { status, data } = input.plurk;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint Plurk tidak merespons";
    const str = String(data ?? "").trim().toLowerCase();
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Plurk membatasi kueri sementara";
    } else if (status === 200 && (str === "true" || str === "false")) {
      const exists = str === "true";
      probeStatus = exists ? "found" : "not_found";
      detail = exists ? "Email terdaftar pada akun Plurk" : "Email tidak terdaftar di Plurk";
    }
    out.push({ id: "plurk", platform: "Plurk Social", category: "Lifestyle", status: probeStatus, detail });
  }

  // 6. Mail.ru (silent exists API)
  if (input.mailru) {
    const { status, data } = input.mailru;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint Mail.ru tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Mail.ru membatasi kueri sementara";
    } else if (status === 200 && typeof data?.body?.exists === "boolean") {
      probeStatus = data.body.exists ? "found" : "not_found";
      detail = data.body.exists ? "Akun Mail.ru aktif terdeteksi" : "Email tidak terdaftar di Mail.ru";
    }
    out.push({ id: "mailru", platform: "Mail.ru Account", category: "Identity", status: probeStatus, detail });
  }

  // 7. Rambler (silent JSON-RPC get_email_account_info)
  if (input.rambler) {
    const { status, data } = input.rambler;
    let probeStatus: EmailPlatformProbe["status"] = "error";
    let detail = "Endpoint Rambler ID tidak merespons";
    if (status === 429 || status === 403) {
      probeStatus = "rate_limited";
      detail = "Rambler membatasi kueri sementara";
    } else if (status === 200 && typeof data?.result?.exists === "number") {
      const exists = data.result.exists === 1;
      probeStatus = exists ? "found" : "not_found";
      detail = exists ? "Akun Rambler ID aktif terdeteksi" : "Email tidak terdaftar di Rambler";
    }
    out.push({ id: "rambler", platform: "Rambler ID", category: "Identity", status: probeStatus, detail });
  }

  return out;
}

