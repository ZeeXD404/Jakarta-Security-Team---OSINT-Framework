import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Clapperboard,
  Clock,
  Crown,
  Film,
  Flame,
  History,
  MessageSquare,
  Play,
  RefreshCw,
  Search,
  Send,
  Share2,
  Star,
  Trash2,
  Tv,
  Users
} from 'lucide-react';
import {
  fetchAnimeEpisodeWatch,
  fetchAnimeHome,
  fetchAnimeSeriesDetail,
  searchAnimeCatalog
} from '../../services/animeService';
import { buildAnichinPosterCandidates } from '../../shared/anichinParser';
import type {
  AnimeCardItem,
  AnimeHomePayload,
  AnimeMediaKind,
  AnimeProviderId,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData
} from '../../shared/anichinTypes';
import type {
  ChatGroupRecord,
  MediaCommentRecord,
  PublicProfile,
  WatchedEpisodeRecord
} from '../../services/communityService';
import {
  computeMediaThreadKey,
  deleteMediaComment,
  formatFriendlyError,
  postMediaComment,
  subscribeMediaComments
} from '../../services/communityService';
import { EXP_PER_ANIME_EPISODE } from '../../shared/cultivationSystem';
import { AnimePlayer } from './AnimePlayer';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

export interface StartNobarPayload {
  groupId: string;
  seriesSlug: string;
  seriesTitle: string;
  episodeSlug: string;
  episodeTitle: string;
  posterUrl: string;
  mirror: AnimeStreamMirror;
}

interface AnimeStreamingPanelProps {
  profile: PublicProfile;
  isMuted: boolean;
  isVerifiedAdmin?: boolean;
  isStaff?: boolean;
  canStartNobar: boolean;
  groups: ChatGroupRecord[];
  watchedEpisodes: WatchedEpisodeRecord[];
  watchedEpisodeKeys: Set<string>;
  onStartNobarInGroup: (payload: StartNobarPayload) => Promise<void>;
  onShareEpisodeToChat?: (summaryText: string) => Promise<void>;
  onExpGranted?: (exp: number, seriesTitle: string, episodeTitle: string) => void;
}

