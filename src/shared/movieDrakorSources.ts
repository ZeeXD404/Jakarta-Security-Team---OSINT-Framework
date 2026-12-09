import {
  classifyEmbedOrStreamUrl,
  decodeHtmlEntities,
  extractDirectStreamUrlsFromHtml,
  getAttr,
  isBlockedAdMirrorUrl,
  normalizeResolutionLabel,
  sanitizeAndRankMirrors,
  sanitizeExternalMediaUrl,
  stripHtmlTags
} from './anichinParser';
import type {
  AnimeCardItem,
  AnimeEpisodeLink,
  AnimeMediaKind,
  AnimeProviderId,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData
} from './anichinTypes';

export const REBAHIN_BASE_URL = 'https://rebahin.id';
export const DUTAFILM_BASE_URL = 'https://dutafilm-lk21.cloud';
export const DRAKORCUTE_BASE_URL = 'https://drakorcute.icu';
export const OPPADRAMA_BASE_URL = 'http://178.62.11.130';
export const SOHIB21_BASE_URL = 'https://sohib21.ink';
export const DRAKORINDO_BASE_URL = 'https://drakorindo.autos';

export const MOVIE_PROVIDER_ORDER: readonly AnimeProviderId[] = [
  'dutafilm-movie',
  'sohib21-movie',
  'samehadaku-movie',
  'oppadrama-movie',
  'rebahin-movie'
] as const;

export const DRAKOR_PROVIDER_ORDER: readonly AnimeProviderId[] = [
  'sohib21-drakor',
  'dutafilm-drakor',
  'oppadrama-drakor',
  'drakorindo-drakor',
  'drakorcute-drakor'
] as const;

export function getMovieOrDrakorProviderBase(provider: AnimeProviderId): { baseUrl: string; label: string; kind: AnimeMediaKind } | null {
  switch (provider) {
    case 'rebahin-movie':
      return { baseUrl: REBAHIN_BASE_URL, label: 'Rebahin Movie', kind: 'Movie' };
    case 'dutafilm-movie':
      return { baseUrl: DUTAFILM_BASE_URL, label: 'Dutafilm Movie', kind: 'Movie' };
    case 'sohib21-movie':
      return { baseUrl: SOHIB21_BASE_URL, label: 'Sohib21 Movie', kind: 'Movie' };
    case 'oppadrama-movie':
      return { baseUrl: OPPADRAMA_BASE_URL, label: 'Oppadrama Movie', kind: 'Movie' };
    case 'drakorcute-movie':
      return { baseUrl: DRAKORCUTE_BASE_URL, label: 'DrakorCute Movie', kind: 'Movie' };
    case 'samehadaku-movie':
      return { baseUrl: 'https://www.sankavollerei.web.id', label: 'Samehadaku Movie', kind: 'Movie' };
    case 'drakorcute-drakor':
      return { baseUrl: DRAKORCUTE_BASE_URL, label: 'DrakorCute', kind: 'Drakor' };
    case 'oppadrama-drakor':
      return { baseUrl: OPPADRAMA_BASE_URL, label: 'Oppadrama', kind: 'Drakor' };
    case 'dutafilm-drakor':
      return { baseUrl: DUTAFILM_BASE_URL, label: 'Dutafilm Drakor', kind: 'Drakor' };
    case 'sohib21-drakor':
      return { baseUrl: SOHIB21_BASE_URL, label: 'Sohib21 Drakor', kind: 'Drakor' };
    case 'drakorindo-drakor':
      return { baseUrl: DRAKORINDO_BASE_URL, label: 'DrakorIndo', kind: 'Drakor' };
    default:
      return null;
  }
}

/**
 * Encodes a relative/full URL path cleanly into a deterministic slug that survives
 * URL query sanitization without losing `/tv/`, `/eps/`, `/nonton/`, or `/film/` prefixes.
 * E.g. `/tv/signal-2026/` -> `tv__signal-2026`
 */
export function encodeStructuredMediaSlug(pathOrUrl: string, baseUrl: string): string {
  const raw = String(rawPathFromUrl(pathOrUrl, baseUrl) || '').replace(/^\/+|\/+$/g, '');
  if (!raw) return '';
  return raw
    .split('/')
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, ''))
    .filter(Boolean)
    .join('__')
    .slice(0, 140);
}

