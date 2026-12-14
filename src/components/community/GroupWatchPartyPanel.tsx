import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Crown,
  Lock,
  Power,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Unlock,
  Users
} from 'lucide-react';
import {
  fetchComicChapter,
  fetchComicSeriesDetail,
  searchComicCatalog
} from '../../services/comicService';
import type {
  ComicCardItem,
  ComicChapterData,
  ComicProviderId,
  ComicSeriesDetail
} from '../../shared/comicTypes';
import type {
  ChatGroupRecord,
  ChatMessageRecord,
  CommunityMediaKind,
  PublicProfile,
  WatchPartyState
} from '../../services/communityService';
import {
  clearWatchPartyState,
  formatFriendlyError,
  subscribeWatchPartyState,
  upsertWatchPartyState
} from '../../services/communityService';
import { ComicChapterReader } from './ComicChapterReader';
import { ComicResilientImage } from './ComicSharedUi';

interface GroupWatchPartyPanelProps {
  group: ChatGroupRecord;
  profile: PublicProfile;
  isAdmin: boolean;
  isVerifiedOwnerAdmin?: boolean;
  isModerator: boolean;
  isMuted: boolean;
  messages: ChatMessageRecord[];
  watchedEpisodeKeys: Set<string>;
  onSendChatMessage: (text: string) => Promise<void>;
  onBrowseCatalog: () => void;
  onExpGranted?: (exp: number, seriesTitle: string, episodeTitle: string) => void;
}

const VALID_COMIC_PROVIDERS: ReadonlySet<ComicProviderId> = new Set([
  'sanka-komiku',
  'direct-komiku',
  'sanka-komikindo',
  'direct-komikindo',
  'sanka-bacakomik',
  'direct-bacakomik',
  'sanka-shinigami'
]);

function parseProviderHint(serverName?: string): ComicProviderId | undefined {
  if (!serverName) return undefined;
  return VALID_COMIC_PROVIDERS.has(serverName as ComicProviderId)
    ? (serverName as ComicProviderId)
    : undefined;
}

