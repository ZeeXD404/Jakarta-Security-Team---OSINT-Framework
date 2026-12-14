import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  limit,
  writeBatch,
  arrayUnion,
  increment,
  Timestamp
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { db, auth, handleFirestoreError, OperationType } from './firebaseClient';
import {
  AnimatedFrameId,
  EXP_PER_ANIME_EPISODE,
  EXP_PER_CHAT_MESSAGE,
  FRAME_PRICE_IDR,
  MAX_CHAT_VISIBLE_LIMIT,
  MAX_GROUP_CALL_PARTICIPANTS,
  OWNER_DAO_EMAIL,
  PAID_FRAME_IDS,
  PaidFrameId,
  PROFILE_FRAMES_CATALOG,
  VIP_BUNDLE_ITEM_ID,
  VIP_BUNDLE_PRICE_IDR,
  VIP_BUNDLE_TRIAL_DAYS,
  VIP_CHIBI_FRAME_IDS,
  VIP_FRAME_PRICE_IDR,
  VIP_TRIAL_DAYS,
  calculateCultivationProgress,
  isValidFrameId,
  isVipChibiFrameId
} from '../shared/cultivationSystem';
import type { AnimeMediaKind, VideoResolutionLabel } from '../shared/anichinTypes';
import {
  AchievementBadgeRecord,
  BadgeAnimationSpeed,
  BadgeAnimationStyle,
  BadgeGlowLevel,
  BadgeIconKey,
  BadgeShape,
  SYSTEM_VIP_BADGE,
  isValidBadgeGlowLevel,
  isValidBadgeIcon,
  isValidBadgeShape,
  isValidBadgeSpeed,
  isValidBadgeStyle,
  sanitizeHexColor
} from '../shared/achievementBadges';
import {
  MusicLyricsPayload,
  MusicRoomListenerRecord,
  MusicRoomStateRecord,
  MusicTrackItem,
  parseLrcLyrics
} from '../shared/musicRoom';

export type { MusicRoomListenerRecord, MusicRoomStateRecord };

export type ActivityType = 'none' | 'listen' | 'game';

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  equippedFrame: AnimatedFrameId;
  unlockedFrames: AnimatedFrameId[];
  frameExpirations?: Record<string, number>;
  equippedNameplate: string;
  activityType: ActivityType;
  activityTitle: string;
  activitySubtitle: string;
  activityExtra: string;
  roles: string[];
  exp: number;
  messageCount: number;
  isDaoSovereign: boolean;
  lastExpAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TeamAdminRecord {
  uid: string;
  username: string;
  grantedByUid: string;
  grantedAtMs: number;
}

export interface BannedUserRecord {
  uid: string;
  username: string;
  reason: string;
  bannedByUid: string;
  bannedAtMs: number;
}

export interface ModeratorRecord {
  uid: string;
  username: string;
  grantedByUid: string;
  grantedAtMs: number;
}

export interface MutedUserRecord {
  uid: string;
  username: string;
  reason: string;
  mutedByUid: string;
  mutedByName: string;
  durationMinutes: number;
  mutedAtMs: number;
  mutedUntilMs: number;
}

export const MARKETPLACE_CATEGORIES = [
  'Elektronik',
  'Digital & Akun',
  'Jasa & Freelance',
  'Fashion',
  'Hobi & Koleksi',
  'Lainnya'
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];

export interface MarketplaceItemRecord {
  id: string;
  sellerUid: string;
  sellerName: string;
  sellerFrame: AnimatedFrameId;
  sellerLevel: number;
  sellerIsDao: boolean;
  title: string;
  description: string;
  category: MarketplaceCategory;
  condition: 'Baru' | 'Bekas';
  priceIdr: number;
  imageUrl: string;
  contactInfo: string;
  status: 'available' | 'sold' | 'rejected';
  rejectedReason: string;
  rejectedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MarketplaceOrderRecord {
  id: string;
  itemId: string;
  itemTitle: string;
  sellerUid: string;
  sellerName: string;
  buyerUid: string;
  buyerName: string;
  buyerContact: string;
  shippingNote: string;
  quantity: number;
  totalIdr: number;
  status: 'pending' | 'confirmed' | 'completed' | 'cancelled';
  createdAtMs: number;
  updatedAtMs: number;
}

export type ChatMessageType = 'text' | 'image' | 'sticker';

export interface ChatMessageRecord {
  id: string;
  groupId?: string;
  senderUid: string;
  senderName: string;
  senderFrame: AnimatedFrameId;
  senderLevel: number;
  senderRealm: string;
  isDaoSovereign: boolean;
  messageType: ChatMessageType;
  text: string;
  imageUrl: string;
  stickerId: string;
  replyToName: string;
  replyToSnippet: string;
  createdAtMs: number;
}

export interface ChatGroupRecord {
  id: string;
  name: string;
  description: string;
  ownerUid: string;
  visibility: 'public' | 'private';
  inviteCodeHash: string;
  activeCallUids: string[];
  activeCallHeartbeats: Record<string, number>;
  memberCount: number;
  updatedAtMs: number;
}

export interface WatchedEpisodeRecord {
  episodeKey: string;
  seriesTitle: string;
  episodeLabel: string;
  watchedSeconds: number;
  durationSeconds: number;
  expGranted: number;
  createdAtMs: number;
}

export type CommunityMediaKind = AnimeMediaKind | 'Manga' | 'Manhua' | 'Manhwa';

export interface MediaCommentRecord {
  id: string;
  mediaKey: string;
  seriesSlug: string;
  episodeSlug: string;
  mediaTitle: string;
  mediaKind: CommunityMediaKind;
  uid: string;
  username: string;
  avatarUrl: string;
  equippedFrame: AnimatedFrameId;
  level: number;
  realmName: string;
  isDaoSovereign: boolean;
  text: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface WatchPartyState {
  id: 'state';
  seriesSlug: string;
  seriesTitle: string;
  episodeSlug: string;
  episodeTitle: string;
  posterUrl: string;
  streamUrl: string;
  embedUrl: string;
  streamKind: 'hls' | 'mp4' | 'iframe';
  serverName: string;
  resolution: VideoResolutionLabel;
  isPlaying: boolean;
  positionSec: number;
  playbackRate: number;
  hostUid: string;
  hostName: string;
  hostOnlyControl: boolean;
  updatedByUid: string;
  updatedByName: string;
  updatedAtMs: number;
}

export interface CallParticipantRecord {
  uid: string;
  username: string;
  avatarUrl: string;
  equippedFrame: AnimatedFrameId;
  level: number;
  isDaoSovereign: boolean;
  audioEnabled: boolean;
  videoEnabled: boolean;
}

export interface CallSignalRecord {
  id: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
}

export type FrameOrderItemId = PaidFrameId | typeof VIP_BUNDLE_ITEM_ID;

export interface FrameOrderRecord {
  id: string;
  buyerUid: string;
  buyerName: string;
  frameId: FrameOrderItemId;
  frameName: string;
  amountIdr: number;
  paymentCode: string;
  payerAccountName: string;
  txReference: string;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export const CHANNEL_TOPICS = ['pengumuman', 'event', 'update', 'aturan'] as const;
export type ChannelTopic = (typeof CHANNEL_TOPICS)[number];

export interface ChannelPostRecord {
  id: string;
  channelTopic: ChannelTopic;
  title: string;
  content: string;
  imageUrl: string;
  isPinned: boolean;
  authorUid: string;
  authorName: string;
  authorFrame: AnimatedFrameId;
  authorLevel: number;
  authorIsDao: boolean;
  authorRole?: 'owner' | 'team_admin';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ActiveSessionRecord {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  ipAddress: string;
  ipKey: string;
  platform: 'android-apk' | 'web';
  deviceLabel: string;
  lastActiveAtMs: number;
  createdAtMs: number;
}

export interface BanSentinelRecord {
  id: string;
  reason: string;
  bannedAtMs: number;
}

export interface OwnerSecurityBanRecord {
  id: string;
  banType: 'ip' | 'email';
  targetValue: string;
  sentinelId: string;
  targetUsername: string;
  targetUid: string;
  reason: string;
  bannedByUid: string;
  bannedAtMs: number;
}

const ALL_OWNER_FRAMES: AnimatedFrameId[] = [
  'none',
  ...PAID_FRAME_IDS,
  'dao_supreme'
];

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as any).toMillis === 'function') return (val as any).toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function formatFriendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (!raw) return fallback;

  const mapAuthOrFirestoreMsg = (msg: string): string | null => {
    const lower = msg.toLowerCase();
    if (
      lower.includes('unauthenticated') ||
      lower.includes('invalid authentication') ||
      lower.includes('authentication credential') ||
      lower.includes('auth/user-token-expired') ||
      lower.includes('auth/invalid-user-token') ||
      lower.includes('auth/requires-recent-login') ||
      lower.includes('id token')
    ) {
      return 'Sesi autentikasi Anda kedaluwarsa atau perlu disegarkan. Tutup lalu buka ulang aplikasi, atau masuk kembali dengan akun Google.';
    }
    if (lower.includes('permission') || lower.includes('missing or insufficient') || lower.includes('insufficient permissions')) {
      return 'Akses ditolak atau izin tidak mencukupi. Pastikan akun Google Anda sudah terverifikasi, tidak sedang di-mute, dan tidak diblokir.';
    }
    if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
      return 'Koneksi ke server terganggu. Periksa internet Anda lalu coba kembali.';
    }
    if (lower.includes('resource-exhausted') || lower.includes('quota')) {
      return 'Batas permintaan sementara tercapai. Tunggu beberapa saat lalu coba lagi.';
    }
    if (lower.includes('not-found') || lower.includes('no document to update')) {
      return 'Data yang dituju sudah tidak tersedia atau telah dihapus.';
    }
    if (lower.includes('failed-precondition') || lower.includes('invalid-argument')) {
      return 'Permintaan tidak dapat diproses karena data belum lengkap atau tidak valid. Coba muat ulang halaman.';
    }
    return null;
  };

  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      const innerStr = String(parsed?.error || '');
      const mapped = mapAuthOrFirestoreMsg(innerStr);
      if (mapped) return mapped;
      if (innerStr && innerStr.length <= 160 && !innerStr.toLowerCase().includes('authentication')) {
        return innerStr;
      }
    } catch {
      // fall through
    }
    return fallback;
  }

  const mappedDirect = mapAuthOrFirestoreMsg(raw);
  if (mappedDirect) return mappedDirect;
  if (raw.toLowerCase().includes('authentication') || raw.toLowerCase().includes('credential')) {
    return 'Sesi autentikasi perlu diperbarui. Coba masuk kembali dengan akun Google lalu ulangi.';
  }
  return raw;
}

export function sanitizeSafeMediaUrl(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > maxLen) return '';
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('https://')) {
    if (/[\s"'`<>\\()]/.test(trimmed)) return '';
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.hostname) {
        return trimmed;
      }
    } catch {
      return '';
    }
  }
  return '';
}

