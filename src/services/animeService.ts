import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  ANICHIN_BASE_CANDIDATES,
  extractDirectStreamUrlsFromHtml,
  extractParentSeriesSlugFromHtml,
  parseAnichinHomeHtml,
  parseAnichinSearchHtml,
  parseAnichinSeriesHtml,
  parseAnichinWatchHtml,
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
import type {
  AnimeCardItem,
  AnimeHomePayload,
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
  const safe = sanitizeExternalMediaUrl(url);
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

  watchData.mirrors = watchData.mirrors.filter((m) => Boolean(m.embedUrl || m.directVideoUrl || m.lazyServerId));
  return watchData;
}

async function fetchSeriesNativeFromProvider(provider: AnimeProviderId, slug: string): Promise<AnimeSeriesDetail | null> {
  if (provider === 'sanka-donghua') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(slug)}`);
    const detail = normalizeSankaDonghuaSeries(json, slug);
    if (detail && detail.episodes.length > 0) return detail;
    const epJson = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    const parentSlug = cleanSlug(epJson?.donghua_details?.slug || epJson?.navigation?.all_episodes?.slug || '');
    if (parentSlug && parentSlug !== slug) {
      const parentJson = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/detail/${encodeURIComponent(parentSlug)}`);
      const parentDetail = normalizeSankaDonghuaSeries(parentJson, parentSlug);
      if (parentDetail) return parentDetail;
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
  if (provider === 'sanka-donghua') {
    const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/episode/${encodeURIComponent(slug)}`);
    return normalizeSankaDonghuaWatch(json, slug);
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

export async function fetchAnimeHome(page = 1): Promise<AnimeHomePayload> {
  const safePage = Math.max(1, Math.min(30, Math.floor(page)));
  const cacheKey = `home:${safePage}`;
  const cached = getCached<AnimeHomePayload>(cacheKey);
  if (cached) return cached;

  let data: AnimeHomePayload;
  if (Capacitor.isNativePlatform()) {
    const activeSources: string[] = [];
    const failedSources: string[] = [];
    const latestBuckets: AnimeCardItem[][] = [];
    const popularBuckets: AnimeCardItem[][] = [];

    const donghuaPromise = (async () => {
      const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/home/${safePage}`);
      const parsed = normalizeSankaDonghuaHome(json, safePage);
      if (parsed.latest.length > 0 || parsed.popular.length > 0) {
        return { label: 'Anichin API (Donghua)', ...parsed };
      }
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
      throw new Error('Donghua tidak merespons');
    })();

    const otakuPromise = (async () => {
      const url =
        safePage === 1
          ? `${SANKA_API_BASE}/anime/home`
          : `${SANKA_API_BASE}/anime/ongoing-anime?page=${safePage}`;
      const json = await fetchNativeJson(url);
      const parsed = normalizeSankaOtakudesuHome(json, safePage);
      if (parsed.latest.length === 0 && parsed.popular.length === 0) throw new Error('Otakudesu kosong');
      return { label: 'Otakudesu (Anime)', ...parsed };
    })();

    const samehadakuPromise = (async () => {
      if (safePage > 1) throw new Error('Samehadaku halaman 1 saja');
      const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/samehadaku/home`);
      const parsed = normalizeSankaSamehadakuHome(json);
      if (parsed.latest.length === 0 && parsed.popular.length === 0) throw new Error('Samehadaku kosong');
      return { label: 'Samehadaku (Anime)', ...parsed };
    })();

    const [dRes, oRes, sRes] = await Promise.allSettled([donghuaPromise, otakuPromise, samehadakuPromise]);

    if (dRes.status === 'fulfilled') {
      activeSources.push(dRes.value.label);
      if (dRes.value.latest.length > 0) latestBuckets.push(dRes.value.latest);
      if (dRes.value.popular.length > 0) popularBuckets.push(dRes.value.popular);
    } else {
      failedSources.push('Donghua');
    }

    if (oRes.status === 'fulfilled') {
      activeSources.push(oRes.value.label);
      if (oRes.value.latest.length > 0) latestBuckets.push(oRes.value.latest);
      if (oRes.value.popular.length > 0) popularBuckets.push(oRes.value.popular);
    } else {
      failedSources.push('Otakudesu');
    }

    if (sRes.status === 'fulfilled') {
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

    const latest = interleaveCardLists(latestBuckets, 40);
    const popular = interleaveCardLists(popularBuckets, 16);

    if (latest.length === 0 && popular.length === 0) {
      throw new Error('Semua sumber Anime & Donghua Sub Indo sedang tidak dapat dijangkau. Periksa internet lalu klik Muat Ulang.');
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
    data = await fetchWebApiJson<AnimeHomePayload>(`/api/anime/home?page=${safePage}`);
  }

  if (data.latest.length === 0 && data.popular.length === 0) {
    throw new Error('Katalog Anime & Donghua kosong dari server. Silakan muat ulang.');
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
    const [dRes, oRes, sRes, opRes] = await Promise.allSettled([
      (async () => {
        const json = await fetchNativeJson(`${SANKA_API_BASE}/anime/donghua/search/${encoded}`);
        const list = normalizeSankaDonghuaSearch(json);
        if (list.length > 0) return { label: 'Anichin API', items: list };
        const th = await fetchNativeThemesiaValidated(`/?s=${encoded}`, (html, baseUrl) => {
          const p = parseAnichinSearchHtml(html, baseUrl, cleanQ, safePage);
          return p.items.length > 0 ? p : null;
        });
        return th ? { label: th.activeSources?.[0] || 'Themesia', items: th.items } : { label: 'Donghua', items: [] };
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
      })()
    ]);

    const buckets: AnimeCardItem[][] = [];
    const activeSources: string[] = [];
    for (const r of [dRes, oRes, sRes, opRes]) {
      if (r.status === 'fulfilled' && r.value.items.length > 0) {
        activeSources.push(r.value.label);
        buckets.push(r.value.items);
      }
    }

    data = {
      items: interleaveCardLists(buckets, 48),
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
    const order: AnimeProviderId[] = providerHint
      ? [
          providerHint,
          ...(['sanka-donghua', 'themesia-donghua', 'sanka-otakudesu', 'sanka-samehadaku', 'sanka-oploverz'] as AnimeProviderId[]).filter(
            (p) => p !== providerHint
          )
        ]
      : /-sub-indo$/i.test(slug)
        ? ['sanka-otakudesu', 'sanka-samehadaku', 'sanka-oploverz', 'sanka-donghua', 'themesia-donghua']
        : ['sanka-donghua', 'themesia-donghua', 'sanka-samehadaku', 'sanka-oploverz', 'sanka-otakudesu'];

    let found: AnimeSeriesDetail | null = null;
    for (const prov of order) {
      found = await fetchSeriesNativeFromProvider(prov, slug);
      if (found && (found.episodes.length > 0 || found.synopsis !== 'Sinopsis belum tersedia.')) {
        break;
      }
    }
    if (!found) {
      throw new Error('Detail seri tidak ditemukan di seluruh sumber Anime & Donghua.');
    }
    data = found;
  } else {
    const qs = providerHint ? `&provider=${encodeURIComponent(providerHint)}` : '';
    data = await fetchWebApiJson<AnimeSeriesDetail>(`/api/anime/series?slug=${encodeURIComponent(slug)}${qs}`);
  }

  setCached(cacheKey, data);
  return data;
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
    const order: AnimeProviderId[] = providerHint
      ? [
          providerHint,
          ...(['sanka-donghua', 'themesia-donghua', 'sanka-otakudesu', 'sanka-samehadaku', 'sanka-oploverz'] as AnimeProviderId[]).filter(
            (p) => p !== providerHint
          )
        ]
      : /-sub-indo$/i.test(slug)
        ? ['sanka-otakudesu', 'sanka-samehadaku', 'sanka-oploverz', 'sanka-donghua', 'themesia-donghua']
        : ['sanka-donghua', 'themesia-donghua', 'sanka-samehadaku', 'sanka-oploverz', 'sanka-otakudesu'];

    let found: AnimeWatchData | null = null;
    for (const prov of order) {
      found = await fetchWatchNativeFromProvider(prov, slug);
      if (found && found.mirrors.length > 0) {
        break;
      }
    }
    if (!found) {
      throw new Error('Stream episode belum tersedia di seluruh sumber.');
    }
    data = await enrichWatchMirrorsNative(found);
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
