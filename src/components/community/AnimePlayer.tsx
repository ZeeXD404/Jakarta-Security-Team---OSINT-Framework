import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Gauge,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX
} from 'lucide-react';
import type { AnimeStreamMirror, VideoResolutionLabel } from '../../shared/anichinTypes';
import { resolveMirrorDirectStream } from '../../services/animeService';
import {
  claimEpisodeWatchExpReward,
  computeEpisodeKey,
  formatFriendlyError
} from '../../services/communityService';
import { EXP_PER_ANIME_EPISODE } from '../../shared/cultivationSystem';

export interface NobarRemoteSyncPayload {
  isPlaying: boolean;
  positionSec: number;
  playbackRate: number;
  updatedAtMs: number;
  updatedByUid: string;
}

interface AnimePlayerProps {
  seriesSlug: string;
  seriesTitle: string;
  episodeSlug: string;
  episodeTitle: string;
  posterUrl: string;
  mirrors: AnimeStreamMirror[];
  activeMirrorIndex: number;
  onSelectMirrorIndex: (index: number) => void;
  watchedEpisodeKeys: Set<string>;
  currentUserUid: string;
  isMuted: boolean;
  onExpGranted?: (exp: number, seriesTitle: string, episodeTitle: string) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  nobarMode?: boolean;
  canControlPlayback?: boolean;
  remoteSyncState?: NobarRemoteSyncPayload | null;
  onBroadcastPlayback?: (patch: {
    isPlaying: boolean;
    positionSec: number;
    playbackRate: number;
    mirror?: AnimeStreamMirror;
  }) => void;
}

