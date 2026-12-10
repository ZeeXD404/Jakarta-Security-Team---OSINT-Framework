export interface MusicTrackItem {
  id: string;
  source: 'youtube' | 'audius' | 'itunes' | 'deezer' | 'custom';
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  artworkUrl: string;
  audioUrl: string;
  isFullTrack: boolean;
}

export function extractYouTubeVideoId(trackIdOrUrl: string | undefined | null): string | null {
  if (!trackIdOrUrl || typeof trackIdOrUrl !== 'string') return null;
  const trimmed = trackIdOrUrl.trim();
  const idPrefixed = /^yt_([a-zA-Z0-9_-]{11})$/.exec(trimmed);
  if (idPrefixed) return idPrefixed[1];
  const watchMatch = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i.exec(trimmed);
  if (watchMatch) return watchMatch[1];
  return null;
}

export interface ParsedLyricLine {
  timeMs: number;
  text: string;
}

export interface MusicLyricsPayload {
  title: string;
  artist: string;
  syncedLyrics: string;
  plainLyrics: string;
  parsedLines: ParsedLyricLine[];
}

export interface MusicRoomStateRecord {
  id: 'state';
  trackId: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  audioUrl: string;
  source: string;
  durationSec: number;
  isPlaying: boolean;
  positionSec: number;
  syncedLyrics: string;
  plainLyrics: string;
  djUid: string;
  djName: string;
  djRole: 'owner' | 'team_admin' | 'moderator';
  updatedAtMs: number;
}

export interface MusicRoomListenerRecord {
  uid: string;
  username: string;
  avatarUrl: string;
  equippedFrame: string;
  roleTag: 'owner' | 'team_admin' | 'moderator' | 'member';
  joinedAtMs: number;
  lastSeenAtMs: number;
}

export const INDONESIAN_MUSIC_PRESETS: Array<{ label: string; query: string }> = [
  { label: 'Lagu Indo Hits', query: 'Bernadya Satu Bulan' },
  { label: 'Tulus', query: 'Tulus Hati-Hati di Jalan' },
  { label: 'Mahalini', query: 'Mahalini Sial' },
  { label: 'Hindia', query: 'Hindia Evaluasi' },
  { label: 'Nadin Amizah', query: 'Nadin Amizah Bertaut' },
  { label: 'Sheila on 7', query: 'Sheila on 7 Dan' },
  { label: 'Juicy Luicy', query: 'Juicy Luicy Lantas' },
  { label: 'Feby Putri', query: 'Feby Putri Runtuh' },
  { label: 'Dewa 19', query: 'Dewa 19 Kangen' },
  { label: 'Fiersa Besari', query: 'Fiersa Besari Celengan Rindu' }
];

export function parseLrcLyrics(syncedLyrics: string): ParsedLyricLine[] {
  if (!syncedLyrics || typeof syncedLyrics !== 'string') return [];
  const lines = syncedLyrics.split(/\r?\n/);
  const parsed: ParsedLyricLine[] = [];
  const tagRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const offsetRegex = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
  let offsetMs = 0;

  for (const rawLine of lines) {
    const trimmedLine = rawLine.trim();
    const offsetMatch = offsetRegex.exec(trimmedLine);
    if (offsetMatch) {
      const val = Number(offsetMatch[1]);
      if (Number.isFinite(val)) {
        offsetMs = val;
      }
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    tagRegex.lastIndex = 0;
    while ((match = tagRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1] || 0);
      const seconds = Number(match[2] || 0);
      const fractionRaw = match[3] || '0';
      const millis =
        fractionRaw.length === 3
          ? Number(fractionRaw)
          : fractionRaw.length === 2
          ? Number(fractionRaw) * 10
          : Number(fractionRaw) * 100;
      timestamps.push(minutes * 60000 + seconds * 1000 + millis);
    }
    if (timestamps.length === 0) continue;
    const text = rawLine.replace(tagRegex, '').trim();
    if (!text) continue;
    for (const timeMs of timestamps) {
      parsed.push({ timeMs: Math.max(0, timeMs - offsetMs), text });
    }
  }

  return parsed.sort((a, b) => a.timeMs - b.timeMs);
}