export async function hashGroupInviteCode(rawCode: string): Promise<string> {
  const clean = rawCode.trim().toUpperCase();
  if (!clean) return '';
  const encoder = new TextEncoder();
  const data = encoder.encode(`jst_grp_salt_v1:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 48);
}

/**
 * Compresses an uploaded image file via Canvas to stay strictly inside Firestore byte budgets.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxWidth: number,
  maxHeight: number,
  maxChars: number
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Berkas harus berupa gambar (PNG, JPG, atau WEBP).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar yang dipilih.'));
      el.src = bitmapUrl;
    });

    let scale = Math.min(1, maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height));
    let attempts = 0;

    while (attempts < 7) {
      const w = Math.max(32, Math.round(img.width * scale));
      const h = Math.max(32, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Kanvas browser tidak tersedia.');
      ctx.drawImage(img, 0, 0, w, h);

      for (const quality of [0.84, 0.7, 0.56, 0.42, 0.3]) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxChars) {
          return webpUrl;
        }
        const jpgUrl = canvas.toDataURL('image/jpeg', quality);
        if (jpgUrl.length <= maxChars) {
          return jpgUrl;
        }
      }

      scale *= 0.72;
      attempts += 1;
    }

    throw new Error('Ukuran gambar terlalu besar setelah kompresi. Pilih gambar dengan resolusi lebih kecil.');
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function isFrameUnlockedForProfile(
  profile: Pick<PublicProfile, 'unlockedFrames' | 'frameExpirations' | 'isDaoSovereign'> | null | undefined,
  frameId: AnimatedFrameId | string,
  nowMs = Date.now(),
  isVerifiedOwner = false
): boolean {
  if (!frameId || frameId === 'none') return true;
  if (isVerifiedOwner && profile?.isDaoSovereign) return true;
  if (!profile) return false;
  if (!profile.unlockedFrames.includes(frameId as AnimatedFrameId)) return false;
  if (isVipChibiFrameId(frameId)) {
    const expMs = profile.frameExpirations?.[frameId];
    return typeof expMs === 'number' && Number.isFinite(expMs) && expMs > nowMs;
  }
  return true;
}

export function getFrameRemainingDays(
  profile: Pick<PublicProfile, 'frameExpirations'> | null | undefined,
  frameId: string,
  nowMs = Date.now()
): number | null {
  if (!isVipChibiFrameId(frameId)) return null;
  const expMs = profile?.frameExpirations?.[frameId];
  if (typeof expMs !== 'number' || !Number.isFinite(expMs)) return 0;
  if (expMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((expMs - nowMs) / 86_400_000));
}

function mapProfileDoc(uid: string, d: Record<string, any>): PublicProfile {
  const unlockedRaw: unknown[] = Array.isArray(d.unlockedFrames) ? d.unlockedFrames : ['none'];
  const unlockedFrames = unlockedRaw.filter(isValidFrameId);
  if (!unlockedFrames.includes('none')) unlockedFrames.unshift('none');

  const rawExpirations =
    d.frameExpirations && typeof d.frameExpirations === 'object' ? d.frameExpirations : {};
  const frameExpirations: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawExpirations)) {
    if (isValidFrameId(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
      frameExpirations[k] = Math.floor(v);
    }
  }

  let equippedFrame: AnimatedFrameId = isValidFrameId(d.equippedFrame) ? d.equippedFrame : 'none';
  if (
    !Boolean(d.isDaoSovereign) &&
    isVipChibiFrameId(equippedFrame) &&
    !(frameExpirations[equippedFrame] > Date.now())
  ) {
    equippedFrame = 'none';
  }

  const activityType: ActivityType =
    d.activityType === 'listen' || d.activityType === 'game' ? d.activityType : 'none';
  const roles = Array.isArray(d.roles)
    ? d.roles.filter((r: unknown): r is string => typeof r === 'string').slice(0, 8)
    : [];

  return {
    uid: String(d.uid || uid),
    username: String(d.username || 'Operator'),
    displayName: String(d.displayName || d.username || 'Operator'),
    bio: String(d.bio || ''),
    avatarUrl: String(d.avatarUrl || ''),
    bannerUrl: String(d.bannerUrl || ''),
    equippedFrame,
    unlockedFrames,
    frameExpirations,
    equippedNameplate: String(d.equippedNameplate || (d.isDaoSovereign ? 'oc_amber' : 'oc_blurple')),
    activityType,
    activityTitle: String(d.activityTitle || ''),
    activitySubtitle: String(d.activitySubtitle || ''),
    activityExtra: String(d.activityExtra || ''),
    roles,
    exp: typeof d.exp === 'number' && Number.isFinite(d.exp) ? Math.max(0, Math.floor(d.exp)) : 0,
    messageCount:
      typeof d.messageCount === 'number' && Number.isFinite(d.messageCount)
        ? Math.max(0, Math.floor(d.messageCount))
        : 0,
    isDaoSovereign: Boolean(d.isDaoSovereign),
    lastExpAtMs: tsToMs(d.lastExpAt),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

export function isVerifiedOwnerDaoUser(user: User | null | undefined): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.trim().toLowerCase() === OWNER_DAO_EMAIL
  );
}

export function subscribeMyAdminStatus(
  user: User,
  onStatus: (isAdmin: boolean) => void
): () => void {
  // Strictly locked to verified Owner Admin email (lolzedever@gmail.com).
  // Never read /admins/{uid} for non-owner users so admin remains completely invisible.
  onStatus(isVerifiedOwnerDaoUser(user));
  return () => {};
}

export async function ensureUserAccountAndProfile(user: User): Promise<PublicProfile> {
  const uid = user.uid;
  const isOwnerDao = isVerifiedOwnerDaoUser(user);
  const safeEmail = (user.email || '').slice(0, 160);
  const rawName = (user.displayName || safeEmail.split('@')[0] || 'Operator')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  const defaultUsername = rawName.length >= 2 ? rawName : 'Operator JST';

  // Ensure /users/{uid} private account doc
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        email: safeEmail,
        role: isOwnerDao ? 'admin' : 'user',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  // Ensure /admins/{uid} sentinel if owner DAO SURGAWI
  if (isOwnerDao) {
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          email: safeEmail,
          grantedAt: serverTimestamp()
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  // Check if user is banned before touching profile writes
  try {
    const banSnap = await getDoc(doc(db, 'banned_users', uid));
    if (banSnap.exists() && !isOwnerDao) {
      try {
        const existingProfile = await fetchPublicProfile(uid);
        if (existingProfile) return existingProfile;
      } catch {
        // Banned users cannot read /profiles when rules deny get
      }
      const now = Date.now();
      return {
        uid,
        username: defaultUsername,
        displayName: defaultUsername,
        bio: '',
        avatarUrl: '',
        bannerUrl: '',
        equippedFrame: 'none',
        unlockedFrames: ['none'],
        equippedNameplate: 'oc_blurple',
        activityType: 'none',
        activityTitle: '',
        activitySubtitle: '',
        activityExtra: '',
        roles: [],
        exp: 0,
        messageCount: 0,
        isDaoSovereign: false,
        lastExpAtMs: now,
        createdAtMs: now,
        updatedAtMs: now
      };
    }
  } catch {
    // non-fatal check
  }

  // Ensure /profiles/{uid} public cultivation & Nameplate profile
  const profilePath = `profiles/${uid}`;
  try {
    const profileRef = doc(db, 'profiles', uid);
    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      const safeAvatar = sanitizeSafeMediaUrl(user.photoURL || '', 28000);
      await setDoc(profileRef, {
        uid,
        username: defaultUsername,
        displayName: defaultUsername,
        bio: isOwnerDao
          ? 'Penguasa Tertinggi Level 99999 · DAO SURGAWI'
          : 'Kultivator & Analis JST-OSINT',
        avatarUrl: safeAvatar,
        bannerUrl: '',
        equippedFrame: isOwnerDao ? 'dao_supreme' : 'none',
        unlockedFrames: isOwnerDao ? ALL_OWNER_FRAMES : ['none'],
        equippedNameplate: isOwnerDao ? 'oc_amber' : 'oc_blurple',
        activityType: 'none',
        activityTitle: '',
        activitySubtitle: '',
        activityExtra: '',
        roles: [],
        exp: 0,
        messageCount: 0,
        isDaoSovereign: isOwnerDao,
        lastExpAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const createdSnap = await getDoc(profileRef);
      return mapProfileDoc(uid, createdSnap.data() || {});
    }

    const existing = mapProfileDoc(uid, profileSnap.data() || {});
    if (
      isOwnerDao &&
      (!existing.isDaoSovereign ||
        !ALL_OWNER_FRAMES.every((f) => existing.unlockedFrames.includes(f)))
    ) {
      await updateDoc(profileRef, {
        isDaoSovereign: true,
        unlockedFrames: ALL_OWNER_FRAMES,
        equippedFrame: existing.equippedFrame === 'none' ? 'dao_supreme' : existing.equippedFrame,
        updatedAt: serverTimestamp()
      });
      const updatedSnap = await getDoc(profileRef);
      return mapProfileDoc(uid, updatedSnap.data() || {});
    }

    return existing;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }
}

export function subscribeMyProfile(
  uid: string,
  onProfile: (profile: PublicProfile | null) => void
): () => void {
  const path = `profiles/${uid}`;
  return onSnapshot(
    doc(db, 'profiles', uid),
    (snap) => {
      if (!snap.exists()) {
        onProfile(null);
        return;
      }
      onProfile(mapProfileDoc(uid, snap.data() || {}));
    },
    (error) => handleFirestoreError(error, OperationType.GET, path)
  );
}

export async function fetchPublicProfile(uid: string): Promise<PublicProfile | null> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    return mapProfileDoc(uid, snap.data() || {});
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchLeaderboardProfiles(maxRows = 25): Promise<PublicProfile[]> {
  try {
    const q = query(
      collection(db, 'profiles'),
      orderBy('exp', 'desc'),
      limit(Math.min(50, maxRows))
    );
    const snaps = await getDocs(q);
    return snaps.docs.map((d) => mapProfileDoc(d.id, d.data() || {}));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profiles');
  }
}

export async function updateMyCosmeticProfile(
  uid: string,
  current: PublicProfile,
  patch: {
    username: string;
    displayName?: string;
    bio: string;
    avatarUrl: string;
    bannerUrl: string;
    equippedFrame: AnimatedFrameId;
    equippedNameplate?: string;
    activityType?: ActivityType;
    activityTitle?: string;
    activitySubtitle?: string;
    activityExtra?: string;
    roles?: string[];
  },
  isVerifiedAdmin = false
): Promise<void> {
  const cleanUsername = patch.username.replace(/\s+/g, ' ').trim().slice(0, 32);
  if (cleanUsername.length < 2) {
    throw new Error('Username minimal 2 karakter.');
  }
  const cleanDisplayName = (patch.displayName ?? current.displayName ?? cleanUsername)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32);
  const cleanBio = patch.bio.trim().slice(0, 180);
  const cleanAvatar = sanitizeSafeMediaUrl(patch.avatarUrl, 28000);
  const cleanBanner = sanitizeSafeMediaUrl(patch.bannerUrl, 65000);

  if (patch.avatarUrl.trim() && !cleanAvatar) {
    throw new Error('URL foto profil tidak valid atau ukurannya melebihi batas kompresi.');
  }
  if (patch.bannerUrl.trim() && !cleanBanner) {
    throw new Error('URL banner profil tidak valid atau ukurannya melebihi batas kompresi.');
  }

  let targetFrame = isValidFrameId(patch.equippedFrame) ? patch.equippedFrame : 'none';
  if (
    targetFrame !== 'none' &&
    !isFrameUnlockedForProfile(current, targetFrame, Date.now(), isVerifiedAdmin)
  ) {
    if (targetFrame === current.equippedFrame && isVipChibiFrameId(targetFrame)) {
      // Auto-fallback to 'none' if previously equipped VIP trial just expired
      targetFrame = 'none';
    } else if (isVipChibiFrameId(targetFrame)) {
      throw new Error('Masa aktif Bingkai VIP Chibi ini belum dibuka atau sudah kedaluwarsa (Trial 50 Hari).');
    } else {
      throw new Error('Bingkai belum terbuka. Silakan lakukan aktivasi QRIS terlebih dahulu.');
    }
  }

  const cleanActivityType: ActivityType =
    patch.activityType === 'listen' || patch.activityType === 'game'
      ? patch.activityType
      : patch.activityType === 'none'
        ? 'none'
        : current.activityType || 'none';
  const cleanActivityTitle = (patch.activityTitle ?? current.activityTitle ?? '').trim().slice(0, 64);
  const cleanActivitySubtitle = (patch.activitySubtitle ?? current.activitySubtitle ?? '').trim().slice(0, 64);
  const cleanActivityExtra = (patch.activityExtra ?? current.activityExtra ?? '').trim().slice(0, 64);
  const cleanNameplate = (patch.equippedNameplate ?? current.equippedNameplate ?? 'oc_blurple')
    .trim()
    .slice(0, 64);
  const cleanRoles = (patch.roles ?? current.roles ?? [])
    .filter((r): r is string => typeof r === 'string' && /^#[0-9a-fA-F]{6}\|.+$/.test(r.trim()))
    .map((r) => r.trim().slice(0, 40))
    .slice(0, 8);

  try {
    await updateDoc(doc(db, 'profiles', uid), {
      username: cleanUsername,
      displayName: cleanDisplayName || cleanUsername,
      bio: cleanBio,
      avatarUrl: cleanAvatar,
      bannerUrl: cleanBanner,
      equippedFrame: targetFrame,
      equippedNameplate: cleanNameplate,
      activityType: cleanActivityType,
      activityTitle: cleanActivityTitle,
      activitySubtitle: cleanActivitySubtitle,
      activityExtra: cleanActivityExtra,
      roles: cleanRoles,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
  }
}

// ==================== ADMIN BAN / MODERATION SYSTEM ====================

function mapBannedUserDoc(uid: string, d: Record<string, any>): BannedUserRecord {
  return {
    uid: String(d.uid || uid),
    username: String(d.username || 'Pengguna'),
    reason: String(d.reason || 'Melanggar ketentuan JST'),
    bannedByUid: String(d.bannedByUid || ''),
    bannedAtMs: tsToMs(d.bannedAt)
  };
}

export function subscribeMyBanStatus(
  uid: string,
  onStatus: (ban: BannedUserRecord | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'banned_users', uid),
    (snap) => {
      if (!snap.exists()) {
        onStatus(null);
        return;
      }
      onStatus(mapBannedUserDoc(uid, snap.data() || {}));
    },
    () => {
      // ignore if user signed out
    }
  );
}

export function subscribeAllBannedUsersAdmin(
  onList: (bans: BannedUserRecord[]) => void
): () => void {
  const q = query(collection(db, 'banned_users'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapBannedUserDoc(d.id, d.data() || {}))
        .sort((a, b) => b.bannedAtMs - a.bannedAtMs);
      onList(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'banned_users')
  );
}

export async function banUserAccount(params: {
  targetUid: string;
  targetUsername: string;
  reason: string;
  adminUid: string;
}): Promise<void> {
  const cleanTargetUid = params.targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID pengguna tidak valid (hanya huruf, angka, _ atau -).');
  }
  if (cleanTargetUid === params.adminUid) {
    throw new Error('Tidak dapat mem-banned akun admin sendiri.');
  }
  const cleanReason =
    params.reason.trim().slice(0, 160) || 'Diblokir oleh Admin JST (DAO SURGAWI)';
  const cleanUsername = params.targetUsername.trim().slice(0, 32) || 'Pengguna';

  try {
    await setDoc(doc(db, 'banned_users', cleanTargetUid), {
      uid: cleanTargetUid,
      username: cleanUsername,
      reason: cleanReason,
      bannedByUid: params.adminUid,
      bannedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `banned_users/${cleanTargetUid}`);
  }
}

export async function unbanUserAccount(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'banned_users', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `banned_users/${targetUid}`);
  }
}

// ==================== CHAT MESSAGES & EXP ====================

export function subscribePublicMessages(
  onMessages: (msgs: ChatMessageRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'public_messages'),
    orderBy('createdAt', 'desc'),
    limit(MAX_CHAT_VISIBLE_LIMIT)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => {
          const data = d.data() || {};
          const msgType =
            data.messageType === 'image' || data.messageType === 'sticker'
              ? (data.messageType as ChatMessageType)
              : ('text' as ChatMessageType);
          return {
            id: String(data.id || d.id),
            senderUid: String(data.senderUid || ''),
            senderName: String(data.senderName || 'Operator'),
            senderFrame: isValidFrameId(data.senderFrame) ? data.senderFrame : ('none' as AnimatedFrameId),
            senderLevel: typeof data.senderLevel === 'number' ? data.senderLevel : 1,
            senderRealm: String(data.senderRealm || 'Alam Pembangunan Fondasi'),
            isDaoSovereign: Boolean(data.isDaoSovereign),
            messageType: msgType,
            text: String(data.text || ''),
            imageUrl: String(data.imageUrl || ''),
            stickerId: String(data.stickerId || ''),
            replyToName: String(data.replyToName || ''),
            replyToSnippet: String(data.replyToSnippet || ''),
            createdAtMs: tsToMs(data.createdAt)
          };
        })
        .reverse();
      onMessages(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'public_messages')
  );
}

export async function sendChatMessageWithExp(params: {
  profile: PublicProfile;
  text?: string;
  imageUrl?: string;
  stickerId?: string;
  groupId?: string;
  replyTo?: { name: string; snippet: string } | null;
  lastExpClientMs: number;
  isVerifiedAdmin?: boolean;
}): Promise<{
  expAwarded: boolean;
  newExpClientMs: number;
  leveledUp?: { fromLevel: number; toLevel: number; realmName: string };
}> {
  const { profile, groupId, replyTo, lastExpClientMs, isVerifiedAdmin = false } = params;
  const cleanText = (params.text || '').trim().slice(0, 1000);
  const cleanImage = sanitizeSafeMediaUrl(params.imageUrl || '', 140000);
  const cleanSticker = (params.stickerId || '').trim().slice(0, 32);

  if (params.imageUrl && !cleanImage) {
    throw new Error('Foto terlalu besar atau format tidak didukung.');
  }
  if (!cleanText && !cleanImage && !cleanSticker) {
    throw new Error('Pesan, foto, atau stiker tidak boleh kosong.');
  }

  const messageType: ChatMessageType = cleanSticker
    ? 'sticker'
    : cleanImage
      ? 'image'
      : 'text';

  const effectiveIsDao = Boolean(isVerifiedAdmin && profile.isDaoSovereign);
  const beforeProgress = calculateCultivationProgress(profile.exp, effectiveIsDao);
  const msgId = generateDocId('msg');
  const nowMs = Date.now();
  const canGrantExp =
    nowMs - lastExpClientMs >= 2600 &&
    nowMs - profile.lastExpAtMs >= 2600;

  const basePayload = {
    id: msgId,
    ...(groupId ? { groupId } : {}),
    senderUid: profile.uid,
    senderName: (profile.displayName || profile.username).slice(0, 32),
    senderFrame: profile.equippedFrame,
    senderLevel: beforeProgress.level,
    senderRealm: beforeProgress.realmName.slice(0, 48),
    isDaoSovereign: effectiveIsDao,
    messageType,
    text: cleanText,
    imageUrl: cleanImage,
    stickerId: cleanSticker,
    replyToName: (replyTo?.name || '').slice(0, 32),
    replyToSnippet: (replyTo?.snippet || '').slice(0, 120),
    createdAt: serverTimestamp()
  };

  const msgRef = groupId
    ? doc(db, 'groups', groupId, 'messages', msgId)
    : doc(db, 'public_messages', msgId);
  const targetPath = groupId ? `groups/${groupId}/messages/${msgId}` : `public_messages/${msgId}`;

  if (!canGrantExp) {
    try {
      await setDoc(msgRef, basePayload);
      return { expAwarded: false, newExpClientMs: lastExpClientMs };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, targetPath);
    }
  }

  try {
    const batch = writeBatch(db);
    batch.set(msgRef, basePayload);
    batch.update(doc(db, 'profiles', profile.uid), {
      exp: increment(EXP_PER_CHAT_MESSAGE),
      messageCount: increment(1),
      lastExpAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    await batch.commit();

    const afterProgress = calculateCultivationProgress(
      profile.exp + EXP_PER_CHAT_MESSAGE,
      effectiveIsDao
    );
    const leveledUp =
      !effectiveIsDao && afterProgress.level > beforeProgress.level
        ? {
            fromLevel: beforeProgress.level,
            toLevel: afterProgress.level,
            realmName: afterProgress.realmName
          }
        : undefined;

    return {
      expAwarded: true,
      newExpClientMs: nowMs,
      leveledUp
    };
  } catch {
    try {
      await setDoc(msgRef, basePayload);
      return { expAwarded: false, newExpClientMs: lastExpClientMs };
    } catch (err2) {
      handleFirestoreError(err2, OperationType.CREATE, targetPath);
    }
  }
}

export async function deleteChatMessage(msgId: string, groupId?: string): Promise<void> {
  const path = groupId ? `groups/${groupId}/messages/${msgId}` : `public_messages/${msgId}`;
  try {
    await deleteDoc(
      groupId ? doc(db, 'groups', groupId, 'messages', msgId) : doc(db, 'public_messages', msgId)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==================== CHAT GROUPS & MEMBERSHIP ====================

function mapGroupDoc(id: string, d: Record<string, any>): ChatGroupRecord {
  const activeCallUids = Array.isArray(d.activeCallUids)
    ? d.activeCallUids.filter((u: unknown): u is string => typeof u === 'string').slice(0, 5)
    : [];
  const rawHb = d.activeCallHeartbeats && typeof d.activeCallHeartbeats === 'object' ? d.activeCallHeartbeats : {};
  const activeCallHeartbeats: Record<string, number> = {};
  for (const k of activeCallUids) {
    if (typeof rawHb[k] === 'number') {
      activeCallHeartbeats[k] = rawHb[k];
    }
  }
  return {
    id: String(d.id || id),
    name: String(d.name || 'Grup JST'),
    description: String(d.description || ''),
    ownerUid: String(d.ownerUid || ''),
    visibility: d.visibility === 'private' ? 'private' : 'public',
    inviteCodeHash: String(d.inviteCodeHash || ''),
    activeCallUids,
    activeCallHeartbeats,
    memberCount: typeof d.memberCount === 'number' ? d.memberCount : 1,
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

const JOINED_GROUPS_STORAGE_PREFIX = 'jst_joined_groups_v1_';

function readStoredJoinedGroupIds(uid: string): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(`${JOINED_GROUPS_STORAGE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && DOC_ID_REGEX.test(id))
      .slice(0, 40);
  } catch {
    return [];
  }
}

function writeStoredJoinedGroupIds(uid: string, ids: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const deduped = Array.from(new Set(ids.filter((id) => DOC_ID_REGEX.test(id)))).slice(0, 40);
    window.localStorage.setItem(`${JOINED_GROUPS_STORAGE_PREFIX}${uid}`, JSON.stringify(deduped));
  } catch {
    // ignore storage quota errors
  }
}

function rememberJoinedGroupId(uid: string, groupId: string): void {
  if (!uid || !DOC_ID_REGEX.test(groupId)) return;
  const current = readStoredJoinedGroupIds(uid);
  if (!current.includes(groupId)) {
    writeStoredJoinedGroupIds(uid, [groupId, ...current]);
  }
}

function forgetJoinedGroupId(uid: string, groupId: string): void {
  if (!uid || !groupId) return;
  const current = readStoredJoinedGroupIds(uid);
  if (current.includes(groupId)) {
    writeStoredJoinedGroupIds(
      uid,
      current.filter((id) => id !== groupId)
    );
  }
}

export async function fetchAccessibleGroups(uid: string): Promise<ChatGroupRecord[]> {
  try {
    const publicQ = query(collection(db, 'groups'), where('visibility', '==', 'public'), limit(25));
    const ownedQ = query(collection(db, 'groups'), where('ownerUid', '==', uid), limit(20));
    const [pubSnaps, ownSnaps] = await Promise.all([getDocs(publicQ), getDocs(ownedQ)]);
    const map = new Map<string, ChatGroupRecord>();
    for (const s of pubSnaps.docs) {
      map.set(s.id, mapGroupDoc(s.id, s.data() || {}));
    }
    for (const s of ownSnaps.docs) {
      map.set(s.id, mapGroupDoc(s.id, s.data() || {}));
    }

    // Rehydrate private/non-public joined groups persisted in local cache
    const storedIds = readStoredJoinedGroupIds(uid);
    const missingIds = storedIds.filter((id) => !map.has(id)).slice(0, 20);
    if (missingIds.length > 0) {
      const validIds: string[] = [];
      await Promise.all(
        missingIds.map(async (gid) => {
          try {
            const isMem = await checkIsGroupMember(gid, uid);
            if (!isMem) return;
            const grpSnap = await getDoc(doc(db, 'groups', gid));
            if (!grpSnap.exists()) return;
            map.set(gid, mapGroupDoc(gid, grpSnap.data() || {}));
            validIds.push(gid);
          } catch {
            // skip deleted or inaccessible group
          }
        })
      );
      const retained = storedIds.filter((id) => map.has(id) || validIds.includes(id));
      if (retained.length !== storedIds.length) {
        writeStoredJoinedGroupIds(uid, retained);
      }
    }

    return Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'groups');
  }
}

export async function fetchAllGroupsOwnerAdmin(isVerifiedOwnerAdmin: boolean): Promise<ChatGroupRecord[]> {
  if (!isVerifiedOwnerAdmin) {
    throw new Error('Hanya Owner Administrator yang dapat melihat seluruh grup privat & publik.');
  }
  try {
    const q = query(collection(db, 'groups'), limit(60));
    const snaps = await getDocs(q);
    return snaps.docs
      .map((s) => mapGroupDoc(s.id, s.data() || {}))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'groups');
  }
}