interface HlsQualityOption {
  levelIndex: number;
  label: VideoResolutionLabel;
  height: number;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const IFRAME_CLAIM_REQUIRED_SEC = 300; // 5 minutes genuine active viewing for iframe embeds

function formatClock(secRaw: number): string {
  const sec = Math.max(0, Math.floor(Number.isFinite(secRaw) ? secRaw : 0));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const AnimePlayer: React.FC<AnimePlayerProps> = ({
  seriesSlug,
  seriesTitle,
  episodeSlug,
  episodeTitle,
  posterUrl,
  mirrors,
  activeMirrorIndex,
  onSelectMirrorIndex,
  watchedEpisodeKeys,
  currentUserUid,
  isMuted,
  onExpGranted,
  onPrevEpisode,
  onNextEpisode,
  hasPrev = false,
  hasNext = false,
  nobarMode = false,
  canControlPlayback = true,
  remoteSyncState = null,
  onBroadcastPlayback
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const isRemoteSyncRef = useRef(false);
  const lastBroadcastMsRef = useRef(0);

  const activeMirror = mirrors[activeMirrorIndex] || mirrors[0] || null;

  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [resolvedKind, setResolvedKind] = useState<'hls' | 'mp4' | 'iframe'>('iframe');
  const [resolvingStream, setResolvingStream] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [volume, setVolume] = useState<number>(1);
  const [mutedAudio, setMutedAudio] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);

  const [hlsLevels, setHlsLevels] = useState<HlsQualityOption[]>([]);
  const [selectedHlsLevel, setSelectedHlsLevel] = useState<number>(-1); // -1 = Auto
  const [sandboxEnabled, setSandboxEnabled] = useState(true);
  const directFallbackTriedRef = useRef<Set<string>>(new Set());

  // Anti-exploit EXP verification telemetry
  const [episodeKey, setEpisodeKey] = useState<string>('');
  const [realWatchedSec, setRealWatchedSec] = useState(0);
  const watchedBucketsRef = useRef<Set<number>>(new Set());
  const [watchedBucketCount, setWatchedBucketCount] = useState(0);
  const [claimingExp, setClaimingExp] = useState(false);
  const [claimBanner, setClaimBanner] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
  const autoClaimAttemptedRef = useRef(false);

  const alreadyClaimed = useMemo(() => {
    return Boolean(episodeKey && watchedEpisodeKeys.has(episodeKey));
  }, [episodeKey, watchedEpisodeKeys]);

  // Reset telemetry cleanly whenever episode changes
  useEffect(() => {
    let cancelled = false;
    setRealWatchedSec(0);
    setWatchedBucketCount(0);
    watchedBucketsRef.current = new Set();
    setClaimBanner(null);
    setVideoError(null);
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    autoClaimAttemptedRef.current = false;

    void computeEpisodeKey(seriesSlug || episodeSlug, episodeSlug).then((key) => {
      if (!cancelled) setEpisodeKey(key);
    });

    return () => {
      cancelled = true;
    };
  }, [seriesSlug, episodeSlug]);

  // Resolve active mirror into direct stream (.m3u8/.mp4) when possible, otherwise iframe
  useEffect(() => {
    let cancelled = false;
    if (!activeMirror) {
      setResolvedUrl('');
      setResolvedKind('iframe');
      return;
    }

    setSandboxEnabled(true);
    setVideoError(null);

    if (activeMirror.directVideoUrl && (activeMirror.streamKind === 'hls' || activeMirror.streamKind === 'mp4')) {
      setResolvedUrl(activeMirror.directVideoUrl);
      setResolvedKind(activeMirror.streamKind);
      setResolvingStream(false);
      return;
    }

    setResolvingStream(true);
    setVideoError(null);

    void resolveMirrorDirectStream(activeMirror)
      .then((res) => {
        if (cancelled) return;
        const fallbackEmbed = res.embedUrl || activeMirror.embedUrl;
        if (res.streamUrl && (res.kind === 'hls' || res.kind === 'mp4')) {
          setResolvedUrl(res.streamUrl);
          setResolvedKind(res.kind);
        } else if (fallbackEmbed) {
          setResolvedUrl(fallbackEmbed);
          setResolvedKind('iframe');
        } else {
          setResolvedUrl('');
          setResolvedKind('iframe');
          setVideoError('Mirror ini gagal dimuat / offline. Silakan pilih mirror atau resolusi lain.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          if (activeMirror.embedUrl) {
            setResolvedUrl(activeMirror.embedUrl);
            setResolvedKind('iframe');
          } else {
            setResolvedUrl('');
            setResolvedKind('iframe');
            setVideoError('Gagal memuat mirror video. Silakan pilih server lain.');
          }
        }
      })
      .finally(() => {
        if (!cancelled) setResolvingStream(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeMirror]);

  // Attach HLS.js or direct MP4 source
  useEffect(() => {
    const video = videoRef.current;
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setHlsLevels([]);
    setSelectedHlsLevel(-1);

    if (!video || !resolvedUrl || resolvedKind === 'iframe') return;

    setVideoError(null);

    if (resolvedKind === 'hls' && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 60
      });
      hlsRef.current = hls;
      hls.loadSource(resolvedUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        const opts: HlsQualityOption[] = [];
        const seenHeight = new Set<number>();
        data.levels.forEach((lvl, idx) => {
          const h = lvl.height || 0;
          if (!h || seenHeight.has(h)) return;
          seenHeight.add(h);
          let label: VideoResolutionLabel = 'Auto';
          if (h >= 1000) label = '1080p';
          else if (h >= 700) label = '720p';
          else if (h >= 450) label = '480p';
          else label = '360p';
          opts.push({ levelIndex: idx, label, height: h });
        });
        opts.sort((a, b) => b.height - a.height);
        setHlsLevels(opts);
        video.playbackRate = playbackRate;
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          const fbKey = `${episodeSlug}:${activeMirror?.id || ''}:${resolvedUrl}`;
          if (
            activeMirror?.embedUrl &&
            activeMirror.embedUrl !== resolvedUrl &&
            !directFallbackTriedRef.current.has(fbKey)
          ) {
            directFallbackTriedRef.current.add(fbKey);
            setResolvedUrl(activeMirror.embedUrl);
            setResolvedKind('iframe');
            setVideoError(null);
            return;
          }
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            setVideoError('Stream HLS gagal dimuat dari mirror ini. Coba ganti mirror/server di bawah.');
          } else {
            setVideoError('Terjadi gangguan pemutaran. Coba server lain.');
          }
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    // Native HLS (Safari/iOS WebView) or direct MP4
    video.src = resolvedUrl;
    video.playbackRate = playbackRate;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }, [resolvedUrl, resolvedKind]);

  // Apply playbackRate & volume
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    video.volume = volume;
    video.muted = mutedAudio;
  }, [playbackRate, volume, mutedAudio]);

  // Track Fullscreen changes
  useEffect(() => {
    const handleFs = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFs);
    return () => document.removeEventListener('fullscreenchange', handleFs);
  }, []);

  // Broadcast helper with anti-echo guard
  const broadcastNobarAction = useCallback(
    (nextPlaying: boolean, nextPos: number, nextRate: number) => {
      if (!nobarMode || !onBroadcastPlayback || !canControlPlayback) return;
      if (isRemoteSyncRef.current) return;
      const now = Date.now();
      lastBroadcastMsRef.current = now;
      onBroadcastPlayback({
        isPlaying: nextPlaying,
        positionSec: Math.max(0, nextPos),
        playbackRate: nextRate,
        mirror: activeMirror || undefined
      });
    },
    [nobarMode, onBroadcastPlayback, canControlPlayback, activeMirror]
  );

  // Apply incoming Nobar remote sync with drift tolerance (+/- 2.5s)
  useEffect(() => {
    if (!nobarMode || !remoteSyncState) return;
    const video = videoRef.current;
    if (!video || resolvedKind === 'iframe') return;
    if (remoteSyncState.updatedByUid === currentUserUid && Date.now() - lastBroadcastMsRef.current < 2500) {
      return;
    }

    isRemoteSyncRef.current = true;
    try {
      const elapsedSinceUpdateSec = remoteSyncState.isPlaying
        ? Math.max(0, Math.min(10, (Date.now() - remoteSyncState.updatedAtMs) / 1000)) * remoteSyncState.playbackRate
        : 0;
      const targetPos = Math.max(0, remoteSyncState.positionSec + elapsedSinceUpdateSec);

      if (Math.abs((video.currentTime || 0) - targetPos) > 2.5 && Number.isFinite(targetPos)) {
        video.currentTime = targetPos;
        setCurrentTime(targetPos);
      }

      if (Math.abs(playbackRate - remoteSyncState.playbackRate) > 0.01) {
        setPlaybackRate(remoteSyncState.playbackRate);
        video.playbackRate = remoteSyncState.playbackRate;
      }

      if (remoteSyncState.isPlaying && video.paused) {
        void video.play().catch(() => {
          // Browser autoplay may require click; user sees remote play icon
        });
      } else if (!remoteSyncState.isPlaying && !video.paused) {
        video.pause();
      }
    } finally {
      window.setTimeout(() => {
        isRemoteSyncRef.current = false;
      }, 450);
    }
  }, [nobarMode, remoteSyncState, resolvedKind, currentUserUid, playbackRate]);

  // Execute verified +100 EXP claim
  const handleClaimExp = useCallback(async () => {
    if (!currentUserUid || alreadyClaimed || claimingExp) return;
    if (isMuted) {
      setClaimBanner({
        type: 'error',
        text: 'Akun Anda sedang di-mute sehingga klaim +100 EXP ditahan sementara.'
      });
      return;
    }

    const effectiveDuration =
      resolvedKind === 'iframe'
        ? Math.max(IFRAME_CLAIM_REQUIRED_SEC, realWatchedSec)
        : Math.max(120, Math.floor(duration || realWatchedSec));

    setClaimingExp(true);
    try {
      const res = await claimEpisodeWatchExpReward({
        uid: currentUserUid,
        seriesSlug: seriesSlug || episodeSlug,
        episodeSlug,
        seriesTitle,
        episodeLabel: episodeTitle,
        watchedSeconds: Math.max(120, realWatchedSec),
        durationSeconds: effectiveDuration
      });

      if (res.granted) {
        setClaimBanner({
          type: 'success',
          text: `Selamat! Episode selesai ditonton & kamu mendapatkan +${res.expGranted} EXP Kultivasi!`
        });
        onExpGranted?.(res.expGranted, seriesTitle, episodeTitle);
      } else if (res.alreadyClaimed) {
        setClaimBanner({
          type: 'info',
          text: 'Episode ini sudah pernah mengklaim +100 EXP sebelumnya.'
        });
      } else if (res.cooldownRemainingSec) {
        setClaimBanner({
          type: 'info',
          text: `Klaim +100 EXP tersedia dalam ${res.cooldownRemainingSec} detik lagi (anti-spam episode).`
        });
      }
    } catch (err) {
      setClaimBanner({
        type: 'error',
        text: formatFriendlyError(err, 'Gagal mengklaim EXP episode.')
      });
    } finally {
      setClaimingExp(false);
    }
  }, [
    currentUserUid,
    alreadyClaimed,
    claimingExp,
    isMuted,
    resolvedKind,
    realWatchedSec,
    duration,
    seriesSlug,
    episodeSlug,
    seriesTitle,
    episodeTitle,
    onExpGranted
  ]);

  // Strict 1-second active watch heartbeat (only while tab is visible & actively playing)
  useEffect(() => {
    if (alreadyClaimed) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;

      if (resolvedKind === 'iframe') {
        setRealWatchedSec((prev) => prev + 1);
        return;
      }

      const v = videoRef.current;
      if (!v || v.paused || v.ended || v.readyState < 2) return;

      setRealWatchedSec((prev) => prev + 1);

      const dur = v.duration;
      if (Number.isFinite(dur) && dur >= 120) {
        const ratio = Math.max(0, Math.min(0.999, v.currentTime / dur));
        const bucket = Math.floor(ratio * 10);
        if (!watchedBucketsRef.current.has(bucket)) {
          watchedBucketsRef.current.add(bucket);
          setWatchedBucketCount(watchedBucketsRef.current.size);
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [alreadyClaimed, resolvedKind]);

  // Auto-claim +100 EXP strictly when genuine watch conditions are satisfied for direct video
  const directWatchEligible = useMemo(() => {
    if (alreadyClaimed || resolvedKind === 'iframe') return false;
    if (!Number.isFinite(duration) || duration < 120) return false;
    const progressRatio = currentTime / duration;
    const minRealSec = Math.min(180, Math.max(120, Math.floor(duration * 0.4)));
    return progressRatio >= 0.9 && realWatchedSec >= minRealSec && watchedBucketCount >= 5;
  }, [alreadyClaimed, resolvedKind, duration, currentTime, realWatchedSec, watchedBucketCount]);

  useEffect(() => {
    if (directWatchEligible && !autoClaimAttemptedRef.current && !claimingExp) {
      autoClaimAttemptedRef.current = true;
      void handleClaimExp();
    }
  }, [directWatchEligible, claimingExp, handleClaimExp]);

  const togglePlayPause = () => {
    const v = videoRef.current;
    if (!v || resolvedKind === 'iframe') return;
    if (!canControlPlayback) return;

    if (v.paused) {
      void v.play()
        .then(() => {
          setIsPlaying(true);
          broadcastNobarAction(true, v.currentTime, playbackRate);
        })
        .catch(() => undefined);
    } else {
      v.pause();
      setIsPlaying(false);
      broadcastNobarAction(false, v.currentTime, playbackRate);
    }
  };

  const handleSkipBy = (deltaSec: number) => {
    const v = videoRef.current;
    if (!v || resolvedKind === 'iframe' || !canControlPlayback) return;
    const maxD = Number.isFinite(v.duration) ? v.duration : currentTime + 300;
    const target = Math.max(0, Math.min(maxD - 1, v.currentTime + deltaSec));
    v.currentTime = target;
    setCurrentTime(target);
    broadcastNobarAction(!v.paused, target, playbackRate);
  };

  const handleSeekInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v || resolvedKind === 'iframe' || !canControlPlayback) return;
    const nextSec = Number(e.target.value);
    if (!Number.isFinite(nextSec)) return;
    v.currentTime = nextSec;
    setCurrentTime(nextSec);
    broadcastNobarAction(!v.paused, nextSec, playbackRate);
  };

  const handleSelectSpeed = (speed: number) => {
    setPlaybackRate(speed);
    const v = videoRef.current;
    if (v) {
      v.playbackRate = speed;
      if (canControlPlayback) {
        broadcastNobarAction(!v.paused, v.currentTime, speed);
      }
    }
  };

  const handleSelectHlsResolution = (levelIndex: number) => {
    setSelectedHlsLevel(levelIndex);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIndex;
    }
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // ignore fullscreen restrictions on certain mobile WebViews
    }
  };

