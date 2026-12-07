import type {
  DeepLifestyleProbeResult,
  GitHubDeepCommitRecord,
  TelegramBotUpdateEntry,
  TelegramForensicsResult
} from "../types";
import { decodeHtmlEntitiesShared, extractPivotsFromText, sanitizeHttpUrlShared } from "./usernameCatalog";

export function classifyTelegramInput(rawInput: string): {
  type: TelegramForensicsResult["inputType"];
  normalized: string;
  botToken?: string;
  inviteUrl?: string;
  handle?: string;
  numericId?: string;
} {
  const s = rawInput.trim();
  if (/^\d{6,14}:[A-Za-z0-9_-]{30,65}$/.test(s)) {
    return { type: "bot_token", normalized: s, botToken: s };
  }
  if (/^\d{5,15}$/.test(s)) {
    return { type: "numeric_id", normalized: s, numericId: s };
  }
  const inviteMatch = s.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(\+[A-Za-z0-9_-]+|joinchat\/[A-Za-z0-9_-]+)/i);
  if (inviteMatch?.[1]) {
    const path = inviteMatch[1];
    return { type: "invite_link", normalized: `https://t.me/${path}`, inviteUrl: `https://t.me/${path}` };
  }
  if (s.startsWith("+") && /^[+][A-Za-z0-9_-]{8,}$/.test(s)) {
    return { type: "invite_link", normalized: `https://t.me/${s}`, inviteUrl: `https://t.me/${s}` };
  }
  const handleMatch = s.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:s\/)?@?([A-Za-z0-9_]{4,36})/i);
  const handle = (handleMatch?.[1] || s.replace(/^@+/, "")).trim();
  return { type: "handle", normalized: handle, handle };
}

export function maskBotToken(token: string): string {
  const [idPart, secretPart] = token.split(":");
  if (!secretPart || secretPart.length < 10) return `${idPart || "***"}:****`;
  return `${idPart}:${secretPart.slice(0, 4)}...${secretPart.slice(-4)}`;
}

// Calibrated historical Telegram User ID -> registration year anchors
const TELEGRAM_ID_ANCHORS: { maxId: number; year: string; note: string }[] = [
  { maxId: 5_000_000, year: "2013", note: "Peluncuran awal Telegram (Agustus–Desember 2013)" },
  { maxId: 60_000_000, year: "2014", note: "Gelombang adopsi awal 2014" },
  { maxId: 160_000_000, year: "2015", note: "Registrasi era 2015" },
  { maxId: 280_000_000, year: "2016", note: "Registrasi era 2016" },
  { maxId: 460_000_000, year: "2017", note: "Registrasi era 2017" },
  { maxId: 720_000_000, year: "2018", note: "Registrasi era 2018" },
  { maxId: 1_020_000_000, year: "2019", note: "Registrasi era 2019" },
  { maxId: 1_550_000_000, year: "2020", note: "Registrasi era 2020" },
  { maxId: 2_147_483_647, year: "2021 (Pra-64bit)", note: "Batas akhir ruang User ID 32-bit (hingga Q3/Q4 2021)" },
  { maxId: 5_250_000_000, year: "2021–2022", note: "Transisi migrasi Telegram ke ruang ID 64-bit" },
  { maxId: 6_250_000_000, year: "2023", note: "Registrasi era 2023" },
  { maxId: 7_350_000_000, year: "2024", note: "Registrasi era 2024" },
  { maxId: 8_100_000_000, year: "2025", note: "Registrasi era 2025" },
  { maxId: 9_500_000_000, year: "2026+", note: "Registrasi modern 2026+" }
];

export function estimateTelegramIdCreation(idStr: string): NonNullable<TelegramForensicsResult["numericIdAnalysis"]> {
  const num = Number(idStr);
  const bitWidth = Number.isFinite(num) && num <= 2_147_483_647 ? "32-bit Legacy" : "64-bit Modern";

  let estimatedYearRange = "2026+";
  let notes = "ID berada di rentang akun modern Telegram (64-bit).";
  if (Number.isFinite(num)) {
    for (let i = 0; i < TELEGRAM_ID_ANCHORS.length; i++) {
      const cur = TELEGRAM_ID_ANCHORS[i];
      if (num <= cur.maxId) {
        const prevYear = i > 0 ? TELEGRAM_ID_ANCHORS[i - 1].year : "2013";
        estimatedYearRange = cur.year === prevYear ? cur.year : `${prevYear} — ${cur.year}`;
        notes = cur.note;
        break;
      }
    }
  }

  return {
    id: idStr,
    bitWidth,
    estimatedPeriod: bitWidth === "32-bit Legacy" ? "Era Awal / Lama (<= 2021)" : "Era Modern (>= 2021)",
    estimatedYearRange,
    notes,
    deepLinks: [
      { label: "Buka di Telegram App (tg://user)", url: `tg://user?id=${encodeURIComponent(idStr)}` },
      { label: "Resolve via Web Deep Link (@id)", url: `https://t.me/@id${encodeURIComponent(idStr)}` },
      {
        label: "Google Index Cache ID",
        url: `https://www.google.com/search?q=${encodeURIComponent(`"${idStr}" (telegram OR t.me OR tg)`)}`
      }
    ]
  };
}