export async function createChatGroup(params: {
  profile: PublicProfile;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  inviteCode?: string;
}): Promise<ChatGroupRecord> {
  const cleanName = params.name.trim().slice(0, 48);
  if (cleanName.length < 2) {
    throw new Error('Nama grup minimal 2 karakter.');
  }
  const cleanDesc = params.description.trim().slice(0, 160);
  const groupId = generateDocId('grp');
  const rawInviteCode = (params.inviteCode || '').trim();
  if (params.visibility === 'private' && rawInviteCode.length < 4) {
    throw new Error('Grup privat wajib memiliki kode undangan minimal 4 karakter.');
  }
  const inviteHash =
    params.visibility === 'private'
      ? await hashGroupInviteCode(rawInviteCode)
      : '';

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId), {
      id: groupId,
      name: cleanName,
      description: cleanDesc,
      ownerUid: params.profile.uid,
      visibility: params.visibility,
      inviteCodeHash: '',
      activeCallUids: [],
      activeCallHeartbeats: {},
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    if (params.visibility === 'private' && inviteHash) {
      batch.set(doc(db, 'groups', groupId, 'private', 'invite'), {
        id: 'invite',
        hash: inviteHash,
        updatedAt: serverTimestamp()
      });
    }
    batch.set(doc(db, 'groups', groupId, 'members', params.profile.uid), {
      uid: params.profile.uid,
      username: params.profile.username.slice(0, 32),
      role: 'owner',
      inviteCodeProof: inviteHash,
      joinedAt: serverTimestamp()
    });
    await batch.commit();
    rememberJoinedGroupId(params.profile.uid, groupId);

    return {
      id: groupId,
      name: cleanName,
      description: cleanDesc,
      ownerUid: params.profile.uid,
      visibility: params.visibility,
      inviteCodeHash: '',
      activeCallUids: [],
      activeCallHeartbeats: {},
      memberCount: 1,
      updatedAtMs: Date.now()
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${groupId}`);
  }
}

export async function joinGroupRoom(params: {
  groupId: string;
  profile: PublicProfile;
  inviteCode?: string;
  isOwnerAdmin?: boolean;
}): Promise<ChatGroupRecord> {
  const cleanGroupId = params.groupId.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanGroupId)) {
    throw new Error('ID Grup tidak valid.');
  }

  let attemptedPrivateJoin = false;
  try {
    const grpRef = doc(db, 'groups', cleanGroupId);
    const memberRef = doc(db, 'groups', cleanGroupId, 'members', params.profile.uid);
    const preHashedProof = params.inviteCode?.trim()
      ? await hashGroupInviteCode(params.inviteCode)
      : '';

    const joinedGroup = await runTransaction(db, async (tx) => {
      const grpSnap = await tx.get(grpRef);
      if (!grpSnap.exists()) {
        throw new Error('Grup tidak ditemukan. Periksa kembali ID Grup.');
      }
      const grp = mapGroupDoc(cleanGroupId, grpSnap.data() || {});

      const memberSnap = await tx.get(memberRef);
      if (memberSnap.exists()) {
        return grp;
      }

      let proof = '';
      if (grp.visibility === 'private' && !params.isOwnerAdmin) {
        attemptedPrivateJoin = true;
        proof = preHashedProof;
        if (!proof) {
          throw new Error('Grup ini bersifat privat. Masukkan kode undangan yang valid.');
        }
      }

      tx.set(memberRef, {
        uid: params.profile.uid,
        username: params.profile.username.slice(0, 32),
        role: 'member',
        inviteCodeProof: proof,
        joinedAt: serverTimestamp()
      });
      tx.update(grpRef, {
        memberCount: grp.memberCount + 1,
        updatedAt: serverTimestamp()
      });
      return { ...grp, memberCount: grp.memberCount + 1 };
    });

    rememberJoinedGroupId(params.profile.uid, cleanGroupId);
    return joinedGroup;
  } catch (err: any) {
    if (
      attemptedPrivateJoin &&
      (err?.code === 'permission-denied' ||
        (err instanceof Error && (err.message.includes('permission') || err.message.includes('Missing'))))
    ) {
      throw new Error('Kode undangan grup privat salah.');
    }
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('Missing')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `groups/${cleanGroupId}/members`);
  }
}

async function deleteSubcollectionDocsSafe(groupId: string, subcol: string): Promise<void> {
  try {
    for (let round = 0; round < 6; round += 1) {
      const snap = await getDocs(query(collection(db, 'groups', groupId, subcol), limit(250)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      if (snap.size < 250) break;
    }
  } catch {
    // Non-fatal: e.g. staff deleting a public group they never joined
  }
}

export async function deleteChatGroup(params: {
  groupId: string;
  actorUid: string;
  isOwnerAdmin: boolean;
  isTeamAdmin?: boolean;
  isModerator?: boolean;
}): Promise<void> {
  const cleanGroupId = params.groupId.trim();
  if (!DOC_ID_REGEX.test(cleanGroupId)) {
    throw new Error('ID Grup tidak valid.');
  }

  try {
    const grpRef = doc(db, 'groups', cleanGroupId);
    const grpSnap = await getDoc(grpRef);
    if (!grpSnap.exists()) {
      forgetJoinedGroupId(params.actorUid, cleanGroupId);
      return;
    }
    const grp = mapGroupDoc(cleanGroupId, grpSnap.data() || {});
    const isCreator = grp.ownerUid === params.actorUid;
    const isStaffPublic =
      grp.visibility === 'public' && Boolean(params.isTeamAdmin || params.isModerator);

    if (!params.isOwnerAdmin && !isCreator && !isStaffPublic) {
      throw new Error(
        grp.visibility === 'private'
          ? 'Hanya Owner Administrator atau pembuat grup yang dapat menghapus grup privat.'
          : 'Anda tidak memiliki izin menghapus grup ini.'
      );
    }

    // Delete subcollection documents BEFORE deleting parent group doc so rules referencing groups/{groupId} stay valid
    await Promise.all([
      deleteSubcollectionDocsSafe(cleanGroupId, 'messages'),
      deleteSubcollectionDocsSafe(cleanGroupId, 'call_participants'),
      deleteSubcollectionDocsSafe(cleanGroupId, 'watch_party'),
      deleteSubcollectionDocsSafe(cleanGroupId, 'private')
    ]);
    await deleteSubcollectionDocsSafe(cleanGroupId, 'members');

    await deleteDoc(grpRef);
    forgetJoinedGroupId(params.actorUid, cleanGroupId);
  } catch (err: any) {
    if (
      err instanceof Error &&
      !err.message.includes('permission') &&
      !err.message.includes('Missing')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `groups/${cleanGroupId}`);
  }
}

export async function leaveGroupRoom(groupId: string, uid: string): Promise<void> {
  const cleanGroupId = groupId.trim();
  if (!DOC_ID_REGEX.test(cleanGroupId) || !DOC_ID_REGEX.test(uid)) {
    throw new Error('ID grup atau pengguna tidak valid.');
  }
  try {
    const grpRef = doc(db, 'groups', cleanGroupId);
    const memberRef = doc(db, 'groups', cleanGroupId, 'members', uid);
    await runTransaction(db, async (tx) => {
      const grpSnap = await tx.get(grpRef);
      if (!grpSnap.exists()) return;
      const grp = mapGroupDoc(cleanGroupId, grpSnap.data() || {});
      if (grp.ownerUid === uid) {
        throw new Error('Pemilik grup tidak dapat keluar langsung. Hapus grup atau biarkan grup tetap aktif.');
      }
      const memSnap = await tx.get(memberRef);
      if (!memSnap.exists()) return;
      tx.delete(memberRef);
      if (grp.memberCount > 1) {
        tx.update(grpRef, {
          memberCount: grp.memberCount - 1,
          updatedAt: serverTimestamp()
        });
      }
    });
    forgetJoinedGroupId(uid, cleanGroupId);
  } catch (err: any) {
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('Missing')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `groups/${cleanGroupId}/members/${uid}`);
  }
}

export async function checkIsGroupMember(groupId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'groups', groupId, 'members', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeGroupMetadata(
  groupId: string,
  onGroup: (group: ChatGroupRecord | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'groups', groupId),
    (snap) => {
      if (!snap.exists()) {
        onGroup(null);
        return;
      }
      onGroup(mapGroupDoc(groupId, snap.data() || {}));
    },
    (error) => handleFirestoreError(error, OperationType.GET, `groups/${groupId}`)
  );
}

export function subscribeGroupMessages(
  groupId: string,
  onMessages: (msgs: ChatMessageRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'groups', groupId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(MAX_CHAT_VISIBLE_LIMIT)
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => {
          const data = d.data() || {};
          const msgType =
            data.messageType === 'image' || data.messageType === 'sticker'
              ? (data.messageType as ChatMessageType)
              : ('text' as ChatMessageType);
          return {
            id: String(data.id || d.id),
            groupId,
            senderUid: String(data.senderUid || ''),
            senderName: String(data.senderName || 'Operator'),
            senderFrame: isValidFrameId(data.senderFrame) ? data.senderFrame : ('none' as AnimatedFrameId),
            senderLevel: typeof data.senderLevel === 'number' ? data.senderLevel : 1,
            senderRealm: String(data.senderRealm || 'Alam Pembangunan Fondasi'),
            isDaoSovereign: Boolean(data.isDaoSovereign),
            messageType: msgType,
            text: String(data.text || ''),
            imageUrl: String(data.imageUrl || ''),
            stickerId: String(data.stickerId || ''),
            replyToName: String(data.replyToName || ''),
            replyToSnippet: String(data.replyToSnippet || ''),
            createdAtMs: tsToMs(data.createdAt)
          };
        })
        .reverse();
      onMessages(rows);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `groups/${groupId}/messages`)
  );
}

// ==================== 5-WAY GROUP VOICE / VIDEO CALL ====================

export const STALE_CALL_SLOT_MS = 65_000;

export function getLiveCallUids(group: Pick<ChatGroupRecord, 'activeCallUids' | 'activeCallHeartbeats'>, nowMs = Date.now()): string[] {
  return group.activeCallUids.filter((uid) => {
    const hb = group.activeCallHeartbeats[uid];
    return typeof hb === 'number' && nowMs - hb <= STALE_CALL_SLOT_MS;
  });
}

export function countLiveCallParticipants(group: Pick<ChatGroupRecord, 'activeCallUids' | 'activeCallHeartbeats'>, nowMs = Date.now()): number {
  return getLiveCallUids(group, nowMs).length;
}

export async function joinGroupCallSlotAtomic(params: {
  groupId: string;
  profile: PublicProfile;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isVerifiedAdmin?: boolean;
}): Promise<{ evictedStaleUids: string[] }> {
  const { groupId, profile, audioEnabled, videoEnabled, isVerifiedAdmin = false } = params;
  const grpRef = doc(db, 'groups', groupId);
  const partRef = doc(db, 'groups', groupId, 'call_participants', profile.uid);
  const effectiveIsDao = Boolean(isVerifiedAdmin && profile.isDaoSovereign);
  const progress = calculateCultivationProgress(profile.exp, effectiveIsDao);
  const evictedStaleUids: string[] = [];

  try {
    await runTransaction(db, async (tx) => {
      evictedStaleUids.length = 0;
      const nowMs = Date.now();
      const [grpSnap, partSnap] = await Promise.all([tx.get(grpRef), tx.get(partRef)]);
      if (!grpSnap.exists()) {
        throw new Error('Grup tidak ditemukan.');
      }
      const grp = mapGroupDoc(groupId, grpSnap.data() || {});
      const freshUids: string[] = [];
      const freshHeartbeats: Record<string, number> = {};

      for (const existingUid of grp.activeCallUids) {
        const hb = grp.activeCallHeartbeats[existingUid] || 0;
        if (existingUid === profile.uid) continue;
        if (nowMs - hb <= STALE_CALL_SLOT_MS) {
          freshUids.push(existingUid);
          freshHeartbeats[existingUid] = hb;
        } else {
          evictedStaleUids.push(existingUid);
        }
      }

      if (freshUids.length >= MAX_GROUP_CALL_PARTICIPANTS) {
        throw new Error(`Room Call Penuh (${MAX_GROUP_CALL_PARTICIPANTS}/${MAX_GROUP_CALL_PARTICIPANTS} peserta aktif).`);
      }

      const nextUids = [...freshUids, profile.uid];
      freshHeartbeats[profile.uid] = nowMs;

      tx.update(grpRef, {
        activeCallUids: nextUids,
        activeCallHeartbeats: freshHeartbeats,
        updatedAt: serverTimestamp()
      });

      if (partSnap.exists()) {
        // Rejoining before stale doc cleanup: must use update matching strict Firestore rules
        tx.update(partRef, {
          audioEnabled,
          videoEnabled,
          lastSeenAt: serverTimestamp()
        });
      } else {
        tx.set(partRef, {
          uid: profile.uid,
          username: profile.username.slice(0, 32),
          avatarUrl: sanitizeSafeMediaUrl(profile.avatarUrl, 28000),
          equippedFrame: profile.equippedFrame,
          level: progress.level,
          isDaoSovereign: effectiveIsDao,
          audioEnabled,
          videoEnabled,
          joinedAt: serverTimestamp(),
          lastSeenAt: serverTimestamp()
        });
      }
    });

    for (const staleUid of evictedStaleUids) {
      void deleteDoc(doc(db, 'groups', groupId, 'call_participants', staleUid)).catch(() => {});
    }
    return { evictedStaleUids };
  } catch (err: any) {
    if (err instanceof Error && (err.message.includes('Room Call Penuh') || err.message.includes('Grup tidak ditemukan'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}/call_participants/${profile.uid}`);
  }
}

export async function heartbeatGroupCallSlot(groupId: string, uid: string): Promise<void> {
  const grpRef = doc(db, 'groups', groupId);
  const partRef = doc(db, 'groups', groupId, 'call_participants', uid);
  try {
    await Promise.all([
      runTransaction(db, async (tx) => {
        const grpSnap = await tx.get(grpRef);
        if (!grpSnap.exists()) return;
        const grp = mapGroupDoc(groupId, grpSnap.data() || {});
        if (!grp.activeCallUids.includes(uid)) return;
        const nextHb = { ...grp.activeCallHeartbeats, [uid]: Date.now() };
        tx.update(grpRef, {
          activeCallHeartbeats: nextHb,
          updatedAt: serverTimestamp()
        });
      }),
      updateDoc(partRef, { lastSeenAt: serverTimestamp() }).catch(() => {})
    ]);
  } catch {
    // non-fatal heartbeat miss
  }
}

export async function updateCallParticipantMediaState(params: {
  groupId: string;
  uid: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'groups', params.groupId, 'call_participants', params.uid), {
      audioEnabled: params.audioEnabled,
      videoEnabled: params.videoEnabled,
      lastSeenAt: serverTimestamp()
    });
  } catch {
    // ignore
  }
}

export async function leaveGroupCallSlotAtomic(groupId: string, uid: string): Promise<void> {
  const grpRef = doc(db, 'groups', groupId);
  const partRef = doc(db, 'groups', groupId, 'call_participants', uid);
  try {
    await runTransaction(db, async (tx) => {
      const grpSnap = await tx.get(grpRef);
      if (grpSnap.exists()) {
        const grp = mapGroupDoc(groupId, grpSnap.data() || {});
        const nextUids = grp.activeCallUids.filter((u) => u !== uid);
        const nextHb: Record<string, number> = {};
        for (const k of nextUids) {
          if (typeof grp.activeCallHeartbeats[k] === 'number') {
            nextHb[k] = grp.activeCallHeartbeats[k];
          }
        }
        tx.update(grpRef, {
          activeCallUids: nextUids,
          activeCallHeartbeats: nextHb,
          updatedAt: serverTimestamp()
        });
      }
      tx.delete(partRef);
    });
  } catch {
    void deleteDoc(partRef).catch(() => {});
  }
}

export function subscribeCallParticipants(
  groupId: string,
  onParticipants: (list: CallParticipantRecord[]) => void
): () => void {
  const q = query(collection(db, 'groups', groupId, 'call_participants'), limit(MAX_GROUP_CALL_PARTICIPANTS));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          uid: String(data.uid || d.id),
          username: String(data.username || 'Operator'),
          avatarUrl: String(data.avatarUrl || ''),
          equippedFrame: isValidFrameId(data.equippedFrame) ? data.equippedFrame : ('none' as AnimatedFrameId),
          level: typeof data.level === 'number' ? data.level : 1,
          isDaoSovereign: Boolean(data.isDaoSovereign),
          audioEnabled: Boolean(data.audioEnabled),
          videoEnabled: Boolean(data.videoEnabled)
        };
      });
      onParticipants(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `groups/${groupId}/call_participants`)
  );
}

