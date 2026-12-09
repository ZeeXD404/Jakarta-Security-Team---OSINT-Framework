import React, { useEffect, useRef, useState } from 'react';
import {
  Crown,
  Film,
  Lock,
  Power,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Tv,
  Unlock,
  Users
} from 'lucide-react';
import {
  fetchAnimeEpisodeWatch,
  fetchAnimeSeriesDetail,
  searchAnimeCatalog
} from '../../services/animeService';
import type {
  AnimeCardItem,
  AnimeProviderId,
  AnimeSeriesDetail,
  AnimeStreamMirror,
  AnimeWatchData
} from '../../shared/anichinTypes';
import type {
  ChatGroupRecord,
  ChatMessageRecord,
  PublicProfile,
  WatchPartyState
} from '../../services/communityService';
import {
  clearWatchPartyState,
  formatFriendlyError,
  subscribeWatchPartyState,
  upsertWatchPartyState
} from '../../services/communityService';
import { AnimePlayer } from './AnimePlayer';

interface GroupWatchPartyPanelProps {
  group: ChatGroupRecord;
  profile: PublicProfile;
  isAdmin: boolean;
  isModerator: boolean;
  isMuted: boolean;
  messages: ChatMessageRecord[];
  watchedEpisodeKeys: Set<string>;
  onSendChatMessage: (text: string) => Promise<void>;
  onBrowseCatalog: () => void;
  onExpGranted?: (exp: number, seriesTitle: string, episodeTitle: string) => void;
}

