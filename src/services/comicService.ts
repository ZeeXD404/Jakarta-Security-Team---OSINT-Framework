import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type {
  ComicCardItem,
  ComicChapterData,
  ComicChapterMirrorInfo,
  ComicHomePayload,
  ComicKindFilter,
  ComicLibraryCategory,
  ComicLibraryEntry,
  ComicHistoryEntry,
  ComicProviderId,
  ComicReaderSettings,
  ComicSearchPayload,
  ComicSeriesDetail,
  ComicSortMode,
  ComicStatusFilter
} from '../shared/comicTypes';
import {
  BACAKOMIK_WEB_BASE,
  COMIC_PROVIDER_LABELS,
  COMIC_SANKA_BASE,
  KOMIKU_API_BASE,
  KOMIKU_WEB_BASE,
  buildComicCoverCandidates,
  cleanComicTitle,
  extractChapterNumeric,
  findComicGenreOption,
  interleaveComicCards,
  mergeComicSeriesDetails,
  normalizeComicGenreSlug,
  normalizeComicSlug,
  normalizeComicSortMode,
  normalizeComicStatusFilter,
  normalizeSankaBacakomikChapter,
  normalizeSankaBacakomikDetail,
  normalizeSankaBacakomikFeed,
  normalizeSankaKomikindoChapter,
  normalizeSankaKomikindoDetail,
  normalizeSankaKomikindoFeed,
  normalizeSankaKomikuChapter,
  normalizeSankaKomikuDetail,
  normalizeSankaKomikuFeed,
  normalizeSankaShinigamiDetail,
  normalizeSankaShinigamiFeed,
  normalizeTitleMatchKey,
  parseDirectBacakomikChapterHtml,
  parseDirectKomikuChapterHtml,
  parseDirectKomikuDetailHtml,
  parseDirectKomikuListHtml,
  sanitizeComicImageUrl
} from '../shared/comicSources';

const CLIENT_CACHE_TTL_MS = 4 * 60 * 1000;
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
  if (clientCache.size > 140) {
    const first = clientCache.keys().next().value;
    if (first) clientCache.delete(first);
  }
  clientCache.set(key, { expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, data });
}

// ==================== IMAGE RENDER CANDIDATES (ANTI-HOTLINK / ZERO MISSING IMAGES) ====================

export function buildComicImageRenderCandidates(
  primaryUrl: string,
  fallbackUrls: string[] = [],
  refererHint?: string
): string[] {
  const isNative = Capacitor.isNativePlatform();
  const baseCandidates: string[] = [];
  const addBase = (raw: string) => {
    for (const c of buildComicCoverCandidates(raw)) {
      if (c && !baseCandidates.includes(c)) baseCandidates.push(c);
    }
  };

  addBase(primaryUrl);
  for (const f of fallbackUrls) addBase(f);

  const out: string[] = [];
  const addOut = (u: string) => {
    if (u && !out.includes(u)) out.push(u);
  };

  const buildProxyUrl = (target: string): string => {
    const qs = new URLSearchParams({ url: target });
    if (refererHint) qs.set('referer', refererHint);
    return `/api/comic/image-proxy?${qs.toString()}`;
  };

  for (const c of baseCandidates) {
    const needsHotlinkBypass =
      !isNative &&
      /(?:komikindo\.ch|mangaku\.top|indocontent|aicontent|contentkerewn|bacakomik\.my)/i.test(c);

    if (needsHotlinkBypass) {
      addOut(buildProxyUrl(c));
      addOut(c);
    } else {
      addOut(c);
      if (!isNative) addOut(buildProxyUrl(c));
    }
  }

  return out;
}

// ==================== NATIVE CAPACITOR HTTP ADAPTERS ====================

