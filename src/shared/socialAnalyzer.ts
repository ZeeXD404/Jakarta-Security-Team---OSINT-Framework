import type {
  GitHubCommitLeak,
  SocialBehavioralProfile,
  SocialIntelResult,
  SocialKeybaseProof,
  SocialWaybackRecord
} from "../types";
import { decodeHtmlEntitiesShared, extractPivotsFromText, sanitizeHttpUrlShared } from "./usernameCatalog";

export interface RawSocialInputs {
  username: string;
  ghUser: any;
  ghUserStatus?: number;
  ghRepos: any;
  ghEvents: any;
  ghOrgs: any;
  ghSshKeys: any;
  ghGpgKeys: any;
  ghHtml?: string | null;
  ghHtmlStatus?: number;
  ghAtomXml?: string | null;
  ghRawKeys?: string | null;
  ghRawGpg?: string | null;
  redditAbout: any;
  redditStatus?: number;
  redditComments: any;
  redditSubmitted: any;
  hnUser: any;
  telegramHtml: string | null;
  keybaseJson: any;
  gitlabJson: any;
  devtoUser: any;
  devtoArticles: any;
  linktreeHtml: string | null;
  mastodonJson: any;
  waybackResponses: { platform: string; targetUrl: string; data: any }[];
}

function emptyHistogram(): number[] {
  return new Array<number>(24).fill(0);
}

/**
 * Estimates probable UTC offset from the quietest consecutive 6-hour sleep window
 * (assumed to align roughly with 00:00-06:00 local time) when sample size >= 8.
 */
function estimateTimezoneFromHistogram(hourlyUtc: number[]): {
  peakWindowUtc: string | null;
  estimatedTimezone: string | null;
  confidenceNote: string;
  sampleCount: number;
} {
  const total = hourlyUtc.reduce((acc, n) => acc + n, 0);
  if (total < 4) {
    return {
      peakWindowUtc: null,
      estimatedTimezone: null,
      confidenceNote: "Sampel timestamp publik belum cukup (< 4 event) untuk estimasi zona waktu.",
      sampleCount: total
    };
  }

  // Peak 4-hour active window in UTC
  let bestPeakStart = 0;
  let bestPeakSum = -1;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += hourlyUtc[(start + k) % 24];
    if (sum > bestPeakSum) {
      bestPeakSum = sum;
      bestPeakStart = start;
    }
  }
  const peakEnd = (bestPeakStart + 4) % 24;
  const pad = (n: number) => String(n).padStart(2, "0");
  const peakWindowUtc = `${pad(bestPeakStart)}:00-${pad(peakEnd)}:00 UTC`;

  if (total < 8) {
    return {
      peakWindowUtc,
      estimatedTimezone: null,
      confidenceNote: `Aktivitas terbanyak di ${peakWindowUtc} (${total} event). Butuh >= 8 event untuk estimasi tidur/zona waktu.`,
      sampleCount: total
    };
  }

  // Find quietest 6-hour contiguous window (sleep trough)
  let minSleepStart = 0;
  let minSleepSum = Infinity;
  for (let start = 0; start < 24; start++) {
    let sum = 0;
    for (let k = 0; k < 6; k++) sum += hourlyUtc[(start + k) % 24];
    if (sum < minSleepSum) {
      minSleepSum = sum;
      minSleepStart = start;
    }
  }

  // Assume sleep trough starts near 00:00-01:00 local -> local = utc + offset
  // If sleepStartUtc = 17:00 UTC -> 17 + 7 = 24 (00:00 local) => UTC+7
  let offset = (24 - minSleepStart) % 24;
  if (offset > 12) offset -= 24;
  const sign = offset >= 0 ? "+" : "";
  const label =
    offset === 7
      ? "UTC+7 (WIB / Asia Tenggara)"
      : offset === 8
      ? "UTC+8 (WITA / SG / MY)"
      : offset === 9
      ? "UTC+9 (WIT / JP / KR)"
      : `UTC${sign}${offset}`;

  return {
    peakWindowUtc,
    estimatedTimezone: label,
    confidenceNote: `Estimasi dari ${total} timestamp publik (puncak aktif ${peakWindowUtc}, jeda tidur sekitar ${pad(minSleepStart)}:00-${pad((minSleepStart + 6) % 24)}:00 UTC).`,
    sampleCount: total
  };
}

