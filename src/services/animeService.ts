import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  ANICHIN_BASE_CANDIDATES,
  buildAnichinPosterCandidates,
  extractDirectStreamUrlsFromHtml,
  extractParentSeriesSlugFromHtml,
  parseAnichinHomeHtml,
  parseAnichinSearchHtml,
  parseAnichinSeriesHtml,
  parseAnichinWatchHtml,
  sanitizeAndRankMirrors,
  sanitizeExternalMediaUrl
} from '../shared/anichinParser';
import {
  SANKA_API_BASE,
  interleaveCardLists,
  normalizeSankaDonghuaHome,
  normalizeSankaDonghuaSearch,
  normalizeSankaDonghuaSeries,
  normalizeSankaDonghuaWatch,
  normalizeSankaOploverzList,
  normalizeSankaOploverzSeries,
  normalizeSankaOploverzWatch,
  normalizeSankaOtakudesuHome,
  normalizeSankaOtakudesuSearch,
  normalizeSankaOtakudesuSeries,
  normalizeSankaOtakudesuWatch,
  normalizeSankaSamehadakuHome,
  normalizeSankaSamehadakuSearch,
  normalizeSankaSamehadakuSeries,
  normalizeSankaSamehadakuWatch
} from '../shared/animeSources';
import {
  DRAKORCUTE_BASE_URL,
  DRAKORINDO_BASE_URL,
  DRAKOR_PROVIDER_ORDER,
  DUTAFILM_BASE_URL,
  MOVIE_PROVIDER_ORDER,
  OPPADRAMA_BASE_URL,
  REBAHIN_BASE_URL,
  SOHIB21_BASE_URL,
  decodeStructuredMediaPath,
  extractIdmuviMirrorsFromHtml,
  extractSearchQueryFromSlug,
  getMovieOrDrakorProviderBase,
  normalizeSamehadakuMoviesList,
  parseDrakorindoCardsHtml,
  parseDrakorindoDetailAndWatch,
  parseIdmuviCardsHtml,
  parseIdmuviPlayerTabUrls,
  parseIdmuviSeriesHtml,
  parseIdmuviWatchHtml,
  parseRebahinCardsHtml,
  parseRebahinSeriesAndWatchHtml
} from '../shared/movieDrakorSources';
import type {
  AnimeCardItem,
  AnimeHomePayload,
  AnimeMediaKind,
  AnimeProviderId,
  AnimeSearchPayload,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData
} from '../shared/anichinTypes';

const CLIENT_CACHE_TTL_MS = 3 * 60 * 1000;
const clientCache = new Map<string, { expiresAt: number; data: unknown }>();

function getCached<T>(key: string): T | null {
  const hit = clientCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    clientCache.delete(key);
    return null;
  }
  return hit.data as T;
}

function setCached(key: string, data: unknown): void {
  if (clientCache.size > 120) {
    const first = clientCache.keys().next().value;
    if (first) clientCache.delete(first);
  }
  clientCache.set(key, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, data });
}

function cleanSlug(slug: string): string {
  return String(slug || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, 140);
}

// ==================== NATIVE CAPACITOR HTTP ADAPTERS ====================

async function fetchNativeHtml(url: string, timeoutMs = 8500): Promise<{ html: string; finalUrl: string } | null> {
  const safe = sanitizeExternalMediaUrl(url, undefined, { preserveHttpForIp: true });
  if (!safe) return null;
  try {
    const resp = await CapacitorHttp.get({
      url: safe,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'text',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8'
      }
    });
    if (resp.status < 200 || resp.status >= 400) return null;
    const html = typeof resp.data === 'string' ? resp.data : String(resp.data || '');
    if (!html || html.length < 250) return null;
    if (/Just a moment\.\.\.|cf-browser-verification|Attention Required!\s*\|\s*Cloudflare/i.test(html)) {
      return null;
    }
    return { html, finalUrl: resp.url || safe };
  } catch {
    return null;
  }
}

async function fetchNativeJson(url: string, timeoutMs = 8500): Promise<any | null> {
  const safe = sanitizeExternalMediaUrl(url);
  if (!safe) return null;
  try {
    const resp = await CapacitorHttp.get({
      url: safe,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      responseType: 'json',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36',
        Accept: 'application/json,text/plain,*/*',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8'
      }
    });
    if (resp.status < 200 || resp.status >= 400) return null;
    let data = resp.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        return null;
      }
    }
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

async function fetchNativeThemesiaValidated<T>(
  pathSuffix: string,
  validator: (html: string, baseUrl: string) => T | null
): Promise<T | null> {
  const cleanSuffix = pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
  for (const base of ANICHIN_BASE_CANDIDATES) {
    const res = await fetchNativeHtml(`${base}${cleanSuffix}`);
    if (!res) continue;
    let resolvedBase: string = base;
    try {
      resolvedBase = new URL(res.finalUrl).origin;
    } catch {
      resolvedBase = base;
    }
    const parsed = validator(res.html, resolvedBase);
    if (parsed !== null) return parsed;
  }
  return null;
}

async function resolveLazyServerUrlNative(
  provider: AnimeProviderId,
  serverId: string
): Promise<{ embedUrl: string; streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }> {
  const cleanSrv = serverId.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 128);
  if (!cleanSrv) return { embedUrl: '', streamUrl: '', kind: 'iframe' };

  const endpoint =
    provider === 'sanka-samehadaku'
      ? `${SANKA_API_BASE}/anime/samehadaku/server/${encodeURIComponent(cleanSrv)}`
      : provider === 'sanka-otakudesu'
        ? `${SANKA_API_BASE}/anime/server/${encodeURIComponent(cleanSrv)}`
        : '';
  if (!endpoint) return { embedUrl: '', streamUrl: '', kind: 'iframe' };

  const json = await fetchNativeJson(endpoint, 5500);
  const rawUrl = typeof json?.data?.url === 'string' ? json.data.url : '';
  const safeEmbed = sanitizeExternalMediaUrl(rawUrl);
  if (!safeEmbed) return { embedUrl: '', streamUrl: '', kind: 'iframe' };

  if (/\.(m3u8|mp4)(\?|$|#)/i.test(safeEmbed)) {
    return {
      embedUrl: safeEmbed,
      streamUrl: safeEmbed,
      kind: /\.m3u8/i.test(safeEmbed) ? 'hls' : 'mp4'
    };
  }

  const fetched = await fetchNativeHtml(safeEmbed, 4500);
  if (fetched) {
    const direct = extractDirectStreamUrlsFromHtml(fetched.html, fetched.finalUrl);
    if (direct.length > 0) {
      return { embedUrl: safeEmbed, streamUrl: direct[0].url, kind: direct[0].kind };
    }
  }

  return { embedUrl: safeEmbed, streamUrl: '', kind: 'iframe' };
}