export const GroupWatchPartyPanel: React.FC<GroupWatchPartyPanelProps> = ({
  group,
  profile,
  isAdmin,
  isModerator,
  isMuted,
  messages,
  watchedEpisodeKeys,
  onSendChatMessage,
  onBrowseCatalog,
  onExpGranted
}) => {
  const [partyState, setPartyState] = useState<WatchPartyState | null>(null);
  const [watchData, setWatchData] = useState<AnimeWatchData | null>(null);
  const [activeMirrorIndex, setActiveMirrorIndex] = useState(0);
  const [loadingEpisode, setLoadingEpisode] = useState(false);

  // Quick Episode Drawer inside Nobar
  const [showPicker, setShowPicker] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchItems, setSearchItems] = useState<AnimeCardItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [pickedSeries, setPickedSeries] = useState<AnimeSeriesDetail | null>(null);
  const [loadingPickedSeries, setLoadingPickedSeries] = useState(false);

  // Nobar Mini Live Chat
  const [chatText, setChatText] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeWatchPartyState(group.id, (st) => {
      setPartyState(st);
    });
    return () => unsub();
  }, [group.id]);

  // Whenever synced episodeSlug changes, fetch full mirror list & episodes locally
  const loadedEpisodeSlugRef = useRef<string>('');
  useEffect(() => {
    const epSlug = partyState?.episodeSlug || '';
    if (!epSlug) {
      setWatchData(null);
      loadedEpisodeSlugRef.current = '';
      return;
    }
    if (loadedEpisodeSlugRef.current === epSlug) {
      return;
    }
    loadedEpisodeSlugRef.current = epSlug;
    let cancelled = false;
    setLoadingEpisode(true);

    void fetchAnimeEpisodeWatch(epSlug)
      .then((wd) => {
        if (cancelled) return;
        setWatchData(wd);
        const matchIdx = wd.mirrors.findIndex(
          (m) =>
            (partyState?.streamUrl && m.directVideoUrl === partyState.streamUrl) ||
            (partyState?.embedUrl && m.embedUrl === partyState.embedUrl) ||
            (partyState?.serverName && m.serverName === partyState.serverName)
        );
        if (matchIdx >= 0) {
          setActiveMirrorIndex(matchIdx);
        } else {
          const directIdx = wd.mirrors.findIndex((m) => m.streamKind !== 'iframe');
          setActiveMirrorIndex(directIdx >= 0 ? directIdx : 0);
        }
      })
      .catch(() => {
        if (!cancelled && partyState) {
          // Fallback synthetic watchData from synced WatchPartyState so members still see stream
          setWatchData({
            episodeSlug: partyState.episodeSlug,
            seriesSlug: partyState.seriesSlug,
            seriesTitle: partyState.seriesTitle,
            episodeTitle: partyState.episodeTitle,
            posterUrl: partyState.posterUrl,
            prevEpisodeSlug: '',
            nextEpisodeSlug: '',
            episodes: [],
            sourceBaseUrl: '',
            mirrors: [
              {
                id: 'synced_1',
                label: `${partyState.serverName} ${partyState.resolution}`.trim(),
                serverName: partyState.serverName,
                resolution: partyState.resolution,
                embedUrl: partyState.embedUrl || partyState.streamUrl,
                directVideoUrl: partyState.streamUrl,
                streamKind: partyState.streamKind
              }
            ]
          });
          setActiveMirrorIndex(0);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingEpisode(false);
      });

    return () => {
      cancelled = true;
    };
  }, [partyState]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  // Strictly Moderator & Admin (staff) can initiate, switch episodes, control playback, or end Nobar.
  // Regular members can only watch when a Nobar session is actively running.
  const canManageNobar = isAdmin || isModerator;
  const canControlPlayback = Boolean(!isMuted && canManageNobar);

  const handleBroadcastPlayback = (patch: {
    isPlaying: boolean;
    positionSec: number;
    playbackRate: number;
    mirror?: AnimeStreamMirror;
  }) => {
    if (!partyState || !canControlPlayback) return;
    const mirror = patch.mirror || watchData?.mirrors[activeMirrorIndex];
    void upsertWatchPartyState({
      groupId: group.id,
      actor: profile,
      seriesSlug: partyState.seriesSlug,
      seriesTitle: partyState.seriesTitle,
      episodeSlug: partyState.episodeSlug,
      episodeTitle: partyState.episodeTitle,
      posterUrl: partyState.posterUrl,
      streamUrl: mirror?.directVideoUrl || partyState.streamUrl,
      embedUrl: mirror?.embedUrl || partyState.embedUrl,
      streamKind: mirror?.streamKind || partyState.streamKind,
      serverName: mirror?.serverName || partyState.serverName,
      resolution: mirror?.resolution || partyState.resolution,
      isPlaying: patch.isPlaying,
      positionSec: patch.positionSec,
      playbackRate: patch.playbackRate,
      actorIsStaff: canManageNobar
    }).catch((err) => {
      setErrorMsg(formatFriendlyError(err, 'Gagal menyinkronkan status Nobar.'));
    });
  };

  const handleSwitchEpisodeInNobar = async (
    nextEpSlug: string,
    seriesSlugOverride?: string,
    seriesTitleOverride?: string,
    posterOverride?: string,
    providerHint?: AnimeProviderId
  ) => {
    if (!canControlPlayback || isMuted) return;
    setLoadingEpisode(true);
    setErrorMsg(null);
    try {
      const wd = await fetchAnimeEpisodeWatch(nextEpSlug, providerHint);
      const directIdx = wd.mirrors.findIndex((m) => m.streamKind !== 'iframe');
      const mirror = wd.mirrors[directIdx >= 0 ? directIdx : 0] || wd.mirrors[0];
      if (!mirror) {
        throw new Error('Mirror video episode ini tidak tersedia.');
      }
      await upsertWatchPartyState({
        groupId: group.id,
        actor: profile,
        seriesSlug: seriesSlugOverride || wd.seriesSlug || nextEpSlug,
        seriesTitle: seriesTitleOverride || wd.seriesTitle || 'Anime / Donghua',
        episodeSlug: wd.episodeSlug,
        episodeTitle: wd.episodeTitle,
        posterUrl: posterOverride || wd.posterUrl || '',
        streamUrl: mirror.directVideoUrl || '',
        embedUrl: mirror.embedUrl || '',
        streamKind: mirror.streamKind,
        serverName: mirror.serverName,
        resolution: mirror.resolution,
        isPlaying: true,
        positionSec: 0,
        playbackRate: partyState?.playbackRate || 1,
        actorIsStaff: canManageNobar
      });
      setShowPicker(false);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengganti episode Nobar.'));
    } finally {
      setLoadingEpisode(false);
    }
  };

  const handleToggleHostOnly = async () => {
    if (!partyState || !canManageNobar || isMuted) return;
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
        streamKind: partyState.streamKind,
        serverName: partyState.serverName,
        resolution: partyState.resolution,
        isPlaying: partyState.isPlaying,
        positionSec: partyState.positionSec,
        playbackRate: partyState.playbackRate,
        hostOnlyControl: !partyState.hostOnlyControl,
        actorIsStaff: canManageNobar
      });
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengubah izin kontrol Nobar.'));
    }
  };

  const handleCloseNobar = async () => {
    if (!canManageNobar) return;
    try {
      await clearWatchPartyState(group.id);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengakhiri Nobar.'));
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
      const res = await searchAnimeCatalog(q, 1);
      setSearchItems(res.items);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mencari judul anime/donghua.'));
    } finally {
      setSearching(false);
    }
  };

  const handlePickSeries = async (slug: string, providerHint?: AnimeProviderId) => {
    setLoadingPickedSeries(true);
    setErrorMsg(null);
    try {
      const detail = await fetchAnimeSeriesDetail(slug, providerHint);
      setPickedSeries(detail);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memuat episode seri.'));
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
      setErrorMsg(formatFriendlyError(err, 'Gagal mengirim pesan Nobar.'));
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#313338] text-[#f2f3f5] overflow-y-auto p-3 sm:p-4 space-y-3">
      {/* Top Nobar Status Header */}
      <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                Nobar Grup — {group.name}
              </h3>
              {partyState && (
                <span className="text-[11px] font-semibold text-emerald-400">
                  ● Sinkron Live
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#949ba4] truncate">
              {partyState
                ? `Host: ${partyState.hostName} · ${partyState.episodeTitle}`
                : canManageNobar
                  ? 'Belum ada tayangan aktif di grup ini. Pilih episode untuk mulai Nobar!'
                  : 'Belum ada Nobar berlangsung. Kamu dapat ikut menonton saat Moderator atau Admin memulai Nobar.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canControlPlayback ? (
            <button
              type="button"
              onClick={() => setShowPicker((p) => !p)}
              className="min-h-[36px] px-3 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Tv className="w-3.5 h-3.5" />
              <span>{partyState ? 'Ganti Tayangan' : 'Pilih Episode'}</span>
            </button>
          ) : (
            <span className="min-h-[34px] px-2.5 rounded-lg bg-[#2b2d31] text-[#b5bac1] text-[11px] font-medium inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-300" />
              <span>Mode Penonton</span>
            </span>
          )}

          {partyState && canManageNobar && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleHostOnly()}
                className="min-h-[36px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-xs font-medium text-[#dbdee1] inline-flex items-center gap-1.5 transition"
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
                onClick={() => void handleCloseNobar()}
                className="min-h-[36px] px-2.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                title="Hentikan Sesi Nobar"
              >
                <Power className="w-3.5 h-3.5" />
                <span>Tutup Nobar</span>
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
            className="underline text-[11px] text-rose-200"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Quick Inline Episode Picker Drawer (Strictly Moderator & Admin) */}
      {canControlPlayback && (showPicker || !partyState) && (
        <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              Cari Anime / Donghua untuk Nobar
            </span>
            <button
              type="button"
              onClick={onBrowseCatalog}
              className="text-xs font-semibold text-[#8ea1e1] hover:underline"
            >
              Atau Buka Katalog Lengkap →
            </button>
          </div>

          <form onSubmit={handleQuickSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#949ba4] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Misal: Soul Land, Battle Through the Heavens, One Piece..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg bg-[#111214] border border-[#2b2d31] text-xs text-white focus:outline-none focus:border-[#5865f2]"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQ.trim()}
              className="min-h-[40px] px-4 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-45 text-white text-xs font-semibold"
            >
              {searching ? 'Mencari...' : 'Cari'}
            </button>
          </form>

          {loadingPickedSeries && (
            <div className="text-xs text-[#b5bac1]">Memuat daftar episode...</div>
          )}

          {pickedSeries ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-white">{pickedSeries.title}</div>
                <button
                  type="button"
                  onClick={() => setPickedSeries(null)}
                  className="text-[11px] text-[#949ba4] hover:text-white"
                >
                  ← Kembali ke hasil cari
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {pickedSeries.episodes.map((ep) => (
                  <button
                    key={ep.slug}
                    type="button"
                    disabled={loadingEpisode || !canControlPlayback}
                    onClick={() =>
                      void handleSwitchEpisodeInNobar(
                        ep.slug,
                        pickedSeries.slug,
                        pickedSeries.title,
                        pickedSeries.posterUrl,
                        ep.provider || pickedSeries.provider
                      )
                    }
                    className="min-h-[38px] px-2 rounded-lg bg-[#2b2d31] hover:bg-[#5865f2] text-xs font-medium text-white truncate transition"
                  >
                    Eps {ep.episodeNumber}
                  </button>
                ))}
              </div>
            </div>
          ) : searchItems.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
              {searchItems.map((item) => (
                <button
                  key={`${item.provider || 'n'}:${item.slug}`}
                  type="button"
                  onClick={() => void handlePickSeries(item.seriesSlug || item.slug, item.provider)}
                  className="rounded-lg bg-[#2b2d31] hover:bg-[#383a40] p-2 text-left flex items-center gap-2.5 transition"
                >
                  <div className="w-10 h-14 rounded bg-[#111214] overflow-hidden shrink-0 flex items-center justify-center">
                    {item.posterUrl ? (
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-4 h-4 text-[#72767d]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white line-clamp-2">{item.title}</div>
                    <div className="text-[11px] text-amber-300 mt-0.5 truncate">
                      {item.sourceLabel ? `${item.type} · ${item.sourceLabel} · ${item.episode}` : item.episode}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}

      {/* Main Split Stage: Video Player (Left 7 cols) + Live Group Chat (Right 5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Left Video Stage */}
        <div className="lg:col-span-7 space-y-3">
          {partyState && watchData ? (
            <AnimePlayer
              seriesSlug={watchData.seriesSlug || partyState.seriesSlug}
              seriesTitle={watchData.seriesTitle || partyState.seriesTitle}
              episodeSlug={watchData.episodeSlug}
              episodeTitle={watchData.episodeTitle}
              posterUrl={watchData.posterUrl || partyState.posterUrl}
              mirrors={watchData.mirrors}
              activeMirrorIndex={activeMirrorIndex}
              onSelectMirrorIndex={(idx) => {
                setActiveMirrorIndex(idx);
                const selectedMirror = watchData.mirrors[idx];
                if (selectedMirror && canControlPlayback) {
                  handleBroadcastPlayback({
                    isPlaying: partyState.isPlaying,
                    positionSec: partyState.positionSec,
                    playbackRate: partyState.playbackRate,
                    mirror: selectedMirror
                  });
                }
              }}
              watchedEpisodeKeys={watchedEpisodeKeys}
              currentUserUid={profile.uid}
              isMuted={isMuted}
              onExpGranted={onExpGranted}
              hasPrev={Boolean(watchData.prevEpisodeSlug && canControlPlayback)}
              hasNext={Boolean(watchData.nextEpisodeSlug && canControlPlayback)}
              onPrevEpisode={() => {
                if (watchData.prevEpisodeSlug) {
                  void handleSwitchEpisodeInNobar(
                    watchData.prevEpisodeSlug,
                    watchData.seriesSlug,
                    watchData.seriesTitle,
                    watchData.posterUrl,
                    watchData.provider
                  );
                }
              }}
              onNextEpisode={() => {
                if (watchData.nextEpisodeSlug) {
                  void handleSwitchEpisodeInNobar(
                    watchData.nextEpisodeSlug,
                    watchData.seriesSlug,
                    watchData.seriesTitle,
                    watchData.posterUrl,
                    watchData.provider
                  );
                }
              }}
              nobarMode
              canControlPlayback={canControlPlayback}
              remoteSyncState={{
                isPlaying: partyState.isPlaying,
                positionSec: partyState.positionSec,
                playbackRate: partyState.playbackRate,
                updatedAtMs: partyState.updatedAtMs,
                updatedByUid: partyState.updatedByUid
              }}
              onBroadcastPlayback={handleBroadcastPlayback}
            />
          ) : (
            <div className="aspect-video rounded-xl bg-[#1e1f22] border border-[#2b2d31] flex flex-col items-center justify-center p-6 text-center space-y-2">
              {canManageNobar ? (
                <>
                  <Tv className="w-10 h-10 text-[#5865f2] opacity-80" />
                  <div className="text-sm font-bold text-white">Ruang Nobar Siap Digunakan</div>
                  <p className="text-xs text-[#949ba4] max-w-sm">
                    Cari Anime/Donghua di kotak di atas atau klik &ldquo;Nobar di Grup&rdquo; dari halaman Streaming untuk memulai Nobar bersama anggota grup.
                  </p>
                </>
              ) : (
                <>
                  <Lock className="w-10 h-10 text-amber-400 opacity-85" />
                  <div className="text-sm font-bold text-white">Belum Ada Nobar Aktif</div>
                  <p className="text-xs text-[#949ba4] max-w-sm">
                    Memulai Nobar hanya dapat dilakukan oleh Moderator atau Admin. Kamu bisa ikut bergabung &amp; menonton otomatis begitu sesi Nobar dibuka.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right Live Group Chat Feed */}
        <div className="lg:col-span-5 rounded-xl bg-[#1e1f22] border border-[#2b2d31] flex flex-col min-h-[340px] max-h-[560px]">
          <div className="px-3.5 py-2.5 border-b border-[#2b2d31] flex items-center justify-between">
            <span className="text-xs font-bold text-white">Obrolan Nobar (#{group.name})</span>
            {partyState && (
              <span className="text-[11px] text-[#949ba4] inline-flex items-center gap-1">
                <Crown className="w-3 h-3 text-amber-300" />
                {partyState.hostName}
              </span>
            )}
          </div>

          <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="text-center py-8 text-xs text-[#72767d]">
                Belum ada pesan di grup ini. Mulai komentar nobar sekarang!
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="rounded-lg bg-[#2b2d31]/65 px-2.5 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold truncate ${
                        m.isDaoSovereign ? 'text-amber-300' : 'text-[#f2f3f5]'
                      }`}
                    >
                      {m.senderName}
                    </span>
                    <span className="text-[10px] text-[#72767d] tabular-nums">
                      Lv.{m.isDaoSovereign ? '99999' : m.senderLevel}
                    </span>
                  </div>
                  {m.text && (
                    <p className="text-xs text-[#dbdee1] break-words whitespace-pre-wrap">{m.text}</p>
                  )}
                  {m.messageType === 'sticker' && m.stickerId && !m.text && (
                    <p className="text-[11px] italic text-[#949ba4]">[Mengirim stiker]</p>
                  )}
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSendMiniChat} className="p-2.5 border-t border-[#2b2d31] flex gap-2">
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
                  placeholder="Komentar nobar (+25 EXP)..."
                  className="flex-1 min-h-[38px] px-3 rounded-lg bg-[#111214] border border-[#2b2d31] text-xs text-white placeholder-[#72767d] focus:outline-none focus:border-[#5865f2]"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatText.trim()}
                  className="min-h-[38px] px-3 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-45 text-white flex items-center justify-center"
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