export async function sendWebRtcSignal(params: {
  groupId: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'ice';
  payload: string;
}): Promise<void> {
  const signalId = generateDocId('sig');
  try {
    await setDoc(doc(db, 'groups', params.groupId, 'call_signals', signalId), {
      fromUid: params.fromUid,
      toUid: params.toUid,
      type: params.type,
      payload: params.payload.slice(0, 12000),
      createdAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${params.groupId}/call_signals/${signalId}`);
  }
}

export function subscribeIncomingWebRtcSignals(
  groupId: string,
  myUid: string,
  onSignals: (signals: CallSignalRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'groups', groupId, 'call_signals'),
    where('toUid', '==', myUid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const added: CallSignalRecord[] = [];
      for (const ch of snap.docChanges()) {
        if (ch.type === 'added') {
          const d = ch.doc.data() || {};
          added.push({
            id: ch.doc.id,
            fromUid: String(d.fromUid || ''),
            toUid: String(d.toUid || ''),
            type: d.type === 'offer' || d.type === 'answer' ? d.type : 'ice',
            payload: String(d.payload || '')
          });
        }
      }
      if (added.length > 0) {
        onSignals(added);
      }
    },
    (error) => handleFirestoreError(error, OperationType.LIST, `groups/${groupId}/call_signals`)
  );
}

export async function consumeWebRtcSignal(groupId: string, signalId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'groups', groupId, 'call_signals', signalId));
  } catch {
    // ignore
  }
}

// ==================== QRIS FRAME PURCHASES (Rp 15.000 / VIP Rp 20.000 / Bundle Rp 35.000) ====================

function resolveFrameOrderItemId(raw: unknown): FrameOrderItemId {
  if (raw === VIP_BUNDLE_ITEM_ID) return VIP_BUNDLE_ITEM_ID;
  if (typeof raw === 'string' && PAID_FRAME_IDS.includes(raw as PaidFrameId)) {
    return raw as PaidFrameId;
  }
  return PAID_FRAME_IDS[0];
}

function mapFrameOrderDoc(id: string, d: Record<string, any>): FrameOrderRecord {
  const frameId = resolveFrameOrderItemId(d.frameId);
  const defaultAmount =
    frameId === VIP_BUNDLE_ITEM_ID
      ? VIP_BUNDLE_PRICE_IDR
      : isVipChibiFrameId(frameId)
        ? VIP_FRAME_PRICE_IDR
        : FRAME_PRICE_IDR;
  return {
    id: String(d.id || id),
    buyerUid: String(d.buyerUid || ''),
    buyerName: String(d.buyerName || 'Operator'),
    frameId,
    frameName: String(d.frameName || 'Bingkai Animasi'),
    amountIdr: typeof d.amountIdr === 'number' ? d.amountIdr : defaultAmount,
    paymentCode: String(d.paymentCode || ''),
    payerAccountName: String(d.payerAccountName || ''),
    txReference: String(d.txReference || ''),
    status: d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending',
    adminNote: String(d.adminNote || ''),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

export async function createQrisFrameOrder(params: {
  profile: PublicProfile;
  frameId: FrameOrderItemId;
  payerAccountName: string;
  txReference: string;
}): Promise<FrameOrderRecord> {
  const isBundle = params.frameId === VIP_BUNDLE_ITEM_ID;
  const frame = isBundle ? undefined : PROFILE_FRAMES_CATALOG.find((f) => f.id === params.frameId);
  if (!isBundle && (!frame || frame.exclusiveOwner)) {
    throw new Error('Pilihan bingkai tidak valid.');
  }
  const cleanPayer = params.payerAccountName.trim().slice(0, 64);
  if (cleanPayer.length < 2) {
    throw new Error('Masukkan nama pengirim / akun e-wallet atau bank Anda.');
  }
  const cleanRef = params.txReference.trim().slice(0, 64);
  const orderId = generateDocId('ord');
  const paymentCode = `JST-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const itemName = isBundle
    ? 'Paket VIP 1 Bulan (Acak + Badge VIP)'
    : frame!.name.slice(0, 64);
  const amountIdr = isBundle
    ? VIP_BUNDLE_PRICE_IDR
    : isVipChibiFrameId(params.frameId)
      ? VIP_FRAME_PRICE_IDR
      : FRAME_PRICE_IDR;

  const payload = {
    id: orderId,
    buyerUid: params.profile.uid,
    buyerName: params.profile.username.slice(0, 32),
    frameId: params.frameId,
    frameName: itemName,
    amountIdr,
    paymentCode,
    payerAccountName: cleanPayer,
    txReference: cleanRef,
    status: 'pending' as const,
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'frame_orders', orderId), payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `frame_orders/${orderId}`);
  }
}

export function subscribeMyFrameOrders(
  uid: string,
  onOrders: (orders: FrameOrderRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'frame_orders'),
    where('buyerUid', '==', uid),
    limit(25)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapFrameOrderDoc(d.id, d.data() || {}))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onOrders(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'frame_orders')
  );
}

export function subscribeAllFrameOrdersAdmin(
  onOrders: (orders: FrameOrderRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'frame_orders'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapFrameOrderDoc(d.id, d.data() || {}));
      onOrders(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'frame_orders')
  );
}

export async function reviewQrisFrameOrder(params: {
  order: FrameOrderRecord;
  approve: boolean;
  adminNote?: string;
  adminUid?: string;
}): Promise<{ grantedFrameId?: string; grantedBadgeId?: string }> {
  const { order, approve, adminNote } = params;
  const trimmedNote = (adminNote || '').trim();
  const cleanNote = (trimmedNote || (approve ? 'Pembayaran QRIS terverifikasi' : 'Bukti belum sesuai')).slice(0, 160);
  const actorUid = (params.adminUid || auth.currentUser?.uid || '').trim();

  try {
    const batch = writeBatch(db);
    let grantedFrameId: string | undefined;
    let grantedBadgeId: string | undefined;

    batch.update(doc(db, 'frame_orders', order.id), {
      status: approve ? 'approved' : 'rejected',
      adminNote: cleanNote,
      updatedAt: serverTimestamp()
    });

    if (approve) {
      const profileRef = doc(db, 'profiles', order.buyerUid);
      if (order.frameId === VIP_BUNDLE_ITEM_ID) {
        const randomVipId =
          VIP_CHIBI_FRAME_IDS[Math.floor(Math.random() * VIP_CHIBI_FRAME_IDS.length)] ||
          VIP_CHIBI_FRAME_IDS[0];
        const expiresAtMs = Math.floor(Date.now() + VIP_BUNDLE_TRIAL_DAYS * 86_400_000);
        batch.update(profileRef, {
          unlockedFrames: arrayUnion(randomVipId),
          [`frameExpirations.${randomVipId}`]: expiresAtMs,
          updatedAt: serverTimestamp()
        });
        grantedFrameId = randomVipId;

        if (actorUid) {
          const userBadgesRef = doc(db, 'user_badges', order.buyerUid);
          const badgeSnap = await getDoc(userBadgesRef);
          const existingIds =
            badgeSnap.exists() && Array.isArray(badgeSnap.data()?.badgeIds)
              ? (badgeSnap.data()!.badgeIds as unknown[]).filter((x): x is string => typeof x === 'string')
              : [];
          const nextBadgeIds = existingIds.includes(SYSTEM_VIP_BADGE.id)
            ? existingIds
            : [...existingIds.slice(0, 23), SYSTEM_VIP_BADGE.id];
          batch.set(userBadgesRef, {
            uid: order.buyerUid,
            badgeIds: nextBadgeIds,
            updatedByUid: actorUid,
            updatedAt: serverTimestamp()
          });
          grantedBadgeId = SYSTEM_VIP_BADGE.id;
        }
      } else if (isVipChibiFrameId(order.frameId)) {
        const expiresAtMs = Math.floor(Date.now() + VIP_TRIAL_DAYS * 86_400_000);
        batch.update(profileRef, {
          unlockedFrames: arrayUnion(order.frameId),
          [`frameExpirations.${order.frameId}`]: expiresAtMs,
          updatedAt: serverTimestamp()
        });
        grantedFrameId = order.frameId;
      } else {
        batch.update(profileRef, {
          unlockedFrames: arrayUnion(order.frameId),
          updatedAt: serverTimestamp()
        });
        grantedFrameId = order.frameId;
      }
    }

    await batch.commit();
    return { grantedFrameId, grantedBadgeId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `frame_orders/${order.id}`);
  }
}

export async function ownerGiftFrameToUser(params: {
  targetUid: string;
  frameId: PaidFrameId;
  trialDays?: number;
  equipNow?: boolean;
}): Promise<{ expiresAtMs?: number }> {
  const cleanUid = params.targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanUid)) {
    throw new Error('UID penerima tidak valid.');
  }
  if (!PAID_FRAME_IDS.includes(params.frameId)) {
    throw new Error('Bingkai hadiah tidak valid.');
  }

  const isVip = isVipChibiFrameId(params.frameId);
  const cleanDays = isVip
    ? Math.max(1, Math.min(365, Math.floor(params.trialDays ?? VIP_TRIAL_DAYS)))
    : undefined;
  const expiresAtMs = cleanDays ? Math.floor(Date.now() + cleanDays * 86_400_000) : undefined;

  const updatePayload: Record<string, any> = {
    unlockedFrames: arrayUnion(params.frameId),
    updatedAt: serverTimestamp()
  };
  if (expiresAtMs) {
    updatePayload[`frameExpirations.${params.frameId}`] = expiresAtMs;
  }
  if (params.equipNow) {
    updatePayload.equippedFrame = params.frameId;
  }

  try {
    await updateDoc(doc(db, 'profiles', cleanUid), updatePayload);
    return { expiresAtMs };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${cleanUid}`);
  }
}

// ==================== JST ONLINE MARKETPLACE ====================

function mapMarketplaceItemDoc(id: string, d: Record<string, any>): MarketplaceItemRecord {
  const cat = MARKETPLACE_CATEGORIES.includes(d.category) ? d.category : 'Lainnya';
  const status: MarketplaceItemRecord['status'] =
    d.status === 'sold' ? 'sold' : d.status === 'rejected' ? 'rejected' : 'available';
  return {
    id: String(d.id || id),
    sellerUid: String(d.sellerUid || ''),
    sellerName: String(d.sellerName || 'Penjual'),
    sellerFrame: isValidFrameId(d.sellerFrame) ? d.sellerFrame : ('none' as AnimatedFrameId),
    sellerLevel: typeof d.sellerLevel === 'number' ? d.sellerLevel : 1,
    sellerIsDao: Boolean(d.sellerIsDao),
    title: String(d.title || 'Produk JST'),
    description: String(d.description || ''),
    category: cat,
    condition: d.condition === 'Bekas' ? 'Bekas' : 'Baru',
    priceIdr: typeof d.priceIdr === 'number' ? d.priceIdr : 1000,
    imageUrl: String(d.imageUrl || ''),
    contactInfo: String(d.contactInfo || ''),
    status,
    rejectedReason: String(d.rejectedReason || ''),
    rejectedByUid: String(d.rejectedByUid || ''),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

function mapMarketplaceOrderDoc(id: string, d: Record<string, any>): MarketplaceOrderRecord {
  const status =
    d.status === 'confirmed' || d.status === 'completed' || d.status === 'cancelled'
      ? d.status
      : 'pending';
  return {
    id: String(d.id || id),
    itemId: String(d.itemId || ''),
    itemTitle: String(d.itemTitle || 'Produk'),
    sellerUid: String(d.sellerUid || ''),
    sellerName: String(d.sellerName || 'Penjual'),
    buyerUid: String(d.buyerUid || ''),
    buyerName: String(d.buyerName || 'Pembeli'),
    buyerContact: String(d.buyerContact || ''),
    shippingNote: String(d.shippingNote || ''),
    quantity: typeof d.quantity === 'number' ? d.quantity : 1,
    totalIdr: typeof d.totalIdr === 'number' ? d.totalIdr : 0,
    status,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

export function subscribeMarketplaceItems(
  onItems: (items: MarketplaceItemRecord[]) => void
): () => void {
  const q = query(
    collection(db, 'marketplace_items'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapMarketplaceItemDoc(d.id, d.data() || {}));
      onItems(list);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'marketplace_items')
  );
}

export async function createMarketplaceItem(params: {
  profile: PublicProfile;
  title: string;
  description: string;
  category: MarketplaceCategory;
  condition: 'Baru' | 'Bekas';
  priceIdr: number;
  imageUrl: string;
  contactInfo: string;
  isVerifiedAdmin?: boolean;
}): Promise<MarketplaceItemRecord> {
  const cleanTitle = params.title.trim().slice(0, 80);
  if (cleanTitle.length < 3) {
    throw new Error('Judul barang minimal 3 karakter.');
  }
  const cleanDesc = params.description.trim().slice(0, 800);
  if (cleanDesc.length < 5) {
    throw new Error('Deskripsi barang minimal 5 karakter.');
  }
  const cleanPrice = Math.floor(params.priceIdr);
  if (!Number.isFinite(cleanPrice) || cleanPrice < 1000 || cleanPrice > 1000000000) {
    throw new Error('Harga harus antara Rp 1.000 hingga Rp 1.000.000.000.');
  }
  const cleanContact = params.contactInfo.trim().slice(0, 80);
  if (cleanContact.length < 3) {
    throw new Error('Masukkan kontak penjual (WhatsApp / Telegram / catatan transaksi).');
  }
  const cleanImage = sanitizeSafeMediaUrl(params.imageUrl, 125000);
  if (params.imageUrl.trim() && !cleanImage) {
    throw new Error('Foto produk terlalu besar atau format tidak valid.');
  }

  const effectiveIsDao = Boolean(params.isVerifiedAdmin && params.profile.isDaoSovereign);
  const progress = calculateCultivationProgress(params.profile.exp, effectiveIsDao);
  const itemId = generateDocId('mkt');
  const payload = {
    id: itemId,
    sellerUid: params.profile.uid,
    sellerName: (params.profile.displayName || params.profile.username).slice(0, 32),
    sellerFrame: params.profile.equippedFrame,
    sellerLevel: progress.level,
    sellerIsDao: effectiveIsDao,
    title: cleanTitle,
    description: cleanDesc,
    category: params.category,
    condition: params.condition,
    priceIdr: cleanPrice,
    imageUrl: cleanImage,
    contactInfo: cleanContact,
    status: 'available' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'marketplace_items', itemId), payload);
    return {
      ...payload,
      rejectedReason: '',
      rejectedByUid: '',
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `marketplace_items/${itemId}`);
  }
}

export async function updateMarketplaceItemStatus(
  itemId: string,
  status: 'available' | 'sold'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'marketplace_items', itemId), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `marketplace_items/${itemId}`);
  }
}

export async function rejectMarketplaceItem(params: {
  itemId: string;
  reason: string;
  actorUid: string;
}): Promise<void> {
  const cleanReason =
    params.reason.trim().slice(0, 200) || 'Dagangan melanggar ketentuan Marketplace JST.';
  try {
    await updateDoc(doc(db, 'marketplace_items', params.itemId), {
      status: 'rejected',
      rejectedReason: cleanReason,
      rejectedByUid: params.actorUid,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `marketplace_items/${params.itemId}`);
  }
}

export async function restoreMarketplaceItem(itemId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'marketplace_items', itemId), {
      status: 'available',
      rejectedReason: '',
      rejectedByUid: '',
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `marketplace_items/${itemId}`);
  }
}

export async function deleteMarketplaceItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'marketplace_items', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `marketplace_items/${itemId}`);
  }
}

export async function createMarketplaceOrder(params: {
  item: MarketplaceItemRecord;
  buyer: PublicProfile;
  quantity: number;
  buyerContact: string;
  shippingNote: string;
}): Promise<MarketplaceOrderRecord> {
  if (params.item.sellerUid === params.buyer.uid) {
    throw new Error('Anda tidak dapat membeli barang milik Anda sendiri.');
  }
  if (params.item.status === 'rejected') {
    throw new Error('Dagangan ini ditolak oleh moderasi dan tidak dapat dibeli.');
  }
  if (params.item.status !== 'available') {
    throw new Error('Maaf, barang ini sudah terjual.');
  }
  const qty = Math.max(1, Math.min(99, Math.floor(Number.isFinite(params.quantity) ? params.quantity : 1)));
  const cleanContact = params.buyerContact.trim().slice(0, 80);
  if (cleanContact.length < 3) {
    throw new Error('Masukkan kontak WhatsApp / nomor aktif Anda.');
  }
  const cleanNote = params.shippingNote.trim().slice(0, 240);
  const orderId = generateDocId('mord');

  try {
    // Re-check latest listing status & price to avoid stale-price rule rejections
    const liveItemSnap = await getDoc(doc(db, 'marketplace_items', params.item.id));
    if (!liveItemSnap.exists()) {
      throw new Error('Barang ini sudah dihapus oleh penjual.');
    }
    const liveItem = mapMarketplaceItemDoc(params.item.id, liveItemSnap.data() || {});
    if (liveItem.status === 'rejected') {
      throw new Error('Dagangan ini baru saja ditolak oleh moderasi.');
    }
    if (liveItem.status !== 'available') {
      throw new Error('Maaf, barang ini baru saja ditandai terjual.');
    }
    if (liveItem.priceIdr !== params.item.priceIdr) {
      throw new Error(
        `Harga barang telah berubah menjadi Rp ${liveItem.priceIdr.toLocaleString('id-ID')}. Tutup dan buka ulang modal pesanan.`
      );
    }

    const totalIdr = liveItem.priceIdr * qty;
    const payload = {
      id: orderId,
      itemId: liveItem.id,
      itemTitle: liveItem.title.slice(0, 80),
      sellerUid: liveItem.sellerUid,
      sellerName: liveItem.sellerName.slice(0, 32),
      buyerUid: params.buyer.uid,
      buyerName: (params.buyer.displayName || params.buyer.username).slice(0, 32),
      buyerContact: cleanContact,
      shippingNote: cleanNote,
      quantity: qty,
      totalIdr,
      status: 'pending' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, 'marketplace_orders', orderId), payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (err: any) {
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('Missing')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `marketplace_orders/${orderId}`);
  }
}

export function subscribeMyMarketplaceOrders(
  uid: string,
  onOrders: (orders: MarketplaceOrderRecord[]) => void
): () => void {
  let buyerList: MarketplaceOrderRecord[] = [];
  let sellerList: MarketplaceOrderRecord[] = [];

  const emitMerged = () => {
    const merged = new Map<string, MarketplaceOrderRecord>();
    for (const o of [...buyerList, ...sellerList]) {
      merged.set(o.id, o);
    }
    onOrders(Array.from(merged.values()).sort((a, b) => b.createdAtMs - a.createdAtMs));
  };

  const unsubBuyer = onSnapshot(
    query(collection(db, 'marketplace_orders'), where('buyerUid', '==', uid), limit(30)),
    (snap) => {
      buyerList = snap.docs.map((d) => mapMarketplaceOrderDoc(d.id, d.data() || {}));
      emitMerged();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'marketplace_orders')
  );

  const unsubSeller = onSnapshot(
    query(collection(db, 'marketplace_orders'), where('sellerUid', '==', uid), limit(30)),
    (snap) => {
      sellerList = snap.docs.map((d) => mapMarketplaceOrderDoc(d.id, d.data() || {}));
      emitMerged();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'marketplace_orders')
  );

  return () => {
    unsubBuyer();
    unsubSeller();
  };
}

export async function updateMarketplaceOrderStatus(
  orderId: string,
  status: 'confirmed' | 'completed' | 'cancelled'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'marketplace_orders', orderId), {
      status,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `marketplace_orders/${orderId}`);
  }
}

export async function adminUpdateUserRolesAndExp(
  targetUid: string,
  roles: string[],
  exp: number
): Promise<void> {
  const cleanUid = targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanUid)) {
    throw new Error('UID pengguna tidak valid.');
  }
  const cleanRoles = roles
    .filter((r) => typeof r === 'string' && r.trim().length > 0)
    .map((r) => r.trim().slice(0, 40))
    .slice(0, 8);
  const safeExp = Number.isFinite(exp) ? exp : 0;
  const cleanExp = Math.max(0, Math.min(999999999, Math.floor(safeExp)));

  try {
    // Admin stays exclusively locked to lolzedever@gmail.com; never promote other users to DAO Sovereign.
    await updateDoc(doc(db, 'profiles', cleanUid), {
      roles: cleanRoles,
      exp: cleanExp,
      updatedAt: serverTimestamp()
    });
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${cleanUid}`);
  }
}

