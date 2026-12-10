import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crown,
  Disc3,
  Headphones,
  Loader2,
  Lock,
  Music2,
  Pause,
  Play,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  Square,
  Users,
  Volume2,
  VolumeX
} from 'lucide-react';
import {
  MusicRoomListenerRecord,
  MusicRoomStateRecord,
  MusicTrackItem,
  INDONESIAN_MUSIC_PRESETS,
  extractYouTubeVideoId,
  parseLrcLyrics
} from '../../shared/musicRoom';
import {
  PublicProfile,
  clearMusicRoomState,
  fetchMusicLyrics,
  formatFriendlyError,
  removeMusicRoomListener,
  searchMusicTracks,
  updateMusicRoomState,
  upsertMusicRoomListener
} from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface MusicRoomPanelProps {
  myProfile: PublicProfile;
  isStaff: boolean;
  djRole: 'owner' | 'team_admin' | 'moderator';
  roleTag: 'owner' | 'team_admin' | 'moderator' | 'member';
  isMuted: boolean;
  musicState: MusicRoomStateRecord | null;
  listeners: MusicRoomListenerRecord[];
  teamAdminUids: Set<string>;
  moderatorUids: Set<string>;
}

function formatClockSec(sec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function resolveRoleLabel(role: 'owner' | 'team_admin' | 'moderator' | 'member') {
  if (role === 'owner') {
    return {
      text: 'OWNER',
      cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      icon: Crown
    };
  }
  if (role === 'team_admin') {
    return {
      text: 'ADMIN JST',
      cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      icon: ShieldCheck
    };
  }
  if (role === 'moderator') {
    return {
      text: 'MOD',
      cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      icon: Shield
    };
  }
  return null;
}

let ytIframeApiPromise: Promise<any> | null = null;

function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  const w = window as any;
  if (w.YT && typeof w.YT.Player === 'function') {
    return Promise.resolve(w.YT);
  }
  if (ytIframeApiPromise) return ytIframeApiPromise;

  ytIframeApiPromise = new Promise((resolve, reject) => {
    const prevReady = w.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      ytIframeApiPromise = null;
      reject(new Error('YouTube Player API timeout'));
    }, 12000);

    w.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // ignore previous hook error
        }
      }
      resolve(w.YT);
    };

    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeoutId);
        ytIframeApiPromise = null;
        reject(new Error('Gagal memuat pemutar YouTube'));
      };
      document.head.appendChild(tag);
    }
  });

  return ytIframeApiPromise;
}