async function enrichWatchMirrorsNative(watchData: AnimeWatchData): Promise<AnimeWatchData> {
  const chosenRes = new Set<string>();
  const lazyIndices: number[] = [];
  watchData.mirrors.forEach((m, idx) => {
    if (!m.embedUrl && m.lazyServerId && m.lazyProvider && !chosenRes.has(m.resolution) && lazyIndices.length < 4) {
      chosenRes.add(m.resolution);
      lazyIndices.push(idx);
    }
  });

  if (lazyIndices.length > 0) {
    await Promise.allSettled(
      lazyIndices.map(async (idx) => {
        const m = watchData.mirrors[idx];
        if (!m.lazyServerId || !m.lazyProvider) return;
        const resolved = await resolveLazyServerUrlNative(m.lazyProvider, m.lazyServerId);
        if (resolved.embedUrl) {
          watchData.mirrors[idx] = {
            ...m,
            embedUrl: resolved.embedUrl,
            directVideoUrl: resolved.streamUrl,
            streamKind: resolved.kind
          };
        }
      })
    );
  }

  const probeIndices = watchData.mirrors
    .map((m, idx) => ({ m, idx }))
    .filter((entry) => entry.m.streamKind === 'iframe' && Boolean(entry.m.embedUrl))
    .slice(0, 4);

  await Promise.allSettled(
    probeIndices.map(async ({ m, idx }) => {
      const fetched = await fetchNativeHtml(m.embedUrl, 4500);
      if (!fetched) return;
      if (/<title>\s*Upcoming\s*<\/title>/i.test(fetched.html)) {
        watchData.mirrors[idx] = {
          ...m,
          embedUrl: '',
          directVideoUrl: '',
          lazyServerId: ''
        };
        return;
      }
      const direct = extractDirectStreamUrlsFromHtml(fetched.html, fetched.finalUrl);
      if (direct.length > 0) {
        watchData.mirrors[idx] = {
          ...m,
          directVideoUrl: direct[0].url,
          streamKind: direct[0].kind
        };
      }
    })
  );

  watchData.mirrors = sanitizeAndRankMirrors(
    watchData.mirrors.filter((m) => Boolean(m.embedUrl || m.directVideoUrl || m.lazyServerId)),
    20
  );
  return watchData;
}

function buildNativeFailoverOrder(slug: string, providerHint?: AnimeProviderId): AnimeProviderId[] {
  const animeDonghuaOrder: AnimeProviderId[] = /-sub-indo$/i.test(slug)
    ? ['sanka-otakudesu', 'sanka-samehadaku', 'sanka-oploverz', 'themesia-donghua', 'sanka-donghua']
    : ['themesia-donghua', 'sanka-donghua', 'sanka-samehadaku', 'sanka-oploverz', 'sanka-otakudesu'];

  if (!providerHint) {
    return slug.includes('__')
      ? [...MOVIE_PROVIDER_ORDER, ...DRAKOR_PROVIDER_ORDER, ...animeDonghuaOrder]
      : [...animeDonghuaOrder, ...MOVIE_PROVIDER_ORDER, ...DRAKOR_PROVIDER_ORDER];
  }

  if ((MOVIE_PROVIDER_ORDER as readonly string[]).includes(providerHint)) {
    return [providerHint, ...MOVIE_PROVIDER_ORDER.filter((p) => p !== providerHint)];
  }
  if ((DRAKOR_PROVIDER_ORDER as readonly string[]).includes(providerHint)) {
    return [providerHint, ...DRAKOR_PROVIDER_ORDER.filter((p) => p !== providerHint)];
  }
  return [providerHint, ...animeDonghuaOrder.filter((p) => p !== providerHint)];
}

