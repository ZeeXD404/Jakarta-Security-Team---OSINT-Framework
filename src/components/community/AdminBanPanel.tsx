import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Ban,
  Check,
  Clock,
  Crown,
  Edit3,
  Gift,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  BannedUserRecord,
  ModeratorRecord,
  MutedUserRecord,
  PublicProfile,
  TeamAdminRecord,
  addModerator,
  addTeamAdmin,
  adminUpdateUserRolesAndExp,
  assignBadgeToUser,
  banUserAccount,
  deleteAchievementBadge,
  fetchLeaderboardProfiles,
  formatFriendlyError,
  formatRemainingMute,
  isMuteActive,
  muteUserAccount,
  ownerGiftFrameToUser,
  removeModerator,
  removeTeamAdmin,
  revokeBadgeFromUser,
  saveAchievementBadge,
  unbanUserAccount,
  unmuteUserAccount
} from '../../services/communityService';
import {
  AchievementBadgeRecord,
  BADGE_GLOW_OPTIONS,
  BADGE_ICON_OPTIONS,
  BADGE_PRESET_TEMPLATES,
  BADGE_SHAPE_OPTIONS,
  BADGE_SPEED_OPTIONS,
  BADGE_STYLE_OPTIONS,
  BadgeAnimationSpeed,
  BadgeAnimationStyle,
  BadgeGlowLevel,
  BadgeIconKey,
  BadgeShape,
  SYSTEM_MODERATOR_BADGE,
  SYSTEM_TEAM_ADMIN_BADGE,
  SYSTEM_VIP_BADGE
} from '../../shared/achievementBadges';
import {
  PAID_FRAME_IDS,
  PaidFrameId,
  VIP_TRIAL_DAYS,
  calculateCultivationProgress,
  getFrameCatalogItem,
  getSelectableRealmMilestones,
  getTotalExpForLevel,
  isVipChibiFrameId
} from '../../shared/cultivationSystem';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';
import AchievementBadgeSvg from './AchievementBadgeSvg';
import { encodeRoleTag } from './DiscordNameplateCard';

const EXP_LV10 = getTotalExpForLevel(10);
const EXP_LV50 = getTotalExpForLevel(50);
const EXP_LV100 = getTotalExpForLevel(100);
const REALM_MILESTONES = getSelectableRealmMilestones();

type AdminTab = 'users' | 'team_admins' | 'moderators' | 'badges' | 'mutes';

interface AdminBanPanelProps {
  myProfile: PublicProfile;
  bannedUsers: BannedUserRecord[];
  teamAdmins?: TeamAdminRecord[];
  moderators: ModeratorRecord[];
  mutedUsers: MutedUserRecord[];
  allBadges: AchievementBadgeRecord[];
  userBadgesMap: Record<string, string[]>;
  isVerifiedAdmin?: boolean;
  onInspectProfile?: (profile: PublicProfile) => void;
}

/**
 * EXCLUSIVE ADMIN COMMAND CENTER — Strictly lolzedever@gmail.com ONLY.
 * Renders null immediately for any non-admin user (including Admin JST & Moderators).
 */