// ==================== ADMINISTRATOR JAKARTASECTEAM (OWNER-ONLY GRANT/REVOKE) ====================

function mapTeamAdminDoc(uid: string, d: Record<string, any>): TeamAdminRecord {
  return {
    uid: String(d.uid || uid),
    username: String(d.username || 'Admin JST'),
    grantedByUid: String(d.grantedByUid || ''),
    grantedAtMs: tsToMs(d.grantedAt)
  };
}

export function subscribeTeamAdmins(
  onList: (admins: TeamAdminRecord[]) => void
): () => void {
  const q = query(collection(db, 'team_admins'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapTeamAdminDoc(d.id, d.data() || {}))
        .sort((a, b) => b.grantedAtMs - a.grantedAtMs);
      onList(list);
    },
    () => {
      onList([]);
    }
  );
}

export async function addTeamAdmin(params: {
  targetUid: string;
  targetUsername: string;
  ownerUid: string;
}): Promise<void> {
  const cleanTargetUid = params.targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID pengguna tidak valid.');
  }
  if (cleanTargetUid === params.ownerUid) {
    throw new Error('Owner Administrator sudah memiliki kewenangan penuh.');
  }
  const cleanUsername = params.targetUsername.trim().slice(0, 32) || 'Admin JST';
  try {
    await setDoc(doc(db, 'team_admins', cleanTargetUid), {
      uid: cleanTargetUid,
      username: cleanUsername,
      grantedByUid: params.ownerUid,
      grantedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `team_admins/${cleanTargetUid}`);
  }
}

export async function removeTeamAdmin(targetUid: string): Promise<void> {
  const cleanTargetUid = targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID tidak valid.');
  }
  try {
    await deleteDoc(doc(db, 'team_admins', cleanTargetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `team_admins/${cleanTargetUid}`);
  }
}

// ==================== MODERATOR MANAGEMENT (OWNER ADMIN & ADMIN JST) ====================

function mapModeratorDoc(uid: string, d: Record<string, any>): ModeratorRecord {
  return {
    uid: String(d.uid || uid),
    username: String(d.username || 'Moderator'),
    grantedByUid: String(d.grantedByUid || ''),
    grantedAtMs: tsToMs(d.grantedAt)
  };
}

export function subscribeModerators(
  onList: (mods: ModeratorRecord[]) => void
): () => void {
  const q = query(collection(db, 'moderators'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapModeratorDoc(d.id, d.data() || {}))
        .sort((a, b) => b.grantedAtMs - a.grantedAtMs);
      onList(list);
    },
    () => {
      onList([]);
    }
  );
}

export async function addModerator(params: {
  targetUid: string;
  targetUsername: string;
  adminUid: string;
}): Promise<void> {
  const cleanTargetUid = params.targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID pengguna tidak valid.');
  }
  if (cleanTargetUid === params.adminUid) {
    throw new Error('Akun Administrator sudah memiliki kewenangan yang lebih tinggi.');
  }
  const cleanUsername = params.targetUsername.trim().slice(0, 32) || 'Moderator JST';
  try {
    await setDoc(doc(db, 'moderators', cleanTargetUid), {
      uid: cleanTargetUid,
      username: cleanUsername,
      grantedByUid: params.adminUid,
      grantedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `moderators/${cleanTargetUid}`);
  }
}

export async function removeModerator(targetUid: string): Promise<void> {
  const cleanTargetUid = targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID tidak valid.');
  }
  try {
    await deleteDoc(doc(db, 'moderators', cleanTargetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `moderators/${cleanTargetUid}`);
  }
}

// ==================== TIMED MUTE SYSTEM (ADMIN & MODERATORS) ====================

function mapMutedUserDoc(uid: string, d: Record<string, any>): MutedUserRecord {
  return {
    uid: String(d.uid || uid),
    username: String(d.username || 'Pengguna'),
    reason: String(d.reason || 'Dibisukan oleh staf moderasi'),
    mutedByUid: String(d.mutedByUid || ''),
    mutedByName: String(d.mutedByName || 'Staf'),
    durationMinutes:
      typeof d.durationMinutes === 'number' && Number.isFinite(d.durationMinutes)
        ? Math.max(1, Math.floor(d.durationMinutes))
        : 15,
    mutedAtMs: tsToMs(d.mutedAt),
    mutedUntilMs: tsToMs(d.mutedUntil)
  };
}

export function isMuteActive(mute: MutedUserRecord | null | undefined, nowMs = Date.now()): boolean {
  return Boolean(mute && mute.mutedUntilMs > nowMs);
}

export function formatRemainingMute(mutedUntilMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.ceil((mutedUntilMs - nowMs) / 1000));
  if (diffSec <= 0) return 'Selesai';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (days > 0) return `${days}h ${hours}j ${mins}m`;
  if (hours > 0) return `${hours}j ${mins}m ${secs}d`;
  if (mins > 0) return `${mins}m ${secs}d`;
  return `${secs}d`;
}

export function subscribeMyMuteStatus(
  uid: string,
  onMute: (mute: MutedUserRecord | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'muted_users', uid),
    (snap) => {
      if (!snap.exists()) {
        onMute(null);
        return;
      }
      onMute(mapMutedUserDoc(uid, snap.data() || {}));
    },
    () => {
      // Graceful fallback before updated firestore.rules are published
      onMute(null);
    }
  );
}

export function subscribeAllMutedUsers(
  onList: (mutes: MutedUserRecord[]) => void
): () => void {
  const q = query(collection(db, 'muted_users'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapMutedUserDoc(d.id, d.data() || {}))
        .sort((a, b) => b.mutedUntilMs - a.mutedUntilMs);
      onList(list);
    },
    () => {
      onList([]);
    }
  );
}

