import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Crown,
  Globe,
  Hash,
  ImagePlus,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  PhoneCall,
  Plus,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Sparkles,
  Store,
  Trash2,
  Trophy,
  UserCircle2,
  Users,
  Volume2,
  X
} from 'lucide-react';
import {
  auth,
  signInWithGooglePopup,
  signOutAccount
} from '../services/firebaseClient';
import {
  BannedUserRecord,
  ChatGroupRecord,
  ChatMessageRecord,
  PublicProfile,
  checkIsGroupMember,
  compressImageFileToDataUrl,
  countLiveCallParticipants,
  createChatGroup,
  deleteChatMessage,
  ensureUserAccountAndProfile,
  fetchAccessibleGroups,
  fetchPublicProfile,
  formatFriendlyError,
  isVerifiedOwnerDaoUser,
  joinGroupRoom,
  sanitizeSafeMediaUrl,
  sendChatMessageWithExp,
  subscribeAllBannedUsersAdmin,
  subscribeGroupMessages,
  subscribeGroupMetadata,
  subscribeMyAdminStatus,
  subscribeMyBanStatus,
  subscribeMyProfile,
  subscribePublicMessages
} from '../services/communityService';
import {
  MAX_CHAT_VISIBLE_LIMIT,
  MAX_GROUP_CALL_PARTICIPANTS,
  PaidFrameId,
  calculateCultivationProgress,
  getRealmForLevel
} from '../shared/cultivationSystem';
import { JST_CHAT_STICKERS, getStickerById } from '../shared/chatStickers';
import LuxuryAvatarFrame from './community/LuxuryAvatarFrame';
import WebRtcCallRoom from './community/WebRtcCallRoom';
import ProfileEditorPanel, { PublicProfileModal } from './community/ProfileEditorPanel';
import FrameStoreQrisPanel from './community/FrameStoreQrisPanel';
import MarketplacePanel from './community/MarketplacePanel';
import AdminBanPanel from './community/AdminBanPanel';

interface CommunityHubProps {
  onClose?: () => void;
}

type StageView =
  | 'public_chat'
  | 'group_chat'
  | 'group_call'
  | 'profile'
  | 'store'
  | 'marketplace'
  | 'moderation';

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

