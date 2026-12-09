import { Capacitor, CapacitorHttp } from '@capacitor/core';
import {
  ANICHIN_BASE_CANDIDATES,
  extractDirectStreamUrlsFromHtml,
  parseAnichinHomeHtml,
  parseAnichinSearchHtml,
  parseAnichinSeriesHtml,
  parseAnichinWatchHtml,
  sanitizeExternalMediaUrl
} from '../shared/anichinParser';
import type {
  AnimeHomePayload,
  AnimeSearchPayload,
  AnimeSeriesDetail,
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

async function fetchNativeHtml(url: string, timeoutMs = 9000): Promise<{ html: string; finalUrl: string } | null> {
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

async function fetchNativeAcrossMirrors(pathSuffix: string): Promise<{ html: string; baseUrl: string }> {
  const cleanSuffix = pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
  for (const base of ANICHIN_BASE_CANDIDATES) {
    const res = await fetchNativeHtml(`${base}${cleanSuffix}`);
    if (res) {
      let resolvedBase: string = base;
      try {
        resolvedBase = new URL(res.finalUrl).origin;
      } catch {
        resolvedBase = base;
      }
      return { html: res.html, baseUrl: resolvedBase };
    }
  }
  throw new Error('Tidak dapat menghubungi server Anichin dari perangkat. Periksa koneksi internet lalu coba lagi.');
}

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

export async function fetchAnimeHome(page = 1): Promise<AnimeHomePayload> {
  const safePage = Math.max(1, Math.min(30, Math.floor(page)));
  const cacheKey = `home:${safePage}`;
  const cached = getCached<AnimeHomePayload>(cacheKey);
  if (cached) return cached;

  let data: AnimeHomePayload;
  if (Capacitor.isNativePlatform()) {
    const suffix = safePage > 1 ? `/page/${safePage}/` : '/';
    const { html, baseUrl } = await fetchNativeAcrossMirrors(suffix);
    data = parseAnichinHomeHtml(html, baseUrl, safePage);
  } else {
    data = await fetchWebApiJson<AnimeHomePayload>(`/api/anime/home?page=${safePage}`);
  }

  setCached(cacheKey, data);
  return data;
}

export async function searchAnimeCatalog(query: string, page = 1): Promise<AnimeSearchPayload> {
  const cleanQ = query.trim().slice(0, 80);
  if (!cleanQ) {
    return { items: [], query: '', page: 1, hasNextPage: false, sourceBaseUrl: ANICHIN_BASE_CANDIDATES[0] };
  }
  const safePage = Math.max(1, Math.min(20, Math.floor(page)));
  const cacheKey = `search:${cleanQ.toLowerCase()}:${safePage}`;
  const cached = getCached<AnimeSearchPayload>(cacheKey);
  if (cached) return cached;

  let data: AnimeSearchPayload;
  if (Capacitor.isNativePlatform()) {
    const encoded = encodeURIComponent(cleanQ);
    const suffix = safePage > 1 ? `/page/${safePage}/?s=${encoded}` : `/?s=${encoded}`;
    const { html, baseUrl } = await fetchNativeAcrossMirrors(suffix);
    data = parseAnichinSearchHtml(html, baseUrl, cleanQ, safePage);
  } else {
    data = await fetchWebApiJson<AnimeSearchPayload>(
      `/api/anime/search?q=${encodeURIComponent(cleanQ)}&page=${safePage}`
    );
  }

  setCached(cacheKey, data);
  return data;
}

export async function fetchAnimeSeriesDetail(slugInput: string): Promise<AnimeSeriesDetail> {
  const slug = cleanSlug(slugInput);
  if (!slug) throw new Error('Slug seri tidak valid.');
  const cacheKey = `series:${slug}`;
  const cached = getCached<AnimeSeriesDetail>(cacheKey);
  if (cached) return cached;

  let data: AnimeSeriesDetail;
  if (Capacitor.isNativePlatform()) {
    let fetched: { html: string; baseUrl: string } | null = null;
    for (const prefix of [`/seri/${slug}/`, `/${slug}/`]) {
      try {
        fetched = await fetchNativeAcrossMirrors(prefix);
        if (fetched && /eplister|entry-content|entry-title/i.test(fetched.html)) break;
      } catch {
        // try next
      }
    }
    if (!fetched) throw new Error('Detail seri tidak ditemukan.');
    data = parseAnichinSeriesHtml(fetched.html, fetched.baseUrl, slug);
  } else {
    data = await fetchWebApiJson<AnimeSeriesDetail>(`/api/anime/series?slug=${encodeURIComponent(slug)}`);
  }

  setCached(cacheKey, data);
  return data;
}

export async function fetchAnimeEpisodeWatch(episodeSlugInput: string): Promise<AnimeWatchData> {
  const slug = cleanSlug(episodeSlugInput);
  if (!slug) throw new Error('Slug episode tidak valid.');
  const cacheKey = `watch:${slug}`;
  const cached = getCached<AnimeWatchData>(cacheKey);
  if (cached) return cached;

  let data: AnimeWatchData;
  if (Capacitor.isNativePlatform()) {
    const { html, baseUrl } = await fetchNativeAcrossMirrors(`/${slug}/`);
    data = parseAnichinWatchHtml(html, baseUrl, slug);

    const probes = data.mirrors
      .map((m, idx) => ({ m, idx }))
      .filter((e) => e.m.streamKind === 'iframe' && e.m.embedUrl)
      .slice(0, 4);

    await Promise.all(
      probes.map(async ({ m, idx }) => {
        const res = await fetchNativeHtml(m.embedUrl, 4500);
        if (!res) return;
        const direct = extractDirectStreamUrlsFromHtml(res.html, res.finalUrl);
        if (direct.length > 0) {
          data.mirrors[idx] = {
            ...m,
            directVideoUrl: direct[0].url,
            streamKind: direct[0].kind
          };
        }
      })
    );
  } else {
    data = await fetchWebApiJson<AnimeWatchData>(`/api/anime/watch?slug=${encodeURIComponent(slug)}`);
  }

  setCached(cacheKey, data);
  return data;
}

export async function resolveMirrorDirectStream(embedUrl: string): Promise<{ streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }> {
  const safe = sanitizeExternalMediaUrl(embedUrl);
  if (!safe) return { streamUrl: '', kind: 'iframe' };
  if (/\.(m3u8|mp4)(\?|$|#)/i.test(safe)) {
    return { streamUrl: safe, kind: /\.m3u8/i.test(safe) ? 'hls' : 'mp4' };
  }

  if (Capacitor.isNativePlatform()) {
    const res = await fetchNativeHtml(safe, 5500);
    if (!res) return { streamUrl: '', kind: 'iframe' };
    const direct = extractDirectStreamUrlsFromHtml(res.html, res.finalUrl);
    if (direct.length > 0) {
      return { streamUrl: direct[0].url, kind: direct[0].kind };
    }
    return { streamUrl: '', kind: 'iframe' };
  }

  try {
    return await fetchWebApiJson<{ streamUrl: string; kind: 'hls' | 'mp4' | 'iframe' }>(
      `/api/anime/resolve-stream?url=${encodeURIComponent(safe)}`
    );
  } catch {
    return { streamUrl: '', kind: 'iframe' };
  }
}