  // Distinct resolutions present across mirrors
  const mirrorResolutions = useMemo(() => {
    const map = new Map<VideoResolutionLabel, number>();
    mirrors.forEach((m, idx) => {
      if (!map.has(m.resolution)) {
        map.set(m.resolution, idx);
      }
    });
    return Array.from(map.entries());
  }, [mirrors]);

  const iframeClaimReady = resolvedKind === 'iframe' && realWatchedSec >= IFRAME_CLAIM_REQUIRED_SEC;

  return (
    <div className="space-y-3">
      {/* Player Viewport Stage */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-xl bg-black border border-[#3f4147] shadow-2xl"
      >
        <div className="relative aspect-video w-full bg-black flex items-center justify-center">
          {resolvingStream ? (
            <div className="flex flex-col items-center gap-2 text-xs text-[#b5bac1]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#5865f2]" />
              <span>Memuat aliran video {activeMirror?.label || ''}...</span>
            </div>
          ) : resolvedKind !== 'iframe' && resolvedUrl ? (
            <video
              ref={videoRef}
              poster={posterUrl || undefined}
              playsInline
              preload="metadata"
              onClick={togglePlayPause}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setCurrentTime(v.currentTime || 0);
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setDuration(v.duration);
                }
              }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (Number.isFinite(v.duration) && v.duration > 0) {
                  setDuration(v.duration);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                if (
                  !alreadyClaimed &&
                  Number.isFinite(duration) &&
                  duration >= 120 &&
                  realWatchedSec >= Math.min(180, Math.max(120, Math.floor(duration * 0.4))) &&
                  watchedBucketCount >= 5 &&
                  !autoClaimAttemptedRef.current
                ) {
                  autoClaimAttemptedRef.current = true;
                  void handleClaimExp();
                }
              }}
              onError={() => {
                const fbKey = `${episodeSlug}:${activeMirror?.id || ''}:${resolvedUrl}`;
                if (
                  resolvedKind !== 'iframe' &&
                  activeMirror?.embedUrl &&
                  activeMirror.embedUrl !== resolvedUrl &&
                  !directFallbackTriedRef.current.has(fbKey)
                ) {
                  directFallbackTriedRef.current.add(fbKey);
                  setResolvedUrl(activeMirror.embedUrl);
                  setResolvedKind('iframe');
                  setVideoError(null);
                  return;
                }
                setVideoError('Pemutar video gagal memuat sumber ini. Pilih Server / Mirror lain di bawah.');
              }}
              className="w-full h-full object-contain bg-black cursor-pointer"
            />
          ) : resolvedUrl ? (
            <iframe
              key={`${resolvedUrl}:${sandboxEnabled ? 'sb' : 'raw'}`}
              src={resolvedUrl}
              title={episodeTitle}
              sandbox={sandboxEnabled ? 'allow-scripts allow-same-origin allow-forms allow-presentation' : undefined}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
              className="w-full h-full border-0 bg-black"
            />
          ) : (
            <div className="text-center px-6 py-8 text-xs text-[#949ba4]">
              Belum ada sumber video yang tersedia untuk episode ini.
            </div>
          )}