export default function MusicRoomPanel({
  myProfile,
  isStaff,
  djRole,
  roleTag,
  isMuted,
  musicState,
  listeners
}: MusicRoomPanelProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytReadyRef = useRef(false);
  const ytCreatingRef = useRef(false);
  const ytLoadedVideoIdRef = useRef<string | null>(null);
  const ytClockRef = useRef<{
    baseSec: number;
    anchorPerfMs: number;
    lastRawYtSec: number;
    lastPlayerState: number;
  }>({ baseSec: 0, anchorPerfMs: 0, lastRawYtSec: -1, lastPlayerState: -1 });
  const activeLyricRef = useRef<HTMLDivElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);

  const [searchQuery, setSearchQuery] = useState('Bernadya Satu Bulan');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<MusicTrackItem[]>([]);
  const [selectingTrackId, setSelectingTrackId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [localMutedAudio, setLocalMutedAudio] = useState(false);
  const [localVolume, setLocalVolume] = useState(0.85);
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [seekingSec, setSeekingSec] = useState<number | null>(null);
  const [lyricOffsetSec, setLyricOffsetSec] = useState(0);

  const canControlDj = isStaff && !isMuted;
  const activeYtVideoId = useMemo(
    () =>
      musicState
        ? extractYouTubeVideoId(musicState.trackId) || extractYouTubeVideoId(musicState.audioUrl)
        : null,
    [musicState?.trackId, musicState?.audioUrl]
  );

  const musicStateRef = useRef(musicState);
  musicStateRef.current = musicState;
  const seekingSecRef = useRef(seekingSec);
  seekingSecRef.current = seekingSec;
  const localVolumeRef = useRef(localVolume);
  localVolumeRef.current = localVolume;
  const localMutedAudioRef = useRef(localMutedAudio);
  localMutedAudioRef.current = localMutedAudio;
  const canControlDjRef = useRef(canControlDj);
  canControlDjRef.current = canControlDj;
  const myProfileRef = useRef(myProfile);
  myProfileRef.current = myProfile;
  const djRoleRef = useRef(djRole);
  djRoleRef.current = djRole;

  const destroyYtPlayer = () => {
    ytReadyRef.current = false;
    ytLoadedVideoIdRef.current = null;
    ytCreatingRef.current = false;
    ytClockRef.current = { baseSec: 0, anchorPerfMs: 0, lastRawYtSec: -1, lastPlayerState: -1 };
    const p = ytPlayerRef.current;
    ytPlayerRef.current = null;
    if (p) {
      try {
        p.stopVideo?.();
      } catch {
        // ignore
      }
      try {
        p.destroy?.();
      } catch {
        // ignore
      }
    }
    if (ytMountRef.current) {
      ytMountRef.current.innerHTML = '';
    }
  };

  // Presence heartbeat inside Ruang Musik ONLY; remove immediately upon exit/unmount
  useEffect(() => {
    let active = true;
    const ping = () => {
      if (!active) return;
      void upsertMusicRoomListener({ profile: myProfile, roleTag });
    };
    ping();
    const timer = window.setInterval(ping, 25000);
    return () => {
      active = false;
      window.clearInterval(timer);
      void removeMusicRoomListener(myProfile.uid);
    };
  }, [myProfile.uid, myProfile.username, myProfile.displayName, myProfile.avatarUrl, myProfile.equippedFrame, roleTag]);

  // Strict audio isolation: unload & stop BOTH engines immediately if MusicRoomPanel unmounts
  useEffect(() => {
    const el = audioRef.current;
    return () => {
      destroyYtPlayer();
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // ignore media cleanup error
        }
      }
    };
  }, []);

  // Load initial Indonesia full tracks for Staff DJ convenience
  useEffect(() => {
    if (!canControlDj) return;
    let cancelled = false;
    setSearching(true);
    void searchMusicTracks('Bernadya Satu Bulan')
      .then((list) => {
        if (!cancelled) setSearchResults(list);
      })
      .catch(() => {
        // non-fatal initial lookup miss
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canControlDj]);

  // Sync volume & mute to both engines
  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.muted = localMutedAudio;
      el.volume = Math.max(0, Math.min(1, localVolume));
    }
    const p = ytPlayerRef.current;
    if (p && ytReadyRef.current) {
      try {
        if (localMutedAudio) {
          p.mute?.();
        } else {
          p.unMute?.();
          p.setVolume?.(Math.round(Math.max(0, Math.min(1, localVolume)) * 100));
        }
      } catch {
        // ignore
      }
    }
  }, [localMutedAudio, localVolume]);

  // Synchronize remote musicState to YouTube Player or HTML5 <audio>
  useEffect(() => {
    const el = audioRef.current;

    if (!musicState || !musicState.audioUrl) {
      destroyYtPlayer();
      if (el) {
        el.pause();
        if (el.getAttribute('src')) {
          el.removeAttribute('src');
          el.load();
        }
      }
      setPlaybackTimeSec(0);
      setAudioDurationSec(0);
      setAutoplayBlocked(false);
      return;
    }

    const elapsedSinceUpdate = musicState.isPlaying
      ? Math.max(0, (Date.now() - musicState.updatedAtMs) / 1000)
      : 0;
    const targetSec = Math.max(
      0,
      Math.min(musicState.durationSec > 0 ? musicState.durationSec : 3600, musicState.positionSec + elapsedSinceUpdate)
    );

    if (activeYtVideoId) {
      // Unload HTML5 <audio> when YouTube track is active
      if (el) {
        el.pause();
        if (el.getAttribute('src')) {
          el.removeAttribute('src');
          el.load();
        }
      }

      if (ytPlayerRef.current && ytReadyRef.current) {
        const p = ytPlayerRef.current;
        if (ytLoadedVideoIdRef.current !== activeYtVideoId) {
          ytLoadedVideoIdRef.current = activeYtVideoId;
          ytClockRef.current = {
            baseSec: targetSec,
            anchorPerfMs: performance.now(),
            lastRawYtSec: targetSec,
            lastPlayerState: musicState.isPlaying ? 3 : 5
          };
          setAutoplayBlocked(false);
          setAudioDurationSec(musicState.durationSec || 0);
          if (musicState.isPlaying) {
            p.loadVideoById?.({ videoId: activeYtVideoId, startSeconds: Math.floor(targetSec) });
          } else {
            p.cueVideoById?.({ videoId: activeYtVideoId, startSeconds: Math.floor(targetSec) });
          }
          setPlaybackTimeSec(targetSec);
        } else {
          const cur = Number(p.getCurrentTime?.() || 0);
          if (Math.abs(cur - targetSec) > 2.4) {
            p.seekTo?.(targetSec, true);
            ytClockRef.current = {
              baseSec: targetSec,
              anchorPerfMs: performance.now(),
              lastRawYtSec: targetSec,
              lastPlayerState: ytClockRef.current.lastPlayerState
            };
            setPlaybackTimeSec(targetSec);
          }
          if (musicState.isPlaying) {
            p.playVideo?.();
          } else {
            p.pauseVideo?.();
            setAutoplayBlocked(false);
          }
        }
      } else if (!ytCreatingRef.current && ytMountRef.current) {
        ytCreatingRef.current = true;
        ytLoadedVideoIdRef.current = activeYtVideoId;
        setPlaybackTimeSec(targetSec);
        setAudioDurationSec(musicState.durationSec || 0);

        void loadYouTubeIframeApi()
          .then((YT) => {
            if (!ytMountRef.current) {
              ytCreatingRef.current = false;
              return;
            }
            const latest = musicStateRef.current;
            const latestVid = latest
              ? extractYouTubeVideoId(latest.trackId) || extractYouTubeVideoId(latest.audioUrl)
              : null;
            if (!latest || !latestVid) {
              ytCreatingRef.current = false;
              return;
            }
            ytMountRef.current.innerHTML = '';
            const slot = document.createElement('div');
            ytMountRef.current.appendChild(slot);

            const initialElapsed = latest.isPlaying
              ? Math.max(0, (Date.now() - latest.updatedAtMs) / 1000)
              : 0;
            const initialPos = Math.max(0, Math.floor(latest.positionSec + initialElapsed));

            ytLoadedVideoIdRef.current = latestVid;
            ytPlayerRef.current = new YT.Player(slot, {
              height: '200',
              width: '200',
              videoId: latestVid,
              playerVars: {
                autoplay: latest.isPlaying ? 1 : 0,
                controls: 0,
                disablekb: 1,
                fs: 0,
                rel: 0,
                playsinline: 1,
                enablejsapi: 1,
                start: initialPos
              },
              events: {
                onReady: (ev: any) => {
                  ytReadyRef.current = true;
                  ytCreatingRef.current = false;
                  const player = ev.target;
                  try {
                    if (localMutedAudioRef.current) {
                      player.mute?.();
                    } else {
                      player.unMute?.();
                      player.setVolume?.(Math.round(localVolumeRef.current * 100));
                    }
                    const curState = musicStateRef.current;
                    if (curState) {
                      const eSec = curState.isPlaying
                        ? Math.max(0, (Date.now() - curState.updatedAtMs) / 1000)
                        : 0;
                      const seekPos = Math.max(0, curState.positionSec + eSec);
                      player.seekTo?.(seekPos, true);
                      if (curState.isPlaying) {
                        player.playVideo?.();
                      } else {
                        player.pauseVideo?.();
                      }
                    }
                  } catch {
                    // ignore player ready sync miss
                  }
                },
                onStateChange: (ev: any) => {
                  const st = ev.data;
                  if (st === 1) {
                    setAutoplayBlocked(false);
                    const curT = Number(ev.target?.getCurrentTime?.() || 0);
                    if (Number.isFinite(curT) && curT >= 0) {
                      ytClockRef.current = {
                        baseSec: curT,
                        anchorPerfMs: performance.now(),
                        lastRawYtSec: curT,
                        lastPlayerState: 1
                      };
                      setPlaybackTimeSec(curT);
                    }
                    const dur = Number(ev.target?.getDuration?.() || 0);
                    if (Number.isFinite(dur) && dur > 0) {
                      setAudioDurationSec(dur);
                    }
                  } else if (st === 2 || st === 3) {
                    const curT = Number(ev.target?.getCurrentTime?.() || 0);
                    if (Number.isFinite(curT) && curT >= 0) {
                      ytClockRef.current = {
                        baseSec: curT,
                        anchorPerfMs: performance.now(),
                        lastRawYtSec: curT,
                        lastPlayerState: st
                      };
                    }
                  } else if (st === 0) {
                    const curState = musicStateRef.current;
                    if (canControlDjRef.current && curState?.isPlaying) {
                      void updateMusicRoomState({
                        actor: myProfileRef.current,
                        djRole: djRoleRef.current,
                        track: {
                          id: curState.trackId || 'track',
                          source: 'youtube',
                          title: curState.title,
                          artist: curState.artist,
                          album: curState.album,
                          durationSec: curState.durationSec,
                          artworkUrl: curState.artworkUrl,
                          audioUrl: curState.audioUrl,
                          isFullTrack: true
                        },
                        isPlaying: false,
                        positionSec: 0,
                        syncedLyrics: curState.syncedLyrics,
                        plainLyrics: curState.plainLyrics
                      }).catch(() => {});
                    }
                  }
                },
                onError: (ev: any) => {
                  ytCreatingRef.current = false;
                  const code = Number(ev?.data || 0);
                  if (code === 101 || code === 150 || code === 153) {
                    setActionError(
                      'Pemilik video YouTube ini membatasi pemutaran sematan. DJ dapat memilih versi Lyric Video / Audio lainnya di daftar.'
                    );
                  } else if (code > 0) {
                    setActionError(`Gagal memuat aliran audio penuh (kode ${code}). Coba pilih versi lagu lain.`);
                  }
                }
              }
            });
          })
          .catch((err) => {
            ytCreatingRef.current = false;
            setActionError(formatFriendlyError(err, 'Gagal menginisialisasi pemutar Ruang Musik.'));
          });
      }

      // Check autoplay block after short delay when playing
      if (musicState.isPlaying) {
        const checkTimer = window.setTimeout(() => {
          const p = ytPlayerRef.current;
          if (!p || !ytReadyRef.current) return;
          try {
            const st = p.getPlayerState?.();
            if (st === -1 || st === 5) {
              setAutoplayBlocked(true);
            }
          } catch {
            // ignore
          }
        }, 1600);
        return () => window.clearTimeout(checkTimer);
      }
      return;
    }

    // Standard HTML5 <audio> full-stream path (e.g. Audius)
    destroyYtPlayer();
    if (!el) return;

    const currentSrc = el.getAttribute('src') || '';
    const srcChanged = currentSrc !== musicState.audioUrl;
    if (srcChanged) {
      el.setAttribute('src', musicState.audioUrl);
      el.load();
      setAutoplayBlocked(false);
    }

    const maxCap = Number.isFinite(el.duration) && el.duration > 0
      ? el.duration
      : musicState.durationSec > 0
        ? musicState.durationSec
        : targetSec;
    const boundedTarget = Math.max(0, Math.min(maxCap, targetSec));

    if (srcChanged || Math.abs((el.currentTime || 0) - boundedTarget) > 1.8) {
      try {
        el.currentTime = boundedTarget;
      } catch {
        // wait for loadedmetadata
      }
      setPlaybackTimeSec(boundedTarget);
    }

    if (musicState.isPlaying) {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err: any) => {
          if (err?.name === 'NotAllowedError') {
            setAutoplayBlocked(true);
          }
        });
      }
    } else {
      el.pause();
      setAutoplayBlocked(false);
    }
  }, [musicState, activeYtVideoId]);

  // Reset manual sync offset when switching tracks
  useEffect(() => {
    setLyricOffsetSec(0);
  }, [musicState?.trackId]);

  // High-precision 50ms interpolated clock for both YouTube IFrame & HTML5 <audio>
  useEffect(() => {
    if (!musicState) return;
    const timer = window.setInterval(() => {
      if (seekingSecRef.current !== null) return;
      const nowPerf = performance.now();

      if (activeYtVideoId) {
        const p = ytPlayerRef.current;
        if (!p || !ytReadyRef.current) return;
        try {
          const st = Number(p.getPlayerState?.() ?? -1);
          const rawSec = Number(p.getCurrentTime?.() || 0);
          const dur = Number(p.getDuration?.() || 0);
          if (Number.isFinite(dur) && dur > 0) {
            setAudioDurationSec(dur);
          }
          if (!Number.isFinite(rawSec) || rawSec < 0) return;

          const clk = ytClockRef.current;
          if (st === 1) {
            // Re-anchor whenever YouTube delivers a fresh timestamp tick or transitions into playing
            if (clk.lastPlayerState !== 1 || clk.anchorPerfMs === 0 || Math.abs(rawSec - clk.lastRawYtSec) > 0.001) {
              clk.baseSec = rawSec;
              clk.anchorPerfMs = nowPerf;
              clk.lastRawYtSec = rawSec;
              clk.lastPlayerState = 1;
            }
            const interp = clk.baseSec + Math.min(0.65, Math.max(0, (nowPerf - clk.anchorPerfMs) / 1000));
            setPlaybackTimeSec(interp);
          } else {
            clk.baseSec = rawSec;
            clk.anchorPerfMs = nowPerf;
            clk.lastRawYtSec = rawSec;
            clk.lastPlayerState = st;
            if (st === 2 || st === 0 || st === 5) {
              setPlaybackTimeSec(rawSec);
            }
          }
        } catch {
          // ignore polling error
        }
        return;
      }

      const el = audioRef.current;
      if (el && !el.paused && !el.ended) {
        setPlaybackTimeSec(el.currentTime || 0);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [activeYtVideoId, musicState]);

  const parsedLyrics = useMemo(() => {
    if (!musicState?.syncedLyrics) return [];
    return parseLrcLyrics(musicState.syncedLyrics);
  }, [musicState?.syncedLyrics]);

  const activeLyricIndex = useMemo(() => {
    if (parsedLyrics.length === 0) return -1;
    // +380ms natural reading & audio-output anticipation lead + optional user sync trim
    const nowMs = Math.max(0, (seekingSec ?? playbackTimeSec) * 1000 + lyricOffsetSec * 1000 + 380);
    let idx = -1;
    for (let i = 0; i < parsedLyrics.length; i += 1) {
      if (parsedLyrics[i].timeMs <= nowMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [parsedLyrics, playbackTimeSec, seekingSec, lyricOffsetSec]);

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const activeEl = activeLyricRef.current;
    if (!container || !activeEl) return;
    const targetTop = activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth'
    });
  }, [activeLyricIndex]);

  const handleUnlockAudio = async () => {
    setLocalMutedAudio(false);
    if (activeYtVideoId && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume?.(Math.round(Math.max(0, Math.min(1, localVolume)) * 100));
        ytPlayerRef.current.playVideo?.();
        setAutoplayBlocked(false);
        return;
      } catch (err) {
        setActionError(formatFriendlyError(err, 'Gagal mengaktifkan pemutar suara.'));
        return;
      }
    }
    const el = audioRef.current;
    if (!el) return;
    try {
      await el.play();
      setAutoplayBlocked(false);
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal mengaktifkan pemutar audio di perangkat ini.'));
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(searchQuery);
  };

  const runSearch = async (q: string) => {
    if (!canControlDj) return;
    const trimmed = q.trim() || 'Bernadya Satu Bulan';
    setSearchQuery(trimmed);
    setSearching(true);
    setActionError(null);
    try {
      const list = await searchMusicTracks(trimmed);
      setSearchResults(list);
      if (list.length === 0) {
        setActionError(`Tidak ditemukan lagu untuk "${trimmed}". Coba kata kunci judul atau artis lain.`);
      }
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal mencari lagu. Periksa koneksi internet Anda.'));
    } finally {
      setSearching(false);
    }
  };

  const handlePickTrack = async (track: MusicTrackItem) => {
    if (!canControlDj || selectingTrackId) return;
    setSelectingTrackId(track.id);
    setActionError(null);
    try {
      const lyrics = await fetchMusicLyrics(track.title, track.artist, track.durationSec);
      await updateMusicRoomState({
        actor: myProfile,
        djRole,
        track,
        isPlaying: true,
        positionSec: 0,
        syncedLyrics: lyrics.syncedLyrics,
        plainLyrics: lyrics.plainLyrics
      });
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal memutar lagu di Ruang Musik.'));
    } finally {
      setSelectingTrackId(null);
    }
  };

  const handleTogglePlayPause = async () => {
    if (!canControlDj || !musicState) return;
    setActionError(null);
    const currentPos = activeYtVideoId && ytPlayerRef.current && ytReadyRef.current
      ? Number(ytPlayerRef.current.getCurrentTime?.() || playbackTimeSec)
      : audioRef.current
        ? audioRef.current.currentTime
        : playbackTimeSec;
    try {
      await updateMusicRoomState({
        actor: myProfile,
        djRole,
        track: {
          id: musicState.trackId || 'track',
          source: (musicState.source as MusicTrackItem['source']) || 'youtube',
          title: musicState.title,
          artist: musicState.artist,
          album: musicState.album,
          durationSec: musicState.durationSec,
          artworkUrl: musicState.artworkUrl,
          audioUrl: musicState.audioUrl,
          isFullTrack: true
        },
        isPlaying: !musicState.isPlaying,
        positionSec: Number.isFinite(currentPos) ? currentPos : 0,
        syncedLyrics: musicState.syncedLyrics,
        plainLyrics: musicState.plainLyrics
      });
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal mengubah status pemutaran.'));
    }
  };

  const handleSeekCommit = async (targetSec: number) => {
    setSeekingSec(null);
    if (!canControlDj || !musicState) return;
    setActionError(null);
    if (activeYtVideoId && ytPlayerRef.current && ytReadyRef.current) {
      try {
        ytPlayerRef.current.seekTo?.(targetSec, true);
        ytClockRef.current = {
          baseSec: targetSec,
          anchorPerfMs: performance.now(),
          lastRawYtSec: targetSec,
          lastPlayerState: ytClockRef.current.lastPlayerState
        };
        setPlaybackTimeSec(targetSec);
      } catch {
        // ignore seek before ready
      }
    } else if (audioRef.current) {
      try {
        audioRef.current.currentTime = targetSec;
      } catch {
        // ignore seek before ready
      }
    }
    try {
      await updateMusicRoomState({
        actor: myProfile,
        djRole,
        track: {
          id: musicState.trackId || 'track',
          source: (musicState.source as MusicTrackItem['source']) || 'youtube',
          title: musicState.title,
          artist: musicState.artist,
          album: musicState.album,
          durationSec: musicState.durationSec,
          artworkUrl: musicState.artworkUrl,
          audioUrl: musicState.audioUrl,
          isFullTrack: true
        },
        isPlaying: musicState.isPlaying,
        positionSec: targetSec,
        syncedLyrics: musicState.syncedLyrics,
        plainLyrics: musicState.plainLyrics
      });
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal menggeser durasi lagu.'));
    }
  };

  const handleStopRoom = async () => {
    if (!canControlDj) return;
    setActionError(null);
    try {
      await clearMusicRoomState();
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Gagal menghentikan musik ruangan.'));
    }
  };

  const effectiveDuration = Math.max(
    1,
    audioDurationSec > 0 ? audioDurationSec : musicState?.durationSec || 180
  );
  const displayPos = seekingSec ?? playbackTimeSec;
  const djMeta = musicState ? resolveRoleLabel(musicState.djRole) : null;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-24 md:pb-8 space-y-5 text-zinc-100">
      {/* Offscreen YouTube Full-Song Audio Player — strictly destroyed on unmount */}
      <div
        ref={ytMountRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-[200px] h-[200px] opacity-0 pointer-events-none overflow-hidden"
      />

      {/* Hidden synchronized HTML5 audio fallback (Audius full streams) — strictly unloaded on unmount */}
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setAudioDurationSec(el.duration);
          }
          if (musicState) {
            const elapsed = musicState.isPlaying
              ? Math.max(0, (Date.now() - musicState.updatedAtMs) / 1000)
              : 0;
            const target = Math.min(el.duration || 9999, musicState.positionSec + elapsed);
            if (Math.abs((el.currentTime || 0) - target) > 1.5) {
              try {
                el.currentTime = target;
              } catch {
                // ignore
              }
            }
          }
        }}
        onTimeUpdate={(e) => {
          if (seekingSec === null) {
            setPlaybackTimeSec(e.currentTarget.currentTime || 0);
          }
        }}
        onEnded={() => {
          if (canControlDj && musicState?.isPlaying) {
            void updateMusicRoomState({
              actor: myProfile,
              djRole,
              track: {
                id: musicState.trackId || 'track',
                source: (musicState.source as MusicTrackItem['source']) || 'audius',
                title: musicState.title,
                artist: musicState.artist,
                album: musicState.album,
                durationSec: musicState.durationSec,
                artworkUrl: musicState.artworkUrl,
                audioUrl: musicState.audioUrl,
                isFullTrack: true
              },
              isPlaying: false,
              positionSec: 0,
              syncedLyrics: musicState.syncedLyrics,
              plainLyrics: musicState.plainLyrics
            }).catch(() => {});
          }
        }}
      />

      {/* Top Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#1b1c24] via-[#171923] to-[#121319] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/35 text-indigo-300 flex items-center justify-center shrink-0">
            <Radio className="size-5.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">Ruang Musik JakartaSecTeam</h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {listeners.length} Mendengarkan
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Dengarkan musik &amp; lirik live bersama anggota lain. Lagu otomatis berhenti saat Anda keluar dari ruang ini.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLocalMutedAudio((v) => !v)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              localMutedAudio
                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                : 'bg-[#23252d] border-white/10 text-zinc-200 hover:bg-white/10'
            }`}
          >
            {localMutedAudio ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            <span>{localMutedAudio ? 'Suara Mati' : 'Suara Aktif'}</span>
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={localVolume}
            onChange={(e) => setLocalVolume(Number(e.target.value))}
            aria-label="Volume lokal"
            className="w-20 accent-indigo-500 cursor-pointer"
          />
        </div>
      </div>

      {autoplayBlocked && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-100">
            Browser / WebView menahan pemutaran otomatis. Ketuk tombol di samping untuk mendengarkan musik sekarang.
          </div>
          <button
            type="button"
            onClick={() => void handleUnlockAudio()}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-bold cursor-pointer"
          >
            Ketuk untuk Mengaktifkan Suara
          </button>
        </div>
      )}

      {actionError && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-500/35 px-4 py-2.5 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      {/* Main Grid: Player + Live Lyrics + Listeners */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Top: Active Player + Lyrics */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#191a20] border border-white/[0.08] p-4 sm:p-5 space-y-4">
            {musicState ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 shrink-0 flex items-center justify-center">
                    {musicState.artworkUrl ? (
                      <img
                        src={musicState.artworkUrl}
                        alt={musicState.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Disc3
                        className={`size-10 text-indigo-400 ${
                          musicState.isPlaying ? 'animate-spin' : ''
                        }`}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                          musicState.isPlaying
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : 'bg-zinc-700/40 text-zinc-300 border-white/10'
                        }`}
                      >
                        {musicState.isPlaying ? 'Sedang Diputar Live' : 'Dijeda'}
                      </span>
                      {djMeta && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${djMeta.cls}`}
                        >
                          <djMeta.icon className="size-3" />
                          <span>DJ: {musicState.djName} ({djMeta.text})</span>
                        </span>
                      )}
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-white truncate">
                      {musicState.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-300 truncate">
                      {musicState.artist}
                      {musicState.album ? ` · ${musicState.album}` : ''}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration}
                    step={0.5}
                    value={Math.min(effectiveDuration, displayPos)}
                    disabled={!canControlDj}
                    onChange={(e) => setSeekingSec(Number(e.target.value))}
                    onMouseUp={(e) => void handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                    onTouchEnd={(e) => void handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                    className={`w-full accent-indigo-500 ${canControlDj ? 'cursor-pointer' : 'cursor-default opacity-80'}`}
                  />
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                    <span>{formatClockSec(displayPos)}</span>
                    <span>{formatClockSec(effectiveDuration)}</span>
                  </div>
                </div>

                {/* DJ Controls */}
                {canControlDj ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void handleTogglePlayPause()}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      {musicState.isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
                      <span>{musicState.isPlaying ? 'Jeda Lagu' : 'Putar Lagu'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStopRoom()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="size-3.5" />
                      <span>Hentikan Musik</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[11px] text-zinc-400 bg-black/25 border border-white/[0.06] rounded-xl px-3 py-2">
                    <Lock className="size-3.5 text-amber-400 shrink-0" />
                    <span>
                      {isMuted
                        ? 'Akun sedang di-mute sehingga kontrol DJ dinonaktifkan.'
                        : 'Hanya Owner Administrator, Administrator JST, dan Moderator yang dapat menyetel atau mengganti lagu.'}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <div className="py-10 text-center space-y-2.5">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-300">
                  <Music2 className="size-7" />
                </div>
                <p className="text-sm font-bold text-white">Belum Ada Lagu Diputar</p>
                <p className="text-xs text-zinc-400 max-w-md mx-auto">
                  {canControlDj
                    ? 'Pilih salah satu lagu Indonesia atau cari lagu favorit di panel sebelah kanan untuk mulai memutar musik bersama.'
                    : 'Menunggu Owner Administrator, Administrator JST, atau Moderator memutar lagu di Ruang Musik.'}
                </p>
              </div>
            )}
          </div>

          {/* Live Lyrics Box */}
          <div className="rounded-2xl bg-[#191a20] border border-white/[0.08] p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
                <Headphones className="size-4 text-indigo-400" />
                <span>Lirik Lagu</span>
              </div>
              {parsedLyrics.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLyricOffsetSec((v) => Math.max(-10, Number((v - 0.5).toFixed(1))))}
                    title="Mundurkan lirik 0.5 detik"
                    className="px-2 py-0.5 rounded-md bg-[#23252d] hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    -0.5d
                  </button>
                  <button
                    type="button"
                    onClick={() => setLyricOffsetSec(0)}
                    title="Reset sinkronisasi lirik"
                    className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 cursor-pointer tabular-nums"
                  >
                    {lyricOffsetSec === 0
                      ? 'Sync 0d'
                      : `Sync ${lyricOffsetSec > 0 ? '+' : ''}${lyricOffsetSec.toFixed(1)}d`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLyricOffsetSec((v) => Math.min(10, Number((v + 0.5).toFixed(1))))}
                    title="Majukan lirik 0.5 detik jika lirik terasa lambat"
                    className="px-2 py-0.5 rounded-md bg-[#23252d] hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                  >
                    +0.5d
                  </button>
                </div>
              )}
            </div>

            {!musicState ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                Lirik lagu akan muncul otomatis saat DJ mulai memutar musik.
              </p>
            ) : parsedLyrics.length > 0 ? (
              <div
                ref={lyricsScrollRef}
                className="relative max-h-72 overflow-y-auto oc-scrollbar space-y-2 pr-1 py-2"
              >
                {parsedLyrics.map((line, i) => {
                  const isActive = i === activeLyricIndex;
                  return (
                    <div
                      key={`${line.timeMs}_${i}`}
                      ref={isActive ? activeLyricRef : null}
                      className={`px-3 py-1.5 rounded-lg text-sm transition-colors duration-100 ${
                        isActive
                          ? 'bg-indigo-500/20 text-white font-bold border border-indigo-400/35'
                          : i < activeLyricIndex
                            ? 'text-zinc-500'
                            : 'text-zinc-300'
                      }`}
                    >
                      {line.text}
                    </div>
                  );
                })}
              </div>
            ) : musicState.plainLyrics ? (
              <div className="max-h-72 overflow-y-auto oc-scrollbar whitespace-pre-wrap text-xs sm:text-sm text-zinc-200 leading-relaxed pr-1">
                {musicState.plainLyrics}
              </div>
            ) : (
              <p className="text-xs text-zinc-400 py-6 text-center">
                Lirik tidak tersedia untuk lagu ini.
              </p>
            )}
          </div>

          {/* Active Listeners Strip */}
          <div className="rounded-2xl bg-[#191a20] border border-white/[0.08] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-300">
              <Users className="size-4 text-emerald-400" />
              <span>Sedang Nimbrung di Ruang Musik ({listeners.length})</span>
            </div>
            {listeners.length === 0 ? (
              <p className="text-xs text-zinc-500">Hanya Anda yang berada di ruangan ini.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {listeners.map((lst) => {
                  const badge = resolveRoleLabel(lst.roleTag);
                  return (
                    <div
                      key={lst.uid}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#22242c] border border-white/[0.07]"
                    >
                      <LuxuryAvatarFrame
                        avatarUrl={lst.avatarUrl}
                        username={lst.username}
                        frameId={lst.equippedFrame}
                        size="xs"
                        isDaoSovereign={lst.roleTag === 'owner'}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate max-w-[120px]">
                          {lst.username}
                        </div>
                        {badge && (
                          <div className={`text-[9px] font-bold uppercase ${badge.cls.split(' ')[1]}`}>
                            {badge.text}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: DJ Track Picker (Staff Only) or Info Panel (Member) */}
        <div className="lg:col-span-5 space-y-4">
          {canControlDj ? (
            <div className="rounded-2xl bg-[#191a20] border border-white/[0.08] p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Music2 className="size-4 text-indigo-400" />
                  <span>Panel DJ · Pilih Lagu Indonesia &amp; Global</span>
                </h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Cari judul lagu atau penyanyi terbaru. Lirik otomatis dimuat bila tersedia.
                </p>
              </div>

              <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="size-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari lagu / artis Indonesia..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#111216] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="min-h-[40px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {searching ? <Loader2 className="size-4 animate-spin" /> : 'Cari'}
                </button>
              </form>

              {/* Indonesian Presets */}
              <div className="flex flex-wrap gap-1.5">
                {INDONESIAN_MUSIC_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => void runSearch(preset.query)}
                    className="px-2.5 py-1 rounded-lg bg-[#24262f] hover:bg-indigo-600/30 border border-white/[0.07] text-[11px] font-medium text-zinc-200 cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Search Results */}
              <div className="max-h-[420px] overflow-y-auto oc-scrollbar space-y-2 pr-1">
                {searching && searchResults.length === 0 ? (
                  <div className="py-10 text-center text-xs text-zinc-400 flex flex-col items-center gap-2">
                    <Loader2 className="size-5 animate-spin text-indigo-400" />
                    <span>Mencari lagu &amp; sumber audio...</span>
                  </div>
                ) : searchResults.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-500">
                    Masukkan judul lagu atau pilih preset di atas.
                  </div>
                ) : (
                  searchResults.map((track) => {
                    const isCurrent = musicState?.trackId === track.id;
                    const busy = selectingTrackId === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        disabled={Boolean(selectingTrackId)}
                        onClick={() => void handlePickTrack(track)}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-3 cursor-pointer transition-colors ${
                          isCurrent
                            ? 'bg-indigo-600/20 border-indigo-400/50'
                            : 'bg-[#22242c] hover:bg-[#2a2d37] border-white/[0.06]'
                        }`}
                      >
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 border border-white/10 shrink-0 flex items-center justify-center">
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Music2 className="size-5 text-zinc-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{track.title}</div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {track.artist} · {formatClockSec(track.durationSec)}
                          </div>
                          <div className="text-[10px] text-emerald-300/90 mt-0.5">
                            Full Track ({formatClockSec(track.durationSec)}) · {track.source.toUpperCase()}
                          </div>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center shrink-0">
                          {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#191a20] border border-white/[0.08] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Headphones className="size-4 text-emerald-400" />
                <span>Mode Pendengar Ruang Musik</span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                Anda dapat menikmati lagu dan mengikuti lirik secara live bersama pengguna lain yang sedang berada di Ruang Musik.
              </p>
              <div className="rounded-xl bg-[#22242c] border border-white/[0.07] p-3 text-xs text-zinc-400 space-y-1.5">
                <div className="font-semibold text-zinc-200">Ketentuan Ruang Musik:</div>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Pemutaran musik hanya dikendalikan oleh Owner Administrator, Administrator JST, dan Moderator.</li>
                  <li>Audio diputar sinkron khusus saat Anda membuka Ruang Musik dan otomatis berhenti begitu Anda berpindah saluran.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
