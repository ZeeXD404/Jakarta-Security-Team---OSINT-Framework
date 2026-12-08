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
import { db, handleFirestoreError, OperationType } from './firebaseClient';
import {
  AnimatedFrameId,
  EXP_PER_CHAT_MESSAGE,
  FRAME_PRICE_IDR,
  MAX_CHAT_VISIBLE_LIMIT,
  MAX_GROUP_CALL_PARTICIPANTS,
  OWNER_DAO_EMAIL,
  PAID_FRAME_IDS,
  PaidFrameId,
  PROFILE_FRAMES_CATALOG,
  calculateCultivationProgress,
  isValidFrameId
} from '../shared/cultivationSystem';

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

export interface BannedUserRecord {
  uid: string;
  username: string;
  reason: string;
  bannedByUid: string;
  bannedAtMs: number;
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
  status: 'available' | 'sold';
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

export interface FrameOrderRecord {
  id: string;
  buyerUid: string;
  buyerName: string;
  frameId: PaidFrameId;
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
  if (raw.startsWith('{') && raw.includes('"error"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      const inner = String(parsed?.error || '').toLowerCase();
      if (inner.includes('permission') || inner.includes('missing or insufficient')) {
        return 'Akses ditolak atau izin tidak mencukupi. Pastikan akun Anda aktif dan tidak diblokir.';
      }
      if (inner.includes('not-found') || inner.includes('no document to update')) {
        return 'Data yang dituju sudah tidak tersedia atau telah dihapus.';
      }
      if (parsed?.error && parsed.error.length <= 160) {
        return parsed.error;
      }
    } catch {
      // fall through
    }
    return fallback;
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

function mapProfileDoc(uid: string, d: Record<string, any>): PublicProfile {
  const unlockedRaw: unknown[] = Array.isArray(d.unlockedFrames) ? d.unlockedFrames : ['none'];
  const unlockedFrames = unlockedRaw.filter(isValidFrameId);
  if (!unlockedFrames.includes('none')) unlockedFrames.unshift('none');

  const equippedFrame = isValidFrameId(d.equippedFrame) ? d.equippedFrame : 'none';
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
    equippedNameplate: String(d.equippedNameplate || (d.isDaoSovereign ? '2035' : 'aurora')),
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
  if (isVerifiedOwnerDaoUser(user)) {
    onStatus(true);
    return () => {};
  }
  if (!user.emailVerified) {
    onStatus(false);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'admins', user.uid),
    (snap) => {
      onStatus(snap.exists());
    },
    () => {
      onStatus(false);
    }
  );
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
      const adminSnap = await getDoc(doc(db, 'admins', uid)).catch(() => null);
      if (!adminSnap?.exists()) {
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
          equippedNameplate: 'none',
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
        equippedNameplate: isOwnerDao ? '2035' : 'aurora',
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

  const targetFrame = isValidFrameId(patch.equippedFrame) ? patch.equippedFrame : 'none';
  if (
    targetFrame !== 'none' &&
    !current.unlockedFrames.includes(targetFrame) &&
    !isVerifiedAdmin
  ) {
    throw new Error('Bingkai belum terbuka. Silakan lakukan aktivasi QRIS Rp 15.000 terlebih dahulu.');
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
  const cleanNameplate = (patch.equippedNameplate ?? current.equippedNameplate ?? 'aurora')
    .trim()
    .slice(0, 64);
  const cleanRoles = (patch.roles ?? current.roles ?? [])
    .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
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
    return Array.from(map.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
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
      inviteCodeHash: inviteHash,
      activeCallUids: [],
      activeCallHeartbeats: {},
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.set(doc(db, 'groups', groupId, 'members', params.profile.uid), {
      uid: params.profile.uid,
      username: params.profile.username.slice(0, 32),
      role: 'owner',
      inviteCodeProof: inviteHash,
      joinedAt: serverTimestamp()
    });
    await batch.commit();

    return {
      id: groupId,
      name: cleanName,
      description: cleanDesc,
      ownerUid: params.profile.uid,
      visibility: params.visibility,
      inviteCodeHash: inviteHash,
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
}): Promise<ChatGroupRecord> {
  const cleanGroupId = params.groupId.trim();
  if (!/^[a-zA-Z0-9_-]{4,128}$/.test(cleanGroupId)) {
    throw new Error('ID Grup tidak valid.');
  }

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
      if (grp.visibility === 'private') {
        proof = preHashedProof;
        if (!proof || proof !== grp.inviteCodeHash) {
          throw new Error('Kode undangan grup privat salah.');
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

    return joinedGroup;
  } catch (err: any) {
    if (err instanceof Error && !err.message.includes('permission') && !err.message.includes('Missing')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `groups/${cleanGroupId}/members`);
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
  try {
    await runTransaction(db, async (tx) => {
      const grpSnap = await tx.get(grpRef);
      if (!grpSnap.exists()) return;
      const grp = mapGroupDoc(groupId, grpSnap.data() || {});
      if (!grp.activeCallUids.includes(uid)) return;
      const nextHb = { ...grp.activeCallHeartbeats, [uid]: Date.now() };
      tx.update(grpRef, {
        activeCallHeartbeats: nextHb,
        updatedAt: serverTimestamp()
      });
    });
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

// ==================== QRIS FRAME PURCHASES (Rp 15.000) ====================

function mapFrameOrderDoc(id: string, d: Record<string, any>): FrameOrderRecord {
  return {
    id: String(d.id || id),
    buyerUid: String(d.buyerUid || ''),
    buyerName: String(d.buyerName || 'Operator'),
    frameId: (PAID_FRAME_IDS.includes(d.frameId) ? d.frameId : PAID_FRAME_IDS[0]) as PaidFrameId,
    frameName: String(d.frameName || 'Bingkai Animasi'),
    amountIdr: typeof d.amountIdr === 'number' ? d.amountIdr : FRAME_PRICE_IDR,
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
  frameId: PaidFrameId;
  payerAccountName: string;
  txReference: string;
}): Promise<FrameOrderRecord> {
  const frame = PROFILE_FRAMES_CATALOG.find((f) => f.id === params.frameId);
  if (!frame || frame.exclusiveOwner) {
    throw new Error('Pilihan bingkai tidak valid.');
  }
  const cleanPayer = params.payerAccountName.trim().slice(0, 64);
  if (cleanPayer.length < 2) {
    throw new Error('Masukkan nama pengirim / akun e-wallet atau bank Anda.');
  }
  const cleanRef = params.txReference.trim().slice(0, 64);
  const orderId = generateDocId('ord');
  const paymentCode = `JST-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const payload = {
    id: orderId,
    buyerUid: params.profile.uid,
    buyerName: params.profile.username.slice(0, 32),
    frameId: params.frameId,
    frameName: frame.name.slice(0, 64),
    amountIdr: FRAME_PRICE_IDR,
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
}): Promise<void> {
  const { order, approve, adminNote } = params;
  const trimmedNote = (adminNote || '').trim();
  const cleanNote = (trimmedNote || (approve ? 'Pembayaran QRIS terverifikasi' : 'Bukti belum sesuai')).slice(0, 160);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'frame_orders', order.id), {
      status: approve ? 'approved' : 'rejected',
      adminNote: cleanNote,
      updatedAt: serverTimestamp()
    });
    if (approve) {
      batch.update(doc(db, 'profiles', order.buyerUid), {
        unlockedFrames: arrayUnion(order.frameId),
        updatedAt: serverTimestamp()
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `frame_orders/${order.id}`);
  }
}

// ==================== JST ONLINE MARKETPLACE ====================

function mapMarketplaceItemDoc(id: string, d: Record<string, any>): MarketplaceItemRecord {
  const cat = MARKETPLACE_CATEGORIES.includes(d.category) ? d.category : 'Lainnya';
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
    status: d.status === 'sold' ? 'sold' : 'available',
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
  exp: number,
  isDaoSovereign?: boolean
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
    const batch = writeBatch(db);
    const payload: Record<string, any> = {
      roles: cleanRoles,
      exp: cleanExp,
      updatedAt: serverTimestamp()
    };
    if (typeof isDaoSovereign === 'boolean') {
      payload.isDaoSovereign = isDaoSovereign;
    }
    batch.update(doc(db, 'profiles', cleanUid), payload);

    // Keep /admins/{uid} & /users/{uid}.role aligned with isDaoSovereign so promoted
    // users can actually pass Firestore isAdmin() rules and demoted users lose privileges.
    if (typeof isDaoSovereign === 'boolean') {
      const adminRef = doc(db, 'admins', cleanUid);
      const userRef = doc(db, 'users', cleanUid);
      const [adminSnap, userSnap] = await Promise.all([
        getDoc(adminRef).catch(() => null),
        getDoc(userRef).catch(() => null)
      ]);

      if (isDaoSovereign) {
        if (!adminSnap?.exists()) {
          const userEmail = String(userSnap?.data()?.email || '').trim();
          const sentinelEmail = userEmail.length >= 3 ? userEmail.slice(0, 160) : `${cleanUid.slice(0, 40)}@jst.local`;
          batch.set(adminRef, {
            email: sentinelEmail,
            grantedAt: serverTimestamp()
          });
        }
        if (userSnap?.exists() && userSnap.data()?.role !== 'admin') {
          batch.update(userRef, {
            role: 'admin',
            updatedAt: serverTimestamp()
          });
        }
      } else {
        if (adminSnap?.exists()) {
          batch.delete(adminRef);
        }
        if (userSnap?.exists() && userSnap.data()?.role !== 'user') {
          batch.update(userRef, {
            role: 'user',
            updatedAt: serverTimestamp()
          });
        }
      }
    }

    await batch.commit();
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `profiles/${cleanUid}`);
  }
}