          {/* Nobar lock indicator when viewer is not host */}
          {nobarMode && !canControlPlayback && (
            <div className="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/75 border border-amber-500/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-sm">
              <Lock className="w-3.5 h-3.5" />
              <span>Dikendalikan Host Nobar</span>
            </div>
          )}

          {/* Video error overlay with quick mirror switcher */}
          {videoError && (
            <div className="absolute inset-0 bg-black/85 flex flex-col items-center justify-center p-4 text-center gap-3">
              <p className="text-xs text-rose-300 max-w-md">{videoError}</p>
              {mirrors.length > 1 && (
                <button
                  type="button"
                  onClick={() => onSelectMirrorIndex((activeMirrorIndex + 1) % mirrors.length)}
                  className="px-3.5 py-2 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-semibold transition"
                >
                  Coba Server Berikutnya
                </button>
              )}
            </div>
          )}
        </div>

        {/* Custom Direct Video Control Deck (Resolution, Speed, Skip -10/+10/+85s, Scrubber) */}
        {resolvedKind !== 'iframe' && (
          <div className="bg-[#111214]/95 border-t border-[#2b2d31] px-3 py-2.5 space-y-2">
            {/* Scrubber Row */}
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] font-mono tabular-nums text-[#b5bac1] min-w-[44px]">
                {formatClock(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.5}
                value={Math.min(currentTime, duration > 0 ? duration : 100)}
                disabled={!canControlPlayback || duration <= 0}
                onChange={handleSeekInput}
                aria-label="Linimasa video"
                className="flex-1 h-1.5 accent-[#5865f2] cursor-pointer disabled:opacity-50"
              />
              <span className="text-[11px] font-mono tabular-nums text-[#949ba4] min-w-[44px] text-right">
                {formatClock(duration)}
              </span>
            </div>

            {/* Action Buttons Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!canControlPlayback}
                  onClick={togglePlayPause}
                  className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-45 text-white flex items-center justify-center gap-1 text-xs font-semibold transition"
                  title={isPlaying ? 'Jeda' : 'Putar'}
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span className="hidden sm:inline">{isPlaying ? 'Jeda' : 'Putar'}</span>
                </button>

                <button
                  type="button"
                  disabled={!canControlPlayback}
                  onClick={() => handleSkipBy(-10)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-45 text-[#dbdee1] text-xs font-medium flex items-center gap-1 transition"
                  title="Mundur 10 detik"
                >
                  <Rewind className="w-3.5 h-3.5" />
                  <span>-10d</span>
                </button>

                <button
                  type="button"
                  disabled={!canControlPlayback}
                  onClick={() => handleSkipBy(10)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-45 text-[#dbdee1] text-xs font-medium flex items-center gap-1 transition"
                  title="Maju 10 detik"
                >
                  <span>+10d</span>
                  <FastForward className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={!canControlPlayback}
                  onClick={() => handleSkipBy(85)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-45 text-amber-300 text-xs font-semibold flex items-center gap-1 transition"
                  title="Lewati Intro / Opening (+85 detik)"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Skip OP +85d</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMutedAudio((m) => !m)}
                  className="min-h-[38px] min-w-[38px] px-2 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-[#dbdee1] flex items-center justify-center transition"
                  title={mutedAudio ? 'Bunyikan' : 'Bisukan'}
                >
                  {mutedAudio || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={mutedAudio ? 0 : volume}
                  onChange={(e) => {
                    const nextV = Number(e.target.value);
                    setVolume(nextV);
                    if (nextV > 0 && mutedAudio) setMutedAudio(false);
                  }}
                  aria-label="Volume"
                  className="hidden sm:block w-16 h-1 accent-[#5865f2] cursor-pointer"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Playback Speed Control */}
                <label className="flex items-center gap-1 rounded-lg bg-[#2b2d31] px-2 py-1.5 text-xs text-[#dbdee1]">
                  <Gauge className="w-3.5 h-3.5 text-[#949ba4]" />
                  <select
                    value={playbackRate}
                    disabled={!canControlPlayback}
                    onChange={(e) => handleSelectSpeed(Number(e.target.value))}
                    aria-label="Kecepatan Video"
                    className="bg-transparent text-xs font-semibold text-[#f2f3f5] focus:outline-none cursor-pointer"
                  >
                    {SPEED_OPTIONS.map((sp) => (
                      <option key={sp} value={sp} className="bg-[#1e1f22] text-[#f2f3f5]">
                        {sp}x
                      </option>
                    ))}
                  </select>
                </label>

                {/* Resolution Selector (HLS levels when available, else mirror resolutions) */}
                {hlsLevels.length > 0 ? (
                  <label className="flex items-center gap-1 rounded-lg bg-[#2b2d31] px-2 py-1.5 text-xs text-[#dbdee1]">
                    <Sliders className="w-3.5 h-3.5 text-[#949ba4]" />
                    <select
                      value={selectedHlsLevel}
                      onChange={(e) => handleSelectHlsResolution(Number(e.target.value))}
                      aria-label="Resolusi Video"
                      className="bg-transparent text-xs font-semibold text-[#f2f3f5] focus:outline-none cursor-pointer"
                    >
                      <option value={-1} className="bg-[#1e1f22] text-[#f2f3f5]">
                        Auto
                      </option>
                      {hlsLevels.map((lvl) => (
                        <option key={lvl.levelIndex} value={lvl.levelIndex} className="bg-[#1e1f22] text-[#f2f3f5]">
                          {lvl.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : mirrorResolutions.length > 1 ? (
                  <label className="flex items-center gap-1 rounded-lg bg-[#2b2d31] px-2 py-1.5 text-xs text-[#dbdee1]">
                    <Sliders className="w-3.5 h-3.5 text-[#949ba4]" />
                    <select
                      value={activeMirror?.resolution || 'Auto'}
                      onChange={(e) => {
                        const targetRes = e.target.value as VideoResolutionLabel;
                        const found = mirrorResolutions.find(([r]) => r === targetRes);
                        if (found) onSelectMirrorIndex(found[1]);
                      }}
                      aria-label="Resolusi Mirror"
                      className="bg-transparent text-xs font-semibold text-[#f2f3f5] focus:outline-none cursor-pointer"
                    >
                      {mirrorResolutions.map(([resLabel]) => (
                        <option key={resLabel} value={resLabel} className="bg-[#1e1f22] text-[#f2f3f5]">
                          {resLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  className="min-h-[38px] min-w-[38px] px-2 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] text-[#dbdee1] flex items-center justify-center transition"
                  title={isFullscreen ? 'Keluar Layar Penuh' : 'Layar Penuh'}
                >
                  {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Episode Navigation + Server / Resolution Selector */}
      <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Server className="w-4 h-4 text-[#5865f2] shrink-0" />
            <span className="text-xs font-semibold text-[#f2f3f5]">Server & Resolusi</span>
            <span className="text-[11px] text-[#949ba4] tabular-nums">
              ({mirrors.length} bersih tersedia)
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              <ShieldCheck className="w-3 h-3" />
              <span>Bebas Iklan</span>
            </span>
            {resolvedKind === 'iframe' && resolvedUrl && (
              <button
                type="button"
                onClick={() => setSandboxEnabled((prev) => !prev)}
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border transition ${
                  sandboxEnabled
                    ? 'bg-[#2b2d31] border-emerald-500/35 text-emerald-300 hover:bg-[#383a40]'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                }`}
                title="Sandbox memblokir tab popup & pengalihan iklan secara otomatis."
              >
                {sandboxEnabled ? 'Blokir Popup: Aktif' : 'Blokir Popup: Nonaktif'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrevEpisode}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-40 text-xs font-medium text-[#dbdee1] inline-flex items-center gap-1 transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Eps Sebelumnya</span>
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNextEpisode}
              className="min-h-[36px] px-2.5 rounded-lg bg-[#2b2d31] hover:bg-[#383a40] disabled:opacity-40 text-xs font-medium text-[#dbdee1] inline-flex items-center gap-1 transition"
            >
              <span>Eps Selanjutnya</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {mirrors.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {mirrors.map((m, idx) => {
              const active = idx === activeMirrorIndex;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMirrorIndex(idx)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                    active
                      ? 'bg-[#5865f2] border-[#5865f2] text-white'
                      : 'bg-[#2b2d31] border-[#3f4147] text-[#b5bac1] hover:text-white hover:border-[#5865f2]/60'
                  }`}
                >
                  {m.label}
                  {m.streamKind !== 'iframe' ? ' · Direct HD' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Strict Verified +100 EXP Reward Progress Strip */}
      <div className="rounded-xl bg-[#1e1f22] border border-[#2b2d31] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          {alreadyClaimed ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Award className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-0.5">
            <div className="text-xs font-semibold text-[#f2f3f5]">
              {alreadyClaimed
                ? `Episode Selesai · +${EXP_PER_ANIME_EPISODE} EXP Sudah Diklaim`
                : `Misi Menonton · +${EXP_PER_ANIME_EPISODE} EXP Kultivasi`}
            </div>
            <p className="text-[11px] text-[#949ba4]">
              {alreadyClaimed
                ? 'Progres episode ini tercatat permanen di akunmu (tidak bisa diklaim ganda).'
                : resolvedKind === 'iframe'
                  ? `Tonton aktif selama 5 menit untuk klaim +100 EXP (${formatClock(realWatchedSec)} / ${formatClock(IFRAME_CLAIM_REQUIRED_SEC)}).`
                  : `Tonton hingga selesai (≥90% durasi & terverifikasi bertahap): ${watchedBucketCount}/10 segmen · ${formatClock(realWatchedSec)} aktif.`}
            </p>
          </div>
        </div>

        {!alreadyClaimed && resolvedKind === 'iframe' && (
          <button
            type="button"
            disabled={!iframeClaimReady || claimingExp || isMuted}
            onClick={() => void handleClaimExp()}
            className="shrink-0 min-h-[38px] px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-[#2b2d31] disabled:text-[#72767d] text-black text-xs font-bold transition"
          >
            {claimingExp
              ? 'Memproses...'
              : iframeClaimReady
                ? `Klaim +${EXP_PER_ANIME_EPISODE} EXP`
                : `Tunggu ${formatClock(Math.max(0, IFRAME_CLAIM_REQUIRED_SEC - realWatchedSec))}`}
          </button>
        )}
      </div>

      {claimBanner && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-medium border ${
            claimBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : claimBanner.type === 'error'
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                : 'bg-[#5865f2]/15 border-[#5865f2]/40 text-[#dbdee1]'
          }`}
        >
          {claimBanner.text}
        </div>
      )}
    </div>
  );
};