export function parseTelegramPublicHtml(
  html: string,
  url: string,
  kind: "handle" | "invite_link",
  channelFeedHtml?: string | null
): TelegramForensicsResult["publicProfile"] {
  if (!html || html.includes('<meta property="og:title" content="Telegram: Contact">')) {
    return null;
  }

  const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/i);
  const descMatch = html.match(/<meta property="og:description" content="([^"]+)"/i);
  const imgMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);
  const extraMatch = html.match(/<div[^>]+class="[^"]*tgme_page_extra[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const pageTitleEl = html.match(/<div[^>]+class="[^"]*tgme_page_title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);

  const rawTitle = titleMatch?.[1] || pageTitleEl?.[1]?.replace(/<[^>]+>/g, " ").trim() || "";
  const title = decodeHtmlEntitiesShared(rawTitle).trim();
  if (!title) return null;

  const extra = extraMatch?.[1] ? decodeHtmlEntitiesShared(extraMatch[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : undefined;
  const description = descMatch?.[1] ? decodeHtmlEntitiesShared(descMatch[1]).trim() : undefined;
  const verified = /verified-icon/i.test(html);

  let entityKind: NonNullable<TelegramForensicsResult["publicProfile"]>["entityKind"] = "user";
  if (kind === "invite_link") entityKind = "invite";
  else if (extra && /subscriber/i.test(extra)) entityKind = "channel";
  else if (extra && /member/i.test(extra)) entityKind = "group";
  else if (extra && /monthly users/i.test(extra)) entityKind = "bot";
  else if (url.toLowerCase().endsWith("bot")) entityKind = "bot";

  const recentPosts: NonNullable<TelegramForensicsResult["publicProfile"]>["recentPosts"] = [];
  const postTexts: string[] = [];

  if (channelFeedHtml && channelFeedHtml.includes("tgme_widget_message_wrap")) {
    const blocks = channelFeedHtml.split(/class="tgme_widget_message_wrap/i).slice(1, 8);
    for (const block of blocks) {
      const textMatch = block.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/i);
      const viewsMatch = block.match(/class="tgme_widget_message_views"[^>]*>([^<]+)</i);
      const cleanText = textMatch?.[1]
        ? decodeHtmlEntitiesShared(textMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
        : "";
      if (cleanText) {
        postTexts.push(cleanText);
        recentPosts.push({
          dateIso: timeMatch?.[1] || undefined,
          text: cleanText.slice(0, 320),
          views: viewsMatch?.[1]?.trim()
        });
      }
    }
  }

  const pivots = extractPivotsFromText([description, extra, ...postTexts], "t.me");

  return {
    title,
    extra,
    description,
    avatarUrl: sanitizeHttpUrlShared(imgMatch?.[1]),
    entityKind,
    memberCountText: extra,
    verified,
    url,
    inviteValid: kind === "invite_link" ? Boolean(title && !/join group chat on telegram/i.test(title)) : undefined,
    extractedEmails: pivots.emails,
    extractedUrls: pivots.urls,
    extractedHandles: pivots.handles,
    recentPosts
  };
}

export function buildTelegramBotInspectionResult(
  token: string,
  meData: any,
  webhookData: any,
  updatesData: any
): TelegramForensicsResult {
  const masked = maskBotToken(token);
  if (!meData?.ok || !meData?.result) {
    return {
      query: masked,
      inputType: "bot_token",
      status: meData?.error_code === 401 || meData?.error_code === 404 ? "invalid" : "error",
      botTokenMasked: masked,
      errorDetail: meData?.description || "Token bot tidak valid atau telah dicabut oleh BotFather."
    };
  }

  const r = meData.result;
  const wh = webhookData?.ok ? webhookData.result : null;
  const rawUpdates = updatesData?.ok && Array.isArray(updatesData.result) ? updatesData.result : [];

  const recentUpdates: TelegramBotUpdateEntry[] = [];
  for (const upd of rawUpdates.slice(-20)) {
    const msg = upd.message || upd.edited_message || upd.channel_post || upd.callback_query?.message;
    const from = upd.message?.from || upd.callback_query?.from || msg?.from;
    const chat = msg?.chat;
    if (!chat && !from) continue;
    recentUpdates.push({
      updateId: Number(upd.update_id || 0),
      chatId: chat?.id !== undefined ? String(chat.id) : from?.id ? String(from.id) : "-",
      chatType: String(chat?.type || "unknown"),
      chatTitle: chat?.title ? String(chat.title) : undefined,
      chatUsername: chat?.username ? String(chat.username) : undefined,
      fromId: from?.id !== undefined ? String(from.id) : undefined,
      fromUsername: from?.username ? String(from.username) : undefined,
      fromName: [from?.first_name, from?.last_name].filter(Boolean).join(" ") || undefined,
      dateIso: msg?.date ? new Date(Number(msg.date) * 1000).toISOString() : undefined,
      textPreview: typeof msg?.text === "string" ? msg.text.slice(0, 140) : undefined
    });
  }

  return {
    query: masked,
    inputType: "bot_token",
    status: "found",
    botTokenMasked: masked,
    botInfo: {
      id: Number(r.id),
      isBot: Boolean(r.is_bot),
      firstName: String(r.first_name || r.username || "Bot"),
      username: String(r.username || ""),
      canJoinGroups: Boolean(r.can_join_groups),
      canReadAllGroupMessages: Boolean(r.can_read_all_group_messages),
      supportsInlineQueries: Boolean(r.supports_inline_queries)
    },
    webhookInfo: wh
      ? {
          url: String(wh.url || ""),
          hasCustomCertificate: Boolean(wh.has_custom_certificate),
          pendingUpdateCount: Number(wh.pending_update_count || 0),
          ipAddress: wh.ip_address ? String(wh.ip_address) : undefined,
          lastErrorDate: wh.last_error_date ? new Date(Number(wh.last_error_date) * 1000).toISOString() : undefined,
          lastErrorMessage: wh.last_error_message ? String(wh.last_error_message) : undefined,
          maxConnections: typeof wh.max_connections === "number" ? wh.max_connections : undefined
        }
      : null,
    recentUpdates,
    numericIdAnalysis: estimateTelegramIdCreation(String(r.id))
  };
}

export function extractGitHubCommitsList(
  repoFullName: string,
  commitsData: any
): GitHubDeepCommitRecord[] {
  if (!Array.isArray(commitsData)) return [];
  const out: GitHubDeepCommitRecord[] = [];
  for (const item of commitsData) {
    const sha = String(item?.sha || "").slice(0, 10);
    const authorEmail = String(item?.commit?.author?.email || "").trim().toLowerCase();
    const authorName = String(item?.commit?.author?.name || item?.author?.login || "Unknown").trim();
    const committerEmail = String(item?.commit?.committer?.email || "").trim().toLowerCase();
    const date = item?.commit?.author?.date ? String(item.commit.author.date) : undefined;
    const message = String(item?.commit?.message || "").split("\n")[0].slice(0, 120);
    const url = sanitizeHttpUrlShared(item?.html_url) || `https://github.com/${repoFullName}/commit/${item?.sha || ""}`;

    if (!authorEmail || !authorEmail.includes("@")) continue;
    const isNoReply = authorEmail.includes("users.noreply.github.com") || authorEmail.includes("noreply@");
    const idHintMatch = authorEmail.match(/^(\d+)\+/);
    out.push({
      sha,
      repo: repoFullName,
      authorName,
      authorEmail,
      committerEmail: committerEmail && committerEmail !== authorEmail ? committerEmail : undefined,
      date,
      message,
      isNoReply,
      githubIdHint: idHintMatch?.[1],
      url
    });
  }
  return out;
}

export function parseGravatarProfileEntry(
  entry: any,
  md5: string,
  sha256: string
): DeepLifestyleProbeResult["gravatar"] {
  if (!entry) {
    return {
      status: "not_found",
      md5,
      sha256,
      accounts: [],
      urls: []
    };
  }
  const accounts = Array.isArray(entry.accounts)
    ? entry.accounts
        .map((a: any) => ({
          shortname: String(a.shortname || a.domain || "account"),
          display: String(a.display || a.username || a.url || ""),
          url: sanitizeHttpUrlShared(a.url) || "",
          verified: Boolean(a.verified)
        }))
        .filter((a: any) => a.display || a.url)
    : [];

  const urls = Array.isArray(entry.urls)
    ? entry.urls
        .map((u: any) => ({
          title: String(u.title || "Link"),
          value: sanitizeHttpUrlShared(u.value) || ""
        }))
        .filter((u: any) => u.value)
    : [];

  return {
    status: "found",
    md5,
    sha256,
    displayName: entry.displayName ? String(entry.displayName) : undefined,
    preferredUsername: entry.preferredUsername ? String(entry.preferredUsername) : undefined,
    aboutMe: entry.aboutMe ? String(entry.aboutMe) : undefined,
    currentLocation: entry.currentLocation ? String(entry.currentLocation) : undefined,
    thumbnailUrl: sanitizeHttpUrlShared(entry.thumbnailUrl),
    profileUrl: sanitizeHttpUrlShared(entry.profileUrl),
    accounts,
    urls
  };
}

export function parseSpotifyPublicProfile(
  html: string | null,
  status: number,
  oembedData: any,
  username: string
): DeepLifestyleProbeResult["spotify"] {
  const profileUrl = `https://open.spotify.com/user/${encodeURIComponent(username)}`;
  if (status === 429 || status === 403) {
    return { status: "rate_limited", username, profileUrl, playlists: [], note: `HTTP ${status} dari Spotify Web` };
  }
  if (!html || status === 404) {
    return { status: "not_found", username, profileUrl, playlists: [] };
  }

  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1];
  const titleTag = html.match(/<title>([^<]+)<\/title>/i)?.[1];

  const cleanTitle = decodeHtmlEntitiesShared(ogTitle || oembedData?.title || titleTag || "").replace(/\s*[-|]\s*Spotify\s*$/i, "").trim();
  if (!cleanTitle || /page not found|spotify\s*[–-]\s*web player/i.test(cleanTitle.toLowerCase())) {
    return { status: "not_found", username, profileUrl, playlists: [] };
  }

  const playlistIds = new Set<string>();
  const plMatches = html.matchAll(/(?:open\.spotify\.com\/playlist\/|spotify:playlist:)([A-Za-z0-9]{15,30})/g);
  for (const m of plMatches) {
    if (m[1]) playlistIds.add(m[1]);
    if (playlistIds.size >= 12) break;
  }

  const playlists = Array.from(playlistIds).map((id) => ({
    id,
    title: `Playlist ${id}`,
    url: `https://open.spotify.com/playlist/${id}`
  }));

  const followersMatch = (ogDesc || html).match(/(\d[\d,.]*)\s*(?:Followers|Pengikut)/i);

  return {
    status: "found",
    username,
    displayName: cleanTitle,
    profileUrl,
    avatarUrl: sanitizeHttpUrlShared(ogImage || oembedData?.thumbnail_url),
    followersText: followersMatch ? `${followersMatch[1]} followers` : ogDesc ? decodeHtmlEntitiesShared(ogDesc).slice(0, 120) : undefined,
    playlists
  };
}

export function parseDuolingoUserJson(
  data: any,
  status: number
): DeepLifestyleProbeResult["duolingo"] {
  if (status === 403 || status === 429) {
    return { status: "rate_limited", courses: [], note: `HTTP ${status} dari Duolingo API` };
  }
  const u = Array.isArray(data?.users) && data.users.length > 0 ? data.users[0] : null;
  if (!u) {
    return { status: "not_found", courses: [] };
  }
  const courses = Array.isArray(u.courses)
    ? u.courses.slice(0, 8).map((c: any) => ({
        title: String(c.title || c.learningLanguage || "Course"),
        xp: Number(c.xp || 0),
        crowns: typeof c.crowns === "number" ? c.crowns : undefined
      }))
    : [];

  return {
    status: "found",
    id: typeof u.id === "number" ? u.id : undefined,
    username: u.username ? String(u.username) : undefined,
    name: u.name ? String(u.name) : undefined,
    creationDate: u.creationDate ? new Date(Number(u.creationDate) * 1000).toISOString() : undefined,
    streak: typeof u.streak === "number" ? u.streak : undefined,
    longestStreak: typeof u.streakData?.longestStreak?.length === "number" ? u.streakData.longestStreak.length : undefined,
    totalXp: typeof u.totalXp === "number" ? u.totalXp : undefined,
    learningLanguage: u.learningLanguageString ? String(u.learningLanguageString) : undefined,
    avatarUrl: sanitizeHttpUrlShared(u.picture ? `https:${u.picture}/xxlarge` : undefined),
    bio: u.bio ? String(u.bio).slice(0, 200) : undefined,
    hasPlus: Boolean(u.hasPlus),
    courses
  };
}
