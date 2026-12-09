import {
  normalizeMediaKind,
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
  AnimeWatchData,
  VideoResolutionLabel
} from './anichinTypes';

export const SANKA_API_BASE = 'https://www.sankavollerei.web.id';

export const VALID_ANIME_PROVIDERS: readonly AnimeProviderId[] = [
  'sanka-donghua',
  'sanka-otakudesu',
  'sanka-samehadaku',
  'sanka-oploverz',
  'themesia-donghua',
  'rebahin-movie',
  'dutafilm-movie',
  'sohib21-movie',
  'oppadrama-movie',
  'drakorcute-movie',
  'samehadaku-movie',
  'drakorcute-drakor',
  'oppadrama-drakor',
  'dutafilm-drakor',
  'sohib21-drakor',
  'drakorindo-drakor'
] as const;

export function normalizeProviderParam(raw: unknown): AnimeProviderId | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim() as AnimeProviderId;
  return (VALID_ANIME_PROVIDERS as readonly string[]).includes(trimmed) ? trimmed : undefined;
}

export function cleanAnimeTitle(raw: unknown, fallback = 'Anime / Donghua'): string {
  const cleaned = stripHtmlTags(String(raw || ''))
    .replace(/\s+Subtitle Indonesia$/i, '')
    .trim()
    .slice(0, 140);
  return cleaned || fallback;
}

function stripEpisodeSuffix(slug: string): string {
  if (!slug) return '';
  return slug
    .replace(/-(?:episode|ep)-\d+(?:-\d+)?(?:-subtitle-indonesia|-sub-indo)?$/i, '')
    .replace(/-subtitle-indonesia$/i, '')
    .trim();
}

function deriveOploverzSeriesSlug(rawSlug: string, oploverzUrl: unknown): string {
  if (typeof oploverzUrl === 'string') {
    const m = oploverzUrl.match(/\/series\/([a-zA-Z0-9._-]+)/i);
    if (m?.[1]) return m[1];
  }
  return stripEpisodeSuffix(rawSlug) || rawSlug;
}

function safeStr(v: unknown, maxLen = 200): string {
  if (v === null || v === undefined) return '';
  return String(v).trim().slice(0, maxLen);
}

function joinSynopsis(raw: unknown): string {
  if (!raw) return 'Sinopsis belum tersedia.';
  if (typeof raw === 'string') {
    return stripHtmlTags(raw).slice(0, 1200) || 'Sinopsis belum tersedia.';
  }
  if (typeof raw === 'object' && Array.isArray((raw as { paragraphs?: unknown[] }).paragraphs)) {
    const joined = (raw as { paragraphs: unknown[] }).paragraphs
      .map((p) => stripHtmlTags(String(p || '')))
      .filter(Boolean)
      .join(' ')
      .slice(0, 1200);
    return joined || 'Sinopsis belum tersedia.';
  }
  return 'Sinopsis belum tersedia.';
}

function normalizeClassification(rawType: unknown, title: string, fallbackKind: AnimeMediaKind): AnimeMediaKind {
  const combined = `${safeStr(rawType)} ${title}`.toLowerCase();
  if (/\bmovie\b|\bfilm\b/i.test(combined)) return 'Movie';
  if (/\bova\b|\bona\b|\bspecial\b/i.test(combined)) return 'Special';
  if (fallbackKind === 'Donghua') return 'Donghua';
  if (combined.includes('donghua')) return 'Donghua';
  return 'Anime';
}

