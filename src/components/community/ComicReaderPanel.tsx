import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeft,
  Award,
  Bell,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Flame,
  Filter,
  History,
  Layers,
  Library,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Users,
  X
} from 'lucide-react';
import type {
  ComicCardItem,
  ComicChapterData,
  ComicChapterLink,
  ComicHistoryEntry,
  ComicHomePayload,
  ComicKindFilter,
  ComicLibraryCategory,
  ComicLibraryEntry,
  ComicProviderId,
  ComicReaderBgTone,
  ComicReaderSettings,
  ComicReadingMode,
  ComicSeriesDetail,
  ComicSortMode,
  ComicStatusFilter
} from '../../shared/comicTypes';
import {
  COMIC_GENRE_CATALOG,
  findComicGenreOption
} from '../../shared/comicSources';
import type {
  ChatGroupRecord,
  PublicProfile,
  WatchedEpisodeRecord
} from '../../services/communityService';
import { formatFriendlyError } from '../../services/communityService';
import {
  buildComicSeriesKey,
  clearComicClientCache,
  clearComicHistory,
  fetchComicChapter,
  fetchComicHome,
  fetchComicSeriesDetail,
  getComicHistory,
  getComicLibrary,
  getComicReaderSettings,
  getLocalReadChapterKeys,
  isComicInLibrary,
  recordComicReadProgress,
  removeComicHistoryEntry,
  saveComicReaderSettings,
  searchComicCatalog,
  toggleComicLibrary,
  updateComicLibraryCategory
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
  isOwnerAdmin?: boolean;
  isStaff?: boolean;
  canStartParty: boolean;
  groups: ChatGroupRecord[];
  watchedEpisodes: WatchedEpisodeRecord[];
  watchedEpisodeKeys: Set<string>;
  onStartReadingPartyInGroup: (payload: StartReadingPartyPayload) => Promise<void>;
  onShareComicToChat?: (summaryText: string) => Promise<void>;
  onExpGranted?: (exp: number, seriesTitle: string, chapterTitle: string) => void;
  onExitComics?: () => void;
}

type KomikkuMainTab = 'library' | 'updates' | 'history' | 'browse' | 'more';
type BrowseSubTab = 'catalog' | 'genres';

const KOMIKKU_TABS: { id: KomikkuMainTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'library', label: 'Pustaka', icon: Library },
  { id: 'updates', label: 'Pembaruan', icon: Bell },
  { id: 'history', label: 'Riwayat', icon: History },
  { id: 'browse', label: 'Jelajah', icon: Compass },
  { id: 'more', label: 'Lainnya', icon: MoreHorizontal }
];

const KIND_FILTERS: { id: ComicKindFilter; label: string }[] = [
  { id: 'Semua', label: 'Semua' },
  { id: 'Manhwa', label: 'Manhwa (KR)' },
  { id: 'Manga', label: 'Manga (JP)' },
  { id: 'Manhua', label: 'Manhua (CN)' },
  { id: 'Berwarna', label: 'Berwarna' }
];

const STATUS_FILTERS: { id: ComicStatusFilter; label: string }[] = [
  { id: 'Semua', label: 'Semua Status' },
  { id: 'Ongoing', label: 'Ongoing' },
  { id: 'Tamat', label: 'Tamat' }
];

const SORT_OPTIONS: { id: ComicSortMode; label: string }[] = [
  { id: 'latest', label: 'Terbaru' },
  { id: 'popular', label: 'Populer' },
  { id: 'rating', label: 'Rating Tertinggi' },
  { id: 'title', label: 'Judul A-Z' }
];

const LIBRARY_CATEGORIES: { id: ComicLibraryCategory; label: string }[] = [
  { id: 'Semua', label: 'Semua' },
  { id: 'Sedang Dibaca', label: 'Sedang Dibaca' },
  { id: 'Selesai', label: 'Selesai' },
  { id: 'Manhwa', label: 'Manhwa' },
  { id: 'Manga', label: 'Manga' },
  { id: 'Manhua', label: 'Manhua' }
];

const QUICK_SEARCH_TERMS = [
  'Solo Leveling',
  'Nano Machine',
  'Lookism',
  'Omniscient Reader',
  'Magic Emperor',
  'One Piece'
];

const FEATURED_GENRE_SLUGS = [
  'action',
  'fantasy',
  'isekai',
  'martial-arts',
  'reincarnation',
  'romance',
  'wuxia',
  'comedy',
  'drama',
  'horror',
  'mystery',
  'sci-fi'
];

function formatHistoryDateGroup(ts: number): 'Hari Ini' | 'Kemarin' | 'Sebelumnya' {
  const now = new Date();
  const d = new Date(ts);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  if (ts >= startToday) return 'Hari Ini';
  if (ts >= startYesterday) return 'Kemarin';
  if (d.getTime() > 0) return 'Sebelumnya';
  return 'Sebelumnya';
}

function formatClockTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ComicReaderPanel: React.FC<ComicReaderPanelProps> = ({
  profile,
  isMuted,
  isVerifiedAdmin = false,
  isOwnerAdmin = false,
  isStaff = false,
  canStartParty,
  groups,
  watchedEpisodes,
  watchedEpisodeKeys,
  onStartReadingPartyInGroup,
  onShareComicToChat,
  onExpGranted,
  onExitComics
}) => {
  // Mandatory JSTReaders 6s Splash on entry
  const [showSplash, setShowSplash] = useState(true);
  const [splashStatus, setSplashStatus] = useState('Menyiapkan perpustakaan JSTReaders...');

  const [subView, setSubView] = useState<'main' | 'series' | 'reader'>('main');
  const [mainTab, setMainTab] = useState<KomikkuMainTab>('browse');
  const [browseSubTab, setBrowseSubTab] = useState<BrowseSubTab>('catalog');

  // Browse Filters (Auto-source locked & hidden on 'all')
  const [kindFilter, setKindFilter] = useState<ComicKindFilter>('Semua');
  const [genreFilter, setGenreFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<ComicStatusFilter>('Semua');
  const [sortMode, setSortMode] = useState<ComicSortMode>('latest');
  const lockedProvider: 'all' = 'all';
  const [showFilterModal, setShowFilterModal] = useState(false);

  const [homeData, setHomeData] = useState<ComicHomePayload | null>(null);
  const [homePage, setHomePage] = useState(1);
  const [loadingHome, setLoadingHome] = useState(false);

  // Global Search State
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<ComicCardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [lastQuery, setLastQuery] = useState('');
  const [isSearchActive, setIsSearchActive] = useState(false);

  // Library, History & Settings State
  const [libraryItems, setLibraryItems] = useState<ComicLibraryEntry[]>(() => getComicLibrary());
  const [libraryCategory, setLibraryCategory] = useState<ComicLibraryCategory>('Semua');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [historyItems, setHistoryItems] = useState<ComicHistoryEntry[]>(() => getComicHistory());
  const [historyQuery, setHistoryQuery] = useState('');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [localReadKeys, setLocalReadKeys] = useState<Set<string>>(() => getLocalReadChapterKeys());
  const [readerSettings, setReaderSettings] = useState<ComicReaderSettings>(() => getComicReaderSettings());

  // Series & Reader State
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

  const pushBanner = (msg: string) => {
    setStatusBanner(msg);
    window.setTimeout(() => setStatusBanner(null), 2600);
  };

  const loadHome = async (
    page = 1,
    overrides?: {
      category?: ComicKindFilter;
      genre?: string;
      status?: ComicStatusFilter;
      sort?: ComicSortMode;
    }
  ) => {
    const activeCat = overrides?.category ?? kindFilter;
    const activeGenre = overrides?.genre !== undefined ? overrides.genre : genreFilter;
    const activeStatus = overrides?.status ?? statusFilter;
    const activeSort = overrides?.sort ?? sortMode;

    setLoadingHome(true);
    setErrorMsg(null);
    try {
      const res = await fetchComicHome(page, activeCat, lockedProvider, {
        genre: activeGenre,
        status: activeStatus,
        sort: activeSort
      });
      setHomeData(res);
      setHomePage(page);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat katalog komik Sub Indo.'));
    } finally {
      setLoadingHome(false);
    }
  };

  // Run mandatory 6-second JSTReaders splash on initial mount + load catalog
  useEffect(() => {
    let mounted = true;
    const minDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 6000);
    });
    const initialLoad = fetchComicHome(1, 'Semua', 'all', {
      genre: '',
      status: 'Semua',
      sort: 'latest'
    })
      .then((res) => {
        if (!mounted) return;
        setHomeData(res);
        setHomePage(1);
        setSplashStatus('Katalog JSTReaders siap!');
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

  const activeGenreObj = useMemo(() => findComicGenreOption(genreFilter), [genreFilter]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (kindFilter !== 'Semua') n += 1;
    if (genreFilter) n += 1;
    if (statusFilter !== 'Semua') n += 1;
    if (sortMode !== 'latest') n += 1;
    return n;
  }, [kindFilter, genreFilter, statusFilter, sortMode]);

  const applyBrowseFilters = (next: {
    category?: ComicKindFilter;
    genre?: string;
    status?: ComicStatusFilter;
    sort?: ComicSortMode;
  }) => {
    const cat = next.category ?? kindFilter;
    const gen = next.genre !== undefined ? next.genre : genreFilter;
    const st = next.status ?? statusFilter;
    const so = next.sort ?? sortMode;

    if (next.category !== undefined) setKindFilter(cat);
    if (next.genre !== undefined) setGenreFilter(gen);
    if (next.status !== undefined) setStatusFilter(st);
    if (next.sort !== undefined) setSortMode(so);

    setIsSearchActive(false);
    setBrowseSubTab('catalog');
    setMainTab('browse');
    setSubView('main');
    void loadHome(1, { category: cat, genre: gen, status: st, sort: so });
  };

  const resetAllFilters = () => {
    setKindFilter('Semua');
    setGenreFilter('');
    setStatusFilter('Semua');
    setSortMode('latest');
    setIsSearchActive(false);
    setBrowseSubTab('catalog');
    void loadHome(1, {
      category: 'Semua',
      genre: '',
      status: 'Semua',
      sort: 'latest'
    });
  };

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
    if (!q) {
      setIsSearchActive(false);
      return;
    }
    if (overrideQ !== undefined) setSearchInput(overrideQ);
    setSearching(true);
    setIsSearchActive(true);
    setMainTab('browse');
    setBrowseSubTab('catalog');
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
    const isCompleted = /completed|tamat|selesai|end/i.test(det.status || '');
    const res = toggleComicLibrary({
      slug: det.slug,
      provider: det.provider,
      title: det.title,
      coverUrl: det.coverUrl,
      type: det.type,
      status: det.status,
      genres: det.genres.slice(0, 6),
      category: isCompleted ? 'Selesai' : 'Sedang Dibaca',
      latestChapter: det.chapters[0]?.title || 'Terbaru'
    });
    setLibraryItems(res.items);
    pushBanner(res.saved ? `"${det.title}" ditambahkan ke Pustaka.` : `"${det.title}" dihapus dari Pustaka.`);
  };

  const handleChangeLibraryCategory = (
    entryKey: string,
    cat: Exclude<ComicLibraryCategory, 'Semua' | 'Manhwa' | 'Manga' | 'Manhua'>
  ) => {
    const next = updateComicLibraryCategory(entryKey, cat);
    setLibraryItems(next);
    pushBanner(`Kategori diperbarui ke "${cat}".`);
  };

  const handleShareActiveSeries = async () => {
    if (!activeSeries || !onShareComicToChat || sharingToChat || isMuted) return;
    setSharingToChat(true);
    try {
      const latestCh = activeSeries.chapters[0]?.title || '';
      await onShareComicToChat(
        `📖 Rekomendasi ${activeSeries.type} Sub Indo di JSTReaders: "${activeSeries.title}"${latestCh ? ` (${latestCh})` : ''} — yuk baca bareng!`
      );
      pushBanner('Rekomendasi komik dibagikan ke ruang chat.');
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

  const updateDefaultReaderSettings = (patch: Partial<ComicReaderSettings>) => {
    const next = { ...readerSettings, ...patch };
    setReaderSettings(next);
    saveComicReaderSettings(next);
    pushBanner('Pengaturan pembaca default disimpan.');
  };

  const handleExportLibraryJson = () => {
    if (!isOwnerAdmin) return;
    try {
      const dataStr = JSON.stringify({ library: libraryItems, history: historyItems }, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jstreaders-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      pushBanner('Backup Pustaka & Riwayat berhasil diunduh.');
    } catch {
      pushBanner('Gagal mengekspor cadangan.');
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

  const activeLibraryEntry = useMemo(() => {
    if (!activeSeries) return null;
    const key = buildComicSeriesKey(activeSeries.title, activeSeries.slug);
    return libraryItems.find((e) => e.key === key || e.slug === activeSeries.slug) || null;
  }, [activeSeries, libraryItems]);

  const filteredLibrary = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return libraryItems.filter((item) => {
      if (q && !item.title.toLowerCase().includes(q)) return false;
      if (libraryCategory === 'Semua') return true;
      if (libraryCategory === 'Sedang Dibaca') {
        if (item.category) return item.category === 'Sedang Dibaca';
        return !/completed|tamat|selesai|end/i.test(item.status || '');
      }
      if (libraryCategory === 'Selesai') {
        if (item.category) return item.category === 'Selesai';
        return /completed|tamat|selesai|end/i.test(item.status || '');
      }
      return item.type === libraryCategory;
    });
  }, [libraryItems, libraryCategory, libraryQuery]);

  const libraryUpdatesList = useMemo(() => {
    if (!homeData?.latest || libraryItems.length === 0) return [] as ComicCardItem[];
    return homeData.latest.filter((card) => {
      const k = buildComicSeriesKey(card.title, card.slug);
      return librarySlugSet.has(k) || librarySlugSet.has(card.slug);
    });
  }, [homeData?.latest, libraryItems.length, librarySlugSet]);

  const groupedHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    const list = q
      ? historyItems.filter(
          (h) =>
            h.seriesTitle.toLowerCase().includes(q) ||
            h.lastChapterTitle.toLowerCase().includes(q)
        )
      : historyItems;

    const groupsMap: Record<'Hari Ini' | 'Kemarin' | 'Sebelumnya', ComicHistoryEntry[]> = {
      'Hari Ini': [],
      Kemarin: [],
      Sebelumnya: []
    };
    for (const h of list) {
      groupsMap[formatHistoryDateGroup(h.updatedAtMs)].push(h);
    }
    return groupsMap;
  }, [historyItems, historyQuery]);

  // 1. MANDATORY 6-SECOND SPLASH SCREEN
  if (showSplash) {
    return <JstReadersSplashScreen statusText={splashStatus} durationMs={6000} />;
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
              const updated = recordComicReadProgress({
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
              setHistoryItems(updated);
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
        <div className="sticky top-0 z-20 px-3 sm:px-5 py-2.5 bg-[#121318]/92 backdrop-blur-md border-b border-white/[0.06] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubView('main')}
              className="min-h-[38px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali</span>
            </button>
            {onExitComics && (
              <button
                type="button"
                onClick={onExitComics}
                className="min-h-[38px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-teal-300" />
                <span className="hidden sm:inline">Chatroom</span>
              </button>
            )}
          </div>
          {activeSeries && (
            <div className="text-xs font-semibold text-teal-300 truncate max-w-[55%]">
              JSTReaders · {activeSeries.chapters.length} Chapter
            </div>
          )}
        </div>

        {loadingSeries ? (
          <div className="flex-1 flex flex-col items-center justify-center py-16 gap-3">
            <RefreshCw className="w-7 h-7 text-teal-400 animate-spin" />
            <p className="text-xs text-zinc-400">Menyiapkan detail komik & daftar chapter...</p>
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
              <div className="absolute inset-0 bg-gradient-to-b from-[#121318]/40 via-[#121318]/85 to-[#121318]" />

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
                        <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 inline-flex items-center gap-1 tabular-nums">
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
                      <span>Rilis: <strong className="text-teal-300">JSTReaders Sub Indo</strong></span>
                    </div>

                    {/* Interactive Genre Chips -> Click jumps straight to Genre Catalog */}
                    {activeSeries.genres.length > 0 && (
                      <div className="flex flex-wrap justify-center sm:justify-start gap-1.5 pt-1">
                        {activeSeries.genres.slice(0, 10).map((g) => {
                          const slug = g.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                          const matched = COMIC_GENRE_CATALOG.find(
                            (opt) => opt.slug === slug || opt.label.toLowerCase() === g.toLowerCase()
                          );
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() => {
                                if (matched) {
                                  applyBrowseFilters({ genre: matched.slug, category: 'Semua' });
                                } else {
                                  void handleSearchSubmit(undefined, g);
                                  setSubView('main');
                                }
                              }}
                              title={`Jelajahi genre ${g}`}
                              className="px-2.5 py-1 rounded-lg bg-white/[0.07] hover:bg-teal-500/25 hover:text-teal-200 text-[11px] text-zinc-300 border border-white/[0.06] cursor-pointer transition"
                            >
                              {g}
                            </button>
                          );
                        })}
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
                          className="min-h-[44px] px-5 rounded-2xl bg-gradient-to-r from-teal-500 to-blue-600 hover:brightness-110 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer"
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
                        className={`min-h-[44px] px-3.5 rounded-2xl text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition ${
                          isSaved
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-white/[0.06] border-white/10 text-zinc-200 hover:bg-white/[0.12]'
                        }`}
                      >
                        {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                        <span>{isSaved ? 'Di Pustaka' : 'Simpan'}</span>
                      </button>

                      {isSaved && activeLibraryEntry && (
                        <select
                          aria-label="Kategori pustaka"
                          value={activeLibraryEntry.category || 'Sedang Dibaca'}
                          onChange={(e) =>
                            handleChangeLibraryCategory(
                              activeLibraryEntry.key,
                              e.target.value as 'Sedang Dibaca' | 'Selesai'
                            )
                          }
                          className="min-h-[44px] px-3 rounded-2xl bg-[#1a1c24] border border-white/10 text-xs font-semibold text-zinc-200 focus:outline-none focus:border-teal-400 cursor-pointer"
                        >
                          <option value="Sedang Dibaca">Kategori: Sedang Dibaca</option>
                          <option value="Selesai">Kategori: Selesai</option>
                        </select>
                      )}

                      {canStartParty && activeSeries.chapters.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowPartyModal(true)}
                          className="min-h-[44px] px-3.5 rounded-2xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                          className="min-h-[44px] px-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
                      className="w-32 sm:w-44 min-h-[36px] pl-8 pr-2.5 rounded-xl bg-[#1a1c24] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setChapterSortAsc((v) => !v)}
                    className="min-h-[36px] px-3 rounded-xl bg-[#1a1c24] hover:bg-[#232632] border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer"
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
                            Sub Indo{ch.releaseDate ? ` · ${ch.releaseDate}` : ''}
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

  // Helper to render crisp Komikku portrait card (clean aspect 3:4, no multi-corner sticker clutter)
  const renderComicCard = (item: ComicCardItem, keyPrefix: string, compactWidth = false) => {
    const key = buildComicSeriesKey(item.title, item.slug);
    const inLib = librarySlugSet.has(key) || librarySlugSet.has(item.slug);
    return (
      <button
        key={`${keyPrefix}:${item.provider}:${item.slug}`}
        type="button"
        onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
        className={`${compactWidth ? 'w-32 sm:w-36 shrink-0 snap-start' : 'w-full'} text-left group cursor-pointer space-y-1.5`}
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
          {inLib && (
            <span
              title="Sudah di Pustaka"
              className="absolute top-1.5 right-1.5 p-1 rounded-md bg-teal-500 text-zinc-950 shadow"
            >
              <BookmarkCheck className="w-3 h-3" />
            </span>
          )}
          <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-bold text-white truncate">
              {item.latestChapter}
            </span>
            {item.rating && item.rating !== '-' && (
              <span className="text-[10px] font-bold text-amber-300 inline-flex items-center gap-0.5 shrink-0 tabular-nums">
                <Star className="w-2.5 h-2.5 fill-amber-300" />
                {item.rating}
              </span>
            )}
          </div>
        </div>
        <div className="text-xs font-semibold text-zinc-100 line-clamp-2 leading-snug group-hover:text-teal-300">
          {item.title}
        </div>
        <div className="text-[10px] text-zinc-400 truncate">
          {item.type} · Sub Indo
        </div>
      </button>
    );
  };

  const currentTabTitle =
    mainTab === 'library'
      ? 'Pustaka'
      : mainTab === 'updates'
        ? 'Pembaruan'
        : mainTab === 'history'
          ? 'Riwayat'
          : mainTab === 'more'
            ? 'Lainnya'
            : isSearchActive
              ? `Pencarian: "${lastQuery}"`
              : activeGenreObj
                ? `Jelajah · ${activeGenreObj.label}`
                : 'Jelajah Komik';

  // 4. COMPLETE JSTREADERS WORKSPACE (PUSTAKA · PEMBARUAN · RIWAYAT · JELAJAH · LAINNYA)
  return (
    <div className="flex-1 h-full min-h-0 flex flex-col md:flex-row bg-[#121318] text-zinc-100 overflow-hidden">
      {/* ==================== DESKTOP LEFT NAVIGATION RAIL (md+) ==================== */}
      <aside className="hidden md:flex w-56 shrink-0 bg-[#151720] border-r border-white/[0.06] flex-col justify-between p-3 select-none">
        <div className="space-y-4 overflow-y-auto oc-scrollbar">
          {/* JSTReaders Brand */}
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <JstReadersLogo size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight text-white leading-tight truncate">
                JSTReaders
              </div>
              <div className="text-[10px] font-semibold text-teal-300 truncate">
                Komik Resmi Sub Indo
              </div>
            </div>
          </div>

          {/* 5 Canonical Komikku Destinations */}
          <nav aria-label="Menu utama komik" className="space-y-1">
            {KOMIKKU_TABS.map((t) => {
              const Icon = t.icon;
              const active = mainTab === t.id;
              return (
                <button
                  key={`desk:${t.id}`}
                  type="button"
                  onClick={() => setMainTab(t.id)}
                  className={`w-full min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
                    active
                      ? 'bg-teal-500/20 text-teal-200 border border-teal-400/35'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{t.label}</span>
                  </span>
                  {t.id === 'library' && libraryItems.length > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/[0.08] text-zinc-300 tabular-nums">
                      {libraryItems.length}
                    </span>
                  )}
                  {t.id === 'updates' && libraryUpdatesList.length > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-teal-500/25 text-teal-200 tabular-nums">
                      {libraryUpdatesList.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Genre Shortcuts */}
          <div className="pt-2 border-t border-white/[0.06] space-y-2">
            <div className="px-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              <span>Genre Populer</span>
              <button
                type="button"
                onClick={() => {
                  setMainTab('browse');
                  setBrowseSubTab('genres');
                  setIsSearchActive(false);
                }}
                className="text-teal-400 hover:underline cursor-pointer"
              >
                Semua
              </button>
            </div>
            <div className="flex flex-wrap gap-1 px-1">
              {FEATURED_GENRE_SLUGS.slice(0, 8).map((slug) => {
                const opt = findComicGenreOption(slug);
                if (!opt) return null;
                const active = mainTab === 'browse' && !isSearchActive && genreFilter === opt.slug;
                return (
                  <button
                    key={opt.slug}
                    type="button"
                    onClick={() => applyBrowseFilters({ genre: active ? '' : opt.slug })}
                    className={`px-2 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer transition ${
                      active
                        ? 'bg-teal-500/25 text-teal-200 border border-teal-400/40'
                        : 'bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Exit back to Chatroom */}
        <div className="pt-3 border-t border-white/[0.06] space-y-2">
          <div className="px-2 text-[10px] text-zinc-500">
            Baca 2 mnt/ch · <span className="text-emerald-400 font-semibold">+100 EXP</span>
          </div>
          {onExitComics && (
            <button
              type="button"
              onClick={onExitComics}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e212d] hover:bg-[#282c3b] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <ArrowLeft className="w-4 h-4 text-teal-300" />
              <span>Kembali ke Chatroom</span>
            </button>
          )}
        </div>
      </aside>

      {/* ==================== MAIN KOMIKKU VIEWPORT ==================== */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {/* Top Komikku App Bar */}
        <header className="px-3 sm:px-5 py-2.5 bg-[#161821] border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {onExitComics && (
              <button
                type="button"
                onClick={onExitComics}
                title="Kembali ke Chatroom"
                className="md:hidden min-w-[40px] min-h-[40px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4.5 h-4.5" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate leading-tight">
                {currentTabTitle}
              </h2>
              <div className="text-[10px] text-zinc-400 truncate">
                {mainTab === 'browse'
                  ? 'Katalog Resmi Sub Indo · JSTReaders'
                  : mainTab === 'library'
                    ? `${libraryItems.length} judul tersimpan lokal`
                    : mainTab === 'updates'
                      ? 'Pembaruan chapter Sub Indo terkini'
                      : mainTab === 'history'
                        ? `${historyItems.length} judul dalam riwayat baca`
                        : `${profile.displayName || profile.username} · Pengaturan JSTReaders`}
              </div>
            </div>
          </div>

          {/* Global Search + Filter & Refresh Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <form
              onSubmit={(e) => void handleSearchSubmit(e)}
              className="hidden sm:flex items-center relative"
            >
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Cari komik global..."
                className="w-44 lg:w-64 min-h-[38px] pl-8 pr-8 rounded-xl bg-[#1e212d] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setIsSearchActive(false);
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-2 text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {mainTab === 'browse' && (
              <button
                type="button"
                onClick={() => setShowFilterModal(true)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                  activeFilterCount > 0
                    ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                    : 'bg-[#1e212d] border-white/10 text-zinc-200 hover:bg-[#262a39]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Filter</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-teal-400 text-zinc-950 text-[10px] font-bold tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={loadingHome}
              onClick={() => void loadHome(homePage)}
              title="Segarkan katalog"
              className="min-w-[38px] min-h-[38px] rounded-xl bg-[#1e212d] hover:bg-[#272b3a] border border-white/10 text-zinc-200 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingHome ? 'animate-spin text-teal-400' : ''}`} />
            </button>
          </div>
        </header>

        {/* Scrollable Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 space-y-5">
          {statusBanner && (
            <div className="rounded-xl bg-teal-500/15 border border-teal-400/40 px-3.5 py-2 text-xs text-teal-200 flex items-center justify-between">
              <span>{statusBanner}</span>
              <button type="button" onClick={() => setStatusBanner(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => void loadHome(homePage)}
                className="underline font-bold cursor-pointer shrink-0"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* ==================== TAB 1: PUSTAKA (LIBRARY) ==================== */}
          {mainTab === 'library' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Category Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                  {LIBRARY_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setLibraryCategory(cat.id)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer border transition ${
                        libraryCategory === cat.id
                          ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                          : 'bg-[#1a1c24] border-white/[0.06] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {/* Search inside Library */}
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={libraryQuery}
                    onChange={(e) => setLibraryQuery(e.target.value)}
                    placeholder="Filter pustaka..."
                    className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#1a1c24] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
                  />
                </div>
              </div>

              {filteredLibrary.length === 0 ? (
                <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center space-y-3">
                  <Bookmark className="w-10 h-10 text-teal-400/60 mx-auto" />
                  <div className="text-sm font-bold text-white">
                    {libraryItems.length === 0 ? 'Pustaka Masih Kosong' : 'Tidak Ada Judul di Kategori Ini'}
                  </div>
                  <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                    {libraryItems.length === 0
                      ? 'Simpan Manhwa, Manhua, atau Manga favorit dari tab Jelajah supaya selalu siap dibaca kapan saja.'
                      : 'Coba pilih kategori Pustaka lain atau hapus kata kunci pencarian.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLibraryCategory('Semua');
                      setLibraryQuery('');
                      setMainTab('browse');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
                  >
                    Jelajahi Katalog Komik →
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                  {filteredLibrary.map((entry) => (
                    <div key={entry.key} className="group space-y-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenSeries(entry.slug, entry.provider, entry.title)}
                        className="w-full text-left cursor-pointer space-y-1.5"
                      >
                        <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#1a1c24] border border-white/10 group-hover:border-teal-400/60 transition">
                          <ComicResilientImage
                            src={entry.coverUrl}
                            alt={entry.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                          <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                          <div className="absolute bottom-1.5 left-2 right-2 text-[10px] font-bold text-white truncate">
                            {entry.latestChapter}
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-white line-clamp-2 leading-snug group-hover:text-teal-300">
                          {entry.title}
                        </div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {entry.type} · {entry.category || 'Sedang Dibaca'}
                        </div>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 2: PEMBARUAN (UPDATES) ==================== */}
          {mainTab === 'updates' && (
            <div className="space-y-5">
              {/* Updates matching user library */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                    <BookmarkCheck className="w-4 h-4 text-teal-400" />
                    <span>Pembaruan dari Pustaka Kamu ({libraryUpdatesList.length})</span>
                  </h3>
                  <button
                    type="button"
                    disabled={loadingHome}
                    onClick={() => void loadHome(1, { genre: '', status: 'Semua', sort: 'latest', category: 'Semua' })}
                    className="text-xs font-semibold text-teal-300 hover:underline cursor-pointer"
                  >
                    Periksa Sekarang
                  </button>
                </div>

                {libraryUpdatesList.length === 0 ? (
                  <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-4 text-xs text-zinc-400">
                    {libraryItems.length === 0
                      ? 'Simpan komik ke Pustaka untuk melihat pembaruan rilis khusus koleksi kamu di sini.'
                      : 'Belum ada rilisan terbaru yang cocok dengan koleksi Pustaka di halaman feed saat ini.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {libraryUpdatesList.map((item) => (
                      <div
                        key={`libupd:${item.provider}:${item.slug}`}
                        className="rounded-xl bg-[#1a1c24] border border-teal-500/30 p-2.5 flex items-center gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                          className="w-12 h-16 rounded-lg overflow-hidden bg-[#121318] shrink-0 cursor-pointer"
                        >
                          <ComicResilientImage
                            src={item.coverUrl}
                            fallbackUrls={item.fallbackCoverUrls}
                            refererHint={item.sourceBaseUrl}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                            className="text-xs font-bold text-white hover:text-teal-300 truncate block w-full text-left cursor-pointer"
                          >
                            {item.title}
                          </button>
                          <div className="text-[11px] text-teal-300 truncate mt-0.5">{item.latestChapter}</div>
                          <div className="text-[10px] text-zinc-400">{item.type} · Sub Indo</div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            item.latestChapterSlug
                              ? void handleOpenChapter(item.latestChapterSlug, item.provider)
                              : void handleOpenSeries(item.slug, item.provider, item.title)
                          }
                          className="min-h-[34px] px-3 rounded-lg bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          Baca
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Chronological Global Updates */}
              <section className="space-y-2.5">
                <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-teal-400" />
                  <span>Rilis Terbaru JSTReaders ({homeData?.latest?.length || 0})</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {(homeData?.latest || []).slice(0, 36).map((item) => (
                    <div
                      key={`upd:${item.provider}:${item.slug}`}
                      className="rounded-xl bg-[#1a1c24] border border-white/[0.06] hover:border-white/15 p-2.5 flex items-center gap-3 transition"
                    >
                      <button
                        type="button"
                        onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                        className="w-12 h-16 rounded-lg overflow-hidden bg-[#121318] shrink-0 cursor-pointer"
                      >
                        <ComicResilientImage
                          src={item.coverUrl}
                          fallbackUrls={item.fallbackCoverUrls}
                          refererHint={item.sourceBaseUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenSeries(item.slug, item.provider, item.title)}
                          className="text-xs font-bold text-white hover:text-teal-300 truncate block w-full text-left cursor-pointer"
                        >
                          {item.title}
                        </button>
                        <div className="text-[11px] text-teal-300 truncate mt-0.5">{item.latestChapter}</div>
                        <div className="text-[10px] text-zinc-400 truncate">
                          {item.type} · Sub Indo
                          {item.updatedAtLabel ? ` · ${item.updatedAtLabel}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          item.latestChapterSlug
                            ? void handleOpenChapter(item.latestChapterSlug, item.provider)
                            : void handleOpenSeries(item.slug, item.provider, item.title)
                        }
                        className="min-h-[34px] px-3 rounded-lg bg-white/[0.07] hover:bg-teal-600/30 text-zinc-200 hover:text-teal-200 text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Baca
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ==================== TAB 3: RIWAYAT (HISTORY + EXP) ==================== */}
          {mainTab === 'history' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder="Cari riwayat baca..."
                    className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#1a1c24] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
                  />
                </div>

                {historyItems.length > 0 && (
                  confirmClearHistory ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryItems(clearComicHistory());
                          setConfirmClearHistory(false);
                          pushBanner('Semua riwayat baca dibersihkan.');
                        }}
                        className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                      >
                        Ya, Hapus Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearHistory(false)}
                        className="min-h-[36px] px-3 rounded-xl bg-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(true)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#1a1c24] hover:bg-rose-500/20 border border-white/10 text-xs font-semibold text-zinc-300 hover:text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Bersihkan Riwayat</span>
                    </button>
                  )
                )}
              </div>

              {historyItems.length === 0 ? (
                <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center text-xs text-zinc-400">
                  Belum ada riwayat baca lokal. Pilih komik untuk mulai membaca!
                </div>
              ) : (
                <div className="space-y-4">
                  {(['Hari Ini', 'Kemarin', 'Sebelumnya'] as const).map((groupLabel) => {
                    const list = groupedHistory[groupLabel];
                    if (list.length === 0) return null;
                    return (
                      <section key={groupLabel} className="space-y-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400 px-1">
                          {groupLabel}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {list.map((h) => (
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
                                <div className="text-[11px] text-teal-300 truncate mt-0.5">
                                  {h.lastChapterTitle}
                                  {h.totalPages > 0 ? ` · Hal ${h.pageIndex}/${h.totalPages}` : ''}
                                </div>
                                <div className="mt-1.5 flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleOpenChapter(h.lastChapterSlug, h.lastChapterProvider)}
                                    className="px-2.5 py-1 rounded-lg bg-teal-600/25 hover:bg-teal-600/40 text-teal-200 text-[10px] font-bold cursor-pointer"
                                  >
                                    Lanjut →
                                  </button>
                                  <span className="text-[10px] text-zinc-500 tabular-nums">
                                    {formatClockTime(h.updatedAtMs)}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setHistoryItems(removeComicHistoryEntry(h.key))}
                                title="Hapus dari riwayat"
                                className="min-w-[34px] min-h-[34px] rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}

              {/* Cloud EXP Ledger History */}
              <section className="space-y-2.5 pt-2 border-t border-white/[0.06]">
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
                        <span className="text-[11px] font-bold text-emerald-400 shrink-0 tabular-nums">
                          +{w.expGranted} EXP
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ==================== TAB 4: JELAJAH (BROWSE · GENRES · SEARCH) ==================== */}
          {mainTab === 'browse' && (
            <div className="space-y-4">
              {/* Mobile Global Search Input */}
              <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex sm:hidden gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Cari Manga, Manhwa, Manhua..."
                    className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-[#1a1c24] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setIsSearchActive(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searching || !searchInput.trim()}
                  className="min-h-[42px] px-4 rounded-xl bg-teal-600 disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  {searching ? '...' : 'Cari'}
                </button>
              </form>

              {/* Browse Sub-Tabs: Katalog | Daftar Genre (35) */}
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setBrowseSubTab('catalog');
                      setIsSearchActive(false);
                    }}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                      browseSubTab === 'catalog' && !isSearchActive
                        ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                        : 'text-zinc-400 hover:text-white bg-white/[0.03]'
                    }`}
                  >
                    Katalog Utama
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBrowseSubTab('genres');
                      setIsSearchActive(false);
                    }}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition ${
                      browseSubTab === 'genres'
                        ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                        : 'text-zinc-400 hover:text-white bg-white/[0.03]'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Genre ({COMIC_GENRE_CATALOG.length})</span>
                  </button>
                </div>

                {(activeFilterCount > 0 || isSearchActive) && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="text-[11px] font-semibold text-teal-300 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
              </div>

              {/* SUB-VIEW A: GLOBAL SEARCH RESULTS */}
              {isSearchActive ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-zinc-300">
                      {searching ? (
                        <span>Mencari &ldquo;{lastQuery}&rdquo; di katalog JSTReaders...</span>
                      ) : (
                        <span>
                          Ditemukan <strong className="text-white">{searchResults.length}</strong> komik untuk &ldquo;{lastQuery}&rdquo;
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSearchActive(false)}
                      className="text-xs text-teal-300 font-semibold hover:underline cursor-pointer"
                    >
                      ← Kembali ke Katalog
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-zinc-400 mr-1">Cepat:</span>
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

                  {searching ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                      {Array.from({ length: 12 }).map((_, i) => (
                        <div key={i} className="aspect-[3/4] rounded-xl bg-[#1a1c24] animate-pulse" />
                      ))}
                    </div>
                  ) : searchResults.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                      {searchResults.map((item) => renderComicCard(item, 'sr'))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center text-xs text-zinc-400">
                      Tidak ada komik ditemukan untuk &ldquo;{lastQuery}&rdquo;. Coba kata kunci lain.
                    </div>
                  )}
                </div>
              ) : browseSubTab === 'genres' ? (
                /* SUB-VIEW B: FULL GENRE DIRECTORY */
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-white">Direktori Genre JSTReaders</h3>
                      <p className="text-xs text-zinc-400">
                        Pilih salah satu dari {COMIC_GENRE_CATALOG.length} genre untuk menelusuri katalog Sub Indo.
                      </p>
                    </div>
                    {genreFilter && (
                      <button
                        type="button"
                        onClick={() => applyBrowseFilters({ genre: '' })}
                        className="px-3 py-1.5 rounded-xl bg-white/[0.07] text-xs font-semibold text-zinc-200 cursor-pointer"
                      >
                        Semua Genre
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                    {COMIC_GENRE_CATALOG.map((g) => {
                      const selected = genreFilter === g.slug;
                      return (
                        <button
                          key={g.slug}
                          type="button"
                          onClick={() => applyBrowseFilters({ genre: selected ? '' : g.slug })}
                          className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition ${
                            selected
                              ? 'bg-teal-500/20 border-teal-400/60 text-teal-200'
                              : 'bg-[#1a1c24] border-white/[0.07] text-zinc-200 hover:border-teal-400/40 hover:bg-[#202430]'
                          }`}
                        >
                          <span className="text-xs font-semibold truncate">{g.label}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-teal-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* SUB-VIEW D: CATALOG + GENRE + STATUS + SORT */
                <div className="space-y-4">
                  {/* Format / Tipe Strip */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {KIND_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => applyBrowseFilters({ category: f.id })}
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

                  {/* Genre Quick Strip + Status & Sort Selectors */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => applyBrowseFilters({ genre: '' })}
                        className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer border transition ${
                          !genreFilter
                            ? 'bg-white/15 border-white/25 text-white'
                            : 'bg-[#1a1c24] border-white/[0.05] text-zinc-400 hover:text-white'
                        }`}
                      >
                        Semua Genre
                      </button>
                      {FEATURED_GENRE_SLUGS.map((slug) => {
                        const opt = findComicGenreOption(slug);
                        if (!opt) return null;
                        const active = genreFilter === opt.slug;
                        return (
                          <button
                            key={opt.slug}
                            type="button"
                            onClick={() => applyBrowseFilters({ genre: active ? '' : opt.slug })}
                            className={`min-h-[32px] px-3 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer border transition ${
                              active
                                ? 'bg-teal-500/25 border-teal-400/50 text-teal-200'
                                : 'bg-[#1a1c24] border-white/[0.05] text-zinc-400 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setBrowseSubTab('genres')}
                        className="min-h-[32px] px-3 rounded-lg bg-[#1e212d] border border-white/10 text-[11px] font-semibold text-teal-300 whitespace-nowrap cursor-pointer"
                      >
                        + {COMIC_GENRE_CATALOG.length - FEATURED_GENRE_SLUGS.length} Genre Lainnya
                      </button>
                    </div>

                    {/* Compact Status / Sort Strip */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <select
                        aria-label="Filter status komik"
                        value={statusFilter}
                        onChange={(e) => applyBrowseFilters({ status: e.target.value as ComicStatusFilter })}
                        className="min-h-[34px] px-2.5 rounded-xl bg-[#1a1c24] border border-white/10 font-semibold text-zinc-200 focus:outline-none focus:border-teal-400 cursor-pointer"
                      >
                        {STATUS_FILTERS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Urutkan komik"
                        value={sortMode}
                        onChange={(e) => applyBrowseFilters({ sort: e.target.value as ComicSortMode })}
                        className="min-h-[34px] px-2.5 rounded-xl bg-[#1a1c24] border border-white/10 font-semibold text-zinc-200 focus:outline-none focus:border-teal-400 cursor-pointer"
                      >
                        {SORT_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            Urut: {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Popular Carousel (only on unfiltered Page 1) */}
                  {homePage === 1 && !genreFilter && statusFilter === 'Semua' && homeData?.popular && homeData.popular.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                          <Flame className="w-4 h-4 text-amber-400" />
                          <span>Populer Hari Ini</span>
                        </h3>
                      </div>
                      <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                        {homeData.popular.map((item) => renderComicCard(item, 'pop', true))}
                      </div>
                    </section>
                  )}

                  {/* Main Catalog Grid */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-teal-400" />
                        <span>
                          {activeGenreObj ? `Genre ${activeGenreObj.label}` : 'Katalog Komik'} · Halaman {homePage}
                        </span>
                      </h3>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={loadingHome || homePage <= 1}
                          onClick={() => void loadHome(homePage - 1)}
                          className="min-h-[34px] px-3 rounded-lg bg-[#1e212d] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                        >
                          ← Prev
                        </button>
                        <button
                          type="button"
                          disabled={loadingHome || !homeData?.hasNextPage}
                          onClick={() => void loadHome(homePage + 1)}
                          className="min-h-[34px] px-3 rounded-lg bg-teal-600 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                        >
                          Next →
                        </button>
                      </div>
                    </div>

                    {loadingHome && (!homeData || homeData.latest.length === 0) ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                        {Array.from({ length: 12 }).map((_, i) => (
                          <div key={i} className="aspect-[3/4] rounded-xl bg-[#1a1c24] animate-pulse" />
                        ))}
                      </div>
                    ) : (homeData?.latest?.length || 0) === 0 ? (
                      <div className="rounded-2xl bg-[#1a1c24] border border-white/[0.06] p-8 text-center space-y-3">
                        <Filter className="w-8 h-8 text-zinc-500 mx-auto" />
                        <div className="text-sm font-bold text-white">Tidak Ada Komik Sesuai Filter</div>
                        <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                          Coba ubah kombinasi genre, format, atau status publikasi.
                        </p>
                        <button
                          type="button"
                          onClick={resetAllFilters}
                          className="min-h-[38px] px-4 rounded-xl bg-teal-600 text-xs font-bold text-white cursor-pointer"
                        >
                          Reset Semua Filter
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                        {(homeData?.latest || []).map((item) => renderComicCard(item, 'lat'))}
                      </div>
                    )}
                  </section>
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 5: LAINNYA (MORE / KOMIKKU SETTINGS) ==================== */}
          {mainTab === 'more' && (
            <div className="max-w-3xl mx-auto space-y-5">
              {/* Reader Stats Overview */}
              <div className="rounded-2xl bg-[#161821] border border-white/[0.07] p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="p-2.5 rounded-xl bg-[#1a1c24]">
                  <div className="text-lg font-extrabold text-white tabular-nums">{libraryItems.length}</div>
                  <div className="text-[11px] text-zinc-400">Di Pustaka</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#1a1c24]">
                  <div className="text-lg font-extrabold text-white tabular-nums">{historyItems.length}</div>
                  <div className="text-[11px] text-zinc-400">Riwayat Judul</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#1a1c24]">
                  <div className="text-lg font-extrabold text-teal-300 tabular-nums">{localReadKeys.size}</div>
                  <div className="text-[11px] text-zinc-400">Chapter Dibaca</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#1a1c24]">
                  <div className="text-lg font-extrabold text-emerald-400 tabular-nums">{watchedEpisodes.length}</div>
                  <div className="text-[11px] text-zinc-400">Klaim +100 EXP</div>
                </div>
              </div>

              {/* Default Reader Settings */}
              <section className="rounded-2xl bg-[#161821] border border-white/[0.07] p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-teal-400" />
                  <span>Pengaturan Pembaca JSTReaders</span>
                </h3>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-300">Mode Baca Default</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'webtoon', label: 'Webtoon (Gulir Vertikal)' },
                        { id: 'paged-ltr', label: 'Halaman Kiri → Kanan' },
                        { id: 'paged-rtl', label: 'Manga Kanan → Kiri' }
                      ] as { id: ComicReadingMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => updateDefaultReaderSettings({ mode: m.id })}
                        className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                          readerSettings.mode === m.id
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-[#1a1c24] border-white/10 text-zinc-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-zinc-300">Latar Belakang Pembaca</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'amoled', label: 'AMOLED Hitam' },
                        { id: 'dark', label: 'Gelap Abu' },
                        { id: 'sepia', label: 'Sepia Hangat' }
                      ] as { id: ComicReaderBgTone; label: string }[]
                    ).map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => updateDefaultReaderSettings({ bgTone: bg.id })}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                          readerSettings.bgTone === bg.id
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-[#1a1c24] border-white/10 text-zinc-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        {bg.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                    <span>Lebar Halaman Default</span>
                    <span className="text-teal-300 tabular-nums">{readerSettings.widthPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min={55}
                    max={100}
                    step={5}
                    value={readerSettings.widthPercent}
                    onChange={(e) => updateDefaultReaderSettings({ widthPercent: Number(e.target.value) })}
                    className="w-full accent-teal-400 cursor-pointer"
                  />
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                  <span className="text-xs font-semibold text-zinc-300">Tampilkan Indikator Halaman</span>
                  <input
                    type="checkbox"
                    checked={readerSettings.showPageIndicator}
                    onChange={(e) => updateDefaultReaderSettings({ showPageIndicator: e.target.checked })}
                    className="w-4 h-4 accent-teal-400 cursor-pointer"
                  />
                </label>
              </section>

              {/* Backup (Owner Only) & Cache Maintenance */}
              <section className="rounded-2xl bg-[#161821] border border-white/[0.07] p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-white">
                  {isOwnerAdmin ? 'Cadangan & Pemeliharaan Data' : 'Pemeliharaan Data'}
                </h3>
                <div className={`grid grid-cols-1 ${isOwnerAdmin ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                  {isOwnerAdmin && (
                    <button
                      type="button"
                      onClick={handleExportLibraryJson}
                      className="min-h-[44px] px-4 rounded-xl bg-[#1a1c24] hover:bg-[#222531] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-teal-400" />
                      <span>Ekspor Cadangan (JSON)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      clearComicClientCache();
                      void loadHome(1);
                      pushBanner('Cache katalog dibersihkan & dimuat ulang.');
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1a1c24] hover:bg-[#222531] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4 text-teal-400" />
                    <span>Segarkan Cache Katalog</span>
                  </button>
                </div>
              </section>

              {onExitComics && (
                <button
                  type="button"
                  onClick={onExitComics}
                  className="w-full min-h-[48px] px-5 rounded-2xl bg-gradient-to-r from-teal-500 to-blue-600 hover:brightness-110 text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Kembali ke Ruang Obrolan Chatroom</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* ==================== MOBILE KOMIKKU 5-TAB BOTTOM BAR (< md) ==================== */}
        <nav
          aria-label="Navigasi Komikku"
          className="md:hidden shrink-0 bg-[#151720] border-t border-white/[0.08] px-1 pt-1.5 pb-safe"
        >
          <div className="grid grid-cols-5 h-14 items-center">
            {KOMIKKU_TABS.map((t) => {
              const Icon = t.icon;
              const active = mainTab === t.id;
              return (
                <button
                  key={`mob:${t.id}`}
                  type="button"
                  onClick={() => setMainTab(t.id)}
                  className="min-h-[46px] flex flex-col items-center justify-center gap-1 cursor-pointer select-none"
                >
                  <span
                    className={`px-3.5 py-1 rounded-full transition flex items-center justify-center ${
                      active ? 'bg-teal-500/25 text-teal-200' : 'text-zinc-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap leading-none ${
                      active ? 'text-teal-200' : 'text-zinc-400'
                    }`}
                  >
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* ==================== KOMIKKU FILTER & GENRE MODAL SHEET ==================== */}
      {showFilterModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowFilterModal(false)}
        >
          <div
            className="w-full sm:max-w-2xl max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#161821] border border-white/12 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-teal-400" />
                <h3 className="text-sm font-bold text-white">Filter & Genre JSTReaders</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetAllFilters();
                    setShowFilterModal(false);
                  }}
                  className="text-xs font-semibold text-teal-300 hover:underline cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setShowFilterModal(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto oc-scrollbar p-4 sm:p-5 space-y-5">
              {/* Sort */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-zinc-300">Urutan</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {SORT_OPTIONS.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => applyBrowseFilters({ sort: o.id })}
                      className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                        sortMode === o.id
                          ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                          : 'bg-[#1a1c24] border-white/10 text-zinc-300'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status & Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-300">Status Publikasi</div>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUS_FILTERS.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => applyBrowseFilters({ status: s.id })}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                          statusFilter === s.id
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-[#1a1c24] border-white/10 text-zinc-300'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-300">Format Komik</div>
                  <div className="flex flex-wrap gap-1.5">
                    {KIND_FILTERS.map((k) => (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => applyBrowseFilters({ category: k.id })}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                          kindFilter === k.id
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-[#1a1c24] border-white/10 text-zinc-300'
                        }`}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Genres */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-zinc-300">
                    Genre ({COMIC_GENRE_CATALOG.length})
                  </div>
                  {genreFilter && (
                    <button
                      type="button"
                      onClick={() => applyBrowseFilters({ genre: '' })}
                      className="text-[11px] text-teal-300 cursor-pointer"
                    >
                      Hapus Genre
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COMIC_GENRE_CATALOG.map((g) => {
                    const active = genreFilter === g.slug;
                    return (
                      <button
                        key={g.slug}
                        type="button"
                        onClick={() => {
                          applyBrowseFilters({ genre: active ? '' : g.slug });
                          setShowFilterModal(false);
                        }}
                        className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                          active
                            ? 'bg-teal-500/25 border-teal-400/60 text-teal-200'
                            : 'bg-[#1a1c24] border-white/[0.08] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-white/[0.07] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowFilterModal(false)}
                className="min-h-[40px] px-5 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                Terapkan Filter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