export async function muteUserAccount(params: {
  targetUid: string;
  targetUsername: string;
  durationMinutes: number;
  reason: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const cleanTargetUid = params.targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID pengguna tidak valid.');
  }
  if (cleanTargetUid === params.actorUid) {
    throw new Error('Tidak dapat melakukan mute pada akun sendiri.');
  }
  const mins = Math.floor(Number(params.durationMinutes));
  if (!Number.isFinite(mins) || mins < 1 || mins > 525600) {
    throw new Error('Durasi mute harus antara 1 menit hingga 365 hari (525.600 menit).');
  }
  const cleanUsername = params.targetUsername.trim().slice(0, 32) || 'Pengguna';
  const cleanActorName = params.actorName.trim().slice(0, 32) || 'Staf';
  const cleanReason =
    params.reason.trim().slice(0, 160) || 'Melanggar tata tertib ruang obrolan JST.';
  const mutedUntilTs = Timestamp.fromMillis(Date.now() + mins * 60_000);

  try {
    await setDoc(doc(db, 'muted_users', cleanTargetUid), {
      uid: cleanTargetUid,
      username: cleanUsername,
      reason: cleanReason,
      mutedByUid: params.actorUid,
      mutedByName: cleanActorName,
      durationMinutes: mins,
      mutedAt: serverTimestamp(),
      mutedUntil: mutedUntilTs
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `muted_users/${cleanTargetUid}`);
  }
}

export async function unmuteUserAccount(targetUid: string): Promise<void> {
  const cleanTargetUid = targetUid.trim();
  if (!DOC_ID_REGEX.test(cleanTargetUid)) {
    throw new Error('Format UID tidak valid.');
  }
  try {
    await deleteDoc(doc(db, 'muted_users', cleanTargetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `muted_users/${cleanTargetUid}`);
  }
}

// ==================== CUSTOM SVG ACHIEVEMENT BADGES (ADMIN-ONLY WRITE) ====================

function mapAchievementBadgeDoc(id: string, d: Record<string, any>): AchievementBadgeRecord {
  return {
    id: String(d.id || id),
    name: String(d.name || 'BADGE').slice(0, 28),
    subtitle: String(d.subtitle || '').slice(0, 64),
    style: isValidBadgeStyle(d.style) ? d.style : 'neon',
    icon: isValidBadgeIcon(d.icon) ? d.icon : 'star',
    shape: isValidBadgeShape(d.shape) ? d.shape : 'rounded',
    glowLevel: isValidBadgeGlowLevel(d.glowLevel) ? d.glowLevel : 'medium',
    primaryColor: sanitizeHexColor(d.primaryColor, '#5865f2'),
    secondaryColor: sanitizeHexColor(d.secondaryColor, '#a855f7'),
    bgColor: sanitizeHexColor(d.bgColor, '#0f1016'),
    textColor: sanitizeHexColor(d.textColor, '#ffffff'),
    speed: isValidBadgeSpeed(d.speed) ? d.speed : 'normal',
    createdByUid: String(d.createdByUid || ''),
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

export function subscribeAchievementBadges(
  onList: (badges: AchievementBadgeRecord[]) => void
): () => void {
  const q = query(collection(db, 'achievement_badges'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAchievementBadgeDoc(d.id, d.data() || {}))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onList(list);
    },
    () => {
      onList([]);
    }
  );
}

export async function saveAchievementBadge(params: {
  id?: string;
  name: string;
  subtitle: string;
  style: BadgeAnimationStyle;
  icon: BadgeIconKey;
  shape?: BadgeShape;
  glowLevel?: BadgeGlowLevel;
  primaryColor: string;
  secondaryColor: string;
  bgColor: string;
  textColor: string;
  speed: BadgeAnimationSpeed;
  adminUid: string;
}): Promise<string> {
  const cleanName = params.name.replace(/\s+/g, ' ').trim().slice(0, 28);
  if (cleanName.length < 1) {
    throw new Error('Nama lencana tidak boleh kosong.');
  }
  const cleanSubtitle = params.subtitle.replace(/\s+/g, ' ').trim().slice(0, 64);
  const safeStyle: BadgeAnimationStyle = isValidBadgeStyle(params.style) ? params.style : 'neon';
  const safeIcon: BadgeIconKey = isValidBadgeIcon(params.icon) ? params.icon : 'star';
  const safeShape: BadgeShape = isValidBadgeShape(params.shape) ? params.shape : 'rounded';
  const safeGlow: BadgeGlowLevel = isValidBadgeGlowLevel(params.glowLevel) ? params.glowLevel : 'medium';
  const safeSpeed: BadgeAnimationSpeed = isValidBadgeSpeed(params.speed) ? params.speed : 'normal';
  const primaryColor = sanitizeHexColor(params.primaryColor, '#5865f2');
  const secondaryColor = sanitizeHexColor(params.secondaryColor, '#a855f7');
  const bgColor = sanitizeHexColor(params.bgColor, '#0f1016');
  const textColor = sanitizeHexColor(params.textColor, '#ffffff');

  const isEditing = Boolean(params.id && DOC_ID_REGEX.test(params.id));
  const badgeId = isEditing ? params.id! : generateDocId('bdg');

  try {
    if (isEditing) {
      await updateDoc(doc(db, 'achievement_badges', badgeId), {
        name: cleanName,
        subtitle: cleanSubtitle,
        style: safeStyle,
        icon: safeIcon,
        shape: safeShape,
        glowLevel: safeGlow,
        primaryColor,
        secondaryColor,
        bgColor,
        textColor,
        speed: safeSpeed,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(doc(db, 'achievement_badges', badgeId), {
        id: badgeId,
        name: cleanName,
        subtitle: cleanSubtitle,
        style: safeStyle,
        icon: safeIcon,
        shape: safeShape,
        glowLevel: safeGlow,
        primaryColor,
        secondaryColor,
        bgColor,
        textColor,
        speed: safeSpeed,
        createdByUid: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return badgeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `achievement_badges/${badgeId}`);
  }
}

export async function deleteAchievementBadge(badgeId: string): Promise<void> {
  if (!DOC_ID_REGEX.test(badgeId)) {
    throw new Error('ID lencana tidak valid.');
  }
  try {
    await deleteDoc(doc(db, 'achievement_badges', badgeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `achievement_badges/${badgeId}`);
  }
}

export function subscribeAllUserBadges(
  onMap: (map: Record<string, string[]>) => void
): () => void {
  const q = query(collection(db, 'user_badges'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, string[]> = {};
      for (const d of snap.docs) {
        const data = d.data() || {};
        const ids = Array.isArray(data.badgeIds)
          ? data.badgeIds.filter((x: unknown): x is string => typeof x === 'string').slice(0, 24)
          : [];
        if (ids.length > 0) {
          next[d.id] = ids;
        }
      }
      onMap(next);
    },
    () => {
      onMap({});
    }
  );
}

export async function assignBadgeToUser(params: {
  targetUid: string;
  badgeId: string;
  adminUid: string;
}): Promise<void> {
  const cleanUid = params.targetUid.trim();
  const cleanBadgeId = params.badgeId.trim();
  if (!DOC_ID_REGEX.test(cleanUid) || !DOC_ID_REGEX.test(cleanBadgeId)) {
    throw new Error('ID pengguna atau lencana tidak valid.');
  }
  try {
    const ref = doc(db, 'user_badges', cleanUid);
    const snap = await getDoc(ref);
    const current =
      snap.exists() && Array.isArray(snap.data()?.badgeIds)
        ? (snap.data()!.badgeIds as unknown[]).filter((x): x is string => typeof x === 'string')
        : [];
    if (current.includes(cleanBadgeId)) return;
    if (current.length >= 24) {
      throw new Error('Pengguna sudah mencapai batas maksimal 24 lencana.');
    }
    const nextIds = [...current, cleanBadgeId];
    await setDoc(ref, {
      uid: cleanUid,
      badgeIds: nextIds,
      updatedByUid: params.adminUid,
      updatedAt: serverTimestamp()
    });
  } catch (err: any) {
    if (err instanceof Error && err.message.includes('maksimal 24 lencana')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `user_badges/${cleanUid}`);
  }
}

export async function revokeBadgeFromUser(params: {
  targetUid: string;
  badgeId: string;
  adminUid: string;
}): Promise<void> {
  const cleanUid = params.targetUid.trim();
  const cleanBadgeId = params.badgeId.trim();
  if (!DOC_ID_REGEX.test(cleanUid) || !DOC_ID_REGEX.test(cleanBadgeId)) {
    throw new Error('ID pengguna atau lencana tidak valid.');
  }
  try {
    const ref = doc(db, 'user_badges', cleanUid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const current = Array.isArray(snap.data()?.badgeIds)
      ? (snap.data()!.badgeIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    const nextIds = current.filter((id) => id !== cleanBadgeId);
    await setDoc(ref, {
      uid: cleanUid,
      badgeIds: nextIds,
      updatedByUid: params.adminUid,
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_badges/${cleanUid}`);
  }
}

// ==================== ANIME WATCH REWARD (+100 EXP) & NOBAR WATCH PARTY ====================

function sanitizeWatchPartyHttpsUrl(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (!trimmed.startsWith('https://')) return '';
  if (/[\s"'`<>\\]/.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' && u.hostname ? trimmed : '';
  } catch {
    return '';
  }
}

export async function computeEpisodeKey(seriesSlug: string, episodeSlug: string): Promise<string> {
  const normalized = `${seriesSlug.trim().toLowerCase()}::${episodeSlug.trim().toLowerCase()}`;
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(normalized));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
  return `ep_${hex}`;
}

export function subscribeWatchedEpisodes(
  uid: string,
  onItems: (items: WatchedEpisodeRecord[]) => void
): () => void {
  if (!DOC_ID_REGEX.test(uid)) {
    onItems([]);
    return () => {};
  }
  const q = query(
    collection(db, 'profiles', uid, 'watched_episodes'),
    orderBy('createdAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: WatchedEpisodeRecord[] = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          episodeKey: String(data.episodeKey || d.id),
          seriesTitle: String(data.seriesTitle || 'Anime / Donghua'),
          episodeLabel: String(data.episodeLabel || 'Episode'),
          watchedSeconds: typeof data.watchedSeconds === 'number' ? data.watchedSeconds : 0,
          durationSeconds: typeof data.durationSeconds === 'number' ? data.durationSeconds : 0,
          expGranted: typeof data.expGranted === 'number' ? data.expGranted : EXP_PER_ANIME_EPISODE,
          createdAtMs: tsToMs(data.createdAt)
        };
      });
      onItems(items);
    },
    () => {
      onItems([]);
    }
  );
}

export async function claimEpisodeWatchExpReward(params: {
  uid: string;
  seriesSlug: string;
  episodeSlug: string;
  seriesTitle: string;
  episodeLabel: string;
  watchedSeconds: number;
  durationSeconds: number;
}): Promise<{
  granted: boolean;
  alreadyClaimed: boolean;
  cooldownRemainingSec?: number;
  expGranted: number;
}> {
  if (!DOC_ID_REGEX.test(params.uid)) {
    throw new Error('UID akun tidak valid.');
  }
  const cleanWatched = Math.max(0, Math.min(86400, Math.floor(params.watchedSeconds)));
  const cleanDuration = Math.max(cleanWatched, Math.min(86400, Math.floor(params.durationSeconds)));
  if (cleanWatched < 120 || cleanDuration < 120) {
    throw new Error('Durasi baca nyata belum memenuhi minimal 2 menit per chapter.');
  }

  const episodeKey = await computeEpisodeKey(params.seriesSlug || params.episodeSlug, params.episodeSlug);
  const cleanSeries = (params.seriesTitle.trim() || 'JST Readers').slice(0, 120);
  const cleanEpLabel = (params.episodeLabel.trim() || 'Chapter').slice(0, 64);

  const profileRef = doc(db, 'profiles', params.uid);
  const watchedRef = doc(db, 'profiles', params.uid, 'watched_episodes', episodeKey);

  try {
    return await runTransaction(db, async (tx) => {
      const watchedSnap = await tx.get(watchedRef);
      if (watchedSnap.exists()) {
        return { granted: false, alreadyClaimed: true, expGranted: 0 };
      }

      const profileSnap = await tx.get(profileRef);
      if (!profileSnap.exists()) {
        throw new Error('Profil pengguna belum ditemukan.');
      }

      const pData = profileSnap.data() || {};
      const lastRewardMs = tsToMs(pData.lastWatchRewardAt);
      const elapsedSec = Math.floor((Date.now() - lastRewardMs) / 1000);
      if (lastRewardMs > 0 && elapsedSec >= 0 && elapsedSec < 123) {
        return {
          granted: false,
          alreadyClaimed: false,
          cooldownRemainingSec: Math.max(1, 123 - elapsedSec),
          expGranted: 0
        };
      }

      const currentExp =
        typeof pData.exp === 'number' && Number.isFinite(pData.exp) ? Math.max(0, Math.floor(pData.exp)) : 0;

      tx.set(watchedRef, {
        episodeKey,
        seriesTitle: cleanSeries,
        episodeLabel: cleanEpLabel,
        watchedSeconds: cleanWatched,
        durationSeconds: cleanDuration,
        expGranted: EXP_PER_ANIME_EPISODE,
        createdAt: serverTimestamp()
      });

      tx.update(profileRef, {
        exp: currentExp + EXP_PER_ANIME_EPISODE,
        lastWatchRewardAt: serverTimestamp(),
        lastWatchedEpisodeKey: episodeKey,
        updatedAt: serverTimestamp()
      });

      return {
        granted: true,
        alreadyClaimed: false,
        expGranted: EXP_PER_ANIME_EPISODE
      };
    });
  } catch (err: any) {
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('Missing')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `profiles/${params.uid}/watched_episodes/${episodeKey}`);
  }
}

export function subscribeWatchPartyState(
  groupId: string,
  onState: (state: WatchPartyState | null) => void
): () => void {
  if (!DOC_ID_REGEX.test(groupId)) {
    onState(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'groups', groupId, 'watch_party', 'state'),
    (snap) => {
      if (!snap.exists()) {
        onState(null);
        return;
      }
      const d = snap.data() || {};
      const resRaw = String(d.resolution || 'Auto');
      const resolution: VideoResolutionLabel =
        resRaw === '1080p' || resRaw === '720p' || resRaw === '480p' || resRaw === '360p'
          ? resRaw
          : 'Auto';
      const kindRaw = String(d.streamKind || 'iframe');
      const streamKind: 'hls' | 'mp4' | 'iframe' =
        kindRaw === 'hls' || kindRaw === 'mp4' ? kindRaw : 'iframe';
      onState({
        id: 'state',
        seriesSlug: String(d.seriesSlug || ''),
        seriesTitle: String(d.seriesTitle || 'Anime / Donghua'),
        episodeSlug: String(d.episodeSlug || ''),
        episodeTitle: String(d.episodeTitle || 'Episode'),
        posterUrl: String(d.posterUrl || ''),
        streamUrl: String(d.streamUrl || ''),
        embedUrl: String(d.embedUrl || ''),
        streamKind,
        serverName: String(d.serverName || 'Server Utama'),
        resolution,
        isPlaying: Boolean(d.isPlaying),
        positionSec: typeof d.positionSec === 'number' && Number.isFinite(d.positionSec) ? Math.max(0, d.positionSec) : 0,
        playbackRate:
          typeof d.playbackRate === 'number' && Number.isFinite(d.playbackRate)
            ? Math.min(2, Math.max(0.5, d.playbackRate))
            : 1,
        hostUid: String(d.hostUid || ''),
        hostName: String(d.hostName || 'Host'),
        hostOnlyControl: Boolean(d.hostOnlyControl),
        updatedByUid: String(d.updatedByUid || ''),
        updatedByName: String(d.updatedByName || 'Member'),
        updatedAtMs: tsToMs(d.updatedAt)
      });
    },
    () => {
      onState(null);
    }
  );
}

export async function upsertWatchPartyState(params: {
  groupId: string;
  actor: PublicProfile;
  seriesSlug: string;
  seriesTitle: string;
  episodeSlug: string;
  episodeTitle: string;
  posterUrl: string;
  streamUrl: string;
  embedUrl: string;
  streamKind: 'hls' | 'mp4' | 'iframe';
  serverName: string;
  resolution: VideoResolutionLabel;
  isPlaying: boolean;
  positionSec: number;
  playbackRate: number;
  hostOnlyControl?: boolean;
  takeOverHost?: boolean;
  actorIsStaff?: boolean;
}): Promise<void> {
  if (params.actorIsStaff === false) {
    throw new Error('Hanya Moderator atau Admin yang dapat memulai atau mengendalikan Nobar.');
  }
  if (!DOC_ID_REGEX.test(params.groupId)) {
    throw new Error('ID grup tidak valid.');
  }
  const cleanSeriesSlug = params.seriesSlug.trim().slice(0, 140) || params.episodeSlug.trim().slice(0, 140);
  const cleanEpisodeSlug = params.episodeSlug.trim().slice(0, 140);
  if (!cleanSeriesSlug || !cleanEpisodeSlug) {
    throw new Error('Episode Nobar tidak valid.');
  }

  const actorName = (params.actor.displayName || params.actor.username || 'Member').trim().slice(0, 32) || 'Member';
  const ref = doc(db, 'groups', params.groupId, 'watch_party', 'state');

  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(ref);
      const ex = existingSnap.exists() ? existingSnap.data() || {} : null;

      const hostUid =
        !ex || params.takeOverHost
          ? params.actor.uid
          : String(ex.hostUid || params.actor.uid).slice(0, 128);
      const hostName =
        !ex || params.takeOverHost
          ? actorName
          : String(ex.hostName || actorName).slice(0, 32);

      tx.set(ref, {
        id: 'state',
        seriesSlug: cleanSeriesSlug,
        seriesTitle: (params.seriesTitle.trim() || 'Anime / Donghua').slice(0, 140),
        episodeSlug: cleanEpisodeSlug,
        episodeTitle: (params.episodeTitle.trim() || 'Episode').slice(0, 140),
        posterUrl: sanitizeWatchPartyHttpsUrl(params.posterUrl, 1024),
        streamUrl: sanitizeWatchPartyHttpsUrl(params.streamUrl, 2048),
        embedUrl: sanitizeWatchPartyHttpsUrl(params.embedUrl, 2048),
        streamKind: params.streamKind,
        serverName: (params.serverName.trim() || 'Server Utama').slice(0, 64),
        resolution: params.resolution,
        isPlaying: Boolean(params.isPlaying),
        positionSec: Math.max(0, Math.min(86400, Number.isFinite(params.positionSec) ? Number(params.positionSec.toFixed(2)) : 0)),
        playbackRate: Math.min(2, Math.max(0.5, Number.isFinite(params.playbackRate) ? params.playbackRate : 1)),
        hostUid,
        hostName,
        hostOnlyControl:
          typeof params.hostOnlyControl === 'boolean'
            ? params.hostOnlyControl
            : ex
              ? Boolean(ex.hostOnlyControl)
              : false,
        updatedByUid: params.actor.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp()
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groups/${params.groupId}/watch_party/state`);
  }
}

export async function clearWatchPartyState(groupId: string): Promise<void> {
  if (!DOC_ID_REGEX.test(groupId)) return;
  try {
    await deleteDoc(doc(db, 'groups', groupId, 'watch_party', 'state'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `groups/${groupId}/watch_party/state`);
  }
}

// ==================== OFFICIAL INFORMATION CHANNEL (ADMIN/OWNER WRITE, MEMBER READ-ONLY) ====================

function mapChannelPostDoc(id: string, d: Record<string, unknown>): ChannelPostRecord {
  const rawTopic = String(d.channelTopic || 'pengumuman');
  const channelTopic: ChannelTopic = CHANNEL_TOPICS.includes(rawTopic as ChannelTopic)
    ? (rawTopic as ChannelTopic)
    : 'pengumuman';
  const authorRole: 'owner' | 'team_admin' =
    d.authorRole === 'team_admin' || (!d.authorIsDao && d.authorRole !== 'owner')
      ? 'team_admin'
      : 'owner';
  return {
    id: String(d.id || id),
    channelTopic,
    title: String(d.title || 'Informasi'),
    content: String(d.content || ''),
    imageUrl: sanitizeSafeMediaUrl(d.imageUrl, 140000),
    isPinned: Boolean(d.isPinned),
    authorUid: String(d.authorUid || ''),
    authorName: String(d.authorName || 'Administrator'),
    authorFrame: isValidFrameId(String(d.authorFrame || ''))
      ? (String(d.authorFrame) as AnimatedFrameId)
      : 'none',
    authorLevel: typeof d.authorLevel === 'number' && Number.isFinite(d.authorLevel) ? d.authorLevel : 1,
    authorIsDao: Boolean(d.authorIsDao),
    authorRole,
    createdAtMs: tsToMs(d.createdAt),
    updatedAtMs: tsToMs(d.updatedAt)
  };
}

export function subscribeChannelPosts(
  onPosts: (posts: ChannelPostRecord[]) => void,
  onError?: (friendlyError: string) => void
): () => void {
  const q = query(
    collection(db, 'channel_posts'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapChannelPostDoc(d.id, (d.data() || {}) as Record<string, unknown>))
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.createdAtMs - a.createdAtMs;
        });
      onPosts(list);
    },
    (error) => {
      onPosts([]);
      if (onError) {
        onError(
          formatFriendlyError(
            error,
            'Saluran informasi belum dapat diakses (pastikan aturan Firestore terbaru sudah dipublikasikan).'
          )
        );
      }
    }
  );
}

export async function publishChannelPost(params: {
  author: PublicProfile;
  isVerifiedAdmin: boolean;
  isVerifiedOwnerAdmin?: boolean;
  channelTopic: ChannelTopic;
  title: string;
  content: string;
  imageUrl?: string;
  isPinned?: boolean;
}): Promise<ChannelPostRecord> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner atau Administrator JakartaSecTeam yang dapat memposting di Channel Informasi.');
  }
  const cleanTitle = params.title.trim().slice(0, 100);
  if (cleanTitle.length < 3) {
    throw new Error('Judul informasi minimal 3 karakter.');
  }
  const cleanContent = params.content.trim().slice(0, 3000);
  if (cleanContent.length < 5) {
    throw new Error('Isi informasi minimal 5 karakter.');
  }
  const safeTopic: ChannelTopic = CHANNEL_TOPICS.includes(params.channelTopic)
    ? params.channelTopic
    : 'pengumuman';
  const rawImg = (params.imageUrl || '').trim();
  const cleanImage = sanitizeSafeMediaUrl(rawImg, 140000);
  if (rawImg && !cleanImage) {
    throw new Error('Gambar harus berupa URL HTTPS valid atau berkas terkompresi (<= 140KB).');
  }

  const isOwner = Boolean(params.isVerifiedOwnerAdmin ?? params.author.isDaoSovereign);
  const authorRole: 'owner' | 'team_admin' = isOwner ? 'owner' : 'team_admin';
  const postId = generateDocId('chp');
  const authorName =
    (params.author.displayName || params.author.username || 'Administrator').trim().slice(0, 32) ||
    'Administrator';
  const progress = calculateCultivationProgress(params.author.exp, isOwner);
  const payload = {
    id: postId,
    channelTopic: safeTopic,
    title: cleanTitle,
    content: cleanContent,
    imageUrl: cleanImage,
    isPinned: Boolean(params.isPinned),
    authorUid: params.author.uid,
    authorName,
    authorFrame: params.author.equippedFrame,
    authorLevel: progress.level,
    authorIsDao: isOwner,
    authorRole,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(db, 'channel_posts', postId), payload);
    return {
      id: postId,
      channelTopic: safeTopic,
      title: cleanTitle,
      content: cleanContent,
      imageUrl: cleanImage,
      isPinned: Boolean(params.isPinned),
      authorUid: params.author.uid,
      authorName,
      authorFrame: params.author.equippedFrame,
      authorLevel: progress.level,
      authorIsDao: isOwner,
      authorRole,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now()
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `channel_posts/${postId}`);
  }
}

export async function togglePinChannelPost(params: {
  postId: string;
  nextPinned: boolean;
  isVerifiedAdmin: boolean;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner atau Administrator JakartaSecTeam yang dapat menyematkan informasi.');
  }
  if (!DOC_ID_REGEX.test(params.postId)) {
    throw new Error('ID postingan channel tidak valid.');
  }
  try {
    await updateDoc(doc(db, 'channel_posts', params.postId), {
      isPinned: Boolean(params.nextPinned),
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `channel_posts/${params.postId}`);
  }
}

export async function deleteChannelPost(params: {
  postId: string;
  isVerifiedAdmin: boolean;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner atau Administrator JakartaSecTeam yang dapat menghapus informasi.');
  }
  if (!DOC_ID_REGEX.test(params.postId)) {
    throw new Error('ID postingan channel tidak valid.');
  }
  try {
    await deleteDoc(doc(db, 'channel_posts', params.postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `channel_posts/${params.postId}`);
  }
}

// ==================== OWNER-ONLY STEALTH SECURITY VAULT (IP + GMAIL TELEMETRY & BANS) ====================

const PUBLIC_IP_CACHE_TTL_MS = 3 * 60 * 1000;
const SESSION_HEARTBEAT_TTL_MS = 3 * 60 * 1000;
let cachedPublicIp: { value: string; expiresAt: number } | null = null;
let inflightIpLookup: Promise<string> | null = null;
const lastSessionHeartbeatByUid = new Map<string, { ip: string; username: string; atMs: number }>();

const IPV4_REGEX = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_REGEX = /^[0-9a-fA-F:]{2,64}$/;
const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidIpAddressFormat(rawIp: string): boolean {
  const clean = rawIp.trim();
  if (!clean || clean.length < 3 || clean.length > 64) return false;
  if (/[\s"'<>\\]/.test(clean)) return false;
  if (IPV4_REGEX.test(clean)) return true;
  return clean.includes(':') && IPV6_REGEX.test(clean);
}

export function normalizeIpDocId(ipAddress: string): string {
  const clean = ipAddress.trim().toLowerCase();
  const safeBody = clean.replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const id = `ip_${safeBody || 'unknown'}`.slice(0, 128);
  return DOC_ID_REGEX.test(id) ? id : 'ip_unknown';
}

export async function computeEmailBanDocId(email: string): Promise<string> {
  const clean = email.trim().toLowerCase();
  if (!clean) return 'em_invalid';
  const encoder = new TextEncoder();
  const data = encoder.encode(`jst_email_ban_v1:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
  return `em_${hex}`;
}

function isNonPrivateIpCandidate(ip: string): boolean {
  if (!isValidIpAddressFormat(ip)) return false;
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '::1') return false;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return false;
  return true;
}

async function fetchPublicIpTextOrJson(url: string, timeoutMs = 4500): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const resp = await CapacitorHttp.get({
      url,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      headers: { Accept: 'application/json, text/plain;q=0.9' }
    });
    if (resp.status < 200 || resp.status >= 300) return '';
    if (resp.data && typeof resp.data === 'object' && typeof (resp.data as any).ip === 'string') {
      return String((resp.data as any).ip).trim();
    }
    if (typeof resp.data === 'string') {
      const trimmed = resp.data.trim();
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed) as { ip?: unknown };
          if (typeof parsed.ip === 'string') return parsed.ip.trim();
        } catch {
          return '';
        }
      }
      return trimmed;
    }
    return '';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json, text/plain;q=0.9' }
    });
    if (!res.ok) return '';
    const text = (await res.text()).trim();
    if (!text) return '';
    if (text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text) as { ip?: unknown };
        return typeof parsed.ip === 'string' ? parsed.ip.trim() : '';
      } catch {
        return '';
      }
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function detectCurrentPublicIp(forceRefresh = false): Promise<string> {
  const now = Date.now();
  if (!forceRefresh && cachedPublicIp && cachedPublicIp.expiresAt > now) {
    return cachedPublicIp.value;
  }
  if (!forceRefresh && inflightIpLookup) {
    return inflightIpLookup;
  }

  inflightIpLookup = (async () => {
    try {
      // 1. Web deployments can inspect trusted server headers first
      if (!Capacitor.isNativePlatform() && typeof window !== 'undefined') {
        try {
          const localIp = await fetchPublicIpTextOrJson('/api/security/my-ip', 3000);
          if (isNonPrivateIpCandidate(localIp)) {
            cachedPublicIp = { value: localIp, expiresAt: Date.now() + PUBLIC_IP_CACHE_TTL_MS };
            return localIp;
          }
        } catch {
          // continue to external echo endpoints
        }
      }

      // 2. Multi-fallback public IP echo endpoints (Native APK uses CapacitorHttp to bypass CORS)
      const echoEndpoints = [
        'https://api.ipify.org?format=json',
        'https://api64.ipify.org?format=json',
        'https://ifconfig.me/ip'
      ];
      for (const endpoint of echoEndpoints) {
        try {
          const candidate = await fetchPublicIpTextOrJson(endpoint, 4200);
          if (isNonPrivateIpCandidate(candidate)) {
            cachedPublicIp = { value: candidate, expiresAt: Date.now() + PUBLIC_IP_CACHE_TTL_MS };
            return candidate;
          }
        } catch {
          // try next endpoint
        }
      }

      return cachedPublicIp?.value || '';
    } finally {
      inflightIpLookup = null;
    }
  })();

  return inflightIpLookup;
}

function buildCompactDeviceLabel(): string {
  if (typeof navigator === 'undefined') {
    return Capacitor.isNativePlatform() ? 'Android APK' : 'Web Browser';
  }
  const ua = navigator.userAgent || '';
  const platformTag = Capacitor.isNativePlatform() ? 'Android APK' : 'Web';
  if (/Android\s+([0-9.]+)/i.test(ua)) {
    const ver = RegExp.$1;
    const modelMatch = ua.match(/Android[^;)]*;\s*([^;)]+?)\s*(?:Build\/|\))/i);
    const model = modelMatch?.[1]?.trim();
    return `${platformTag} · Android ${ver}${model ? ` (${model})` : ''}`.slice(0, 96);
  }
  if (/iPhone|iPad/i.test(ua)) return `${platformTag} · iOS`.slice(0, 96);
  if (/Windows NT/i.test(ua)) return `${platformTag} · Windows`.slice(0, 96);
  if (/Mac OS X/i.test(ua)) return `${platformTag} · macOS`.slice(0, 96);
  if (/Linux/i.test(ua)) return `${platformTag} · Linux`.slice(0, 96);
  return platformTag;
}

