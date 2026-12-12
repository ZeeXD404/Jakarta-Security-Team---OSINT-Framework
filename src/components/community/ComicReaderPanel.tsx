import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Award,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  History,
  Layers,
  Library,
  RefreshCw,
  Search,
  Server,
  Share2,
  Sparkles,
  Star,
  Users
} from 'lucide-react';
import type {
  ComicCardItem,
  ComicChapterLink,
  ComicHistoryEntry,
  ComicHomePayload,
  ComicKindFilter,
  ComicLibraryEntry,
  ComicProviderId,
  ComicSeriesDetail,
  ComicChapterData
} from '../../shared/comicTypes';
import type {
  ChatGroupRecord,
  PublicProfile,
  WatchedEpisodeRecord
} from '../../services/communityService';
import { formatFriendlyError } from '../../services/communityService';
import {
  buildComicSeriesKey,
  fetchComicChapter,
  fetchComicHome,
  fetchComicSeriesDetail,
  getComicHistory,
  getComicLibrary,
  getLocalReadChapterKeys,
  isComicInLibrary,
  recordComicReadProgress,
  searchComicCatalog,
  toggleComicLibrary
} from '../../services/comicService';
import { ComicChapterReader } from './ComicChapterReader';
import { ComicResilientImage, JstReadersLogo, JstReadersSplashScreen } from './ComicSharedUi';

export interface StartReadingPartyPayload {
  groupId: string;
  seriesSlug: string;
  seriesTitle: string;
  chapterSlug: string;
  chapterTitle: string;
  coverUrl: string;
  provider: ComicProviderId;
}

interface ComicReaderPanelProps {
  profile: PublicProfile;
  isMuted: boolean;
  isVerifiedAdmin?: boolean;
  isStaff?: boolean;
  canStartParty: boolean;
  groups: ChatGroupRecord[];
  watchedEpisodes: WatchedEpisodeRecord[];
  watchedEpisodeKeys: Set<string>;
  onStartReadingPartyInGroup: (payload: StartReadingPartyPayload) => Promise<void>;
  onShareComicToChat?: (summaryText: string) => Promise<void>;
  onExpGranted?: (exp: number, seriesTitle: string, chapterTitle: string) => void;
}

const KOMIKKU_TABS = [
  { id: 'browse', label: 'Jelajah', icon: Compass },
  { id: 'library', label: 'Pustaka', icon: Library },
  { id: 'search', label: 'Cari', icon: Search },
  { id: 'history', label: 'Riwayat', icon: History }
] as const;

const KIND_FILTERS: { id: ComicKindFilter; label: string }[] = [
  { id: 'Semua', label: 'Semua' },
  { id: 'Manhwa', label: 'Manhwa (KR)' },
  { id: 'Manga', label: 'Manga (JP)' },
  { id: 'Manhua', label: 'Manhua (CN)' },
  { id: 'Berwarna', label: 'Berwarna' }
];

const PROVIDER_OPTIONS: { id: 'all' | ComicProviderId; label: string }[] = [
  { id: 'all', label: 'Semua Sumber (Auto Stabil)' },
  { id: 'sanka-komikindo', label: 'Komikindo' },
  { id: 'sanka-bacakomik', label: 'Bacakomik' },
  { id: 'sanka-komiku', label: 'Komiku' },
  { id: 'sanka-shinigami', label: 'Shinigami' }
];

const QUICK_SEARCH_TERMS = [
  'Solo Leveling',
  'Nano Machine',
  'Lookism',
  'Omniscient Reader',
  'Magic Emperor',
  'One Piece'
];