async function fetchNativeMovieCatalog(
  provider: AnimeProviderId,
  pageNum: number
): Promise<{ label: string; cards: AnimeCardItem[] } | null> {
  if (provider === 'dutafilm-movie') {
    const primaryUrl =
      pageNum > 1 ? `${DUTAFILM_BASE_URL}/year/2025/page/${pageNum}/` : `${DUTAFILM_BASE_URL}/year/2025/`;
    const res = await fetchNativeHtml(primaryUrl, 9000);
    let cards = res
      ? parseIdmuviCardsHtml(res.html, DUTAFILM_BASE_URL, 'dutafilm-movie', 'Dutafilm Movie', 'Movie', 28).filter(
          (c) => c.type === 'Movie'
        )
      : [];
    if (pageNum === 1 && cards.length < 16) {
      const yr24 = await fetchNativeHtml(`${DUTAFILM_BASE_URL}/year/2024/`, 8500);
      if (yr24) {
        const extra = parseIdmuviCardsHtml(yr24.html, DUTAFILM_BASE_URL, 'dutafilm-movie', 'Dutafilm Movie', 'Movie', 24).filter(
          (c) => c.type === 'Movie'
        );
        cards = interleaveCardLists([cards, extra], 24);
      }
    }
    return cards.length > 0 ? { label: 'Dutafilm Movie', cards } : null;
  }
  if (provider === 'sohib21-movie') {
    const primaryUrl =
      pageNum > 1 ? `${SOHIB21_BASE_URL}/year/2025/page/${pageNum}/` : `${SOHIB21_BASE_URL}/year/2025/`;
    const res = await fetchNativeHtml(primaryUrl, 9000);
    let cards = res
      ? parseIdmuviCardsHtml(res.html, SOHIB21_BASE_URL, 'sohib21-movie', 'Sohib21 Movie', 'Movie', 24).filter(
          (c) => c.type === 'Movie'
        )
      : [];
    if (pageNum === 1 && cards.length < 12) {
      const yr24 = await fetchNativeHtml(`${SOHIB21_BASE_URL}/year/2024/`, 8500);
      if (yr24) {
        const extra = parseIdmuviCardsHtml(yr24.html, SOHIB21_BASE_URL, 'sohib21-movie', 'Sohib21 Movie', 'Movie', 20).filter(
          (c) => c.type === 'Movie'
        );
        cards = interleaveCardLists([cards, extra], 24);
      }
    }
    return cards.length > 0 ? { label: 'Sohib21 Movie', cards } : null;
  }
  if (provider === 'oppadrama-movie') {
    const primaryUrl =
      pageNum > 1 ? `${OPPADRAMA_BASE_URL}/year/2025/page/${pageNum}/` : `${OPPADRAMA_BASE_URL}/year/2025/`;
    const res = await fetchNativeHtml(primaryUrl, 9000);
    if (!res) return null;
    const cards = parseIdmuviCardsHtml(res.html, OPPADRAMA_BASE_URL, 'oppadrama-movie', 'Oppadrama Movie', 'Movie', 24).filter(
      (c) => c.type === 'Movie'
    );
    return cards.length > 0 ? { label: 'Oppadrama Movie', cards } : null;
  }
  if (provider === 'rebahin-movie') {
    const suffix = pageNum > 1 ? `/page/${pageNum}/` : '/';
    const res = await fetchNativeHtml(`${REBAHIN_BASE_URL}${suffix}`, 9000);
    if (!res) return null;
    const cards = parseRebahinCardsHtml(res.html, 24);
    return cards.length > 0 ? { label: 'Rebahin Movie', cards } : null;
  }
  if (provider === 'drakorcute-movie') {
    const suffix = pageNum > 1 ? `/page/${pageNum}/` : '/year/2026/';
    const res = await fetchNativeHtml(`${DRAKORCUTE_BASE_URL}${suffix}`, 9000);
    if (!res) return null;
    const cards = parseIdmuviCardsHtml(res.html, DRAKORCUTE_BASE_URL, 'drakorcute-movie', 'DrakorCute Movie', 'Movie', 24)
      .filter((c) => c.type === 'Movie');
    return cards.length > 0 ? { label: 'DrakorCute Movie', cards } : null;
  }
  if (provider === 'samehadaku-movie') {
    if (pageNum > 1) return null;
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/movies`, 8500);
    const cards = normalizeSamehadakuMoviesList(json);
    return cards.length > 0 ? { label: 'Samehadaku Movie', cards } : null;
  }
  return null;
}

async function fetchNativeDrakorCatalog(
  provider: AnimeProviderId,
  pageNum: number
): Promise<{ label: string; cards: AnimeCardItem[] } | null> {
  if (provider === 'drakorcute-drakor') {
    const path = pageNum > 1 ? `/country/south-korea/page/${pageNum}/` : '/country/south-korea/';
    const res = await fetchNativeHtml(`${DRAKORCUTE_BASE_URL}${path}`, 9000);
    if (!res) return null;
    const cards = parseIdmuviCardsHtml(res.html, DRAKORCUTE_BASE_URL, 'drakorcute-drakor', 'DrakorCute', 'Drakor', 24);
    return cards.length > 0 ? { label: 'DrakorCute (Utama)', cards } : null;
  }
  if (provider === 'oppadrama-drakor') {
    const path = pageNum > 1 ? `/page/${pageNum}/` : '/';
    const res = await fetchNativeHtml(`${OPPADRAMA_BASE_URL}${path}`, 9000);
    if (!res) return null;
    const cards = parseIdmuviCardsHtml(res.html, OPPADRAMA_BASE_URL, 'oppadrama-drakor', 'Oppadrama', 'Drakor', 24);
    return cards.length > 0 ? { label: 'Oppadrama', cards } : null;
  }
  if (provider === 'dutafilm-drakor') {
    const path = pageNum > 1 ? `/drama-korea/page/${pageNum}/` : '/drama-korea/';
    const res = await fetchNativeHtml(`${DUTAFILM_BASE_URL}${path}`, 9000);
    if (!res) return null;
    const cards = parseIdmuviCardsHtml(res.html, DUTAFILM_BASE_URL, 'dutafilm-drakor', 'Dutafilm Drakor', 'Drakor', 24);
    return cards.length > 0 ? { label: 'Dutafilm Drakor', cards } : null;
  }
  if (provider === 'sohib21-drakor') {
    const paths = pageNum > 1
      ? [`/category/drama-korea/page/${pageNum}/`, `/tv/page/${pageNum}/`]
      : ['/category/drama-korea/', '/tv/'];
    for (const p of paths) {
      const res = await fetchNativeHtml(`${SOHIB21_BASE_URL}${p}`, 8500);
      if (!res) continue;
      const cards = parseIdmuviCardsHtml(res.html, SOHIB21_BASE_URL, 'sohib21-drakor', 'Sohib21 Drakor', 'Drakor', 24);
      if (cards.length > 0) return { label: 'Sohib21 Drakor', cards };
    }
    return null;
  }
  if (provider === 'drakorindo-drakor') {
    const path = pageNum > 1 ? `/page/${pageNum}/` : '/';
    const res = await fetchNativeHtml(`${DRAKORINDO_BASE_URL}${path}`, 9000);
    if (!res) return null;
    const cards = parseDrakorindoCardsHtml(res.html, 20);
    return cards.length > 0 ? { label: 'DrakorIndo', cards } : null;
  }
  return null;
}

async function fetchSeriesNativeFromProvider(provider: AnimeProviderId, slug: string): Promise<AnimeSeriesDetail | null> {
  if (provider === 'rebahin-movie') {
    const relPath = decodeStructuredMediaPath(slug);
    const paths = relPath.startsWith('/nonton/') || relPath.startsWith('/film/') ? [relPath] : [`/nonton/${slug}/`, `/film/${slug}/`];
    for (const p of paths) {
      const fetched = await fetchNativeHtml(`${REBAHIN_BASE_URL}${p}`, 9000);
      if (fetched) {
        const { detail } = parseRebahinSeriesAndWatchHtml(fetched.html, slug);
        if (detail.episodes.length > 0) return detail;
      }
    }
    return null;
  }

  if (
    provider === 'dutafilm-movie' ||
    provider === 'sohib21-movie' ||
    provider === 'oppadrama-movie' ||
    provider === 'drakorcute-movie' ||
    provider === 'drakorcute-drakor' ||
    provider === 'oppadrama-drakor' ||
    provider === 'dutafilm-drakor' ||
    provider === 'sohib21-drakor'
  ) {
    const info = getMovieOrDrakorProviderBase(provider);
    if (!info) return null;
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchNativeHtml(`${info.baseUrl}${relPath}`, 9000);
    if (!fetched) return null;
    const detail = parseIdmuviSeriesHtml(fetched.html, info.baseUrl, provider, info.label, slug, info.kind);
    return detail.episodes.length > 0 || detail.synopsis !== 'Sinopsis belum tersedia.' ? detail : null;
  }

  if (provider === 'drakorindo-drakor') {
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchNativeHtml(`${DRAKORINDO_BASE_URL}${relPath}`, 9000);
    if (!fetched) return null;
    return parseDrakorindoDetailAndWatch(fetched.html, slug).detail;
  }

  if (provider === 'samehadaku-movie') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/anime/${encodeURIComponent(slug)}`);
    const detail = normalizeSankaSamehadakuSeries(json, slug);
    return detail
      ? {
          ...detail,
          type: 'Movie',
          provider: 'samehadaku-movie',
          sourceLabel: 'Samehadaku Movie',
          episodes: detail.episodes.map((ep) => ({ ...ep, provider: 'samehadaku-movie' }))
        }
      : null;
  }

  if (provider === 'sanka-donghua') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(slug)}`);
    const detail = normalizeSankaDonghuaSeries(json, slug);
    if (detail && detail.episodes.length > 0) {
      const cands = buildAnichinPosterCandidates(detail.posterUrl);
      return { ...detail, posterUrl: cands[0] || detail.posterUrl };
    }
    const epJson = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    const parentSlug = cleanSlug(epJson?.donghua_details?.slug || epJson?.navigation?.all_episodes?.slug || '');
    if (parentSlug && parentSlug !== slug) {
      const parentJson = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(parentSlug)}`);
      const parentDetail = normalizeSankaDonghuaSeries(parentJson, parentSlug);
      if (parentDetail) {
        const cands = buildAnichinPosterCandidates(parentDetail.posterUrl);
        return { ...parentDetail, posterUrl: cands[0] || parentDetail.posterUrl };
      }
    }
    return detail;
  }
  if (provider === 'sanka-otakudesu') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/anime/${encodeURIComponent(slug)}`);
    return normalizeSankaOtakudesuSeries(json, slug);
  }
  if (provider === 'sanka-samehadaku') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/anime/${encodeURIComponent(slug)}`);
    return normalizeSankaSamehadakuSeries(json, slug);
  }
  if (provider === 'sanka-oploverz') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/oploverz/anime/${encodeURIComponent(slug)}`);
    const direct = normalizeSankaOploverzSeries(json, slug);
    if (direct && direct.episodes.length > 0) return direct;
    const stripped = slug.replace(/-(?:episode|ep)-\d+.*$/i, '');
    if (stripped && stripped !== slug) {
      const strippedJson = await fetchNativeJson(
        `${SANKA_API_BASE}/anime/oploverz/anime/${encodeURIComponent(stripped)}`
      );
      const strippedDetail = normalizeSankaOploverzSeries(strippedJson, stripped);
      if (strippedDetail) return strippedDetail;
    }
    return direct;
  }

  for (const prefix of [`/seri/${slug}/`, `/${slug}/`]) {
    const res = await fetchNativeThemesiaValidated<AnimeSeriesDetail | { redirectSlug: string; fallbackDetail: AnimeSeriesDetail }>(
      prefix,
      (html, baseUrl) => {
        const parsed = parseAnichinSeriesHtml(html, baseUrl, slug);
        if (parsed.episodes.length > 0) return parsed;
        const parentSlug = cleanSlug(extractParentSeriesSlugFromHtml(html));
        if (parentSlug && parentSlug !== slug) {
          return { redirectSlug: parentSlug, fallbackDetail: parsed };
        }
        return /entry-title|eplister/i.test(html) ? parsed : null;
      }
    );
    if (!res) continue;
    if ('redirectSlug' in res) {
      for (const pPrefix of [`/seri/${res.redirectSlug}/`, `/${res.redirectSlug}/`]) {
        const parentDetail = await fetchNativeThemesiaValidated(pPrefix, (h, b) => {
          const pd = parseAnichinSeriesHtml(h, b, res.redirectSlug);
          return pd.episodes.length > 0 ? pd : null;
        });
        if (parentDetail) return parentDetail;
      }
      return res.fallbackDetail;
    }
    return res;
  }
  return null;
}

async function fetchWatchNativeFromProvider(provider: AnimeProviderId, slug: string): Promise<AnimeWatchData | null> {
  if (provider === 'rebahin-movie') {
    const relPath = decodeStructuredMediaPath(slug);
    const paths = relPath.startsWith('/nonton/') || relPath.startsWith('/film/') ? [relPath] : [`/nonton/${slug}/`, `/film/${slug}/`];
    for (const p of paths) {
      const fetched = await fetchNativeHtml(`${REBAHIN_BASE_URL}${p}`, 9000);
      if (fetched) {
        const { watch } = parseRebahinSeriesAndWatchHtml(fetched.html, slug);
        if (watch && watch.mirrors.length > 0) return watch;
      }
    }
    return null;
  }

  if (
    provider === 'dutafilm-movie' ||
    provider === 'sohib21-movie' ||
    provider === 'oppadrama-movie' ||
    provider === 'drakorcute-movie' ||
    provider === 'drakorcute-drakor' ||
    provider === 'oppadrama-drakor' ||
    provider === 'dutafilm-drakor' ||
    provider === 'sohib21-drakor'
  ) {
    const info = getMovieOrDrakorProviderBase(provider);
    if (!info) return null;
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchNativeHtml(`${info.baseUrl}${relPath}`, 9000);
    if (!fetched) return null;

    const tabUrls = parseIdmuviPlayerTabUrls(fetched.html, info.baseUrl);
    const extraMirrors: AnimeStreamMirror[] = [];
    if (tabUrls.length > 1) {
      await Promise.allSettled(
        tabUrls.slice(1, 4).map(async (tabUrl) => {
          const tabFetched = await fetchNativeHtml(tabUrl, 5500);
          if (tabFetched) {
            extraMirrors.push(...extractIdmuviMirrorsFromHtml(tabFetched.html, info.baseUrl));
          }
        })
      );
    }
    return parseIdmuviWatchHtml(fetched.html, info.baseUrl, provider, info.label, slug, extraMirrors);
  }

  if (provider === 'drakorindo-drakor') {
    const relPath = decodeStructuredMediaPath(slug);
    const fetched = await fetchNativeHtml(`${DRAKORINDO_BASE_URL}${relPath}`, 9000);
    if (!fetched) return null;
    return parseDrakorindoDetailAndWatch(fetched.html, slug).watch;
  }

  if (provider === 'samehadaku-movie') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/episode/${encodeURIComponent(slug)}`);
    const w = normalizeSankaSamehadakuWatch(json, slug);
    return w ? { ...w, provider: 'samehadaku-movie', sourceLabel: 'Samehadaku Movie' } : null;
  }

  if (provider === 'sanka-donghua') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    const w = normalizeSankaDonghuaWatch(json, slug);
    if (w) {
      const cands = buildAnichinPosterCandidates(w.posterUrl);
      return { ...w, posterUrl: cands[0] || w.posterUrl };
    }
    return null;
  }
  if (provider === 'sanka-otakudesu') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaOtakudesuWatch(json, slug);
  }
  if (provider === 'sanka-samehadaku') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaSamehadakuWatch(json, slug);
  }
  if (provider === 'sanka-oploverz') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/oploverz/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaOploverzWatch(json, slug);
  }
  return await fetchNativeThemesiaValidated(`/${slug}/`, (html, baseUrl) => {
    const w = parseAnichinWatchHtml(html, baseUrl, slug);
    return w.mirrors.length > 0 ? w : null;
  });
}