export function decodeStructuredMediaPath(slug: string): string {
  const clean = String(slug || '').trim().replace(/[^a-zA-Z0-9._-]/g, '');
  if (!clean) return '/';
  return `/${clean.split('__').filter(Boolean).join('/')}/`;
}

function rawPathFromUrl(urlOrPath: string, baseUrl: string): string {
  try {
    const parsed = urlOrPath.startsWith('http')
      ? new URL(urlOrPath)
      : new URL(urlOrPath, baseUrl);
    return parsed.pathname;
  } catch {
    return urlOrPath;
  }
}

const NSFW_SPAM_REGEX = /\b(?:bokep|jav\b|porn|xxx\b|hentai|18\+|dewasa|sex\b|slot\b|gacor|togel|judol|casino)\b/i;

export function isNsfwOrSpamMedia(title: string, slugOrUrl: string): boolean {
  return NSFW_SPAM_REGEX.test(`${title} ${slugOrUrl}`);
}

export function isUpcomingPlaceholderMedia(title: string, slugOrUrl: string): boolean {
  const combined = `${title} ${slugOrUrl}`;
  return /\b(?:2027|2028|2029|2030|upcoming|coming soon)\b/i.test(combined);
}

// ==================== 1. REBAHIN.ID (PRIMARY MOVIE SUB INDO) ====================