const AnimePosterThumb: React.FC<{ src: string; alt: string; className?: string }> = ({
  src,
  alt,
  className = ''
}) => {
  const candidates = useMemo(() => {
    const clean = String(src || '').trim();
    if (!clean) return [] as string[];
    const baseList = /anichin\.(moe|cafe|vip|team|blog)/i.test(clean)
      ? buildAnichinPosterCandidates(clean)
      : [clean];
    const isNative = Capacitor.isNativePlatform();
    const out: string[] = [];

    if (!isNative && clean.startsWith('http://')) {
      out.push(`/api/anime/image-proxy?url=${encodeURIComponent(clean)}`);
    }
    for (const c of baseList) {
      if (c && !out.includes(c)) out.push(c);
    }
    if (!isNative) {
      const proxyUrl = `/api/anime/image-proxy?url=${encodeURIComponent(clean)}`;
      if (!out.includes(proxyUrl)) out.push(proxyUrl);
    }
    return out;
  }, [src]);

  const [candIndex, setCandIndex] = useState(0);

  useEffect(() => {
    setCandIndex(0);
  }, [src]);

  const activeSrc = candidates[candIndex] || '';

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-2 bg-gradient-to-br from-[#2b2d31] to-[#111214] text-[#72767d] ${className}`}
      >
        <Film className="w-7 h-7 opacity-70 shrink-0" />
        {alt && (
          <span className="mt-1.5 text-[10px] text-center line-clamp-2 leading-tight text-[#949ba4]">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setCandIndex((prev) => prev + 1)}
      className={className}
    />
  );
};

function inferWatchMediaKind(
  watch: AnimeWatchData | null,
  series: AnimeSeriesDetail | null
): AnimeMediaKind {
  if (series && watch && series.slug === watch.seriesSlug && series.type) {
    return series.type;
  }
  const prov = watch?.provider || series?.provider || '';
  if (
    prov === 'rebahin-movie' ||
    prov === 'dutafilm-movie' ||
    prov === 'drakorcute-movie' ||
    prov === 'samehadaku-movie'
  ) {
    return 'Movie';
  }
  if (
    prov === 'drakorcute-drakor' ||
    prov === 'oppadrama-drakor' ||
    prov === 'dutafilm-drakor' ||
    prov === 'sohib21-drakor' ||
    prov === 'drakorindo-drakor'
  ) {
    return 'Drakor';
  }
  if (prov === 'themesia-donghua' || prov === 'sanka-donghua') {
    return 'Donghua';
  }
  return 'Anime';
}

function formatRemaining24h(expiresAtMs: number, nowMs: number): string {
  const diffMs = Math.max(0, expiresAtMs - nowMs);
  if (diffMs <= 60_000) return '< 1m lagi';
  const totalMin = Math.floor(diffMs / 60_000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs > 0) return `${hrs}j ${mins}m lagi`;
  return `${mins}m lagi`;
}

export const AnimeStreamingPanel: React.FC<AnimeStreamingPanelProps> = ({
  profile,
  isMuted,
  isVerifiedAdmin = false,
  isStaff = false,
  canStartNobar,
  groups,
  watchedEpisodes,
  watchedEpisodeKeys,
  onStartNobarInGroup,
  onShareEpisodeToChat,
  onExpGranted
}) => {
  const [subView, setSubView] = useState<'browse' | 'series' | 'watch'>('browse');
  const [browseTab, setBrowseTab] = useState<'home' | 'search' | 'history'>('home');
  const [kindFilter, setKindFilter] = useState<'Semua' | AnimeMediaKind>('Semua');

  const [homeData, setHomeData] = useState<AnimeHomePayload | null>(null);
  const [homePage, setHomePage] = useState(1);
  const [loadingHome, setLoadingHome] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<AnimeCardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');

  const [activeSeries, setActiveSeries] = useState<AnimeSeriesDetail | null>(null);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [epSortAsc, setEpSortAsc] = useState(false);

  const [activeWatch, setActiveWatch] = useState<AnimeWatchData | null>(null);
  const [activeMirrorIndex, setActiveMirrorIndex] = useState(0);
  const [loadingWatch, setLoadingWatch] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // 24-hour auto-expiring viewer comments state
  const [mediaThreadKey, setMediaThreadKey] = useState('');
  const [comments, setComments] = useState<MediaCommentRecord[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [commentNowMs, setCommentNowMs] = useState(() => Date.now());

  // Nobar group picker modal
  const [showNobarModal, setShowNobarModal] = useState(false);
  const [startingNobarGroupId, setStartingNobarGroupId] = useState<string | null>(null);
  const [sharingToChat, setSharingToChat] = useState(false);

  const loadHome = async (page = 1, categoryOverride?: 'Semua' | AnimeMediaKind) => {
    const activeCat = categoryOverride ?? kindFilter;
    setLoadingHome(true);
    setErrorMsg(null);
    try {
      const data = await fetchAnimeHome(page, activeCat);
      setHomeData(data);
      setHomePage(page);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat katalog streaming Sub Indo.'));
    } finally {
      setLoadingHome(false);
    }
  };

  useEffect(() => {
    void loadHome(1, 'Semua');
  }, []);

  // Compute deterministic thread key & subscribe to 24-hour viewer comments
  useEffect(() => {
    if (subView !== 'watch' || !activeWatch?.episodeSlug) {
      setMediaThreadKey('');
      setComments([]);
      return;
    }
    let cancelled = false;
    setCommentError(null);
    void computeMediaThreadKey(
      activeWatch.seriesSlug || activeSeries?.slug || activeWatch.episodeSlug,
      activeWatch.episodeSlug
    ).then((key) => {
      if (!cancelled) setMediaThreadKey(key);
    });
    return () => {
      cancelled = true;
    };
  }, [subView, activeWatch?.seriesSlug, activeWatch?.episodeSlug, activeSeries?.slug]);

  useEffect(() => {
    if (!mediaThreadKey) return;
    const unsub = subscribeMediaComments(
      mediaThreadKey,
      (list) => {
        setComments(list);
      },
      (errText) => {
        setCommentError(errText);
      }
    );
    return () => unsub();
  }, [mediaThreadKey]);

  // Live 15s tick to expire comments cleanly after 24h in UI
  useEffect(() => {
    if (subView !== 'watch') return;
    const timer = window.setInterval(() => {
      setCommentNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [subView]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setBrowseTab('search');
    setSearching(true);
    setErrorMsg(null);
    try {
      const res = await searchAnimeCatalog(q, 1);
      setSearchResults(res.items);
      setLastSearchedQuery(q);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Pencarian gagal dijalankan.'));
    } finally {
      setSearching(false);
    }
  };

  const handleOpenSeries = async (slug: string, providerHint?: AnimeProviderId) => {
    if (!slug) return;
    setLoadingSeries(true);
    setErrorMsg(null);
    setSubView('series');
    try {
      const detail = await fetchAnimeSeriesDetail(slug, providerHint);
      setActiveSeries(detail);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal membuka detail seri.'));
      setSubView('browse');
    } finally {
      setLoadingSeries(false);
    }
  };

  const handleOpenEpisode = async (
    episodeSlug: string,
    fallbackSeriesSlug?: string,
    providerHint?: AnimeProviderId
  ) => {
    if (!episodeSlug) return;
    setLoadingWatch(true);
    setErrorMsg(null);
    setSubView('watch');
    setActiveMirrorIndex(0);
    try {
      const watchData = await fetchAnimeEpisodeWatch(episodeSlug, providerHint);
      if (!watchData.seriesSlug && fallbackSeriesSlug) {
        watchData.seriesSlug = fallbackSeriesSlug;
      }
      if (!watchData.provider && providerHint) {
        watchData.provider = providerHint;
      }
      const bestDirectIdx = watchData.mirrors.findIndex((m) => m.streamKind !== 'iframe');
      setActiveMirrorIndex(bestDirectIdx >= 0 ? bestDirectIdx : 0);
      setActiveWatch(watchData);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat pemutar episode.'));
    } finally {
      setLoadingWatch(false);
    }
  };

  const filterCard = (item: AnimeCardItem) => {
    if (kindFilter === 'Semua') return true;
    return item.type === kindFilter;
  };

  const filteredPopular = useMemo(
    () => (homeData?.popular || []).filter(filterCard),
    [homeData, kindFilter]
  );

  const filteredLatest = useMemo(
    () => (homeData?.latest || []).filter(filterCard),
    [homeData, kindFilter]
  );

  const displayedEpisodes = useMemo(() => {
    const eps = activeSeries?.episodes || [];
    return epSortAsc ? [...eps].reverse() : eps;
  }, [activeSeries, epSortAsc]);

  const { inferredPrevSlug, inferredNextSlug } = useMemo(() => {
    if (!activeWatch) return { inferredPrevSlug: '', inferredNextSlug: '' };
    if (activeWatch.prevEpisodeSlug || activeWatch.nextEpisodeSlug) {
      return {
        inferredPrevSlug: activeWatch.prevEpisodeSlug,
        inferredNextSlug: activeWatch.nextEpisodeSlug
      };
    }
    const list = activeWatch.episodes.length > 0 ? activeWatch.episodes : activeSeries?.episodes || [];
    const idx = list.findIndex((e) => e.slug === activeWatch.episodeSlug);
    if (idx < 0 || list.length <= 1) return { inferredPrevSlug: '', inferredNextSlug: '' };
    const firstNum = parseFloat(list[0].episodeNumber) || 0;
    const lastNum = parseFloat(list[list.length - 1].episodeNumber) || 0;
    const descOrder = firstNum > lastNum;
    const prevIdx = descOrder ? idx + 1 : idx - 1;
    const nextIdx = descOrder ? idx - 1 : idx + 1;
    return {
      inferredPrevSlug: prevIdx >= 0 && prevIdx < list.length ? list[prevIdx].slug : '',
      inferredNextSlug: nextIdx >= 0 && nextIdx < list.length ? list[nextIdx].slug : ''
    };
  }, [activeWatch, activeSeries]);

  const handleLaunchNobar = async (groupId: string) => {
    if (!canStartNobar) {
      setErrorMsg('Hanya Moderator atau Admin yang dapat memulai Nobar.');
      return;
    }
    if (!activeWatch) return;
    const mirror = activeWatch.mirrors[activeMirrorIndex] || activeWatch.mirrors[0];
    if (!mirror) {
      setErrorMsg('Belum ada mirror video untuk episode ini.');
      return;
    }
    setStartingNobarGroupId(groupId);
    setErrorMsg(null);
    try {
      await onStartNobarInGroup({
        groupId,
        seriesSlug: activeWatch.seriesSlug || activeSeries?.slug || activeWatch.episodeSlug,
        seriesTitle: activeWatch.seriesTitle || activeSeries?.title || 'Anime / Donghua',
        episodeSlug: activeWatch.episodeSlug,
        episodeTitle: activeWatch.episodeTitle,
        posterUrl: activeWatch.posterUrl || activeSeries?.posterUrl || '',
        mirror
      });
      setShowNobarModal(false);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memulai ruang Nobar di grup ini.'));
    } finally {
      setStartingNobarGroupId(null);
    }
  };

  const handleShareEpisode = async () => {
    if (!activeWatch || !onShareEpisodeToChat) return;
    setSharingToChat(true);
    try {
      const msg = `[Streaming JST] Lagi nonton ${activeWatch.seriesTitle || ''} — ${activeWatch.episodeTitle} (${activeWatch.mirrors[activeMirrorIndex]?.resolution || 'HD'}). Yuk gabung Nobar!`;
      await onShareEpisodeToChat(msg);
      setStatusBanner('Tautan tontonan dibagikan ke ruang obrolan.');
      window.setTimeout(() => setStatusBanner(null), 3500);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal membagikan ke obrolan.'));
    } finally {
      setSharingToChat(false);
    }
  };

  const visibleComments = useMemo(
    () => comments.filter((c) => c.expiresAtMs > commentNowMs),
    [comments, commentNowMs]
  );

  const handleSubmitMediaComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWatch || !mediaThreadKey || isMuted || postingComment) return;
    const txt = commentInput.trim();
    if (!txt) return;

    setPostingComment(true);
    setCommentError(null);
    try {
      await postMediaComment({
        mediaKey: mediaThreadKey,
        seriesSlug: activeWatch.seriesSlug || activeSeries?.slug || activeWatch.episodeSlug,
        episodeSlug: activeWatch.episodeSlug,
        mediaTitle: activeWatch.seriesTitle || activeWatch.episodeTitle,
        mediaKind: inferWatchMediaKind(activeWatch, activeSeries),
        profile,
        isVerifiedAdmin,
        text: txt
      });
      setCommentInput('');
    } catch (err) {
      setCommentError(formatFriendlyError(err, 'Gagal mengirim komentar.'));
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteMediaComment = async (commentId: string) => {
    if (!mediaThreadKey) return;
    try {
      await deleteMediaComment(mediaThreadKey, commentId);
    } catch (err) {
      setCommentError(formatFriendlyError(err, 'Gagal menghapus komentar.'));
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#313338] text-[#f2f3f5] overflow-y-auto p-3 sm:p-5 space-y-4">
      {/* Top Header Strip */}
      <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {subView !== 'browse' ? (
            <button
              type="button"
              onClick={() => {
                if (subView === 'watch' && activeSeries) {
                  setSubView('series');
                } else {
                  setSubView('browse');
                }
              }}
              className="min-h-[40px] min-w-[40px] rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-[#dbdee1] flex items-center justify-center shrink-0 transition"
              title="Kembali"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-[#5865f2]/20 border border-[#5865f2]/40 text-[#8ea1e1] flex items-center justify-center shrink-0">
              <Tv className="w-5 h-5" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {subView === 'watch' && activeWatch
                  ? activeWatch.episodeTitle
                  : subView === 'series' && activeSeries
                    ? activeSeries.title
                    : 'Streaming Anime, Donghua, Movie & Drakor'}
              </h2>
              <span className="text-[11px] font-semibold text-amber-300 tabular-nums">
                +{EXP_PER_ANIME_EPISODE} EXP / Episode
              </span>
            </div>
            <p className="text-[11px] text-[#949ba4] truncate">
              Tonton Sub Indo bebas iklan popup, tinggalkan komentar 24 jam, atau Nobar di Grup.
            </p>
          </div>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-[#949ba4] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari Anime, Donghua, Movie, Drakor..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[#111214] border border-[#2b2d31] focus:border-[#5865f2] text-xs text-white placeholder-[#72767d] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchInput.trim()}
            className="min-h-[40px] px-3.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white text-xs font-semibold transition shrink-0"
          >
            {searching ? '...' : 'Cari'}
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-200 hover:text-white underline text-[11px]"
          >
            Tutup
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 px-4 py-2.5 text-xs text-emerald-200">
          {statusBanner}
        </div>
      )}

      {/* VIEW 1: BROWSE CATALOG / SEARCH / HISTORY */}
      {subView === 'browse' && (
        <div className="space-y-4">
          {/* Browse Sub-Tabs & Kind Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-[#1e1f22] p-1 rounded-xl border border-[#2b2d31]">
              <button
                type="button"
                onClick={() => setBrowseTab('home')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  browseTab === 'home' ? 'bg-[#5865f2] text-white' : 'text-[#b5bac1] hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Terbaru & Populer</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowseTab('search')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  browseTab === 'search' ? 'bg-[#5865f2] text-white' : 'text-[#b5bac1] hover:text-white'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Hasil Cari</span>
              </button>
              <button
                type="button"
                onClick={() => setBrowseTab('history')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                  browseTab === 'history' ? 'bg-[#5865f2] text-white' : 'text-[#b5bac1] hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Riwayat ({watchedEpisodes.length})</span>
              </button>
            </div>

            {browseTab !== 'history' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(['Semua', 'Donghua', 'Anime', 'Movie', 'Drakor'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setKindFilter(k);
                      if (browseTab === 'home') {
                        void loadHome(1, k);
                      }
                    }}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium border transition ${
                      kindFilter === k
                        ? 'bg-[#5865f2]/20 border-[#5865f2] text-white'
                        : 'bg-[#1e1f22] border-[#2b2d31] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    {k}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadHome(homePage, kindFilter)}
                  disabled={loadingHome}
                  className="min-h-[34px] min-w-[34px] rounded-lg bg-[#1e1f22] border border-[#2b2d31] text-[#b5bac1] hover:text-white flex items-center justify-center transition"
                  title="Muat ulang katalog"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingHome ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}
          </div>

          {/* Browse Home Content */}
          {browseTab === 'home' && (
            <div className="space-y-5">
              {loadingHome && !homeData ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] aspect-[3/4] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <>
                  {homeData?.activeSources && homeData.activeSources.length > 0 && (
                    <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#949ba4]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#dbdee1]">Sumber Aktif:</span>
                        {homeData.activeSources.map((src) => (
                          <span
                            key={src}
                            className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-emerald-300 font-medium"
                          >
                            {src}
                          </span>
                        ))}
                      </div>
                      {homeData.failedSources && homeData.failedSources.length > 0 && (
                        <span className="text-[10px] text-amber-300/80">
                          Dialihkan dari: {homeData.failedSources.join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {filteredPopular.length > 0 && (
                    <section className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#949ba4] flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-amber-400" />
                        <span>Populer Hari Ini</span>
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {filteredPopular.slice(0, 10).map((item) => (
                          <button
                            key={`${item.provider || 'p'}:${item.slug}`}
                            type="button"
                            onClick={() => void handleOpenSeries(item.seriesSlug || item.slug, item.provider)}
                            className="group text-left rounded-xl bg-[#1e1f22] border border-[#2b2d31] hover:border-[#5865f2] overflow-hidden flex flex-col transition"
                          >
                            <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#111214]">
                              <AnimePosterThumb
                                src={item.posterUrl}
                                alt={item.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                              />
                              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent" />
                              <span className="absolute top-2 left-2 rounded bg-[#5865f2] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {item.type}
                              </span>
                              {item.sourceLabel && (
                                <span className="absolute top-2 right-2 rounded bg-black/75 border border-white/10 px-1.5 py-0.5 text-[9px] font-medium text-[#dbdee1]">
                                  {item.sourceLabel}
                                </span>
                              )}
                              <span className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-amber-300 truncate">
                                {item.episode}
                              </span>
                            </div>
                            <div className="p-2.5">
                              <div className="text-xs font-semibold text-[#f2f3f5] line-clamp-2 leading-snug">
                                {item.title}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#949ba4] flex items-center gap-1.5">
                        <Clapperboard className="w-3.5 h-3.5 text-[#5865f2]" />
                        <span>Rilis Terbaru</span>
                      </h3>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={homePage <= 1 || loadingHome}
                          onClick={() => void loadHome(homePage - 1)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-[#1e1f22] border border-[#2b2d31] disabled:opacity-40 text-xs text-[#dbdee1]"
                        >
                          Prev
                        </button>
                        <span className="text-xs text-[#949ba4] tabular-nums px-1">Hal. {homePage}</span>
                        <button
                          type="button"
                          disabled={!homeData?.hasNextPage || loadingHome}
                          onClick={() => void loadHome(homePage + 1)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-[#1e1f22] border border-[#2b2d31] disabled:opacity-40 text-xs text-[#dbdee1]"
                        >
                          Next
                        </button>
                      </div>
                    </div>

                    {filteredLatest.length === 0 ? (
                      <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-6 text-center space-y-2.5">
                        <p className="text-xs text-[#949ba4]">
                          Belum ada judul pada kategori ini. Coba filter &ldquo;Semua&rdquo;, pencarian, atau muat ulang sumber cadangan.
                        </p>
                        <button
                          type="button"
                          onClick={() => void loadHome(homePage)}
                          disabled={loadingHome}
                          className="min-h-[36px] px-3.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${loadingHome ? 'animate-spin' : ''}`} />
                          <span>Muat Ulang Katalog</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                        {filteredLatest.map((item) => (
                          <button
                            key={`${item.provider || 'l'}:${item.slug}`}
                            type="button"
                            onClick={() => void handleOpenSeries(item.seriesSlug || item.slug, item.provider)}
                            className="group text-left rounded-xl bg-[#1e1f22] border border-[#2b2d31] hover:border-[#5865f2] overflow-hidden flex flex-col transition"
                          >
                            <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#111214]">
                              <AnimePosterThumb
                                src={item.posterUrl}
                                alt={item.title}
                                className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                              />
                              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent" />
                              <span className="absolute top-2 left-2 rounded bg-black/75 border border-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#dbdee1]">
                                {item.type}
                              </span>
                              {item.sourceLabel && (
                                <span className="absolute top-2 right-2 rounded bg-black/75 border border-white/10 px-1.5 py-0.5 text-[9px] font-medium text-[#b5bac1]">
                                  {item.sourceLabel}
                                </span>
                              )}
                              <span className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-emerald-300 truncate">
                                {item.episode}
                              </span>
                            </div>
                            <div className="p-2.5">
                              <div className="text-xs font-semibold text-[#f2f3f5] line-clamp-2 leading-snug">
                                {item.title}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* Browse Search Tab */}
          {browseTab === 'search' && (
            <div className="space-y-3">
              {searching ? (
                <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-8 text-center text-xs text-[#b5bac1]">
                  Mencari &ldquo;{searchInput}&rdquo; di seluruh sumber Anime, Donghua, Movie &amp; Drakor...
                </div>
              ) : searchResults.filter(filterCard).length === 0 ? (
                <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-8 text-center text-xs text-[#949ba4]">
                  {lastSearchedQuery
                    ? `Tidak ditemukan hasil untuk "${lastSearchedQuery}".`
                    : 'Ketik judul anime, donghua, movie, atau drakor pada kolom pencarian di atas.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {searchResults.filter(filterCard).map((item) => (
                    <button
                      key={`${item.provider || 's'}:${item.slug}`}
                      type="button"
                      onClick={() => void handleOpenSeries(item.seriesSlug || item.slug, item.provider)}
                      className="group text-left rounded-xl bg-[#1e1f22] border border-[#2b2d31] hover:border-[#5865f2] overflow-hidden flex flex-col transition"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#111214]">
                        <AnimePosterThumb
                          src={item.posterUrl}
                          alt={item.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent" />
                        <span className="absolute top-2 left-2 rounded bg-[#5865f2] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {item.type}
                        </span>
                        {item.sourceLabel && (
                          <span className="absolute top-2 right-2 rounded bg-black/75 border border-white/10 px-1.5 py-0.5 text-[9px] font-medium text-[#dbdee1]">
                            {item.sourceLabel}
                          </span>
                        )}
                        <span className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-amber-300 truncate">
                          {item.episode}
                        </span>
                      </div>
                      <div className="p-2.5">
                        <div className="text-xs font-semibold text-[#f2f3f5] line-clamp-2 leading-snug">
                          {item.title}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Browse Watched EXP History Tab */}
          {browseTab === 'history' && (
            <div className="space-y-2.5">
              {watchedEpisodes.length === 0 ? (
                <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-8 text-center space-y-1.5">
                  <Award className="w-7 h-7 text-amber-400 mx-auto opacity-80" />
                  <p className="text-xs font-semibold text-[#f2f3f5]">Belum ada episode yang diselesaikan.</p>
                  <p className="text-[11px] text-[#949ba4]">
                    Setiap menonton 1 episode hingga benar-benar selesai, kamu otomatis memperoleh +{EXP_PER_ANIME_EPISODE} EXP Kultivasi.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {watchedEpisodes.map((rec) => (
                    <div
                      key={rec.episodeKey}
                      className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{rec.seriesTitle}</div>
                          <div className="text-[11px] text-[#949ba4] truncate">{rec.episodeLabel}</div>
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-amber-300 tabular-nums">
                        +{rec.expGranted} EXP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: SERIES DETAIL & EPISODE DIRECTORY */}
      {subView === 'series' && (
        <div className="space-y-4">
          {loadingSeries || !activeSeries ? (
            <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-8 text-center text-xs text-[#b5bac1]">
              Memuat detail seri & daftar episode...
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-4 flex flex-col sm:flex-row gap-4">
                <div className="w-36 sm:w-44 shrink-0 mx-auto sm:mx-0">
                  <div className="aspect-[3/4] rounded-lg overflow-hidden bg-[#111214] border border-[#2b2d31]">
                    <AnimePosterThumb
                      src={activeSeries.posterUrl}
                      alt={activeSeries.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <div className="flex-1 min-w-0 space-y-3">
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white">{activeSeries.title}</h3>
                    {activeSeries.altTitle && (
                      <p className="text-xs text-[#949ba4] mt-0.5">{activeSeries.altTitle}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#b5bac1]">
                    <span>Tipe: <strong className="text-white">{activeSeries.type}</strong></span>
                    <span>Status: <strong className="text-emerald-300">{activeSeries.status}</strong></span>
                    {activeSeries.studio && <span>Studio: <strong className="text-white">{activeSeries.studio}</strong></span>}
                    {activeSeries.rating && (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                        <Star className="w-3.5 h-3.5 fill-amber-300" />
                        {activeSeries.rating}
                      </span>
                    )}
                  </div>

                  {activeSeries.genres.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeSeries.genres.map((g) => (
                        <span
                          key={g}
                          className="rounded-md bg-[#2b2d31] px-2 py-0.5 text-[11px] text-[#dbdee1]"
                        >
                          {g}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-xs text-[#b5bac1] leading-relaxed">{activeSeries.synopsis}</p>

                  {activeSeries.episodes.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void handleOpenEpisode(
                            activeSeries.episodes[0].slug,
                            activeSeries.slug,
                            activeSeries.episodes[0].provider || activeSeries.provider
                          )
                        }
                        className="min-h-[40px] px-4 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Play className="w-4 h-4" />
                        <span>Tonton Terbaru ({activeSeries.episodes[0].episodeNumber})</span>
                      </button>
                      {activeSeries.episodes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const firstEp = activeSeries.episodes[activeSeries.episodes.length - 1];
                            void handleOpenEpisode(
                              firstEp.slug,
                              activeSeries.slug,
                              firstEp.provider || activeSeries.provider
                            );
                          }}
                          className="min-h-[40px] px-4 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-[#f2f3f5] text-xs font-semibold transition"
                        >
                          Mulai dari Awal ({activeSeries.episodes[activeSeries.episodes.length - 1].episodeNumber})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#949ba4]">
                    Daftar Episode ({activeSeries.episodes.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setEpSortAsc((s) => !s)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-[11px] font-medium text-[#dbdee1]"
                  >
                    Urutkan: {epSortAsc ? 'Terlama → Terbaru' : 'Terbaru → Terlama'}
                  </button>
                </div>

                {displayedEpisodes.length === 0 ? (
                  <p className="text-xs text-[#949ba4]">Daftar episode belum tersedia.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-96 overflow-y-auto pr-1">
                    {displayedEpisodes.map((ep) => (
                      <button
                        key={ep.slug}
                        type="button"
                        onClick={() =>
                          void handleOpenEpisode(ep.slug, activeSeries.slug, ep.provider || activeSeries.provider)
                        }
                        className="min-h-[44px] rounded-lg bg-[#2b2d31] hover:bg-[#383a40] border border-transparent hover:border-[#5865f2] px-3 py-2 text-left flex items-center justify-between gap-2 transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">
                            Episode {ep.episodeNumber}
                          </div>
                          {ep.releaseDate && (
                            <div className="text-[10px] text-[#949ba4]">{ep.releaseDate}</div>
                          )}
                        </div>
                        <Play className="w-3.5 h-3.5 text-[#5865f2] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* VIEW 3: WATCH PLAYER + NOBAR LAUNCHER */}
      {subView === 'watch' && (
        <div className="space-y-4">
          {loadingWatch || !activeWatch ? (
            <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-10 text-center text-xs text-[#b5bac1]">
              Memuat aliran video & mirror resolusi...
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeWatch.seriesSlug) void handleOpenSeries(activeWatch.seriesSlug, activeWatch.provider);
                    }}
                    className="text-xs font-semibold text-[#8ea1e1] hover:underline truncate"
                  >
                    {activeWatch.seriesTitle || 'Lihat Detail Seri'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onShareEpisodeToChat && (
                    <button
                      type="button"
                      disabled={sharingToChat || isMuted}
                      onClick={() => void handleShareEpisode()}
                      className="min-h-[38px] px-3 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-45 text-[#dbdee1] text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Bagikan ke Chat</span>
                    </button>
                  )}

                  {canStartNobar && (
                    <button
                      type="button"
                      disabled={isMuted}
                      onClick={() => setShowNobarModal(true)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Nobar di Grup</span>
                    </button>
                  )}
                </div>
              </div>

              <AnimePlayer
                seriesSlug={activeWatch.seriesSlug || activeSeries?.slug || activeWatch.episodeSlug}
                seriesTitle={activeWatch.seriesTitle || activeSeries?.title || 'Anime / Donghua'}
                episodeSlug={activeWatch.episodeSlug}
                episodeTitle={activeWatch.episodeTitle}
                posterUrl={activeWatch.posterUrl || activeSeries?.posterUrl || ''}
                mirrors={activeWatch.mirrors}
                activeMirrorIndex={activeMirrorIndex}
                onSelectMirrorIndex={setActiveMirrorIndex}
                watchedEpisodeKeys={watchedEpisodeKeys}
                currentUserUid={profile.uid}
                isMuted={isMuted}
                onExpGranted={onExpGranted}
                hasPrev={Boolean(inferredPrevSlug)}
                hasNext={Boolean(inferredNextSlug)}
                onPrevEpisode={() => {
                  if (inferredPrevSlug) {
                    void handleOpenEpisode(
                      inferredPrevSlug,
                      activeWatch.seriesSlug,
                      activeWatch.provider || activeSeries?.provider
                    );
                  }
                }}
                onNextEpisode={() => {
                  if (inferredNextSlug) {
                    void handleOpenEpisode(
                      inferredNextSlug,
                      activeWatch.seriesSlug,
                      activeWatch.provider || activeSeries?.provider
                    );
                  }
                }}
              />

              {/* Quick Episode Switcher on Watch Page */}
              {(activeWatch.episodes.length > 0 || (activeSeries && activeSeries.episodes.length > 0)) && (
                <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3.5 space-y-2.5">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#949ba4]">
                    Pilih Episode Lain
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-60 overflow-y-auto pr-1">
                    {(activeWatch.episodes.length > 0 ? activeWatch.episodes : activeSeries?.episodes || []).map((ep) => {
                      const active = ep.slug === activeWatch.episodeSlug;
                      return (
                        <button
                          key={ep.slug}
                          type="button"
                          onClick={() =>
                            void handleOpenEpisode(
                              ep.slug,
                              activeWatch.seriesSlug,
                              ep.provider || activeWatch.provider || activeSeries?.provider
                            )
                          }
                          className={`min-h-[40px] px-2.5 rounded-lg text-xs font-semibold truncate border transition ${
                            active
                              ? 'bg-[#5865f2] border-[#5865f2] text-white'
                              : 'bg-[#2b2d31] border-transparent text-[#dbdee1] hover:border-[#5865f2]/60'
                          }`}
                        >
                          Eps {ep.episodeNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 24-Hour Auto-Expiring Viewer Comments Section */}
              <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="w-4 h-4 text-[#5865f2] shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold text-white">
                      Komentar Penonton ({visibleComments.length})
                    </h4>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    <Clock className="w-3 h-3" />
                    <span>Terhapus otomatis setelah 24 jam</span>
                  </span>
                </div>

                {commentError && (
                  <div className="rounded-lg bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-200">
                    {commentError}
                  </div>
                )}

                {isMuted ? (
                  <div className="rounded-lg bg-amber-500/15 border border-amber-500/35 px-3 py-2 text-xs text-amber-200">
                    Akun Anda sedang di-mute sehingga komentar sementara dinonaktifkan.
                  </div>
                ) : (
                  <form onSubmit={handleSubmitMediaComment} className="space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        maxLength={600}
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder={`Tulis komentar untuk ${activeWatch.episodeTitle}...`}
                        className="flex-1 min-h-[40px] px-3 rounded-lg bg-[#111214] border border-[#2b2d31] focus:border-[#5865f2] text-xs text-white placeholder-[#72767d] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={postingComment || !commentInput.trim() || !mediaThreadKey}
                        className="min-h-[40px] px-4 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{postingComment ? 'Mengirim...' : 'Kirim'}</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#72767d]">
                      <span>Semua penonton Anime, Donghua, Movie &amp; Drakor dapat berdiskusi di sini.</span>
                      <span className="tabular-nums">{commentInput.length}/600</span>
                    </div>
                  </form>
                )}

                {visibleComments.length === 0 ? (
                  <div className="rounded-lg bg-[#111214]/70 border border-[#2b2d31] p-4 text-center text-xs text-[#949ba4]">
                    Belum ada komentar aktif. Komentar baru akan tampil di sini dan otomatis terhapus dalam 24 jam.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {visibleComments.map((c) => {
                      const canDelete = c.uid === profile.uid || isStaff;
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl bg-[#111214]/85 border border-[#2b2d31] p-3 flex items-start gap-2.5"
                        >
                          <LuxuryAvatarFrame
                            avatarUrl={c.avatarUrl}
                            username={c.username}
                            frameId={c.equippedFrame}
                            size="xs"
                            isDaoSovereign={c.isDaoSovereign}
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <span
                                  className={`text-xs font-bold truncate ${
                                    c.isDaoSovereign ? 'text-amber-400' : 'text-white'
                                  }`}
                                >
                                  {c.username}
                                </span>
                                {c.isDaoSovereign && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                                <span className="text-[10px] text-[#949ba4] tabular-nums">
                                  Lv. {c.isDaoSovereign ? 99999 : c.level} · {c.realmName}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className="text-[10px] text-amber-300/80 font-mono tabular-nums inline-flex items-center gap-1"
                                  title="Sisa waktu sebelum komentar terhapus otomatis"
                                >
                                  <Clock className="w-3 h-3" />
                                  {formatRemaining24h(c.expiresAtMs, commentNowMs)}
                                </span>
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteMediaComment(c.id)}
                                    className="p-1 rounded text-[#949ba4] hover:text-rose-400 hover:bg-rose-500/10 transition"
                                    title="Hapus komentar"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-[#dbdee1] whitespace-pre-wrap break-words leading-relaxed">
                              {c.text}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* NOBAR GROUP PICKER MODAL (Strictly Moderator & Admin) */}
      {canStartNobar && showNobarModal && activeWatch && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#1e1f22] border border-[#2b2d31] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Mulai Nobar di Grup</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowNobarModal(false)}
                className="text-xs text-[#949ba4] hover:text-white"
              >
                Tutup
              </button>
            </div>
            <p className="text-xs text-[#b5bac1]">
              Pilih grup untuk menyiarkan <strong className="text-white">{activeWatch.episodeTitle}</strong> secara sinkron bersama anggota lain.
            </p>

            {groups.length === 0 ? (
              <div className="rounded-xl bg-[#111214] border border-[#2b2d31] p-4 text-xs text-[#949ba4] text-center">
                Belum ada grup yang tersedia. Buat grup baru atau gabung grup di sidebar terlebih dahulu.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {groups.map((grp) => (
                  <button
                    key={grp.id}
                    type="button"
                    disabled={startingNobarGroupId !== null}
                    onClick={() => void handleLaunchNobar(grp.id)}
                    className="w-full min-h-[48px] rounded-xl bg-[#2b2d31] hover:bg-[#383a40] border border-[#3f4147] px-3 py-2 flex items-center justify-between gap-3 text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{grp.name}</div>
                      <div className="text-[11px] text-[#949ba4] tabular-nums">
                        {grp.memberCount} anggota · {grp.visibility === 'private' ? 'Privat' : 'Publik'}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-emerald-400">
                      {startingNobarGroupId === grp.id ? 'Membuka...' : 'Mulai Nobar'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