// ==================== WEB API ADAPTERS ====================

async function fetchWebApiJson<T>(url: string): Promise<T> {
  const resp = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });
  const payload = await resp.json().catch(() => null);
  if (!resp.ok || !payload) {
    const msg =
      (payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : '') || `Gagal memuat data anime (${resp.status})`;
    throw new Error(msg);
  }
  return payload as T;
}

// ==================== PUBLIC EXPORTED SERVICE FUNCTIONS ====================

export async function fetchAnimeHome(
  page = 1,
  category: 'Semua' | AnimeMediaKind = 'Semua'
): Promise<AnimeHomePayload> {
  const safePage = Math.max(1, Math.min(30, Math.floor(page)));
  const cacheKey = `home:${category}:${safePage}`;
  const cached = getCached<AnimeHomePayload>(cacheKey);
  if (cached) return cached;

  let data: AnimeHomePayload;
  if (Capacitor.isNativePlatform()) {
    const activeSources: string[] = [];
    const failedSources: string[] = [];
    const latestBuckets: AnimeCardItem[][] = [];
    const popularBuckets: AnimeCardItem[][] = [];

    const wantDonghua = category === 'Semua' || category === 'Donghua';
    const wantAnime = category === 'Semua' || category === 'Anime';
    const wantMovie = category === 'Semua' || category === 'Movie';
    const wantDrakor = category === 'Semua' || category === 'Drakor';

    const donghuaPromise = wantDonghua
      ? (async () => {
          const suffix = safePage > 1 ? `/page/${safePage}/` : '/';
          const th = await fetchNativeThemesiaValidated(suffix, (html, baseUrl) => {
            const p = parseAnichinHomeHtml(html, baseUrl, safePage);
            return p.latest.length > 0 || p.popular.length > 0 ? p : null;
          });
          if (th) {
            return {
              label: `${th.activeSources?.[0] || 'Donghua Mirror'} (Donghua)`,
              latest: th.latest,
              popular: th.popular
            };
          }
          const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/home/${safePage}`);
          const parsed = normalizeSankaDonghuaHome(json, safePage);
          if (parsed.latest.length > 0 || parsed.popular.length > 0) {
            return {
              label: 'Anichin API (Donghua)',
              latest: parsed.latest.map((c) => ({ ...c, posterUrl: buildAnichinPosterCandidates(c.posterUrl)[0] || c.posterUrl })),
              popular: parsed.popular.map((c) => ({ ...c, posterUrl: buildAnichinPosterCandidates(c.posterUrl)[0] || c.posterUrl }))
            };
          }
          throw new Error('Donghua tidak merespons');
        })()
      : Promise.resolve(null);

    const otakuPromise = wantAnime
      ? (async () => {
          const url =
            safePage === 1
              ? `${SANKA_API_BASE}/anime/home`
              : `${SANKA_API_BASE}/anime/ongoing-anime?page=${safePage}`;
          const json = await fetchNativeJson(url);
          const parsed = normalizeSankaOtakudesuHome(json, safePage);
          if (parsed.latest.length === 0 && parsed.popular.length === 0) throw new Error('Otakudesu kosong');
          return { label: 'Otakudesu (Anime)', ...parsed };
        })()
      : Promise.resolve(null);

    const samehadakuPromise = wantAnime
      ? (async () => {
          if (safePage > 1) throw new Error('Samehadaku halaman 1 saja');
          const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/home`);
          const parsed = normalizeSankaSamehadakuHome(json);
          if (parsed.latest.length === 0 && parsed.popular.length === 0) throw new Error('Samehadaku kosong');
          return { label: 'Samehadaku (Anime)', ...parsed };
        })()
      : Promise.resolve(null);

    const moviePromise = wantMovie
      ? (async () => {
          const hits: { label: string; cards: AnimeCardItem[] }[] = [];
          const missed: string[] = [];
          const maxProviders = category === 'Movie' ? 3 : 2;
          for (const prov of MOVIE_PROVIDER_ORDER) {
            const res = await fetchNativeMovieCatalog(prov, safePage);
            if (res && res.cards.length > 0) {
              hits.push(res);
              if (hits.length >= maxProviders) break;
            } else if (!(prov === 'samehadaku-movie' && safePage > 1)) {
              missed.push(getMovieOrDrakorProviderBase(prov)?.label || prov);
            }
          }
          if (hits.length === 0) throw new Error('Movie tidak merespons');
          return { hits, missed };
        })()
      : Promise.resolve(null);

    const drakorPromise = wantDrakor
      ? (async () => {
          const hits: { label: string; cards: AnimeCardItem[] }[] = [];
          const missed: string[] = [];
          const maxProviders = category === 'Drakor' ? 4 : 2;
          for (const prov of DRAKOR_PROVIDER_ORDER) {
            const res = await fetchNativeDrakorCatalog(prov, safePage);
            if (res && res.cards.length > 0) {
              hits.push(res);
              if (hits.length >= maxProviders) break;
            } else {
              missed.push(getMovieOrDrakorProviderBase(prov)?.label || prov);
            }
          }
          if (hits.length === 0) throw new Error('Drakor tidak merespons');
          return { hits, missed };
        })()
      : Promise.resolve(null);

    const [dRes, oRes, sRes, mRes, drRes] = await Promise.allSettled([
      donghuaPromise,
      otakuPromise,
      samehadakuPromise,
      moviePromise,
      drakorPromise
    ]);

    if (wantDonghua) {
      if (dRes.status === 'fulfilled' && dRes.value) {
        activeSources.push(dRes.value.label);
        if (dRes.value.latest.length > 0) latestBuckets.push(dRes.value.latest);
        if (dRes.value.popular.length > 0) popularBuckets.push(dRes.value.popular);
      } else {
        failedSources.push('Donghua');
      }
    }

    if (wantAnime) {
      if (oRes.status === 'fulfilled' && oRes.value) {
        activeSources.push(oRes.value.label);
        if (oRes.value.latest.length > 0) latestBuckets.push(oRes.value.latest);
        if (oRes.value.popular.length > 0) popularBuckets.push(oRes.value.popular);
      } else {
        failedSources.push('Otakudesu');
      }

      if (sRes.status === 'fulfilled' && sRes.value) {
        activeSources.push(sRes.value.label);
        if (sRes.value.latest.length > 0) latestBuckets.push(sRes.value.latest);
        if (sRes.value.popular.length > 0) popularBuckets.push(sRes.value.popular);
      } else if (safePage === 1) {
        failedSources.push('Samehadaku');
      }

      if (oRes.status === 'rejected' && sRes.status === 'rejected') {
        const opJson = await fetchNativeJson(`${SANKA_API_BASE}/anime/oploverz/home`);
        const opList = normalizeSankaOploverzList(opJson);
        if (opList.length > 0) {
          activeSources.push('Oploverz (Anime Cadangan)');
          latestBuckets.push(opList);
        } else {
          failedSources.push('Oploverz');
        }
      }
    }

    if (wantMovie) {
      if (mRes.status === 'fulfilled' && mRes.value) {
        for (const h of mRes.value.hits) {
          activeSources.push(h.label);
          latestBuckets.push(h.cards);
          popularBuckets.push(h.cards.slice(0, 8));
        }
        failedSources.push(...mRes.value.missed);
      } else {
        failedSources.push('Movie Sub Indo');
      }
    }

    if (wantDrakor) {
      if (drRes.status === 'fulfilled' && drRes.value) {
        for (const h of drRes.value.hits) {
          activeSources.push(h.label);
          latestBuckets.push(h.cards);
          popularBuckets.push(h.cards.slice(0, 8));
        }
        failedSources.push(...drRes.value.missed);
      } else {
        failedSources.push('Drakor Sub Indo');
      }
    }

    const latest = interleaveCardLists(latestBuckets, 48);
    const popular = interleaveCardLists(popularBuckets, 16);

    if (latest.length === 0 && popular.length === 0) {
      throw new Error('Semua sumber Streaming Sub Indo sedang tidak dapat dijangkau. Periksa internet lalu klik Muat Ulang.');
    }

    data = {
      popular: popular.length > 0 ? popular : latest.slice(0, 8),
      latest,
      page: safePage,
      hasNextPage: safePage < 15 && latest.length >= 8,
      sourceBaseUrl: SANKA_API_BASE,
      activeSources,
      failedSources
    };
  } else {
    data = await fetchWebApiJson<AnimeHomePayload>(
      `/api/anime/home?page=${safePage}&category=${encodeURIComponent(category)}`
    );
  }

  if (data.latest.length === 0 && data.popular.length === 0) {
    throw new Error('Katalog Streaming kosong dari server. Silakan muat ulang.');
  }

  setCached(cacheKey, data);
  return data;
}