function safeHostname(urlStr?: string): string | null {
  if (!urlStr) return null;
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function buildDeepSocialIntel(input: RawSocialInputs): SocialIntelResult {
  const encoded = encodeURIComponent(input.username);
  const emailSet = new Set<string>();
  const domainSet = new Set<string>();
  const aliasSet = new Set<string>();
  const crossLinks: SocialBehavioralProfile["crossLinks"] = [];

  const sourcesStatus: NonNullable<SocialIntelResult["sourcesStatus"]> = [];

  const atomHourly = emptyHistogram();
  let atomEventCount = 0;
  const atomRepoSet = new Set<string>();
  if (typeof input.ghAtomXml === "string" && input.ghAtomXml.includes("<feed")) {
    const pubMatches = input.ghAtomXml.matchAll(/<published>([^<]+)<\/published>/gi);
    for (const pm of pubMatches) {
      const d = new Date(pm[1]);
      if (!Number.isNaN(d.getTime())) {
        atomHourly[d.getUTCHours()] += 1;
        atomEventCount += 1;
      }
    }
    const escapedUser = input.username.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const repoMatches = input.ghAtomXml.matchAll(
      new RegExp(`href=["']https:\\/\\/github\\.com\\/${escapedUser}\\/([A-Za-z0-9._-]+)(?:\\/|"|')`, "gi")
    );
    for (const rm of repoMatches) {
      const rName = rm[1];
      if (rName && !["followers", "following", "repositories", "stars"].includes(rName.toLowerCase())) {
        atomRepoSet.add(rName);
      }
      if (atomRepoSet.size >= 8) break;
    }
  }

  const rawSshCount =
    typeof input.ghRawKeys === "string"
      ? input.ghRawKeys
          .split(/\r?\n/)
          .filter((line) => /^(ssh-|ecdsa-|sk-)/i.test(line.trim())).length
      : 0;
  const rawGpgCount =
    typeof input.ghRawGpg === "string"
      ? (input.ghRawGpg.match(/BEGIN PGP PUBLIC KEY BLOCK/g) || []).length
      : 0;

  // 1. GitHub Deep Forensics (REST API + Unauthenticated HTML/Atom Fallback)
  let github: SocialIntelResult["github"] = null;
  if (input.ghUser?.login) {
    const u = input.ghUser;
    const repos = Array.isArray(input.ghRepos)
      ? input.ghRepos.map((r: any) => ({
          name: String(r.name || ""),
          url: sanitizeHttpUrlShared(r.html_url),
          description: r.description ? String(r.description) : undefined,
          stars: Number(r.stargazers_count || 0),
          language: r.language ? String(r.language) : undefined,
          updatedAt: String(r.updated_at || "")
        }))
      : Array.from(atomRepoSet).map((name) => ({
          name,
          url: `https://github.com/${encoded}/${encodeURIComponent(name)}`,
          stars: 0,
          updatedAt: ""
        }));

    const orgs = Array.isArray(input.ghOrgs)
      ? input.ghOrgs.slice(0, 10).map((o: any) => ({
          login: String(o.login || ""),
          avatar: sanitizeHttpUrlShared(o.avatar_url),
          url: `https://github.com/${encodeURIComponent(String(o.login || ""))}`
        }))
      : [];

    const ghHourly = emptyHistogram();
    const leakMap = new Map<string, GitHubCommitLeak>();
    const eventsList = Array.isArray(input.ghEvents) ? input.ghEvents : [];

    for (const ev of eventsList) {
      if (ev?.created_at) {
        const d = new Date(ev.created_at);
        if (!Number.isNaN(d.getTime())) {
          ghHourly[d.getUTCHours()] += 1;
        }
      }
      if (ev?.type === "PushEvent" && Array.isArray(ev?.payload?.commits)) {
        const repoName = String(ev.repo?.name || "");
        for (const c of ev.payload.commits) {
          const rawEmail = typeof c?.author?.email === "string" ? c.author.email.trim().toLowerCase() : "";
          const authorName = typeof c?.author?.name === "string" ? c.author.name.trim() : "";
          if (authorName) aliasSet.add(authorName);
          if (rawEmail && rawEmail.includes("@")) {
            const isNoReply = rawEmail.includes("noreply.github.com") || rawEmail.includes("noreply@");
            if (!leakMap.has(rawEmail)) {
              leakMap.set(rawEmail, {
                email: rawEmail,
                authorName: authorName || u.login,
                repo: repoName,
                isNoReply
              });
            }
            if (!isNoReply) {
              emailSet.add(rawEmail);
            }
          }
        }
      }
    }

    const totalEventHourly = ghHourly.reduce((a, b) => a + b, 0);
    const effectiveHourly = totalEventHourly > 0 ? ghHourly : atomHourly;
    const effectiveEventCount = eventsList.length > 0 ? eventsList.length : atomEventCount;

    if (u.name) aliasSet.add(String(u.name));
    const blogUrl = sanitizeHttpUrlShared(u.blog);
    if (blogUrl) {
      const host = safeHostname(blogUrl);
      if (host) domainSet.add(host);
      crossLinks.push({
        source: "GitHub",
        targetType: "Website",
        targetValue: blogUrl,
        url: blogUrl,
        verified: false
      });
    }
    if (u.twitter_username) {
      crossLinks.push({
        source: "GitHub",
        targetType: "Twitter (X)",
        targetValue: `@${u.twitter_username}`,
        url: `https://x.com/${encodeURIComponent(String(u.twitter_username))}`,
        verified: false
      });
    }

    const bioPivots = extractPivotsFromText([u.bio, u.company], "github.com");
    bioPivots.emails.forEach((m) => emailSet.add(m));
    bioPivots.urls.forEach((uItem) => {
      const h = safeHostname(uItem);
      if (h) domainSet.add(h);
    });

    github = {
      login: String(u.login),
      name: u.name ? String(u.name) : undefined,
      bio: u.bio ? String(u.bio) : undefined,
      location: u.location ? String(u.location) : undefined,
      company: u.company ? String(u.company) : undefined,
      blog: blogUrl,
      twitterUsername: u.twitter_username ? String(u.twitter_username) : undefined,
      followers: Number(u.followers || 0),
      following: Number(u.following || 0),
      publicRepos: Number(u.public_repos || 0),
      createdAt: String(u.created_at || ""),
      avatar: sanitizeHttpUrlShared(u.avatar_url),
      url: sanitizeHttpUrlShared(u.html_url),
      repos,
      orgs,
      sshKeysCount: Array.isArray(input.ghSshKeys) ? input.ghSshKeys.length : rawSshCount,
      gpgKeysCount: Array.isArray(input.ghGpgKeys) ? input.ghGpgKeys.length : rawGpgCount,
      leakedCommitEmails: Array.from(leakMap.values()).slice(0, 12),
      hourlyUtc: effectiveHourly,
      recentEventCount: effectiveEventCount
    };
  } else if (
    typeof input.ghHtml === "string" &&
    input.ghHtml &&
    input.ghHtmlStatus === 200 &&
    !input.ghHtml.toLowerCase().includes("page not found")
  ) {
    const html = input.ghHtml;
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
    const ogImgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    const repoCountMatch =
      html.match(/tab=repositories[^>]*>[\s\S]{0,200}?Counter[^>]*title=["']([\d,]+)["']/i) ||
      html.match(/has\s+([\d,]+)\s+repositories\s+available/i);
    const followerCountMatch =
      html.match(/tab=followers[^>]*>\s*<span[^>]*>\s*([\d,.]+[km]?)\s*<\/span>/i) ||
      html.match(/([\d,.]+[km]?)\s*<\/span>\s*followers/i);

    const parseAbbrev = (rawNum?: string): number => {
      if (!rawNum) return 0;
      const clean = rawNum.trim().toLowerCase().replace(/,/g, "");
      if (clean.endsWith("k")) return Math.round(parseFloat(clean) * 1000);
      if (clean.endsWith("m")) return Math.round(parseFloat(clean) * 1000000);
      const parsed = parseInt(clean, 10);
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    const fullName = nameMatch?.[1] ? decodeHtmlEntitiesShared(nameMatch[1]) : undefined;
    const rawBio = bioAttrMatch?.[1]
      ? decodeHtmlEntitiesShared(bioAttrMatch[1])
      : bioDivMatch?.[1]
      ? decodeHtmlEntitiesShared(bioDivMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " "))
      : undefined;
    const bio = rawBio && rawBio.trim() ? rawBio.trim() : undefined;
    const location = locMatch?.[1] ? decodeHtmlEntitiesShared(locMatch[1]) : undefined;
    const company = orgWorkMatch?.[1] ? decodeHtmlEntitiesShared(orgWorkMatch[1]) : undefined;
    const blogUrl = sanitizeHttpUrlShared(urlItemMatch?.[1]);
    const twitterUsername = xLinkMatch?.[1];

    const orgSet = new Set<string>();
    const orgMatches = html.matchAll(/data-hovercard-type=["']organization["'][^>]*href=["']\/([^"'/?]+)["']/gi);
    for (const om of orgMatches) {
      if (om[1]) orgSet.add(om[1]);
      if (orgSet.size >= 10) break;
    }

    const pinnedRepos: { name: string; url?: string; description?: string; stars: number; language?: string; updatedAt: string }[] = [];
    const pinnedMatches = html.matchAll(/<span[^>]+class=["'][^"']*repo[^"']*["'][^>]*>\s*([^<]+?)\s*<\/span>/gi);
    const seenPinned = new Set<string>();
    for (const pm of pinnedMatches) {
      const rName = pm[1]?.trim();
      if (rName && !seenPinned.has(rName)) {
        seenPinned.add(rName);
        pinnedRepos.push({
          name: rName,
          url: `https://github.com/${encoded}/${encodeURIComponent(rName)}`,
          stars: 0,
          updatedAt: ""
        });
      }
      if (pinnedRepos.length >= 6) break;
    }
    for (const atomRepo of atomRepoSet) {
      if (!seenPinned.has(atomRepo) && pinnedRepos.length < 8) {
        seenPinned.add(atomRepo);
        pinnedRepos.push({
          name: atomRepo,
          url: `https://github.com/${encoded}/${encodeURIComponent(atomRepo)}`,
          stars: 0,
          updatedAt: ""
        });
      }
    }

    if (fullName) aliasSet.add(fullName);
    if (blogUrl) {
      const host = safeHostname(blogUrl);
      if (host) domainSet.add(host);
      crossLinks.push({
        source: "GitHub",
        targetType: "Website",
        targetValue: blogUrl,
        url: blogUrl,
        verified: false
      });
    }
    if (twitterUsername) {
      crossLinks.push({
        source: "GitHub",
        targetType: "Twitter (X)",
        targetValue: `@${twitterUsername}`,
        url: `https://x.com/${encodeURIComponent(twitterUsername)}`,
        verified: false
      });
    }

    const bioPivots = extractPivotsFromText([bio, company], "github.com");
    bioPivots.emails.forEach((m) => emailSet.add(m));
    bioPivots.urls.forEach((uItem) => {
      const h = safeHostname(uItem);
      if (h) domainSet.add(h);
    });

    github = {
      login: input.username,
      name: fullName,
      bio,
      location,
      company,
      blog: blogUrl,
      twitterUsername,
      followers: parseAbbrev(followerCountMatch?.[1]),
      following: 0,
      publicRepos: parseAbbrev(repoCountMatch?.[1]),
      createdAt: "",
      avatar: sanitizeHttpUrlShared(ogImgMatch?.[1]),
      url: `https://github.com/${encoded}`,
      repos: pinnedRepos,
      orgs: Array.from(orgSet).map((login) => ({
        login,
        url: `https://github.com/${encodeURIComponent(login)}`
      })),
      sshKeysCount: rawSshCount,
      gpgKeysCount: rawGpgCount,
      leakedCommitEmails: [],
      hourlyUtc: atomHourly,
      recentEventCount: atomEventCount
    };
  }

  if (input.ghUserStatus === 403 || input.ghUserStatus === 429) {
    sourcesStatus.push({
      source: "GitHub",
      status: "rate_limited",
      detail: github
        ? "REST API GitHub terkena limit (HTTP 403/429); profil & jam aktif dipulihkan via HTML + Atom feed publik"
        : "REST API GitHub terkena limit (HTTP 403/429)"
    });
  }

  if (input.redditStatus === 403 || input.redditStatus === 429) {
    sourcesStatus.push({
      source: "Reddit",
      status: input.redditStatus === 403 ? "blocked" : "rate_limited",
      detail: `Reddit menolak akses langsung tanpa sesi autentikasi (HTTP ${input.redditStatus})`
    });
  }

  // 2. Reddit Behavioral Profiler
  let reddit: SocialIntelResult["reddit"] = null;
  const rd = input.redditAbout?.data;
  if (rd?.name) {
    const rdHourly = emptyHistogram();
    const subCount = new Map<string, number>();
    const rawComments = Array.isArray(input.redditComments?.data?.children)
      ? input.redditComments.data.children
      : [];
    const rawSubmitted = Array.isArray(input.redditSubmitted?.data?.children)
      ? input.redditSubmitted.data.children
      : [];

    const textSamples: string[] = [];
    for (const item of [...rawComments, ...rawSubmitted]) {
      const d = item?.data;
      if (!d) continue;
      if (typeof d.subreddit === "string" && d.subreddit) {
        subCount.set(d.subreddit, (subCount.get(d.subreddit) || 0) + 1);
      }
      if (typeof d.created_utc === "number" && d.created_utc > 0) {
        const dt = new Date(d.created_utc * 1000);
        rdHourly[dt.getUTCHours()] += 1;
      }
      if (d.body) textSamples.push(String(d.body));
      if (d.selftext) textSamples.push(String(d.selftext));
      if (d.title) textSamples.push(String(d.title));
    }

    const rdPivots = extractPivotsFromText(textSamples, "reddit.com");
    rdPivots.emails.forEach((m) => emailSet.add(m));

    const recentComments = rawComments.slice(0, 8).map((c: any) => ({
      subreddit: String(c.data?.subreddit || ""),
      body: String(c.data?.body || "").slice(0, 240),
      score: Number(c.data?.score ?? 0),
      permalink: sanitizeHttpUrlShared(`https://www.reddit.com${c.data?.permalink || ""}`),
      createdUtc: typeof c.data?.created_utc === "number" ? c.data.created_utc : undefined
    }));

    const topSubreddits = Array.from(subCount.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));

    reddit = {
      name: String(rd.name),
      totalKarma: Number(rd.total_karma ?? 0),
      createdUtc: Number(rd.created_utc ?? 0),
      avatar: sanitizeHttpUrlShared(rd.icon_img?.split("?")[0]),
      url: `https://www.reddit.com/user/${encoded}`,
      recentComments,
      topSubreddits,
      hourlyUtc: rdHourly
    };
  }

  // 3. HackerNews
  let hackerNews: SocialIntelResult["hackerNews"] = null;
  if (input.hnUser?.id) {
    const aboutPlain = input.hnUser.about ? String(input.hnUser.about).replace(/<[^>]+>/g, " ").slice(0, 300) : null;
    if (aboutPlain) {
      const hnPivots = extractPivotsFromText([aboutPlain], "news.ycombinator.com");
      hnPivots.emails.forEach((m) => emailSet.add(m));
      hnPivots.urls.forEach((uItem) => {
        const h = safeHostname(uItem);
        if (h) domainSet.add(h);
      });
    }
    hackerNews = {
      id: String(input.hnUser.id),
      karma: Number(input.hnUser.karma ?? 0),
      created: Number(input.hnUser.created ?? 0),
      about: aboutPlain,
      url: `https://news.ycombinator.com/user?id=${encoded}`
    };
  }

  // 4. Telegram
  let telegram: SocialIntelResult["telegram"] = null;
  if (
    typeof input.telegramHtml === "string" &&
    input.telegramHtml &&
    !input.telegramHtml.includes('<meta property="og:title" content="Telegram: Contact">') &&
    (input.telegramHtml.includes("tgme_page_title") || input.telegramHtml.includes("tgme_page_extra"))
  ) {
    const html = input.telegramHtml;
    const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
    const descMatch = html.match(/<meta property="og:description" content="([^"]+)"/i);
    const imgMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);
    if (titleMatch?.[1]) {
      const title = decodeHtmlEntitiesShared(titleMatch[1]);
      const description = descMatch?.[1] ? decodeHtmlEntitiesShared(descMatch[1]) : "";
      if (title) aliasSet.add(title);
      const tgPivots = extractPivotsFromText([description], "t.me");
      tgPivots.emails.forEach((m) => emailSet.add(m));
      tgPivots.urls.forEach((uItem) => {
        const h = safeHostname(uItem);
        if (h) domainSet.add(h);
      });
      telegram = {
        title,
        description,
        url: `https://t.me/${encoded}`,
        avatar: sanitizeHttpUrlShared(imgMatch?.[1])
      };
    }
  }

  // 5. Keybase Cryptographic Proofs
  let keybase: SocialIntelResult["keybase"] = null;
  const kb = input.keybaseJson?.them;
  if (kb?.basics?.username) {
    const proofsRaw = Array.isArray(kb.proofs_summary?.all) ? kb.proofs_summary.all : [];
    const proofs: SocialKeybaseProof[] = proofsRaw.map((p: any) => ({
      proofType: String(p.proof_type || "unknown"),
      nametag: String(p.nametag || ""),
      serviceUrl: sanitizeHttpUrlShared(p.service_url),
      humanUrl: sanitizeHttpUrlShared(p.human_url)
    }));

    for (const p of proofs) {
      if (p.proofType === "dns" || p.proofType === "generic_web_site") {
        domainSet.add(p.nametag.toLowerCase());
      }
      crossLinks.push({
        source: "Keybase",
        targetType: p.proofType,
        targetValue: p.nametag,
        url: p.humanUrl || p.serviceUrl,
        verified: true
      });
    }

    const pgpFingerprints = Array.isArray(kb.public_keys?.pgp_public_keys)
      ? kb.public_keys.pgp_public_keys.map((k: any) => String(k.key_fingerprint || "")).filter(Boolean)
      : kb.public_keys?.primary?.key_fingerprint
      ? [String(kb.public_keys.primary.key_fingerprint)]
      : [];

    const btcAddresses = Array.isArray(kb.cryptocurrency_addresses?.bitcoin)
      ? kb.cryptocurrency_addresses.bitcoin.map((b: any) => String(b.address || "")).filter(Boolean)
      : [];

    if (kb.profile?.full_name) aliasSet.add(String(kb.profile.full_name));

    keybase = {
      username: String(kb.basics.username),
      fullName: kb.profile?.full_name ? String(kb.profile.full_name) : undefined,
      bio: kb.profile?.bio ? String(kb.profile.bio) : undefined,
      location: kb.profile?.location ? String(kb.profile.location) : undefined,
      avatar: sanitizeHttpUrlShared(kb.pictures?.primary?.url),
      url: `https://keybase.io/${encodeURIComponent(String(kb.basics.username))}`,
      proofs,
      pgpFingerprints,
      btcAddresses
    };
  }

  // 6. GitLab
  let gitlab: SocialIntelResult["gitlab"] = null;
  const gl = Array.isArray(input.gitlabJson) ? input.gitlabJson[0] : null;
  if (gl?.username) {
    if (gl.name) aliasSet.add(String(gl.name));
    gitlab = {
      id: Number(gl.id || 0),
      username: String(gl.username),
      name: String(gl.name || gl.username),
      state: String(gl.state || "active"),
      avatar: sanitizeHttpUrlShared(gl.avatar_url),
      url: sanitizeHttpUrlShared(gl.web_url) || `https://gitlab.com/${encodeURIComponent(String(gl.username))}`,
      bio: gl.bio ? String(gl.bio) : undefined,
      location: gl.location ? String(gl.location) : undefined,
      organization: gl.organization ? String(gl.organization) : undefined
    };
  }

  // 7. Dev.to
  let devto: SocialIntelResult["devto"] = null;
  if (input.devtoUser?.username) {
    const dv = input.devtoUser;
    if (dv.name) aliasSet.add(String(dv.name));
    const webUrl = sanitizeHttpUrlShared(dv.website_url);
    if (webUrl) {
      const h = safeHostname(webUrl);
      if (h) domainSet.add(h);
      crossLinks.push({
        source: "Dev.to",
        targetType: "Website",
        targetValue: webUrl,
        url: webUrl,
        verified: false
      });
    }
    if (dv.github_username) {
      crossLinks.push({
        source: "Dev.to",
        targetType: "GitHub",
        targetValue: `@${dv.github_username}`,
        url: `https://github.com/${encodeURIComponent(String(dv.github_username))}`,
        verified: true
      });
    }
    if (dv.twitter_username) {
      crossLinks.push({
        source: "Dev.to",
        targetType: "Twitter (X)",
        targetValue: `@${dv.twitter_username}`,
        url: `https://x.com/${encodeURIComponent(String(dv.twitter_username))}`,
        verified: false
      });
    }
    const articles = Array.isArray(input.devtoArticles)
      ? input.devtoArticles.slice(0, 5).map((a: any) => ({
          title: String(a.title || ""),
          url: sanitizeHttpUrlShared(a.url) || "",
          publishedAt: String(a.published_at || ""),
          reactions: Number(a.public_reactions_count || 0)
        }))
      : [];

    devto = {
      username: String(dv.username),
      name: String(dv.name || dv.username),
      summary: dv.summary ? String(dv.summary) : undefined,
      avatar: sanitizeHttpUrlShared(dv.profile_image),
      url: `https://dev.to/${encodeURIComponent(String(dv.username))}`,
      githubUsername: dv.github_username ? String(dv.github_username) : undefined,
      twitterUsername: dv.twitter_username ? String(dv.twitter_username) : undefined,
      websiteUrl: webUrl,
      joinedAt: dv.joined_at ? String(dv.joined_at) : undefined,
      articles
    };
  }

  // 8. Linktree Aggregator Extractor
  let linktree: SocialIntelResult["linktree"] = null;
  if (
    typeof input.linktreeHtml === "string" &&
    input.linktreeHtml &&
    !input.linktreeHtml.toLowerCase().includes("the page you’re looking for doesn’t exist") &&
    !input.linktreeHtml.toLowerCase().includes("the page you're looking for doesn't exist")
  ) {
    const html = input.linktreeHtml;
    const links: { title: string; url: string }[] = [];
    const seenLinkUrls = new Set<string>();
    let ltTitle: string | undefined;
    let ltDesc: string | undefined;
    let ltAvatar: string | undefined;

    const nextMatch = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (nextMatch?.[1]) {
      try {
        const parsed = JSON.parse(nextMatch[1]);
        const pp = parsed?.props?.pageProps;
        const acc = pp?.account;
        if (acc?.pageTitle) ltTitle = String(acc.pageTitle);
        if (acc?.description) ltDesc = String(acc.description);
        if (acc?.profilePictureUrl) ltAvatar = sanitizeHttpUrlShared(acc.profilePictureUrl);

        const rawLinks = Array.isArray(pp?.links) ? pp.links : [];
        for (const l of rawLinks) {
          const safeU = sanitizeHttpUrlShared(l?.url);
          if (safeU && !seenLinkUrls.has(safeU)) {
            seenLinkUrls.add(safeU);
            links.push({ title: String(l.title || safeU), url: safeU });
          }
        }
        const socialLinks = Array.isArray(pp?.socialLinks) ? pp.socialLinks : [];
        for (const sl of socialLinks) {
          const safeU = sanitizeHttpUrlShared(sl?.url);
          if (safeU && !seenLinkUrls.has(safeU)) {
            seenLinkUrls.add(safeU);
            links.push({ title: String(sl.type || "Social"), url: safeU });
          }
        }
      } catch {
        // Fallback below
      }
    }

    if (links.length === 0) {
      const hrefs = Array.from(html.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi));
      for (const m of hrefs) {
        const safeU = sanitizeHttpUrlShared(m[1]);
        if (!safeU) continue;
        const h = safeHostname(safeU);
        if (!h || h === "linktr.ee" || h.endsWith(".linktr.ee") || h.includes("cookie") || h.includes("privacy")) continue;
        if (!seenLinkUrls.has(safeU)) {
          seenLinkUrls.add(safeU);
          const anchorText = decodeHtmlEntitiesShared(m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
          links.push({ title: anchorText || h, url: safeU });
        }
        if (links.length >= 12) break;
      }
    }

    if (links.length > 0 || html.includes("__NEXT_DATA__")) {
      for (const l of links) {
        const h = safeHostname(l.url);
        if (h) domainSet.add(h);
        crossLinks.push({
          source: "Linktree",
          targetType: l.title,
          targetValue: l.url,
          url: l.url,
          verified: true
        });
      }
      linktree = {
        username: input.username,
        title: ltTitle,
        description: ltDesc,
        avatar: ltAvatar,
        url: `https://linktr.ee/${encoded}`,
        links: links.slice(0, 15)
      };
    }
  }

  // 9. Mastodon
  let mastodon: SocialIntelResult["mastodon"] = null;
  const mAcc = input.mastodonJson?.id ? input.mastodonJson : null;
  if (mAcc?.acct) {
    const fields = Array.isArray(mAcc.fields)
      ? mAcc.fields.map((f: any) => {
          const valStr = String(f.value || "");
          const hrefMatch = valStr.match(/href=["'](https?:\/\/[^"']+)["']/i);
          const safeU = sanitizeHttpUrlShared(hrefMatch?.[1]);
          if (safeU) {
            const h = safeHostname(safeU);
            if (h) domainSet.add(h);
            crossLinks.push({
              source: "Mastodon",
              targetType: String(f.name || "Link"),
              targetValue: safeU,
              url: safeU,
              verified: Boolean(f.verified_at)
            });
          }
          return {
            name: String(f.name || ""),
            valueUrl: safeU,
            verifiedAt: f.verified_at || null
          };
        })
      : [];

    if (mAcc.display_name) aliasSet.add(String(mAcc.display_name));

    mastodon = {
      acct: String(mAcc.acct),
      displayName: String(mAcc.display_name || mAcc.acct),
      url: sanitizeHttpUrlShared(mAcc.url) || `https://mastodon.social/@${encoded}`,
      note: String(mAcc.note || "").replace(/<[^>]+>/g, " ").trim().slice(0, 220) || undefined,
      avatar: sanitizeHttpUrlShared(mAcc.avatar),
      followersCount: Number(mAcc.followers_count || 0),
      statusesCount: Number(mAcc.statuses_count || 0),
      fields
    };
  }

  // 10. Wayback CDX Historical Snapshots
  const wayback: SocialWaybackRecord[] = [];
  for (const wb of input.waybackResponses ?? []) {
    const rows = Array.isArray(wb.data) ? wb.data : [];
    // CDX output=json returns header row ["timestamp","original","statuscode"] followed by data rows
    if (rows.length > 1) {
      const dataRows = rows.slice(1);
      const firstTs = String(dataRows[0]?.[0] || "");
      const lastTs = String(dataRows[dataRows.length - 1]?.[0] || "");
      wayback.push({
        platform: wb.platform,
        targetUrl: wb.targetUrl,
        snapshotsCount: dataRows.length,
        firstTimestamp: firstTs || undefined,
        lastTimestamp: lastTs || undefined,
        archiveUrl: `https://web.archive.org/web/*/${wb.targetUrl}`
      });
    }
  }

  // Combine UTC histograms across GitHub + Reddit
  const combinedHourlyUtc = emptyHistogram();
  if (github?.hourlyUtc) {
    for (let h = 0; h < 24; h++) combinedHourlyUtc[h] += github.hourlyUtc[h];
  }
  if (reddit?.hourlyUtc) {
    for (let h = 0; h < 24; h++) combinedHourlyUtc[h] += reddit.hourlyUtc[h];
  }

  const tzInfo = estimateTimezoneFromHistogram(combinedHourlyUtc);

  const behavioralProfile: SocialBehavioralProfile = {
    combinedHourlyUtc,
    sampleCount: tzInfo.sampleCount,
    peakWindowUtc: tzInfo.peakWindowUtc,
    estimatedTimezone: tzInfo.estimatedTimezone,
    confidenceNote: tzInfo.confidenceNote,
    discoveredEmails: Array.from(emailSet).slice(0, 12),
    discoveredDomains: Array.from(domainSet).slice(0, 15),
    discoveredAliases: Array.from(aliasSet).slice(0, 10),
    crossLinks: crossLinks.slice(0, 25)
  };

  return {
    username: input.username,
    github,
    reddit,
    hackerNews,
    telegram,
    keybase,
    gitlab,
    devto,
    linktree,
    mastodon,
    wayback,
    behavioralProfile,
    sourcesStatus
  };
}