function classifyDirectKind(url: string): 'hls' | 'mp4' | 'iframe' {
  const lower = url.toLowerCase();
  if (/\.m3u8(\?|$|#)/.test(lower)) return 'hls';
  if (/\.mp4(\?|$|#)/.test(lower) || lower.includes('googlevideo.com/videoplayback')) return 'mp4';
  return 'iframe';
}

export function interleaveCardLists(lists: AnimeCardItem[][], limit = 40): AnimeCardItem[] {
  const out: AnimeCardItem[] = [];
  const seen = new Set<string>();
  const maxLen = Math.max(0, ...lists.map((l) => l.length));

  for (let i = 0; i < maxLen && out.length < limit; i += 1) {
    for (const list of lists) {
      const item = list[i];
      if (!item) continue;
      const key = `${item.provider || 'x'}:${item.seriesSlug || item.slug}:${item.title.toLowerCase().slice(0, 32)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}

// ==================== 1. SANKA DONGHUA (ANICHIN) ====================

export function normalizeSankaDonghuaHome(
  json: any,
  _page = 1
): { latest: AnimeCardItem[]; popular: AnimeCardItem[] } {
  const mapRow = (row: any, isEpisodeRow: boolean): AnimeCardItem | null => {
    const slug = safeStr(row?.slug, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) return null;
    const seriesSlug = isEpisodeRow ? stripEpisodeSuffix(slug) || slug : slug;
    return {
      slug,
      seriesSlug,
      title,
      type: normalizeClassification(row?.type, title, 'Donghua'),
      status: safeStr(row?.status, 32) || 'Ongoing',
      episode: safeStr(row?.current_episode, 48) || safeStr(row?.status, 32) || 'Terbaru',
      posterUrl: sanitizeExternalMediaUrl(
        safeStr(row?.poster || row?.thumbnail || row?.thumb || row?.image || row?.cover, 1000)
      ),
      url: sanitizeExternalMediaUrl(safeStr(row?.anichinUrl, 1000)),
      score: safeStr(row?.rating, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-donghua',
      sourceLabel: 'Anichin API'
    };
  };

  const latestRaw = Array.isArray(json?.latest_release) ? json.latest_release : [];
  const completedRaw = Array.isArray(json?.completed_donghua) ? json.completed_donghua : [];

  const latest = latestRaw
    .map((r: any) => mapRow(r, true))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));
  const popular = completedRaw
    .map((r: any) => mapRow(r, false))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));

  return { latest, popular };
}

export function normalizeSankaDonghuaSearch(json: any): AnimeCardItem[] {
  const rows = Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.donghua)
      ? json.donghua
      : [];
  const out: AnimeCardItem[] = [];
  for (const row of rows) {
    const slug = safeStr(row?.slug, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) continue;
    const seriesSlug = stripEpisodeSuffix(slug) || slug;
    out.push({
      slug,
      seriesSlug,
      title,
      type: normalizeClassification(row?.type, title, 'Donghua'),
      status: safeStr(row?.status, 32) || 'Sub Indo',
      episode: safeStr(row?.current_episode, 48) || safeStr(row?.status, 32) || 'Sub Indo',
      posterUrl: sanitizeExternalMediaUrl(
        safeStr(row?.poster || row?.thumbnail || row?.thumb || row?.image || row?.cover, 1000)
      ),
      url: sanitizeExternalMediaUrl(safeStr(row?.anichinUrl, 1000)),
      score: safeStr(row?.rating, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-donghua',
      sourceLabel: 'Anichin API'
    });
  }
  return out;
}

export function normalizeSankaDonghuaSeries(json: any, fallbackSlug: string): AnimeSeriesDetail | null {
  const d = json?.data && typeof json.data === 'object' ? json.data : json;
  if (!d || typeof d !== 'object') return null;
  const title = cleanAnimeTitle(d.title, '');
  const epsRaw = Array.isArray(d.episodes_list) ? d.episodes_list : [];
  if (!title && epsRaw.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = epsRaw
    .map((ep: any, idx: number): AnimeEpisodeLink | null => {
      const epSlug = safeStr(ep?.slug, 140);
      if (!epSlug) return null;
      const epNum =
        safeStr(ep?.episode_number, 24) ||
        epSlug.match(/episode-(\d+)/i)?.[1] ||
        String(epsRaw.length - idx);
      return {
        slug: epSlug,
        episodeNumber: epNum,
        title: safeStr(ep?.episode, 140) || `Episode ${epNum}`,
        url: sanitizeExternalMediaUrl(safeStr(ep?.anichinUrl, 1000)),
        releaseDate: safeStr(ep?.release_date, 48),
        provider: 'sanka-donghua'
      };
    })
    .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x));

  const genres = Array.isArray(d.genres)
    ? d.genres.map((g: any) => safeStr(typeof g === 'string' ? g : g?.name, 40)).filter(Boolean).slice(0, 12)
    : [];

  return {
    slug: safeStr(d.slug, 140) || fallbackSlug,
    title: title || fallbackSlug.replace(/-/g, ' '),
    altTitle: safeStr(d.alter_title, 180),
    posterUrl: sanitizeExternalMediaUrl(safeStr(d.poster, 1000)),
    synopsis: joinSynopsis(d.synopsis),
    status: safeStr(d.status, 32) || 'Ongoing',
    type: normalizeClassification(d.type, title, 'Donghua'),
    studio: safeStr(d.studio, 80),
    released: safeStr(d.released, 48),
    duration: safeStr(d.duration, 48),
    rating: safeStr(d.rating, 16),
    genres,
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-donghua',
    sourceLabel: 'Anichin API'
  };
}

export function normalizeSankaDonghuaWatch(json: any, episodeSlug: string): AnimeWatchData | null {
  if (!json || typeof json !== 'object') return null;
  const episodeTitle = safeStr(json.episode, 140);
  const mirrors: AnimeStreamMirror[] = [];
  const seenUrls = new Set<string>();

  const pushServer = (nameRaw: string, rawUrl: string) => {
    const url = sanitizeExternalMediaUrl(rawUrl);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    const label = safeStr(nameRaw, 64) || 'Server Utama';
    const res = normalizeResolutionLabel(label);
    const serverName = label.replace(/\b(1080p|720p|480p|360p|fhd|hd|sd)\b/gi, '').trim() || label;
    const streamKind = classifyDirectKind(url);
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label,
      serverName,
      resolution: res,
      embedUrl: url,
      directVideoUrl: streamKind !== 'iframe' ? url : '',
      streamKind
    });
  };

  if (json.streaming?.main_url?.url) {
    pushServer(json.streaming.main_url.name || 'Utama', String(json.streaming.main_url.url));
  }
  const servers = Array.isArray(json.streaming?.servers) ? json.streaming.servers : [];
  for (const s of servers) {
    if (s?.url) pushServer(safeStr(s?.name, 48), String(s.url));
  }

  if (mirrors.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = Array.isArray(json.episodes_list)
    ? json.episodes_list
        .map((ep: any, idx: number): AnimeEpisodeLink | null => {
          const epSlug = safeStr(ep?.slug, 140);
          if (!epSlug) return null;
          const epNum = safeStr(ep?.episode_number, 24) || epSlug.match(/episode-(\d+)/i)?.[1] || String(idx + 1);
          return {
            slug: epSlug,
            episodeNumber: epNum,
            title: safeStr(ep?.episode, 140) || `Episode ${epNum}`,
            url: sanitizeExternalMediaUrl(safeStr(ep?.anichinUrl, 1000)),
            releaseDate: safeStr(ep?.release_date, 48),
            provider: 'sanka-donghua'
          };
        })
        .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x))
    : [];

  const rankedMirrors = sanitizeAndRankMirrors(mirrors, 20);
  if (rankedMirrors.length === 0) return null;

  return {
    episodeSlug,
    seriesSlug:
      safeStr(json.donghua_details?.slug || json.navigation?.all_episodes?.slug, 140) ||
      stripEpisodeSuffix(episodeSlug),
    seriesTitle: cleanAnimeTitle(json.donghua_details?.title, episodeTitle),
    episodeTitle: episodeTitle || episodeSlug.replace(/-/g, ' '),
    posterUrl: sanitizeExternalMediaUrl(
      safeStr(json.donghua_details?.poster || json.donghua_details?.thumbnail || json.donghua_details?.image, 1000)
    ),
    mirrors: rankedMirrors,
    prevEpisodeSlug: safeStr(json.navigation?.previous_episode?.slug, 140),
    nextEpisodeSlug: safeStr(json.navigation?.next_episode?.slug, 140),
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-donghua',
    sourceLabel: 'Anichin API'
  };
}

// ==================== 2. SANKA OTAKUDESU (ANIME SUB INDO) ====================

export function normalizeSankaOtakudesuHome(
  json: any,
  _page = 1
): { latest: AnimeCardItem[]; popular: AnimeCardItem[] } {
  const data = json?.data || {};
  const mapRow = (row: any, defaultStatus: string): AnimeCardItem | null => {
    const slug = safeStr(row?.animeId, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) return null;
    const epNum = row?.episodes !== undefined && row?.episodes !== null ? `Eps ${row.episodes}` : 'Terbaru';
    return {
      slug,
      seriesSlug: slug,
      title,
      type: normalizeClassification(row?.type, title, 'Anime'),
      status: defaultStatus,
      episode: epNum,
      posterUrl: sanitizeExternalMediaUrl(safeStr(row?.poster, 1000)),
      url: sanitizeExternalMediaUrl(safeStr(row?.otakudesuUrl, 1000)),
      score: safeStr(row?.score, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-otakudesu',
      sourceLabel: 'Otakudesu'
    };
  };

  const ongoingRaw = Array.isArray(data.ongoing?.animeList)
    ? data.ongoing.animeList
    : Array.isArray(data.animeList)
      ? data.animeList
      : [];
  const completeRaw = Array.isArray(data.complete?.animeList) ? data.complete.animeList : [];

  const latest = ongoingRaw
    .map((r: any) => mapRow(r, 'Ongoing'))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));
  const popular = completeRaw
    .map((r: any) => mapRow(r, 'Completed'))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));

  return { latest, popular };
}

export function normalizeSankaOtakudesuSearch(json: any): AnimeCardItem[] {
  const rows = Array.isArray(json?.data?.animeList) ? json.data.animeList : [];
  const out: AnimeCardItem[] = [];
  for (const row of rows) {
    const slug = safeStr(row?.animeId, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) continue;
    const status = safeStr(row?.status, 32) || 'Sub Indo';
    out.push({
      slug,
      seriesSlug: slug,
      title,
      type: normalizeClassification(row?.type, title, 'Anime'),
      status,
      episode: status,
      posterUrl: sanitizeExternalMediaUrl(safeStr(row?.poster, 1000)),
      url: sanitizeExternalMediaUrl(safeStr(row?.otakudesuUrl, 1000)),
      score: safeStr(row?.score, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-otakudesu',
      sourceLabel: 'Otakudesu'
    });
  }
  return out;
}

export function normalizeSankaOtakudesuSeries(json: any, fallbackSlug: string): AnimeSeriesDetail | null {
  const data = json?.data;
  if (!data || typeof data !== 'object') return null;
  const title = cleanAnimeTitle(data.title, '');
  const epsRaw = Array.isArray(data.episodeList) ? data.episodeList : [];
  if (!title && epsRaw.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = epsRaw
    .map((ep: any, idx: number): AnimeEpisodeLink | null => {
      const epSlug = safeStr(ep?.episodeId, 140);
      if (!epSlug) return null;
      const epNum = safeStr(ep?.eps, 24) || epSlug.match(/episode-(\d+)/i)?.[1] || String(epsRaw.length - idx);
      return {
        slug: epSlug,
        episodeNumber: epNum,
        title: safeStr(ep?.title, 140) || `Episode ${epNum}`,
        url: sanitizeExternalMediaUrl(safeStr(ep?.otakudesuUrl, 1000)),
        releaseDate: safeStr(ep?.date, 48),
        provider: 'sanka-otakudesu'
      };
    })
    .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x));

  const genres = Array.isArray(data.genreList)
    ? data.genreList.map((g: any) => safeStr(g?.title, 40)).filter(Boolean).slice(0, 12)
    : [];

  return {
    slug: fallbackSlug,
    title: title || fallbackSlug.replace(/-/g, ' '),
    altTitle: safeStr(data.japanese || data.english, 180),
    posterUrl: sanitizeExternalMediaUrl(safeStr(data.poster, 1000)),
    synopsis: joinSynopsis(data.synopsis),
    status: safeStr(data.status, 32) || 'Ongoing',
    type: normalizeClassification(data.type, title, 'Anime'),
    studio: safeStr(data.studios, 80),
    released: safeStr(data.aired, 48),
    duration: safeStr(data.duration, 48),
    rating: safeStr(data.score, 16),
    genres,
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-otakudesu',
    sourceLabel: 'Otakudesu'
  };
}

export function normalizeSankaOtakudesuWatch(json: any, episodeSlug: string): AnimeWatchData | null {
  const data = json?.data;
  if (!data || typeof data !== 'object') return null;
  const episodeTitle = safeStr(data.title, 140);
  const mirrors: AnimeStreamMirror[] = [];

  const defaultUrl = sanitizeExternalMediaUrl(safeStr(data.defaultStreamingUrl, 2000));
  if (defaultUrl) {
    const kind = classifyDirectKind(defaultUrl);
    mirrors.push({
      id: 'm_1',
      label: 'Player Utama Auto',
      serverName: 'Player Utama',
      resolution: 'Auto',
      embedUrl: defaultUrl,
      directVideoUrl: kind !== 'iframe' ? defaultUrl : '',
      streamKind: kind
    });
  }

  const qualities = Array.isArray(data.server?.qualities) ? data.server.qualities : [];
  const sortedQualities = [...qualities].sort((a: any, b: any) => {
    const score = (q: string) =>
      q.includes('1080') ? 4 : q.includes('720') ? 3 : q.includes('480') ? 2 : q.includes('360') ? 1 : 0;
    return score(safeStr(b?.title).toLowerCase()) - score(safeStr(a?.title).toLowerCase());
  });

  for (const q of sortedQualities) {
    const resLabel: VideoResolutionLabel = normalizeResolutionLabel(safeStr(q?.title));
    const srvList = Array.isArray(q?.serverList) ? q.serverList : [];
    for (const s of srvList) {
      const srvId = safeStr(s?.serverId, 128);
      const srvName = safeStr(s?.title, 48) || 'Server';
      if (!srvId) continue;
      mirrors.push({
        id: `m_${mirrors.length + 1}`,
        label: `${srvName} ${resLabel}`.trim(),
        serverName: srvName,
        resolution: resLabel,
        embedUrl: '',
        directVideoUrl: '',
        streamKind: 'iframe',
        lazyServerId: srvId,
        lazyProvider: 'sanka-otakudesu'
      });
    }
  }

  if (mirrors.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = Array.isArray(data.info?.episodeList)
    ? data.info.episodeList
        .map((ep: any, idx: number): AnimeEpisodeLink | null => {
          const epSlug = safeStr(ep?.episodeId, 140);
          if (!epSlug) return null;
          const epNum = safeStr(ep?.eps, 24) || epSlug.match(/episode-(\d+)/i)?.[1] || String(idx + 1);
          return {
            slug: epSlug,
            episodeNumber: epNum,
            title: safeStr(ep?.title, 140) || `Episode ${epNum}`,
            url: sanitizeExternalMediaUrl(safeStr(ep?.otakudesuUrl, 1000)),
            releaseDate: safeStr(ep?.date, 48),
            provider: 'sanka-otakudesu'
          };
        })
        .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x))
    : [];

  return {
    episodeSlug,
    seriesSlug: safeStr(data.animeId, 140) || stripEpisodeSuffix(episodeSlug),
    seriesTitle: cleanAnimeTitle(episodeTitle.replace(/\s+Episode\s+\d+.*$/i, ''), episodeTitle),
    episodeTitle: episodeTitle || episodeSlug.replace(/-/g, ' '),
    posterUrl: sanitizeExternalMediaUrl(safeStr(data.poster, 1000)),
    mirrors: sanitizeAndRankMirrors(mirrors, 20),
    prevEpisodeSlug: safeStr(data.prevEpisode?.episodeId, 140),
    nextEpisodeSlug: safeStr(data.nextEpisode?.episodeId, 140),
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-otakudesu',
    sourceLabel: 'Otakudesu'
  };
}

// ==================== 3. SANKA SAMEHADAKU (ANIME SUB INDO) ====================

export function normalizeSankaSamehadakuHome(json: any): { latest: AnimeCardItem[]; popular: AnimeCardItem[] } {
  const data = json?.data || {};
  const mapRow = (row: any, defaultStatus: string): AnimeCardItem | null => {
    const slug = safeStr(row?.animeId, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) return null;
    const ep = row?.episodes ? `Eps ${row.episodes}` : defaultStatus;
    return {
      slug,
      seriesSlug: slug,
      title,
      type: normalizeClassification(row?.type, title, 'Anime'),
      status: defaultStatus,
      episode: ep,
      posterUrl: sanitizeExternalMediaUrl(safeStr(row?.poster, 1000)),
      url: sanitizeExternalMediaUrl(safeStr(row?.samehadakuUrl, 1000)),
      score: safeStr(row?.score, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-samehadaku',
      sourceLabel: 'Samehadaku'
    };
  };

  const recentRaw = Array.isArray(data.recent?.animeList)
    ? data.recent.animeList
    : Array.isArray(data.animeList)
      ? data.animeList
      : [];
  const top10Raw = Array.isArray(data.top10?.animeList) ? data.top10.animeList : [];

  const latest = recentRaw
    .map((r: any) => mapRow(r, 'Ongoing'))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));
  const popular = top10Raw
    .map((r: any) => mapRow(r, 'Populer'))
    .filter((x: AnimeCardItem | null): x is AnimeCardItem => Boolean(x));

  return { latest, popular };
}

export function normalizeSankaSamehadakuSearch(json: any): AnimeCardItem[] {
  const rows = Array.isArray(json?.data?.animeList) ? json.data.animeList : [];
  const out: AnimeCardItem[] = [];
  for (const row of rows) {
    const slug = safeStr(row?.animeId, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!slug || !title) continue;
    out.push({
      slug,
      seriesSlug: slug,
      title,
      type: normalizeClassification(row?.type, title, 'Anime'),
      status: safeStr(row?.status, 32) || 'Sub Indo',
      episode: safeStr(row?.status, 32) || 'Sub Indo',
      posterUrl: sanitizeExternalMediaUrl(safeStr(row?.poster, 1000)),
      url: sanitizeExternalMediaUrl(safeStr(row?.samehadakuUrl, 1000)),
      score: safeStr(row?.score, 16),
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-samehadaku',
      sourceLabel: 'Samehadaku'
    });
  }
  return out;
}

export function normalizeSankaSamehadakuSeries(json: any, fallbackSlug: string): AnimeSeriesDetail | null {
  const data = json?.data;
  if (!data || typeof data !== 'object') return null;
  const title = cleanAnimeTitle(data.title || data.english, '');
  const epsRaw = Array.isArray(data.episodeList) ? data.episodeList : [];
  if (!title && epsRaw.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = epsRaw
    .map((ep: any, idx: number): AnimeEpisodeLink | null => {
      const epSlug = safeStr(ep?.episodeId, 140);
      if (!epSlug) return null;
      const epNum =
        safeStr(ep?.title, 24) || epSlug.match(/episode-(\d+)/i)?.[1] || String(epsRaw.length - idx);
      return {
        slug: epSlug,
        episodeNumber: epNum,
        title: `Episode ${epNum}`,
        url: sanitizeExternalMediaUrl(safeStr(ep?.samehadakuUrl, 1000)),
        releaseDate: '',
        provider: 'sanka-samehadaku'
      };
    })
    .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x));

  const genres = Array.isArray(data.genreList)
    ? data.genreList.map((g: any) => safeStr(g?.title, 40)).filter(Boolean).slice(0, 12)
    : [];

  return {
    slug: fallbackSlug,
    title: title || fallbackSlug.replace(/-/g, ' '),
    altTitle: safeStr(data.japanese || data.synonyms, 180),
    posterUrl: sanitizeExternalMediaUrl(safeStr(data.poster, 1000)),
    synopsis: joinSynopsis(data.synopsis),
    status: safeStr(data.status, 32) || 'Ongoing',
    type: normalizeClassification(data.type, title, 'Anime'),
    studio: safeStr(data.studios, 80),
    released: safeStr(data.aired, 48),
    duration: safeStr(data.duration, 48),
    rating: safeStr(data.score?.value ?? data.score, 16),
    genres,
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-samehadaku',
    sourceLabel: 'Samehadaku'
  };
}

export function normalizeSankaSamehadakuWatch(json: any, episodeSlug: string): AnimeWatchData | null {
  const data = json?.data;
  if (!data || typeof data !== 'object') return null;
  const episodeTitle = safeStr(data.title, 140);
  const mirrors: AnimeStreamMirror[] = [];

  const defaultUrl = sanitizeExternalMediaUrl(safeStr(data.defaultStreamingUrl, 2000));
  if (defaultUrl) {
    const kind = classifyDirectKind(defaultUrl);
    mirrors.push({
      id: 'm_1',
      label: 'Player Utama Auto',
      serverName: 'Player Utama',
      resolution: 'Auto',
      embedUrl: defaultUrl,
      directVideoUrl: kind !== 'iframe' ? defaultUrl : '',
      streamKind: kind
    });
  }

  const qualities = Array.isArray(data.server?.qualities) ? data.server.qualities : [];
  const sortedQualities = [...qualities].sort((a: any, b: any) => {
    const score = (q: string) =>
      q.includes('1080') ? 4 : q.includes('720') ? 3 : q.includes('480') ? 2 : q.includes('360') ? 1 : 0;
    return score(safeStr(b?.title).toLowerCase()) - score(safeStr(a?.title).toLowerCase());
  });

  for (const q of sortedQualities) {
    const qRaw = safeStr(q?.title);
    const srvList = Array.isArray(q?.serverList) ? q.serverList : [];
    for (const s of srvList) {
      const srvId = safeStr(s?.serverId, 128);
      const srvName = safeStr(s?.title, 48) || 'Server';
      if (!srvId) continue;
      const resLabel =
        normalizeResolutionLabel(qRaw) !== 'Auto'
          ? normalizeResolutionLabel(qRaw)
          : normalizeResolutionLabel(srvName);
      mirrors.push({
        id: `m_${mirrors.length + 1}`,
        label: resLabel !== 'Auto' && !srvName.includes(resLabel) ? `${srvName} ${resLabel}` : srvName,
        serverName: srvName,
        resolution: resLabel,
        embedUrl: '',
        directVideoUrl: '',
        streamKind: 'iframe',
        lazyServerId: srvId,
        lazyProvider: 'sanka-samehadaku'
      });
    }
  }

  if (mirrors.length === 0) return null;

  return {
    episodeSlug,
    seriesSlug: safeStr(data.animeId, 140) || stripEpisodeSuffix(episodeSlug),
    seriesTitle: cleanAnimeTitle(episodeTitle.replace(/\s+Episode\s+\d+.*$/i, ''), episodeTitle),
    episodeTitle: episodeTitle || episodeSlug.replace(/-/g, ' '),
    posterUrl: sanitizeExternalMediaUrl(safeStr(data.poster, 1000)),
    mirrors: sanitizeAndRankMirrors(mirrors, 20),
    prevEpisodeSlug: safeStr(data.prevEpisode?.episodeId, 140),
    nextEpisodeSlug: safeStr(data.nextEpisode?.episodeId, 140),
    episodes: [],
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-samehadaku',
    sourceLabel: 'Samehadaku'
  };
}

// ==================== 4. SANKA OPLOVERZ (ANIME SUB INDO BACKUP) ====================

export function normalizeSankaOploverzList(json: any): AnimeCardItem[] {
  const rows = Array.isArray(json?.anime_list) ? json.anime_list : [];
  const out: AnimeCardItem[] = [];
  for (const row of rows) {
    const rawSlug = safeStr(row?.slug, 140);
    const title = cleanAnimeTitle(row?.title, '');
    if (!rawSlug || !title) continue;
    const seriesSlug = deriveOploverzSeriesSlug(rawSlug, row?.oploverz_url);
    out.push({
      slug: rawSlug,
      seriesSlug,
      title,
      type: normalizeClassification(row?.type, title, 'Anime'),
      status: safeStr(row?.status, 32) || 'Sub Indo',
      episode: safeStr(row?.episode, 48) || 'Terbaru',
      posterUrl: sanitizeExternalMediaUrl(safeStr(row?.poster, 1000)),
      url: sanitizeExternalMediaUrl(safeStr(row?.oploverz_url, 1000)),
      score: '',
      sourceBaseUrl: SANKA_API_BASE,
      provider: 'sanka-oploverz',
      sourceLabel: 'Oploverz'
    });
  }
  return out;
}

export function normalizeSankaOploverzSeries(json: any, fallbackSlug: string): AnimeSeriesDetail | null {
  const det = json?.detail;
  if (!det || typeof det !== 'object') return null;
  const title = cleanAnimeTitle(det.title, '');
  const epsRaw = Array.isArray(det.episode_list) ? det.episode_list : [];
  if (!title && epsRaw.length === 0) return null;

  const episodes: AnimeEpisodeLink[] = epsRaw
    .map((ep: any, idx: number): AnimeEpisodeLink | null => {
      const epSlug = safeStr(ep?.slug, 140);
      if (!epSlug) return null;
      const epNum =
        safeStr(ep?.episode, 24).replace(/^Episode\s+/i, '') ||
        epSlug.match(/episode-(\d+)/i)?.[1] ||
        String(idx + 1);
      return {
        slug: epSlug,
        episodeNumber: epNum,
        title: safeStr(ep?.title, 140) || `Episode ${epNum}`,
        url: sanitizeExternalMediaUrl(safeStr(ep?.url, 1000)),
        releaseDate: safeStr(ep?.release_date, 48) === 'N/A' ? '' : safeStr(ep?.release_date, 48),
        provider: 'sanka-oploverz'
      };
    })
    .filter((x: AnimeEpisodeLink | null): x is AnimeEpisodeLink => Boolean(x))
    .reverse();

  const genres = Array.isArray(det.genres)
    ? det.genres.map((g: any) => safeStr(g?.name, 40)).filter(Boolean).slice(0, 12)
    : [];

  return {
    slug: fallbackSlug,
    title: title || fallbackSlug.replace(/-/g, ' '),
    altTitle: safeStr(det.info?.japanese, 180),
    posterUrl: sanitizeExternalMediaUrl(safeStr(det.poster, 1000)),
    synopsis: joinSynopsis(det.synopsis),
    status: safeStr(det.info?.status, 32) || 'Ongoing',
    type: normalizeMediaKind(safeStr(det.info?.type, 32) || 'Anime'),
    studio: safeStr(det.info?.studio, 80),
    released: safeStr(det.info?.released, 48),
    duration: safeStr(det.info?.duration, 48),
    rating: safeStr(det.info?.score, 16),
    genres,
    episodes,
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-oploverz',
    sourceLabel: 'Oploverz'
  };
}

export function normalizeSankaOploverzWatch(json: any, episodeSlug: string): AnimeWatchData | null {
  const streamsRaw = Array.isArray(json?.streams) ? json.streams : [];
  const episodeTitle = safeStr(json?.episode_title, 140);
  const mirrors: AnimeStreamMirror[] = [];
  const seen = new Set<string>();

  for (const s of streamsRaw) {
    const url = sanitizeExternalMediaUrl(safeStr(s?.url, 2000));
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const label = safeStr(s?.name, 64) || 'Stream';
    const res = normalizeResolutionLabel(label);
    const kind = classifyDirectKind(url);
    mirrors.push({
      id: `m_${mirrors.length + 1}`,
      label,
      serverName: label,
      resolution: res,
      embedUrl: url,
      directVideoUrl: kind !== 'iframe' ? url : '',
      streamKind: kind
    });
  }

  const ranked = sanitizeAndRankMirrors(mirrors, 20);
  if (ranked.length === 0) return null;

  return {
    episodeSlug,
    seriesSlug: stripEpisodeSuffix(episodeSlug),
    seriesTitle: cleanAnimeTitle(episodeTitle.replace(/\s+Episode\s+\d+.*$/i, ''), episodeTitle),
    episodeTitle: episodeTitle || episodeSlug.replace(/-/g, ' '),
    posterUrl: '',
    mirrors: ranked,
    prevEpisodeSlug: '',
    nextEpisodeSlug: '',
    episodes: [],
    sourceBaseUrl: SANKA_API_BASE,
    provider: 'sanka-oploverz',
    sourceLabel: 'Oploverz'
  };
}