export const ComicReaderPanel: React.FC<ComicReaderPanelProps> = ({
  profile,
  isMuted,
  isVerifiedAdmin = false,
  isStaff = false,
  canStartParty,
  groups,
  watchedEpisodes,
  watchedEpisodeKeys,
  onStartReadingPartyInGroup,
  onShareComicToChat,
  onExpGranted
}) => {
  // Mandatory JST Readers Komikku Splash on entry
  const [showSplash, setShowSplash] = useState(true);
  const [splashStatus, setSplashStatus] = useState('Menghubungkan Komikindo · Bacakomik · Komiku...');

  const [subView, setSubView] = useState<'main' | 'series' | 'reader'>('main');
  const [mainTab, setMainTab] = useState<'browse' | 'library' | 'search' | 'history'>('browse');
  const [kindFilter, setKindFilter] = useState<ComicKindFilter>('Semua');
  const [providerFilter, setProviderFilter] = useState<'all' | ComicProviderId>('all');

  const [homeData, setHomeData] = useState<ComicHomePayload | null>(null);
  const [homePage, setHomePage] = useState(1);
  const [loadingHome, setLoadingHome] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<ComicCardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [lastQuery, setLastQuery] = useState('');

  const [libraryItems, setLibraryItems] = useState<ComicLibraryEntry[]>(() => getComicLibrary());
  const [libraryFilter, setLibraryFilter] = useState<ComicKindFilter>('Semua');
  const [historyItems, setHistoryItems] = useState<ComicHistoryEntry[]>(() => getComicHistory());
  const [localReadKeys, setLocalReadKeys] = useState<Set<string>>(() => getLocalReadChapterKeys());

  const [activeSeries, setActiveSeries] = useState<ComicSeriesDetail | null>(null);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [chapterQuery, setChapterQuery] = useState('');
  const [chapterSortAsc, setChapterSortAsc] = useState(false);

  const [activeChapter, setActiveChapter] = useState<ComicChapterData | null>(null);
  const [loadingChapter, setLoadingChapter] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [showPartyModal, setShowPartyModal] = useState(false);
  const [startingPartyGroupId, setStartingPartyGroupId] = useState<string | null>(null);
  const [sharingToChat, setSharingToChat] = useState(false);

  const loadHome = async (
    page = 1,
    catOverride?: ComicKindFilter,
    provOverride?: 'all' | ComicProviderId
  ) => {
    const activeCat = catOverride ?? kindFilter;
    const activeProv = provOverride ?? providerFilter;
    setLoadingHome(true);
    setErrorMsg(null);
    try {
      const res = await fetchComicHome(page, activeCat, activeProv);
      setHomeData(res);
      setHomePage(page);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat katalog komik Sub Indo.'));
    } finally {
      setLoadingHome(false);
    }
  };

  // Run mandatory Komikku-styled splash on initial mount + load catalog
  useEffect(() => {
    let mounted = true;
    const minDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1150);
    });
    const initialLoad = fetchComicHome(1, 'Semua', 'all')
      .then((res) => {
        if (!mounted) return;
        setHomeData(res);
        setHomePage(1);
        setSplashStatus('Katalog siap!');
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(formatFriendlyError(err, 'Gagal memuat katalog awal. Klik Muat Ulang.'));
      });

    void Promise.all([minDelay, initialLoad]).then(() => {
      if (mounted) setShowSplash(false);
    });

    return () => {
      mounted = false;
    };
  }, []);

  const librarySlugSet = useMemo(() => {
    const s = new Set<string>();
    for (const item of libraryItems) {
      s.add(item.key);
      s.add(item.slug);
    }
    return s;
  }, [libraryItems]);

  const handleOpenSeries = async (slug: string, providerHint?: ComicProviderId, titleHint?: string) => {
    setLoadingSeries(true);
    setErrorMsg(null);
    setChapterQuery('');
    setSubView('series');
    try {
      const detail = await fetchComicSeriesDetail(slug, providerHint, titleHint);
      setActiveSeries(detail);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat detail komik.'));
      setSubView('main');
    } finally {
      setLoadingSeries(false);
    }
  };

  const handleOpenChapter = async (
    chapterSlug: string,
    providerHint?: ComicProviderId,
    seriesOverride?: ComicSeriesDetail
  ) => {
    const seriesCtx = seriesOverride || activeSeries;
    setLoadingChapter(true);
    setErrorMsg(null);
    setSubView('reader');
    try {
      const ch = await fetchComicChapter({
        chapterSlug,
        providerHint: providerHint || seriesCtx?.provider,
        seriesSlugHint: seriesCtx?.slug,
        seriesTitleHint: seriesCtx?.title
      });
      const hydrated: ComicChapterData = {
        ...ch,
        seriesSlug: ch.seriesSlug || seriesCtx?.slug || '',
        seriesTitle:
          ch.seriesTitle && ch.seriesTitle !== 'Komik'
            ? ch.seriesTitle
            : seriesCtx?.title || ch.seriesTitle,
        coverUrl: ch.coverUrl || seriesCtx?.coverUrl || '',
        chapters: ch.chapters.length > 0 ? ch.chapters : seriesCtx?.chapters || []
      };
      setActiveChapter(hydrated);

      const updatedHist = recordComicReadProgress({
        seriesSlug: hydrated.seriesSlug || seriesCtx?.slug || chapterSlug,
        provider: seriesCtx?.provider || hydrated.provider,
        seriesTitle: hydrated.seriesTitle || 'JST Readers',
        coverUrl: hydrated.coverUrl || seriesCtx?.coverUrl || '',
        type: seriesCtx?.type || 'Manhwa',
        lastChapterSlug: hydrated.chapterSlug,
        lastChapterTitle: hydrated.chapterTitle,
        lastChapterProvider: hydrated.provider,
        pageIndex: 1,
        totalPages: hydrated.images.length
      });
      setHistoryItems(updatedHist);
      setLocalReadKeys(getLocalReadChapterKeys());
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat halaman chapter.'));
      setSubView(seriesCtx ? 'series' : 'main');
    } finally {
      setLoadingChapter(false);
    }
  };

  const handleSearchSubmit = async (e?: React.FormEvent, overrideQ?: string) => {
    e?.preventDefault();
    const q = (overrideQ ?? searchInput).trim();
    if (!q) return;
    if (overrideQ !== undefined) setSearchInput(overrideQ);
    setSearching(true);
    setErrorMsg(null);
    setLastQuery(q);
    try {
      const res = await searchComicCatalog(q, 1);
      setSearchResults(res.items);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mencari judul komik.'));
    } finally {
      setSearching(false);
    }
  };

  const handleToggleLibrarySeries = (det: ComicSeriesDetail) => {
    const res = toggleComicLibrary({
      slug: det.slug,
      provider: det.provider,
      title: det.title,
      coverUrl: det.coverUrl,
      type: det.type,
      latestChapter: det.chapters[0]?.title || 'Terbaru'
    });
    setLibraryItems(res.items);
    setStatusBanner(res.saved ? `"${det.title}" ditambahkan ke Pustaka.` : `"${det.title}" dihapus dari Pustaka.`);
    window.setTimeout(() => setStatusBanner(null), 2600);
  };

  const handleShareActiveSeries = async () => {
    if (!activeSeries || !onShareComicToChat || sharingToChat || isMuted) return;
    setSharingToChat(true);
    try {
      const latestCh = activeSeries.chapters[0]?.title || '';
      await onShareComicToChat(
        `📖 Rekomendasi ${activeSeries.type} Sub Indo di JST Readers: "${activeSeries.title}"${latestCh ? ` (${latestCh})` : ''} — yuk baca bareng!`
      );
      setStatusBanner('Rekomendasi komik dibagikan ke ruang chat.');
      window.setTimeout(() => setStatusBanner(null), 2600);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal membagikan ke chat.'));
    } finally {
      setSharingToChat(false);
    }
  };

  const handleConfirmStartParty = async (groupId: string) => {
    if (!activeSeries || activeSeries.chapters.length === 0) return;
    setStartingPartyGroupId(groupId);
    setErrorMsg(null);
    try {
      const firstOrLatest = activeSeries.chapters[0];
      await onStartReadingPartyInGroup({
        groupId,
        seriesSlug: activeSeries.slug,
        seriesTitle: activeSeries.title,
        chapterSlug: firstOrLatest.slug,
        chapterTitle: firstOrLatest.title,
        coverUrl: activeSeries.coverUrl,
        provider: firstOrLatest.provider
      });
      setShowPartyModal(false);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memulai Baca Bareng di grup.'));
    } finally {
      setStartingPartyGroupId(null);
    }
  };

  const filteredChapters = useMemo(() => {
    if (!activeSeries) return [] as ComicChapterLink[];
    const q = chapterQuery.trim().toLowerCase();
    let list = activeSeries.chapters;
    if (q) {
      list = list.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.chapterNumber.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q)
      );
    }
    return chapterSortAsc ? [...list].reverse() : list;
  }, [activeSeries, chapterQuery, chapterSortAsc]);

  const seriesHistoryEntry = useMemo(() => {
    if (!activeSeries) return null;
    const key = buildComicSeriesKey(activeSeries.title, activeSeries.slug);
    return historyItems.find((h) => h.key === key || h.seriesSlug === activeSeries.slug) || null;
  }, [activeSeries, historyItems]);

  const filteredLibrary = useMemo(() => {
    if (libraryFilter === 'Semua' || libraryFilter === 'Berwarna') return libraryItems;
    return libraryItems.filter((item) => item.type === libraryFilter);
  }, [libraryItems, libraryFilter]);

  // 1. MANDATORY SPLASH SCREEN
  if (showSplash) {
    return <JstReadersSplashScreen statusText={splashStatus} />;
  }

  // 2. IMMERSIVE KOMIKKU CHAPTER READER
  if (subView === 'reader') {
    if (loadingChapter && !activeChapter) {
      return <JstReadersSplashScreen statusText="Memuat halaman chapter dengan anti-putus..." />;
    }
    if (activeChapter) {
      const readerMediaKind =
        activeSeries?.type === 'Manhwa' || activeSeries?.type === 'Manhua' || activeSeries?.type === 'Manga'
          ? activeSeries.type
          : 'Manhwa';
      return (
        <div className="flex-1 flex flex-col min-h-0 relative">
          {loadingChapter && (
            <div className="absolute inset-0 z-50 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
              <JstReadersLogo size="sm" />
              <div className="text-xs font-semibold text-teal-300">Memuat chapter...</div>
            </div>
          )}
          <ComicChapterReader
            chapter={activeChapter}
            mediaKind={readerMediaKind}
            profile={profile}
            isMuted={isMuted}
            isVerifiedAdmin={isVerifiedAdmin}
            isStaff={isStaff}
            readEpisodeKeys={watchedEpisodeKeys}
            onBackToSeries={() => {
              if (activeSeries) {
                setSubView('series');
              } else if (activeChapter.seriesSlug) {
                void handleOpenSeries(activeChapter.seriesSlug, activeChapter.provider, activeChapter.seriesTitle);
              } else {
                setSubView('main');
              }
            }}
            onNavigateChapter={(nextSlug, provHint) => {
              void handleOpenChapter(nextSlug, provHint || activeChapter.provider);
            }}
            onSwitchMirror={(prov, chSlug) => {
              void handleOpenChapter(chSlug, prov);
            }}
            onProgressUpdate={(pageIdx, totalP) => {
              recordComicReadProgress({
                seriesSlug: activeChapter.seriesSlug || activeSeries?.slug || activeChapter.chapterSlug,
                provider: activeSeries?.provider || activeChapter.provider,
                seriesTitle: activeChapter.seriesTitle || 'JST Readers',
                coverUrl: activeChapter.coverUrl || activeSeries?.coverUrl || '',
                type: activeSeries?.type || 'Manhwa',
                lastChapterSlug: activeChapter.chapterSlug,
                lastChapterTitle: activeChapter.chapterTitle,
                lastChapterProvider: activeChapter.provider,
                pageIndex: pageIdx,
                totalPages: totalP
              });
            }}
            onExpGranted={onExpGranted}
          />
        </div>
      );
    }
  }

  // 3. KOMIKKU SERIES DETAIL VIEW
  if (subView === 'series') {
    const isSaved = activeSeries ? isComicInLibrary(activeSeries.title, activeSeries.slug) : false;
    const resumeChapter = seriesHistoryEntry
      ? activeSeries?.chapters.find(
          (c) =>
            c.slug === seriesHistoryEntry.lastChapterSlug ||
            c.title === seriesHistoryEntry.lastChapterTitle
        )
      : null;
    const firstChapter = activeSeries?.chapters[activeSeries.chapters.length - 1];
    const primaryActionChapter = resumeChapter || firstChapter || activeSeries?.chapters[0];

    return (
      <div className="flex-1 flex flex-col min-h-0 bg-[#121318] text-zinc-100 overflow-y-auto oc-scrollbar">
        {/* Top Floating Komikku Header */}
        <div className="sticky top-0 z-20 px-3 sm:px-5 py-2.5 bg-[#121318]/90 backdrop-blur-md border-b border-white/[0.06] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSubView('main')}
            className="min-h-[36px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali</span>
          </button>
          {activeSeries && (
            <div className="text-xs font-semibold text-teal-300 truncate max-w-[60%]">
              {activeSeries.sourceLabel} · {activeSeries.chapters.length} Chapter
            </div>
          )}
        </div>

        {loadingSeries ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 gap-3">
            <RefreshCw className="w-7 h-7 text-teal-400 animate-spin" />
            <p className="text-xs text-zinc-400">Mengumpulkan semua chapter & sampul dari sumber...</p>
          </div>
        ) : activeSeries ? (
          <div className="pb-16">
            {/* Komikku Cover-Tinted Backdrop Hero */}
            <div className="relative overflow-hidden border-b border-white/[0.06]">
              {activeSeries.coverUrl && (
                <div className="absolute inset-0 opacity-25 scale-110 blur-2xl pointer-events-none">
                  <ComicResilientImage
                    src={activeSeries.coverUrl}
                    fallbackUrls={activeSeries.fallbackCoverUrls}
                    refererHint={activeSeries.sourceBaseUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-[#121318]/40 via-[#121318]/80 to-[#121318]" />

              <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-6 space-y-5">
                <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 items-center sm:items-start">
                  {/* Portrait Cover */}
                  <div className="w-36 sm:w-44 aspect-[3/4] rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-[#1a1c24] shrink-0">
                    <ComicResilientImage
                      src={activeSeries.coverUrl}
                      fallbackUrls={activeSeries.fallbackCoverUrls}
                      refererHint={activeSeries.sourceBaseUrl}
                      alt={activeSeries.title}
                      loading="eager"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Metadata */}
                  <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-0.5 rounded-lg bg-teal-500/20 border border-teal-400/35 text-teal-300">
                        {activeSeries.type}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-white/10 text-zinc-200">
                        {activeSeries.status}
                      </span>
                      {activeSeries.rating && activeSeries.rating !== '-' && (
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 inline-flex items-center gap-1">
                          <Star className="w-3 h-3 fill-amber-300" />
                          {activeSeries.rating}
                        </span>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-tight">
                      {activeSeries.title}
                    </h2>
                    {activeSeries.altTitle && (
                      <p className="text-xs text-zinc-400 line-clamp-1">{activeSeries.altTitle}</p>
                    )}

                    <div className="text-xs text-zinc-300 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1">
                      <span>Pengarang: <strong className="text-white">{activeSeries.author}</strong></span>
                      <span>Sumber: <strong className="text-teal-300">{activeSeries.sourceLabel}</strong></span>
                    </div>

                    {activeSeries.genres.length > 0 && (
                      <div className="flex flex-wrap justify-center sm:justify-start gap-1.5 pt-1">
                        {activeSeries.genres.slice(0, 8).map((g) => (
                          <span
                            key={g}
                            className="px-2 py-0.5 rounded-md bg-white/[0.07] text-[11px] text-zinc-300"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Komikku Action Buttons */}
                    <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      {primaryActionChapter && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenChapter(
                              primaryActionChapter.slug,
                              primaryActionChapter.provider,
                              activeSeries
                            )
                          }
                          className="min-h-[42px] px-5 rounded-2xl bg-gradient-to-r from-teal-500 to-blue-600 hover:brightness-110 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer"
                        >
                          <BookOpen className="w-4 h-4" />
                          <span>
                            {resumeChapter
                              ? `Lanjut ${resumeChapter.title}`
                              : `Mulai Baca (${primaryActionChapter.title})`}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleLibrarySeries(activeSeries)}
                        className={`min-h-[42px] px-3.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition ${
                          isSaved
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
                        }`}
                      >
                        {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                        <span>{isSaved ? 'Di Pustaka' : 'Simpan'}</span>
                      </button>

                      {canStartParty && activeSeries.chapters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowPartyModal(true)}
                          className="min-h-[42px] px-3.5 rounded-2xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users className="w-4 h-4" />
                          <span>Baca Bareng</span>
                        </button>
                      )}

                      {onShareComicToChat && (
                        <button
                          type="button"
                          disabled={sharingToChat || isMuted}
                          onClick={() => void handleShareActiveSeries()}
                          className="min-h-[42px] px-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                          <span className="hidden sm:inline">Bagikan</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Synopsis */}
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed bg-[#1a1c24]/80 border border-white/[0.06] rounded-2xl p-4">
                  {activeSeries.synopsis}
                </p>

                {/* Alternative Source Mirrors */}
                {activeSeries.availableMirrors && activeSeries.availableMirrors.length > 1 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-zinc-400 inline-flex items-center gap-1">
                      <Server className="w-3.5 h-3.5 text-teal-400" />
                      Sumber Tersedia:
                    </span>
                    {activeSeries.availableMirrors.map((m) => (
                      <button
                        key={`${m.provider}:${m.slug}`}
                        type="button"
                        onClick={() => void handleOpenSeries(m.slug, m.provider, activeSeries.title)}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border cursor-pointer ${
                          m.provider === activeSeries.provider
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/10'
                        }`}
                      >
                        {m.sourceLabel} ({m.chapterCount} ch)
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {statusBanner && (
              <div className="max-w-5xl mx-auto px-4 sm:px-6 mt-3">
                <div className="rounded-xl bg-teal-500/15 border border-teal-400/40 px-3.5 py-2 text-xs text-teal-200">
                  {statusBanner}
                </div>
              </div>
            )}

            {/* Komikku Chapter List Header & Filter */}
            <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-teal-400" />
                  <span>{activeSeries.chapters.length} Chapter Tersedia</span>
                </h3>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={chapterQuery}
                      onChange={(e) => setChapterQuery(e.target.value)}
                      placeholder="Cari ch..."
                      className="w-32 sm:w-44 min-h-[34px] pl-8 pr-2.5 rounded-xl bg-[#1a1c24] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setChapterSortAsc((v) => !v)}
                    className="min-h-[34px] px-3 rounded-xl bg-[#1a1c24] hover:bg-[#232632] border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowDownUp className="w-3.5 h-3.5 text-teal-400" />
                    <span>{chapterSortAsc ? 'Terlama' : 'Terbaru'}</span>
                  </button>
                </div>
              </div>

              {filteredChapters.length === 0 ? (
                <div className="rounded-2xl bg-[#1a1c24] border border-white/10 p-6 text-center text-xs text-zinc-400">
                  Tidak ada chapter yang cocok dengan filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {filteredChapters.map((ch) => {
                    const chKey = `${activeSeries.slug}::${ch.slug}`.toLowerCase();
                    const isRead = localReadKeys.has(chKey) || localReadKeys.has(ch.slug.toLowerCase());
                    return (
                      <button
                        key={`${ch.provider}:${ch.slug}`}
                        type="button"
                        onClick={() => void handleOpenChapter(ch.slug, ch.provider, activeSeries)}
                        className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition cursor-pointer ${
                          isRead
                            ? 'bg-[#171920] border-white/[0.04] text-zinc-500 hover:bg-[#1f222c]'
                            : 'bg-[#1b1e28] border-white/[0.08] text-white hover:border-teal-400/50 hover:bg-[#222634]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate flex items-center gap-1.5">
                            {isRead && <CheckCircle2 className="w-3.5 h-3.5 text-teal-400 shrink-0" />}
                            <span className="truncate">{ch.title}</span>
                          </div>
                          <div className="text-[10px] text-zinc-400 mt-0.5 truncate">
                            {ch.sourceLabel || 'Server'}
                            {ch.releaseDate ? ` · ${ch.releaseDate}` : ''}
                            {ch.alternateSources && ch.alternateSources.length > 0
                              ? ` (+${ch.alternateSources.length} cadangan)`
                              : ''}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/[0.06] text-teal-300 shrink-0">
                          Baca
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* Reading Party Group Picker Modal */}
        {showPartyModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-md rounded-2xl bg-[#1a1c24] border border-white/15 p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Mulai Baca Bareng di Grup</h4>
                <button
                  type="button"
                  onClick={() => setShowPartyModal(false)}
                  className="text-xs text-zinc-400 hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              <p className="text-xs text-zinc-400">
                Pilih grup untuk membaca <strong className="text-white">{activeSeries?.title}</strong> bersama anggota grup secara tersinkron.
              </p>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {groups.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-4 text-center">Belum ada grup tersedia.</div>
                ) : (
                  groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      disabled={startingPartyGroupId === g.id}
                      onClick={() => void handleConfirmStartParty(g.id)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-teal-600/30 border border-white/10 text-left flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-white truncate">{g.name}</span>
                      <span className="text-[11px] text-teal-300 font-bold">
                        {startingPartyGroupId === g.id ? 'Membuka...' : 'Mulai →'}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 4. MAIN KOMIKKU WORKSPACE (BROWSE / LIBRARY / SEARCH / HISTORY)
  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#121318] text-zinc-100">
      {/* Komikku Top App Bar */}
      <div className="px-3 sm:px-5 py-2.5 bg-[#161821] border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <JstReadersLogo size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-extrabold tracking-tight text-white leading-tight flex items-center gap-1.5">
              <span>JST Readers</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300">
                SUB INDO
              </span>
            </div>
            <div className="text-[10px] text-zinc-400 truncate">
              Baca Manhwa, Manhua, Manga Berbahasa indonesia · +100 EXP/ch
            </div>
          </div>
        </div>

        {/* Desktop Komikku Tab Switcher */}
        <div className="hidden md:flex items-center gap-1 bg-[#1e212d] p-1 rounded-xl border border-white/[0.06]">
          {KOMIKKU_TABS.map((t) => {
            const Icon = t.icon;
            const active = mainTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMainTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  active
                    ? 'bg-teal-500/25 text-teal-200 border border-teal-400/35'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {mainTab === 'browse' && (
            <select
              aria-label="Pilih sumber katalog"
              value={providerFilter}
              onChange={(e) => {
                const nextProv = e.target.value as 'all' | ComicProviderId;
                setProviderFilter(nextProv);
                void loadHome(1, kindFilter, nextProv);
              }}
              className="min-h-[34px] px-2.5 rounded-xl bg-[#1e212d] border border-white/10 text-[11px] font-semibold text-zinc-200 focus:outline-none focus:border-teal-400 cursor-pointer"
            >
              {PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={loadingHome}
            onClick={() => void loadHome(homePage, kindFilter, providerFilter)}
            title="Segarkan katalog"
            className="min-w-[34px] min-h-[34px] rounded-xl bg-[#1e212d] hover:bg-[#272b3a] border border-white/10 text-zinc-200 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loadingHome ? 'animate-spin text-teal-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Content Scroll Area */}
      <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 space-y-5 pb-6">
        {errorMsg && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => void loadHome(homePage, kindFilter, providerFilter)}
              className="underline font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* TAB 1: BROWSE / JELAJAH */}
        {mainTab === 'browse' && (
          <>
            {/* Kind Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {KIND_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setKindFilter(f.id);
                    void loadHome(1, f.id, providerFilter);
                  }}
                  className={`min-h-[34px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer border transition ${
                    kindFilter === f.id
                      ? 'bg-teal-500/25 border-teal-400/50 text-teal-200'
                      : 'bg-[#1a1c24] border-white/[0.06] text-zinc-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {homeData?.activeSources && homeData.activeSources.length > 0 && (
              <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                <span>Sumber aktif:</span>
                <span className="text-zinc-200 font-semibold">{homeData.activeSources.join(' · ')}</span>
              </div>
            )}

            {/* Popular Strip (Page 1) */}
            {homePage === 1 && homeData?.popular && homeData.popular.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <span>Populer Hari Ini</span>
                  </h3>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                  {homeData.popular.map((item) => {
                    const key = buildComicSeriesKey(item.title, item.slug);
                    const inLib = librarySlugSet.has(key) || librarySlugSet.has(item.slug);
                    return (
                      <button
                        key={`pop:${item.provider}:${item.slug}`}
                        type="button"
                        onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                        className="w-32 sm:w-36 shrink-0 snap-start text-left group cursor-pointer space-y-1.5"
                      >
                        <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#1a1c24] border border-white/10 group-hover:border-teal-400/60 transition">
                          <ComicResilientImage
                            src={item.coverUrl}
                            fallbackUrls={item.fallbackCoverUrls}
                            refererHint={item.sourceBaseUrl}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-[10px] font-bold text-teal-300">
                            {item.type}
                          </span>
                          {inLib && (
                            <span className="absolute top-1.5 right-1.5 p-1 rounded-md bg-teal-500 text-zinc-950">
                              <BookmarkCheck className="w-3 h-3" />
                            </span>
                          )}
                          <div className="absolute bottom-1.5 left-1.5 right-1.5 text-[10px] font-bold text-amber-300 truncate">
                            {item.latestChapter}
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug group-hover:text-teal-300">
                          {item.title}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Latest Komikku Grid */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-teal-400" />
                  <span>Update Terbaru · Halaman {homePage}</span>
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={loadingHome || homePage <= 1}
                    onClick={() => void loadHome(homePage - 1, kindFilter, providerFilter)}
                    className="px-2.5 py-1 rounded-lg bg-[#1e212d] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    disabled={loadingHome || !homeData?.hasNextPage}
                    onClick={() => void loadHome(homePage + 1, kindFilter, providerFilter)}
                    className="px-2.5 py-1 rounded-lg bg-teal-600 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                  >
                    Next →
                  </button>
                </div>
              </div>

              {loadingHome && !homeData ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <div key={i} className="aspect-[3/4] rounded-xl bg-[#1a1c24] animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                  {(homeData?.latest || []).map((item) => {
                    const key = buildComicSeriesKey(item.title, item.slug);
                    const inLib = librarySlugSet.has(key) || librarySlugSet.has(item.slug);
                    return (
                      <button
                        key={`lat:${item.provider}:${item.slug}`}
                        type="button"
                        onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                        className="text-left group cursor-pointer space-y-1.5"
                      >
                        <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#1a1c24] border border-white/[0.08] group-hover:border-teal-400/60 transition">
                          <ComicResilientImage
                            src={item.coverUrl}
                            fallbackUrls={item.fallbackCoverUrls}
                            refererHint={item.sourceBaseUrl}
                            alt={item.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-sm text-[9.5px] font-bold text-teal-300">
                            {item.type}
                          </span>
                          {inLib && (
                            <span className="absolute top-1.5 right-1.5 p-1 rounded-md bg-teal-500 text-zinc-950">
                              <BookmarkCheck className="w-3 h-3" />
                            </span>
                          )}
                          <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-white truncate">
                              {item.latestChapter}
                            </span>
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug group-hover:text-teal-300">
                          {item.title}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate">{item.sourceLabel}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* TAB 2: LIBRARY / PUSTAKA */}
        {mainTab === 'library' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Library className="w-4 h-4 text-teal-400" />
                <span>Pustaka Komikku ({filteredLibrary.length})</span>
              </h3>
              <div className="flex items-center gap-1.5">
                {(['Semua', 'Manhwa', 'Manga', 'Manhua'] as ComicKindFilter[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setLibraryFilter(k)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                      libraryFilter === k
                        ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                        : 'bg-[#1a1c24] border-white/10 text-zinc-400'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>

            {filteredLibrary.length === 0 ? (
              <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center space-y-2">
                <Bookmark className="w-9 h-9 text-teal-400/60 mx-auto" />
                <div className="text-sm font-bold text-white">Pustaka Masih Kosong</div>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  Buka judul Manhwa, Manhua, atau Manga dari tab Jelajah lalu tekan &ldquo;Simpan&rdquo; untuk menambahkannya ke Pustaka pribadi kamu.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {filteredLibrary.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => void handleOpenSeries(entry.slug, entry.provider, entry.title)}
                    className="text-left group cursor-pointer space-y-1.5"
                  >
                    <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#1a1c24] border border-white/10 group-hover:border-teal-400/60">
                      <ComicResilientImage
                        src={entry.coverUrl}
                        alt={entry.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[9.5px] font-bold text-teal-300">
                        {entry.type}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-white line-clamp-2">{entry.title}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GLOBAL SEARCH / CARI */}
        {mainTab === 'search' && (
          <div className="space-y-4">
            <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Cari judul Manga, Manhwa, atau Manhua Sub Indo..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-[#1a1c24] border border-white/10 text-xs sm:text-sm text-white focus:outline-none focus:border-teal-400"
                />
              </div>
              <button
                type="submit"
                disabled={searching || !searchInput.trim()}
                className="min-h-[44px] px-5 rounded-2xl bg-gradient-to-r from-teal-500 to-blue-600 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
              >
                {searching ? 'Mencari...' : 'Cari'}
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-400 mr-1">Populer:</span>
              {QUICK_SEARCH_TERMS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => void handleSearchSubmit(undefined, term)}
                  className="px-2.5 py-1 rounded-xl bg-[#1a1c24] hover:bg-teal-500/20 border border-white/10 text-[11px] text-zinc-300 cursor-pointer"
                >
                  {term}
                </button>
              ))}
            </div>

            {searchResults.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
                {searchResults.map((item) => (
                  <button
                    key={`sr:${item.provider}:${item.slug}`}
                    type="button"
                    onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                    className="text-left group cursor-pointer space-y-1.5"
                  >
                    <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#1a1c24] border border-white/10 group-hover:border-teal-400/60">
                      <ComicResilientImage
                        src={item.coverUrl}
                        fallbackUrls={item.fallbackCoverUrls}
                        refererHint={item.sourceBaseUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/75 text-[9.5px] font-bold text-teal-300">
                        {item.type}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-white line-clamp-2">{item.title}</div>
                    <div className="text-[10px] text-zinc-500">{item.sourceLabel}</div>
                  </button>
                ))}
              </div>
            ) : lastQuery && !searching ? (
              <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center text-xs text-zinc-400">
                Tidak ada komik ditemukan untuk &ldquo;{lastQuery}&rdquo;. Coba kata kunci lebih singkat.
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 4: HISTORY / RIWAYAT */}
        {mainTab === 'history' && (
          <div className="space-y-5">
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-teal-400" />
                <span>Terakhir Dibaca ({historyItems.length})</span>
              </h3>
              {historyItems.length === 0 ? (
                <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-6 text-center text-xs text-zinc-400">
                  Belum ada riwayat baca lokal. Pilih komik untuk mulai membaca!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {historyItems.map((h) => (
                    <div
                      key={h.key}
                      className="rounded-xl bg-[#1a1c24] border border-white/[0.08] p-2.5 flex items-center gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenSeries(h.seriesSlug, h.provider, h.seriesTitle)}
                        className="w-12 h-16 rounded-lg overflow-hidden bg-[#121318] shrink-0 cursor-pointer"
                      >
                        <ComicResilientImage src={h.coverUrl} alt={h.seriesTitle} className="w-full h-full object-cover" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenSeries(h.seriesSlug, h.provider, h.seriesTitle)}
                          className="text-xs font-bold text-white hover:text-teal-300 truncate block w-full text-left cursor-pointer"
                        >
                          {h.seriesTitle}
                        </button>
                        <div className="text-[11px] text-teal-300 truncate mt-0.5">{h.lastChapterTitle}</div>
                        <button
                          type="button"
                          onClick={() => void handleOpenChapter(h.lastChapterSlug, h.lastChapterProvider)}
                          className="mt-1.5 px-2.5 py-1 rounded-lg bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 text-[10px] font-bold cursor-pointer"
                        >
                          Lanjut Baca →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Cloud EXP Ledger History */}
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400" />
                <span>Riwayat Klaim +100 EXP ({watchedEpisodes.length})</span>
              </h3>
              {watchedEpisodes.length === 0 ? (
                <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-5 text-center text-xs text-zinc-400">
                  Baca chapter selama 2 menit untuk klaim +100 EXP kultivasi.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {watchedEpisodes.slice(0, 20).map((w) => (
                    <div
                      key={w.episodeKey}
                      className="rounded-xl bg-[#1a1c24] border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">{w.seriesTitle}</div>
                        <div className="text-[11px] text-zinc-400 truncate">{w.episodeLabel}</div>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-400 shrink-0">
                        +{w.expGranted} EXP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Mobile Komikku Bottom Navigation Tabs */}
      <div className="md:hidden shrink-0 bg-[#161821]/95 backdrop-blur-md border-t border-white/[0.08] px-2 py-1 flex items-center justify-around">
        {KOMIKKU_TABS.map((t) => {
          const Icon = t.icon;
          const active = mainTab === t.id;
          return (
            <button
              key={`mob:${t.id}`}
              type="button"
              onClick={() => setMainTab(t.id)}
              className={`flex-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                active ? 'text-teal-300 bg-teal-500/15' : 'text-zinc-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