export function parseRebahinCardsHtml(html: string, limitCount = 24): AnimeCardItem[] {
  const out: AnimeCardItem[] = [];
  const seen = new Set<string>();
  const cardRe = /<article\b[^>]*class=["'][^"']*\bcard\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;

  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null) {
    const blk = m[1];
    const hrefMatch =
      blk.match(/<a\b[^>]*class=["'][^"']*\b(?:nt|pk)\b[^"']*["'][^>]*>/i) ||
      blk.match(/<h3[^>]*>[\s\S]*?(<a\b[^>]*>)/i) ||
      blk.match(/<a\b[^>]*>/i);
    if (!hrefMatch) continue;
    const tag = hrefMatch[1] || hrefMatch[0];
    const href = getAttr(tag, 'href');
    if (!href || (!href.includes('/film/') && !href.includes('/nonton/'))) continue;

    // Normalize watch/series slugs to `/nonton/<id-slug>/` when possible
    const cleanPath = rawPathFromUrl(href, REBAHIN_BASE_URL);
    const nontonPath = cleanPath.replace(/^\/film\//i, '/nonton/');
    const slug = encodeStructuredMediaSlug(nontonPath, REBAHIN_BASE_URL);
    if (!slug || seen.has(slug)) continue;

    const imgMatch = blk.match(/<img\b[^>]*>/i);
    const posterRaw =
      (imgMatch &&
        (getAttr(imgMatch[0], 'data-src') ||
          getAttr(imgMatch[0], 'data-lazy-src') ||
          getAttr(imgMatch[0], 'src'))) ||
      '';
    const posterUrl = sanitizeExternalMediaUrl(posterRaw, REBAHIN_BASE_URL);

    const h3Title = stripHtmlTags(blk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '');
    const altTitle = imgMatch ? getAttr(imgMatch[0], 'alt') : '';
    const title = (h3Title || altTitle).slice(0, 140);
    if (!title || isNsfwOrSpamMedia(title, slug) || isUpcomingPlaceholderMedia(title, slug)) continue;

    const yearMatch = stripHtmlTags(blk.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] || '');
    const scoreRaw = stripHtmlTags(blk.match(/<span\b[^>]*class=["'][^"']*\bb-s\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1] || '');
    const rating = scoreRaw.replace(/[^\d.]/g, '');

    seen.add(slug);
    out.push({
      slug,
      seriesSlug: slug,
      title,
      type: 'Movie',
      status: yearMatch || 'Sub Indo',
      episode: yearMatch ? `Movie · ${yearMatch}` : 'Full Movie',
      posterUrl,
      url: `${REBAHIN_BASE_URL}${nontonPath}`,
      score: rating,
      sourceBaseUrl: REBAHIN_BASE_URL,
      provider: 'rebahin-movie',
      sourceLabel: 'Rebahin Movie'
    });
    if (out.length >= limitCount) break;
  }

  return out;
}

export function parseRebahinSeriesAndWatchHtml(
  html: string,
  rawSlug: string
): { detail: AnimeSeriesDetail; watch: AnimeWatchData | null } {
  const relPath = decodeStructuredMediaPath(rawSlug);
  const titleRaw =
    stripHtmlTags(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
    stripHtmlTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')
      .replace(/^Nonton Film\s+/i, '')
      .replace(/\s*-\s*Rebahin.*$/i, '');
  const title = titleRaw.replace(/\s+Sub Indo.*$/i, '').trim() || rawSlug.replace(/-/g, ' ');

  const ogImg = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterMatch = html.match(/<div\b[^>]*class=["'][^"']*\bthumb\b[^"']*["'][^>]*>[\s\S]*?(<img\b[^>]*>)/i);
  const posterUrl = sanitizeExternalMediaUrl(
    (posterMatch && (getAttr(posterMatch[1], 'data-src') || getAttr(posterMatch[1], 'src'))) ||
      (ogImg ? getAttr(ogImg[0], 'content') : ''),
    REBAHIN_BASE_URL
  );

  const ogDesc = html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i);
  const synBlock =
    stripHtmlTags(html.match(/<p\b[^>]*class=["'][^"']*\b(?:sinopsis|desc|synopsis)\b[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || '') ||
    (ogDesc ? getAttr(ogDesc[0], 'content') : '');

  const mirrors: AnimeStreamMirror[] = [];

  // 1. Parse `data-embed` server switcher buttons (Rebahin's multi-server format)
  const embedAttrRe = /data-embed=["']([^"']+)["']/gi;
  let em: RegExpExecArray | null;
  let idx = 0;
  while ((em = embedAttrRe.exec(html)) !== null) {
    idx += 1;
    let decoded = decodeHtmlEntities(em[1]);
    try {
      if (/%3C|%22|%3A/i.test(decoded)) decoded = decodeURIComponent(decoded);
    } catch {
      // ignore URI error
    }
    const ifrMatch = decoded.match(/<iframe\b[^>]*>/i);
    const srcRaw = ifrMatch ? getAttr(ifrMatch[0], 'src') || getAttr(ifrMatch[0], 'data-src') : decoded;
    const safeUrl = sanitizeExternalMediaUrl(srcRaw, REBAHIN_BASE_URL);
    if (!safeUrl || isBlockedAdMirrorUrl(safeUrl)) continue;
    const hostLabel = (() => {
      try {
        const h = new URL(safeUrl).hostname.replace(/^www\./i, '');
        if (h.includes('freeon')) return 'Server Freeon HD';
        if (h.includes('abyss')) return 'Server Abyss HD';
        return `Server ${idx} (${h.split('.')[0]})`;
      } catch {
        return `Server ${idx}`;
      }
    })();
    const kind = classifyEmbedOrStreamUrl(safeUrl);
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label: hostLabel,
      serverName: hostLabel,
      resolution: '720p',
      embedUrl: safeUrl,
      directVideoUrl: kind !== 'iframe' ? safeUrl : '',
      streamKind: kind
    });
  }

  // 2. Also inspect direct <iframe> tags on page
  const ifrRe = /<iframe\b[^>]*>/gi;
  let fm: RegExpExecArray | null;
  while ((fm = ifrRe.exec(html)) !== null) {
    const srcRaw = getAttr(fm[0], 'data-src') || getAttr(fm[0], 'src');
    const safeUrl = sanitizeExternalMediaUrl(srcRaw, REBAHIN_BASE_URL);
    if (!safeUrl || isBlockedAdMirrorUrl(safeUrl)) continue;
    const kind = classifyEmbedOrStreamUrl(safeUrl);
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label: 'Player Utama HD',
      serverName: 'Player Utama',
      resolution: '720p',
      embedUrl: safeUrl,
      directVideoUrl: kind !== 'iframe' ? safeUrl : '',
      streamKind: kind
    });
  }

  const ranked = sanitizeAndRankMirrors(mirrors, 16);
  const fullEp: AnimeEpisodeLink = {
    slug: rawSlug,
    episodeNumber: 'Full',
    title: `${title} (Sub Indo)`,
    url: `${REBAHIN_BASE_URL}${relPath}`,
    releaseDate: '',
    provider: 'rebahin-movie'
  };

  const detail: AnimeSeriesDetail = {
    slug: rawSlug,
    title,
    altTitle: '',
    posterUrl,
    synopsis: synBlock || 'Film Sub Indo tersedia untuk ditonton langsung tanpa iklan popup.',
    status: 'Completed',
    type: 'Movie',
    studio: 'Rebahin Sub Indo',
    released: '',
    duration: '',
    rating: '',
    genres: ['Movie', 'Sub Indo'],
    episodes: [fullEp],
    sourceBaseUrl: REBAHIN_BASE_URL,
    provider: 'rebahin-movie',
    sourceLabel: 'Rebahin Movie'
  };

  const watch: AnimeWatchData | null =
    ranked.length > 0
      ? {
          episodeSlug: rawSlug,
          seriesSlug: rawSlug,
          seriesTitle: title,
          episodeTitle: `${title} (Movie Sub Indo)`,
          posterUrl,
          mirrors: ranked,
          prevEpisodeSlug: '',
          nextEpisodeSlug: '',
          episodes: [fullEp],
          sourceBaseUrl: REBAHIN_BASE_URL,
          provider: 'rebahin-movie',
          sourceLabel: 'Rebahin Movie'
        }
      : null;

  return { detail, watch };
}

// ==================== 2. IDMUVI ENGINE (DRAKORCUTE, DUTAFILM, OPPADRAMA, SOHIB21) ====================

export function parseIdmuviCardsHtml(
  html: string,
  baseUrl: string,
  provider: AnimeProviderId,
  sourceLabel: string,
  kind: AnimeMediaKind,
  limitCount = 24
): AnimeCardItem[] {
  const out: AnimeCardItem[] = [];
  const seen = new Set<string>();
  const articleRe = /<article\b[^>]*class=["'][^"']*\bitem\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;

  let m: RegExpExecArray | null;
  while ((m = articleRe.exec(html)) !== null) {
    const blk = m[1];
    const anchor =
      blk.match(/<div\b[^>]*class=["'][^"']*\bcontent-thumbnail\b[^"']*["'][^>]*>[\s\S]*?(<a\b[^>]*>)/i)?.[1] ||
      blk.match(/<a\b[^>]*>/i)?.[0];
    if (!anchor) continue;

    const href = getAttr(anchor, 'href');
    if (!href) continue;
    const seriesSlug = encodeStructuredMediaSlug(href, baseUrl);
    if (!seriesSlug || seen.has(seriesSlug)) continue;

    const imgMatch = blk.match(/<img\b[^>]*>/i);
    const posterRaw =
      (imgMatch &&
        (getAttr(imgMatch[0], 'data-src') ||
          getAttr(imgMatch[0], 'data-lazy-src') ||
          getAttr(imgMatch[0], 'data-original') ||
          getAttr(imgMatch[0], 'src'))) ||
      '';
    const posterUrl = sanitizeExternalMediaUrl(posterRaw, baseUrl, { preserveHttpForIp: true });

    const h2Title = stripHtmlTags(blk.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] || '');
    const anchorTitle = getAttr(anchor, 'title').replace(/^Permalink ke:\s*/i, '').trim();
    const imgAlt = imgMatch ? getAttr(imgMatch[0], 'alt') : '';
    const title = (h2Title || anchorTitle || imgAlt).slice(0, 140);
    if (!title || isNsfwOrSpamMedia(title, href) || isUpcomingPlaceholderMedia(title, href)) continue;

    const epBadge = stripHtmlTags(
      blk.match(/<div\b[^>]*class=["'][^"']*\bgmr-numbeps\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || ''
    );
    const qualBadge = stripHtmlTags(
      blk.match(/<div\b[^>]*class=["'][^"']*\bgmr-quality-item\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || ''
    );
    const ratingBadge = stripHtmlTags(
      blk.match(/<div\b[^>]*class=["'][^"']*\bgmr-rating-item\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || ''
    ).replace(/[^\d.]/g, '');

    const cardKind: AnimeMediaKind =
      href.includes('/tv/') || kind === 'Drakor' ? (kind === 'Movie' && !href.includes('/tv/') ? 'Movie' : 'Drakor') : 'Movie';

    seen.add(seriesSlug);
    out.push({
      slug: seriesSlug,
      seriesSlug,
      title,
      type: kind === 'Drakor' ? 'Drakor' : cardKind,
      status: qualBadge || 'Sub Indo',
      episode: epBadge || qualBadge || (cardKind === 'Movie' ? 'Full Movie' : 'Series'),
      posterUrl,
      url: sanitizeExternalMediaUrl(href, baseUrl, { preserveHttpForIp: true }),
      score: ratingBadge,
      sourceBaseUrl: baseUrl,
      provider,
      sourceLabel
    });
    if (out.length >= limitCount) break;
  }

  return out;
}

export function extractIdmuviMirrorsFromHtml(html: string, baseUrl: string): AnimeStreamMirror[] {
  const mirrors: AnimeStreamMirror[] = [];

  // 1. Standard iframe(s) in watch area
  const ifrRe = /<iframe\b[^>]*>/gi;
  let fm: RegExpExecArray | null;
  while ((fm = ifrRe.exec(html)) !== null) {
    const rawSrc = getAttr(fm[0], 'data-src') || getAttr(fm[0], 'src');
    if (!rawSrc || /google\.com\/recaptcha|googletagmanager|facebook\.com|about:blank/i.test(rawSrc)) continue;
    const safeUrl = sanitizeExternalMediaUrl(rawSrc, baseUrl);
    if (!safeUrl || isBlockedAdMirrorUrl(safeUrl)) continue;
    const kind = classifyEmbedOrStreamUrl(safeUrl);
    const label = (() => {
      try {
        const h = new URL(safeUrl).hostname.replace(/^www\./i, '');
        if (h.includes('playsobat')) return 'Server Playsobat HD';
        if (h.includes('asiastream')) return 'Server AsiaStream HD';
        if (h.includes('vidhide')) return 'Server Vidhide HD';
        return `Server ${mirrors.length + 1} (${h.split('.')[0]})`;
      } catch {
        return `Server ${mirrors.length + 1}`;
      }
    })();
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label,
      serverName: label,
      resolution: normalizeResolutionLabel(label) || '720p',
      embedUrl: safeUrl,
      directVideoUrl: kind !== 'iframe' ? safeUrl : '',
      streamKind: kind
    });
  }

  // 2. Direct stream links inside player/download HTML if present
  const directUrls = extractDirectStreamUrlsFromHtml(html, baseUrl);
  for (const d of directUrls) {
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label: d.kind === 'hls' ? 'Direct HLS Stream' : 'Direct MP4 Stream',
      serverName: 'Direct Stream',
      resolution: 'Auto',
      embedUrl: d.url,
      directVideoUrl: d.url,
      streamKind: d.kind
    });
  }

  return sanitizeAndRankMirrors(mirrors, 20);
}

export function parseIdmuviPlayerTabUrls(html: string, baseUrl: string): string[] {
  const tabBlock =
    html.match(/<ul\b[^>]*class=["'][^"']*\bmuvipro-player-tabs\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i)?.[1] || '';
  if (!tabBlock) return [];
  const urls: string[] = [];
  const aRe = /<a\b[^>]*href=["']([^"']*\bplayer=\d+[^"']*)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = aRe.exec(tabBlock)) !== null) {
    const safe = sanitizeExternalMediaUrl(decodeHtmlEntities(m[1]), baseUrl, { preserveHttpForIp: true });
    if (safe && !urls.includes(safe)) urls.push(safe);
    if (urls.length >= 4) break;
  }
  return urls;
}

export function parseIdmuviSeriesHtml(
  html: string,
  baseUrl: string,
  provider: AnimeProviderId,
  sourceLabel: string,
  rawSlug: string,
  defaultKind: AnimeMediaKind
): AnimeSeriesDetail {
  const titleRaw =
    stripHtmlTags(html.match(/<h1\b[^>]*class=["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
    stripHtmlTags(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  const title = titleRaw.replace(/^Nonton\s+/i, '').replace(/\s+Sub Indo.*$/i, '').trim() || rawSlug.replace(/__|[-_]/g, ' ');

  const thumbMatch =
    html.match(/<figure\b[^>]*class=["'][^"']*\bpull-left\b[^"']*["'][^>]*>[\s\S]*?(<img\b[^>]*>)/i) ||
    html.match(/<div\b[^>]*class=["'][^"']*\bgmr-movie-data\b[^"']*["'][^>]*>[\s\S]*?(<img\b[^>]*>)/i);
  const ogImg = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterRaw =
    (thumbMatch && (getAttr(thumbMatch[1], 'data-src') || getAttr(thumbMatch[1], 'src'))) ||
    (ogImg ? getAttr(ogImg[0], 'content') : '');
  const posterUrl = sanitizeExternalMediaUrl(posterRaw, baseUrl, { preserveHttpForIp: true });

  const synMatch =
    html.match(/<div\b[^>]*class=["'][^"']*\bentry-content\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
    html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i);
  const synopsis = synMatch
    ? (synMatch[0].includes('<meta') ? getAttr(synMatch[0], 'content') : stripHtmlTags(synMatch[1])).slice(0, 1200)
    : 'Sinopsis belum tersedia.';

  const genres: string[] = [];
  const genRe = /<a\b[^>]*rel=["']category tag["'][^>]*>([\s\S]*?)<\/a>/gi;
  let gm: RegExpExecArray | null;
  while ((gm = genRe.exec(html)) !== null) {
    const g = stripHtmlTags(gm[1]);
    if (g && !genres.includes(g)) genres.push(g);
  }

  // Extract `/eps/...` episode links
  const episodes: AnimeEpisodeLink[] = [];
  const seenEp = new Set<string>();
  const epRe = /<a\b[^>]*href=["']([^"']*\/eps\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let em: RegExpExecArray | null;
  while ((em = epRe.exec(html)) !== null) {
    const epHref = decodeHtmlEntities(em[1]);
    if (isNsfwOrSpamMedia('', epHref)) continue;
    const epSlug = encodeStructuredMediaSlug(epHref, baseUrl);
    if (!epSlug || seenEp.has(epSlug)) continue;
    seenEp.add(epSlug);
    const label = stripHtmlTags(em[2]);
    const epNum =
      label.match(/(?:Episode|Eps|Ep)\s*(\d+(?:\.\d+)?)/i)?.[1] ||
      epHref.match(/episode-(\d+(?:-\d+)?)/i)?.[1]?.replace('-', '.') ||
      String(episodes.length + 1);
    episodes.push({
      slug: epSlug,
      episodeNumber: epNum,
      title: label || `Episode ${epNum}`,
      url: sanitizeExternalMediaUrl(epHref, baseUrl, { preserveHttpForIp: true }),
      releaseDate: '',
      provider
    });
  }

  // If no `/eps/` list exists (single movie or standalone watch page), expose current slug when mirrors or player tabs exist
  if (episodes.length === 0) {
    const directMirrors = sanitizeAndRankMirrors(extractIdmuviMirrorsFromHtml(html, baseUrl), 8);
    const hasPlayerTabs = parseIdmuviPlayerTabUrls(html, baseUrl).length > 0;
    if (directMirrors.length > 0 || hasPlayerTabs) {
      episodes.push({
        slug: rawSlug,
        episodeNumber: 'Full',
        title: `${title} (Sub Indo)`,
        url: `${baseUrl}${decodeStructuredMediaPath(rawSlug)}`,
        releaseDate: '',
        provider
      });
    }
  } else {
    // Show latest episodes first or keep clean ascending order consistent with series view (descending latest first)
    episodes.reverse();
  }

  const effectiveKind: AnimeMediaKind =
    defaultKind === 'Movie' && !rawSlug.startsWith('tv__') ? 'Movie' : defaultKind;

  return {
    slug: rawSlug,
    title,
    altTitle: '',
    posterUrl,
    synopsis: synopsis || 'Sinopsis belum tersedia.',
    status: episodes.length > 1 ? `${episodes.length} Episode` : 'Sub Indo',
    type: effectiveKind,
    studio: sourceLabel,
    released: '',
    duration: '',
    rating: '',
    genres: genres.slice(0, 10),
    episodes,
    sourceBaseUrl: baseUrl,
    provider,
    sourceLabel
  };
}

export function parseIdmuviWatchHtml(
  html: string,
  baseUrl: string,
  provider: AnimeProviderId,
  sourceLabel: string,
  episodeSlug: string,
  extraTabMirrors: AnimeStreamMirror[] = []
): AnimeWatchData | null {
  const mirrors = sanitizeAndRankMirrors([...extractIdmuviMirrorsFromHtml(html, baseUrl), ...extraTabMirrors], 20);
  if (mirrors.length === 0) return null;

  const epTitleRaw =
    stripHtmlTags(html.match(/<h1\b[^>]*class=["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '') ||
    episodeSlug.replace(/__|[-_]/g, ' ');
  const epTitle = epTitleRaw.replace(/\s+Sub Indo.*$/i, '').trim();

  const ogImg = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterUrl = ogImg ? sanitizeExternalMediaUrl(getAttr(ogImg[0], 'content'), baseUrl, { preserveHttpForIp: true }) : '';

  // Infer parent `/tv/...` link if present
  const parentMatch = html.match(/<a\b[^>]*href=["']([^"']*\/tv\/[^"']+)["'][^>]*>/i);
  const seriesSlug = parentMatch ? encodeStructuredMediaSlug(parentMatch[1], baseUrl) : episodeSlug;

  // Also grab adjacent episode links from `/eps/` list if available
  const episodes: AnimeEpisodeLink[] = [];
  const seenEp = new Set<string>();
  const epRe = /<a\b[^>]*href=["']([^"']*\/eps\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let em: RegExpExecArray | null;
  while ((em = epRe.exec(html)) !== null) {
    const epHref = decodeHtmlEntities(em[1]);
    const epSlug = encodeStructuredMediaSlug(epHref, baseUrl);
    if (!epSlug || seenEp.has(epSlug)) continue;
    seenEp.add(epSlug);
    const label = stripHtmlTags(em[2]);
    const epNum =
      label.match(/(?:Episode|Eps|Ep)\s*(\d+(?:\.\d+)?)/i)?.[1] ||
      epHref.match(/episode-(\d+(?:-\d+)?)/i)?.[1]?.replace('-', '.') ||
      String(episodes.length + 1);
    episodes.push({
      slug: epSlug,
      episodeNumber: epNum,
      title: label || `Episode ${epNum}`,
      url: sanitizeExternalMediaUrl(epHref, baseUrl, { preserveHttpForIp: true }),
      releaseDate: '',
      provider
    });
  }

  return {
    episodeSlug,
    seriesSlug,
    seriesTitle: epTitle.replace(/\s+(?:Season\s+\d+\s+)?Episode\s+\d+.*$/i, '').trim() || epTitle,
    episodeTitle: epTitle,
    posterUrl,
    mirrors,
    prevEpisodeSlug: '',
    nextEpisodeSlug: '',
    episodes: episodes.reverse(),
    sourceBaseUrl: baseUrl,
    provider,
    sourceLabel
  };
}

// ==================== 3. DRAKORINDO.AUTOS (BACKUP 4 FOR DRAKOR) ====================

export function parseDrakorindoCardsHtml(html: string, limitCount = 20): AnimeCardItem[] {
  const out: AnimeCardItem[] = [];
  const seen = new Set<string>();
  const artRe = /<article\b[^>]*class=["'][^"']*\bmh-loop-item\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;

  let m: RegExpExecArray | null;
  while ((m = artRe.exec(html)) !== null) {
    const blk = m[1];
    const anchor = blk.match(/<a\b[^>]*>/i)?.[0];
    if (!anchor) continue;
    const href = getAttr(anchor, 'href');
    const slug = encodeStructuredMediaSlug(href, DRAKORINDO_BASE_URL);
    if (!slug || seen.has(slug)) continue;

    const img = blk.match(/<img\b[^>]*>/i)?.[0];
    const posterRaw = img ? getAttr(img, 'data-src') || getAttr(img, 'src') : '';
    const posterUrl = sanitizeExternalMediaUrl(posterRaw, DRAKORINDO_BASE_URL);

    const h3 = stripHtmlTags(blk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || '');
    const title = (h3 || (img ? getAttr(img, 'alt') : '')).replace(/^Download\s+/i, '').replace(/\s+Subtitle Indonesia$/i, '').trim().slice(0, 140);
    if (!title || isNsfwOrSpamMedia(title, href)) continue;

    seen.add(slug);
    out.push({
      slug,
      seriesSlug: slug,
      title,
      type: 'Drakor',
      status: 'Sub Indo',
      episode: 'Batch / Ep',
      posterUrl,
      url: sanitizeExternalMediaUrl(href, DRAKORINDO_BASE_URL),
      score: '',
      sourceBaseUrl: DRAKORINDO_BASE_URL,
      provider: 'drakorindo-drakor',
      sourceLabel: 'DrakorIndo'
    });
    if (out.length >= limitCount) break;
  }

  return out;
}

export function parseDrakorindoDetailAndWatch(html: string, slug: string): { detail: AnimeSeriesDetail; watch: AnimeWatchData | null } {
  const title =
    stripHtmlTags(html.match(/<h1\b[^>]*class=["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '')
      .replace(/^Download\s+/i, '')
      .replace(/\s+Subtitle Indonesia$/i, '')
      .trim() || slug.replace(/__|[-_]/g, ' ');

  const ogImg = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterUrl = ogImg ? sanitizeExternalMediaUrl(getAttr(ogImg[0], 'content'), DRAKORINDO_BASE_URL) : '';
  const synopsis = stripHtmlTags(
    html.match(/<div\b[^>]*class=["'][^"']*\bentry-content\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || ''
  ).slice(0, 1000);

  const mirrors: AnimeStreamMirror[] = extractIdmuviMirrorsFromHtml(html, DRAKORINDO_BASE_URL);
  const linkRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(html)) !== null) {
    const safeUrl = sanitizeExternalMediaUrl(lm[1], DRAKORINDO_BASE_URL);
    if (!safeUrl || isBlockedAdMirrorUrl(safeUrl)) continue;
    if (/pixeldrain|gofile|krakenfiles|acefile|mp4upload|mega\.nz|vidhide|streamwish|dood/i.test(safeUrl)) {
      const label = stripHtmlTags(lm[2]) || 'Mirror Stream';
      const res = normalizeResolutionLabel(label);
      const kind = classifyEmbedOrStreamUrl(safeUrl);
      mirrors.push({
        id: `m_${mirrors.length + 1}`,
        label: label.slice(0, 48),
        serverName: label.slice(0, 32),
        resolution: res,
        embedUrl: safeUrl,
        directVideoUrl: kind !== 'iframe' ? safeUrl : '',
        streamKind: kind
      });
    }
  }

  const ranked = sanitizeAndRankMirrors(mirrors, 20);
  const ep: AnimeEpisodeLink = {
    slug,
    episodeNumber: 'Full',
    title,
    url: `${DRAKORINDO_BASE_URL}${decodeStructuredMediaPath(slug)}`,
    releaseDate: '',
    provider: 'drakorindo-drakor'
  };

  return {
    detail: {
      slug,
      title,
      altTitle: '',
      posterUrl,
      synopsis: synopsis || 'Sinopsis belum tersedia.',
      status: 'Sub Indo',
      type: 'Drakor',
      studio: 'DrakorIndo',
      released: '',
      duration: '',
      rating: '',
      genres: ['Drakor', 'Sub Indo'],
      episodes: [ep],
      sourceBaseUrl: DRAKORINDO_BASE_URL,
      provider: 'drakorindo-drakor',
      sourceLabel: 'DrakorIndo'
    },
    watch:
      ranked.length > 0
        ? {
            episodeSlug: slug,
            seriesSlug: slug,
            seriesTitle: title,
            episodeTitle: title,
            posterUrl,
            mirrors: ranked,
            prevEpisodeSlug: '',
            nextEpisodeSlug: '',
            episodes: [ep],
            sourceBaseUrl: DRAKORINDO_BASE_URL,
            provider: 'drakorindo-drakor',
            sourceLabel: 'DrakorIndo'
          }
        : null
  };
}

// ==================== 4. SANKA SAMEHADAKU MOVIES (ANIME MOVIE SUB INDO) ====================

export function normalizeSamehadakuMoviesList(json: any): AnimeCardItem[] {
  const rows = Array.isArray(json?.data?.animeList) ? json.data.animeList : [];
  const out: AnimeCardItem[] = [];
  for (const row of rows) {
    const slug = String(row?.animeId || '').trim().slice(0, 140);
    const title = stripHtmlTags(String(row?.title || '')).slice(0, 140);
    if (!slug || !title) continue;
    out.push({
      slug,
      seriesSlug: slug,
      title,
      type: 'Movie',
      status: String(row?.status || 'Movie').trim().slice(0, 32),
      episode: 'Movie Sub Indo',
      posterUrl: sanitizeExternalMediaUrl(String(row?.poster || '')),
      url: sanitizeExternalMediaUrl(String(row?.samehadakuUrl || '')),
      score: String(row?.score || '').replace(/[^\d.]/g, '').slice(0, 16),
      sourceBaseUrl: 'https://www.sankavollerei.web.id',
      provider: 'samehadaku-movie',
      sourceLabel: 'Samehadaku Movie'
    });
  }
  return out;
}

/**
 * Extracts a clean search phrase from a movie/drakor/anime slug for cross-provider title failover
 * when the exact slug does not exist on backup APIs (e.g. `nonton__969681-spider-man-brand-new-day` -> `spider man brand new day`).
 */
export function extractSearchQueryFromSlug(rawSlug: string): string {
  const leaf = String(rawSlug || '')
    .split('__')
    .pop() || '';
  const cleaned = leaf
    .replace(/^\d{4,9}-/, '')
    .replace(/(?:subtitle-indonesia|sub-indo|full-movie|nonton|film|episode-\d+(?:-\d+)?|season-\d+)$/gi, '')
    .replace(/\b(19\d\d|20\d\d)\b/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 64);
}