async function fetchNativeHtml(url: string, timeoutMs = 8500): Promise<{ html: string; finalUrl: string } | null> {
  const safe = sanitizeComicImageUrl(url);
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
  const safe = sanitizeComicImageUrl(url);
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

async function fetchSeriesNativeFromProvider(provider: ComicProviderId, slug: string): Promise<ComicSeriesDetail | null> {
  const clean = normalizeComicSlug(slug);
  if (!clean) return null;

  if (provider === 'sanka-komiku') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/comic/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikuDetail(json, clean);
    if (parsed && parsed.chapters.length > 0) return parsed;
    const html = await fetchNativeHtml(`${KOMIKU_WEB_BASE}/manga/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectKomikuDetailHtml(html.html, clean) : parsed;
  }
  if (provider === 'direct-komiku') {
    const html = await fetchNativeHtml(`${KOMIKU_WEB_BASE}/manga/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectKomikuDetailHtml(html.html, clean) : null;
  }
  if (provider === 'sanka-komikindo') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/komikindo/detail/${encodeURIComponent(clean)}`, 8500);
    return normalizeSankaKomikindoDetail(json, clean);
  }
  if (provider === 'sanka-bacakomik' || provider === 'direct-bacakomik') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/bacakomik/detail/${encodeURIComponent(clean)}`, 8500);
    return normalizeSankaBacakomikDetail(json, clean);
  }
  if (provider === 'sanka-shinigami') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/shinigami/detail/${encodeURIComponent(clean)}`, 7500);
    return normalizeSankaShinigamiDetail(json, clean);
  }
  return null;
}

async function fetchChapterNativeFromProvider(provider: ComicProviderId, chSlug: string): Promise<ComicChapterData | null> {
  const clean = normalizeComicSlug(chSlug);
  if (!clean) return null;

  if (provider === 'sanka-komiku') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/chapter/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaKomikuChapter(json, clean);
    if (parsed && parsed.images.length > 0) return parsed;
    const html = await fetchNativeHtml(`${KOMIKU_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectKomikuChapterHtml(html.html, clean) : null;
  }
  if (provider === 'direct-komiku') {
    const html = await fetchNativeHtml(`${KOMIKU_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectKomikuChapterHtml(html.html, clean) : null;
  }
  if (provider === 'sanka-komikindo') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/komikindo/chapter/${encodeURIComponent(clean)}`, 8500);
    return normalizeSankaKomikindoChapter(json, clean);
  }
  if (provider === 'sanka-bacakomik') {
    const json = await fetchNativeJson(`${COMIC_SANKA_BASE}/comic/bacakomik/chapter/${encodeURIComponent(clean)}`, 8500);
    const parsed = normalizeSankaBacakomikChapter(json, clean);
    if (parsed && parsed.images.length > 0) return parsed;
    const html = await fetchNativeHtml(`${BACAKOMIK_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectBacakomikChapterHtml(html.html, clean) : null;
  }
  if (provider === 'direct-bacakomik') {
    const html = await fetchNativeHtml(`${BACAKOMIK_WEB_BASE}/${encodeURIComponent(clean)}/`, 8500);
    return html ? parseDirectBacakomikChapterHtml(html.html, clean) : null;
  }
  return null;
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
        : '') || `Gagal memuat data JST Readers (${resp.status})`;
    throw new Error(msg);
  }
  return payload as T;
}

// ==================== PUBLIC FETCH FUNCTIONS ====================

export interface FetchComicHomeOptions {
  genre?: string;
  status?: ComicStatusFilter;
  sort?: ComicSortMode;
}

export async function fetchComicHome(
  page = 1,
  category: ComicKindFilter = 'Semua',
  provider?: ComicProviderId | 'all',
  options?: FetchComicHomeOptions
): Promise<ComicHomePayload> {
  const safePage = Math.max(1, Math.min(25, Math.floor(page)));
  const provParam = provider && provider !== 'all' ? provider : '';
  const genreSlug = normalizeComicGenreSlug(options?.genre);
  const statusFilter = normalizeComicStatusFilter(options?.status);
  const sortMode = normalizeComicSortMode(options?.sort);
  const cacheKey = `comic:home:${provParam || 'all'}:${category}:${genreSlug || 'all'}:${statusFilter}:${sortMode}:${safePage}`;
  const cached = getCached<ComicHomePayload>(cacheKey);
  if (cached) return cached;

  let data: ComicHomePayload;
  if (Capacitor.isNativePlatform()) {
    const activeSources: string[] = [];
    const failedSources: string[] = [];
    const latestBuckets: ComicCardItem[][] = [];
    const popularBuckets: ComicCardItem[][] = [];

    const wantAll = !provParam;
    const wantKomiku = wantAll || provParam === 'sanka-komiku' || provParam === 'direct-komiku';
    const wantKindo = wantAll || provParam === 'sanka-komikindo';
    const wantBacakomik = wantAll || provParam === 'sanka-bacakomik' || provParam === 'direct-bacakomik';
    const wantShinigami = wantAll || provParam === 'sanka-shinigami';

    const genreOpt = genreSlug ? findComicGenreOption(genreSlug) : undefined;
    const komikuGenre = genreOpt?.komikuSlug || genreSlug;
    const kindoGenre = genreOpt?.komikindoSlug || genreSlug;
    const bkGenre = genreOpt?.bacakomikSlug || genreSlug;

    const komikuTipe =
      category === 'Manhwa' ? 'manhwa' : category === 'Manga' ? 'manga' : category === 'Manhua' ? 'manhua' : '';
    const kindoType =
      category === 'Manhwa' ? 'Manhwa' : category === 'Manga' ? 'Manga' : category === 'Manhua' ? 'Manhua' : '';
    const kindoStatus = statusFilter === 'Tamat' ? 'Completed' : statusFilter === 'Ongoing' ? 'Ongoing' : '';

    const komikuDirectQs = new URLSearchParams();
    if (komikuTipe) komikuDirectQs.set('tipe', komikuTipe);
    if (komikuGenre) komikuDirectQs.set('genre', komikuGenre);
    if (statusFilter === 'Tamat') komikuDirectQs.set('status', 'completed');

    const kindoLibQs = new URLSearchParams({ page: String(safePage) });
    if (kindoGenre) kindoLibQs.set('genre', kindoGenre);
    if (kindoType) kindoLibQs.set('type', kindoType);

    const kindoListQs = new URLSearchParams({ page: String(safePage) });
    if (kindoGenre) kindoListQs.set('genre', kindoGenre);
    if (kindoType) kindoListQs.set('type', kindoType);
    if (kindoStatus) kindoListQs.set('status', kindoStatus);
    if (sortMode === 'popular') kindoListQs.set('order', 'popular');

    const needKindoList = Boolean(kindoStatus || sortMode === 'popular');
    const needKindoLib = Boolean(kindoGenre || kindoType || safePage > 1);

    const [kLatest, kPop, kDir, kdLatest, kdPop, kdFiltered, bkLatest, bkPop, shLatest] = await Promise.allSettled([
      wantKomiku
        ? fetchNativeJson(
            komikuGenre
              ? `${COMIC_SANKA_BASE}/comic/genre/${encodeURIComponent(komikuGenre)}${safePage > 1 ? `?page=${safePage}` : ''}`
              : safePage > 1
                ? `${COMIC_SANKA_BASE}/comic/terbaru?page=${safePage}`
                : `${COMIC_SANKA_BASE}/comic/terbaru`
          ).then((j) => normalizeSankaKomikuFeed(j, false))
        : Promise.resolve([]),
      wantKomiku && safePage === 1 && !genreSlug
        ? fetchNativeJson(`${COMIC_SANKA_BASE}/comic/populer`).then((j) => normalizeSankaKomikuFeed(j, true))
        : Promise.resolve([]),
      wantKomiku && (komikuTipe || komikuGenre || statusFilter === 'Tamat')
        ? fetchNativeHtml(
            `${KOMIKU_API_BASE}/manga/${safePage > 1 ? `page/${safePage}/` : ''}?${komikuDirectQs.toString()}`
          ).then((f) =>
            f
              ? parseDirectKomikuListHtml(
                  f.html,
                  category === 'Manhwa' || category === 'Manga' || category === 'Manhua' ? category : undefined
                )
              : []
          )
        : Promise.resolve([]),
      wantKindo && !genreSlug
        ? fetchNativeJson(
            safePage > 1 ? `${COMIC_SANKA_BASE}/comic/komikindo/latest?page=${safePage}` : `${COMIC_SANKA_BASE}/comic/komikindo/latest`
          ).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantKindo && safePage === 1 && !genreSlug
        ? fetchNativeJson(`${COMIC_SANKA_BASE}/comic/komikindo/populer`).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantKindo && (needKindoList || needKindoLib)
        ? fetchNativeJson(
            needKindoList
              ? `${COMIC_SANKA_BASE}/comic/komikindo/list?${kindoListQs.toString()}`
              : `${COMIC_SANKA_BASE}/comic/komikindo/library?${kindoLibQs.toString()}`
          ).then((j) => normalizeSankaKomikindoFeed(j))
        : Promise.resolve([]),
      wantBacakomik
        ? fetchNativeJson(
            bkGenre
              ? `${COMIC_SANKA_BASE}/comic/bacakomik/genre/${encodeURIComponent(bkGenre)}${safePage > 1 ? `?page=${safePage}` : ''}`
              : safePage > 1
                ? `${COMIC_SANKA_BASE}/comic/bacakomik/latest?page=${safePage}`
                : `${COMIC_SANKA_BASE}/comic/bacakomik/latest`
          ).then((j) => normalizeSankaBacakomikFeed(j))
        : Promise.resolve([]),
      wantBacakomik && safePage === 1 && !genreSlug
        ? fetchNativeJson(`${COMIC_SANKA_BASE}/comic/bacakomik/populer`).then((j) => normalizeSankaBacakomikFeed(j))
        : Promise.resolve([]),
      wantShinigami && safePage === 1 && !genreSlug
        ? fetchNativeJson(`${COMIC_SANKA_BASE}/comic/shinigami/latest`).then((j) => normalizeSankaShinigamiFeed(j))
        : Promise.resolve([])
    ]);

    if (wantKindo) {
      const l = kdLatest.status === 'fulfilled' ? kdLatest.value : [];
      const flt = kdFiltered.status === 'fulfilled' ? kdFiltered.value : [];
      const p = kdPop.status === 'fulfilled' ? kdPop.value : [];
      if (flt.length > 0 || l.length > 0 || p.length > 0) {
        activeSources.push('Komikindo');
        if (flt.length > 0) latestBuckets.push(flt);
        if (l.length > 0) latestBuckets.push(l);
        if (p.length > 0) popularBuckets.push(p);
      } else failedSources.push('Komikindo');
    }
    if (wantBacakomik) {
      const l = bkLatest.status === 'fulfilled' ? bkLatest.value : [];
      const p = bkPop.status === 'fulfilled' ? bkPop.value : [];
      if (l.length > 0 || p.length > 0) {
        activeSources.push('Bacakomik');
        if (l.length > 0) latestBuckets.push(l);
        if (p.length > 0) popularBuckets.push(p);
      } else failedSources.push('Bacakomik');
    }
    if (wantKomiku) {
      const d = kDir.status === 'fulfilled' ? kDir.value : [];
      const l = kLatest.status === 'fulfilled' ? kLatest.value : [];
      const p = kPop.status === 'fulfilled' ? kPop.value : [];
      if (d.length > 0 || l.length > 0 || p.length > 0) {
        activeSources.push('Komiku');
        if (d.length > 0) latestBuckets.push(d);
        if (l.length > 0) latestBuckets.push(l);
        if (p.length > 0) popularBuckets.push(p);
      } else failedSources.push('Komiku');
    }
    if (wantShinigami) {
      const sh = shLatest.status === 'fulfilled' ? shLatest.value : [];
      if (sh.length > 0) {
        activeSources.push('Shinigami');
        latestBuckets.push(sh);
      }
    }

    const combinedBuckets =
      sortMode === 'popular' && popularBuckets.length > 0
        ? [...popularBuckets, ...latestBuckets]
        : latestBuckets;

    const latest = interleaveComicCards(combinedBuckets, 60, category, statusFilter, sortMode);
    const popular = interleaveComicCards(popularBuckets, 20, category, statusFilter);
    if (latest.length === 0 && popular.length === 0 && !genreSlug && statusFilter === 'Semua') {
      throw new Error('Semua sumber komik tidak merespons. Periksa koneksi internet lalu coba lagi.');
    }

    data = {
      popular: popular.length > 0 ? popular : latest.slice(0, 12),
      latest,
      page: safePage,
      hasNextPage: safePage < 20 && latest.length >= 6,
      activeSources,
      failedSources,
      activeGenre: genreSlug || undefined,
      activeStatus: statusFilter,
      activeSort: sortMode
    };
  } else {
    const qs = new URLSearchParams({
      page: String(safePage),
      category,
      status: statusFilter,
      sort: sortMode
    });
    if (provParam) qs.set('provider', provParam);
    if (genreSlug) qs.set('genre', genreSlug);
    data = await fetchWebApiJson<ComicHomePayload>(`/api/comic/home?${qs.toString()}`);
  }

  if (data.latest.length > 0 || data.popular.length > 0) {
    setCached(cacheKey, data);
  }
  return data;
}

export async function searchComicCatalog(query: string, page = 1): Promise<ComicSearchPayload> {
  const cleanQ = query.trim().slice(0, 80);
  if (!cleanQ) {
    return { items: [], query: '', page: 1, hasNextPage: false, activeSources: [] };
  }
  const safePage = Math.max(1, Math.min(10, Math.floor(page)));
  const cacheKey = `comic:search:${cleanQ.toLowerCase()}:${safePage}`;
  const cached = getCached<ComicSearchPayload>(cacheKey);
  if (cached) return cached;

  let data: ComicSearchPayload;
  if (Capacitor.isNativePlatform()) {
    const encoded = encodeURIComponent(cleanQ);
    const [kindoRes, bkRes, komikuRes, directKomikuRes] = await Promise.allSettled([
      fetchNativeJson(`${COMIC_SANKA_BASE}/comic/komikindo/search/${encoded}`).then((j) => normalizeSankaKomikindoFeed(j)),
      fetchNativeJson(`${COMIC_SANKA_BASE}/comic/bacakomik/search/${encoded}`).then((j) => normalizeSankaBacakomikFeed(j)),
      fetchNativeJson(`${COMIC_SANKA_BASE}/comic/search?q=${encoded}`).then((j) => normalizeSankaKomikuFeed(j)),
      fetchNativeHtml(`${KOMIKU_API_BASE}/?post_type=manga&s=${encoded}`).then((f) => (f ? parseDirectKomikuListHtml(f.html) : []))
    ]);

    const buckets: ComicCardItem[][] = [];
    const activeSources: string[] = [];
    if (kindoRes.status === 'fulfilled' && kindoRes.value.length > 0) {
      activeSources.push('Komikindo');
      buckets.push(kindoRes.value);
    }
    if (bkRes.status === 'fulfilled' && bkRes.value.length > 0) {
      activeSources.push('Bacakomik');
      buckets.push(bkRes.value);
    }
    if (komikuRes.status === 'fulfilled' && komikuRes.value.length > 0) {
      activeSources.push('Komiku');
      buckets.push(komikuRes.value);
    } else if (directKomikuRes.status === 'fulfilled' && directKomikuRes.value.length > 0) {
      activeSources.push('Komiku Mirror');
      buckets.push(directKomikuRes.value);
    }

    data = {
      items: interleaveComicCards(buckets, 60),
      query: cleanQ,
      page: safePage,
      hasNextPage: false,
      activeSources
    };
  } else {
    data = await fetchWebApiJson<ComicSearchPayload>(
      `/api/comic/search?q=${encodeURIComponent(cleanQ)}&page=${safePage}`
    );
  }

  if (data.items.length > 0) {
    setCached(cacheKey, data);
  }
  return data;
}

export async function fetchComicSeriesDetail(
  slugInput: string,
  providerHint?: ComicProviderId,
  titleHint?: string
): Promise<ComicSeriesDetail> {
  const slug = normalizeComicSlug(slugInput);
  if (!slug) throw new Error('Slug komik tidak valid.');
  const cacheKey = `comic:series:${providerHint || 'auto'}:${slug}`;
  const cached = getCached<ComicSeriesDetail>(cacheKey);
  if (cached) return cached;

  let data: ComicSeriesDetail;
  if (Capacitor.isNativePlatform()) {
    const order: ComicProviderId[] = providerHint
      ? [
          providerHint,
          ...(['sanka-komikindo', 'sanka-bacakomik', 'sanka-komiku', 'direct-komiku'] as ComicProviderId[]).filter(
            (p) => p !== providerHint
          )
        ]
      : ['sanka-komikindo', 'sanka-bacakomik', 'sanka-komiku', 'direct-komiku'];

    let primary: ComicSeriesDetail | null = null;
    for (const prov of order) {
      const det = await fetchSeriesNativeFromProvider(prov, slug);
      if (det && det.chapters.length > 0) {
        primary = det;
        break;
      }
      if (!primary && det) primary = det;
    }

    if (!primary && titleHint) {
      const searchRes = await searchComicCatalog(titleHint, 1);
      const targetKey = normalizeTitleMatchKey(titleHint);
      const match = searchRes.items.find((c) => normalizeTitleMatchKey(c.title) === targetKey) || searchRes.items[0];
      if (match) {
        primary = await fetchSeriesNativeFromProvider(match.provider, match.slug);
      }
    }

    if (!primary) {
      throw new Error('Komik tidak ditemukan di seluruh sumber.');
    }

    const secondaries: ComicSeriesDetail[] = [];
    const altProvs = order.filter((p) => p !== primary!.provider && p !== 'direct-komiku').slice(0, 2);
    const res = await Promise.allSettled(
      altProvs.map(async (p) => {
        const d = await fetchSeriesNativeFromProvider(p, slug);
        if (d && d.chapters.length > 0) {
          const k1 = normalizeTitleMatchKey(primary!.title);
          const k2 = normalizeTitleMatchKey(d.title);
          if (k1 && k2 && (k1 === k2 || k1.includes(k2) || k2.includes(k1))) return d;
        }
        return null;
      })
    );
    for (const r of res) {
      if (r.status === 'fulfilled' && r.value) secondaries.push(r.value);
    }
    data = mergeComicSeriesDetails(primary, secondaries);
  } else {
    const qs = new URLSearchParams({ slug });
    if (providerHint) qs.set('provider', providerHint);
    if (titleHint) qs.set('title', titleHint);
    data = await fetchWebApiJson<ComicSeriesDetail>(`/api/comic/series?${qs.toString()}`);
  }

  setCached(cacheKey, data);
  return data;
}

export async function fetchComicChapter(params: {
  chapterSlug: string;
  providerHint?: ComicProviderId;
  seriesSlugHint?: string;
  seriesTitleHint?: string;
  chapterNumericHint?: number;
}): Promise<ComicChapterData> {
  const chSlug = normalizeComicSlug(params.chapterSlug);
  if (!chSlug) throw new Error('Slug chapter komik tidak valid.');
  const cacheKey = `comic:chapter:${params.providerHint || 'auto'}:${chSlug}`;
  const cached = getCached<ComicChapterData>(cacheKey);
  if (cached) return cached;

  let data: ComicChapterData;
  if (Capacitor.isNativePlatform()) {
    const order: ComicProviderId[] = params.providerHint
      ? [
          params.providerHint,
          ...(params.providerHint === 'sanka-komiku' ? (['direct-komiku'] as ComicProviderId[]) : []),
          ...(params.providerHint === 'sanka-bacakomik' ? (['direct-bacakomik'] as ComicProviderId[]) : []),
          ...(['sanka-komikindo', 'sanka-bacakomik', 'sanka-komiku', 'direct-komiku'] as ComicProviderId[]).filter(
            (p) => p !== params.providerHint
          )
        ]
      : ['sanka-komikindo', 'sanka-bacakomik', 'sanka-komiku', 'direct-komiku', 'direct-bacakomik'];

    let chData: ComicChapterData | null = null;
    for (const prov of order) {
      const cand = await fetchChapterNativeFromProvider(prov, chSlug);
      if (cand && cand.images.length > 0) {
        chData = cand;
        break;
      }
    }

    const chNum = params.chapterNumericHint || extractChapterNumeric('', chSlug);
    if (!chData && params.seriesTitleHint && chNum > 0) {
      const searchRes = await searchComicCatalog(params.seriesTitleHint, 1);
      const targetKey = normalizeTitleMatchKey(params.seriesTitleHint);
      for (const match of searchRes.items.slice(0, 3)) {
        if (normalizeTitleMatchKey(match.title) !== targetKey && searchRes.items[0] !== match) continue;
        const det = await fetchSeriesNativeFromProvider(match.provider, match.slug);
        const matchedCh = det?.chapters.find((c) => Math.abs(c.chapterNumeric - chNum) < 0.01);
        if (matchedCh) {
          const cand = await fetchChapterNativeFromProvider(matchedCh.provider, matchedCh.slug);
          if (cand && cand.images.length > 0) {
            chData = { ...cand, chapters: det!.chapters, coverUrl: cand.coverUrl || det!.coverUrl };
            break;
          }
        }
      }
    }

    if (!chData || chData.images.length === 0) {
      throw new Error('Halaman chapter belum tersedia di seluruh sumber.');
    }

    const effSeriesSlug = chData.seriesSlug || params.seriesSlugHint || '';
    if (effSeriesSlug && (chData.chapters.length === 0 || !chData.prevChapterSlug || !chData.nextChapterSlug)) {
      const det = await fetchSeriesNativeFromProvider(chData.provider, effSeriesSlug);
      if (det && det.chapters.length > 0) {
        const idx = det.chapters.findIndex(
          (c) => c.slug === chSlug || (chNum > 0 && Math.abs(c.chapterNumeric - chNum) < 0.01)
        );
        const nextLink = idx > 0 ? det.chapters[idx - 1] : undefined;
        const prevLink = idx >= 0 && idx + 1 < det.chapters.length ? det.chapters[idx + 1] : undefined;
        const mirrors: ComicChapterMirrorInfo[] = [
          {
            provider: chData.provider,
            sourceLabel: COMIC_PROVIDER_LABELS[chData.provider],
            chapterSlug: chData.chapterSlug,
            imageCount: chData.images.length
          }
        ];
        if (idx >= 0 && det.chapters[idx]?.alternateSources) {
          for (const alt of det.chapters[idx].alternateSources!) {
            mirrors.push({ provider: alt.provider, sourceLabel: alt.sourceLabel, chapterSlug: alt.slug, imageCount: 0 });
          }
        }
        chData = {
          ...chData,
          seriesSlug: det.slug,
          seriesTitle: chData.seriesTitle || det.title,
          coverUrl: chData.coverUrl || det.coverUrl,
          chapters: det.chapters,
          prevChapterSlug: chData.prevChapterSlug || prevLink?.slug || '',
          prevChapterProvider: chData.prevChapterProvider || prevLink?.provider,
          nextChapterSlug: chData.nextChapterSlug || nextLink?.slug || '',
          nextChapterProvider: chData.nextChapterProvider || nextLink?.provider,
          mirrors
        };
      }
    }
    data = chData;
  } else {
    const qs = new URLSearchParams({ slug: chSlug });
    if (params.providerHint) qs.set('provider', params.providerHint);
    if (params.seriesSlugHint) qs.set('seriesSlug', params.seriesSlugHint);
    if (params.seriesTitleHint) qs.set('seriesTitle', cleanComicTitle(params.seriesTitleHint));
    if (params.chapterNumericHint) qs.set('chNum', String(params.chapterNumericHint));
    data = await fetchWebApiJson<ComicChapterData>(`/api/comic/chapter?${qs.toString()}`);
  }

  setCached(cacheKey, data);
  return data;
}

// ==================== KOMIKKU LIBRARY, HISTORY & SETTINGS PERSISTENCE ====================

const LIBRARY_STORAGE_KEY = 'jst_readers_library_v1';
const HISTORY_STORAGE_KEY = 'jst_readers_history_v1';
const READ_CHAPTERS_STORAGE_KEY = 'jst_readers_read_chapters_v1';
const READER_SETTINGS_STORAGE_KEY = 'jst_readers_settings_v1';

export function buildComicSeriesKey(title: string, slug: string): string {
  return normalizeTitleMatchKey(title) || slug.toLowerCase();
}

export function getComicLibrary(): ComicLibraryEntry[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isComicInLibrary(title: string, slug: string): boolean {
  const key = buildComicSeriesKey(title, slug);
  return getComicLibrary().some((e) => e.key === key || e.slug === slug);
}

export function toggleComicLibrary(entry: Omit<ComicLibraryEntry, 'key' | 'addedAtMs'>): {
  saved: boolean;
  items: ComicLibraryEntry[];
} {
  const key = buildComicSeriesKey(entry.title, entry.slug);
  const current = getComicLibrary();
  const exists = current.some((e) => e.key === key || e.slug === entry.slug);
  let next: ComicLibraryEntry[];
  if (exists) {
    next = current.filter((e) => e.key !== key && e.slug !== entry.slug);
  } else {
    next = [
      {
        ...entry,
        key,
        addedAtMs: Date.now()
      },
      ...current
    ].slice(0, 120);
  }
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return { saved: !exists, items: next };
}

export function updateComicLibraryCategory(
  entryKey: string,
  category: Exclude<ComicLibraryCategory, 'Semua' | 'Manhwa' | 'Manga' | 'Manhua'>
): ComicLibraryEntry[] {
  const current = getComicLibrary();
  const next = current.map((e) => (e.key === entryKey ? { ...e, category } : e));
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getComicHistory(): ComicHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function removeComicHistoryEntry(entryKey: string): ComicHistoryEntry[] {
  const next = getComicHistory().filter((e) => e.key !== entryKey);
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearComicHistory(): ComicHistoryEntry[] {
  try {
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // ignore
  }
  return [];
}

export function clearComicClientCache(): void {
  clientCache.clear();
}

export function recordComicReadProgress(entry: Omit<ComicHistoryEntry, 'key' | 'updatedAtMs'>): ComicHistoryEntry[] {
  const key = buildComicSeriesKey(entry.seriesTitle, entry.seriesSlug);
  const current = getComicHistory().filter((e) => e.key !== key && e.seriesSlug !== entry.seriesSlug);
  const next: ComicHistoryEntry[] = [
    {
      ...entry,
      key,
      updatedAtMs: Date.now()
    },
    ...current
  ].slice(0, 80);

  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  markLocalChapterRead(entry.seriesSlug, entry.lastChapterSlug);
  return next;
}

export function getLocalReadChapterKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_CHAPTERS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markLocalChapterRead(seriesSlug: string, chapterSlug: string): void {
  if (!chapterSlug) return;
  try {
    const current = Array.from(getLocalReadChapterKeys());
    const chKey = `${seriesSlug}::${chapterSlug}`.toLowerCase();
    const slugOnly = chapterSlug.toLowerCase();
    if (!current.includes(chKey)) current.unshift(chKey);
    if (!current.includes(slugOnly)) current.unshift(slugOnly);
    localStorage.setItem(READ_CHAPTERS_STORAGE_KEY, JSON.stringify(current.slice(0, 600)));
  } catch {
    // ignore
  }
}

export const DEFAULT_COMIC_READER_SETTINGS: ComicReaderSettings = {
  mode: 'webtoon',
  widthPercent: 100,
  bgTone: 'amoled',
  showPageIndicator: true
};

export function getComicReaderSettings(): ComicReaderSettings {
  try {
    const raw = localStorage.getItem(READER_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_COMIC_READER_SETTINGS;
    const p = JSON.parse(raw);
    return {
      mode: p?.mode === 'paged-ltr' || p?.mode === 'paged-rtl' ? p.mode : 'webtoon',
      widthPercent:
        typeof p?.widthPercent === 'number' && p.widthPercent >= 50 && p.widthPercent <= 100
          ? p.widthPercent
          : 100,
      bgTone: p?.bgTone === 'dark' || p?.bgTone === 'sepia' ? p.bgTone : 'amoled',
      showPageIndicator: typeof p?.showPageIndicator === 'boolean' ? p.showPageIndicator : true
    };
  } catch {
    return DEFAULT_COMIC_READER_SETTINGS;
  }
}

export function saveComicReaderSettings(settings: ComicReaderSettings): void {
  try {
    localStorage.setItem(READER_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