export const GroupWatchPartyPanel: React.FC<GroupWatchPartyPanelProps> = ({
  group,
  profile,
  isAdmin,
  isVerifiedOwnerAdmin = false,
  isModerator,
  isMuted,
  messages,
  watchedEpisodeKeys,
  onSendChatMessage,
  onBrowseCatalog,
  onExpGranted
}) => {
  const [partyState, setPartyState] = useState<WatchPartyState | null>(null);
  const [chapterData, setChapterData] = useState<ComicChapterData | null>(null);
  const [seriesType, setSeriesType] = useState<
    Exclude<CommunityMediaKind, 'Donghua' | 'Anime' | 'Movie' | 'Drakor' | 'Special'>
  >('Manhwa');
  const [loadingChapter, setLoadingChapter] = useState(false);

  // Quick Chapter Picker inside Baca Bareng
  const [showPicker, setShowPicker] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchItems, setSearchItems] = useState<ComicCardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [pickedSeries, setPickedSeries] = useState<ComicSeriesDetail | null>(null);
  const [loadingPickedSeries, setLoadingPickedSeries] = useState(false);

  // Live Baca Bareng Group Chat
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastBroadcastPageRef = useRef<{ chapterSlug: string; page: number; ts: number }>({
    chapterSlug: '',
    page: 0,
    ts: 0
  });

  useEffect(() => {
    const unsub = subscribeWatchPartyState(group.id, (st) => {
      setPartyState(st);
    });
    return () => unsub();
  }, [group.id]);

  // Whenever synced chapterSlug or provider hint changes, load chapter pages seamlessly
  const loadedSyncKeyRef = useRef<string>('');
  useEffect(() => {
    const chSlug = partyState?.episodeSlug || '';
    const providerHint = parseProviderHint(partyState?.serverName);
    const syncKey = chSlug ? `${providerHint || 'auto'}:${chSlug}` : '';
    if (!syncKey) {
      setChapterData(null);
      loadedSyncKeyRef.current = '';
      return;
    }
    if (loadedSyncKeyRef.current === syncKey) {
      return;
    }
    loadedSyncKeyRef.current = syncKey;
    let cancelled = false;
    setLoadingChapter(true);
    setErrorMsg(null);

    void fetchComicChapter({
      chapterSlug: chSlug,
      providerHint,
      seriesSlugHint: partyState?.seriesSlug,
      seriesTitleHint: partyState?.seriesTitle
    })
      .then((ch) => {
        if (cancelled) return;
        setChapterData({
          ...ch,
          seriesSlug: ch.seriesSlug || partyState?.seriesSlug || '',
          seriesTitle:
            ch.seriesTitle && ch.seriesTitle !== 'Komik'
              ? ch.seriesTitle
              : partyState?.seriesTitle || ch.seriesTitle,
          coverUrl: ch.coverUrl || partyState?.posterUrl || ''
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(formatFriendlyError(err, 'Gagal memuat gambar chapter Baca Bareng.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingChapter(false);
      });

    return () => {
      cancelled = true;
    };
  }, [partyState?.episodeSlug, partyState?.serverName, partyState?.seriesSlug, partyState?.seriesTitle, partyState?.posterUrl]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  // Strictly Moderator & Admin (staff) can initiate, switch chapters, sync page, or close Baca Bareng.
  const canManageParty = isAdmin || isModerator;
  const canControlSync = Boolean(!isMuted && canManageParty);

  const handleBroadcastPage = (pageIndex: number) => {
    if (!partyState || !canControlSync) return;
    const now = Date.now();
    const prev = lastBroadcastPageRef.current;
    if (
      prev.chapterSlug === partyState.episodeSlug &&
      prev.page === pageIndex &&
      now - prev.ts < 800
    ) {
      return;
    }
    lastBroadcastPageRef.current = {
      chapterSlug: partyState.episodeSlug,
      page: pageIndex,
      ts: now
    };

    void upsertWatchPartyState({
      groupId: group.id,
      actor: profile,
      seriesSlug: partyState.seriesSlug,
      seriesTitle: partyState.seriesTitle,
      episodeSlug: partyState.episodeSlug,
      episodeTitle: partyState.episodeTitle,
      posterUrl: partyState.posterUrl,
      streamUrl: partyState.streamUrl,
      embedUrl: partyState.embedUrl,
      streamKind: 'iframe',
      serverName: partyState.serverName,
      resolution: 'Auto',
      isPlaying: true,
      positionSec: Math.max(1, Math.floor(pageIndex)),
      playbackRate: 1,
      actorIsStaff: canManageParty
    }).catch((err) => {
      setErrorMsg(formatFriendlyError(err, 'Gagal menyinkronkan halaman Baca Bareng.'));
    });
  };

  const handleSwitchChapterInParty = async (params: {
    chapterSlug: string;
    chapterTitle?: string;
    seriesSlug?: string;
    seriesTitle?: string;
    coverUrl?: string;
    provider?: ComicProviderId;
    type?: Exclude<CommunityMediaKind, 'Donghua' | 'Anime' | 'Movie' | 'Drakor' | 'Special'>;
  }) => {
    if (!canControlSync || isMuted) return;
    setLoadingChapter(true);
    setErrorMsg(null);
    try {
      const ch = await fetchComicChapter({
        chapterSlug: params.chapterSlug,
        providerHint: params.provider,
        seriesSlugHint: params.seriesSlug || partyState?.seriesSlug,
        seriesTitleHint: params.seriesTitle || partyState?.seriesTitle
      });
      if (params.type) setSeriesType(params.type);
      await upsertWatchPartyState({
        groupId: group.id,
        actor: profile,
        seriesSlug: params.seriesSlug || ch.seriesSlug || params.chapterSlug,
        seriesTitle: params.seriesTitle || ch.seriesTitle || 'JST Readers',
        episodeSlug: ch.chapterSlug,
        episodeTitle: params.chapterTitle || ch.chapterTitle || 'Chapter',
        posterUrl: params.coverUrl || ch.coverUrl || partyState?.posterUrl || '',
        streamUrl: 'https://komiku.org/',
        embedUrl: '',
        streamKind: 'iframe',
        serverName: ch.provider,
        resolution: 'Auto',
        isPlaying: true,
        positionSec: 1,
        playbackRate: 1,
        actorIsStaff: canManageParty
      });
      setChapterData(ch);
      loadedSyncKeyRef.current = `${ch.provider}:${ch.chapterSlug}`;
      setShowPicker(false);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengganti chapter Baca Bareng.'));
    } finally {
      setLoadingChapter(false);
    }
  };

  const handleToggleHostOnly = async () => {
    if (!partyState || !canManageParty || isMuted) return;
    try {
      await upsertWatchPartyState({
        groupId: group.id,
        actor: profile,
        seriesSlug: partyState.seriesSlug,
        seriesTitle: partyState.seriesTitle,
        episodeSlug: partyState.episodeSlug,
        episodeTitle: partyState.episodeTitle,
        posterUrl: partyState.posterUrl,
        streamUrl: partyState.streamUrl,
        embedUrl: partyState.embedUrl,
        streamKind: 'iframe',
        serverName: partyState.serverName,
        resolution: 'Auto',
        isPlaying: true,
        positionSec: partyState.positionSec,
        playbackRate: 1,
        hostOnlyControl: !partyState.hostOnlyControl,
        actorIsStaff: canManageParty
      });
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengubah izin kontrol Baca Bareng.'));
    }
  };

  const handleCloseParty = async () => {
    if (!canManageParty) return;
    try {
      await clearWatchPartyState(group.id);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengakhiri sesi Baca Bareng.'));
    }
  };

  const handleQuickSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQ.trim();
    if (!q) return;
    setSearching(true);
    setPickedSeries(null);
    setErrorMsg(null);
    try {
      const res = await searchComicCatalog(q, 1);
      setSearchItems(res.items);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mencari judul komik Sub Indo.'));
    } finally {
      setSearching(false);
    }
  };

  const handlePickSeries = async (slug: string, providerHint?: ComicProviderId, titleHint?: string) => {
    setLoadingPickedSeries(true);
    setErrorMsg(null);
    try {
      const detail = await fetchComicSeriesDetail(slug, providerHint, titleHint);
      setPickedSeries(detail);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat daftar chapter komik.'));
    } finally {
      setLoadingPickedSeries(false);
    }
  };

  const handleSendMiniChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean || sendingChat || isMuted) return;
    setSendingChat(true);
    try {
      await onSendChatMessage(clean);
      setChatText('');
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengirim pesan Baca Bareng.'));
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#121318] text-[#f2f3f5] overflow-y-auto p-3 sm:p-4 space-y-3">
      {/* Top Baca Bareng Status Header */}
      <div className="rounded-xl bg-[#1a1c24] border border-white/[0.08] p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-teal-500/20 border border-teal-500/40 text-teal-300 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                Baca Bareng Grup — {group.name}
              </h3>
              {partyState && (
                <span className="text-[11px] font-semibold text-emerald-400">
                  ● Sinkron Live
                </span>
              )}
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              {partyState
                ? `Host: ${partyState.hostName} · ${partyState.seriesTitle} — ${partyState.episodeTitle} (Hal. ${Math.max(1, Math.round(partyState.positionSec || 1))})`
                : canManageParty
                  ? 'Belum ada komik aktif di grup ini. Pilih chapter untuk mulai Baca Bareng!'
                  : 'Belum ada sesi Baca Bareng berlangsung. Kamu dapat ikut membaca saat Moderator atau Admin memulainya.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canControlSync ? (
            <button
              type="button"
              onClick={() => setShowPicker((p) => !p)}
              className="min-h-[36px] px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{partyState ? 'Ganti Chapter' : 'Pilih Komik'}</span>
            </button>
          ) : (
            <span className="min-h-[34px] px-2.5 rounded-lg bg-[#242733] text-zinc-300 text-[11px] font-medium inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-300" />
              <span>Mengikuti Host</span>
            </span>
          )}

          {partyState && canManageParty && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleHostOnly()}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#242733] hover:bg-[#2f3342] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition"
                title="Status kontrol khusus staff"
              >
                {partyState.hostOnlyControl ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-300" />
                    <span>Kunci Host</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Staff Bebas</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleCloseParty()}
                className="min-h-[36px] px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                title="Akhiri Sesi Baca Bareng"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Tutup Sesi</span>
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="underline text-[11px] text-rose-200 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Quick Inline Chapter Picker Drawer (Strictly Moderator & Admin) */}
      {canControlSync && (showPicker || !partyState) && (
        <div className="rounded-xl bg-[#1a1c24] border border-white/[0.08] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              Cari Manhwa / Manga / Manhua Sub Indo untuk Baca Bareng
            </span>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="text-xs font-semibold text-teal-300 hover:underline cursor-pointer"
            >
              Atau Buka JST Readers →
            </button>
          </div>

          <form onSubmit={(e) => void handleQuickSearch(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Misal: Solo Leveling, Nano Machine, Lookism, One Piece..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[#11131a] border border-white/10 text-xs text-white focus:outline-none focus:border-teal-400"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQ.trim()}
              className="min-h-[40px] px-4 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
            >
              {searching ? 'Mencari...' : 'Cari'}
            </button>
          </form>

          {loadingPickedSeries && (
            <div className="text-xs text-zinc-400">Memuat daftar chapter...</div>
          )}

          {pickedSeries ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-white truncate">{pickedSeries.title}</div>
                <button
                  type="button"
                  onClick={() => setPickedSeries(null)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer shrink-0"
                >
                  ← Kembali ke hasil cari
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {pickedSeries.chapters.map((ch) => (
                  <button
                    key={`${ch.provider}:${ch.slug}`}
                    type="button"
                    disabled={loadingChapter || !canControlSync}
                    onClick={() =>
                      void handleSwitchChapterInParty({
                        chapterSlug: ch.slug,
                        chapterTitle: ch.title,
                        seriesSlug: pickedSeries.slug,
                        seriesTitle: pickedSeries.title,
                        coverUrl: pickedSeries.coverUrl,
                        provider: ch.provider || pickedSeries.provider,
                        type: pickedSeries.type
                      })
                    }
                    className="min-h-[38px] px-2 rounded-lg bg-[#242733] hover:bg-teal-600 text-xs font-medium text-white truncate cursor-pointer transition"
                  >
                    Ch. {ch.chapterNumber}
                  </button>
                ))}
              </div>
            </div>
          ) : searchItems.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
              {searchItems.map((item) => (
                <button
                  key={`${item.provider}:${item.slug}`}
                  type="button"
                  onClick={() => void handlePickSeries(item.slug, item.provider, item.title)}
                  className="rounded-lg bg-[#242733] hover:bg-[#2f3342] p-2 text-left flex items-center gap-2.5 cursor-pointer transition"
                >
                  <div className="w-10 h-14 rounded bg-[#11131a] overflow-hidden shrink-0 flex items-center justify-center">
                    <ComicResilientImage
                      src={item.coverUrl}
                      fallbackUrls={item.fallbackCoverUrls}
                      refererHint={item.sourceBaseUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white line-clamp-2">{item.title}</div>
                    <div className="text-[11px] text-teal-300 mt-0.5 truncate">
                      {item.type} · {item.latestChapter}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* Main Split Stage: Synchronized Comic Reader (Left 8 cols) + Live Group Chat (Right 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Left Reader Stage */}
        <div className="lg:col-span-8 flex flex-col min-h-[460px] lg:min-h-[580px] rounded-xl overflow-hidden border border-white/[0.08] bg-[#0e1015]">
          {partyState && chapterData ? (
            <ComicChapterReader
              chapter={chapterData}
              mediaKind={seriesType}
              profile={profile}
              isMuted={isMuted}
              isVerifiedAdmin={isVerifiedOwnerAdmin}
              isStaff={canManageParty}
              readEpisodeKeys={watchedEpisodeKeys}
              onBackToSeries={() => {
                if (canControlSync) setShowPicker(true);
              }}
              onNavigateChapter={(nextSlug, providerHint) => {
                if (!canControlSync) return;
                void handleSwitchChapterInParty({
                  chapterSlug: nextSlug,
                  seriesSlug: chapterData.seriesSlug || partyState.seriesSlug,
                  seriesTitle: chapterData.seriesTitle || partyState.seriesTitle,
                  coverUrl: chapterData.coverUrl || partyState.posterUrl,
                  provider: providerHint || chapterData.provider
                });
              }}
              onSwitchMirror={(provider, chSlug) => {
                if (canControlSync) {
                  void handleSwitchChapterInParty({
                    chapterSlug: chSlug,
                    seriesSlug: chapterData.seriesSlug || partyState.seriesSlug,
                    seriesTitle: chapterData.seriesTitle || partyState.seriesTitle,
                    coverUrl: chapterData.coverUrl || partyState.posterUrl,
                    provider
                  });
                } else {
                  setLoadingChapter(true);
                  void fetchComicChapter({
                    chapterSlug: chSlug,
                    providerHint: provider,
                    seriesSlugHint: chapterData.seriesSlug,
                    seriesTitleHint: chapterData.seriesTitle
                  })
                    .then((ch) => setChapterData(ch))
                    .catch((err) => setErrorMsg(formatFriendlyError(err, 'Gagal ganti server gambar.')))
                    .finally(() => setLoadingChapter(false));
                }
              }}
              onExpGranted={onExpGranted}
              readingPartyMode
              canControlSync={canControlSync}
              remotePageIndex={Math.max(1, Math.round(partyState.positionSec || 1))}
              onBroadcastPage={handleBroadcastPage}
            />
          ) : loadingChapter ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <RefreshCw className="w-8 h-8 text-teal-400 animate-spin" />
              <div className="text-xs font-semibold text-zinc-300">
                Memuat halaman chapter Baca Bareng...
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2.5">
              {canManageParty ? (
                <>
                  <BookOpen className="w-10 h-10 text-teal-400 opacity-85" />
                  <div className="text-sm font-bold text-white">Ruang Baca Bareng Siap Digunakan</div>
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Cari Manhwa, Manhua, atau Manga Sub Indo di kotak di atas atau klik &ldquo;Baca Bareng&rdquo; dari halaman JST Readers untuk membaca bersama anggota grup.
                  </p>
                </>
              ) : (
                <>
                  <Lock className="w-10 h-10 text-amber-400 opacity-85" />
                  <div className="text-sm font-bold text-white">Belum Ada Baca Bareng Aktif</div>
                  <p className="text-xs text-zinc-400 max-w-sm">
                    Memulai Baca Bareng hanya dapat dilakukan oleh Moderator atau Admin. Kamu bisa langsung ikut membaca secara sinkron begitu sesi dibuka.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Live Group Chat Feed */}
        <div className="lg:col-span-4 rounded-xl bg-[#1a1c24] border border-white/[0.08] flex flex-col min-h-[320px] max-h-[600px]">
          <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between">
            <span className="text-xs font-bold text-white">Obrolan Baca Bareng (#{group.name})</span>
            {partyState && (
              <span className="text-[11px] text-zinc-400 inline-flex items-center gap-1">
                <Crown className="w-3 h-3 text-amber-300" />
                {partyState.hostName}
              </span>
            )}
          </div>

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="text-center py-8 text-xs text-zinc-500">
                Belum ada pesan di grup ini. Mulai diskusi chapter sekarang!
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="rounded-lg bg-[#242733]/75 px-2.5 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold truncate ${
                        m.isDaoSovereign ? 'text-amber-300' : 'text-[#f2f3f5]'
                      }`}
                    >
                      {m.senderName}
                    </span>
                    <span className="text-[10px] text-zinc-500 tabular-nums">
                      Lv.{m.isDaoSovereign ? '99999' : m.senderLevel}
                    </span>
                  </div>
                  {m.text && (
                    <p className="text-xs text-zinc-200 break-words whitespace-pre-wrap">{m.text}</p>
                  )}
                  {m.messageType === 'sticker' && m.stickerId && !m.text && (
                    <p className="text-[11px] italic text-zinc-400">[Mengirim stiker]</p>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={(e) => void handleSendMiniChat(e)} className="p-2.5 border-t border-white/[0.08] flex gap-2">
            {isMuted ? (
              <div className="flex-1 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-200 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Akun Anda sedang di-mute.</span>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={500}
                  placeholder="Komentar chapter (+25 EXP)..."
                  className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#11131a] border border-white/10 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-teal-400"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="min-h-[38px] px-3 rounded-lg bg-teal-600 hover:bg-teal-500 disabled:opacity-45 text-white flex items-center justify-center cursor-pointer"
                  title="Kirim pesan"
                >
                  <Send className="w-4 h-4" />
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
