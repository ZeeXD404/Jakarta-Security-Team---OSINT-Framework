import type {
  AnimeCardItem,
  AnimeEpisodeLink,
  AnimeHomePayload,
  AnimeMediaKind,
  AnimeSearchPayload,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData,
  VideoResolutionLabel
} from './anichinTypes';

export const ANICHIN_BASE_CANDIDATES = [
  'https://z1.anichin.blog',
  'https://donghive.vip',
  'https://anichin.moe',
  'https://anichin.cafe',
  'https://anichin.team',
  'https://anichin.vip'
] as const;

const AD_ONLY_HOST_REGEX =
  /(?:safelink|shortlink|ouo\.io|ouo\.press|shrinkme|shrinkearn|adf\.ly|clk\.sh|exe\.io|fc\.lc|za\.gl|linkvertise|sfile\.mobi\/ads|minunetclose|highperformanceformat|popads\.net|popcash|onclickads|exoclick|juicyads|adsterra|propellerads|trafficjunky|hilltopads|doubleclick\.net|googlesyndication|adservice\.google|revenuehits|mgid\.com|taboola\.com|outbrain\.com|driverhugoverblown|semuadisini|upfiles\.com|send\.now|fileq\.net)/i;

const AD_SPAM_LABEL_REGEX =
  /(?:\[ads?\]|\[iklan\]|\b(?:iklan|ads?|adsterra|popunder|popup|promo|slot|togel|gacor|judol|judi|betting|casino|safelink|shortlink|vpn\s*gratis|download\s*apk\s*vip)\b)/i;

const AD_PRONE_EMBED_HOST_REGEX =
  /(?:abyssplayer|abysscdn|nuvorel\.top|vidara\.to|morencius\.com|streamruby|rubystream|streamwish|wishembed|filelions|vidhide|earnvid|hglink|dood\.|ds2play|d000d|lulustream|luluvdo|voe\.sx|upn\.one|strmup)/i;

const DEAD_PLACEHOLDER_EMBED_REGEX =
  /(?:plyr\.freeon\.site|playsobat\.xyz\/e\/y81zml4bpcwl)/i;

const CLEAN_EMBED_HOST_REGEX =
  /(?:blogger\.com|googlevideo\.com|okcdn\.ru|ok\.ru|odnoklassniki|odysee\.com|rumble\.com|play\.d\.tube|playsobat\.xyz|asiastream\.cc|mp4upload\.com|dailymotion\.com|youtube\.com|youtu\.be|drive\.google\.com|acefile\.co|sametv\.online|desustream\.net)/i;

const DOWNLOAD_FOLDER_HOST_REGEX = /(?:gofile\.io|mediafire\.com|mega\.nz|krakenfiles\.com|pixeldrain\.com|terabox)/i;

export function isBlockedAdMirrorUrl(rawUrl: string, rawLabel = ''): boolean {
  const url = String(rawUrl || '').trim();
  const label = String(rawLabel || '').trim();
  if (label && AD_SPAM_LABEL_REGEX.test(label)) return true;
  if (!url) return false;
  if (AD_ONLY_HOST_REGEX.test(url)) return true;
  if (DEAD_PLACEHOLDER_EMBED_REGEX.test(url)) return true;
  if (/\/(?:ads?|banner|popunder|popup|click|redirect)\b/i.test(url) && !/\.(m3u8|mp4)(\?|$)/i.test(url)) {
    return true;
  }
  return false;
}

