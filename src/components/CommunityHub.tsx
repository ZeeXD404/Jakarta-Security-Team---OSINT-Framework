import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Ban,
  Bell,
  BookOpen,
  Check,
  Clock,
  Copy,
  Crown,
  Globe,
  Hash,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Megaphone,
  MessageCircle,
  Music2,
  Palette,
  PhoneCall,
  Plus,
  Reply,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  Store,
  Trash2,
  UserCircle2,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  auth,
  getNativeAndroidSigningInfo,
  isNativeAndroidApp,
  signInWithGooglePopup,
  signOutAccount
} from '../services/firebaseClient';
import {
  BanSentinelRecord,
  BannedUserRecord,
  ChannelPostRecord,
  ChatGroupRecord,
  ChatMessageRecord,
  ModeratorRecord,
  MusicRoomListenerRecord,
  MusicRoomStateRecord,
  MutedUserRecord,
  PublicProfile,
  TeamAdminRecord,
  WatchPartyState,
  WatchedEpisodeRecord,
  checkIsGroupMember,
  compressImageFileToDataUrl,
  computeEmailBanDocId,
  countLiveCallParticipants,
  createChatGroup,
  deleteChatGroup,
  deleteChatMessage,
  detectCurrentPublicIp,
  ensureUserAccountAndProfile,
  fetchAccessibleGroups,
  fetchAllGroupsOwnerAdmin,
  fetchPublicProfile,
  formatFriendlyError,
  formatRemainingMute,
  isMuteActive,
  isValidIpAddressFormat,
  isVerifiedOwnerDaoUser,
  joinGroupRoom,
  leaveGroupRoom,
  normalizeIpDocId,
  sanitizeSafeMediaUrl,
  sendChatMessageWithExp,
  subscribeAchievementBadges,
  subscribeAllBannedUsersAdmin,
  subscribeAllMutedUsers,
  subscribeAllUserBadges,
  subscribeChannelPosts,
  subscribeEmailBanStatus,
  subscribeGroupMessages,
  subscribeGroupMetadata,
  subscribeIpBanStatus,
  subscribeModerators,
  subscribeMusicRoomListeners,
  subscribeMusicRoomState,
  subscribeMyAdminStatus,
  subscribeMyBanStatus,
  subscribeMyMuteStatus,
  subscribeMyProfile,
  subscribePublicMessages,
  subscribeTeamAdmins,
  subscribeWatchPartyState,
  subscribeWatchedEpisodes,
  upsertMyActiveSession,
  upsertWatchPartyState
} from '../services/communityService';
import {
  MAX_CHAT_VISIBLE_LIMIT,
  MAX_GROUP_CALL_PARTICIPANTS,
  PaidFrameId,
  calculateCultivationProgress,
  getRealmForLevel
} from '../shared/cultivationSystem';
import {
  AchievementBadgeRecord,
  SYSTEM_MODERATOR_BADGE,
  SYSTEM_OWNER_BADGE,
  SYSTEM_TEAM_ADMIN_BADGE,
  SYSTEM_VIP_BADGE
} from '../shared/achievementBadges';
import { JST_CHAT_STICKERS, getStickerById } from '../shared/chatStickers';
import LuxuryAvatarFrame from './community/LuxuryAvatarFrame';
import AchievementBadgeSvg from './community/AchievementBadgeSvg';
import WebRtcCallRoom from './community/WebRtcCallRoom';
import ProfileEditorPanel, { PublicProfileModal } from './community/ProfileEditorPanel';
import FrameStoreQrisPanel from './community/FrameStoreQrisPanel';
import MarketplacePanel from './community/MarketplacePanel';
import AdminBanPanel from './community/AdminBanPanel';
import ModeratorPanel from './community/ModeratorPanel';
import TeamAdminPanel from './community/TeamAdminPanel';
import MusicRoomPanel from './community/MusicRoomPanel';
import { ComicReaderPanel, type StartReadingPartyPayload } from './community/ComicReaderPanel';
import { GroupWatchPartyPanel } from './community/GroupWatchPartyPanel';
import { ChannelInfoPanel } from './community/ChannelInfoPanel';
import { tacticalAudio } from '../utils/tacticalAudio';
import { OwnerSecurityVaultPanel } from './community/OwnerSecurityVaultPanel';

interface CommunityHubProps {
  onClose?: () => void;
}

type StageView =
  | 'public_chat'
  | 'music_room'
  | 'channels'
  | 'group_chat'
  | 'group_call'
  | 'group_nobar'
  | 'anime'
  | 'profile'
  | 'store'
  | 'marketplace'
  | 'mod_desk'
  | 'team_admin_desk'
  | 'moderation'
  | 'owner_security';

type RightDrawerMode = null | 'members' | 'media';

type OwnCordThemeId = 'obsidian' | 'amoled' | 'blurple' | 'crimson';

interface OwnCordThemeClasses {
  id: OwnCordThemeId;
  label: string;
  rail: string;
  sidebar: string;
  stage: string;
  header: string;
  input: string;
  surface: string;
  accentBg: string;
  accentHover: string;
  accentText: string;
  activeNav: string;
}

const OWNCORD_THEME_ORDER: OwnCordThemeId[] = ['obsidian', 'amoled', 'blurple', 'crimson'];

const OWNCORD_THEMES: Record<OwnCordThemeId, OwnCordThemeClasses> = {
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian',
    rail: 'bg-[#1e1f22]',
    sidebar: 'bg-[#2b2d31]',
    stage: 'bg-[#313338]',
    header: 'bg-[#313338]/95',
    input: 'bg-[#383a40]',
    surface: 'bg-[#232428]',
    accentBg: 'bg-[#5865f2]',
    accentHover: 'hover:bg-[#4752c4]',
    accentText: 'text-[#8ea1ff]',
    activeNav: 'bg-[#404249] text-white'
  },
  amoled: {
    id: 'amoled',
    label: 'AMOLED',
    rail: 'bg-[#050506]',
    sidebar: 'bg-[#0b0b0e]',
    stage: 'bg-[#000000]',
    header: 'bg-[#070709]/95',
    input: 'bg-[#16171c]',
    surface: 'bg-[#101115]',
    accentBg: 'bg-[#5865f2]',
    accentHover: 'hover:bg-[#4752c4]',
    accentText: 'text-[#8ea1ff]',
    activeNav: 'bg-[#1d1f26] text-white'
  },
  blurple: {
    id: 'blurple',
    label: 'Blurple',
    rail: 'bg-[#0e101b]',
    sidebar: 'bg-[#151828]',
    stage: 'bg-[#1a1d30]',
    header: 'bg-[#1a1d30]/95',
    input: 'bg-[#242842]',
    surface: 'bg-[#111422]',
    accentBg: 'bg-[#6366f1]',
    accentHover: 'hover:bg-[#4f46e5]',
    accentText: 'text-indigo-300',
    activeNav: 'bg-[#282d4a] text-white'
  },
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    rail: 'bg-[#0f0b0d]',
    sidebar: 'bg-[#171114]',
    stage: 'bg-[#1d1519]',
    header: 'bg-[#1d1519]/95',
    input: 'bg-[#281d22]',
    surface: 'bg-[#130e10]',
    accentBg: 'bg-rose-600',
    accentHover: 'hover:bg-rose-500',
    accentText: 'text-rose-300',
    activeNav: 'bg-[#312229] text-white'
  }
};

const THEME_STORAGE_KEY = 'jst_owncord_theme';
const GROUP_COLLAPSE_WINDOW_MS = 5 * 60 * 1000;

function readSavedLastReadMap(uid: string): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(`jst_chat_read_v1_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function readSavedTheme(): OwnCordThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && raw in OWNCORD_THEMES) {
      return raw as OwnCordThemeId;
    }
  } catch {
    // ignore storage failures
  }
  return 'obsidian';
}

function formatMessageTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function formatDayLabel(ms: number): string {
  try {
    const d = new Date(ms);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Hari ini';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Kemarin';
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

function StickerCard({
  badge,
  caption,
  bgFrom,
  bgTo,
  accent,
  compact = false
}: {
  badge: string;
  caption: string;
  bgFrom: string;
  bgTo: string;
  accent: string;
  compact?: boolean;
}) {
  const gradId = useId();
  return (
    <div
      className={`relative overflow-hidden border border-white/10 select-none ${
        compact ? 'rounded-xl h-20 w-full' : 'rounded-2xl w-32 h-24 shadow-md'
      }`}
    >
      <svg
        viewBox="0 0 160 120"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={bgFrom} />
            <stop offset="100%" stopColor={bgTo} />
          </linearGradient>
        </defs>
        <rect width="160" height="120" fill={`url(#${gradId})`} />
        <rect
          x="1"
          y="1"
          width="158"
          height="118"
          rx="14"
          fill="none"
          stroke={accent}
          strokeOpacity="0.28"
          strokeWidth="2"
        />
      </svg>
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-center px-2">
        <span className={compact ? 'text-2xl leading-none' : 'text-4xl leading-none'}>
          {badge}
        </span>
        <span
          className={`mt-1.5 font-extrabold tracking-wide uppercase truncate max-w-full ${
            compact ? 'text-[10px] text-zinc-900' : 'text-[11px] text-zinc-900'
          }`}
        >
          {caption}
        </span>
      </div>
    </div>
  );
}