export async function searchAnimeCatalog(query: string, page = 1): Promise<AnimeSearchPayload> {
  const cleanQ = query.trim().slice(0, 80);
  if (!cleanQ) {
    return { items: [], query: '', page: 1, hasNextPage: false, sourceBaseUrl: SANKA_API_BASE, activeSources: [] };
  }
  const safePage = Math.max(1, Math.min(20, Math.floor(page)));
  const cacheKey = `search:${cleanQ.toLowerCase()}:${safePage}`;
  const cached = getCached<AnimeSearchPayload>(cacheKey);
  if (cached) return cached;

  let data: AnimeSearchPayload;
  if (Capacitor.isNativePlatform()) {
    const encoded = encodeURIComponent(cleanQ);
    const [dRes, oRes, sRes, opRes, rebRes, dutaRes, dcRes, oppaRes, sohRes] = await Promise.allSettled([
      (async () => {
        const th = await fetchNativeThemesiaValidated(`/?s=${encoded}`, (html, baseUrl) => {
          const p = parseAnichinSearchHtml(html, baseUrl, cleanQ, safePage);
          return p.items.length > 0 ? p : null;
        });
        if (th && th.items.length > 0) {
          return { label: th.activeSources?.[0] || 'Donghua Mirror', items: th.items };
        }
        const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/search/${encoded}`);
        return {
          label: 'Anichin API',
          items: normalizeSankaDonghuaSearch(json).map((c) => ({
            ...c,
            posterUrl: buildAnichinPosterCandidates(c.posterUrl)[0] || c.posterUrl
          }))
        };
      })(),
      (async () => {
        const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/search/${encoded}`);
        return { label: 'Otakudesu', items: normalizeSankaOtakudesuSearch(json) };
      })(),
      (async () => {
        const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/search?q=${encoded}`);
        return { label: 'Samehadaku', items: normalizeSankaSamehadakuSearch(json) };
      })(),
      (async () => {
        const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/oploverz/search/${encoded}`);
        return { label: 'Oploverz', items: normalizeSankaOploverzList(json) };
      })(),
      (async () => {
        const fetched = await fetchNativeHtml(`${REBAHIN_BASE_URL}/?s=${encoded}`, 8500);
        return { label: 'Rebahin Movie', items: fetched ? parseRebahinCardsHtml(fetched.html, 16) : [] };
      })(),
      (async () => {
        const fetched = await fetchNativeHtml(`${DUTAFILM_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: 'Dutafilm',
          items: fetched ? parseIdmuviCardsHtml(fetched.html, DUTAFILM_BASE_URL, 'dutafilm-movie', 'Dutafilm', 'Movie', 16) : []
        };
      })(),
      (async () => {
        const fetched = await fetchNativeHtml(`${DRAKORCUTE_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: 'DrakorCute',
          items: fetched ? parseIdmuviCardsHtml(fetched.html, DRAKORCUTE_BASE_URL, 'drakorcute-drakor', 'DrakorCute', 'Drakor', 16) : []
        };
      })(),
      (async () => {
        const fetched = await fetchNativeHtml(`${OPPADRAMA_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: 'Oppadrama',
          items: fetched ? parseIdmuviCardsHtml(fetched.html, OPPADRAMA_BASE_URL, 'oppadrama-drakor', 'Oppadrama', 'Drakor', 16) : []
        };
      })(),
      (async () => {
        const fetched = await fetchNativeHtml(`${SOHIB21_BASE_URL}/?s=${encoded}`, 8500);
        return {
          label: 'Sohib21 Drakor',
          items: fetched ? parseIdmuviCardsHtml(fetched.html, SOHIB21_BASE_URL, 'sohib21-drakor', 'Sohib21 Drakor', 'Drakor', 16) : []
        };
      })()
    ]);

    const buckets: AnimeCardItem[][] = [];
    const activeSources: string[] = [];
    for (const r of [dRes, oRes, sRes, opRes, dutaRes, sohRes, oppaRes, rebRes, dcRes]) {
      if (r.status === 'fulfilled' && r.value.items.length > 0) {
        activeSources.push(r.value.label);
        buckets.push(r.value.items);
      }
    }

    data = {
      items: interleaveCardLists(buckets, 60),
      query: cleanQ,
      page: safePage,
      hasNextPage: false,
      sourceBaseUrl: SANKA_API_BASE,
      activeSources
    };
  } else {
    data = await fetchWebApiJson<AnimeSearchPayload>(
      `/api/anime/search?q=${encodeURIComponent(cleanQ)}&page=${safePage}`
    );
  }

  if (data.items.length > 0) {
    setCached(cacheKey, data);
  }
  return data;
}

export async function fetchAnimeSeriesDetail(
  slugInput: string,
  providerHint?: AnimeProviderId
): Promise<AnimeSeriesDetail> {
  const slug = cleanSlug(slugInput);
  if (!slug) throw new Error('Slug seri tidak valid.');
  const cacheKey = `series:${providerHint || 'auto'}:${slug}`;
  const cached = getCached<AnimeSeriesDetail>(cacheKey);
  if (cached) return cached;

  let data: AnimeSeriesDetail;
  if (Capacitor.isNativePlatform()) {
    const order = buildNativeFailoverOrder(slug, providerHint);

    let found: AnimeSeriesDetail | null = null;
    for (const prov of order) {
      found = await fetchSeriesNativeFromProvider(prov, slug);
      if (found && (found.episodes.length > 0 || found.synopsis !== 'Sinopsis belum tersedia.')) {
        break;
      }
    }
    if (!found) {
      throw new Error('Judul tidak ditemukan di seluruh sumber utama maupun cadangan.');
    }
    data = found;
  } else {
    const qs = providerHint ? `&provider=${encodeURIComponent(providerHint)}` : '';
    data = await fetchWebApiJson<AnimeSeriesDetail>(`/api/anime/series?slug=${encodeURIComponent(slug)}${qs}`);
  }

  setCached(cacheKey, data);
  return data;
}

async function searchCrossProviderWatchFallbackNative(
  slug: string,
  providerHint?: AnimeProviderId
): Promise<AnimeWatchData | null> {
  const query = extractSearchQueryFromSlug(slug);
  if (!query || query.length < 3) return null;

  const encoded = encodeURIComponent(query);
  const targets: { provider: AnimeProviderId; baseUrl: string; label: string; kind: AnimeMediaKind }[] = [
    { provider: 'dutafilm-movie', baseUrl: DUTAFILM_BASE_URL, label: 'Dutafilm Movie', kind: 'Movie' },
    { provider: 'sohib21-movie', baseUrl: SOHIB21_BASE_URL, label: 'Sohib21 Movie', kind: 'Movie' },
    { provider: 'oppadrama-movie', baseUrl: OPPADRAMA_BASE_URL, label: 'Oppadrama Movie', kind: 'Movie' }
  ];

  const orderedTargets = providerHint ? targets.filter((t) => t.provider !== providerHint) : targets;
  const searchResults = await Promise.allSettled(
    orderedTargets.map(async (target) => {
      const fetched = await fetchNativeHtml(`${target.baseUrl}/?s=${encoded}`, 7000);
      if (!fetched) return [];
      return parseIdmuviCardsHtml(fetched.html, target.baseUrl, target.provider, target.label, target.kind, 6);
    })
  );

  const queryWords = query.toLowerCase().split(' ').filter((w) => w.length >= 3);
  const candidates: AnimeCardItem[] = [];
  for (const r of searchResults) {
    if (r.status === 'fulfilled') candidates.push(...r.value);
  }

  candidates.sort((a, b) => {
    const scoreA = queryWords.filter((w) => a.title.toLowerCase().includes(w)).length;
    const scoreB = queryWords.filter((w) => b.title.toLowerCase().includes(w)).length;
    return scoreB - scoreA;
  });

  for (const cand of candidates.slice(0, 4)) {
    const matchCount = queryWords.filter((w) => cand.title.toLowerCase().includes(w)).length;
    if (queryWords.length >= 2 && matchCount < Math.min(2, queryWords.length)) continue;
    if (!cand.provider) continue;

    const w = await fetchWatchNativeFromProvider(cand.provider, cand.slug);
    if (w && w.mirrors.length > 0) {
      const enriched = await enrichWatchMirrorsNative(w);
      if (enriched.mirrors.length > 0) return enriched;
    }
  }

  return null;
}

export async function fetchAnimeEpisodeWatch(
  episodeSlugInput: string,
  providerHint?: AnimeProviderId
): Promise<AnimeWatchData> {
  const slug = cleanSlug(episodeSlugInput);
  if (!slug) throw new Error('Slug episode tidak valid.');
  const cacheKey = `watch:${providerHint || 'auto'}:${slug}`;
  const cached = getCached<AnimeWatchData>(cacheKey);
  if (cached) return cached;

  let data: AnimeWatchData;
  if (Capacitor.isNativePlatform()) {
    const order = buildNativeFailoverOrder(slug, providerHint);

    let enrichedWatch: AnimeWatchData | null = null;
    for (const prov of order) {
      const candidate = await fetchWatchNativeFromProvider(prov, slug);
      if (candidate && candidate.mirrors.length > 0) {
        const enriched = await enrichWatchMirrorsNative(candidate);
        if (enriched.mirrors.length > 0) {
          enrichedWatch = enriched;
          break;
        }
      }
    }
    if (!enrichedWatch) {
      enrichedWatch = await searchCrossProviderWatchFallbackNative(slug, providerHint);
    }
    if (!enrichedWatch) {
      throw new Error('Stream episode belum tersedia di seluruh sumber utama maupun cadangan.');
    }
    data = enrichedWatch;
  } else {
    const qs = providerHint ? `&provider=${encodeURIComponent(providerHint)}` : '';
    data = await fetchWebApiJson<AnimeWatchData>(`/api/anime/watch?slug=${encodeURIComponent(slug)}${qs}`);
  }

  setCached(cacheKey, data);
  return data;
}

export async function resolveMirrorDirectStream(
  mirrorOrUrl: string | AnimeStreamMirror
): Promise<{ embedUrl: string; streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }> {
  const mirror: AnimeStreamMirror | null = typeof mirrorOrUrl === 'string' ? null : mirrorOrUrl;
  const rawUrl = typeof mirrorOrUrl === 'string' ? mirrorOrUrl : mirrorOrUrl.embedUrl;

  if (mirror && !rawUrl && mirror.lazyServerId && mirror.lazyProvider) {
    if (Capacitor.isNativePlatform()) {
      return resolveLazyServerUrlNative(mirror.lazyProvider, mirror.lazyServerId);
    }
    try {
      return await fetchWebApiJson<{ embedUrl: string; streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }>(
        `/api/anime/resolve-server?provider=${encodeURIComponent(mirror.lazyProvider)}&serverId=${encodeURIComponent(mirror.lazyServerId)}`
      );
    } catch {
      return { embedUrl: '', streamUrl: '', kind: 'iframe' };
    }
  }

  const safe = sanitizeExternalMediaUrl(rawUrl);
  if (!safe) return { embedUrl: '', streamUrl: '', kind: 'iframe' };
  if (/\.(m3u8|mp4)(\?|$|#)/i.test(safe)) {
    return { embedUrl: safe, streamUrl: safe, kind: /\.m3u8/i.test(safe) ? 'hls' : 'mp4' };
  }

  if (Capacitor.isNativePlatform()) {
    const res = await fetchNativeHtml(safe, 5500);
    if (!res) return { embedUrl: safe, streamUrl: '', kind: 'iframe' };
    const direct = extractDirectStreamUrlsFromHtml(res.html, res.finalUrl);
    if (direct.length > 0) {
      return { embedUrl: safe, streamUrl: direct[0].url, kind: direct[0].kind };
    }
    return { embedUrl: safe, streamUrl: '', kind: 'iframe' };
  }

  try {
    const res = await fetchWebApiJson<{ streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }>(
      `/api/anime/resolve-stream?url=${encodeURIComponent(safe)}`
    );
    return { embedUrl: safe, streamUrl: res.streamUrl, kind: res.kind };
  } catch {
    return { embedUrl: safe, streamUrl: '', kind: 'iframe' };
  }
}