export function isAdProneEmbedUrl(rawUrl: string): boolean {
  const url = String(rawUrl || '').trim();
  if (!url) return false;
  if (/\.(m3u8|mp4)(\?|$|#)/i.test(url)) return false;
  return AD_PRONE_EMBED_HOST_REGEX.test(url);
}

export function stripAdTrackingParams(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const trackingKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'];
    for (const k of trackingKeys) {
      u.searchParams.delete(k);
    }
    if (u.hostname.toLowerCase().includes('rumble.com')) {
      u.searchParams.delete('pub');
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function scoreMirrorPriority(m: AnimeStreamMirror): number {
  let score = 0;
  if (m.streamKind === 'hls') score += 600;
  else if (m.streamKind === 'mp4') score += 550;
  else if (m.embedUrl && CLEAN_EMBED_HOST_REGEX.test(m.embedUrl)) score += 300;
  else if (m.embedUrl && DOWNLOAD_FOLDER_HOST_REGEX.test(m.embedUrl)) score += 45;
  else if (m.embedUrl && isAdProneEmbedUrl(m.embedUrl)) score += 20;
  else if (m.embedUrl) score += 140;
  else score += 60; // lazy server

  if (m.resolution === '1080p') score += 40;
  else if (m.resolution === '720p') score += 30;
  else if (m.resolution === '480p') score += 20;
  else if (m.resolution === '360p') score += 10;

  return score;
}

export function sanitizeAndRankMirrors(mirrors: AnimeStreamMirror[], limitCount = 20): AnimeStreamMirror[] {
  const nonSpam: AnimeStreamMirror[] = [];
  const seen = new Set<string>();
  for (const m of mirrors) {
    const targetUrl = m.directVideoUrl || m.embedUrl;
    if (isBlockedAdMirrorUrl(targetUrl, m.label)) continue;
    const cleanedEmbed = m.embedUrl ? stripAdTrackingParams(m.embedUrl) : '';
    const cleanedDirect = m.directVideoUrl ? stripAdTrackingParams(m.directVideoUrl) : '';
    const dedup = `${m.resolution}|${cleanedDirect || cleanedEmbed || m.lazyServerId || m.id}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    nonSpam.push({
      ...m,
      embedUrl: cleanedEmbed,
      directVideoUrl: cleanedDirect
    });
  }

  // Prefer ad-free / clean servers: remove ad-prone embed hosts whenever at least one clean or lazy server exists
  const cleanOnly = nonSpam.filter((m) => m.streamKind !== 'iframe' || !isAdProneEmbedUrl(m.embedUrl));
  const pool = cleanOnly.length > 0 ? cleanOnly : nonSpam;

  pool.sort((a, b) => scoreMirrorPriority(b) - scoreMirrorPriority(a));
  return pool.slice(0, limitCount).map((m, idx) => ({ ...m, id: `m_${idx + 1}` }));
}

export function labelForThemesiaBase(baseUrl: string): string {
  try {
    const host = new URL(baseUrl).hostname.replace(/^www\./i, '');
    if (host.includes('donghive')) return 'Donghive';
    if (host.includes('anichin')) return 'Anichin Mirror';
    return host;
  } catch {
    return 'Donghua Mirror';
  }
}

export function extractParentSeriesSlugFromHtml(html: string): string {
  const m =
    html.match(/<div\b[^>]*class=["'][^"']*\bnvsc\b[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>/i) ||
    html.match(/<span\b[^>]*class=["'][^"']*\bdetpost\b[^"']*["'][^>]*>[\s\S]*?<a\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  if (!m?.[1]) return '';
  return extractSlugFromUrl(m[1]);
}

export function decodeHtmlEntities(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—');
}

export function stripHtmlTags(raw: string): string {
  return decodeHtmlEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function decodeBase64Safe(input: string): string {
  const clean = input.trim();
  if (!clean) return '';
  try {
    if (typeof atob === 'function') {
      const bin = atob(clean);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
  } catch {
    // ignore atob fallback
  }
  try {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(clean, 'base64').toString('utf-8');
    }
  } catch {
    // ignore
  }
  return '';
}

export function sanitizeExternalMediaUrl(
  rawUrl: string,
  baseOrigin?: string,
  options?: { preserveHttpForIp?: boolean }
): string {
  const trimmed = decodeHtmlEntities(String(rawUrl || '')).trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';

  let normalized = trimmed;
  if (normalized.startsWith('//')) {
    normalized = `https:${normalized}`;
  } else if (normalized.startsWith('/') && baseOrigin) {
    normalized = `${baseOrigin.replace(/\/+$/, '')}${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return '';
    }
    const isBareIpv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
    if (parsed.protocol === 'http:' && !(options?.preserveHttpForIp && isBareIpv4)) {
      parsed.protocol = 'https:';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractSlugFromUrl(urlStr: string): string {
  const trimmed = String(urlStr || '').trim();
  if (!trimmed) return '';
  try {
    const u = trimmed.startsWith('http') ? new URL(trimmed) : new URL(trimmed, 'https://anichin.cafe');
    const parts = u.pathname
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .filter(Boolean);
    if (parts.length === 0) return '';
    if ((parts[0] === 'seri' || parts[0] === 'anime' || parts[0] === 'watch') && parts[1]) {
      return parts[1].replace(/[^a-zA-Z0-9._-]/g, '');
    }
    return parts[parts.length - 1].replace(/[^a-zA-Z0-9._-]/g, '');
  } catch {
    return trimmed
      .replace(/^\/+|\/+$/g, '')
      .split('/')
      .pop()
      ?.replace(/[^a-zA-Z0-9._-]/g, '') || '';
  }
}

export function normalizeMediaKind(raw: string): AnimeMediaKind {
  const lower = raw.toLowerCase();
  if (lower.includes('drakor') || lower.includes('drama korea') || lower.includes('kdrama')) return 'Drakor';
  if (lower.includes('movie') || lower.includes('film')) return 'Movie';
  if (lower.includes('special') || lower.includes('ova') || lower.includes('ona')) return 'Special';
  if (lower.includes('anime') && !lower.includes('donghua')) return 'Anime';
  return 'Donghua';
}

export function normalizeResolutionLabel(raw: string): VideoResolutionLabel {
  const lower = raw.toLowerCase();
  if (lower.includes('1080') || lower.includes('fhd')) return '1080p';
  if (lower.includes('720') || lower.includes('hd')) return '720p';
  if (lower.includes('480') || lower.includes('sd')) return '480p';
  if (lower.includes('360') || lower.includes('low')) return '360p';
  return 'Auto';
}

export function getAttr(tagHtml: string, attrName: string): string {
  const re = new RegExp(`${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = tagHtml.match(re);
  return decodeHtmlEntities((m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim());
}

function parseArticleCards(chunk: string, baseUrl: string): AnimeCardItem[] {
  const out: AnimeCardItem[] = [];
  const seen = new Set<string>();
  const articleRe = /<article\b[^>]*class=["'][^"']*\bbs\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi;

  let match: RegExpExecArray | null;
  while ((match = articleRe.exec(chunk)) !== null) {
    const block = match[1];
    const anchorMatch = block.match(/<a\b[^>]*>/i);
    if (!anchorMatch) continue;
    const href = getAttr(anchorMatch[0], 'href');
    const url = sanitizeExternalMediaUrl(href, baseUrl);
    const slug = extractSlugFromUrl(url || href);
    if (!slug || seen.has(slug)) continue;

    const imgMatch = block.match(/<img\b[^>]*>/i);
    const posterRaw =
      (imgMatch &&
        (getAttr(imgMatch[0], 'data-src') ||
          getAttr(imgMatch[0], 'data-lazy-src') ||
          getAttr(imgMatch[0], 'data-original') ||
          getAttr(imgMatch[0], 'src'))) ||
      '';
    const posterUrl = sanitizeExternalMediaUrl(posterRaw, baseUrl);

    const ttMatch = block.match(/<div\b[^>]*class=["'][^"']*\btt\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const h2Match = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const rawTitle =
      stripHtmlTags(h2Match?.[1] || '') ||
      stripHtmlTags(ttMatch?.[1] || '') ||
      getAttr(anchorMatch[0], 'title') ||
      (imgMatch ? getAttr(imgMatch[0], 'alt') : '');
    const title = rawTitle.slice(0, 140);
    if (!title) continue;

    const epMatch = block.match(/<span\b[^>]*class=["'][^"']*\bepx\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const typeMatch = block.match(/<div\b[^>]*class=["'][^"']*\btypez\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const statusMatch = block.match(/<div\b[^>]*class=["'][^"']*\bstatus\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const scoreMatch = block.match(/<div\b[^>]*class=["'][^"']*\bnumscore\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);

    const episode = stripHtmlTags(epMatch?.[1] || '').slice(0, 48) || 'Terbaru';
    const typeRaw = stripHtmlTags(typeMatch?.[1] || '');
    const status = stripHtmlTags(statusMatch?.[1] || '') || (episode.toLowerCase().includes('end') ? 'Completed' : 'Ongoing');
    const score = stripHtmlTags(scoreMatch?.[1] || '');

    const isSeriesUrl = /\/seri\/|\/anime\//i.test(url || href);
    const derivedSeriesSlug = isSeriesUrl
      ? slug
      : slug
          .replace(/-(?:episode|ep)-\d+(?:-\d+)?(?:-subtitle-indonesia|-sub-indo)?$/i, '')
          .replace(/-subtitle-indonesia$/i, '')
          .trim() || slug;
    const sourceLabel = labelForThemesiaBase(baseUrl);

    seen.add(slug);
    out.push({
      slug,
      seriesSlug: derivedSeriesSlug,
      title,
      type: normalizeMediaKind(typeRaw || title),
      status,
      episode,
      posterUrl,
      url: url || `${baseUrl}/seri/${derivedSeriesSlug}/`,
      score,
      sourceBaseUrl: baseUrl,
      provider: 'themesia-donghua',
      sourceLabel
    });
  }
  return out;
}

export function parseAnichinHomeHtml(html: string, baseUrl: string, page = 1): AnimeHomePayload {
  const sections = html.split(/<div\b[^>]*class=["'][^"']*\bbixbox\b[^"']*["'][^>]*>/i);
  let popular: AnimeCardItem[] = [];
  let latest: AnimeCardItem[] = [];

  for (const sec of sections) {
    const headerSlice = sec.slice(0, 400).toLowerCase();
    const cards = parseArticleCards(sec, baseUrl);
    if (cards.length === 0) continue;

    if (
      popular.length === 0 &&
      (headerSlice.includes('popular') || headerSlice.includes('populer') || headerSlice.includes('hot'))
    ) {
      popular = cards.slice(0, 16);
    } else if (
      headerSlice.includes('latest') ||
      headerSlice.includes('terbaru') ||
      headerSlice.includes('release') ||
      headerSlice.includes('update')
    ) {
      latest = latest.length === 0 ? cards : [...latest, ...cards.filter((c) => !latest.some((x) => x.slug === c.slug))];
    } else if (latest.length === 0) {
      latest = cards;
    }
  }

  if (latest.length === 0 && popular.length === 0) {
    const allCards = parseArticleCards(html, baseUrl);
    popular = allCards.slice(0, 8);
    latest = allCards.slice(8);
    if (latest.length === 0) latest = allCards;
  } else if (popular.length === 0) {
    popular = latest.slice(0, 8);
  }

  const hasNextPage =
    /class=["'][^"']*(?:next\s+page-numbers|hpage|r\b)[^"']*["'][^>]*>[^<]*(?:Next|Berikutnya|»)/i.test(html) ||
    /\/page\/\d+\//i.test(html);

  return {
    popular: popular.slice(0, 16),
    latest: latest.slice(0, 32),
    page,
    hasNextPage,
    sourceBaseUrl: baseUrl,
    activeSources: [labelForThemesiaBase(baseUrl)]
  };
}

export function parseAnichinSearchHtml(
  html: string,
  baseUrl: string,
  queryStr: string,
  page = 1
): AnimeSearchPayload {
  const items = parseArticleCards(html, baseUrl);
  const hasNextPage = /class=["'][^"']*next\s+page-numbers[^"']*["']/i.test(html);
  return {
    items: items.slice(0, 36),
    query: queryStr,
    page,
    hasNextPage,
    sourceBaseUrl: baseUrl,
    activeSources: [labelForThemesiaBase(baseUrl)]
  };
}

function parseEpisodeList(html: string, baseUrl: string): AnimeEpisodeLink[] {
  const episodes: AnimeEpisodeLink[] = [];
  const seen = new Set<string>();

  const epListBlock =
    html.match(/<div\b[^>]*class=["'][^"']*\beplister\b[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] ||
    html.match(/<ul\b[^>]*class=["'][^"']*\beplister\b[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] ||
    html.match(/<div\b[^>]*class=["'][^"']*\bepisodelist\b[^"']*["'][^>]*>[\s\S]*?<\/ul>/i)?.[0] ||
    html;

  const isDedicatedEpList = /\b(?:eplister|episodelist)\b/i.test(epListBlock);
  const liRe = /<li\b[^>]*>([\s\S]*?)(?=<li\b|<\/ul>|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = liRe.exec(epListBlock)) !== null) {
    const li = m[1].replace(/<\/li>/gi, '');
    const anchor = li.match(/<a\b[^>]*>/i);
    if (!anchor) continue;
    const href = getAttr(anchor[0], 'href');
    const url = sanitizeExternalMediaUrl(href, baseUrl);
    const slug = extractSlugFromUrl(url || href);
    if (!slug || seen.has(slug)) continue;
    if (
      !isDedicatedEpList &&
      !li.includes('epl-num') &&
      !li.includes('epl-title') &&
      !li.includes('playinfo') &&
      !/episode|ep-|-ep-/i.test(slug)
    ) {
      continue;
    }

    const numMatch = li.match(/<div\b[^>]*class=["'][^"']*\bepl-num\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const titleMatch =
      li.match(/<div\b[^>]*class=["'][^"']*\bepl-title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
      li.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i);
    const dateMatch =
      li.match(/<div\b[^>]*class=["'][^"']*\bepl-date\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
      li.match(/<div\b[^>]*class=["'][^"']*\bplayinfo\b[^"']*["'][^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i);

    const epNumFromSlug = slug.match(/(?:episode|ep)-(\d+(?:-\d+)?)/i)?.[1]?.replace('-', '.') || '';
    const epNumFromInfo = stripHtmlTags(dateMatch?.[1] || '').match(/(?:Eps|Ep|Episode)\s*(\d+(?:\.\d+)?)/i)?.[1] || '';
    const episodeNumber =
      stripHtmlTags(numMatch?.[1] || '') ||
      epNumFromSlug ||
      epNumFromInfo ||
      String(episodes.length + 1);
    const title = stripHtmlTags(titleMatch?.[1] || '') || `Episode ${episodeNumber}`;
    const releaseDate = stripHtmlTags(dateMatch?.[1] || '');

    seen.add(slug);
    episodes.push({
      slug,
      episodeNumber,
      title,
      url: url || `${baseUrl}/${slug}/`,
      releaseDate,
      provider: 'themesia-donghua'
    });
  }

  return episodes;
}

export function parseAnichinSeriesHtml(html: string, baseUrl: string, slug: string): AnimeSeriesDetail {
  const titleMatch =
    html.match(/<h1\b[^>]*class=["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const title = stripHtmlTags(titleMatch?.[1] || '') || slug.replace(/-/g, ' ');

  const altMatch = html.match(/<span\b[^>]*class=["'][^"']*\balter\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const altTitle = stripHtmlTags(altMatch?.[1] || '');

  const thumbMatch =
    html.match(/<div\b[^>]*class=["'][^"']*\bthumb\b[^"']*["'][^>]*>[\s\S]*?(<img\b[^>]*>)/i) ||
    html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterRaw = thumbMatch
    ? thumbMatch[0].includes('<meta')
      ? getAttr(thumbMatch[0], 'content')
      : getAttr(thumbMatch[1], 'data-src') ||
        getAttr(thumbMatch[1], 'data-lazy-src') ||
        getAttr(thumbMatch[1], 'src')
    : '';
  const posterUrl = sanitizeExternalMediaUrl(posterRaw, baseUrl);

  const synMatch = html.match(/<div\b[^>]*class=["'][^"']*\bentry-content\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const synopsis = stripHtmlTags(synMatch?.[1] || '').slice(0, 1200);

  const readInfoField = (label: string): string => {
    const re = new RegExp(`<(?:span|b)[^>]*>[^<]*${label}[^<]*:?<\\/(?:span|b)>\\s*([^<]+|<a[^>]*>[^<]+<\\/a>)`, 'i');
    const m = html.match(re);
    return stripHtmlTags(m?.[1] || '');
  };

  const status = readInfoField('Status') || 'Ongoing';
  const typeRaw = readInfoField('Type|Tipe');
  const studio = readInfoField('Studio');
  const released = readInfoField('Released|Dirilis');
  const duration = readInfoField('Duration|Durasi');

  const ratingMatch = html.match(/<div\b[^>]*class=["'][^"']*\brating\b[^"']*["'][^>]*>[\s\S]*?<strong>([\s\S]*?)<\/strong>/i);
  const rating = stripHtmlTags(ratingMatch?.[1] || '').replace(/Rating\s*/i, '').trim();

  const genres: string[] = [];
  const genreBox = html.match(/<div\b[^>]*class=["'][^"']*\bgenxed\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '';
  const genreRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let gm: RegExpExecArray | null;
  while ((gm = genreRe.exec(genreBox)) !== null) {
    const g = stripHtmlTags(gm[1]);
    if (g && !genres.includes(g)) genres.push(g);
  }

  const episodes = parseEpisodeList(html, baseUrl);

  return {
    slug,
    title,
    altTitle,
    posterUrl,
    synopsis: synopsis || 'Sinopsis belum tersedia untuk seri ini.',
    status,
    type: normalizeMediaKind(typeRaw || title),
    studio,
    released,
    duration,
    rating,
    genres: genres.slice(0, 12),
    episodes,
    sourceBaseUrl: baseUrl,
    provider: 'themesia-donghua',
    sourceLabel: labelForThemesiaBase(baseUrl)
  };
}

export function classifyEmbedOrStreamUrl(url: string): 'hls' | 'mp4' | 'iframe' {
  const lower = url.toLowerCase();
  if (/\.m3u8(\?|$|#)/.test(lower)) return 'hls';
  if (/\.mp4(\?|$|#)/.test(lower) || lower.includes('googlevideo.com/videoplayback')) return 'mp4';
  return 'iframe';
}

export function buildAnichinPosterCandidates(rawPosterUrl: string): string[] {
  const clean = sanitizeExternalMediaUrl(rawPosterUrl);
  if (!clean) return [];
  const candidates: string[] = [];
  const pushUnique = (u: string) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (/anichin\.(moe|cafe|vip|team|blog)/i.test(host) && !host.includes('z1.anichin.blog')) {
      pushUnique(`https://z1.anichin.blog${parsed.pathname}${parsed.search}`);
      pushUnique(`https://i0.wp.com/${host}${parsed.pathname}${parsed.search}`);
    }
    pushUnique(clean);
  } catch {
    pushUnique(clean);
  }
  return candidates;
}

export function extractDirectStreamUrlsFromHtml(html: string, originUrl?: string): { url: string; kind: 'hls' | 'mp4' }[] {
  const results: { url: string; kind: 'hls' | 'mp4' }[] = [];
  const seen = new Set<string>();

  // Decode HTML entities so JSON embedded inside HTML attributes (like ok.ru data-options) parses cleanly
  const normalizedHtml = decodeHtmlEntities(html)
    .replace(/\\\//g, '/')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&');

  const pushCandidate = (raw: string) => {
    const unescaped = raw
      .replace(/\\\//g, '/')
      .replace(/\\u002F/gi, '/')
      .replace(/\\u0026/gi, '&');
    const clean = sanitizeExternalMediaUrl(unescaped, originUrl);
    if (!clean || seen.has(clean)) return;
    if (isBlockedAdMirrorUrl(clean)) return;
    const kind = classifyEmbedOrStreamUrl(clean);
    if (kind === 'hls' || kind === 'mp4') {
      seen.add(clean);
      results.push({ url: clean, kind });
    }
  };

  const patterns = [
    /"hlsManifestUrl"\s*:\s*"(https?:\/\/[^"\s<>]+)"/gi,
    /["']?(?:file|src|url|hls|mp4|stream_url|playlist)["']?\s*:\s*["'](https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)[^"'\s<>]*)["']/gi,
    /["']?(?:file|src|url|hls|mp4)["']?\s*:\s*["']((?:https?:)?\/\/[^"'\s<>]*googlevideo\.com\/videoplayback[^"'\s<>]*)["']/gi,
    /<source\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi,
    /(https?:\/\/[^\s"'<>\\]+\.(?:m3u8|mp4)(?:\?[^\s"'<>\\]*)?)/gi
  ];

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(normalizedHtml)) !== null) {
      pushCandidate(m[1] || m[0]);
      if (results.length >= 8) return results;
    }
  }

  return results;
}

export function parseAnichinWatchHtml(html: string, baseUrl: string, episodeSlug: string): AnimeWatchData {
  const titleMatch =
    html.match(/<h1\b[^>]*class=["'][^"']*\bentry-title\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i) ||
    html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const episodeTitle = stripHtmlTags(titleMatch?.[1] || '') || episodeSlug.replace(/-/g, ' ');

  const seriesAnchor =
    html.match(/<div\b[^>]*class=["'][^"']*\bnvsc\b[^"']*["'][^>]*>[\s\S]*?(<a\b[^>]*>[\s\S]*?<\/a>)/i) ||
    html.match(/<span\b[^>]*class=["'][^"']*\bdetpost\b[^"']*["'][^>]*>[\s\S]*?(<a\b[^>]*>[\s\S]*?<\/a>)/i);

  const seriesHref = seriesAnchor ? getAttr(seriesAnchor[1], 'href') : '';
  const seriesSlug =
    extractSlugFromUrl(seriesHref) ||
    episodeSlug.replace(/-episode-\d+.*$/i, '').replace(/-sub-indo.*$/i, '');

  const seriesTitle =
    (seriesAnchor ? stripHtmlTags(seriesAnchor[1]) : '') ||
    episodeTitle.replace(/\s+Episode\s+\d+.*$/i, '').trim();

  const ogImg = html.match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i);
  const posterUrl = ogImg ? sanitizeExternalMediaUrl(getAttr(ogImg[0], 'content'), baseUrl) : '';

  const mirrors: AnimeStreamMirror[] = [];

  const addMirror = (labelRaw: string, rawValOrUrl: string, forceResolution?: VideoResolutionLabel) => {
    let decodedHtml = rawValOrUrl;
    if (!/^https?:\/\//i.test(rawValOrUrl) && !rawValOrUrl.includes('<')) {
      const b64 = decodeBase64Safe(rawValOrUrl);
      if (b64) decodedHtml = b64;
    }

    let candidateUrl = '';
    const iframeMatch = decodedHtml.match(/<iframe\b[^>]*>/i);
    if (iframeMatch) {
      candidateUrl = getAttr(iframeMatch[0], 'src') || getAttr(iframeMatch[0], 'data-src');
    } else if (/^https?:\/\//i.test(decodedHtml.trim()) || decodedHtml.trim().startsWith('//')) {
      candidateUrl = decodedHtml.trim();
    } else {
      const directInSnippet = extractDirectStreamUrlsFromHtml(decodedHtml, baseUrl)[0];
      if (directInSnippet) candidateUrl = directInSnippet.url;
    }

    const safeUrl = sanitizeExternalMediaUrl(candidateUrl, baseUrl);
    if (!safeUrl) return;

    const label = stripHtmlTags(labelRaw) || 'Server Utama';
    if (isBlockedAdMirrorUrl(safeUrl, label)) return;

    const resolution = forceResolution || normalizeResolutionLabel(label);
    const serverName = label.replace(/\b(1080p|720p|480p|360p|fhd|hd|sd)\b/gi, '').trim() || label;
    const streamKind = classifyEmbedOrStreamUrl(safeUrl);

    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label,
      serverName,
      resolution,
      embedUrl: safeUrl,
      directVideoUrl: streamKind !== 'iframe' ? safeUrl : '',
      streamKind
    });
  };

  const selectMatch = html.match(/<select\b[^>]*class=["'][^"']*\bmirror\b[^"']*["'][^>]*>([\s\S]*?)<\/select>/i);
  if (selectMatch) {
    const optRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
    let om: RegExpExecArray | null;
    while ((om = optRe.exec(selectMatch[1])) !== null) {
      const val = getAttr(`<option ${om[1]}>`, 'value');
      const label = stripHtmlTags(om[2]);
      if (val) addMirror(label, val);
    }
  }

  const activeEmbed =
    html.match(/<div\b[^>]*id=["'](?:embed_holder|pembed)["'][^>]*>[\s\S]*?(<iframe\b[^>]*>)/i)?.[1] ||
    html.match(/<div\b[^>]*class=["'][^"']*\bplayer-embed\b[^"']*["'][^>]*>[\s\S]*?(<iframe\b[^>]*>)/i)?.[1];
  if (activeEmbed) {
    addMirror('Player Utama', activeEmbed);
  }

  const dlBlocks = html.match(/<div\b[^>]*class=["'][^"']*\bsorattlx\b[^"']*["'][^>]*>[\s\S]*?(?=<div\b[^>]*class=["'][^"']*(?:soraddlx|bixbox)\b|$)/gi) || [];
  for (const blk of dlBlocks) {
    const resLabel = normalizeResolutionLabel(stripHtmlTags(blk.slice(0, 120)));
    const aRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let am: RegExpExecArray | null;
    while ((am = aRe.exec(blk)) !== null) {
      const linkUrl = sanitizeExternalMediaUrl(am[1], baseUrl);
      const hostName = stripHtmlTags(am[2]);
      if (linkUrl && (classifyEmbedOrStreamUrl(linkUrl) !== 'iframe' || /blogger|mp4upload|ok\.ru|dailymotion|stream|vid|pixeldrain|mega/i.test(linkUrl))) {
        addMirror(`${hostName} ${resLabel !== 'Auto' ? resLabel : ''}`.trim(), linkUrl, resLabel);
      }
    }
  }

  const prevMatch =
    html.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*rel=["']prev["'][^>]*>/i) ||
    html.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>[^<]*(?:Prev|Sebelumnya)[^<]*<\/a>/i);
  const nextMatch =
    html.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>/i) ||
    html.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>[^<]*(?:Next|Selanjutnya)[^<]*<\/a>/i);

  const prevEpisodeSlug = prevMatch ? extractSlugFromUrl(prevMatch[1]) : '';
  const nextEpisodeSlug = nextMatch ? extractSlugFromUrl(nextMatch[1]) : '';
  const episodes = parseEpisodeList(html, baseUrl);

  return {
    episodeSlug,
    seriesSlug,
    seriesTitle,
    episodeTitle,
    posterUrl,
    mirrors: sanitizeAndRankMirrors(mirrors, 24),
    prevEpisodeSlug: prevEpisodeSlug !== episodeSlug ? prevEpisodeSlug : '',
    nextEpisodeSlug: nextEpisodeSlug !== episodeSlug ? nextEpisodeSlug : '',
    episodes,
    sourceBaseUrl: baseUrl,
    provider: 'themesia-donghua',
    sourceLabel: labelForThemesiaBase(baseUrl)
  };
}