export default function CommunityHub({ onClose }: CommunityHubProps) {
  const [enteringLoading, setEnteringLoading] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authActionBusy, setAuthActionBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingInfo, setSigningInfo] = useState<{
    packageName: string;
    sha1: string;
    sha256: string;
  } | null>(null);
  const [showSigningInfo, setShowSigningInfo] = useState(false);
  const [copiedFingerprint, setCopiedFingerprint] = useState<'sha1' | 'sha256' | null>(null);

  const [themeId, setThemeId] = useState<OwnCordThemeId>(() => readSavedTheme());
  const theme = OWNCORD_THEMES[themeId];

  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
  const [myBan, setMyBan] = useState<BannedUserRecord | null>(null);
  const [myIpBan, setMyIpBan] = useState<BanSentinelRecord | null>(null);
  const [myEmailBan, setMyEmailBan] = useState<BanSentinelRecord | null>(null);
  const [bannedUsers, setBannedUsers] = useState<BannedUserRecord[]>([]);

  // Team Admins (Administrator JakartaSecTeam), Moderators, Timed Mutes, Custom SVG Badges
  const [teamAdmins, setTeamAdmins] = useState<TeamAdminRecord[]>([]);
  const [moderators, setModerators] = useState<ModeratorRecord[]>([]);
  const [myMute, setMyMute] = useState<MutedUserRecord | null>(null);
  const [allMutedUsers, setAllMutedUsers] = useState<MutedUserRecord[]>([]);
  const [achievementBadges, setAchievementBadges] = useState<AchievementBadgeRecord[]>([]);
  const [userBadgesMap, setUserBadgesMap] = useState<Record<string, string[]>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Music Room live synchronized state
  const [musicRoomState, setMusicRoomState] = useState<MusicRoomStateRecord | null>(null);
  const [musicRoomListeners, setMusicRoomListeners] = useState<MusicRoomListenerRecord[]>([]);

  const [stageView, setStageView] = useState<StageView>('public_chat');
  const [mobilePane, setMobilePane] = useState<'list' | 'stage'>('stage');
  const [rightDrawer, setRightDrawer] = useState<RightDrawerMode>(null);
  const [preselectedFrameId, setPreselectedFrameId] = useState<PaidFrameId | null>(null);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const [profileCache, setProfileCache] = useState<Record<string, PublicProfile>>({});
  const fetchedUidsRef = useRef<Set<string>>(new Set());
  const [inspectedProfile, setInspectedProfile] = useState<PublicProfile | null>(null);

  // Chat streams + Unread notifications
  const [publicMessages, setPublicMessages] = useState<ChatMessageRecord[]>([]);
  const [groupMessages, setGroupMessages] = useState<ChatMessageRecord[]>([]);
  const [unreadGroupWatchMessages, setUnreadGroupWatchMessages] = useState<Record<string, ChatMessageRecord[]>>({});
  const [lastReadByRoom, setLastReadByRoom] = useState<Record<string, number>>({});
  const [draftText, setDraftText] = useState('');
  const [stagedPhotoUrl, setStagedPhotoUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [replyTo, setReplyTo] = useState<{ name: string; snippet: string } | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);
  const sendingMsgRef = useRef(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastExpClientMs, setLastExpClientMs] = useState(0);
  const [expToast, setExpToast] = useState<string | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [watchedEpisodes, setWatchedEpisodes] = useState<WatchedEpisodeRecord[]>([]);
  const watchedEpisodeKeys = useMemo(
    () => new Set(watchedEpisodes.map((w) => w.episodeKey)),
    [watchedEpisodes]
  );

  // Official Channel Informasi
  const [channelPosts, setChannelPosts] = useState<ChannelPostRecord[]>([]);
  const [channelError, setChannelError] = useState<string | null>(null);

  // Groups
  const [groups, setGroups] = useState<ChatGroupRecord[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [activeGroup, setActiveGroup] = useState<ChatGroupRecord | null>(null);
  const [isGroupMember, setIsGroupMember] = useState(false);
  const [activeGroupWatchParty, setActiveGroupWatchParty] = useState<WatchPartyState | null>(null);
  const [leavingGroup, setLeavingGroup] = useState(false);
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Create / Join Group Modal
  const [groupModalMode, setGroupModalMode] = useState<'create' | 'join' | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupVisibility, setNewGroupVisibility] = useState<'public' | 'private'>('public');
  const [newGroupInviteCode, setNewGroupInviteCode] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [joinGroupIdInput, setJoinGroupIdInput] = useState('');
  const [joinInviteInput, setJoinInviteInput] = useState('');
  const [joiningGroup, setJoiningGroup] = useState(false);
  const [copiedGroupId, setCopiedGroupId] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const expToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cycleTheme = () => {
    const idx = OWNCORD_THEME_ORDER.indexOf(themeId);
    const next = OWNCORD_THEME_ORDER[(idx + 1) % OWNCORD_THEME_ORDER.length];
    setThemeId(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  // Dedicated opening loading screen
  useEffect(() => {
    const timer = setTimeout(() => {
      setEnteringLoading(false);
    }, 650);
    return () => clearTimeout(timer);
  }, []);

  // Clear stray timers on unmount
  useEffect(() => {
    return () => {
      if (expToastTimerRef.current) clearTimeout(expToastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Auth listener + real-time ban, IP/Gmail ban, mute & strictly owner-only admin listener
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubBan: (() => void) | null = null;
    let unsubIpBan: (() => void) | null = null;
    let unsubEmailBan: (() => void) | null = null;
    let unsubAdmin: (() => void) | null = null;
    let unsubMyMute: (() => void) | null = null;
    let unmounted = false;
    let authSeq = 0;

    const cleanupUserListeners = () => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubBan) {
        unsubBan();
        unsubBan = null;
      }
      if (unsubIpBan) {
        unsubIpBan();
        unsubIpBan = null;
      }
      if (unsubEmailBan) {
        unsubEmailBan();
        unsubEmailBan = null;
      }
      if (unsubAdmin) {
        unsubAdmin();
        unsubAdmin = null;
      }
      if (unsubMyMute) {
        unsubMyMute();
        unsubMyMute = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      const mySeq = ++authSeq;
      cleanupUserListeners();

      setAuthUser(user);
      if (!user) {
        setMyProfile(null);
        setMyBan(null);
        setMyIpBan(null);
        setMyEmailBan(null);
        setMyMute(null);
        setIsVerifiedAdmin(false);
        setAuthLoading(false);
        return;
      }

      unsubAdmin = subscribeMyAdminStatus(user, (adminFlag) => {
        if (!unmounted && mySeq === authSeq) setIsVerifiedAdmin(adminFlag);
      });

      const isOwner = isVerifiedOwnerDaoUser(user);
      if (!isOwner) {
        unsubBan = subscribeMyBanStatus(user.uid, (ban) => {
          if (!unmounted && mySeq === authSeq) setMyBan(ban);
        });
        unsubMyMute = subscribeMyMuteStatus(user.uid, (mute) => {
          if (!unmounted && mySeq === authSeq) {
            setMyMute(mute);
            setNowMs(Date.now());
          }
        });
        void (async () => {
          const publicIp = await detectCurrentPublicIp();
          if (unmounted || mySeq !== authSeq) return;
          if (isValidIpAddressFormat(publicIp)) {
            const ipKey = normalizeIpDocId(publicIp);
            unsubIpBan = subscribeIpBanStatus(ipKey, (ban) => {
              if (!unmounted && mySeq === authSeq) setMyIpBan(ban);
            });
          }
          if (user.email) {
            const emailKey = await computeEmailBanDocId(user.email);
            if (!unmounted && mySeq === authSeq) {
              unsubEmailBan = subscribeEmailBanStatus(emailKey, (ban) => {
                if (!unmounted && mySeq === authSeq) setMyEmailBan(ban);
              });
            }
          }
        })();
      } else {
        setMyBan(null);
        setMyIpBan(null);
        setMyEmailBan(null);
        setMyMute(null);
      }

      setAuthLoading(true);
      setAuthError(null);
      try {
        const initialProfile = await ensureUserAccountAndProfile(user);
        if (unmounted || mySeq !== authSeq) return;
        setMyProfile(initialProfile);
        fetchedUidsRef.current.add(initialProfile.uid);
        setProfileCache((prev) => ({ ...prev, [initialProfile.uid]: initialProfile }));
        unsubProfile = subscribeMyProfile(user.uid, (live) => {
          if (live && !unmounted && mySeq === authSeq) {
            setMyProfile(live);
            setProfileCache((prev) => ({ ...prev, [live.uid]: live }));
          }
        });
      } catch (err: unknown) {
        if (!unmounted && mySeq === authSeq) {
          setAuthError(formatFriendlyError(err, 'Gagal menyiapkan profil Room Chat.'));
        }
      } finally {
        if (!unmounted && mySeq === authSeq) {
          setAuthLoading(false);
        }
      }
    });

    return () => {
      unmounted = true;
      unsubAuth();
      cleanupUserListeners();
    };
  }, []);

  useEffect(() => {
    tacticalAudio.stop(true);
  }, []);

  // Sync live active session telemetry (IP, Gmail, Username) whenever profile loads or username updates
  useEffect(() => {
    if (!authUser || !myProfile) return;
    void upsertMyActiveSession({
      user: authUser,
      username: myProfile.username,
      displayName: myProfile.displayName
    });
  }, [authUser, myProfile?.uid, myProfile?.username, myProfile?.displayName]);

  const isCurrentlyBanned = Boolean((myBan || myIpBan || myEmailBan) && !isVerifiedAdmin);

  // Derived 3-tier hierarchy sets & verified role flags (Owner Admin > Admin JST > Moderator)
  const teamAdminUids = useMemo(
    () => new Set<string>(teamAdmins.map((t) => t.uid)),
    [teamAdmins]
  );
  const moderatorUids = useMemo(
    () => new Set<string>(moderators.map((m) => m.uid)),
    [moderators]
  );

  const isVerifiedTeamAdmin = Boolean(
    !isVerifiedAdmin && myProfile && teamAdminUids.has(myProfile.uid)
  );
  const isVerifiedModerator = Boolean(
    !isVerifiedAdmin && !isVerifiedTeamAdmin && myProfile && moderatorUids.has(myProfile.uid)
  );
  const isAnyAdmin = isVerifiedAdmin || isVerifiedTeamAdmin;
  const isStaff = isAnyAdmin || isVerifiedModerator;

  // Hard route isolation gate across RBAC tiers
  useEffect(() => {
    if ((stageView === 'moderation' || stageView === 'owner_security') && !isVerifiedAdmin) {
      setStageView('public_chat');
    } else if (stageView === 'team_admin_desk' && !isAnyAdmin) {
      setStageView('public_chat');
    } else if (stageView === 'mod_desk' && !isStaff) {
      setStageView('public_chat');
    }
  }, [stageView, isVerifiedAdmin, isAnyAdmin, isStaff]);

  // Live 1s countdown tick whenever the current user has an active timed mute
  const isMyMuteActive = !isVerifiedAdmin && isMuteActive(myMute, nowMs);
  useEffect(() => {
    if (!myMute || isVerifiedAdmin) return;
    if (!isMuteActive(myMute, Date.now())) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [myMute, isVerifiedAdmin]);

  // Hydrate unread read-watermarks from localStorage for the signed-in user
  useEffect(() => {
    if (!myProfile?.uid) {
      setLastReadByRoom({});
      return;
    }
    setLastReadByRoom(readSavedLastReadMap(myProfile.uid));
  }, [myProfile?.uid]);

  const markRoomRead = (roomKey: string, latestMsgMs = 0) => {
    if (!myProfile?.uid) return;
    const targetTs = Math.max(Date.now(), latestMsgMs);
    setLastReadByRoom((prev) => {
      if ((prev[roomKey] || 0) >= targetTs) return prev;
      const next = { ...prev, [roomKey]: targetTs };
      try {
        window.localStorage.setItem(`jst_chat_read_v1_${myProfile.uid}`, JSON.stringify(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  // Public community registries: team admins, moderators & custom achievement badges
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) {
      setTeamAdmins([]);
      setModerators([]);
      setAchievementBadges([]);
      setUserBadgesMap({});
      return;
    }
    const unsubTeamAdmins = subscribeTeamAdmins(setTeamAdmins);
    const unsubMods = subscribeModerators(setModerators);
    const unsubBadges = subscribeAchievementBadges(setAchievementBadges);
    const unsubUserBadges = subscribeAllUserBadges(setUserBadgesMap);
    return () => {
      unsubTeamAdmins();
      unsubMods();
      unsubBadges();
      unsubUserBadges();
    };
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Owner-ONLY banned users subscription
  useEffect(() => {
    if (!isVerifiedAdmin) {
      setBannedUsers([]);
      return;
    }
    const unsub = subscribeAllBannedUsersAdmin(setBannedUsers);
    return () => unsub();
  }, [isVerifiedAdmin]);

  // Staff-ONLY (Owner, Admin JST, Moderator) muted users directory subscription
  useEffect(() => {
    if (!isStaff || isCurrentlyBanned) {
      setAllMutedUsers([]);
      return;
    }
    const unsub = subscribeAllMutedUsers(setAllMutedUsers);
    return () => unsub();
  }, [isStaff, isCurrentlyBanned]);

  // Ruang Musik live state (always subscribed for sidebar live badge; listeners & <audio> active ONLY when inside music_room)
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) {
      setMusicRoomState(null);
      return;
    }
    const unsub = subscribeMusicRoomState(setMusicRoomState);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned]);

  useEffect(() => {
    if (!myProfile || isCurrentlyBanned || stageView !== 'music_room') {
      setMusicRoomListeners([]);
      return;
    }
    const unsub = subscribeMusicRoomListeners(setMusicRoomListeners);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned, stageView]);

  const mutedUsersMap = useMemo(() => {
    const map: Record<string, MutedUserRecord> = {};
    for (const m of allMutedUsers) {
      map[m.uid] = m;
    }
    return map;
  }, [allMutedUsers]);

  const badgesById = useMemo(() => {
    const map = new Map<string, AchievementBadgeRecord>(achievementBadges.map((b) => [b.id, b]));
    map.set(SYSTEM_VIP_BADGE.id, SYSTEM_VIP_BADGE);
    return map;
  }, [achievementBadges]);

  const getAwardedBadgesForUid = (uid: string): AchievementBadgeRecord[] => {
    const ids = userBadgesMap[uid];
    if (!ids || ids.length === 0) return [];
    const out: AchievementBadgeRecord[] = [];
    for (const id of ids) {
      const found = badgesById.get(id);
      if (found) out.push(found);
    }
    return out;
  };

  // Public messages subscription (max 50)
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) return;
    const unsub = subscribePublicMessages(setPublicMessages);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Watched anime/donghua episodes ledger subscription
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) {
      setWatchedEpisodes([]);
      return;
    }
    const unsub = subscribeWatchedEpisodes(myProfile.uid, setWatchedEpisodes);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Official Information Channel subscription (Owner & Admin JST write, all non-banned members read)
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) {
      setChannelPosts([]);
      setChannelError(null);
      return;
    }
    setChannelError(null);
    const unsub = subscribeChannelPosts(setChannelPosts, setChannelError);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Accessible groups list (Owner Admin fetches ALL public & private groups!)
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) return;
    let active = true;
    setLoadingGroups(true);
    const loader = isVerifiedAdmin
      ? fetchAllGroupsOwnerAdmin(true)
      : fetchAccessibleGroups(myProfile.uid);
    void loader
      .then((list) => {
        if (active) setGroups(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingGroups(false);
      });
    return () => {
      active = false;
    };
  }, [myProfile?.uid, isCurrentlyBanned, isVerifiedAdmin]);

  // Subscribe to inactive group message streams (up to 10) for real-time unread notification badges
  const watchedGroupIdsKey = useMemo(
    () =>
      groups
        .filter((g) => g.id !== activeGroup?.id)
        .slice(0, 10)
        .map((g) => g.id)
        .join(','),
    [groups, activeGroup?.id]
  );

  useEffect(() => {
    if (!myProfile || isCurrentlyBanned || !watchedGroupIdsKey) {
      setUnreadGroupWatchMessages({});
      return;
    }
    const ids = watchedGroupIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((gid) =>
      subscribeGroupMessages(gid, (msgs) => {
        setUnreadGroupWatchMessages((prev) => ({ ...prev, [gid]: msgs }));
      })
    );
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [myProfile?.uid, isCurrentlyBanned, watchedGroupIdsKey]);

  // Mark active visible room as read whenever room or messages change
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) return;
    const stageVisible =
      (typeof window !== 'undefined' && window.innerWidth >= 768) || mobilePane === 'stage';
    if (!stageVisible) return;
    if (stageView === 'public_chat') {
      const latest = publicMessages[publicMessages.length - 1]?.createdAtMs || 0;
      markRoomRead('public', latest);
    } else if (stageView === 'group_chat' && activeGroup && isGroupMember) {
      const latest = groupMessages[groupMessages.length - 1]?.createdAtMs || 0;
      markRoomRead(`group:${activeGroup.id}`, latest);
    }
  }, [
    myProfile?.uid,
    isCurrentlyBanned,
    stageView,
    mobilePane,
    activeGroup?.id,
    isGroupMember,
    publicMessages,
    groupMessages
  ]);

  // Clear composer reply/error/delete confirmation when switching rooms
  useEffect(() => {
    setReplyTo(null);
    setChatError(null);
    setStagedPhotoUrl('');
    setConfirmDeleteMsgId(null);
    setConfirmDeleteGroupId(null);
    setShowStickerTray(false);
    if (stageView !== 'public_chat' && stageView !== 'group_chat') {
      setRightDrawer(null);
    }
  }, [stageView, activeGroup?.id]);

  // Active group metadata & 50-message stream
  useEffect(() => {
    if (!myProfile || !activeGroup || isCurrentlyBanned) {
      setGroupMessages([]);
      setIsGroupMember(false);
      return;
    }

    const currentGroupId = activeGroup.id;
    let cancelled = false;
    setGroupMessages([]);

    const unsubMeta = subscribeGroupMetadata(currentGroupId, (updated) => {
      if (cancelled) return;
      if (!updated) {
        setGroups((prev) => prev.filter((g) => g.id !== currentGroupId));
        setActiveGroup(null);
        setStageView('public_chat');
        return;
      }
      setActiveGroup(updated);
      setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    });

    let unsubMsgs: (() => void) | null = null;
    void checkIsGroupMember(currentGroupId, myProfile.uid)
      .then((member) => {
        if (cancelled) return;
        const allowed = member || isVerifiedAdmin;
        setIsGroupMember(allowed);
        if (allowed) {
          unsubMsgs = subscribeGroupMessages(currentGroupId, setGroupMessages);
        }
      })
      .catch(() => {
        if (!cancelled) setIsGroupMember(isVerifiedAdmin);
      });

    return () => {
      cancelled = true;
      unsubMeta();
      if (unsubMsgs) unsubMsgs();
    };
  }, [myProfile?.uid, activeGroup?.id, isCurrentlyBanned, isVerifiedAdmin]);

  // Active group Watch Party (Nobar) live presence for gating member join visibility
  useEffect(() => {
    if (!activeGroup?.id || !isGroupMember || isCurrentlyBanned) {
      setActiveGroupWatchParty(null);
      return;
    }
    const unsub = subscribeWatchPartyState(activeGroup.id, setActiveGroupWatchParty);
    return () => unsub();
  }, [activeGroup?.id, isGroupMember, isCurrentlyBanned]);

  // Smart auto-scroll when entering a chat room or receiving new messages near bottom
  const prevRoomKeyRef = useRef<string>('');
  useEffect(() => {
    if (stageView !== 'public_chat' && stageView !== 'group_chat') return;
    const roomKey = `${stageView}:${activeGroup?.id || 'public'}`;
    const roomChanged = prevRoomKeyRef.current !== roomKey;
    prevRoomKeyRef.current = roomKey;

    const el = chatScrollRef.current;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (roomChanged || nearBottom) {
      requestAnimationFrame(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: roomChanged ? 'auto' : 'smooth' });
      });
    }
  }, [publicMessages.length, groupMessages.length, stageView, activeGroup?.id]);

  // Hydrate sender profiles for avatars, frames, and names
  useEffect(() => {
    if (!myProfile) return;
    const allMsgs = [...publicMessages, ...groupMessages];
    const missing = new Set<string>();
    for (const m of allMsgs) {
      if (m.senderUid && !fetchedUidsRef.current.has(m.senderUid)) {
        missing.add(m.senderUid);
      }
    }
    if (missing.size === 0) return;

    for (const uid of missing) {
      fetchedUidsRef.current.add(uid);
      void fetchPublicProfile(uid)
        .then((prof) => {
          if (prof) setProfileCache((prev) => ({ ...prev, [uid]: prof }));
        })
        .catch(() => {});
    }
  }, [publicMessages, groupMessages, myProfile?.uid]);

  const activeMessages = stageView === 'group_chat' ? groupMessages : publicMessages;
  const isChatStage = stageView === 'public_chat' || stageView === 'group_chat';

  // Per-channel media items derived from live stream (zero extra Firestore reads)
  const channelMediaItems = useMemo(() => {
    const items: Array<{ id: string; url: string; senderName: string; createdAtMs: number }> = [];
    for (let i = activeMessages.length - 1; i >= 0; i -= 1) {
      const m = activeMessages[i];
      const safe = sanitizeSafeMediaUrl(m.imageUrl, 140000);
      if (safe) {
        const cached = profileCache[m.senderUid];
        items.push({
          id: m.id,
          url: safe,
          senderName: cached?.displayName || cached?.username || m.senderName,
          createdAtMs: m.createdAtMs
        });
      }
    }
    return items;
  }, [activeMessages, profileCache]);

  // Per-channel active participants grouped cleanly (DAO Surgawi / Admin JST / Moderator / Anggota)
  const channelMembers = useMemo(() => {
    const byUid = new Map<
      string,
      {
        uid: string;
        name: string;
        avatarUrl: string;
        frameId: string;
        level: number;
        isDao: boolean;
        isTeamAdmin: boolean;
        isMod: boolean;
        profile?: PublicProfile;
      }
    >();

    if (myProfile) {
      const p = calculateCultivationProgress(myProfile.exp, myProfile.isDaoSovereign);
      const isTa = !myProfile.isDaoSovereign && teamAdminUids.has(myProfile.uid);
      byUid.set(myProfile.uid, {
        uid: myProfile.uid,
        name: myProfile.displayName || myProfile.username,
        avatarUrl: myProfile.avatarUrl || '',
        frameId: myProfile.equippedFrame,
        level: myProfile.isDaoSovereign ? 99999 : p.level,
        isDao: myProfile.isDaoSovereign,
        isTeamAdmin: isTa,
        isMod: !myProfile.isDaoSovereign && !isTa && moderatorUids.has(myProfile.uid),
        profile: myProfile
      });
    }

    for (const m of activeMessages) {
      if (!m.senderUid) continue;
      const cached = profileCache[m.senderUid];
      const isDao = Boolean(cached?.isDaoSovereign || m.isDaoSovereign);
      const isTa = !isDao && teamAdminUids.has(m.senderUid);
      const level = isDao
        ? 99999
        : cached
          ? calculateCultivationProgress(cached.exp, cached.isDaoSovereign).level
          : m.senderLevel;
      byUid.set(m.senderUid, {
        uid: m.senderUid,
        name: cached?.displayName || cached?.username || m.senderName,
        avatarUrl: cached?.avatarUrl || '',
        frameId: cached?.equippedFrame || m.senderFrame,
        level,
        isDao,
        isTeamAdmin: isTa,
        isMod: !isDao && !isTa && moderatorUids.has(m.senderUid),
        profile: cached
      });
    }

    const list = Array.from(byUid.values());
    const admins = list.filter((u) => u.isDao).sort((a, b) => a.name.localeCompare(b.name));
    const teamAdminList = list
      .filter((u) => !u.isDao && u.isTeamAdmin)
      .sort((a, b) => a.name.localeCompare(b.name));
    const mods = list
      .filter((u) => !u.isDao && !u.isTeamAdmin && u.isMod)
      .sort((a, b) => a.name.localeCompare(b.name));
    const members = list
      .filter((u) => !u.isDao && !u.isTeamAdmin && !u.isMod)
      .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
    return { total: list.length, admins, teamAdminList, mods, members };
  }, [activeMessages, myProfile, profileCache, teamAdminUids, moderatorUids]);

  const handleOpenSenderProfile = async (uid: string) => {
    const cached = profileCache[uid];
    if (cached) {
      setInspectedProfile(cached);
      return;
    }
    try {
      const fresh = await fetchPublicProfile(uid);
      if (fresh) {
        setProfileCache((prev) => ({ ...prev, [uid]: fresh }));
        setInspectedProfile(fresh);
      }
    } catch {
      // ignore
    }
  };

  const handleSignIn = async () => {
    setAuthError(null);
    setAuthActionBusy(true);
    try {
      await signInWithGooglePopup();
    } catch (err: unknown) {
      setAuthError(formatFriendlyError(err, 'Gagal masuk dengan Google.'));
    } finally {
      setAuthActionBusy(false);
    }
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isMyMuteActive) return;
    setChatError(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 760, 760, 125000);
      setStagedPhotoUrl(compressed);
      setShowStickerTray(false);
    } catch (err: unknown) {
      setChatError(formatFriendlyError(err, 'Gagal memproses foto.'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const dispatchMessage = async (opts: { text?: string; imageUrl?: string; stickerId?: string }) => {
    if (!myProfile || sendingMsgRef.current) return;
    if (isMyMuteActive) {
      setChatError('Anda sedang di-mute dan belum bisa mengirim pesan.');
      return;
    }
    if (stageView === 'group_chat' && (!activeGroup || !isGroupMember)) {
      setChatError('Tunggu sebentar hingga keanggotaan grup selesai diverifikasi.');
      return;
    }
    const targetGroupId = stageView === 'group_chat' && activeGroup ? activeGroup.id : undefined;
    setChatError(null);
    sendingMsgRef.current = true;
    setSendingMsg(true);
    try {
      const res = await sendChatMessageWithExp({
        profile: myProfile,
        groupId: targetGroupId,
        text: opts.text,
        imageUrl: opts.imageUrl,
        stickerId: opts.stickerId,
        replyTo,
        lastExpClientMs,
        isVerifiedAdmin
      });

      setDraftText('');
      setStagedPhotoUrl('');
      setShowStickerTray(false);
      setReplyTo(null);

      if (res.expAwarded) {
        setLastExpClientMs(res.newExpClientMs);
        if (res.leveledUp) {
          setExpToast(`Naik Lv. ${res.leveledUp.toLevel} · ${res.leveledUp.realmName}`);
        } else {
          setExpToast('+25 EXP');
        }
        if (expToastTimerRef.current) clearTimeout(expToastTimerRef.current);
        expToastTimerRef.current = setTimeout(() => setExpToast(null), 3000);
      }
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: unknown) {
      setChatError(formatFriendlyError(err, 'Gagal mengirim pesan.'));
    } finally {
      sendingMsgRef.current = false;
      setSendingMsg(false);
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (confirmDeleteMsgId !== msgId) {
      setConfirmDeleteMsgId(msgId);
      return;
    }
    setConfirmDeleteMsgId(null);
    setChatError(null);
    try {
      await deleteChatMessage(
        msgId,
        stageView === 'group_chat' ? activeGroup?.id : undefined
      );
    } catch (err: unknown) {
      setChatError(formatFriendlyError(err, 'Gagal menghapus pesan.'));
    }
  };

  const handleSubmitChatForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMyMuteActive) return;
    if (!draftText.trim() && !stagedPhotoUrl) return;
    await dispatchMessage({
      text: draftText,
      imageUrl: stagedPhotoUrl
    });
  };

  const handleSendSticker = async (stickerId: string) => {
    if (isMyMuteActive) return;
    await dispatchMessage({ stickerId });
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile) return;
    setGroupError(null);
    setCreatingGroup(true);
    try {
      const created = await createChatGroup({
        profile: myProfile,
        name: newGroupName,
        description: newGroupDesc,
        visibility: newGroupVisibility,
        inviteCode: newGroupVisibility === 'private' ? newGroupInviteCode : undefined
      });
      setGroups((prev) => [created, ...prev]);
      setActiveGroup(created);
      setIsGroupMember(true);
      markRoomRead(`group:${created.id}`);
      setStageView('group_chat');
      setMobilePane('stage');
      setGroupModalMode(null);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupInviteCode('');
    } catch (err: unknown) {
      setGroupError(formatFriendlyError(err, 'Gagal membuat grup.'));
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleJoinGroup = async (groupId: string, inviteCode?: string) => {
    if (!myProfile) return;
    const trimmedId = groupId.trim();
    if (activeGroup?.id === trimmedId && isGroupMember) {
      markRoomRead(`group:${trimmedId}`);
      setStageView('group_chat');
      setMobilePane('stage');
      return;
    }
    setGroupError(null);
    setJoiningGroup(true);
    try {
      const joined = await joinGroupRoom({
        groupId: trimmedId,
        profile: myProfile,
        inviteCode,
        isOwnerAdmin: isVerifiedAdmin
      });
      setActiveGroup(joined);
      setIsGroupMember(true);
      markRoomRead(`group:${joined.id}`);
      setStageView('group_chat');
      setMobilePane('stage');
      setGroupModalMode(null);
      setJoinGroupIdInput('');
      setJoinInviteInput('');
      setGroups((prev) =>
        prev.some((g) => g.id === joined.id)
          ? prev.map((g) => (g.id === joined.id ? joined : g))
          : [joined, ...prev]
      );
    } catch (err: unknown) {
      const msg = formatFriendlyError(err, 'Gagal bergabung ke grup.');
      setGroupError(msg);
      if (!groupModalMode) {
        setJoinGroupIdInput(trimmedId);
        setJoinInviteInput('');
        setGroupModalMode('join');
      }
    } finally {
      setJoiningGroup(false);
    }
  };

  const handleGroupDeletedLocally = (groupId: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setUnreadGroupWatchMessages((prev) => {
      const copy = { ...prev };
      delete copy[groupId];
      return copy;
    });
    if (activeGroup?.id === groupId) {
      setActiveGroup(null);
      setIsGroupMember(false);
      setStageView('public_chat');
    }
  };

  const handleDeleteGroup = async (grp: ChatGroupRecord) => {
    if (!myProfile || deletingGroupId) return;
    if (confirmDeleteGroupId !== grp.id) {
      setConfirmDeleteGroupId(grp.id);
      return;
    }
    setConfirmDeleteGroupId(null);
    setDeletingGroupId(grp.id);
    setGroupError(null);
    try {
      await deleteChatGroup({
        groupId: grp.id,
        actorUid: myProfile.uid,
        isOwnerAdmin: isVerifiedAdmin,
        isTeamAdmin: isVerifiedTeamAdmin,
        isModerator: isVerifiedModerator
      });
      handleGroupDeletedLocally(grp.id);
    } catch (err: unknown) {
      setGroupError(formatFriendlyError(err, 'Gagal menghapus grup.'));
    } finally {
      setDeletingGroupId(null);
    }
  };

  const handleLeaveActiveGroup = async () => {
    if (!myProfile || !activeGroup || leavingGroup) return;
    if (activeGroup.ownerUid === myProfile.uid) return;
    setLeavingGroup(true);
    setGroupError(null);
    try {
      const leavingId = activeGroup.id;
      await leaveGroupRoom(leavingId, myProfile.uid);
      setGroups((prev) =>
        prev.filter((g) => g.id !== leavingId || g.visibility === 'public')
      );
      setActiveGroup(null);
      setIsGroupMember(false);
      setStageView('public_chat');
    } catch (err: unknown) {
      setGroupError(formatFriendlyError(err, 'Gagal keluar dari grup.'));
    } finally {
      setLeavingGroup(false);
    }
  };

  const handleComicExpGranted = (exp: number) => {
    setExpToast(`+${exp} EXP Selesai Baca`);
    if (expToastTimerRef.current) clearTimeout(expToastTimerRef.current);
    expToastTimerRef.current = setTimeout(() => setExpToast(null), 3500);
  };

  const handleSendTextMessageDirect = async (text: string, groupIdOverride?: string) => {
    if (!myProfile) return;
    const res = await sendChatMessageWithExp({
      profile: myProfile,
      groupId: groupIdOverride,
      text,
      lastExpClientMs,
      isVerifiedAdmin
    });
    if (res.expAwarded) {
      setLastExpClientMs(res.newExpClientMs);
      setExpToast(
        res.leveledUp
          ? `Naik Lv. ${res.leveledUp.toLevel} · ${res.leveledUp.realmName}`
          : '+25 EXP'
      );
      if (expToastTimerRef.current) clearTimeout(expToastTimerRef.current);
      expToastTimerRef.current = setTimeout(() => setExpToast(null), 3000);
    }
  };

  const handleStartReadingPartyInGroup = async (payload: StartReadingPartyPayload) => {
    if (!myProfile || !isStaff) {
      throw new Error('Hanya Moderator atau Admin yang dapat memulai Baca Bareng.');
    }
    let targetGroup = groups.find((g) => g.id === payload.groupId) || null;
    const alreadyMember = await checkIsGroupMember(payload.groupId, myProfile.uid);
    if (!alreadyMember) {
      targetGroup = await joinGroupRoom({
        groupId: payload.groupId,
        profile: myProfile,
        isOwnerAdmin: isVerifiedAdmin
      });
    }
    if (!targetGroup) {
      throw new Error('Grup tujuan Baca Bareng tidak ditemukan.');
    }

    await upsertWatchPartyState({
      groupId: targetGroup.id,
      actor: myProfile,
      seriesSlug: payload.seriesSlug,
      seriesTitle: payload.seriesTitle,
      episodeSlug: payload.chapterSlug,
      episodeTitle: payload.chapterTitle,
      posterUrl: payload.coverUrl,
      streamUrl: 'https://komiku.org/',
      embedUrl: '',
      streamKind: 'iframe',
      serverName: payload.provider,
      resolution: 'Auto',
      isPlaying: true,
      positionSec: 1,
      playbackRate: 1,
      takeOverHost: true,
      actorIsStaff: isStaff
    });

    setActiveGroup(targetGroup);
    setIsGroupMember(true);
    setGroups((prev) =>
      prev.some((g) => g.id === targetGroup!.id)
        ? prev.map((g) => (g.id === targetGroup!.id ? targetGroup! : g))
        : [targetGroup!, ...prev]
    );
    setStageView('group_nobar');
    setMobilePane('stage');
  };

  const openNonChatView = (view: StageView) => {
    if ((view === 'moderation' || view === 'owner_security') && !isVerifiedAdmin) return;
    if (view === 'team_admin_desk' && !isAnyAdmin) return;
    if (view === 'mod_desk' && !isStaff) return;
    setActiveGroup(null);
    setStageView(view);
    setMobilePane('stage');
  };

  const openPublicRoom = (goToStage = true) => {
    setActiveGroup(null);
    setStageView('public_chat');
    if (goToStage) {
      markRoomRead('public', publicMessages[publicMessages.length - 1]?.createdAtMs || 0);
      setMobilePane('stage');
    }
  };

  const renderExitConfirmModal = () =>
    showExitConfirm && onClose ? (
      <div
        className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={() => setShowExitConfirm(false)}
      >
        <div
          className="w-full max-w-sm bg-[#2b2d31] border border-white/10 rounded-2xl p-6 space-y-5 shadow-2xl text-zinc-100 text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-sm font-semibold text-zinc-100 leading-relaxed">
            Apakah anda ingin keluar dari mode chat room?
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setShowExitConfirm(false);
                onClose();
              }}
              className="min-h-[44px] px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setShowExitConfirm(false)}
              className="min-h-[44px] px-4 py-2 bg-[#383a40] hover:bg-[#43464d] border border-white/10 text-zinc-100 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
            >
              No
            </button>
          </div>
        </div>
      </div>
    ) : null;

  // ==================== 1. LOADING SCREEN (OwnCord Dark) ====================
  if (enteringLoading || authLoading) {
    return (
      <div className={`fixed inset-0 z-50 jst-room-surface ${theme.rail} flex flex-col items-center justify-center p-6 text-zinc-100`}>
        <div className="w-full max-w-sm text-center space-y-5">
          <div className={`w-16 h-16 mx-auto rounded-2xl ${theme.accentBg} text-white flex items-center justify-center shadow-lg shadow-black/40`}>
            <MessageCircle className="size-8" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-white">JST Room Chat</h1>
            <p className="text-xs text-zinc-400">
              Menghubungkan saluran diskusi &amp; panggilan suara...
            </p>
          </div>
          <div className="w-44 h-1.5 mx-auto bg-white/10 rounded-full overflow-hidden">
            <div className={`h-full ${theme.accentBg} rounded-full animate-pulse w-2/3 mx-auto`} />
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2A. BANNED USER / IP / GMAIL LOCKOUT (checked before !myProfile) ====================
  const activeHubBan = !isVerifiedAdmin
    ? myBan
      ? {
          title: 'Akun Anda Diblokir dari APK JST',
          desc: 'Akses Anda ke JST-OSINT, Room Chat, dan Marketplace telah dinonaktifkan oleh Owner.',
          reason: myBan.reason
        }
      : myEmailBan
        ? {
            title: 'Alamat Gmail Diblokir dari APK JST',
            desc: 'Akun Gmail Anda diblokir oleh sistem keamanan Owner JST.',
            reason: myEmailBan.reason
          }
        : myIpBan
          ? {
              title: 'Alamat IP Diblokir dari APK JST',
              desc: 'Alamat IP jaringan Anda masuk daftar blokir sistem keamanan Owner JST.',
              reason: myIpBan.reason
            }
          : null
    : null;

  if (authUser && activeHubBan) {
    return (
      <div className={`fixed inset-0 z-50 jst-room-surface ${theme.rail} flex flex-col items-center justify-center p-6 text-zinc-100`}>
        <div className="w-full max-w-md bg-[#2b2d31] border border-rose-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-600/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
            <Ban className="size-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-white">{activeHubBan.title}</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">{activeHubBan.desc}</p>
            <div className="p-3 bg-rose-950/50 border border-rose-500/30 rounded-xl text-xs text-rose-200">
              Alasan: <strong className="text-white">{activeHubBan.reason}</strong>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="flex-1 min-h-[44px] px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors"
            >
              Keluar Akun Google
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[44px] px-4 py-2 bg-[#383a40] hover:bg-[#43464d] border border-white/10 text-zinc-200 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2B. SIGN-IN SCREEN (OwnCord Dark) ====================
  if (!authUser || !myProfile) {
    return (
      <div className={`fixed inset-0 z-50 jst-room-surface ${theme.rail} flex flex-col text-zinc-100`}>
        <header className={`h-14 border-b border-white/[0.07] px-4 sm:px-6 flex items-center justify-between ${theme.sidebar}`}>
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl ${theme.accentBg} text-white flex items-center justify-center`}>
              <MessageCircle className="size-4" />
            </div>
            <span className="font-bold text-sm text-white">JST Room Chat</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="min-h-[40px] px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] rounded-xl text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="size-4" />
              <span>Kembali</span>
            </button>
          )}
        </header>

        {renderExitConfirmModal()}

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#2b2d31] border border-white/[0.08] rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="space-y-2.5 text-center">
              <div className={`w-13 h-13 mx-auto rounded-2xl ${theme.accentBg} text-white flex items-center justify-center shadow-lg shadow-black/30`}>
                <MessageCircle className="size-6" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Masuk ke JST Room Chat</h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Saluran publik &amp; grup privat dengan panggilan suara/video hingga 5 orang, kartu profil, lencana animasi, bingkai avatar, dan Marketplace.
              </p>
            </div>

            {authError && (
              <div className="p-3 border border-rose-500/35 bg-rose-950/40 rounded-xl text-xs text-rose-200 whitespace-pre-line select-text break-words leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={authActionBusy}
              onClick={() => void handleSignIn()}
              className={`w-full min-h-[48px] px-5 py-3 ${theme.accentBg} ${theme.accentHover} disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2.5 transition-colors cursor-pointer shadow-lg shadow-black/25`}
            >
              <LogIn className="size-4" />
              <span>{authActionBusy ? 'Membuka Google Sign-In...' : 'Masuk dengan Google'}</span>
            </button>

            {isNativeAndroidApp() && (
              <div className="pt-1 space-y-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    const next = !showSigningInfo;
                    setShowSigningInfo(next);
                    if (next && !signingInfo) {
                      const info = await getNativeAndroidSigningInfo();
                      if (info) setSigningInfo(info);
                    }
                  }}
                  className="w-full min-h-[38px] text-xs font-medium text-zinc-400 hover:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <KeyRound className="size-3.5" />
                  <span>{showSigningInfo ? 'Sembunyikan SHA-1 APK' : 'Lihat SHA-1 APK'}</span>
                </button>

                {showSigningInfo && (
                  <div className="p-3 rounded-xl bg-[#1e1f22] border border-white/[0.08] space-y-2 text-[11px] text-zinc-300">
                    <div>
                      <span className="text-zinc-500">Package: </span>
                      <span className="font-mono text-zinc-200 select-all">
                        {signingInfo?.packageName || 'com.jstosint.app'}
                      </span>
                    </div>
                    {signingInfo?.sha1 ? (
                      <>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-500 font-semibold">SHA-1</span>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(signingInfo.sha1);
                                setCopiedFingerprint('sha1');
                                setTimeout(() => setCopiedFingerprint(null), 1800);
                              }}
                              className="text-indigo-300 hover:text-white flex items-center gap-1 cursor-pointer"
                            >
                              {copiedFingerprint === 'sha1' ? (
                                <Check className="size-3 text-emerald-400" />
                              ) : (
                                <Copy className="size-3" />
                              )}
                              <span>{copiedFingerprint === 'sha1' ? 'Tersalin' : 'Salin'}</span>
                            </button>
                          </div>
                          <div className="font-mono text-[10px] break-all select-all text-zinc-100 bg-black/30 rounded-lg p-2">
                            {signingInfo.sha1}
                          </div>
                        </div>
                        {signingInfo.sha256 && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-zinc-500 font-semibold">SHA-256</span>
                              <button
                                type="button"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(signingInfo.sha256);
                                  setCopiedFingerprint('sha256');
                                  setTimeout(() => setCopiedFingerprint(null), 1800);
                                }}
                                className="text-indigo-300 hover:text-white flex items-center gap-1 cursor-pointer"
                              >
                                {copiedFingerprint === 'sha256' ? (
                                  <Check className="size-3 text-emerald-400" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                                <span>{copiedFingerprint === 'sha256' ? 'Tersalin' : 'Salin'}</span>
                              </button>
                            </div>
                            <div className="font-mono text-[10px] break-all select-all text-zinc-100 bg-black/30 rounded-lg p-2">
                              {signingInfo.sha256}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-zinc-500">
                        SHA-1 tidak terbaca dari perangkat. Kamu juga bisa melihatnya di GitHub Actions → Summary / step Print APK Signing SHA-1.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== 3. OWNCORD ANDROID + DESKTOP WORKSPACE ====================
  const bannedUidSet = new Set<string>(bannedUsers.map((b) => b.uid));
  const myProgress = calculateCultivationProgress(myProfile.exp, myProfile.isDaoSovereign);
  const filteredGroups = groups.filter((g) => {
    if (!groupSearch.trim()) return true;
    return g.name.toLowerCase().includes(groupSearch.trim().toLowerCase());
  });

  const activeMuteForInspected = inspectedProfile
    ? isMuteActive(mutedUsersMap[inspectedProfile.uid], nowMs)
      ? mutedUsersMap[inspectedProfile.uid]
      : null
    : null;

  const inspectedIsTeamAdmin = Boolean(
    inspectedProfile &&
      !inspectedProfile.isDaoSovereign &&
      teamAdminUids.has(inspectedProfile.uid)
  );
  const inspectedIsMod = Boolean(
    inspectedProfile &&
      !inspectedProfile.isDaoSovereign &&
      !inspectedIsTeamAdmin &&
      moderatorUids.has(inspectedProfile.uid)
  );

  // Unread notifications per room (cleared when viewing)
  const publicUnreadCount = !myProfile
    ? 0
    : publicMessages.filter(
        (m) => m.senderUid !== myProfile.uid && m.createdAtMs > (lastReadByRoom['public'] || 0)
      ).length;

  const groupUnreadById: Record<string, number> = {};
  let totalGroupUnread = 0;
  for (const grp of groups) {
    const msgs =
      activeGroup?.id === grp.id ? groupMessages : unreadGroupWatchMessages[grp.id] || [];
    const seenAt = lastReadByRoom[`group:${grp.id}`] || 0;
    const count = msgs.filter((m) => m.senderUid !== myProfile.uid && m.createdAtMs > seenAt).length;
    if (count > 0) {
      groupUnreadById[grp.id] = count;
      totalGroupUnread += count;
    }
  }
  const totalUnreadChats = publicUnreadCount + totalGroupUnread;

  const canDeleteChatGroup = (grp: ChatGroupRecord): boolean =>
    isVerifiedAdmin ||
    grp.ownerUid === myProfile.uid ||
    ((isVerifiedTeamAdmin || isVerifiedModerator) && grp.visibility === 'public');

  const stageTitle =
    stageView === 'public_chat'
      ? 'ruang-publik'
      : stageView === 'music_room'
        ? 'Ruang Musik JST'
        : stageView === 'channels'
          ? 'Channel Informasi'
          : stageView === 'group_chat'
            ? activeGroup?.name || 'obrolan-grup'
            : stageView === 'group_call'
              ? `Suara · ${activeGroup?.name || 'Grup'}`
              : stageView === 'group_nobar'
                ? `Baca Bareng · ${activeGroup?.name || 'Grup'}`
                : stageView === 'anime'
                  ? 'JST Readers'
                  : stageView === 'profile'
                    ? 'Profil & Peringkat'
                    : stageView === 'marketplace'
                      ? 'Marketplace JST'
                      : stageView === 'mod_desk'
                        ? 'Panel Moderator'
                        : stageView === 'team_admin_desk'
                          ? 'Panel Admin JST'
                          : stageView === 'moderation'
                            ? 'Panel Owner Admin'
                            : stageView === 'owner_security'
                              ? 'Brankas IP & Gmail'
                              : 'Toko Bingkai (QRIS)';

  // Show Android bottom tab bar when browsing the dual-column list OR on non-chat views (hidden during active chat/call/nobar/comics for full immersion)
  const showMobileBottomBar =
    stageView !== 'anime' &&
    (mobilePane === 'list' ||
      (stageView !== 'public_chat' &&
        stageView !== 'group_chat' &&
        stageView !== 'group_call' &&
        stageView !== 'group_nobar'));

  const renderServerRailItems = (isMobileRail: boolean) => {
    const iconBox = isMobileRail ? 'w-11 h-11' : 'w-12 h-12';
    return (
      <>
        {/* JST Public Room Home */}
        <div className="relative flex items-center justify-center w-full group/rail">
          <span
            className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${
              stageView === 'public_chat' && !activeGroup
                ? 'h-8 opacity-100'
                : 'h-2 opacity-0 group-hover/rail:h-5 group-hover/rail:opacity-100'
            }`}
          />
          <button
            type="button"
            onClick={() => openPublicRoom(!isMobileRail)}
            title="Ruang Diskusi Publik JST"
            className={`relative ${iconBox} flex items-center justify-center transition-all cursor-pointer shrink-0 ${
              stageView === 'public_chat' && !activeGroup
                ? `${theme.accentBg} text-white rounded-2xl shadow-md`
                : 'bg-[#313338] text-zinc-200 rounded-full hover:rounded-2xl hover:bg-[#5865f2] hover:text-white'
            }`}
          >
            <MessageCircle className="size-5" />
            {publicUnreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 border-2 border-[#1e1f22] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {publicUnreadCount > 99 ? '99+' : publicUnreadCount}
              </span>
            )}
          </button>
        </div>

        <div className="w-8 h-[2px] rounded-full bg-white/10 my-0.5 shrink-0" />

        {/* Group Icons */}
        <div className="flex-1 flex flex-col items-center gap-2 overflow-y-auto oc-scrollbar w-full">
          {groups.map((grp) => {
            const isSelected = activeGroup?.id === grp.id;
            const initial = grp.name.trim().slice(0, 2).toUpperCase() || 'GR';
            const liveCallCount = countLiveCallParticipants(grp);
            const grpUnread = groupUnreadById[grp.id] || 0;
            return (
              <div key={grp.id} className="relative flex items-center justify-center w-full group/rail">
                <span
                  className={`absolute left-0 w-1 rounded-r-full bg-white transition-all ${
                    isSelected
                      ? 'h-8 opacity-100'
                      : 'h-2 opacity-0 group-hover/rail:h-5 group-hover/rail:opacity-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => void handleJoinGroup(grp.id)}
                  title={grp.name}
                  className={`relative ${iconBox} text-xs font-bold flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? `${theme.accentBg} text-white rounded-2xl shadow-md`
                      : 'bg-[#313338] text-zinc-300 rounded-full hover:rounded-2xl hover:bg-[#404249] hover:text-white'
                  }`}
                >
                  <span>{initial}</span>
                  {grpUnread > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 border-2 border-[#1e1f22] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {grpUnread > 99 ? '99+' : grpUnread}
                    </span>
                  )}
                  {liveCallCount > 0 && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[#1e1f22]"
                      title={`Panggilan aktif (${liveCallCount}/${MAX_GROUP_CALL_PARTICIPANTS})`}
                    />
                  )}
                  {grp.visibility === 'private' && liveCallCount === 0 && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#1e1f22] text-amber-400 flex items-center justify-center">
                      <Lock className="size-2.5" />
                    </span>
                  )}
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setGroupError(null);
              setGroupModalMode('create');
            }}
            title="Buat Grup Baru"
            className={`${iconBox} rounded-full hover:rounded-2xl bg-[#313338] hover:bg-emerald-600 text-emerald-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-all`}
          >
            <Plus className="size-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setGroupError(null);
              setGroupModalMode('join');
            }}
            title="Gabung Grup via ID"
            className={`${iconBox} rounded-full hover:rounded-2xl bg-[#313338] hover:bg-white/15 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-all`}
          >
            <KeyRound className="size-4" />
          </button>
        </div>

        {/* Bottom Rail Shortcuts (Desktop shows full shortcuts; mobile rail stays focused + theme toggle since bottom tab bar holds main tabs) */}
        <div className="w-8 h-[2px] rounded-full bg-white/10 my-0.5 shrink-0" />

        {isMobileRail ? (
          <>
            {isVerifiedAdmin && (
              <button
                type="button"
                onClick={() => openNonChatView('owner_security')}
                title="Brankas IP & Gmail (Khusus Owner)"
                className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                  stageView === 'owner_security'
                    ? 'bg-rose-600 text-white rounded-2xl'
                    : 'bg-rose-950/70 text-rose-400 border border-rose-500/40 hover:bg-rose-600 hover:text-white'
                }`}
              >
                <Lock className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={cycleTheme}
              title={`Tema: ${theme.label}`}
              className="w-11 h-11 rounded-full bg-[#313338] hover:bg-white/15 text-zinc-300 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <Palette className="size-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => openNonChatView('music_room')}
              title="Ruang Musik JST"
              className={`relative w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'music_room'
                  ? 'bg-emerald-600 text-white rounded-2xl'
                  : 'bg-[#313338] text-emerald-400 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <Music2 className="size-4" />
              {musicRoomState?.isPlaying && (
                <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#1e1f22] animate-pulse" />
              )}
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('channels')}
              title="Channel Informasi Resmi"
              className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'channels'
                  ? `${theme.accentBg} text-white rounded-2xl`
                  : 'bg-[#313338] text-amber-300 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <Megaphone className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('anime')}
              title="JST Readers · Baca Manhwa, Manhua, Manga (+100 EXP)"
              className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'anime'
                  ? `${theme.accentBg} text-white rounded-2xl`
                  : 'bg-[#313338] text-teal-300 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <BookOpen className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('marketplace')}
              title="Marketplace Online JST"
              className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'marketplace'
                  ? `${theme.accentBg} text-white rounded-2xl`
                  : 'bg-[#313338] text-zinc-300 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <Store className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('store')}
              title="Toko Bingkai & VIP (QRIS)"
              className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'store'
                  ? `${theme.accentBg} text-white rounded-2xl`
                  : 'bg-[#313338] text-zinc-300 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <Sparkles className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('profile')}
              title="Kartu Profil & Peringkat"
              className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                stageView === 'profile'
                  ? `${theme.accentBg} text-white rounded-2xl`
                  : 'bg-[#313338] text-zinc-300 hover:bg-[#404249] hover:text-white'
              }`}
            >
              <UserCircle2 className="size-5" />
            </button>

            {isVerifiedTeamAdmin && (
              <button
                type="button"
                onClick={() => openNonChatView('team_admin_desk')}
                title="Panel Administrator JakartaSecTeam"
                className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                  stageView === 'team_admin_desk'
                    ? 'bg-sky-600 text-white rounded-2xl'
                    : 'bg-sky-950/70 text-sky-400 border border-sky-500/35 hover:bg-sky-600 hover:text-white'
                }`}
              >
                <ShieldCheck className="size-4" />
              </button>
            )}

            {isVerifiedModerator && (
              <button
                type="button"
                onClick={() => openNonChatView('mod_desk')}
                title="Panel Moderator"
                className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                  stageView === 'mod_desk'
                    ? 'bg-emerald-600 text-white rounded-2xl'
                    : 'bg-emerald-950/70 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-600 hover:text-white'
                }`}
              >
                <Shield className="size-4" />
              </button>
            )}

            {isVerifiedAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openNonChatView('moderation')}
                  title="Panel Owner Admin"
                  className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                    stageView === 'moderation'
                      ? 'bg-amber-500 text-zinc-950 rounded-2xl'
                      : 'bg-amber-950/60 text-amber-400 border border-amber-500/35 hover:bg-amber-500 hover:text-zinc-950'
                  }`}
                >
                  <ShieldAlert className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openNonChatView('owner_security')}
                  title="Brankas Keamanan IP & Gmail (Khusus Owner)"
                  className={`w-11 h-11 rounded-full hover:rounded-2xl flex items-center justify-center cursor-pointer transition-all shrink-0 ${
                    stageView === 'owner_security'
                      ? 'bg-rose-600 text-white rounded-2xl'
                      : 'bg-rose-950/70 text-rose-400 border border-rose-500/40 hover:bg-rose-600 hover:text-white'
                  }`}
                >
                  <Lock className="size-4" />
                </button>
              </>
            )}

            {onClose && (
              <button
                type="button"
                onClick={() => setShowExitConfirm(true)}
                title="Kembali ke JST-OSINT"
                className="w-11 h-11 rounded-full hover:rounded-2xl bg-[#313338] hover:bg-rose-600 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0 transition-all"
              >
                <ArrowLeft className="size-4" />
              </button>
            )}
          </>
        )}
      </>
    );
  };

  const renderChannelListContent = () => (
    <>
      {/* Top Brand Bar */}
      <div className="h-13 px-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold text-sm text-white truncate tracking-tight">
            {activeGroup && isGroupMember ? activeGroup.name : 'JST Room Chat'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={cycleTheme}
            title={`Ganti tema gelap (aktif: ${theme.label})`}
            className="hidden md:flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors"
          >
            <Palette className="size-3.5" />
            <span>{theme.label}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="md:hidden min-h-[36px] px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-rose-600/80 text-zinc-200 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Channels & Groups */}
      <div className="flex-1 overflow-y-auto oc-scrollbar p-2.5 space-y-4">
        {activeGroup && isGroupMember ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => openPublicRoom(false)}
              className="text-xs font-medium text-zinc-400 hover:text-white flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.05] cursor-pointer transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>Semua Saluran</span>
            </button>

            <div className={`${theme.surface} border border-white/[0.06] rounded-xl p-3 space-y-2`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs text-white truncate">{activeGroup.name}</span>
                {activeGroup.visibility === 'private' ? (
                  <Lock className="size-3.5 text-amber-400 shrink-0" />
                ) : (
                  <Globe className="size-3.5 text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed">
                {activeGroup.description || 'Grup diskusi & panggilan suara/video'}
              </p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(activeGroup.id);
                  setCopiedGroupId(true);
                  if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                  copyTimerRef.current = setTimeout(() => setCopiedGroupId(false), 2000);
                }}
                className="w-full min-h-[34px] px-2.5 py-1 bg-white/[0.04] border border-white/[0.07] hover:bg-white/[0.09] rounded-lg text-[11px] font-mono text-zinc-300 flex items-center justify-between cursor-pointer transition-colors"
              >
                <span className="truncate">ID: {activeGroup.id}</span>
                {copiedGroupId ? (
                  <Check className="size-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="size-3.5 text-zinc-400 shrink-0" />
                )}
              </button>
            </div>

            <div className="space-y-0.5">
              <div className="px-2 pt-1 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Saluran Grup
              </div>
              <button
                type="button"
                onClick={() => {
                  setStageView('group_chat');
                  setMobilePane('stage');
                }}
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'group_chat'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <Hash className="size-4 text-zinc-400 shrink-0" />
                <span className="truncate">obrolan-grup</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStageView('group_call');
                  setMobilePane('stage');
                }}
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  stageView === 'group_call'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Volume2 className="size-4 text-emerald-400 shrink-0" />
                  <span className="truncate">suara-video</span>
                </span>
                <span className="text-[11px] tabular-nums text-zinc-400">
                  {countLiveCallParticipants(activeGroup)}/{MAX_GROUP_CALL_PARTICIPANTS}
                </span>
              </button>
              {(isStaff || Boolean(activeGroupWatchParty)) && (
                <button
                  type="button"
                  onClick={() => {
                    setStageView('group_nobar');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    stageView === 'group_nobar'
                      ? theme.activeNav
                      : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <BookOpen className="size-4 text-teal-400 shrink-0" />
                    <span className="truncate">
                      {activeGroupWatchParty && !isStaff ? 'Ikut Baca' : 'baca-bareng'}
                    </span>
                  </span>
                  {activeGroupWatchParty ? (
                    <span className="text-[10px] font-bold text-emerald-400">● LIVE</span>
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-300">+100</span>
                  )}
                </button>
              )}

              {activeGroup.ownerUid !== myProfile.uid && (
                <button
                  type="button"
                  disabled={leavingGroup}
                  onClick={() => void handleLeaveActiveGroup()}
                  className="w-full min-h-[38px] mt-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-300 hover:bg-rose-500/15 border border-rose-500/20 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <LogOut className="size-3.5 shrink-0" />
                  <span>{leavingGroup ? 'Keluar...' : 'Keluar dari Grup'}</span>
                </button>
              )}

              {canDeleteChatGroup(activeGroup) && (
                <button
                  type="button"
                  disabled={deletingGroupId === activeGroup.id}
                  onClick={() => void handleDeleteGroup(activeGroup)}
                  onBlur={() => setConfirmDeleteGroupId(null)}
                  className={`w-full min-h-[38px] mt-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                    confirmDeleteGroupId === activeGroup.id
                      ? 'bg-rose-600 text-white border border-rose-500'
                      : 'text-rose-300 hover:bg-rose-500/15 border border-rose-500/25'
                  }`}
                >
                  <Trash2 className="size-3.5 shrink-0" />
                  <span>
                    {deletingGroupId === activeGroup.id
                      ? 'Menghapus Grup...'
                      : confirmDeleteGroupId === activeGroup.id
                        ? 'Konfirmasi Hapus Grup?'
                        : 'Hapus Grup Ini'}
                  </span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Search & Quick Group Actions */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="size-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  placeholder="Cari saluran atau grup..."
                  className={`w-full min-h-[38px] pl-8 pr-3 ${theme.surface} border border-white/[0.06] rounded-lg text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/20`}
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setGroupError(null);
                    setGroupModalMode('create');
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="size-3.5 text-emerald-400" />
                  <span>Buat Grup</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupError(null);
                    setGroupModalMode('join');
                  }}
                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <KeyRound className="size-3.5 text-zinc-400" />
                  <span>Gabung ID</span>
                </button>
              </div>
            </div>

            {/* Public Channels */}
            <div className="space-y-0.5">
              <div className="px-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Saluran Utama
              </div>
              <button
                type="button"
                onClick={() => openPublicRoom(true)}
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  stageView === 'public_chat' && !activeGroup
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Hash className="size-4 text-zinc-400 shrink-0" />
                  <span>ruang-publik</span>
                </span>
                {publicUnreadCount > 0 ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums shrink-0">
                    <Bell className="size-2.5" />
                    <span>{publicUnreadCount > 99 ? '99+' : publicUnreadCount}</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-zinc-500 tabular-nums">
                    {publicMessages.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openNonChatView('music_room')}
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  stageView === 'music_room'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Music2 className="size-4 text-emerald-400 shrink-0" />
                  <span>ruang-musik</span>
                </span>
                {musicRoomState?.isPlaying ? (
                  <span className="text-[10px] font-bold text-emerald-400 animate-pulse shrink-0">
                    ● LIVE
                  </span>
                ) : (
                  <span className="text-[10px] text-zinc-500 shrink-0">Lirik</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => openNonChatView('channels')}
                className={`w-full min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  stageView === 'channels'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Megaphone className="size-4 text-amber-400 shrink-0" />
                  <span>channel-informasi</span>
                </span>
                <span className="text-[11px] text-zinc-500 tabular-nums">
                  {channelPosts.length}
                </span>
              </button>
            </div>

            {/* Groups Directory */}
            <div className="space-y-0.5">
              <div className="px-2 pb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <span>Grup ({filteredGroups.length})</span>
                {loadingGroups && <span className="text-[10px] font-normal lowercase">memuat...</span>}
              </div>
              {filteredGroups.length === 0 ? (
                <p className="px-2.5 py-3 text-xs text-zinc-500">
                  {groupSearch.trim()
                    ? 'Tidak ada grup yang cocok.'
                    : 'Belum ada grup. Buat grup publik atau privat pertamamu.'}
                </p>
              ) : (
                filteredGroups.map((grp) => {
                  const liveCount = countLiveCallParticipants(grp);
                  const grpUnread = groupUnreadById[grp.id] || 0;
                  const canDel = canDeleteChatGroup(grp);
                  return (
                    <div
                      key={grp.id}
                      className="flex items-center gap-1 rounded-lg hover:bg-white/[0.05] transition-colors pr-1"
                    >
                      <button
                        type="button"
                        onClick={() => void handleJoinGroup(grp.id)}
                        className="flex-1 min-w-0 min-h-[44px] px-2.5 py-2 text-left flex items-center justify-between gap-2 text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {grp.visibility === 'private' ? (
                            <Lock className="size-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <Hash className="size-4 text-zinc-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">
                              {grp.name}
                            </div>
                            {grp.description && (
                              <div className="text-[11px] text-zinc-500 truncate">
                                {grp.description}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {grpUnread > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                              <Bell className="size-2.5" />
                              <span>{grpUnread > 99 ? '99+' : grpUnread}</span>
                            </span>
                          )}
                          {liveCount > 0 && (
                            <span className="flex items-center gap-1 text-[11px] text-emerald-400 tabular-nums">
                              <Volume2 className="size-3.5" />
                              {liveCount}
                            </span>
                          )}
                        </div>
                      </button>
                      {canDel && (
                        <button
                          type="button"
                          disabled={deletingGroupId === grp.id}
                          onClick={() => void handleDeleteGroup(grp)}
                          onBlur={() => setConfirmDeleteGroupId(null)}
                          title={
                            confirmDeleteGroupId === grp.id
                              ? 'Klik lagi untuk hapus permanen'
                              : 'Hapus grup'
                          }
                          className={`min-h-[30px] px-1.5 rounded-md text-[10px] font-bold flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                            confirmDeleteGroupId === grp.id
                              ? 'bg-rose-600 text-white'
                              : 'text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15'
                          }`}
                        >
                          {confirmDeleteGroupId === grp.id ? (
                            <span>Hapus?</span>
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick Workspace Menu (Desktop convenience; strictly gated for Mod/Admin JST/Owner) */}
            <div className="hidden md:block space-y-0.5 pt-1 border-t border-white/[0.06]">
              <div className="px-2 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Fitur Komunitas
              </div>
              <button
                type="button"
                onClick={() => openNonChatView('music_room')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  stageView === 'music_room'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Music2 className="size-4 text-emerald-400 shrink-0" />
                  <span>Ruang Musik</span>
                </span>
                {musicRoomState?.isPlaying && (
                  <span className="text-[10px] font-bold text-emerald-400">LIVE</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => openNonChatView('channels')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'channels'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <Megaphone className="size-4 text-amber-400 shrink-0" />
                <span>Channel Informasi</span>
              </button>
              <button
                type="button"
                onClick={() => openNonChatView('anime')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'anime'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <BookOpen className="size-4 text-teal-400 shrink-0" />
                <span>JST Readers (Komik)</span>
              </button>
              <button
                type="button"
                onClick={() => openNonChatView('marketplace')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'marketplace'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <Store className="size-4 shrink-0" />
                <span>Marketplace Online</span>
              </button>
              <button
                type="button"
                onClick={() => openNonChatView('store')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'store'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <Sparkles className="size-4 shrink-0" />
                <span>Toko Bingkai &amp; VIP</span>
              </button>
              <button
                type="button"
                onClick={() => openNonChatView('profile')}
                className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                  stageView === 'profile'
                    ? theme.activeNav
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                }`}
              >
                <UserCircle2 className="size-4 shrink-0" />
                <span>Profil &amp; Peringkat</span>
              </button>

              {isVerifiedTeamAdmin && (
                <button
                  type="button"
                  onClick={() => openNonChatView('team_admin_desk')}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                    stageView === 'team_admin_desk'
                      ? 'bg-sky-600/25 text-sky-200 border border-sky-500/35'
                      : 'text-sky-400 hover:bg-sky-500/10'
                  }`}
                >
                  <ShieldCheck className="size-4 shrink-0" />
                  <span>Panel Admin JST</span>
                </button>
              )}

              {isVerifiedModerator && (
                <button
                  type="button"
                  onClick={() => openNonChatView('mod_desk')}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                    stageView === 'mod_desk'
                      ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/30'
                      : 'text-emerald-400 hover:bg-emerald-500/10'
                  }`}
                >
                  <Shield className="size-4 shrink-0" />
                  <span>Panel Moderator</span>
                </button>
              )}

              {isVerifiedAdmin && (
                <button
                  type="button"
                  onClick={() => openNonChatView('moderation')}
                  className={`w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                    stageView === 'moderation'
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                      : 'text-amber-400 hover:bg-amber-500/10'
                  }`}
                >
                  <ShieldAlert className="size-4 shrink-0" />
                  <span>Panel Owner Admin</span>
                </button>
              )}
            </div>

            {isVerifiedAdmin && (
              <div className="space-y-0.5 pt-1 border-t border-rose-500/20">
                <div className="px-2 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-rose-400/90">
                  Khusus Owner (Rahasia)
                </div>
                <button
                  type="button"
                  onClick={() => openNonChatView('owner_security')}
                  className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                    stageView === 'owner_security'
                      ? 'bg-rose-600/25 text-rose-200 border border-rose-500/40'
                      : 'text-rose-400 hover:bg-rose-500/15'
                  }`}
                >
                  <Lock className="size-4 shrink-0" />
                  <span>Brankas IP &amp; Gmail</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned User Mini-Bar (OwnCord / Discord Classic) */}
      <div className={`${theme.surface} border-t border-white/[0.06] px-2.5 py-2 flex items-center justify-between gap-2 shrink-0 ${showMobileBottomBar ? 'mb-14 md:mb-0' : ''}`}>
        <button
          type="button"
          onClick={() => openNonChatView('profile')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg p-1 hover:bg-white/[0.05] cursor-pointer transition-colors"
        >
          <LuxuryAvatarFrame
            avatarUrl={myProfile.avatarUrl}
            username={myProfile.displayName || myProfile.username}
            frameId={myProfile.equippedFrame}
            size="xs"
            isDaoSovereign={myProfile.isDaoSovereign}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate flex items-center gap-1">
              <span className="truncate">{myProfile.displayName || myProfile.username}</span>
              {isVerifiedAdmin && <Crown className="size-3 text-amber-400 shrink-0" />}
              {isVerifiedTeamAdmin && <ShieldCheck className="size-3 text-sky-400 shrink-0" />}
              {isVerifiedModerator && <Shield className="size-3 text-emerald-400 shrink-0" />}
            </div>
            <div className="text-[10px] text-zinc-400 truncate tabular-nums">
              {isMyMuteActive
                ? 'Di-mute sementara'
                : `Lv. ${myProfile.isDaoSovereign ? 99999 : myProgress.level} · ${myProgress.realmName}`}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => void signOutAccount()}
          title="Keluar Akun Google"
          className="w-8 h-8 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-white/[0.06] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </>
  );

  const renderMessageStream = () => {
    if (activeMessages.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center py-16 text-center px-6">
          <div className={`w-14 h-14 rounded-2xl ${theme.surface} border border-white/[0.07] text-zinc-300 flex items-center justify-center mb-4`}>
            <Hash className="size-7" />
          </div>
          <p className="text-base font-bold text-white">
            Selamat datang di #{stageView === 'group_chat' ? activeGroup?.name || 'obrolan-grup' : 'ruang-publik'}
          </p>
          <p className="text-xs text-zinc-400 mt-1.5 max-w-xs leading-relaxed">
            Belum ada pesan di saluran ini. Kirim teks, foto, atau stiker untuk mulai diskusi dan raih +25 EXP kultivasi.
          </p>
        </div>
      );
    }

    return (
      <div className="py-3">
        {/* Channel intro header */}
        <div className="px-4 pb-4 mb-2 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 text-white font-bold text-base">
            <Hash className="size-5 text-zinc-400" />
            <span className="truncate">
              {stageView === 'group_chat' ? activeGroup?.name || 'obrolan-grup' : 'ruang-publik'}
            </span>
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            {stageView === 'group_chat'
              ? activeGroup?.description || `Menampilkan hingga ${MAX_CHAT_VISIBLE_LIMIT} pesan terbaru grup.`
              : `Saluran diskusi terbuka JST · menampilkan hingga ${MAX_CHAT_VISIBLE_LIMIT} pesan terbaru.`}
          </p>
        </div>

        {activeMessages.map((msg, idx) => {
          const prev = idx > 0 ? activeMessages[idx - 1] : null;
          const prevDay = prev ? new Date(prev.createdAtMs).toDateString() : null;
          const currDay = new Date(msg.createdAtMs).toDateString();
          const showDayDivider = !prev || prevDay !== currDay;

          const isGrouped =
            Boolean(prev) &&
            !showDayDivider &&
            !msg.replyToName &&
            prev!.senderUid === msg.senderUid &&
            Math.abs(msg.createdAtMs - prev!.createdAtMs) <= GROUP_COLLAPSE_WINDOW_MS;

          const cachedSender = profileCache[msg.senderUid];
          const isMine = msg.senderUid === myProfile.uid;
          const canDelete =
            isMine ||
            isVerifiedAdmin ||
            (stageView === 'group_chat' && activeGroup?.ownerUid === myProfile.uid);
          const isSenderDao = Boolean(cachedSender?.isDaoSovereign || msg.isDaoSovereign);
          const isSenderTeamAdmin = !isSenderDao && teamAdminUids.has(msg.senderUid);
          const isSenderMod = !isSenderDao && !isSenderTeamAdmin && moderatorUids.has(msg.senderUid);
          const effectiveLevel = isSenderDao ? 99999 : msg.senderLevel;
          const realmInfo = getRealmForLevel(effectiveLevel, isSenderDao);
          const activeFrame = cachedSender?.equippedFrame || msg.senderFrame;
          const activeAvatar = cachedSender?.avatarUrl || '';
          const activeName = cachedSender?.displayName || cachedSender?.username || msg.senderName;
          const safePhoto = sanitizeSafeMediaUrl(msg.imageUrl, 140000);
          const sticker = msg.stickerId ? getStickerById(msg.stickerId) : undefined;
          const isPureSticker = msg.messageType === 'sticker' && Boolean(sticker) && !msg.text;
          const senderCustomBadges = getAwardedBadgesForUid(msg.senderUid);
          const visibleCustomBadges = senderCustomBadges.slice(0, 2);
          const extraBadgeCount = Math.max(0, senderCustomBadges.length - visibleCustomBadges.length);
          const senderIsMuted = isStaff && isMuteActive(mutedUsersMap[msg.senderUid], nowMs);

          const nameColorClass = isSenderDao
            ? 'text-amber-400'
            : isSenderTeamAdmin
              ? 'text-sky-400'
              : isSenderMod
                ? 'text-emerald-400'
                : isMine
                  ? 'text-indigo-200'
                  : 'text-zinc-100';

          return (
            <React.Fragment key={msg.id}>
              {showDayDivider && (
                <div className="flex items-center gap-3 px-4 my-3 select-none">
                  <div className="flex-1 h-px bg-white/[0.08]" />
                  <span className="text-[11px] font-semibold text-zinc-500">
                    {formatDayLabel(msg.createdAtMs)}
                  </span>
                  <div className="flex-1 h-px bg-white/[0.08]" />
                </div>
              )}

              <div
                className={`group relative px-3 sm:px-4 hover:bg-white/[0.03] transition-colors ${
                  isGrouped ? 'py-[2px]' : 'pt-2.5 pb-0.5 mt-1'
                }`}
              >
                {/* Floating Hover Action Toolbar (Discord / OwnCord style) */}
                <div className="absolute right-3 -top-2.5 z-10 hidden sm:group-hover:flex items-center gap-0.5 bg-[#232428] border border-white/10 rounded-lg p-0.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() =>
                      setReplyTo({
                        name: activeName,
                        snippet:
                          msg.text ||
                          (safePhoto ? '[Foto]' : sticker ? `[Stiker ${sticker.caption}]` : '')
                      })
                    }
                    title="Balas pesan"
                    className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/10 rounded-md cursor-pointer"
                  >
                    <Reply className="size-3.5" />
                  </button>
                  {isStaff && !isMine && !isSenderDao && (
                    <button
                      type="button"
                      onClick={() => void handleOpenSenderProfile(msg.senderUid)}
                      title="Inspeksi / Moderasi pengguna"
                      className="p-1.5 text-zinc-400 hover:text-amber-300 hover:bg-white/10 rounded-md cursor-pointer"
                    >
                      <VolumeX className="size-3.5" />
                    </button>
                  )}
                  {canDelete &&
                    (confirmDeleteMsgId === msg.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(msg.id)}
                        onBlur={() => setConfirmDeleteMsgId(null)}
                        className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold rounded-md cursor-pointer"
                      >
                        Hapus?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(msg.id)}
                        title="Hapus pesan"
                        className="p-1.5 text-zinc-400 hover:text-rose-400 hover:bg-white/10 rounded-md cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ))}
                </div>

                {/* Discord curved reply connector */}
                {msg.replyToName && (
                  <div className="flex items-center gap-1.5 pl-4 mb-1 text-[11px] text-zinc-400 min-w-0">
                    <span className="w-6 h-2.5 border-t-2 border-l-2 border-zinc-600 rounded-tl-md shrink-0 mt-1" />
                    <Reply className="size-3 text-zinc-500 shrink-0" />
                    <span className="font-semibold text-zinc-300 shrink-0">{msg.replyToName}</span>
                    <span className="truncate text-zinc-400">{msg.replyToSnippet}</span>
                  </div>
                )}

                <div className="flex items-start gap-3">
                  {/* Left Avatar / Compact Hover Timestamp Gutter */}
                  {isGrouped ? (
                    <div className="w-10 shrink-0 text-right pt-0.5 select-none">
                      <span className="text-[10px] text-zinc-500 tabular-nums opacity-0 group-hover:opacity-100 transition-opacity">
                        {formatMessageTime(msg.createdAtMs)}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleOpenSenderProfile(msg.senderUid)}
                      className="w-10 shrink-0 flex justify-center pt-0.5 cursor-pointer"
                      title={`Lihat profil ${activeName}`}
                    >
                      <LuxuryAvatarFrame
                        avatarUrl={activeAvatar}
                        username={activeName}
                        frameId={activeFrame}
                        size="xs"
                        isDaoSovereign={isSenderDao}
                      />
                    </button>
                  )}

                  {/* Message Content Column */}
                  <div className="flex-1 min-w-0 space-y-1">
                    {!isGrouped && (
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-snug">
                        <button
                          type="button"
                          onClick={() => void handleOpenSenderProfile(msg.senderUid)}
                          className={`text-[13.5px] font-semibold hover:underline cursor-pointer ${nameColorClass}`}
                        >
                          {activeName}
                        </button>

                        {isSenderDao && (
                          <AchievementBadgeSvg badge={SYSTEM_OWNER_BADGE} variant="compact" />
                        )}
                        {isSenderTeamAdmin && (
                          <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="compact" />
                        )}
                        {isSenderMod && (
                          <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                        )}
                        {visibleCustomBadges.map((b) => (
                          <span key={b.id} className="inline-flex">
                            <AchievementBadgeSvg badge={b} variant="compact" />
                          </span>
                        ))}
                        {extraBadgeCount > 0 && (
                          <span className="text-[10px] font-semibold text-zinc-400">
                            +{extraBadgeCount}
                          </span>
                        )}

                        <span className="text-[11px] text-zinc-500 tabular-nums">
                          Lv. {effectiveLevel}
                          <span className="hidden sm:inline"> · {msg.senderRealm || realmInfo.realmName}</span>
                        </span>

                        {senderIsMuted && (
                          <VolumeX
                            className="size-3 text-amber-400 shrink-0"
                            aria-label="Sedang di-mute"
                          />
                        )}

                        <span className="text-[10px] text-zinc-500 tabular-nums ml-0.5">
                          {formatMessageTime(msg.createdAtMs)}
                        </span>
                      </div>
                    )}

                    {/* Body: Pure Sticker OR Text + Image */}
                    {isPureSticker && sticker ? (
                      <div className="pt-0.5">
                        <StickerCard
                          badge={sticker.badge}
                          caption={sticker.caption}
                          bgFrom={sticker.bgFrom}
                          bgTo={sticker.bgTo}
                          accent={sticker.accent}
                        />
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {msg.text && (
                          <p className="text-[14px] text-zinc-200 whitespace-pre-wrap break-words leading-[1.42]">
                            {msg.text}
                          </p>
                        )}
                        {safePhoto && (
                          <button
                            type="button"
                            onClick={() => setZoomedImageUrl(safePhoto)}
                            className="block rounded-xl overflow-hidden border border-white/10 max-w-xs sm:max-w-sm cursor-zoom-in bg-black/30"
                          >
                            <img
                              src={safePhoto}
                              alt="Lampiran foto"
                              referrerPolicy="no-referrer"
                              className="max-h-72 w-auto object-cover"
                            />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Compact Mobile Inline Actions */}
                    <div className="flex sm:hidden items-center gap-3 pt-0.5 text-[11px] text-zinc-500">
                      <button
                        type="button"
                        onClick={() =>
                          setReplyTo({
                            name: activeName,
                            snippet:
                              msg.text ||
                              (safePhoto ? '[Foto]' : sticker ? `[Stiker ${sticker.caption}]` : '')
                          })
                        }
                        className="hover:text-zinc-200 flex items-center gap-1 py-0.5 cursor-pointer"
                      >
                        <Reply className="size-3" />
                        <span>Balas</span>
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(msg.id)}
                          className={`flex items-center gap-1 py-0.5 cursor-pointer ${
                            confirmDeleteMsgId === msg.id ? 'text-rose-400 font-bold' : 'hover:text-rose-400'
                          }`}
                        >
                          <Trash2 className="size-3" />
                          <span>{confirmDeleteMsgId === msg.id ? 'Konfirmasi hapus?' : 'Hapus'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
        <div ref={chatBottomRef} className="h-2" />
      </div>
    );
  };

  const renderRightDrawerContent = () => {
    if (!rightDrawer) return null;

    if (rightDrawer === 'media') {
      return (
        <div className="flex flex-col h-full">
          <div className="h-13 px-3.5 border-b border-white/[0.06] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <ImageIcon className="size-4 text-zinc-400" />
              <span>Media Saluran ({channelMediaItems.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setRightDrawer(null)}
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Tutup panel media"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto oc-scrollbar p-3">
            {channelMediaItems.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <ImageIcon className="size-8 mx-auto text-zinc-600" />
                <p className="text-xs text-zinc-400">Belum ada foto dibagikan di saluran ini.</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {channelMediaItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setZoomedImageUrl(item.url)}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-white/10 bg-black/40 cursor-zoom-in"
                  >
                    <img
                      src={item.url}
                      alt={`Foto oleh ${item.senderName}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2 py-1.5 text-left">
                      <div className="text-[10px] font-medium text-white truncate">
                        {item.senderName}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    const renderMemberGroup = (
      title: string,
      rows: typeof channelMembers.members,
      toneClass: string
    ) => {
      if (rows.length === 0) return null;
      return (
        <div className="space-y-1">
          <div className="px-2 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            {title} — {rows.length}
          </div>
          {rows.map((u) => {
            const muted = isStaff && isMuteActive(mutedUsersMap[u.uid], nowMs);
            return (
              <button
                key={u.uid}
                type="button"
                onClick={() => void handleOpenSenderProfile(u.uid)}
                className="w-full min-h-[44px] px-2 py-1.5 rounded-lg hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer transition-colors"
              >
                <LuxuryAvatarFrame
                  avatarUrl={u.avatarUrl}
                  username={u.name}
                  frameId={u.frameId}
                  size="xs"
                  isDaoSovereign={u.isDao}
                />
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-semibold truncate flex items-center gap-1 ${toneClass}`}>
                    <span className="truncate">{u.name}</span>
                    {u.isDao && <Crown className="size-3 text-amber-400 shrink-0" />}
                    {u.isTeamAdmin && <ShieldCheck className="size-3 text-sky-400 shrink-0" />}
                    {u.isMod && <Shield className="size-3 text-emerald-400 shrink-0" />}
                    {muted && <VolumeX className="size-3 text-amber-400 shrink-0" />}
                  </div>
                  <div className="text-[10px] text-zinc-500 tabular-nums">Lv. {u.level}</div>
                </div>
              </button>
            );
          })}
        </div>
      );
    };

    return (
      <div className="flex flex-col h-full">
        <div className="h-13 px-3.5 border-b border-white/[0.06] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
            <Users className="size-4 text-zinc-400" />
            <span>Anggota ({channelMembers.total})</span>
          </div>
          <button
            type="button"
            onClick={() => setRightDrawer(null)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Tutup daftar anggota"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto oc-scrollbar p-2 space-y-2">
          {renderMemberGroup('Owner Admin', channelMembers.admins, 'text-amber-400')}
          {renderMemberGroup('Admin JST', channelMembers.teamAdminList, 'text-sky-400')}
          {renderMemberGroup('Moderator', channelMembers.mods, 'text-emerald-400')}
          {renderMemberGroup('Anggota Aktif', channelMembers.members, 'text-zinc-200')}
        </div>
      </div>
    );
  };

  return (
    <div className={`fixed inset-0 z-50 jst-room-surface ${stageView === 'anime' ? 'bg-[#121318]' : theme.rail} text-zinc-100 flex flex-col md:flex-row overflow-hidden`}>
      {stageView === 'anime' ? (
        <div className="flex-1 w-full h-full min-w-0 min-h-0 flex flex-col bg-[#121318] overflow-hidden">
          <ComicReaderPanel
            profile={myProfile}
            isMuted={isMyMuteActive}
            isVerifiedAdmin={isVerifiedAdmin}
            isOwnerAdmin={isVerifiedAdmin}
            isStaff={isStaff}
            canStartParty={isStaff}
            groups={groups}
            watchedEpisodes={watchedEpisodes}
            watchedEpisodeKeys={watchedEpisodeKeys}
            onStartReadingPartyInGroup={handleStartReadingPartyInGroup}
            onShareComicToChat={(txt) => handleSendTextMessageDirect(txt, activeGroup?.id)}
            onExpGranted={handleComicExpGranted}
            onExitComics={() => {
              setStageView('public_chat');
              setMobilePane('stage');
            }}
          />
        </div>
      ) : (
        <>
      {/* ==================== DESKTOP SERVER RAIL (72px) ==================== */}
      <aside className={`hidden md:flex w-[72px] shrink-0 ${theme.rail} flex-col items-center py-3 gap-2 overflow-y-auto oc-scrollbar`}>
        {renderServerRailItems(false)}
      </aside>

      {/* ==================== DESKTOP CHANNEL SIDEBAR (248px) ==================== */}
      <aside className={`hidden md:flex w-[248px] shrink-0 ${theme.sidebar} border-r border-white/[0.06] flex-col h-full rounded-tl-xl overflow-hidden`}>
        {renderChannelListContent()}
      </aside>

      {/* ==================== MOBILE ANDROID DUAL-COLUMN OWNCORD DRAWER ==================== */}
      <div
        className={`${
          mobilePane === 'list' ? 'flex md:hidden' : 'hidden'
        } flex-1 min-h-0 w-full ${theme.rail} overflow-hidden`}
      >
        <aside className={`w-[64px] shrink-0 ${theme.rail} flex flex-col items-center py-3 gap-2 pb-18 overflow-y-auto oc-scrollbar`}>
          {renderServerRailItems(true)}
        </aside>
        <section className={`flex-1 min-w-0 ${theme.sidebar} rounded-tl-2xl border-t border-l border-white/[0.07] flex flex-col overflow-hidden`}>
          {renderChannelListContent()}
        </section>
      </div>

      {/* ==================== MAIN STAGE ==================== */}
      <main
        className={`${
          mobilePane === 'stage' ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 min-h-0 ${theme.stage} flex-col relative overflow-hidden`}
      >
        {/* Top Stage Header */}
        <header className={`h-13 px-2.5 sm:px-4 border-b border-white/[0.06] ${theme.header} backdrop-blur-xs flex items-center justify-between gap-2 shrink-0`}>
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                if ((stageView === 'group_call' || stageView === 'group_nobar') && activeGroup) {
                  setStageView('group_chat');
                } else {
                  setMobilePane('list');
                }
              }}
              className="md:hidden min-w-[40px] min-h-[40px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer shrink-0"
              aria-label="Buka daftar saluran"
            >
              <ArrowLeft className="size-5" />
            </button>

            {(stageView === 'group_call' || stageView === 'group_nobar') && (
              <button
                type="button"
                onClick={() => setStageView('group_chat')}
                className="hidden md:flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
              >
                <ArrowLeft className="size-3.5" />
                <span>Chat</span>
              </button>
            )}

            {isChatStage ? (
              <Hash className="size-4.5 text-zinc-400 shrink-0" />
            ) : stageView === 'music_room' ? (
              <Music2 className="size-4.5 text-emerald-400 shrink-0" />
            ) : stageView === 'channels' ? (
              <Megaphone className="size-4.5 text-amber-400 shrink-0" />
            ) : stageView === 'group_call' ? (
              <Volume2 className="size-4.5 text-emerald-400 shrink-0" />
            ) : stageView === 'group_nobar' || stageView === 'anime' ? (
              <BookOpen className="size-4.5 text-teal-400 shrink-0" />
            ) : stageView === 'marketplace' ? (
              <Store className="size-4.5 text-zinc-300 shrink-0" />
            ) : stageView === 'store' ? (
              <Sparkles className="size-4.5 text-amber-400 shrink-0" />
            ) : stageView === 'profile' ? (
              <UserCircle2 className="size-4.5 text-zinc-300 shrink-0" />
            ) : stageView === 'team_admin_desk' ? (
              <ShieldCheck className="size-4.5 text-sky-400 shrink-0" />
            ) : stageView === 'mod_desk' ? (
              <Shield className="size-4.5 text-emerald-400 shrink-0" />
            ) : stageView === 'owner_security' ? (
              <Lock className="size-4.5 text-rose-400 shrink-0" />
            ) : (
              <ShieldAlert className="size-4.5 text-amber-400 shrink-0" />
            )}

            <div className="min-w-0">
              <h1 className="text-sm font-bold text-white truncate tracking-tight">
                {stageTitle}
              </h1>
              {isChatStage && (
                <p className="text-[11px] text-zinc-400 truncate hidden sm:block">
                  {stageView === 'group_chat'
                    ? `${activeGroup?.visibility === 'private' ? 'Grup privat' : 'Grup publik'} · ${channelMembers.total} aktif`
                    : `Saluran publik · ${channelMembers.total} aktif`}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {expToast && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold animate-pulse">
                {expToast}
              </span>
            )}

            {stageView === 'group_chat' && activeGroup && isGroupMember && (
              <>
                {(isStaff || Boolean(activeGroupWatchParty)) && (
                  <button
                    type="button"
                    onClick={() => setStageView('group_nobar')}
                    title={
                      activeGroupWatchParty
                        ? 'Masuk & Ikut Baca Bareng yang sedang berlangsung'
                        : 'Mulai atau kelola ruang Baca Bareng grup'
                    }
                    className={`min-w-[40px] min-h-[40px] sm:px-2.5 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      activeGroupWatchParty
                        ? 'text-emerald-300 bg-emerald-500/15 hover:bg-emerald-600/80 hover:text-white'
                        : 'text-teal-400 hover:text-white hover:bg-teal-600/80'
                    }`}
                  >
                    <BookOpen className="size-4.5" />
                    <span className="hidden sm:inline text-xs font-semibold">
                      {activeGroupWatchParty ? 'Ikut Baca ●' : 'Baca Bareng'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStageView('group_call')}
                  title="Masuk panggilan suara & video grup"
                  className="min-w-[40px] min-h-[40px] sm:px-2.5 rounded-xl text-emerald-400 hover:text-white hover:bg-emerald-600/80 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <PhoneCall className="size-4.5" />
                  <span className="hidden sm:inline text-xs font-semibold tabular-nums">
                    {countLiveCallParticipants(activeGroup)}/{MAX_GROUP_CALL_PARTICIPANTS}
                  </span>
                </button>
                {canDeleteChatGroup(activeGroup) && (
                  <button
                    type="button"
                    disabled={deletingGroupId === activeGroup.id}
                    onClick={() => void handleDeleteGroup(activeGroup)}
                    onBlur={() => setConfirmDeleteGroupId(null)}
                    title="Hapus grup ini"
                    className={`min-w-[40px] min-h-[40px] sm:px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      confirmDeleteGroupId === activeGroup.id
                        ? 'bg-rose-600 text-white'
                        : 'text-zinc-400 hover:text-rose-400 hover:bg-rose-500/15'
                    }`}
                  >
                    <Trash2 className="size-4" />
                    {confirmDeleteGroupId === activeGroup.id && (
                      <span className="text-[11px] font-bold">Hapus?</span>
                    )}
                  </button>
                )}
              </>
            )}

            {isChatStage && (
              <>
                <button
                  type="button"
                  onClick={() => setRightDrawer((prev) => (prev === 'media' ? null : 'media'))}
                  title="Media saluran"
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                    rightDrawer === 'media'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                  }`}
                  aria-label="Media saluran"
                >
                  <ImageIcon className="size-4.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRightDrawer((prev) => (prev === 'members' ? null : 'members'))}
                  title="Daftar anggota"
                  className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                    rightDrawer === 'members'
                      ? 'bg-white/15 text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                  }`}
                  aria-label="Daftar anggota"
                >
                  <Users className="size-4.5" />
                </button>
              </>
            )}

            {!isChatStage && onClose && (
              <button
                type="button"
                onClick={() => setShowExitConfirm(true)}
                className="md:hidden min-h-[38px] px-2.5 rounded-xl bg-white/[0.06] text-zinc-300 hover:text-white text-xs font-medium cursor-pointer"
              >
                Keluar
              </button>
            )}
          </div>
        </header>

        {/* Body + Optional Right Drawer */}
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {isChatStage ? (
              <>
                {/* Message Stream */}
                <div
                  ref={chatScrollRef}
                  className="flex-1 min-h-0 overflow-y-auto oc-scrollbar"
                >
                  {stageView === 'group_chat' && activeGroup && !isGroupMember ? (
                    <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                      <Lock className="size-8 text-amber-400" />
                      <p className="text-sm font-semibold text-white">Memverifikasi keanggotaan grup...</p>
                      <button
                        type="button"
                        onClick={() => void handleJoinGroup(activeGroup.id)}
                        className={`min-h-[42px] px-4 py-2 ${theme.accentBg} ${theme.accentHover} text-white text-xs font-semibold rounded-xl cursor-pointer`}
                      >
                        Gabung ke {activeGroup.name}
                      </button>
                    </div>
                  ) : (
                    renderMessageStream()
                  )}
                </div>

                {/* Chat Composer / Active Mute Lockout Banner */}
                <div className="px-3 sm:px-4 pb-3 pt-1 pb-safe shrink-0 relative">
                  {chatError && (
                    <div className="mb-2 px-3 py-2 rounded-xl bg-rose-950/60 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-2">
                      <span className="break-words">{chatError}</span>
                      <button
                        type="button"
                        onClick={() => setChatError(null)}
                        className="p-0.5 text-rose-300 hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  )}

                  {isMyMuteActive && myMute ? (
                    <div className="px-4 py-3 rounded-xl bg-amber-950/45 border border-amber-500/35 flex items-start sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <VolumeX className="size-5 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-amber-200 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>Anda sedang di-mute</span>
                            <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums">
                              <Clock className="size-3" />
                              Sisa {formatRemainingMute(myMute.mutedUntilMs, nowMs)}
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-200/80 mt-0.5 break-words">
                            Alasan: {myMute.reason || 'Melanggar aturan ruang chat'}
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Sticker Tray Popover */}
                      {showStickerTray && (
                        <div className={`mb-2 p-3 rounded-2xl ${theme.surface} border border-white/10 shadow-2xl`}>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-zinc-200">Stiker JST</span>
                            <button
                              type="button"
                              onClick={() => setShowStickerTray(false)}
                              className="p-1 rounded-lg text-zinc-400 hover:text-white cursor-pointer"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto oc-scrollbar">
                            {JST_CHAT_STICKERS.map((st) => (
                              <button
                                key={st.id}
                                type="button"
                                disabled={sendingMsg}
                                onClick={() => void handleSendSticker(st.id)}
                                className="hover:scale-[1.03] active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                              >
                                <StickerCard
                                  badge={st.badge}
                                  caption={st.caption}
                                  bgFrom={st.bgFrom}
                                  bgTo={st.bgTo}
                                  accent={st.accent}
                                  compact
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Reply Preview Strip */}
                      {replyTo && (
                        <div className={`px-3 py-1.5 rounded-t-xl ${theme.surface} border-t border-x border-white/[0.07] flex items-center justify-between gap-2 text-xs`}>
                          <div className="flex items-center gap-1.5 min-w-0 text-zinc-300">
                            <Reply className="size-3.5 text-zinc-400 shrink-0" />
                            <span className="shrink-0 text-zinc-400">Membalas</span>
                            <span className="font-semibold text-white shrink-0">{replyTo.name}</span>
                            <span className="truncate text-zinc-400">· {replyTo.snippet}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReplyTo(null)}
                            className="p-1 text-zinc-400 hover:text-white cursor-pointer shrink-0"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Staged Photo Preview */}
                      {stagedPhotoUrl && (
                        <div className={`px-3 py-2 ${theme.surface} border-x border-t border-white/[0.07] ${replyTo ? '' : 'rounded-t-xl'} flex items-center gap-3`}>
                          <img
                            src={stagedPhotoUrl}
                            alt="Pratinjau foto"
                            className="h-14 w-14 rounded-lg object-cover border border-white/10"
                          />
                          <div className="flex-1 min-w-0 text-xs text-zinc-300">
                            Foto siap dikirim
                          </div>
                          <button
                            type="button"
                            onClick={() => setStagedPhotoUrl('')}
                            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600 text-zinc-200 cursor-pointer"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      )}

                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handlePickPhoto(e)}
                        className="hidden"
                      />

                      <form
                        onSubmit={(e) => void handleSubmitChatForm(e)}
                        className={`${theme.input} border border-white/[0.07] ${
                          replyTo || stagedPhotoUrl ? 'rounded-b-xl' : 'rounded-xl'
                        } px-1.5 py-1 flex items-center gap-1`}
                      >
                        <button
                          type="button"
                          disabled={uploadingPhoto || sendingMsg}
                          onClick={() => photoInputRef.current?.click()}
                          title="Kirim foto"
                          className="min-w-[40px] min-h-[40px] rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0 transition-colors"
                        >
                          <ImagePlus className="size-5" />
                        </button>

                        <input
                          type="text"
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          maxLength={1000}
                          placeholder={
                            uploadingPhoto
                              ? 'Mengompres foto...'
                              : `Kirim pesan ke #${
                                  stageView === 'group_chat'
                                    ? activeGroup?.name || 'obrolan-grup'
                                    : 'ruang-publik'
                                }`
                          }
                          className="flex-1 min-w-0 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 px-1.5 py-2 focus:outline-none"
                        />

                        <button
                          type="button"
                          onClick={() => setShowStickerTray((prev) => !prev)}
                          title="Stiker"
                          className={`min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                            showStickerTray
                              ? 'bg-white/15 text-amber-300'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          <Smile className="size-5" />
                        </button>

                        <button
                          type="submit"
                          disabled={sendingMsg || uploadingPhoto || (!draftText.trim() && !stagedPhotoUrl)}
                          title="Kirim pesan"
                          className={`min-w-[40px] min-h-[40px] rounded-lg ${theme.accentBg} ${theme.accentHover} disabled:bg-white/[0.06] disabled:text-zinc-500 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors`}
                        >
                          <Send className="size-4" />
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </>
            ) : stageView === 'group_call' && activeGroup ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-4">
                <WebRtcCallRoom
                  group={activeGroup}
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  activeMute={isMyMuteActive ? myMute : null}
                />
              </div>
            ) : stageView === 'music_room' ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <MusicRoomPanel
                  myProfile={myProfile}
                  isStaff={isStaff}
                  djRole={
                    isVerifiedAdmin
                      ? 'owner'
                      : isVerifiedTeamAdmin
                        ? 'team_admin'
                        : 'moderator'
                  }
                  roleTag={
                    isVerifiedAdmin
                      ? 'owner'
                      : isVerifiedTeamAdmin
                        ? 'team_admin'
                        : isVerifiedModerator
                          ? 'moderator'
                          : 'member'
                  }
                  isMuted={isMyMuteActive}
                  musicState={musicRoomState}
                  listeners={musicRoomListeners}
                  teamAdminUids={teamAdminUids}
                  moderatorUids={moderatorUids}
                />
              </div>
            ) : stageView === 'channels' ? (
              <ChannelInfoPanel
                myProfile={myProfile}
                isVerifiedAdmin={isAnyAdmin}
                isVerifiedOwnerAdmin={isVerifiedAdmin}
                posts={channelPosts}
                channelError={channelError}
                onZoomImage={(url) => setZoomedImageUrl(url)}
              />
            ) : stageView === 'group_nobar' && activeGroup ? (
              <GroupWatchPartyPanel
                group={activeGroup}
                profile={myProfile}
                isAdmin={isAnyAdmin}
                isVerifiedOwnerAdmin={isVerifiedAdmin}
                isModerator={isVerifiedModerator}
                isMuted={isMyMuteActive}
                messages={groupMessages}
                watchedEpisodeKeys={watchedEpisodeKeys}
                onSendChatMessage={(txt) => handleSendTextMessageDirect(txt, activeGroup.id)}
                onBrowseCatalog={() => openNonChatView('anime')}
                onExpGranted={handleComicExpGranted}
              />
            ) : stageView === 'profile' ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <ProfileEditorPanel
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  isVerifiedTeamAdmin={isVerifiedTeamAdmin}
                  isVerifiedModerator={isVerifiedModerator}
                  teamAdminUids={teamAdminUids}
                  moderatorUids={moderatorUids}
                  bannedUids={bannedUidSet}
                  allBadges={achievementBadges}
                  userBadgesMap={userBadgesMap}
                  mutedUsersMap={mutedUsersMap}
                  onOpenFrameStore={(frameId) => {
                    setPreselectedFrameId(frameId || null);
                    setStageView('store');
                  }}
                />
              </div>
            ) : stageView === 'store' ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <FrameStoreQrisPanel
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  preselectedFrameId={preselectedFrameId}
                  onClearPreselected={() => setPreselectedFrameId(null)}
                />
              </div>
            ) : stageView === 'marketplace' ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <MarketplacePanel
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  isVerifiedTeamAdmin={isVerifiedTeamAdmin}
                  isVerifiedModerator={isVerifiedModerator}
                  teamAdminUids={teamAdminUids}
                  moderatorUids={moderatorUids}
                  onInspectSeller={(uid) => void handleOpenSenderProfile(uid)}
                />
              </div>
            ) : stageView === 'team_admin_desk' && isAnyAdmin ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <TeamAdminPanel
                  myProfile={myProfile}
                  isVerifiedOwnerAdmin={isVerifiedAdmin}
                  isVerifiedTeamAdmin={isVerifiedTeamAdmin}
                  teamAdminUids={teamAdminUids}
                  moderators={moderators}
                  moderatorUids={moderatorUids}
                  mutedUsers={allMutedUsers}
                  groups={groups}
                  onGroupDeleted={handleGroupDeletedLocally}
                  onOpenChannelInfo={() => openNonChatView('channels')}
                  onInspectProfile={(prof) => setInspectedProfile(prof)}
                />
              </div>
            ) : stageView === 'mod_desk' && isStaff ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <ModeratorPanel
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  isVerifiedModerator={isVerifiedModerator}
                  moderatorUids={moderatorUids}
                  teamAdminUids={teamAdminUids}
                  mutedUsers={allMutedUsers}
                  groups={groups}
                  onGroupDeleted={handleGroupDeletedLocally}
                  onInspectProfile={(prof) => setInspectedProfile(prof)}
                />
              </div>
            ) : stageView === 'moderation' && isVerifiedAdmin ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <AdminBanPanel
                  myProfile={myProfile}
                  bannedUsers={bannedUsers}
                  teamAdmins={teamAdmins}
                  moderators={moderators}
                  mutedUsers={allMutedUsers}
                  allBadges={achievementBadges}
                  userBadgesMap={userBadgesMap}
                  isVerifiedAdmin={isVerifiedAdmin}
                  onInspectProfile={(prof) => setInspectedProfile(prof)}
                />
              </div>
            ) : stageView === 'owner_security' && isVerifiedAdmin ? (
              <div className="flex-1 min-h-0 overflow-y-auto oc-scrollbar p-3 sm:p-5 pb-20 md:pb-6">
                <OwnerSecurityVaultPanel
                  myProfile={myProfile}
                  isVerifiedAdmin={isVerifiedAdmin}
                  bannedUsers={bannedUsers}
                />
              </div>
            ) : null}
          </div>

          {/* Right Drawer (Inline on lg+, Slide-over Sheet on < lg) */}
          {isChatStage && rightDrawer && (
            <>
              <div
                className="lg:hidden fixed inset-0 z-30 bg-black/55 backdrop-blur-xs"
                onClick={() => setRightDrawer(null)}
              />
              <aside
                className={`fixed lg:static inset-y-0 right-0 z-40 w-[272px] max-w-[85vw] shrink-0 ${theme.sidebar} border-l border-white/[0.07] shadow-2xl lg:shadow-none`}
              >
                {renderRightDrawerContent()}
              </aside>
            </>
          )}
        </div>
      </main>

      {/* ==================== ANDROID BOTTOM TAB BAR (< md) ==================== */}
      {showMobileBottomBar && (
        <nav
          aria-label="Navigasi utama"
          className={`md:hidden fixed inset-x-0 bottom-0 z-30 ${theme.surface} border-t border-white/[0.08] pb-safe`}
        >
          <div className="h-14 flex items-center justify-around px-0.5">
            <button
              type="button"
              onClick={() => {
                setStageView(activeGroup && isGroupMember ? 'group_chat' : 'public_chat');
                setMobilePane('list');
              }}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'list' || isChatStage ? 'text-white' : 'text-zinc-500'
              }`}
            >
              <div className="relative">
                <MessageCircle className="size-4.5" />
                {totalUnreadChats > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center gap-0.5 tabular-nums">
                    <Bell className="size-2.5" />
                    {totalUnreadChats > 99 ? '99+' : totalUnreadChats}
                  </span>
                )}
              </div>
              <span>Ruang</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('music_room')}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'music_room'
                  ? 'text-emerald-300'
                  : 'text-zinc-500'
              }`}
            >
              <div className="relative">
                <Music2 className="size-4.5" />
                {musicRoomState?.isPlaying && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </div>
              <span>Musik</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('channels')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'channels' ? 'text-amber-300' : 'text-zinc-500'
              }`}
            >
              <Megaphone className="size-4.5" />
              <span>Info</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('anime')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'anime' ? 'text-teal-300' : 'text-zinc-500'
              }`}
            >
              <BookOpen className="size-4.5" />
              <span>Komik</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('marketplace')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'marketplace' ? 'text-white' : 'text-zinc-500'
              }`}
            >
              <Store className="size-4.5" />
              <span>Pasar</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('store')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'store' ? 'text-white' : 'text-zinc-500'
              }`}
            >
              <Sparkles className="size-4.5" />
              <span>VIP</span>
            </button>

            <button
              type="button"
              onClick={() => openNonChatView('profile')}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                mobilePane === 'stage' && stageView === 'profile' ? 'text-white' : 'text-zinc-500'
              }`}
            >
              <UserCircle2 className="size-4.5" />
              <span>Profil</span>
            </button>

            {isVerifiedTeamAdmin && (
              <button
                type="button"
                onClick={() => openNonChatView('team_admin_desk')}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                  mobilePane === 'stage' && stageView === 'team_admin_desk'
                    ? 'text-sky-300'
                    : 'text-sky-400/85'
                }`}
              >
                <ShieldCheck className="size-4.5" />
                <span>Admin</span>
              </button>
            )}

            {isVerifiedModerator && (
              <button
                type="button"
                onClick={() => openNonChatView('mod_desk')}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                  mobilePane === 'stage' && stageView === 'mod_desk'
                    ? 'text-emerald-300'
                    : 'text-emerald-500/80'
                }`}
              >
                <Shield className="size-4.5" />
                <span>Mod</span>
              </button>
            )}

            {isVerifiedAdmin && (
              <button
                type="button"
                onClick={() => openNonChatView('moderation')}
                className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-semibold cursor-pointer ${
                  mobilePane === 'stage' && stageView === 'moderation'
                    ? 'text-amber-300'
                    : 'text-amber-500/85'
                }`}
              >
                <ShieldAlert className="size-4.5" />
                <span>Owner</span>
              </button>
            )}
          </div>
        </nav>
      )}
        </>
      )}

      {/* ==================== CREATE / JOIN GROUP MODAL ==================== */}
      {groupModalMode && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGroupModalMode(null)}
        >
          <div
            className="w-full max-w-md bg-[#2b2d31] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">
                {groupModalMode === 'create' ? 'Buat Grup Baru' : 'Gabung Grup via ID'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalMode(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {groupError && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/35 text-xs text-rose-200">
                {groupError}
              </div>
            )}

            {groupModalMode === 'create' ? (
              <form onSubmit={(e) => void handleCreateGroup(e)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Nama Grup
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={48}
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Contoh: Tim Riset OSINT"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Deskripsi Singkat
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={newGroupDesc}
                    onChange={(e) => setNewGroupDesc(e.target.value)}
                    placeholder="Topik diskusi atau tujuan grup"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility('public')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      newGroupVisibility === 'public'
                        ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-200'
                        : 'bg-[#1e1f22] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Globe className="size-3.5" />
                    <span>Publik</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility('private')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      newGroupVisibility === 'private'
                        ? 'bg-amber-600/20 border-amber-500/50 text-amber-200'
                        : 'bg-[#1e1f22] border-white/10 text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Lock className="size-3.5" />
                    <span>Privat</span>
                  </button>
                </div>

                {newGroupVisibility === 'private' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Kode Undangan (min. 4 karakter)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={4}
                      maxLength={32}
                      value={newGroupInviteCode}
                      onChange={(e) => setNewGroupInviteCode(e.target.value)}
                      placeholder="Buat kode rahasia grup"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creatingGroup}
                  className={`w-full min-h-[44px] ${theme.accentBg} ${theme.accentHover} disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors`}
                >
                  {creatingGroup ? 'Membuat Grup...' : 'Buat Grup Sekarang'}
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleJoinGroup(joinGroupIdInput, joinInviteInput || undefined);
                }}
                className="space-y-3.5"
              >
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    ID Grup
                  </label>
                  <input
                    type="text"
                    required
                    value={joinGroupIdInput}
                    onChange={(e) => setJoinGroupIdInput(e.target.value)}
                    placeholder="Tempel ID grup di sini"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1">
                    Kode Undangan (khusus grup privat)
                  </label>
                  <input
                    type="text"
                    value={joinInviteInput}
                    onChange={(e) => setJoinInviteInput(e.target.value)}
                    placeholder="Kosongkan jika grup publik"
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-indigo-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={joiningGroup || !joinGroupIdInput.trim()}
                  className={`w-full min-h-[44px] ${theme.accentBg} ${theme.accentHover} disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors`}
                >
                  {joiningGroup ? 'Bergabung...' : 'Gabung Grup'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================== ZOOMED IMAGE LIGHTBOX ==================== */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedImageUrl(null)}
            className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            aria-label="Tutup gambar"
          >
            <X className="size-5" />
          </button>
          <img
            src={zoomedImageUrl}
            alt="Tampilan penuh"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[94vw] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}

      {/* ==================== PUBLIC PROFILE + MODERATION MODAL ==================== */}
      <PublicProfileModal
        profile={inspectedProfile}
        onClose={() => setInspectedProfile(null)}
        viewerIsDaoAdmin={isVerifiedAdmin}
        viewerIsTeamAdmin={isVerifiedTeamAdmin}
        viewerIsModerator={isVerifiedModerator}
        actorUid={myProfile.uid}
        actorName={myProfile.displayName || myProfile.username}
        adminUid={isVerifiedAdmin ? myProfile.uid : ''}
        isTargetTeamAdmin={inspectedIsTeamAdmin}
        isTargetModerator={inspectedIsMod}
        targetBadges={inspectedProfile ? getAwardedBadgesForUid(inspectedProfile.uid) : []}
        allBadges={achievementBadges}
        activeMute={activeMuteForInspected}
        bannedUids={isVerifiedAdmin ? bannedUidSet : undefined}
        onBanChanged={() => {
          setInspectedProfile(null);
        }}
      />

      {/* ==================== EXIT CONFIRMATION MODAL ==================== */}
      {renderExitConfirmModal()}
    </div>
  );
}