export default function AdminBanPanel({
  myProfile,
  bannedUsers,
  teamAdmins = [],
  moderators,
  mutedUsers,
  allBadges,
  userBadgesMap,
  isVerifiedAdmin = false,
  onInspectProfile
}: AdminBanPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Ban state
  const [manualUid, setManualUid] = useState('');
  const [manualUsername, setManualUsername] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Edit Role, Level, Realm & Gift Frame modal
  const [editingMember, setEditingMember] = useState<PublicProfile | null>(null);
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [newRoleColor, setNewRoleColor] = useState('#5865f2');
  const [newRoleName, setNewRoleName] = useState('');
  const [editExp, setEditExp] = useState<number>(0);
  const [roleBusy, setRoleBusy] = useState(false);
  const [giftFrameId, setGiftFrameId] = useState<PaidFrameId>('vip_chibi_kitsune');
  const [giftEquipNow, setGiftEquipNow] = useState(true);
  const [giftBusy, setGiftBusy] = useState(false);

  // Team Admin tab manual UID & search
  const [taUidInput, setTaUidInput] = useState('');
  const [taNameInput, setTaNameInput] = useState('');
  const [taSearch, setTaSearch] = useState('');

  // Moderator tab manual UID
  const [modUidInput, setModUidInput] = useState('');
  const [modNameInput, setModNameInput] = useState('');
  const [modSearch, setModSearch] = useState('');

  // Mute tab state
  const [muteSearch, setMuteSearch] = useState('');
  const [muteTarget, setMuteTarget] = useState<PublicProfile | null>(null);
  const [muteVal, setMuteVal] = useState('15');
  const [muteUnit, setMuteUnit] = useState<'m' | 'h' | 'd'>('m');
  const [muteReason, setMuteReason] = useState('');

  // Badge Studio state
  const [editingBadgeId, setEditingBadgeId] = useState<string | null>(null);
  const [badgeName, setBadgeName] = useState('BUG HUNTER');
  const [badgeSubtitle, setBadgeSubtitle] = useState('Penemu Celah Kritis JST');
  const [badgeStyle, setBadgeStyle] = useState<BadgeAnimationStyle>('glitch');
  const [badgeIcon, setBadgeIcon] = useState<BadgeIconKey>('bug');
  const [badgeShape, setBadgeShape] = useState<BadgeShape>('rounded');
  const [badgeGlowLevel, setBadgeGlowLevel] = useState<BadgeGlowLevel>('medium');
  const [badgePrimary, setBadgePrimary] = useState('#00f0ff');
  const [badgeSecondary, setBadgeSecondary] = useState('#ff2a6d');
  const [badgeBg, setBadgeBg] = useState('#0d1117');
  const [badgeText, setBadgeText] = useState('#f8fafc');
  const [badgeSpeed, setBadgeSpeed] = useState<BadgeAnimationSpeed>('normal');
  const [savingBadge, setSavingBadge] = useState(false);
  const [confirmDeleteBadgeId, setConfirmDeleteBadgeId] = useState<string | null>(null);

  // Assign / Revoke badge modal
  const [assigningBadge, setAssigningBadge] = useState<AchievementBadgeRecord | null>(null);
  const [assignSearch, setAssignSearch] = useState('');

  const [refreshingMembers, setRefreshingMembers] = useState(false);

  const loadMembersDirectory = async () => {
    setRefreshingMembers(true);
    try {
      const list = await fetchLeaderboardProfiles(50);
      setMembers(list);
    } catch {
      // ignore
    } finally {
      setRefreshingMembers(false);
    }
  };

  useEffect(() => {
    if (!isVerifiedAdmin) return;
    void loadMembersDirectory();
  }, [isVerifiedAdmin]);

  useEffect(() => {
    if (!isVerifiedAdmin || activeTab !== 'mutes') return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [isVerifiedAdmin, activeTab]);

  const bannedUidSet = useMemo(() => new Set(bannedUsers.map((b) => b.uid)), [bannedUsers]);
  const teamAdminUidSet = useMemo(() => new Set(teamAdmins.map((t) => t.uid)), [teamAdmins]);
  const modUidSet = useMemo(() => new Set(moderators.map((m) => m.uid)), [moderators]);
  const activeMutes = useMemo(
    () => mutedUsers.filter((m) => isMuteActive(m, nowMs)),
    [mutedUsers, nowMs]
  );
  const activeMuteByUid = useMemo(() => {
    const map: Record<string, MutedUserRecord> = {};
    for (const m of activeMutes) map[m.uid] = m;
    return map;
  }, [activeMutes]);

  const assignableBadges = useMemo(() => {
    const list = [SYSTEM_VIP_BADGE, ...allBadges];
    return list;
  }, [allBadges]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch]);

  if (!isVerifiedAdmin) return null;

  const notifyOk = (msg: string) => {
    setErrorMsg(null);
    setFeedback(msg);
  };
  const notifyErr = (err: unknown, fallback: string) => {
    setFeedback(null);
    setErrorMsg(formatFriendlyError(err, fallback));
  };

  // --- Users & Ban Handlers ---
  const handleSaveRolesAndExp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setRoleBusy(true);
    try {
      const safeExp = Number.isFinite(editExp) ? Math.max(0, Math.floor(editExp)) : 0;
      await adminUpdateUserRolesAndExp(editingMember.uid, editRoles, safeExp);
      notifyOk(`Role & EXP untuk "${editingMember.displayName || editingMember.username}" disimpan.`);
      setEditingMember(null);
      setMembers(await fetchLeaderboardProfiles(50));
    } catch (err) {
      notifyErr(err, 'Gagal memperbarui role & level.');
    } finally {
      setRoleBusy(false);
    }
  };

  const handleBan = async (uid: string, name: string, reason: string): Promise<boolean> => {
    setBusyId(uid);
    try {
      await banUserAccount({
        targetUid: uid.trim(),
        targetUsername: name.trim() || 'Pengguna JST',
        reason,
        adminUid: myProfile.uid
      });
      notifyOk(`Akun "${name}" berhasil di-banned.`);
      return true;
    } catch (err) {
      notifyErr(err, 'Gagal mem-banned akun.');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleUnban = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await unbanUserAccount(uid);
      notifyOk(`Pemblokiran "${name}" dicabut.`);
    } catch (err) {
      notifyErr(err, 'Gagal mencabut status banned.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Owner Frame Gift Handler ---
  const handleGiftFrame = async () => {
    if (!editingMember) return;
    setGiftBusy(true);
    try {
      const isVip = isVipChibiFrameId(giftFrameId);
      await ownerGiftFrameToUser({
        targetUid: editingMember.uid,
        frameId: giftFrameId,
        trialDays: isVip ? VIP_TRIAL_DAYS : undefined,
        equipNow: giftEquipNow
      });
      const cat = getFrameCatalogItem(giftFrameId);
      notifyOk(
        `Bingkai "${cat?.name || giftFrameId}" berhasil dihadiahkan ke "${editingMember.displayName || editingMember.username}" (${isVip ? `Trial ${VIP_TRIAL_DAYS} hari` : 'Permanen'}).`
      );
      setMembers(await fetchLeaderboardProfiles(50));
    } catch (err) {
      notifyErr(err, 'Gagal mengirim hadiah bingkai.');
    } finally {
      setGiftBusy(false);
    }
  };

  // --- Team Admin (Administrator JakartaSecTeam) Handlers ---
  const handlePromoteTeamAdmin = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await addTeamAdmin({
        targetUid: uid,
        targetUsername: name || 'Admin JST',
        ownerUid: myProfile.uid
      });
      notifyOk(`"${name}" resmi diangkat sebagai Administrator JakartaSecTeam.`);
      setTaUidInput('');
      setTaNameInput('');
    } catch (err) {
      notifyErr(err, 'Gagal mengangkat Administrator JakartaSecTeam.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDemoteTeamAdmin = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await removeTeamAdmin(uid);
      notifyOk(`Jabatan Administrator JakartaSecTeam untuk "${name}" resmi dicabut.`);
    } catch (err) {
      notifyErr(err, 'Gagal mencabut jabatan Administrator JakartaSecTeam.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Moderator Handlers ---
  const handlePromoteMod = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await addModerator({
        targetUid: uid,
        targetUsername: name || 'Moderator JST',
        adminUid: myProfile.uid
      });
      notifyOk(`"${name}" resmi diangkat sebagai Moderator (lencana aktif otomatis).`);
      setModUidInput('');
      setModNameInput('');
    } catch (err) {
      notifyErr(err, 'Gagal mengangkat moderator.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDemoteMod = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await removeModerator(uid);
      notifyOk(`"${name}" diberhentikan dari Moderator & lencana ditarik.`);
    } catch (err) {
      notifyErr(err, 'Gagal memberhentikan moderator.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Badge Studio Handlers ---
  const loadPreset = (preset: (typeof BADGE_PRESET_TEMPLATES)[number]) => {
    setEditingBadgeId(null);
    setBadgeName(preset.name);
    setBadgeSubtitle(preset.subtitle);
    setBadgeStyle(preset.style);
    setBadgeIcon(preset.icon);
    setBadgeShape(preset.shape || 'rounded');
    setBadgeGlowLevel(preset.glowLevel || 'medium');
    setBadgePrimary(preset.primaryColor);
    setBadgeSecondary(preset.secondaryColor);
    setBadgeBg(preset.bgColor);
    setBadgeText(preset.textColor);
    setBadgeSpeed(preset.speed);
  };

  const loadBadgeForEdit = (b: AchievementBadgeRecord) => {
    setEditingBadgeId(b.id);
    setBadgeName(b.name);
    setBadgeSubtitle(b.subtitle);
    setBadgeStyle(b.style);
    setBadgeIcon(b.icon);
    setBadgeShape(b.shape || 'rounded');
    setBadgeGlowLevel(b.glowLevel || 'medium');
    setBadgePrimary(b.primaryColor);
    setBadgeSecondary(b.secondaryColor);
    setBadgeBg(b.bgColor);
    setBadgeText(b.textColor);
    setBadgeSpeed(b.speed);
  };

  const handleSaveBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBadge(true);
    try {
      await saveAchievementBadge({
        id: editingBadgeId || undefined,
        name: badgeName,
        subtitle: badgeSubtitle,
        style: badgeStyle,
        icon: badgeIcon,
        shape: badgeShape,
        glowLevel: badgeGlowLevel,
        primaryColor: badgePrimary,
        secondaryColor: badgeSecondary,
        bgColor: badgeBg,
        textColor: badgeText,
        speed: badgeSpeed,
        adminUid: myProfile.uid
      });
      notifyOk(
        editingBadgeId
          ? `Lencana "${badgeName}" berhasil diperbarui.`
          : `Lencana baru "${badgeName}" berhasil dibuat.`
      );
      setEditingBadgeId(null);
    } catch (err) {
      notifyErr(err, 'Gagal menyimpan lencana.');
    } finally {
      setSavingBadge(false);
    }
  };

  const handleDeleteBadge = async (badgeId: string, name: string) => {
    if (confirmDeleteBadgeId !== badgeId) {
      setConfirmDeleteBadgeId(badgeId);
      return;
    }
    setConfirmDeleteBadgeId(null);
    setBusyId(badgeId);
    try {
      await deleteAchievementBadge(badgeId);
      if (editingBadgeId === badgeId) setEditingBadgeId(null);
      notifyOk(`Lencana "${name}" telah dihapus.`);
    } catch (err) {
      notifyErr(err, 'Gagal menghapus lencana.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleUserBadge = async (targetUid: string, badgeId: string) => {
    const owned = (userBadgesMap[targetUid] || []).includes(badgeId);
    setBusyId(`${targetUid}:${badgeId}`);
    try {
      if (owned) {
        await revokeBadgeFromUser({ targetUid, badgeId, adminUid: myProfile.uid });
      } else {
        await assignBadgeToUser({ targetUid, badgeId, adminUid: myProfile.uid });
      }
    } catch (err) {
      notifyErr(err, 'Gagal mengubah lencana pengguna.');
    } finally {
      setBusyId(null);
    }
  };

  // --- Mute Handlers ---
  const computeMuteMins = (): number => {
    const trimmed = muteVal.trim();
    const parsed = trimmed !== '' ? Number(trimmed) : NaN;
    const num = Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 15;
    const mult = muteUnit === 'd' ? 1440 : muteUnit === 'h' ? 60 : 1;
    return Math.min(525600, num * mult);
  };

  const handleConfirmMute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteTarget) return;
    setBusyId(muteTarget.uid);
    try {
      const mins = computeMuteMins();
      await muteUserAccount({
        targetUid: muteTarget.uid,
        targetUsername: muteTarget.displayName || muteTarget.username,
        durationMinutes: mins,
        reason: muteReason || 'Dibisukan oleh Admin JST.',
        actorUid: myProfile.uid,
        actorName: myProfile.displayName || myProfile.username
      });
      notifyOk(`${muteTarget.displayName || muteTarget.username} di-mute selama ${mins} menit.`);
      setMuteTarget(null);
      setMuteReason('');
    } catch (err) {
      notifyErr(err, 'Gagal melakukan mute.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnmute = async (uid: string, name: string) => {
    setBusyId(uid);
    try {
      await unmuteUserAccount(uid);
      notifyOk(`Mute untuk "${name}" dicabut.`);
    } catch (err) {
      notifyErr(err, 'Gagal mencabut mute.');
    } finally {
      setBusyId(null);
    }
  };

  const liveBadgeDraft = {
    name: badgeName || 'NAMA LENCANA',
    subtitle: badgeSubtitle,
    style: badgeStyle,
    icon: badgeIcon,
    shape: badgeShape,
    glowLevel: badgeGlowLevel,
    primaryColor: badgePrimary,
    secondaryColor: badgeSecondary,
    bgColor: badgeBg,
    textColor: badgeText,
    speed: badgeSpeed
  };

  const inputCls =
    'w-full min-h-[40px] px-3 py-1.5 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none';

  return (
    <div className="space-y-5 text-[#f2f3f5]">
      {/* Header */}
      <div className="border-b border-white/[0.07] pb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#f0b232]/15 border border-[#f0b232]/30 text-[#f0b232] flex items-center justify-center shrink-0">
            <Crown className="size-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#f2f3f5]">
              Pusat Kendali Owner Admin — DAO SURGAWI
            </h3>
            <p className="text-xs text-[#949ba4]">
              Kendali penuh Owner: angkat/cabut Admin JST &amp; Moderator, naik/turunkan ranah level, gift bingkai &amp; lencana, dan blokir akun.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { key: 'users', label: `Pengguna & Level (${bannedUsers.length})`, icon: ShieldAlert },
              { key: 'team_admins', label: `Admin JST (${teamAdmins.length})`, icon: ShieldCheck },
              { key: 'moderators', label: `Moderator (${moderators.length})`, icon: Shield },
              { key: 'badges', label: `Studio Lencana (${allBadges.length})`, icon: Award },
              { key: 'mutes', label: `Mute (${activeMutes.length})`, icon: VolumeX }
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`min-h-[40px] px-3 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#5865f2] text-white'
                    : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
                }`}
              >
                <Icon className="size-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 border border-[#da373c]/40 bg-[#da373c]/10 rounded-xl text-xs text-[#ff8b8e]">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="p-3 border border-[#23a55a]/40 bg-[#23a55a]/10 rounded-xl text-xs text-[#6ee7a0]">
          {feedback}
        </div>
      )}

      {/* ==================== TAB 1: PENGGUNA & BAN ==================== */}
      {activeTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!manualUid.trim()) return;
                const ok = await handleBan(manualUid, manualUsername || 'Pengguna JST', manualReason);
                if (ok) {
                  setManualUid('');
                  setManualUsername('');
                  setManualReason('');
                }
              }}
              className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3"
            >
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider border-b border-white/[0.06] pb-2">
                Banned Manual via UID
              </h4>
              <input
                type="text"
                required
                value={manualUid}
                onChange={(e) => setManualUid(e.target.value)}
                placeholder="UID Pengguna Firebase"
                className={inputCls}
              />
              <input
                type="text"
                maxLength={32}
                value={manualUsername}
                onChange={(e) => setManualUsername(e.target.value)}
                placeholder="Nama Pengguna (opsional)"
                className={inputCls}
              />
              <input
                type="text"
                maxLength={160}
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Alasan pemblokiran"
                className={inputCls}
              />
              <button
                type="submit"
                disabled={busyId !== null}
                className="w-full min-h-[42px] bg-[#da373c] hover:bg-[#be2d32] disabled:opacity-50 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Ban className="size-4" />
                <span>Banned Akun Ini</span>
              </button>
            </form>

            <div className="bg-[#1e1f22] border border-[#da373c]/30 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-[#ff8b8e] uppercase tracking-wider border-b border-white/[0.06] pb-2">
                Akun Ter-Banned ({bannedUsers.length})
              </h4>
              {bannedUsers.length === 0 ? (
                <p className="text-xs text-[#80848e] py-3">Belum ada akun yang di-banned.</p>
              ) : (
                <div className="space-y-2 max-h-[320px] overflow-y-auto oc-scrollbar pr-1">
                  {bannedUsers.map((b) => (
                    <div
                      key={b.uid}
                      className="p-3 bg-[#111214] border border-[#da373c]/25 rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#f2f3f5] truncate">{b.username}</div>
                        <div className="text-[11px] text-[#ff8b8e] truncate">{b.reason}</div>
                        <div className="text-[10px] text-[#80848e] font-mono truncate">{b.uid}</div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === b.uid}
                        onClick={() => void handleUnban(b.uid, b.username)}
                        className="min-h-[36px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <ShieldCheck className="size-3.5" />
                        <span>Cabut</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider flex items-center gap-1.5">
                <UserCheck className="size-4 text-[#5865f2]" />
                <span>Direktori Pengguna ({filteredMembers.length})</span>
              </h4>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-52">
                  <Search className="size-3.5 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Cari username / UID..."
                    className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={refreshingMembers}
                  onClick={() => void loadMembersDirectory()}
                  title="Segarkan direktori anggota"
                  className="min-h-[36px] min-w-[36px] bg-[#111214] border border-white/[0.08] hover:border-[#5865f2] rounded-lg flex items-center justify-center text-[#b5bac1] hover:text-white cursor-pointer shrink-0"
                >
                  <RefreshCw className={`size-3.5 ${refreshingMembers ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="space-y-2 max-h-[480px] overflow-y-auto oc-scrollbar pr-1">
              {filteredMembers.map((member) => {
                const p = calculateCultivationProgress(member.exp, member.isDaoSovereign);
                const isBanned = bannedUidSet.has(member.uid);
                const isTeamAdmin = teamAdminUidSet.has(member.uid) && !member.isDaoSovereign;
                const isMod = !isTeamAdmin && modUidSet.has(member.uid) && !member.isDaoSovereign;
                const isSelfOrAdmin = member.uid === myProfile.uid || member.isDaoSovereign;
                const badgeCount = (userBadgesMap[member.uid] || []).length;

                return (
                  <div
                    key={member.uid}
                    className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProfile?.(member)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer hover:opacity-85"
                    >
                      <LuxuryAvatarFrame
                        avatarUrl={member.avatarUrl}
                        username={member.username}
                        frameId={member.equippedFrame}
                        size="xs"
                        isDaoSovereign={member.isDaoSovereign}
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-[#f2f3f5] truncate flex items-center gap-1.5 flex-wrap">
                          <span>{member.displayName || member.username}</span>
                          {member.isDaoSovereign && (
                            <Crown className="size-3.5 text-[#f0b232] shrink-0" />
                          )}
                          {isTeamAdmin && (
                            <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="compact" />
                          )}
                          {isMod && (
                            <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                          )}
                          {isBanned && (
                            <span className="text-[10px] font-bold text-[#ff8b8e]">· BANNED</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#80848e] truncate">
                          Lv. {p.level} · {p.realmName} · {badgeCount} lencana
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMember(member);
                          setEditRoles(member.roles || []);
                          setEditExp(member.exp);
                        }}
                        className="min-h-[34px] px-2.5 bg-[#2b2d31] hover:bg-[#35373c] text-[#f2f3f5] font-semibold rounded-lg cursor-pointer"
                      >
                        Ranah &amp; Gift
                      </button>

                      {!isSelfOrAdmin && (
                        isBanned ? (
                          <button
                            type="button"
                            disabled={busyId === member.uid}
                            onClick={() => void handleUnban(member.uid, member.username)}
                            className="min-h-[34px] px-2.5 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Cabut
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === member.uid}
                            onClick={() =>
                              void handleBan(
                                member.uid,
                                member.displayName || member.username,
                                'Diblokir oleh Admin JST (DAO SURGAWI)'
                              )
                            }
                            className="min-h-[34px] px-2.5 bg-[#da373c] hover:bg-[#be2d32] text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Banned
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: ADMINISTRATOR JAKARTASECTEAM ==================== */}
      {activeTab === 'team_admins' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[#1e1f22] border border-sky-500/30 rounded-xl p-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                Lencana Otomatis Administrator JakartaSecTeam
              </div>
              <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="plaque" />
              <p className="text-[11px] text-[#949ba4] leading-relaxed">
                Admin JST <strong>hanya</strong> dapat mem-mute member &amp; moderator, mengangkat/mengganti moderator, menolak dagangan Marketplace, memposting di Channel Informasi, memutar musik di Ruang Musik, dan menghapus grup publik. Mereka <strong>tidak bisa</strong> mencabut Owner, mengakses grup privat, mengubah EXP/ranah, atau membuka Brankas IP &amp; Gmail.
              </p>
            </div>

            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider border-b border-white/[0.06] pb-2">
                Admin JST Aktif ({teamAdmins.length})
              </h4>
              {teamAdmins.length === 0 ? (
                <p className="text-xs text-[#80848e] py-3">Belum ada Administrator JakartaSecTeam.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto oc-scrollbar">
                  {teamAdmins.map((ta) => (
                    <div
                      key={ta.uid}
                      className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#f2f3f5] truncate flex items-center gap-1.5">
                          <span>{ta.username}</span>
                          <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="compact" />
                        </div>
                        <div className="text-[10px] text-[#80848e] font-mono truncate mt-0.5">
                          {ta.uid}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === ta.uid}
                        onClick={() => void handleDemoteTeamAdmin(ta.uid, ta.username)}
                        className="min-h-[36px] px-2.5 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <ShieldOff className="size-3.5" />
                        <span>Cabut</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!taUidInput.trim()) return;
                void handlePromoteTeamAdmin(taUidInput.trim(), taNameInput.trim() || 'Admin JST');
              }}
              className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-2.5"
            >
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Angkat Manual via UID
              </h4>
              <input
                type="text"
                required
                value={taUidInput}
                onChange={(e) => setTaUidInput(e.target.value)}
                placeholder="UID Firebase pengguna"
                className={inputCls}
              />
              <input
                type="text"
                maxLength={32}
                value={taNameInput}
                onChange={(e) => setTaNameInput(e.target.value)}
                placeholder="Nama tampilan (opsional)"
                className={inputCls}
              />
              <button
                type="submit"
                disabled={busyId !== null}
                className="w-full min-h-[40px] bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="size-4" />
                <span>Angkat Admin JST</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Pilih Member / Moderator untuk Dijadikan Admin JST
              </h4>
              <div className="relative w-full sm:w-52">
                <Search className="size-3.5 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={taSearch}
                  onChange={(e) => setTaSearch(e.target.value)}
                  placeholder="Cari pengguna..."
                  className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                />
              </div>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto oc-scrollbar pr-1">
              {members
                .filter((m) => m.uid !== myProfile.uid && !m.isDaoSovereign)
                .filter((m) => {
                  const q = taSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    m.username.toLowerCase().includes(q) ||
                    (m.displayName || '').toLowerCase().includes(q) ||
                    m.uid.toLowerCase().includes(q)
                  );
                })
                .map((m) => {
                  const isTa = teamAdminUidSet.has(m.uid);
                  return (
                    <div
                      key={m.uid}
                      className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <LuxuryAvatarFrame
                          avatarUrl={m.avatarUrl}
                          username={m.username}
                          frameId={m.equippedFrame}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f3f5] truncate">
                            {m.displayName || m.username}
                          </div>
                          <div className="text-[11px] text-[#80848e] truncate">@{m.username}</div>
                        </div>
                      </div>
                      {isTa ? (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handleDemoteTeamAdmin(m.uid, m.displayName || m.username)}
                          className="min-h-[36px] px-3 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Cabut Admin JST
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handlePromoteTeamAdmin(m.uid, m.displayName || m.username)}
                          className="min-h-[36px] px-3 bg-sky-600 hover:bg-sky-500 text-white font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Jadikan Admin JST
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: MODERATOR ==================== */}
      {activeTab === 'moderators' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[#1e1f22] border border-[#23a55a]/30 rounded-xl p-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#23a55a]">
                Lencana Otomatis Moderator
              </div>
              <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="plaque" />
              <p className="text-[11px] text-[#949ba4] leading-relaxed">
                Setiap member yang diangkat otomatis menerima lencana ini, dapat melakukan <strong>mute berbatas waktu</strong>, dan dapat <strong>menolak dagangan Marketplace</strong>. Mereka <strong>tidak dapat</strong> melihat panel Admin.
              </p>
            </div>

            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider border-b border-white/[0.06] pb-2">
                Moderator Aktif ({moderators.length})
              </h4>
              {moderators.length === 0 ? (
                <p className="text-xs text-[#80848e] py-3">Belum ada moderator yang diangkat.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto oc-scrollbar">
                  {moderators.map((mod) => (
                    <div
                      key={mod.uid}
                      className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[#f2f3f5] truncate flex items-center gap-1.5">
                          <span>{mod.username}</span>
                          <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                        </div>
                        <div className="text-[10px] text-[#80848e] font-mono truncate mt-0.5">
                          {mod.uid}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === mod.uid}
                        onClick={() => void handleDemoteMod(mod.uid, mod.username)}
                        className="min-h-[36px] px-2.5 bg-[#da373c]/15 hover:bg-[#da373c]/25 border border-[#da373c]/35 text-[#ff8b8e] text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <ShieldOff className="size-3.5" />
                        <span>Berhentikan</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!modUidInput.trim()) return;
                void handlePromoteMod(modUidInput.trim(), modNameInput.trim() || 'Moderator JST');
              }}
              className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-2.5"
            >
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Tambah Manual via UID
              </h4>
              <input
                type="text"
                required
                value={modUidInput}
                onChange={(e) => setModUidInput(e.target.value)}
                placeholder="UID Firebase member"
                className={inputCls}
              />
              <input
                type="text"
                maxLength={32}
                value={modNameInput}
                onChange={(e) => setModNameInput(e.target.value)}
                placeholder="Nama tampilan (opsional)"
                className={inputCls}
              />
              <button
                type="submit"
                disabled={busyId !== null}
                className="w-full min-h-[40px] bg-[#23a55a] hover:bg-[#1f904e] text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Shield className="size-4" />
                <span>Angkat Moderator</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Pilih Member untuk Diangkat
              </h4>
              <div className="relative w-full sm:w-52">
                <Search className="size-3.5 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modSearch}
                  onChange={(e) => setModSearch(e.target.value)}
                  placeholder="Cari member..."
                  className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                />
              </div>
            </div>
            <div className="space-y-1.5 max-h-[480px] overflow-y-auto oc-scrollbar pr-1">
              {members
                .filter((m) => m.uid !== myProfile.uid && !m.isDaoSovereign && !teamAdminUidSet.has(m.uid))
                .filter((m) => {
                  const q = modSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    m.username.toLowerCase().includes(q) ||
                    (m.displayName || '').toLowerCase().includes(q) ||
                    m.uid.toLowerCase().includes(q)
                  );
                })
                .map((m) => {
                  const isMod = modUidSet.has(m.uid);
                  return (
                    <div
                      key={m.uid}
                      className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <LuxuryAvatarFrame
                          avatarUrl={m.avatarUrl}
                          username={m.username}
                          frameId={m.equippedFrame}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f3f5] truncate">
                            {m.displayName || m.username}
                          </div>
                          <div className="text-[11px] text-[#80848e] truncate">@{m.username}</div>
                        </div>
                      </div>
                      {isMod ? (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handleDemoteMod(m.uid, m.displayName || m.username)}
                          className="min-h-[36px] px-3 bg-[#2b2d31] hover:bg-[#35373c] text-[#f0b232] font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Berhentikan
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handlePromoteMod(m.uid, m.displayName || m.username)}
                          className="min-h-[36px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Jadikan Mod
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: STUDIO LENCANA SVG ==================== */}
      {activeTab === 'badges' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Customizer Form */}
          <form
            onSubmit={handleSaveBadge}
            className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <div>
                <h4 className="text-sm font-bold text-[#f2f3f5]">
                  {editingBadgeId ? 'Edit Lencana Animasi SVG' : 'Buat Lencana Animasi SVG Baru'}
                </h4>
                <p className="text-[11px] text-[#949ba4]">
                  Terinspirasi dari github-profile-badge · 100% animasi SVG &amp; CSS murni.
                </p>
              </div>
              {editingBadgeId && (
                <button
                  type="button"
                  onClick={() => setEditingBadgeId(null)}
                  className="text-xs font-semibold text-[#949ba4] hover:text-white cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
            </div>

            {/* Dual Live Preview */}
            <div className="bg-[#111214] border border-white/[0.06] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-[#80848e]">
                <span className="font-semibold uppercase tracking-wider">Pratinjau Langsung</span>
                <div className="flex items-center gap-1.5">
                  <span>Chat:</span>
                  <AchievementBadgeSvg badge={liveBadgeDraft} variant="compact" />
                </div>
              </div>
              <div className="max-w-[340px] mx-auto">
                <AchievementBadgeSvg badge={liveBadgeDraft} variant="plaque" />
              </div>
            </div>

            {/* 1-Click Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#949ba4]">Template Cepat</div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {BADGE_PRESET_TEMPLATES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => loadPreset(preset)}
                    className="px-2.5 py-1.5 bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                  Nama Lencana (maks. 28)
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  maxLength={28}
                  value={badgeName}
                  onChange={(e) => setBadgeName(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                  Subjudul / Deskripsi (maks. 64)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={badgeSubtitle}
                  onChange={(e) => setBadgeSubtitle(e.target.value)}
                  placeholder="Opsional"
                  className={inputCls}
                />
              </div>
            </div>

            {/* Animation Style */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#b5bac1]">
                Gaya Animasi ({BADGE_STYLE_OPTIONS.length})
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BADGE_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBadgeStyle(opt.key)}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-colors ${
                      badgeStyle === opt.key
                        ? 'bg-[#5865f2]/20 border-[#5865f2] text-white'
                        : 'bg-[#111214] border-white/[0.07] text-[#b5bac1] hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.label}</div>
                    <div className="text-[10px] text-[#80848e] mt-0.5 line-clamp-1">{opt.hint}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Badge Shape & Glow Intensity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#b5bac1]">
                  Bentuk Bingkai Lencana ({BADGE_SHAPE_OPTIONS.length})
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BADGE_SHAPE_OPTIONS.map((sh) => (
                    <button
                      key={sh.key}
                      type="button"
                      onClick={() => setBadgeShape(sh.key)}
                      className={`min-h-[34px] px-2.5 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                        badgeShape === sh.key
                          ? 'bg-[#5865f2] border-[#5865f2] text-white'
                          : 'bg-[#111214] border-white/[0.07] text-[#b5bac1] hover:text-white'
                      }`}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#b5bac1]">Intensitas Cahaya (Glow)</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {BADGE_GLOW_OPTIONS.map((gl) => (
                    <button
                      key={gl.key}
                      type="button"
                      onClick={() => setBadgeGlowLevel(gl.key)}
                      className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded-lg border cursor-pointer ${
                        badgeGlowLevel === gl.key
                          ? 'bg-[#5865f2] border-[#5865f2] text-white'
                          : 'bg-[#111214] border-white/[0.07] text-[#b5bac1] hover:text-white'
                      }`}
                    >
                      {gl.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Icon Grid */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#b5bac1]">
                Ikon Vektor ({BADGE_ICON_OPTIONS.length})
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                {BADGE_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setBadgeIcon(opt.key)}
                    title={opt.label}
                    className={`min-h-[36px] px-1.5 py-1 rounded-lg border text-[10px] font-semibold truncate cursor-pointer ${
                      badgeIcon === opt.key
                        ? 'bg-[#5865f2] border-[#5865f2] text-white'
                        : 'bg-[#111214] border-white/[0.07] text-[#b5bac1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Colors & Speed */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(
                [
                  { label: 'Utama', val: badgePrimary, set: setBadgePrimary },
                  { label: 'Sekunder', val: badgeSecondary, set: setBadgeSecondary },
                  { label: 'Latar', val: badgeBg, set: setBadgeBg },
                  { label: 'Teks', val: badgeText, set: setBadgeText }
                ] as const
              ).map((c) => (
                <div key={c.label} className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#b5bac1] block">{c.label}</span>
                  <div className="flex items-center gap-1.5 bg-[#111214] border border-white/[0.08] rounded-lg px-2 py-1">
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(c.val) ? c.val : '#5865f2'}
                      onChange={(e) => c.set(e.target.value)}
                      className="w-6 h-6 rounded cursor-pointer bg-transparent border-none p-0 shrink-0"
                    />
                    <input
                      type="text"
                      maxLength={7}
                      value={c.val}
                      onChange={(e) => c.set(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-[11px] font-mono text-[#f2f3f5] outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#b5bac1]">Kecepatan Animasi</label>
              <div className="grid grid-cols-3 gap-2">
                {BADGE_SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp.key}
                    type="button"
                    onClick={() => setBadgeSpeed(sp.key)}
                    className={`min-h-[38px] text-xs font-semibold rounded-lg border cursor-pointer ${
                      badgeSpeed === sp.key
                        ? 'bg-[#5865f2] border-[#5865f2] text-white'
                        : 'bg-[#111214] border-white/[0.07] text-[#b5bac1]'
                    }`}
                  >
                    {sp.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingBadge}
              className="w-full min-h-[44px] bg-[#5865f2] hover:bg-[#4752c4] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="size-4" />
              <span>
                {savingBadge
                  ? 'Menyimpan...'
                  : editingBadgeId
                    ? 'Simpan Perubahan Lencana'
                    : 'Buat & Simpan Lencana'}
              </span>
            </button>
          </form>

          {/* Saved Badges Catalog + Built-in VIP Badge */}
          <div className="lg:col-span-5 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider border-b border-white/[0.06] pb-2">
              Koleksi Lencana &amp; VIP ({assignableBadges.length})
            </h4>

            <div className="space-y-3 max-h-[600px] overflow-y-auto oc-scrollbar pr-1">
              {assignableBadges.map((b) => {
                const isBuiltInVip = b.id === SYSTEM_VIP_BADGE.id;
                const holderCount = Object.values(userBadgesMap).filter((ids) =>
                  ids.includes(b.id)
                ).length;

                return (
                  <div
                    key={b.id}
                    className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl space-y-2.5"
                  >
                    <AchievementBadgeSvg badge={b} variant="plaque" />
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#949ba4] tabular-nums">
                        {isBuiltInVip ? 'Lencana Resmi VIP · ' : ''}
                        Dimiliki {holderCount} pengguna
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAssigningBadge(b);
                            setAssignSearch('');
                          }}
                          className="min-h-[32px] px-2.5 bg-[#5865f2] hover:bg-[#4752c4] text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                        >
                          <Users className="size-3" />
                          <span>Berikan / Tarik</span>
                        </button>
                        {!isBuiltInVip && (
                          <>
                            <button
                              type="button"
                              onClick={() => loadBadgeForEdit(b)}
                              title="Edit lencana"
                              className="min-h-[32px] min-w-[32px] bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] rounded-lg flex items-center justify-center cursor-pointer"
                            >
                              <Edit3 className="size-3.5" />
                            </button>
                            {confirmDeleteBadgeId === b.id ? (
                              <button
                                type="button"
                                disabled={busyId === b.id}
                                onClick={() => void handleDeleteBadge(b.id, b.name)}
                                onBlur={() => setConfirmDeleteBadgeId(null)}
                                className="min-h-[32px] px-2 bg-[#da373c] text-white font-bold rounded-lg cursor-pointer"
                              >
                                Hapus?
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleDeleteBadge(b.id, b.name)}
                                title="Hapus lencana"
                                className="min-h-[32px] min-w-[32px] bg-[#da373c]/15 hover:bg-[#da373c]/30 text-[#ff8b8e] rounded-lg flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: MUTE AKTIF ==================== */}
      {activeTab === 'mutes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#f0b232] uppercase tracking-wider flex items-center gap-1.5 border-b border-white/[0.06] pb-2">
              <Clock className="size-3.5" />
              <span>Sedang Di-Mute ({activeMutes.length})</span>
            </h4>
            {activeMutes.length === 0 ? (
              <p className="text-xs text-[#80848e] py-4 text-center">Tidak ada pengguna yang sedang di-mute.</p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto oc-scrollbar">
                {activeMutes.map((m) => (
                  <div
                    key={m.uid}
                    className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[#f2f3f5] truncate">{m.username}</div>
                      <div className="text-[11px] text-[#f0b232] tabular-nums">
                        Sisa: {formatRemainingMute(m.mutedUntilMs, nowMs)}
                      </div>
                      <div className="text-[11px] text-[#80848e] truncate">
                        Oleh {m.mutedByName} · {m.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === m.uid}
                      onClick={() => void handleUnmute(m.uid, m.username)}
                      className="min-h-[36px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Volume2 className="size-3.5" />
                      <span>Cabut</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Pilih Pengguna untuk Di-Mute
              </h4>
              <input
                type="text"
                value={muteSearch}
                onChange={(e) => setMuteSearch(e.target.value)}
                placeholder="Cari username..."
                className="w-full sm:w-48 min-h-[34px] px-3 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] outline-none"
              />
            </div>
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto oc-scrollbar">
              {members
                .filter((m) => m.uid !== myProfile.uid && !m.isDaoSovereign)
                .filter((m) => {
                  const q = muteSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    m.username.toLowerCase().includes(q) ||
                    (m.displayName || '').toLowerCase().includes(q)
                  );
                })
                .map((m) => {
                  const am = activeMuteByUid[m.uid];
                  return (
                    <div
                      key={m.uid}
                      className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <LuxuryAvatarFrame
                          avatarUrl={m.avatarUrl}
                          username={m.username}
                          frameId={m.equippedFrame}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f3f5] truncate">
                            {m.displayName || m.username}
                          </div>
                          <div className="text-[11px] text-[#80848e] truncate">
                            @{m.username}
                            {am ? ` · Mute ${formatRemainingMute(am.mutedUntilMs, nowMs)}` : ''}
                          </div>
                        </div>
                      </div>
                      {am ? (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handleUnmute(m.uid, m.displayName || m.username)}
                          className="min-h-[34px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg cursor-pointer shrink-0"
                        >
                          Cabut Mute
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setMuteTarget(m);
                            setMuteVal('15');
                            setMuteUnit('m');
                            setMuteReason('');
                          }}
                          className="min-h-[34px] px-3 bg-[#f0b232]/15 hover:bg-[#f0b232]/25 border border-[#f0b232]/35 text-[#f0b232] font-semibold rounded-lg cursor-pointer shrink-0"
                        >
                          Mute
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Role, Raise/Lower Realm & Gift Frame */}
      {editingMember && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setEditingMember(null)}
        >
          <div
            className="bg-[#1e1f22] border border-white/[0.1] rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto oc-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <div>
                <h3 className="text-sm font-bold text-[#f2f3f5]">
                  Atur Ranah Level &amp; Gift Bingkai: {editingMember.displayName || editingMember.username}
                </h3>
                <p className="text-[11px] text-[#80848e] font-mono">{editingMember.uid}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRolesAndExp} className="space-y-4 text-xs">
              <div className="space-y-2">
                <label className="block font-bold text-[#dbdee1]">Custom Role Tags (Maks. 8)</label>
                <div className="flex flex-wrap gap-1.5">
                  {editRoles.length === 0 && (
                    <span className="text-[#80848e]">Belum ada role khusus.</span>
                  )}
                  {editRoles.map((r, idx) => {
                    const pipeIdx = r.indexOf('|');
                    const rawCol = pipeIdx > 0 ? r.slice(0, pipeIdx).trim() : '#5865f2';
                    const col = /^#[0-9a-fA-F]{6}$/.test(rawCol) ? rawCol : '#5865f2';
                    const name = pipeIdx > 0 ? r.slice(pipeIdx + 1).trim() : r;
                    return (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#111214] border border-white/[0.08] text-white font-semibold text-[11px]"
                      >
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: col }} />
                        <span>{name}</span>
                        <button
                          type="button"
                          onClick={() => setEditRoles(editRoles.filter((_, i) => i !== idx))}
                          className="text-[#80848e] hover:text-white cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="color"
                    value={newRoleColor}
                    onChange={(e) => setNewRoleColor(e.target.value)}
                    className="w-9 h-9 rounded-lg border border-white/[0.1] bg-[#111214] cursor-pointer p-0.5 shrink-0"
                  />
                  <input
                    type="text"
                    maxLength={24}
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Nama Role (mis. Senior OSINT)"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const cleanName = newRoleName.replace(/\|/g, '').trim().slice(0, 24);
                      if (!cleanName) return;
                      const formatted = encodeRoleTag(newRoleColor, cleanName);
                      const hasDup = editRoles.some((r) => {
                        const nm = r.slice(r.indexOf('|') + 1).trim().toLowerCase();
                        return nm === cleanName.toLowerCase();
                      });
                      if (editRoles.length < 8 && !hasDup) {
                        setEditRoles([...editRoles, formatted]);
                        setNewRoleName('');
                      }
                    }}
                    className="min-h-[40px] px-3 bg-[#2b2d31] hover:bg-[#35373c] text-white font-semibold rounded-lg cursor-pointer shrink-0"
                  >
                    Tambah
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                <label className="block font-bold text-[#dbdee1]">
                  Naik / Turunkan Level &amp; Ranah Kultivasi
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { label: 'Lv. 1 (Reset)', val: 0 },
                    { label: 'Lv. 10', val: EXP_LV10 },
                    { label: 'Lv. 50', val: EXP_LV50 },
                    { label: 'Lv. 100', val: EXP_LV100 }
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setEditExp(preset.val)}
                      className="min-h-[34px] px-1.5 py-1 bg-[#111214] border border-white/[0.08] hover:border-[#5865f2] rounded-lg font-semibold text-[#dbdee1] text-[11px] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Quick Realm Selector */}
                <div className="space-y-1">
                  <div className="text-[11px] text-[#949ba4]">Pilih Ranah Langsung (1 Klik):</div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto oc-scrollbar p-1 bg-[#111214] border border-white/[0.06] rounded-xl">
                    {REALM_MILESTONES.map((rm) => {
                      const currentPreview = calculateCultivationProgress(editExp, editingMember.isDaoSovereign);
                      const isCurrent = currentPreview.realmName === rm.realmName;
                      return (
                        <button
                          key={rm.realmName}
                          type="button"
                          onClick={() => setEditExp(rm.expForMinLevel)}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors ${
                            isCurrent
                              ? 'bg-[#5865f2] border-[#5865f2] text-white'
                              : 'bg-[#1e1f22] border-white/[0.07] text-[#b5bac1] hover:text-white'
                          }`}
                        >
                          {rm.realmName} (Lv.{rm.minLevel})
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="text-[11px] text-[#949ba4]">
                  Hasil Terapkan:{' '}
                  <strong className="text-white">
                    {(() => {
                      const prev = calculateCultivationProgress(editExp, editingMember.isDaoSovereign);
                      return `Lv. ${prev.level} (${prev.realmName})`;
                    })()}
                  </strong>
                </div>
                <input
                  type="number"
                  min={0}
                  max={999999999}
                  value={Number.isFinite(editExp) ? editExp : 0}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setEditExp(Number.isFinite(v) && v >= 0 ? Math.min(999999999, Math.floor(v)) : 0);
                  }}
                  className={`${inputCls} tabular-nums`}
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="min-h-[38px] px-4 bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] font-semibold rounded-lg cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={roleBusy}
                  className="min-h-[38px] px-5 bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white font-bold rounded-lg cursor-pointer"
                >
                  {roleBusy ? 'Menyimpan...' : 'Simpan Role & Level'}
                </button>
              </div>
            </form>

            {/* Gift Bingkai ke Pengguna Ini */}
            <div className="border-t border-amber-500/25 pt-3.5 space-y-2.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#f0b232]">
                <Gift className="size-4" />
                <span>Gift Bingkai Profil (Khusus Owner)</span>
              </div>
              <select
                value={giftFrameId}
                onChange={(e) => setGiftFrameId(e.target.value as PaidFrameId)}
                className={inputCls}
              >
                {PAID_FRAME_IDS.map((fid) => {
                  const item = getFrameCatalogItem(fid);
                  const isVip = isVipChibiFrameId(fid);
                  return (
                    <option key={fid} value={fid}>
                      {isVip ? `[VIP Chibi ${VIP_TRIAL_DAYS} Hari]` : '[Permanen]'} {item.name}
                    </option>
                  );
                })}
              </select>
              <label className="flex items-center gap-2 text-[11px] text-[#b5bac1] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={giftEquipNow}
                  onChange={(e) => setGiftEquipNow(e.target.checked)}
                  className="rounded border-white/20 bg-[#111214]"
                />
                <span>Langsung pasangkan bingkai ke profil penerima</span>
              </label>
              <button
                type="button"
                disabled={giftBusy}
                onClick={() => void handleGiftFrame()}
                className="w-full min-h-[38px] px-4 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="size-4" />
                <span>{giftBusy ? 'Mengirim Hadiah...' : 'Gift Bingkai Sekarang'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Assign / Revoke Badge to Any User */}
      {assigningBadge && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setAssigningBadge(null)}
        >
          <div
            className="bg-[#1e1f22] border border-white/[0.1] rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h4 className="text-sm font-bold text-[#f2f3f5]">Berikan / Tarik Lencana</h4>
              <button
                type="button"
                onClick={() => setAssigningBadge(null)}
                className="p-1 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <AchievementBadgeSvg badge={assigningBadge} variant="plaque" />

            <input
              type="text"
              value={assignSearch}
              onChange={(e) => setAssignSearch(e.target.value)}
              placeholder="Cari username atau UID..."
              className={inputCls}
            />

            <div className="space-y-1.5 max-h-64 overflow-y-auto oc-scrollbar pr-1">
              {members
                .filter((m) => {
                  const q = assignSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    m.username.toLowerCase().includes(q) ||
                    (m.displayName || '').toLowerCase().includes(q) ||
                    m.uid.toLowerCase().includes(q)
                  );
                })
                .map((m) => {
                  const owned = (userBadgesMap[m.uid] || []).includes(assigningBadge.id);
                  const busy = busyId === `${m.uid}:${assigningBadge.id}`;
                  return (
                    <div
                      key={m.uid}
                      className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <LuxuryAvatarFrame
                          avatarUrl={m.avatarUrl}
                          username={m.username}
                          frameId={m.equippedFrame}
                          size="xs"
                          isDaoSovereign={m.isDaoSovereign}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f3f5] truncate">
                            {m.displayName || m.username}
                          </div>
                          <div className="text-[10px] text-[#80848e] truncate">@{m.username}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleUserBadge(m.uid, assigningBadge.id)}
                        className={`min-h-[34px] px-3 rounded-lg font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50 ${
                          owned
                            ? 'bg-[#da373c]/20 border border-[#da373c]/40 text-[#ff8b8e] hover:bg-[#da373c]/30'
                            : 'bg-[#23a55a] hover:bg-[#1f904e] text-white'
                        }`}
                      >
                        {owned ? (
                          <>
                            <X className="size-3.5" />
                            <span>Tarik</span>
                          </>
                        ) : (
                          <>
                            <Check className="size-3.5" />
                            <span>Berikan</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Timed Mute for Admin */}
      {muteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMuteTarget(null)}
        >
          <form
            onSubmit={handleConfirmMute}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#1e1f22] border border-white/[0.1] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h4 className="text-sm font-bold text-[#f2f3f5]">
                Mute {muteTarget.displayName || muteTarget.username}
              </h4>
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="p-1 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '5m', m: 5 },
                { label: '15m', m: 15 },
                { label: '1j', m: 60 },
                { label: '6j', m: 360 },
                { label: '24j', m: 1440 },
                { label: '7h', m: 10080 }
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setMuteVal(String(p.m));
                    setMuteUnit('m');
                  }}
                  className="min-h-[32px] px-2.5 bg-[#2b2d31] hover:bg-[#5865f2] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                required
                min={1}
                max={525600}
                value={muteVal}
                onChange={(e) => setMuteVal(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
              <select
                value={muteUnit}
                onChange={(e) => setMuteUnit(e.target.value as 'm' | 'h' | 'd')}
                className={inputCls}
              >
                <option value="m">Menit</option>
                <option value="h">Jam</option>
                <option value="d">Hari</option>
              </select>
            </div>
            <input
              type="text"
              maxLength={160}
              value={muteReason}
              onChange={(e) => setMuteReason(e.target.value)}
              placeholder="Alasan mute..."
              className={inputCls}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="min-h-[38px] px-4 bg-[#2b2d31] text-[#dbdee1] text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === muteTarget.uid}
                className="min-h-[38px] px-4 bg-[#f0b232] hover:bg-[#dda022] text-[#111214] text-xs font-bold rounded-lg cursor-pointer"
              >
                Mute ({computeMuteMins().toLocaleString('id-ID')}m)
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