export async function upsertMyActiveSession(params: {
  user: User;
  username: string;
  displayName?: string;
  ipAddress?: string;
  forceWrite?: boolean;
}): Promise<string> {
  const uid = params.user.uid;
  const email = (params.user.email || '').trim().slice(0, 160);
  if (!uid || !DOC_ID_REGEX.test(uid) || !email || email.length < 3 || !params.user.emailVerified) {
    return '';
  }

  const detectedIp = (params.ipAddress || (await detectCurrentPublicIp()) || '').trim().slice(0, 64);
  const effectiveIp = isValidIpAddressFormat(detectedIp) ? detectedIp : 'unavailable';
  const ipKey = effectiveIp === 'unavailable' ? 'ip_unavailable' : normalizeIpDocId(effectiveIp);
  const cleanUsername = (params.username.trim() || email.split('@')[0] || 'Operator').slice(0, 32);
  const cleanDisplayName = (params.displayName?.trim() || '').slice(0, 32);

  const prev = lastSessionHeartbeatByUid.get(uid);
  const now = Date.now();
  if (
    !params.forceWrite &&
    prev &&
    prev.ip === effectiveIp &&
    prev.username === cleanUsername &&
    now - prev.atMs < SESSION_HEARTBEAT_TTL_MS
  ) {
    return effectiveIp;
  }

  const sessionRef = doc(db, 'active_sessions', uid);
  const platform: 'android-apk' | 'web' = Capacitor.isNativePlatform() ? 'android-apk' : 'web';
  const deviceLabel = buildCompactDeviceLabel();

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(sessionRef);
      if (!snap.exists()) {
        tx.set(sessionRef, {
          uid,
          email,
          username: cleanUsername,
          displayName: cleanDisplayName,
          ipAddress: effectiveIp,
          ipKey,
          platform,
          deviceLabel,
          lastActiveAt: serverTimestamp(),
          createdAt: serverTimestamp()
        });
      } else {
        tx.update(sessionRef, {
          email,
          username: cleanUsername,
          displayName: cleanDisplayName,
          ipAddress: effectiveIp,
          ipKey,
          platform,
          deviceLabel,
          lastActiveAt: serverTimestamp()
        });
      }
    });
    lastSessionHeartbeatByUid.set(uid, { ip: effectiveIp, username: cleanUsername, atMs: Date.now() });
    return effectiveIp;
  } catch {
    return effectiveIp;
  }
}

export function subscribeIpBanStatus(
  ipKey: string,
  onBan: (ban: BanSentinelRecord | null) => void
): () => void {
  if (!ipKey || !DOC_ID_REGEX.test(ipKey) || ipKey === 'ip_unavailable') {
    onBan(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'banned_ips', ipKey),
    (snap) => {
      if (!snap.exists()) {
        onBan(null);
        return;
      }
      const d = snap.data() || {};
      onBan({
        id: String(d.id || snap.id),
        reason: String(d.reason || 'Akses IP diblokir oleh Owner.'),
        bannedAtMs: tsToMs(d.bannedAt)
      });
    },
    () => {
      onBan(null);
    }
  );
}

export function subscribeEmailBanStatus(
  emailKey: string,
  onBan: (ban: BanSentinelRecord | null) => void
): () => void {
  if (!emailKey || !DOC_ID_REGEX.test(emailKey) || emailKey === 'em_invalid') {
    onBan(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'banned_emails', emailKey),
    (snap) => {
      if (!snap.exists()) {
        onBan(null);
        return;
      }
      const d = snap.data() || {};
      onBan({
        id: String(d.id || snap.id),
        reason: String(d.reason || 'Akun Gmail diblokir oleh Owner.'),
        bannedAtMs: tsToMs(d.bannedAt)
      });
    },
    () => {
      onBan(null);
    }
  );
}

export function subscribeActiveSessionsOwner(
  isVerifiedAdmin: boolean,
  onSessions: (sessions: ActiveSessionRecord[]) => void,
  onError?: (friendlyError: string) => void
): () => void {
  if (!isVerifiedAdmin) {
    onSessions([]);
    return () => {};
  }
  const q = query(
    collection(db, 'active_sessions'),
    orderBy('lastActiveAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ActiveSessionRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() || {};
        return {
          uid: String(d.uid || docSnap.id),
          email: String(d.email || ''),
          username: String(d.username || 'Operator'),
          displayName: String(d.displayName || ''),
          ipAddress: String(d.ipAddress || 'unavailable'),
          ipKey: String(d.ipKey || 'ip_unavailable'),
          platform: d.platform === 'android-apk' ? 'android-apk' : 'web',
          deviceLabel: String(d.deviceLabel || ''),
          lastActiveAtMs: tsToMs(d.lastActiveAt),
          createdAtMs: tsToMs(d.createdAt)
        };
      });
      onSessions(list);
    },
    (err) => {
      onSessions([]);
      if (onError) {
        onError(
          formatFriendlyError(
            err,
            'Telemetry sesi belum dapat dibaca (pastikan aturan Firestore terbaru sudah dipublikasikan).'
          )
        );
      }
    }
  );
}

export function subscribeOwnerSecurityBans(
  isVerifiedAdmin: boolean,
  onBans: (bans: OwnerSecurityBanRecord[]) => void,
  onError?: (friendlyError: string) => void
): () => void {
  if (!isVerifiedAdmin) {
    onBans([]);
    return () => {};
  }
  const q = query(
    collection(db, 'owner_security_bans'),
    orderBy('bannedAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: OwnerSecurityBanRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data() || {};
        return {
          id: String(d.id || docSnap.id),
          banType: d.banType === 'email' ? 'email' : 'ip',
          targetValue: String(d.targetValue || ''),
          sentinelId: String(d.sentinelId || ''),
          targetUsername: String(d.targetUsername || ''),
          targetUid: String(d.targetUid || ''),
          reason: String(d.reason || 'Diblokir oleh Owner.'),
          bannedByUid: String(d.bannedByUid || ''),
          bannedAtMs: tsToMs(d.bannedAt)
        };
      });
      onBans(list);
    },
    (err) => {
      onBans([]);
      if (onError) {
        onError(
          formatFriendlyError(
            err,
            'Daftar blokir IP & Gmail belum dapat dibaca (pastikan aturan Firestore terbaru sudah dipublikasikan).'
          )
        );
      }
    }
  );
}

export async function banIpAddressOwner(params: {
  ipAddress: string;
  reason: string;
  adminUid: string;
  isVerifiedAdmin: boolean;
  targetUid?: string;
  targetUsername?: string;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner yang berhak memblokir alamat IP.');
  }
  const cleanIp = params.ipAddress.trim().toLowerCase().slice(0, 64);
  if (!isValidIpAddressFormat(cleanIp) || cleanIp === 'unavailable') {
    throw new Error('Alamat IPv4 atau IPv6 tidak valid.');
  }
  if (params.targetUid && params.targetUid === params.adminUid) {
    throw new Error('Tidak dapat memblokir akun Owner sendiri.');
  }

  const ipKey = normalizeIpDocId(cleanIp);
  const banId = `ban_${ipKey}`.slice(0, 128);
  const cleanReason = (params.reason.trim() || 'Diblokir IP oleh Owner JST.').slice(0, 160);
  const cleanUsername = (params.targetUsername?.trim() || '').slice(0, 32);
  const cleanTargetUid = (params.targetUid?.trim() || '').slice(0, 128);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'banned_ips', ipKey), {
      id: ipKey,
      reason: cleanReason,
      bannedAt: serverTimestamp()
    });
    batch.set(doc(db, 'owner_security_bans', banId), {
      id: banId,
      banType: 'ip',
      targetValue: cleanIp,
      sentinelId: ipKey,
      targetUsername: cleanUsername,
      targetUid: cleanTargetUid,
      reason: cleanReason,
      bannedByUid: params.adminUid,
      bannedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `owner_security_bans/${banId}`);
  }
}

export async function banEmailAddressOwner(params: {
  email: string;
  reason: string;
  adminUid: string;
  isVerifiedAdmin: boolean;
  targetUid?: string;
  targetUsername?: string;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner yang berhak memblokir akun Gmail.');
  }
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  if (!EMAIL_BASIC_REGEX.test(cleanEmail)) {
    throw new Error('Format alamat Gmail/email tidak valid.');
  }
  if (cleanEmail === OWNER_DAO_EMAIL.toLowerCase()) {
    throw new Error('Akun Owner utama tidak dapat diblokir.');
  }
  if (params.targetUid && params.targetUid === params.adminUid) {
    throw new Error('Tidak dapat memblokir akun Owner sendiri.');
  }

  const emailKey = await computeEmailBanDocId(cleanEmail);
  const banId = `ban_${emailKey}`.slice(0, 128);
  const cleanReason = (params.reason.trim() || 'Akun Gmail diblokir oleh Owner JST.').slice(0, 160);
  const cleanUsername = (params.targetUsername?.trim() || '').slice(0, 32);
  const cleanTargetUid = (params.targetUid?.trim() || '').slice(0, 128);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'banned_emails', emailKey), {
      id: emailKey,
      reason: cleanReason,
      bannedAt: serverTimestamp()
    });
    batch.set(doc(db, 'owner_security_bans', banId), {
      id: banId,
      banType: 'email',
      targetValue: cleanEmail,
      sentinelId: emailKey,
      targetUsername: cleanUsername,
      targetUid: cleanTargetUid,
      reason: cleanReason,
      bannedByUid: params.adminUid,
      bannedAt: serverTimestamp()
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `owner_security_bans/${banId}`);
  }
}

export async function unbanOwnerSecurityEntry(params: {
  banRecord: OwnerSecurityBanRecord;
  isVerifiedAdmin: boolean;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner yang dapat mencabut blokir IP atau Gmail.');
  }
  const { banRecord } = params;
  if (!DOC_ID_REGEX.test(banRecord.id) || !DOC_ID_REGEX.test(banRecord.sentinelId)) {
    throw new Error('Referensi blokir tidak valid.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'owner_security_bans', banRecord.id));
    if (banRecord.banType === 'ip') {
      batch.delete(doc(db, 'banned_ips', banRecord.sentinelId));
    } else {
      batch.delete(doc(db, 'banned_emails', banRecord.sentinelId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `owner_security_bans/${banRecord.id}`);
  }
}

export async function deleteActiveSessionOwner(params: {
  targetUid: string;
  isVerifiedAdmin: boolean;
}): Promise<void> {
  if (!params.isVerifiedAdmin) {
    throw new Error('Hanya Owner yang dapat menghapus catatan sesi.');
  }
  if (!DOC_ID_REGEX.test(params.targetUid)) return;
  try {
    await deleteDoc(doc(db, 'active_sessions', params.targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `active_sessions/${params.targetUid}`);
  }
}

// ==================== 24-HOUR AUTO-EXPIRING WATCH COMMENTS ====================

export const MEDIA_COMMENT_TTL_MS = 24 * 60 * 60 * 1000;

export async function computeMediaThreadKey(seriesSlug: string, episodeSlug: string): Promise<string> {
  const normalized = `${(seriesSlug || episodeSlug).trim().toLowerCase()}::${episodeSlug.trim().toLowerCase()}`;
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(normalized));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 40);
  return `mt_${hex}`;
}

function isAuthTokenOrUnauthenticatedError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : typeof err === 'string' ? err : '').toLowerCase();
  const code = typeof (err as any)?.code === 'string' ? String((err as any).code).toLowerCase() : '';
  return (
    code.includes('unauthenticated') ||
    raw.includes('unauthenticated') ||
    raw.includes('invalid authentication') ||
    raw.includes('authentication credential') ||
    raw.includes('token')
  );
}

export function subscribeMediaComments(
  mediaKey: string,
  onComments: (comments: MediaCommentRecord[]) => void,
  onError?: (friendlyError: string) => void
): () => void {
  if (!mediaKey || !DOC_ID_REGEX.test(mediaKey)) {
    onComments([]);
    return () => {};
  }

  if (!auth.currentUser) {
    onComments([]);
    onError?.('Masuk dengan akun Google terlebih dahulu untuk melihat & mengirim komentar chapter.');
    return () => {};
  }

  const q = query(
    collection(db, 'media_threads', mediaKey, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snap) => {
      const nowMs = Date.now();
      const active: MediaCommentRecord[] = [];
      const expiredRefs: ReturnType<typeof doc>[] = [];

      for (const docSnap of snap.docs) {
        const d = docSnap.data() || {};
        const createdAtMs = tsToMs(d.createdAt) || nowMs;
        const expiresAtMs = tsToMs(d.expiresAt) || createdAtMs + MEDIA_COMMENT_TTL_MS;

        if (expiresAtMs <= nowMs) {
          if (expiredRefs.length < 20) {
            expiredRefs.push(docSnap.ref);
          }
          continue;
        }

        const kindRaw = String(d.mediaKind || 'Manga');
        const mediaKind: CommunityMediaKind =
          kindRaw === 'Manga' ||
          kindRaw === 'Manhua' ||
          kindRaw === 'Manhwa' ||
          kindRaw === 'Donghua' ||
          kindRaw === 'Movie' ||
          kindRaw === 'Drakor' ||
          kindRaw === 'Special'
            ? kindRaw
            : 'Anime';

        active.push({
          id: String(d.id || docSnap.id),
          mediaKey: String(d.mediaKey || mediaKey),
          seriesSlug: String(d.seriesSlug || ''),
          episodeSlug: String(d.episodeSlug || ''),
          mediaTitle: String(d.mediaTitle || ''),
          mediaKind,
          uid: String(d.uid || ''),
          username: String(d.username || 'Operator'),
          avatarUrl: sanitizeSafeMediaUrl(d.avatarUrl, 28000),
          equippedFrame: isValidFrameId(d.equippedFrame) ? d.equippedFrame : 'none',
          level: typeof d.level === 'number' && Number.isFinite(d.level) ? d.level : 1,
          realmName: String(d.realmName || 'Alam Pembangunan Fondasi'),
          isDaoSovereign: Boolean(d.isDaoSovereign),
          text: String(d.text || ''),
          createdAtMs,
          expiresAtMs
        });
      }

      onComments(active);

      if (expiredRefs.length > 0) {
        const batch = writeBatch(db);
        for (const ref of expiredRefs) {
          batch.delete(ref);
        }
        void batch.commit().catch(() => {
          // Non-fatal: concurrent viewer or permissions cleanup safely ignored
        });
      }
    },
    (err) => {
      onComments([]);
      if (onError) {
        onError(formatFriendlyError(err, 'Gagal memuat komentar chapter.'));
      }
    }
  );
}

export async function postMediaComment(params: {
  mediaKey: string;
  seriesSlug: string;
  episodeSlug: string;
  mediaTitle: string;
  mediaKind: CommunityMediaKind;
  profile: PublicProfile;
  isVerifiedAdmin: boolean;
  text: string;
}): Promise<void> {
  if (!DOC_ID_REGEX.test(params.mediaKey)) {
    throw new Error('Identitas chapter komentar tidak valid.');
  }
  if (!DOC_ID_REGEX.test(params.profile.uid)) {
    throw new Error('UID akun tidak valid.');
  }
  const cleanText = params.text.replace(/\r\n/g, '\n').trim().slice(0, 600);
  if (!cleanText) {
    throw new Error('Tulis komentar terlebih dahulu sebelum mengirim.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sesi akun belum aktif. Silakan masuk kembali dengan Google untuk mengirim komentar.');
  }
  if (currentUser.uid !== params.profile.uid) {
    throw new Error('Profil akun sedang disinkronkan. Muat ulang halaman lalu coba kembali.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Akun Google Anda belum terverifikasi email untuk mengirim komentar.');
  }

  // Ensure Firebase Auth token is ready/fresh before Firestore write (vital for Android WebView resume)
  await currentUser.getIdToken().catch(() => null);

  const isDao = Boolean(
    isVerifiedOwnerDaoUser(currentUser) &&
      params.isVerifiedAdmin &&
      params.profile.isDaoSovereign
  );
  const progress = calculateCultivationProgress(params.profile.exp, isDao);
  const effectiveLevel = isDao ? 99999 : Math.max(1, Math.min(100, progress.level));
  const cleanUsername = (params.profile.displayName || params.profile.username || 'Operator').trim().slice(0, 32) || 'Operator';
  const cleanAvatar = sanitizeSafeMediaUrl(params.profile.avatarUrl, 28000);
  const cleanFrame = isValidFrameId(params.profile.equippedFrame) ? params.profile.equippedFrame : 'none';
  const cleanSeriesSlug = (params.seriesSlug.trim() || params.episodeSlug.trim() || 'komik').slice(0, 140);
  const cleanEpisodeSlug = (params.episodeSlug.trim() || cleanSeriesSlug).slice(0, 140);
  const cleanTitle = (params.mediaTitle.trim() || 'JST Readers').slice(0, 140);
  const cleanRealm = (progress.realmName || 'Alam Pembangunan Fondasi').trim().slice(0, 48) || 'Alam Pembangunan Fondasi';

  const commentRef = doc(collection(db, 'media_threads', params.mediaKey, 'comments'));
  const buildPayload = () => ({
    id: commentRef.id,
    mediaKey: params.mediaKey,
    seriesSlug: cleanSeriesSlug,
    episodeSlug: cleanEpisodeSlug,
    mediaTitle: cleanTitle,
    mediaKind: params.mediaKind,
    uid: currentUser.uid,
    username: cleanUsername,
    avatarUrl: cleanAvatar,
    equippedFrame: cleanFrame,
    level: effectiveLevel,
    realmName: cleanRealm,
    isDaoSovereign: isDao,
    text: cleanText,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + MEDIA_COMMENT_TTL_MS)
  });

  try {
    await setDoc(commentRef, buildPayload());
  } catch (err) {
    if (isAuthTokenOrUnauthenticatedError(err)) {
      try {
        await currentUser.getIdToken(true);
        await setDoc(commentRef, buildPayload());
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, `media_threads/${params.mediaKey}/comments/${commentRef.id}`);
      }
    }
    handleFirestoreError(err, OperationType.WRITE, `media_threads/${params.mediaKey}/comments/${commentRef.id}`);
  }
}

export async function deleteMediaComment(mediaKey: string, commentId: string): Promise<void> {
  if (!DOC_ID_REGEX.test(mediaKey) || !DOC_ID_REGEX.test(commentId)) return;
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sesi akun belum aktif untuk menghapus komentar.');
  }
  const ref = doc(db, 'media_threads', mediaKey, 'comments', commentId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    if (isAuthTokenOrUnauthenticatedError(err)) {
      try {
        await currentUser.getIdToken(true);
        await deleteDoc(ref);
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.DELETE, `media_threads/${mediaKey}/comments/${commentId}`);
      }
    }
    handleFirestoreError(err, OperationType.DELETE, `media_threads/${mediaKey}/comments/${commentId}`);
  }
}