export default function CommunityHub({ onClose }: CommunityHubProps) {
  const [enteringLoading, setEnteringLoading] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authActionBusy, setAuthActionBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
  const [myBan, setMyBan] = useState<BannedUserRecord | null>(null);
  const [bannedUsers, setBannedUsers] = useState<BannedUserRecord[]>([]);
  const [stageView, setStageView] = useState<StageView>('public_chat');
  const [mobilePane, setMobilePane] = useState<'list' | 'stage'>('stage');
  const [preselectedFrameId, setPreselectedFrameId] = useState<PaidFrameId | null>(null);
  const [showExitConfirm, setShowExitConfirm] = useState(false);

  const [profileCache, setProfileCache] = useState<Record<string, PublicProfile>>({});
  const fetchedUidsRef = useRef<Set<string>>(new Set());
  const [inspectedProfile, setInspectedProfile] = useState<PublicProfile | null>(null);

  // Chat streams
  const [publicMessages, setPublicMessages] = useState<ChatMessageRecord[]>([]);
  const [groupMessages, setGroupMessages] = useState<ChatMessageRecord[]>([]);
  const [draftText, setDraftText] = useState('');
  const [stagedPhotoUrl, setStagedPhotoUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [showStickerTray, setShowStickerTray] = useState(false);
  const [replyTo, setReplyTo] = useState<{ name: string; snippet: string } | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastExpClientMs, setLastExpClientMs] = useState(0);
  const [expToast, setExpToast] = useState<string | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  // Groups
  const [groups, setGroups] = useState<ChatGroupRecord[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [activeGroup, setActiveGroup] = useState<ChatGroupRecord | null>(null);
  const [isGroupMember, setIsGroupMember] = useState(false);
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

  // Dedicated opening loading screen when entering Room Chat
  useEffect(() => {
    const timer = setTimeout(() => {
      setEnteringLoading(false);
    }, 850);
    return () => clearTimeout(timer);
  }, []);

  // Clear stray timers on unmount
  useEffect(() => {
    return () => {
      if (expToastTimerRef.current) clearTimeout(expToastTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Auth listener + real-time ban & verified admin listeners
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubBan: (() => void) | null = null;
    let unsubAdmin: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubBan) {
        unsubBan();
        unsubBan = null;
      }
      if (unsubAdmin) {
        unsubAdmin();
        unsubAdmin = null;
      }

      setAuthUser(user);
      if (!user) {
        setMyProfile(null);
        setMyBan(null);
        setIsVerifiedAdmin(false);
        setAuthLoading(false);
        return;
      }

      unsubAdmin = subscribeMyAdminStatus(user, (adminFlag) => {
        setIsVerifiedAdmin(adminFlag);
      });

      if (!isVerifiedOwnerDaoUser(user)) {
        unsubBan = subscribeMyBanStatus(user.uid, (ban) => {
          setMyBan(ban);
        });
      } else {
        setMyBan(null);
      }

      setAuthLoading(true);
      setAuthError(null);
      try {
        const initialProfile = await ensureUserAccountAndProfile(user);
        setMyProfile(initialProfile);
        fetchedUidsRef.current.add(initialProfile.uid);
        setProfileCache((prev) => ({ ...prev, [initialProfile.uid]: initialProfile }));
        unsubProfile = subscribeMyProfile(user.uid, (live) => {
          if (live) {
            setMyProfile(live);
            setProfileCache((prev) => ({ ...prev, [live.uid]: live }));
          }
        });
      } catch (err: any) {
        setAuthError(formatFriendlyError(err, 'Gagal menyiapkan profil Room Chat.'));
      } finally {
        setAuthLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubBan) unsubBan();
      if (unsubAdmin) unsubAdmin();
    };
  }, []);

  // Admin banned-users directory subscription (strictly gated on verified Firestore admin)
  useEffect(() => {
    if (!isVerifiedAdmin) {
      setBannedUsers([]);
      return;
    }
    const unsub = subscribeAllBannedUsersAdmin(setBannedUsers);
    return () => unsub();
  }, [isVerifiedAdmin]);

  const isCurrentlyBanned = Boolean(myBan && !isVerifiedAdmin);

  // Public messages subscription (max 50)
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) return;
    const unsub = subscribePublicMessages(setPublicMessages);
    return () => unsub();
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Accessible groups list
  useEffect(() => {
    if (!myProfile || isCurrentlyBanned) return;
    let active = true;
    setLoadingGroups(true);
    void fetchAccessibleGroups(myProfile.uid)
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
  }, [myProfile?.uid, isCurrentlyBanned]);

  // Clear composer reply/error/delete confirmation when switching rooms
  useEffect(() => {
    setReplyTo(null);
    setChatError(null);
    setStagedPhotoUrl('');
    setConfirmDeleteMsgId(null);
    setShowStickerTray(false);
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
        // Group was deleted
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
        setIsGroupMember(member);
        if (member) {
          unsubMsgs = subscribeGroupMessages(currentGroupId, setGroupMessages);
        }
      })
      .catch(() => {
        if (!cancelled) setIsGroupMember(false);
      });

    return () => {
      cancelled = true;
      unsubMeta();
      if (unsubMsgs) unsubMsgs();
    };
  }, [myProfile?.uid, activeGroup?.id, isCurrentlyBanned]);

  // Smart auto-scroll when entering a chat room or when new messages arrive near the bottom
  const prevRoomKeyRef = useRef<string>('');
  useEffect(() => {
    if (stageView !== 'public_chat' && stageView !== 'group_chat') return;
    const roomKey = `${stageView}:${activeGroup?.id || 'public'}`;
    const roomChanged = prevRoomKeyRef.current !== roomKey;
    prevRoomKeyRef.current = roomKey;

    const el = chatScrollRef.current;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 180;
    if (roomChanged || nearBottom) {
      requestAnimationFrame(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: roomChanged ? 'auto' : 'smooth' });
      });
    }
  }, [publicMessages.length, groupMessages.length, stageView, activeGroup?.id]);

  // Fetch sender profiles for avatars & frames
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
    } catch (err: any) {
      setAuthError(err?.message || 'Gagal masuk dengan Google.');
    } finally {
      setAuthActionBusy(false);
    }
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setChatError(null);
    setUploadingPhoto(true);
    try {
      const compressed = await compressImageFileToDataUrl(file, 760, 760, 125000);
      setStagedPhotoUrl(compressed);
      setShowStickerTray(false);
    } catch (err: any) {
      setChatError(err?.message || 'Gagal memproses foto.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const dispatchMessage = async (opts: { text?: string; imageUrl?: string; stickerId?: string }) => {
    if (!myProfile) return;
    if (stageView === 'group_chat' && (!activeGroup || !isGroupMember)) {
      setChatError('Tunggu sebentar hingga keanggotaan grup selesai diverifikasi.');
      return;
    }
    const targetGroupId = stageView === 'group_chat' && activeGroup ? activeGroup.id : undefined;
    setChatError(null);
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
        expToastTimerRef.current = setTimeout(() => setExpToast(null), 3200);
      }
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: any) {
      setChatError(formatFriendlyError(err, 'Gagal mengirim pesan.'));
    } finally {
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
    } catch (err: any) {
      setChatError(formatFriendlyError(err, 'Gagal menghapus pesan.'));
    }
  };

  const handleSubmitChatForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim() && !stagedPhotoUrl) return;
    await dispatchMessage({
      text: draftText,
      imageUrl: stagedPhotoUrl
    });
  };

  const handleSendSticker = async (stickerId: string) => {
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
      setStageView('group_chat');
      setMobilePane('stage');
      setGroupModalMode(null);
      setNewGroupName('');
      setNewGroupDesc('');
      setNewGroupInviteCode('');
    } catch (err: any) {
      setGroupError(formatFriendlyError(err, 'Gagal membuat grup.'));
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleJoinGroup = async (groupId: string, inviteCode?: string) => {
    if (!myProfile) return;
    const trimmedId = groupId.trim();
    if (activeGroup?.id === trimmedId && isGroupMember) {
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
        inviteCode
      });
      setActiveGroup(joined);
      setIsGroupMember(true);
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
    } catch (err: any) {
      const msg = formatFriendlyError(err, 'Gagal bergabung ke grup.');
      setGroupError(msg);
      // Surface join errors when triggered from sidebar/rail (especially private groups needing invite code)
      if (!groupModalMode) {
        setJoinGroupIdInput(trimmedId);
        setJoinInviteInput('');
        setGroupModalMode('join');
      }
    } finally {
      setJoiningGroup(false);
    }
  };

  // ==================== 1. LOADING SCREEN ====================
  if (enteringLoading || authLoading) {
    return (
      <div className="fixed inset-0 z-50 jst-room-surface flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gray-900 text-white flex items-center justify-center shadow-lg">
            <MessageCircle className="size-8" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-gray-900">JST Room Chat</h1>
            <p className="text-sm text-gray-500">
              Menghubungkan ke ruang diskusi &amp; panggilan grup...
            </p>
          </div>
          <div className="w-48 h-1.5 mx-auto bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-gray-900 rounded-full animate-[pulse_1s_ease-in-out_infinite] w-2/3 mx-auto" />
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2A. BANNED USER LOCKOUT (checked before !myProfile fallback) ====================
  if (authUser && myBan && !isVerifiedAdmin) {
    return (
      <div className="fixed inset-0 z-50 jst-room-surface flex flex-col items-center justify-center p-6 bg-gray-50">
        <div className="w-full max-w-md bg-white border border-red-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-lg">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-600 text-white flex items-center justify-center">
            <Ban className="size-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-gray-900">Akun Anda Diblokir dari APK JST</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Akses Anda ke JST-OSINT, Room Chat, dan Marketplace telah dinonaktifkan oleh Admin (DAO SURGAWI).
            </p>
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
              Alasan: <strong>{myBan.reason}</strong>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void signOutAccount()}
              className="flex-1 min-h-[44px] px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              Keluar Akun Google
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 min-h-[44px] px-4 py-2 border border-gray-200 hover:bg-gray-50 text-gray-800 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2. CLEAN SIGN-IN SCREEN ====================
  if (!authUser || !myProfile) {
    return (
      <div className="fixed inset-0 z-50 jst-room-surface flex flex-col">
        <header className="h-16 border-b border-gray-200 px-4 sm:px-6 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gray-900 text-white flex items-center justify-center">
              <MessageCircle className="size-5" />
            </div>
            <span className="font-bold text-base text-gray-900">JST Room Chat</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="min-h-[40px] px-3.5 py-2 border border-gray-200 hover:bg-gray-50 rounded-lg text-xs font-semibold text-gray-800 flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="size-4" />
              <span>Kembali</span>
            </button>
          )}
        </header>

        {showExitConfirm && onClose && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowExitConfirm(false)}
          >
            <div
              className="w-full max-w-sm bg-white border border-gray-200 rounded-2xl p-6 space-y-5 shadow-2xl text-gray-900 text-center"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-sm font-semibold text-gray-900 leading-relaxed">
                Apakah anda ingin keluar dari mode chat room?
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowExitConfirm(false);
                    onClose();
                  }}
                  className="min-h-[42px] px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(false)}
                  className="min-h-[42px] px-4 py-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-900 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
                >
                  No
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex-1 flex items-center justify-center p-4 bg-gray-50">
          <div className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-gray-900 text-white flex items-center justify-center">
                <MessageCircle className="size-6" />
              </div>
              <h2 className="text-xl font-bold text-gray-900">Masuk ke JST Room Chat</h2>
              <p className="text-sm text-gray-600 leading-relaxed">
                Ruang diskusi publik, grup publik/privat dengan voice &amp; video call hingga 5 orang, profil kustom, kirim foto &amp; stiker, serta sistem level kultivasi.
              </p>
            </div>

            {authError && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700 whitespace-pre-line select-text break-words leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="button"
              disabled={authActionBusy}
              onClick={() => void handleSignIn()}
              className="w-full min-h-[48px] px-5 py-3 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <LogIn className="size-4" />
              <span>{authActionBusy ? 'Membuka Google Sign-In...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Banned lockout is handled above before sign-in screen fallback.

  // ==================== 3. DISCORD + WHATSAPP HYBRID WORKSPACE ====================
  const bannedUidSet = new Set<string>(bannedUsers.map((b) => b.uid));
  const myProgress = calculateCultivationProgress(myProfile.exp, myProfile.isDaoSovereign);
  const filteredGroups = groups.filter((g) => {
    if (!groupSearch.trim()) return true;
    return g.name.toLowerCase().includes(groupSearch.trim().toLowerCase());
  });

  const activeMessages = stageView === 'group_chat' ? groupMessages : publicMessages;
  const isChatStage = stageView === 'public_chat' || stageView === 'group_chat';

  const stageTitle =
    stageView === 'public_chat'
      ? 'Ruang Diskusi Publik'
      : stageView === 'group_chat'
        ? activeGroup?.name || 'Obrolan Grup'
        : stageView === 'group_call'
          ? `Panggilan Grup · ${activeGroup?.name || ''}`
          : stageView === 'profile'
            ? 'Nameplate, Level & Peringkat'
            : stageView === 'marketplace'
              ? 'Marketplace Online JST'
              : stageView === 'moderation'
                ? 'Panel Admin · Banned Pengguna'
                : 'Toko Bingkai Profil (QRIS)';

  const renderChatBubbles = () => {
    if (activeMessages.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center py-16 text-center px-4">
          <div className="w-12 h-12 rounded-2xl bg-gray-100 text-gray-500 flex items-center justify-center mb-3">
            <MessageCircle className="size-6" />
          </div>
          <p className="text-sm font-semibold text-gray-800">Belum ada pesan di sini</p>
          <p className="text-xs text-gray-500 mt-1 max-w-xs">
            Mulai percakapan dengan mengirim teks, foto, atau stiker untuk memperoleh +25 EXP kultivasi.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-3.5">
        {activeMessages.map((msg) => {
          const cachedSender = profileCache[msg.senderUid];
          const isMine = msg.senderUid === myProfile.uid;
          const canDelete =
            isMine ||
            isVerifiedAdmin ||
            (stageView === 'group_chat' && activeGroup?.ownerUid === myProfile.uid);
          const effectiveLevel = msg.isDaoSovereign ? 99999 : msg.senderLevel;
          const realmInfo = getRealmForLevel(effectiveLevel, msg.isDaoSovereign);
          const activeFrame = cachedSender?.equippedFrame || msg.senderFrame;
          const activeAvatar = cachedSender?.avatarUrl || '';
          const activeName = cachedSender?.displayName || cachedSender?.username || msg.senderName;
          const safePhoto = sanitizeSafeMediaUrl(msg.imageUrl, 140000);
          const sticker = msg.stickerId ? getStickerById(msg.stickerId) : undefined;
          const isPureSticker = msg.messageType === 'sticker' && Boolean(sticker) && !msg.text;

          return (
            <div
              key={msg.id}
              className={`flex items-end gap-2.5 group ${isMine ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar with Animated Frame */}
              <button
                type="button"
                onClick={() => void handleOpenSenderProfile(msg.senderUid)}
                className="shrink-0 cursor-pointer mb-0.5"
                title={`Lihat profil ${activeName}`}
              >
                <LuxuryAvatarFrame
                  avatarUrl={activeAvatar}
                  username={activeName}
                  frameId={activeFrame}
                  size="xs"
                  isDaoSovereign={msg.isDaoSovereign}
                />
              </button>

              <div className={`max-w-[78%] sm:max-w-[68%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                {/* Sender Name & Level Metadata */}
                <div className={`flex flex-wrap items-center gap-1.5 mb-1 px-1 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                  <button
                    type="button"
                    onClick={() => void handleOpenSenderProfile(msg.senderUid)}
                    className="text-xs font-semibold text-gray-900 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>{activeName}</span>
                    {msg.isDaoSovereign && <Crown className="size-3.5 text-amber-500 shrink-0" />}
                  </button>
                  <span
                    className={`text-[11px] font-medium ${
                      msg.isDaoSovereign ? 'text-amber-700 font-semibold' : 'text-gray-500'
                    }`}
                  >
                    Lv. {effectiveLevel} · {msg.senderRealm || realmInfo.realmName}
                  </span>
                </div>

                {/* Bubble Container or Frameless Sticker */}
                <div className={`flex items-end gap-1.5 ${isMine ? 'flex-row-reverse' : 'flex-row'}`}>
                  {isPureSticker && sticker ? (
                    <div className="flex flex-col gap-1">
                      {msg.replyToName && (
                        <div className="px-2.5 py-1 bg-white/90 border border-gray-200 border-l-2 border-l-gray-500 rounded-lg text-[11px] text-gray-700 shadow-2xs">
                          <div className="font-semibold text-gray-900">{msg.replyToName}</div>
                          <div className="truncate max-w-[200px]">{msg.replyToSnippet}</div>
                        </div>
                      )}
                      <div
                        className="px-4 py-3 rounded-2xl border border-gray-200 shadow-xs flex flex-col items-center justify-center min-w-[116px] select-none"
                        style={{
                          background: `linear-gradient(135deg, ${sticker.bgFrom}, ${sticker.bgTo})`
                        }}
                      >
                        <span className="text-4xl leading-none">{sticker.badge}</span>
                        <span
                          className="mt-1.5 text-[11px] font-extrabold tracking-wide uppercase"
                          style={{ color: sticker.accent }}
                        >
                          {sticker.caption}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`px-3.5 py-2.5 rounded-2xl shadow-2xs space-y-2 ${
                        isMine
                          ? 'bg-emerald-50 border border-emerald-200 text-gray-900 rounded-br-sm'
                          : 'bg-white border border-gray-200 text-gray-900 rounded-bl-sm'
                      }`}
                    >
                      {msg.replyToName && (
                        <div className="px-2.5 py-1.5 bg-black/5 border-l-2 border-gray-400 rounded-r-md text-[11px] text-gray-700">
                          <div className="font-semibold text-gray-900">{msg.replyToName}</div>
                          <div className="truncate max-w-[220px]">{msg.replyToSnippet}</div>
                        </div>
                      )}

                      {safePhoto && (
                        <button
                          type="button"
                          onClick={() => setZoomedImageUrl(safePhoto)}
                          className="block rounded-xl overflow-hidden border border-gray-200 cursor-zoom-in"
                        >
                          <img
                            src={safePhoto}
                            alt="Lampiran foto"
                            className="max-h-64 w-auto object-cover"
                          />
                        </button>
                      )}

                      {msg.text && (
                        <p className="text-sm text-gray-900 whitespace-pre-wrap break-words leading-relaxed">
                          {msg.text}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Quick Timestamp + Actions */}
                  <div className="flex flex-col items-center gap-1 pb-0.5 shrink-0">
                    <span className="text-[10px] text-gray-400 tabular-nums">
                      {formatMessageTime(msg.createdAtMs)}
                    </span>
                    <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() =>
                          setReplyTo({
                            name: activeName,
                            snippet: msg.text || (safePhoto ? '[Foto]' : sticker ? `[Stiker ${sticker.caption}]` : '')
                          })
                        }
                        title="Balas"
                        className="p-1 text-gray-400 hover:text-gray-800 rounded cursor-pointer"
                      >
                        <Reply className="size-3.5" />
                      </button>
                      {canDelete && (
                        confirmDeleteMsgId === msg.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg.id)}
                            onBlur={() => setConfirmDeleteMsgId(null)}
                            className="px-1.5 py-0.5 bg-red-600 text-white text-[10px] font-bold rounded cursor-pointer"
                          >
                            Hapus?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg.id)}
                            title="Hapus"
                            className="p-1 text-gray-400 hover:text-red-600 rounded cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={chatBottomRef} />
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 jst-room-surface flex flex-col md:flex-row overflow-hidden">
      {/* FAR-LEFT WORKSPACE RAIL (Discord-inspired Server Switcher, Clean Light) */}
      <aside className="hidden md:flex w-[72px] shrink-0 bg-gray-100 border-r border-gray-200 flex-col items-center py-3 gap-2.5 overflow-y-auto">
        {/* JST Public Room Home */}
        <button
          type="button"
          onClick={() => {
            setActiveGroup(null);
            setStageView('public_chat');
          }}
          title="Ruang Diskusi Publik JST"
          className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all cursor-pointer shrink-0 ${
            stageView === 'public_chat'
              ? 'bg-gray-900 text-white shadow-sm'
              : 'bg-white text-gray-800 border border-gray-200 hover:bg-gray-900 hover:text-white'
          }`}
        >
          <MessageCircle className="size-5" />
        </button>

        <div className="w-8 h-px bg-gray-300 my-0.5 shrink-0" />

        {/* Group Icons */}
        <div className="flex-1 flex flex-col items-center gap-2 overflow-y-auto no-scrollbar w-full px-2">
          {groups.map((grp) => {
            const isSelected = activeGroup?.id === grp.id;
            const initial = grp.name.trim().slice(0, 2).toUpperCase() || 'GR';
            const liveCallCount = countLiveCallParticipants(grp);
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => void handleJoinGroup(grp.id)}
                title={grp.name}
                className={`relative w-12 h-12 rounded-2xl text-xs font-bold flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                  isSelected
                    ? 'bg-gray-900 text-white shadow-sm'
                    : 'bg-white text-gray-800 border border-gray-200 hover:border-gray-400'
                }`}
              >
                <span>{initial}</span>
                {liveCallCount > 0 && (
                  <span
                    className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-gray-100"
                    title={`Panggilan aktif (${liveCallCount}/${MAX_GROUP_CALL_PARTICIPANTS})`}
                  />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setGroupModalMode('create')}
            title="Buat Grup Baru"
            className="w-12 h-12 rounded-2xl bg-white border border-dashed border-gray-300 hover:border-gray-900 text-gray-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <Plus className="size-5" />
          </button>
        </div>

        <div className="w-8 h-px bg-gray-300 my-0.5 shrink-0" />

        {/* Bottom Rail Shortcuts */}
        <button
          type="button"
          onClick={() => {
            setActiveGroup(null);
            setStageView('marketplace');
          }}
          title="Marketplace Online JST"
          className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
            stageView === 'marketplace'
              ? 'bg-gray-900 text-white'
              : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <Store className="size-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveGroup(null);
            setStageView('store');
          }}
          title="Toko Bingkai (QRIS)"
          className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
            stageView === 'store'
              ? 'bg-gray-900 text-white'
              : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <Sparkles className="size-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveGroup(null);
            setStageView('profile');
          }}
          title="Nameplate & Profil Saya"
          className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
            stageView === 'profile'
              ? 'bg-gray-900 text-white'
              : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-50'
          }`}
        >
          <UserCircle2 className="size-5" />
        </button>

        {isVerifiedAdmin && (
          <button
            type="button"
            onClick={() => {
              setActiveGroup(null);
              setStageView('moderation');
            }}
            title="Panel Admin · Banned Pengguna"
            className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
              stageView === 'moderation'
                ? 'bg-red-600 text-white'
                : 'bg-white text-red-600 border border-red-200 hover:bg-red-50'
            }`}
          >
            <ShieldAlert className="size-4" />
          </button>
        )}

        {onClose && (
          <button
            type="button"
            onClick={() => setShowExitConfirm(true)}
            title="Kembali ke JST-OSINT"
            className="w-11 h-11 rounded-xl bg-white border border-gray-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-gray-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="size-4" />
          </button>
        )}
      </aside>

      {/* MIDDLE CHANNEL & CHAT SIDEBAR (Discord Channels + WhatsApp Chat List) */}
      <aside
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden md:flex'
        } w-full md:w-72 shrink-0 bg-gray-50 border-r border-gray-200 flex-col h-full`}
      >
        {/* Top Brand / Back Bar */}
        <div className="h-16 px-4 border-b border-gray-200 bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <MessageCircle className="size-5 text-gray-900 shrink-0" />
            <span className="font-bold text-sm text-gray-900 truncate">JST Room Chat</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="md:hidden min-h-[38px] px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold text-gray-800 flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Keluar</span>
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-5">
          {/* Active Group Channels OR Public Channels */}
          {activeGroup && isGroupMember ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setActiveGroup(null);
                  setStageView('public_chat');
                }}
                className="text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center gap-1.5 px-1 cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                <span>Semua Ruang &amp; Grup</span>
              </button>

              <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-gray-900 truncate">{activeGroup.name}</span>
                  {activeGroup.visibility === 'private' ? (
                    <Lock className="size-3.5 text-amber-600 shrink-0" />
                  ) : (
                    <Globe className="size-3.5 text-emerald-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-gray-500 line-clamp-2">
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
                  className="w-full min-h-[34px] px-2.5 py-1 bg-gray-50 border border-gray-200 hover:bg-gray-100 rounded-lg text-[11px] font-medium text-gray-700 flex items-center justify-between cursor-pointer"
                >
                  <span className="truncate">ID: {activeGroup.id}</span>
                  {copiedGroupId ? (
                    <Check className="size-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="size-3.5 text-gray-500 shrink-0" />
                  )}
                </button>
              </div>

              <div className="space-y-1">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Saluran Grup
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStageView('group_chat');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    stageView === 'group_chat'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <Hash className="size-4 shrink-0" />
                  <span>obrolan-grup</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStageView('group_call');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    stageView === 'group_call'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Volume2 className="size-4 shrink-0" />
                    <span>Voice &amp; Video Call</span>
                  </span>
                  <span
                    className={`text-xs tabular-nums ${
                      stageView === 'group_call' ? 'text-gray-200' : 'text-emerald-700 font-semibold'
                    }`}
                  >
                    {countLiveCallParticipants(activeGroup)}/{MAX_GROUP_CALL_PARTICIPANTS}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Saluran Utama */}
              <div className="space-y-1">
                <div className="px-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  Saluran Utama
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null);
                    setStageView('public_chat');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    stageView === 'public_chat'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <Hash className="size-4 shrink-0" />
                  <span>ruang-diskusi-publik</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null);
                    setStageView('marketplace');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    stageView === 'marketplace'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <Store className="size-4 shrink-0" />
                  <span>Marketplace Online</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null);
                    setStageView('profile');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    stageView === 'profile'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <Trophy className="size-4 shrink-0" />
                  <span>Nameplate &amp; Level</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveGroup(null);
                    setStageView('store');
                    setMobilePane('stage');
                  }}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                    stageView === 'store'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-700 hover:bg-gray-200/70'
                  }`}
                >
                  <Sparkles className="size-4 shrink-0" />
                  <span>Toko Bingkai (QRIS)</span>
                </button>

                {isVerifiedAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveGroup(null);
                      setStageView('moderation');
                      setMobilePane('stage');
                    }}
                    className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                      stageView === 'moderation'
                        ? 'bg-red-600 text-white'
                        : 'text-red-700 hover:bg-red-50'
                    }`}
                  >
                    <ShieldAlert className="size-4 shrink-0" />
                    <span>Admin Banned</span>
                  </button>
                )}
              </div>

              {/* WhatsApp-style Group List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                    Grup Publik &amp; Privat
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setGroupError(null);
                        setGroupModalMode('join');
                      }}
                      title="Gabung via ID/Kode"
                      className="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-200 rounded-lg cursor-pointer"
                    >
                      <KeyRound className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setGroupError(null);
                        setGroupModalMode('create');
                      }}
                      title="Buat Grup Baru"
                      className="p-1.5 text-gray-600 hover:text-gray-900 hover:bg-gray-200 rounded-lg cursor-pointer"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="size-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={groupSearch}
                    onChange={(e) => setGroupSearch(e.target.value)}
                    placeholder="Cari nama grup..."
                    className="w-full min-h-[38px] pl-8 pr-3 py-1.5 bg-white border border-gray-200 focus:border-gray-400 rounded-xl text-xs text-gray-900 outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  {loadingGroups ? (
                    <p className="px-2 text-xs text-gray-500">Memuat daftar grup...</p>
                  ) : filteredGroups.length === 0 ? (
                    <p className="px-2 text-xs text-gray-500">
                      Belum ada grup. Tekan <strong>+</strong> untuk membuat grup baru.
                    </p>
                  ) : (
                    filteredGroups.map((grp) => (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => void handleJoinGroup(grp.id)}
                        className="w-full p-2.5 bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 rounded-xl flex items-center gap-2.5 text-left cursor-pointer transition-colors"
                      >
                        <div className="w-10 h-10 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {grp.name.trim().slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-gray-900 truncate">
                              {grp.name}
                            </span>
                            {grp.visibility === 'private' ? (
                              <Lock className="size-3 text-amber-600 shrink-0" />
                            ) : (
                              <Globe className="size-3 text-emerald-600 shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-gray-500 mt-0.5 tabular-nums">
                            <span>{grp.memberCount} anggota</span>
                            <span className="flex items-center gap-1 text-emerald-700 font-medium">
                              <PhoneCall className="size-3" />
                              {countLiveCallParticipants(grp)}/{MAX_GROUP_CALL_PARTICIPANTS}
                            </span>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Bottom Profile Bar (Discord-style User Footer) */}
        <div className="p-3 border-t border-gray-200 bg-white flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setStageView('profile');
              setMobilePane('stage');
            }}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <LuxuryAvatarFrame
              avatarUrl={myProfile.avatarUrl}
              username={myProfile.username}
              frameId={myProfile.equippedFrame}
              size="xs"
              isDaoSovereign={myProfile.isDaoSovereign}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-gray-900 truncate flex items-center gap-1">
                <span>{myProfile.displayName || myProfile.username}</span>
                {myProfile.isDaoSovereign && <Crown className="size-3 text-amber-500 shrink-0" />}
              </div>
              <div className="text-[11px] text-gray-500 truncate">
                Lv. {myProgress.level} · {myProgress.realmName}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void signOutAccount()}
            title="Keluar Akun"
            className="p-2 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded-lg cursor-pointer shrink-0"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>

      {/* MAIN RIGHT STAGE */}
      <main
        className={`${
          mobilePane === 'stage' ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col h-full min-w-0 bg-white`}
      >
        {/* Top Stage Header */}
        <header className="h-16 px-3 sm:px-5 border-b border-gray-200 bg-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Mobile back to channel/group list */}
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className="md:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-gray-200 text-gray-800 hover:bg-gray-50 cursor-pointer shrink-0"
              aria-label="Daftar Saluran & Grup"
            >
              <Users className="size-4" />
            </button>

            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 truncate flex items-center gap-2">
                {isChatStage && <Hash className="size-4 text-gray-500 shrink-0" />}
                {stageView === 'group_call' && <Volume2 className="size-4 text-emerald-600 shrink-0" />}
                {stageView === 'profile' && <UserCircle2 className="size-4 text-gray-700 shrink-0" />}
                {stageView === 'marketplace' && <Store className="size-4 text-gray-800 shrink-0" />}
                {stageView === 'moderation' && <ShieldAlert className="size-4 text-red-600 shrink-0" />}
                {stageView === 'store' && <Sparkles className="size-4 text-amber-500 shrink-0" />}
                <span className="truncate">{stageTitle}</span>
              </h2>
              <p className="text-[11px] text-gray-500 truncate">
                {isChatStage
                  ? `Menampilkan hingga ${MAX_CHAT_VISIBLE_LIMIT} pesan terbaru`
                  : stageView === 'group_call'
                    ? `Maksimal ${MAX_GROUP_CALL_PARTICIPANTS} peserta aktif per panggilan`
                    : stageView === 'profile'
                      ? 'Ubah Nameplate Discord, aktivitas, role & bingkai'
                      : stageView === 'marketplace'
                        ? 'Jual beli barang dan jasa online sesama pengguna JST'
                        : stageView === 'moderation'
                          ? 'Kelola pemblokiran akses APK JST untuk akun bermasalah'
                          : 'Aktivasi 65 bingkai animasi Rp 15.000 via QRIS'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {expToast && (
              <span className="inline-flex items-center px-2 sm:px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] sm:text-xs font-semibold text-emerald-700 max-w-[140px] sm:max-w-none truncate">
                {expToast}
              </span>
            )}

            {/* Quick toggle to group call inside a group */}
            {stageView === 'group_chat' && activeGroup && (
              <button
                type="button"
                onClick={() => setStageView('group_call')}
                className="min-h-[40px] px-3 py-1.5 border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-semibold text-gray-900 flex items-center gap-1.5 cursor-pointer"
              >
                <PhoneCall className="size-3.5 text-emerald-600" />
                <span className="hidden sm:inline">
                  Call ({countLiveCallParticipants(activeGroup)}/{MAX_GROUP_CALL_PARTICIPANTS})
                </span>
              </button>
            )}
            {stageView === 'group_call' && activeGroup && (
              <button
                type="button"
                onClick={() => setStageView('group_chat')}
                className="min-h-[40px] px-3 py-1.5 border border-gray-200 hover:bg-gray-50 rounded-xl text-xs font-semibold text-gray-900 flex items-center gap-1.5 cursor-pointer"
              >
                <Hash className="size-3.5" />
                <span>Chat Grup</span>
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={() => setShowExitConfirm(true)}
                title="Kembali ke JST-OSINT"
                className="min-h-[40px] px-3 py-1.5 border border-gray-200 hover:bg-gray-100 rounded-xl text-xs font-semibold text-gray-800 flex items-center gap-1.5 cursor-pointer"
              >
                <X className="size-4" />
                <span className="hidden sm:inline">Tutup</span>
              </button>
            )}
          </div>
        </header>

        {/* Stage Content Body */}
        {isChatStage ? (
          <>
            {/* Scrollable WhatsApp-style Message Feed */}
            <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#F6F7F9]">
              {renderChatBubbles()}
            </div>

            {/* Sticker Picker Tray */}
            {showStickerTray && (
              <div className="border-t border-gray-200 bg-white p-3 sm:p-4 max-h-60 overflow-y-auto">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-bold text-gray-800">Pilih Stiker JST</span>
                  <button
                    type="button"
                    onClick={() => setShowStickerTray(false)}
                    className="text-xs text-gray-500 hover:text-gray-900 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                  {JST_CHAT_STICKERS.map((stk) => (
                    <button
                      key={stk.id}
                      type="button"
                      disabled={sendingMsg}
                      onClick={() => void handleSendSticker(stk.id)}
                      className="p-2.5 rounded-xl border border-gray-200 hover:border-gray-400 flex flex-col items-center justify-center gap-1 cursor-pointer transition-transform active:scale-95"
                      style={{
                        background: `linear-gradient(135deg, ${stk.bgFrom}, ${stk.bgTo})`
                      }}
                    >
                      <span className="text-2xl leading-none">{stk.badge}</span>
                      <span
                        className="text-[10px] font-bold tracking-tight uppercase truncate max-w-full"
                        style={{ color: stk.accent }}
                      >
                        {stk.caption}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Staged Photo Preview */}
            {stagedPhotoUrl && (
              <div className="border-t border-gray-200 bg-gray-50 px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={stagedPhotoUrl}
                    alt="Pratinjau foto"
                    className="h-14 w-14 object-cover rounded-lg border border-gray-200"
                  />
                  <span className="text-xs font-medium text-gray-700 truncate">
                    Foto siap dikirim (bisa ditambah keterangan)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStagedPhotoUrl('')}
                  className="p-2 text-gray-500 hover:text-red-600 cursor-pointer"
                  aria-label="Hapus lampiran foto"
                >
                  <X className="size-4" />
                </button>
              </div>
            )}

            {/* Reply Strip */}
            {replyTo && (
              <div className="border-t border-gray-200 bg-gray-50 px-4 py-2 flex items-center justify-between gap-2 text-xs text-gray-700">
                <span className="truncate">
                  Membalas <strong className="text-gray-900">{replyTo.name}</strong>: {replyTo.snippet}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  className="text-gray-500 hover:text-gray-900 font-semibold cursor-pointer shrink-0"
                >
                  Batal
                </button>
              </div>
            )}

            {chatError && (
              <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
                {chatError}
              </div>
            )}

            {/* WhatsApp-style Composer Bar */}
            <form
              onSubmit={handleSubmitChatForm}
              className="p-2.5 sm:p-3 border-t border-gray-200 bg-white flex items-center gap-2 shrink-0"
            >
              <input
                ref={photoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handlePickPhoto(e)}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => setShowStickerTray((p) => !p)}
                title="Kirim Stiker"
                className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center cursor-pointer transition-colors shrink-0 ${
                  showStickerTray
                    ? 'bg-gray-900 text-white'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                <Smile className="size-5" />
              </button>

              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => photoInputRef.current?.click()}
                title="Kirim Foto"
                className="min-h-[44px] min-w-[44px] rounded-full text-gray-600 hover:bg-gray-100 hover:text-gray-900 flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <ImagePlus className="size-5" />
              </button>

              <input
                type="text"
                maxLength={1000}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder={
                  uploadingPhoto
                    ? 'Mengompres foto...'
                    : stageView === 'group_chat' && activeGroup
                      ? `Kirim pesan ke ${activeGroup.name}...`
                      : 'Ketik pesan di ruang diskusi publik...'
                }
                className="flex-1 min-h-[44px] px-4 py-2 bg-gray-100 border border-transparent focus:border-gray-300 focus:bg-white rounded-full text-sm text-gray-900 placeholder:text-gray-500 outline-none"
              />

              <button
                type="submit"
                disabled={sendingMsg || uploadingPhoto || (!draftText.trim() && !stagedPhotoUrl)}
                aria-label="Kirim Pesan"
                className="min-h-[44px] min-w-[44px] px-3 sm:px-4 bg-gray-900 hover:bg-gray-800 disabled:opacity-40 text-white text-xs font-semibold rounded-full flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Send className="size-4" />
                <span className="hidden sm:inline">{sendingMsg ? 'Mengirim' : 'Kirim'}</span>
              </button>
            </form>
          </>
        ) : stageView === 'group_call' && activeGroup ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F7F9]">
            <WebRtcCallRoom
              group={activeGroup}
              myProfile={myProfile}
              isVerifiedAdmin={isVerifiedAdmin}
            />
          </div>
        ) : stageView === 'profile' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F7F9]">
            <div className="max-w-5xl mx-auto">
              <ProfileEditorPanel
                myProfile={myProfile}
                isVerifiedAdmin={isVerifiedAdmin}
                bannedUids={bannedUidSet}
                onOpenFrameStore={(frameId) => {
                  setPreselectedFrameId(frameId || null);
                  setStageView('store');
                }}
              />
            </div>
          </div>
        ) : stageView === 'marketplace' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F7F9]">
            <div className="max-w-5xl mx-auto">
              <MarketplacePanel
                myProfile={myProfile}
                isVerifiedAdmin={isVerifiedAdmin}
                onInspectSeller={(uid) => void handleOpenSenderProfile(uid)}
              />
            </div>
          </div>
        ) : stageView === 'moderation' && isVerifiedAdmin ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F7F9]">
            <div className="max-w-5xl mx-auto">
              <AdminBanPanel
                myProfile={myProfile}
                isVerifiedAdmin={isVerifiedAdmin}
                bannedUsers={bannedUsers}
                onInspectProfile={(prof) => setInspectedProfile(prof)}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#F6F7F9]">
            <div className="max-w-5xl mx-auto">
              <FrameStoreQrisPanel
                myProfile={myProfile}
                isVerifiedAdmin={isVerifiedAdmin}
                preselectedFrameId={preselectedFrameId}
                onClearPreselected={() => setPreselectedFrameId(null)}
              />
            </div>
          </div>
        )}
      </main>

      {/* CREATE / JOIN GROUP MODAL */}
      {groupModalMode && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setGroupModalMode(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-gray-200 rounded-2xl p-6 space-y-4 shadow-2xl text-gray-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">
                {groupModalMode === 'create' ? 'Buat Grup Baru' : 'Gabung Grup via ID / Kode'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalMode(null)}
                className="p-1.5 text-gray-500 hover:text-gray-900 rounded-lg cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {groupError && (
              <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">
                {groupError}
              </div>
            )}

            {groupModalMode === 'create' ? (
              <form onSubmit={handleCreateGroup} className="space-y-3.5">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Nama grup (mis. Ruang Santai)"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-sm text-gray-900 outline-none"
                />
                <input
                  type="text"
                  maxLength={160}
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Deskripsi singkat grup"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility('public')}
                    className={`min-h-[42px] px-3 py-2 border text-xs font-semibold rounded-xl cursor-pointer ${
                      newGroupVisibility === 'public'
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Grup Publik
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewGroupVisibility('private')}
                    className={`min-h-[42px] px-3 py-2 border text-xs font-semibold rounded-xl cursor-pointer ${
                      newGroupVisibility === 'private'
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-200 bg-white text-gray-700'
                    }`}
                  >
                    Grup Privat
                  </button>
                </div>
                {newGroupVisibility === 'private' && (
                  <input
                    type="text"
                    required
                    minLength={4}
                    maxLength={32}
                    value={newGroupInviteCode}
                    onChange={(e) => setNewGroupInviteCode(e.target.value)}
                    placeholder="Kode undangan privat (min. 4 karakter)"
                    className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none"
                  />
                )}
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="w-full min-h-[46px] bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {creatingGroup ? 'Membuat Grup...' : 'Buat & Masuk Grup'}
                </button>
              </form>
            ) : (
              <div className="space-y-3.5">
                <input
                  type="text"
                  value={joinGroupIdInput}
                  onChange={(e) => setJoinGroupIdInput(e.target.value)}
                  placeholder="Tempel ID Grup (mis. grp_...)"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none"
                />
                <input
                  type="text"
                  value={joinInviteInput}
                  onChange={(e) => setJoinInviteInput(e.target.value)}
                  placeholder="Kode undangan (wajib jika grup privat)"
                  className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-xl text-xs text-gray-900 outline-none"
                />
                <button
                  type="button"
                  disabled={joiningGroup || !joinGroupIdInput.trim()}
                  onClick={() => void handleJoinGroup(joinGroupIdInput, joinInviteInput)}
                  className="w-full min-h-[46px] bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {joiningGroup ? 'Bergabung...' : 'Gabung Sekarang'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHOTO LIGHTBOX MODAL */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomedImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedImageUrl(null)}
            className="absolute top-4 right-4 min-h-[42px] min-w-[42px] rounded-full bg-white text-gray-900 flex items-center justify-center cursor-pointer"
            aria-label="Tutup Foto"
          >
            <X className="size-5" />
          </button>
          <img
            src={zoomedImageUrl}
            alt="Foto diperbesar"
            className="max-w-full max-h-[85vh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      <PublicProfileModal
        profile={inspectedProfile}
        onClose={() => setInspectedProfile(null)}
        viewerIsDaoAdmin={isVerifiedAdmin}
        adminUid={myProfile.uid}
        bannedUids={bannedUidSet}
      />

      {/* EXIT CHAT ROOM CONFIRMATION MODAL */}
      {showExitConfirm && onClose && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowExitConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-white border border-gray-200 rounded-2xl p-6 space-y-5 shadow-2xl text-gray-900 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-semibold text-gray-900 leading-relaxed">
              Apakah anda ingin keluar dari mode chat room?
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowExitConfirm(false);
                  onClose();
                }}
                className="min-h-[42px] px-4 py-2 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="min-h-[42px] px-4 py-2 border border-gray-200 bg-white hover:bg-gray-50 text-gray-900 text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                No
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