// ==================== SYNCHRONIZED RUANG MUSIK (STAFF DJ + LIVE LRC LYRICS) ====================

async function nativeHttpJsonGet(url: string, timeoutMs = 8000): Promise<any> {
  if (Capacitor.isNativePlatform()) {
    const resp = await CapacitorHttp.get({
      url,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
      headers: { Accept: 'application/json' }
    });
    if (resp.status < 200 || resp.status >= 300) {
      throw new Error(`HTTP ${resp.status}`);
    }
    if (typeof resp.data === 'string') {
      return JSON.parse(resp.data);
    }
    return resp.data;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function parseClientYtDuration(str: string): number {
  const parts = String(str || '')
    .trim()
    .split(/[:.]/)
    .map((p) => Number(p))
    .filter((n) => Number.isFinite(n) && n >= 0);
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function cleanClientYtMeta(rawTitle: string, channelName: string): { title: string; artist: string } {
  const cleanChannel = channelName
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();
  const stripped = rawTitle
    .replace(/\s*[\(\[]([^)\]]*(official|lyric|lirik|audio|music|video|mv|hd|4k|visualizer|full|track|live|cover|explicit|remaster)[^)\]]*)[\)\]]/gi, '')
    .replace(/\s*\|\s*.*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const dashIdx = stripped.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < 55) {
    const left = stripped.slice(0, dashIdx).trim();
    const right = stripped.slice(dashIdx + 3).trim();
    const chanLower = cleanChannel.toLowerCase();
    const leftLower = left.toLowerCase();
    const rightLower = right.toLowerCase();
    if (
      chanLower.length >= 3 &&
      (rightLower === chanLower || rightLower.includes(chanLower) || chanLower.includes(rightLower)) &&
      !(leftLower === chanLower || leftLower.includes(chanLower))
    ) {
      return {
        artist: right.slice(0, 100) || cleanChannel || 'Artis',
        title: left.slice(0, 140) || stripped.slice(0, 140)
      };
    }
    return {
      artist: left.slice(0, 100) || cleanChannel || 'Artis',
      title: right.slice(0, 140) || stripped.slice(0, 140)
    };
  }
  return {
    artist: cleanChannel.slice(0, 100) || 'Musik',
    title: (stripped || rawTitle).slice(0, 140)
  };
}

async function nativeSearchYouTubeDirect(cleanQ: string): Promise<MusicTrackItem[]> {
  if (!Capacitor.isNativePlatform()) return [];
  try {
    const resp = await CapacitorHttp.get({
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}`,
      connectTimeout: 8000,
      readTimeout: 8000,
      headers: {
        'Accept-Language': 'en-US,en;q=0.9',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
      }
    });
    if (resp.status !== 200 || typeof resp.data !== 'string') return [];
    const match = resp.data.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!match) return [];
    const json = JSON.parse(match[1]);
    const sections =
      json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const itemsList: Array<MusicTrackItem & { score: number }> = [];
    const seen = new Set<string>();
    for (const sec of sections) {
      for (const item of sec?.itemSectionRenderer?.contents || []) {
        const vr = item?.videoRenderer;
        const videoId = String(vr?.videoId || '').trim();
        if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
        const durationSec = parseClientYtDuration(String(vr?.lengthText?.simpleText || ''));
        if (durationSec < 65 || durationSec > 1200) continue;
        const rawTitle = Array.isArray(vr?.title?.runs)
          ? vr.title.runs.map((r: any) => String(r?.text || '')).join('')
          : '';
        if (!rawTitle.trim()) continue;
        const channelName = String(vr?.ownerText?.runs?.[0]?.text || 'Music');
        const { title, artist } = cleanClientYtMeta(rawTitle, channelName);
        seen.add(videoId);
        const lower = `${rawTitle} ${channelName}`.toLowerCase();
        const qLower = cleanQ.toLowerCase();
        const qTokens = qLower.split(/\s+/).filter((w) => w.length >= 2);
        const isTopic = /\s*-\s*topic$/i.test(channelName);
        let score = 0;
        let tokenHits = 0;
        for (const tok of qTokens) {
          if (lower.includes(tok)) {
            score += 5;
            tokenHits += 1;
          }
        }
        if (isTopic && tokenHits >= Math.max(1, qTokens.length - 1)) score += 6;
        else if (isTopic) score += 2;
        if (lower.includes('official audio')) score += 5;
        if (lower.includes('audio')) score += 2;
        if (lower.includes('official')) score += 2;
        if (lower.includes('lyric') || lower.includes('lirik')) score += 2;
        for (const bad of ['cover', 'remix', 'bootleg', 'nightcore', 'reverb', 'koplo', 'karaoke', 'sped up', 'slowed', 'mashup', 'instrumental', 'tiktok', 'live', 'playlist', 'full album', 'mix']) {
          if (lower.includes(bad) && !qLower.includes(bad)) score -= 6;
        }
        itemsList.push({
          id: `yt_${videoId}`,
          score,
          source: 'youtube',
          title,
          artist,
          album: channelName.replace(/\s*-\s*Topic$/i, ' · Audio').slice(0, 100),
          durationSec,
          artworkUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          audioUrl: `https://www.youtube.com/watch?v=${videoId}`,
          isFullTrack: true
        });
      }
    }
    itemsList.sort((a, b) => b.score - a.score);
    return itemsList.slice(0, 14).map(({ score: _s, ...track }) => track);
  } catch {
    return [];
  }
}

export async function searchMusicTracks(queryText: string): Promise<MusicTrackItem[]> {
  const cleanQ = queryText.trim().slice(0, 120) || 'Bernadya Satu Bulan';

  if (!Capacitor.isNativePlatform()) {
    try {
      const data = await nativeHttpJsonGet(
        `/api/music/search?q=${encodeURIComponent(cleanQ)}`,
        9500
      );
      if (data && Array.isArray(data.tracks) && data.tracks.length > 0) {
        return data.tracks as MusicTrackItem[];
      }
    } catch {
      // fall through
    }
  }

  const results: MusicTrackItem[] = [];
  const [ytDirectRes, audiusRes] = await Promise.allSettled([
    nativeSearchYouTubeDirect(cleanQ),
    nativeHttpJsonGet(
      `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(cleanQ)}&app_name=JST_COMMUNITY`,
      7500
    )
  ]);

  if (ytDirectRes.status === 'fulfilled' && Array.isArray(ytDirectRes.value)) {
    results.push(...ytDirectRes.value);
  }

  if (audiusRes.status === 'fulfilled' && Array.isArray(audiusRes.value?.data)) {
    for (const t of audiusRes.value.data.slice(0, 8)) {
      if (!t?.id || !t?.title || t?.is_streamable === false) continue;
      const dur = typeof t.duration === 'number' ? Math.round(t.duration) : 180;
      if (dur < 60) continue;
      results.push({
        id: `audius_${t.id}`,
        source: 'audius',
        title: String(t.title).slice(0, 140),
        artist: String(t.user?.name || 'Indie Artist').slice(0, 100),
        album: 'Audius Full Stream',
        durationSec: Math.max(60, dur),
        artworkUrl: sanitizeWatchPartyHttpsUrl(t.artwork?.['480x480'] || t.artwork?.['150x150'] || '', 1024),
        audioUrl: `https://api.audius.co/v1/tracks/${encodeURIComponent(String(t.id))}/stream?app_name=JST_COMMUNITY`,
        isFullTrack: true
      });
    }
  }

  return results;
}

export async function fetchMusicLyrics(
  title: string,
  artist: string,
  durationSec = 0
): Promise<MusicLyricsPayload> {
  const cleanTitle = title.trim().slice(0, 120);
  const cleanArtist = artist.trim().slice(0, 100);
  if (!cleanTitle) {
    return { title: '', artist: cleanArtist, syncedLyrics: '', plainLyrics: '', parsedLines: [] };
  }

  if (!Capacitor.isNativePlatform()) {
    try {
      const qs = new URLSearchParams({
        title: cleanTitle,
        artist: cleanArtist,
        ...(durationSec > 0 ? { duration: String(Math.round(durationSec)) } : {})
      });
      const data = await nativeHttpJsonGet(`/api/music/lyrics?${qs.toString()}`, 7000);
      if (data && (data.syncedLyrics || data.plainLyrics)) {
        const synced = String(data.syncedLyrics || '');
        return {
          title: cleanTitle,
          artist: cleanArtist,
          syncedLyrics: synced,
          plainLyrics: String(data.plainLyrics || ''),
          parsedLines: parseLrcLyrics(synced)
        };
      }
    } catch {
      // fall through to direct lrclib
    }
  }

  try {
    const cleanT = cleanTitle.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const firstArtist = cleanArtist.split(/[,&]|feat\./i)[0]?.trim() || cleanArtist;
    const durParam = durationSec >= 30 && durationSec <= 3600 ? `&duration=${Math.round(durationSec)}` : '';
    const tryNativeExact = async (t: string, a: string) => {
      if (!t || !a) return null;
      try {
        const res = await nativeHttpJsonGet(
          `https://lrclib.net/api/get?track_name=${encodeURIComponent(t)}&artist_name=${encodeURIComponent(a)}${durParam}`,
          6000
        );
        if (res && res.syncedLyrics) return res;
      } catch {
        // ignore exact miss
      }
      return null;
    };

    const exact =
      (await tryNativeExact(cleanT, firstArtist)) ||
      (await tryNativeExact(firstArtist, cleanT));
    if (exact && (exact.syncedLyrics || exact.plainLyrics)) {
      const synced = String(exact.syncedLyrics || '').slice(0, 15500);
      return {
        title: cleanTitle,
        artist: cleanArtist,
        syncedLyrics: synced,
        plainLyrics: String(exact.plainLyrics || '').slice(0, 15500),
        parsedLines: parseLrcLyrics(synced)
      };
    }

    const pickClientBest = (list: any[], aHint: string) => {
      let best: any = null;
      let bestScore = -Infinity;
      const tLow = cleanT.toLowerCase();
      const aLow = aHint.toLowerCase();
      for (const entry of list) {
        const hasSynced = typeof entry?.syncedLyrics === 'string' && entry.syncedLyrics.trim().length > 0;
        const hasPlain = typeof entry?.plainLyrics === 'string' && entry.plainLyrics.trim().length > 0;
        if (!hasSynced && !hasPlain) continue;
        let score = hasSynced ? 1000 : 100;
        const eTitle = String(entry?.trackName || '').toLowerCase();
        const eArtist = String(entry?.artistName || '').toLowerCase();
        if (eTitle && tLow && (eTitle === tLow || eTitle.includes(tLow) || tLow.includes(eTitle))) score += 40;
        if (eArtist && aLow && (eArtist === aLow || eArtist.includes(aLow) || aLow.includes(eArtist))) score += 40;
        const eDur = Number(entry?.duration || 0);
        if (durationSec >= 30 && eDur >= 30) {
          const diff = Math.abs(eDur - durationSec);
          score -= diff * 6;
          if (diff <= 2) score += 80;
          else if (diff <= 5) score += 35;
        }
        if (score > bestScore) {
          bestScore = score;
          best = entry;
        }
      }
      return best;
    };

    const searchData = await nativeHttpJsonGet(
      `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanT} ${firstArtist}`)}`,
      6000
    );
    let best = Array.isArray(searchData) ? pickClientBest(searchData, firstArtist) : null;
    if ((!best || !best.syncedLyrics) && firstArtist) {
      const titleOnlyData = await nativeHttpJsonGet(
        `https://lrclib.net/api/search?q=${encodeURIComponent(cleanT)}`,
        6000
      );
      if (Array.isArray(titleOnlyData)) {
        const fallbackHit = pickClientBest(titleOnlyData, '');
        if (fallbackHit && (!best || fallbackHit.syncedLyrics)) {
          best = fallbackHit;
        }
      }
    }
    if (best) {
      const synced = String(best?.syncedLyrics || '').slice(0, 15500);
      return {
        title: cleanTitle,
        artist: cleanArtist,
        syncedLyrics: synced,
        plainLyrics: String(best?.plainLyrics || '').slice(0, 15500),
        parsedLines: parseLrcLyrics(synced)
      };
    }
  } catch {
    // ignore lyrics lookup errors gracefully
  }

  return {
    title: cleanTitle,
    artist: cleanArtist,
    syncedLyrics: '',
    plainLyrics: '',
    parsedLines: []
  };
}

export function subscribeMusicRoomState(
  onState: (state: MusicRoomStateRecord | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'music_room', 'state'),
    (snap) => {
      if (!snap.exists()) {
        onState(null);
        return;
      }
      const d = snap.data() || {};
      const djRole =
        d.djRole === 'owner' || d.djRole === 'team_admin' || d.djRole === 'moderator'
          ? d.djRole
          : 'moderator';
      onState({
        id: 'state',
        trackId: String(d.trackId || ''),
        title: String(d.title || 'Musik JST'),
        artist: String(d.artist || 'Artis'),
        album: String(d.album || ''),
        artworkUrl: sanitizeWatchPartyHttpsUrl(d.artworkUrl, 1024),
        audioUrl: sanitizeWatchPartyHttpsUrl(d.audioUrl, 2048),
        source: String(d.source || 'itunes'),
        durationSec:
          typeof d.durationSec === 'number' && Number.isFinite(d.durationSec) ? Math.max(0, d.durationSec) : 0,
        isPlaying: Boolean(d.isPlaying),
        positionSec:
          typeof d.positionSec === 'number' && Number.isFinite(d.positionSec) ? Math.max(0, d.positionSec) : 0,
        syncedLyrics: String(d.syncedLyrics || ''),
        plainLyrics: String(d.plainLyrics || ''),
        djUid: String(d.djUid || ''),
        djName: String(d.djName || 'DJ Staff'),
        djRole,
        updatedAtMs: tsToMs(d.updatedAt)
      });
    },
    () => {
      onState(null);
    }
  );
}

export async function updateMusicRoomState(params: {
  actor: PublicProfile;
  djRole: 'owner' | 'team_admin' | 'moderator';
  track: MusicTrackItem;
  isPlaying: boolean;
  positionSec: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}): Promise<void> {
  const cleanAudioUrl = sanitizeWatchPartyHttpsUrl(params.track.audioUrl, 2048);
  if (!cleanAudioUrl) {
    throw new Error('URL audio lagu tidak valid atau tidak mendukung HTTPS.');
  }
  const djName = (params.actor.displayName || params.actor.username || 'DJ Staff').trim().slice(0, 32) || 'DJ Staff';
  const payload = {
    id: 'state',
    trackId: String(params.track.id || 'track').slice(0, 128),
    title: (params.track.title.trim() || 'Lagu JST').slice(0, 160),
    artist: (params.track.artist.trim() || 'Artis').slice(0, 120),
    album: (params.track.album || '').trim().slice(0, 120),
    artworkUrl: sanitizeWatchPartyHttpsUrl(params.track.artworkUrl, 1024),
    audioUrl: cleanAudioUrl,
    source: (params.track.source || 'itunes').slice(0, 32),
    durationSec: Math.max(0, Math.min(7200, Number.isFinite(params.track.durationSec) ? Math.round(params.track.durationSec) : 0)),
    isPlaying: Boolean(params.isPlaying),
    positionSec: Math.max(0, Math.min(7200, Number.isFinite(params.positionSec) ? Number(params.positionSec.toFixed(2)) : 0)),
    syncedLyrics: (params.syncedLyrics || '').slice(0, 15900),
    plainLyrics: (params.plainLyrics || '').slice(0, 15900),
    djUid: params.actor.uid,
    djName,
    djRole: params.djRole,
    updatedAt: serverTimestamp()
  };
  try {
    await setDoc(doc(db, 'music_room', 'state'), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'music_room/state');
  }
}

export async function clearMusicRoomState(): Promise<void> {
  try {
    await deleteDoc(doc(db, 'music_room', 'state'));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'music_room/state');
  }
}

export function subscribeMusicRoomListeners(
  onListeners: (listeners: MusicRoomListenerRecord[]) => void
): () => void {
  const q = query(collection(db, 'music_room', 'state', 'listeners'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const cutoff = Date.now() - 120_000;
      const list: MusicRoomListenerRecord[] = [];
      for (const d of snap.docs) {
        const data = d.data() || {};
        const lastSeenAtMs = tsToMs(data.lastSeenAt);
        if (lastSeenAtMs < cutoff) continue;
        const roleTag =
          data.roleTag === 'owner' || data.roleTag === 'team_admin' || data.roleTag === 'moderator'
            ? data.roleTag
            : 'member';
        list.push({
          uid: String(data.uid || d.id),
          username: String(data.username || 'Pendengar'),
          avatarUrl: sanitizeSafeMediaUrl(data.avatarUrl, 28000),
          equippedFrame: isValidFrameId(data.equippedFrame) ? data.equippedFrame : 'none',
          roleTag,
          joinedAtMs: tsToMs(data.joinedAt),
          lastSeenAtMs
        });
      }
      onListeners(list.sort((a, b) => a.joinedAtMs - b.joinedAtMs));
    },
    () => {
      onListeners([]);
    }
  );
}

export async function upsertMusicRoomListener(params: {
  profile: PublicProfile;
  roleTag: 'owner' | 'team_admin' | 'moderator' | 'member';
}): Promise<void> {
  if (!DOC_ID_REGEX.test(params.profile.uid)) return;
  const ref = doc(db, 'music_room', 'state', 'listeners', params.profile.uid);
  try {
    const snap = await getDoc(ref);
    const joinedAt = snap.exists() && snap.data()?.joinedAt ? snap.data()!.joinedAt : serverTimestamp();
    await setDoc(ref, {
      uid: params.profile.uid,
      username: (params.profile.displayName || params.profile.username || 'Member').trim().slice(0, 32) || 'Member',
      avatarUrl: sanitizeSafeMediaUrl(params.profile.avatarUrl, 28000),
      equippedFrame: params.profile.equippedFrame,
      roleTag: params.roleTag,
      joinedAt,
      lastSeenAt: serverTimestamp()
    });
  } catch {
    // non-fatal listener presence miss
  }
}

export async function removeMusicRoomListener(uid: string): Promise<void> {
  if (!DOC_ID_REGEX.test(uid)) return;
  try {
    await deleteDoc(doc(db, 'music_room', 'state', 'listeners', uid));
  } catch {
    // non-fatal cleanup miss
  }
}






