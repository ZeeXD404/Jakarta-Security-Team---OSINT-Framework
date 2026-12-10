import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Globe,
  Megaphone,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Store,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
  XCircle
} from 'lucide-react';
import {
  ChatGroupRecord,
  MarketplaceItemRecord,
  ModeratorRecord,
  MutedUserRecord,
  PublicProfile,
  addModerator,
  deleteChatGroup,
  fetchLeaderboardProfiles,
  formatFriendlyError,
  formatRemainingMute,
  isMuteActive,
  muteUserAccount,
  rejectMarketplaceItem,
  removeModerator,
  sanitizeSafeMediaUrl,
  subscribeMarketplaceItems,
  unmuteUserAccount
} from '../../services/communityService';
import { SYSTEM_MODERATOR_BADGE, SYSTEM_TEAM_ADMIN_BADGE } from '../../shared/achievementBadges';
import { calculateCultivationProgress } from '../../shared/cultivationSystem';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';
import AchievementBadgeSvg from './AchievementBadgeSvg';

interface TeamAdminPanelProps {
  myProfile: PublicProfile;
  isVerifiedOwnerAdmin: boolean;
  isVerifiedTeamAdmin: boolean;
  teamAdminUids: Set<string>;
  moderators: ModeratorRecord[];
  moderatorUids: Set<string>;
  mutedUsers: MutedUserRecord[];
  groups: ChatGroupRecord[];
  onGroupDeleted: (groupId: string) => void;
  onOpenChannelInfo: () => void;
  onInspectProfile?: (profile: PublicProfile) => void;
}

const MUTE_PRESETS = [
  { label: '5 Menit', minutes: 5 },
  { label: '15 Menit', minutes: 15 },
  { label: '30 Menit', minutes: 30 },
  { label: '1 Jam', minutes: 60 },
  { label: '6 Jam', minutes: 360 },
  { label: '24 Jam', minutes: 1440 },
  { label: '7 Hari', minutes: 10080 }
];

function formatRupiah(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

/**
 * Dedicated Administrator JakartaSecTeam Panel.
 * Strictly scoped to:
 * 1) Mute members & Moderators (never Owner or fellow Team Admins)
 * 2) Appoint / replace / demote Moderators
 * 3) Reject non-Owner Marketplace listings
 * 4) Delete PUBLIC groups only (+ quick shortcut to post in Channel Informasi)
 */
export default function TeamAdminPanel({
  myProfile,
  isVerifiedOwnerAdmin,
  isVerifiedTeamAdmin,
  teamAdminUids,
  moderators,
  moderatorUids,
  mutedUsers,
  groups,
  onGroupDeleted,
  onOpenChannelInfo,
  onInspectProfile
}: TeamAdminPanelProps) {
  const [tab, setTab] = useState<'mute' | 'moderators' | 'market' | 'groups'>('mute');
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [modSearch, setModSearch] = useState('');
  const [modUidInput, setModUidInput] = useState('');
  const [modNameInput, setModNameInput] = useState('');
  const [marketItems, setMarketItems] = useState<MarketplaceItemRecord[]>([]);
  const [marketSearch, setMarketSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [muteTarget, setMuteTarget] = useState<PublicProfile | null>(null);
  const [durationVal, setDurationVal] = useState('15');
  const [durationUnit, setDurationUnit] = useState<'m' | 'h' | 'd'>('m');
  const [muteReason, setMuteReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<MarketplaceItemRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmDeleteGroupId, setConfirmDeleteGroupId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isAllowed = isVerifiedOwnerAdmin || isVerifiedTeamAdmin;

  useEffect(() => {
    if (!isAllowed) return;
    void fetchLeaderboardProfiles(50)
      .then(setMembers)
      .catch(() => {});
  }, [isAllowed]);

  useEffect(() => {
    if (!isAllowed || tab !== 'market') return;
    const unsub = subscribeMarketplaceItems(setMarketItems);
    return () => unsub();
  }, [isAllowed, tab]);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const activeMutes = useMemo(
    () => mutedUsers.filter((m) => isMuteActive(m, nowMs)),
    [mutedUsers, nowMs]
  );

  const activeMuteByUid = useMemo(() => {
    const map: Record<string, MutedUserRecord> = {};
    for (const m of activeMutes) map[m.uid] = m;
    return map;
  }, [activeMutes]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [members, memberSearch]);

  const candidateMembersForMod = useMemo(() => {
    const q = modSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (m.isDaoSovereign || teamAdminUids.has(m.uid) || moderatorUids.has(m.uid)) return false;
      if (!q) return true;
      return (
        m.username.toLowerCase().includes(q) ||
        (m.displayName || '').toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q)
      );
    });
  }, [members, modSearch, teamAdminUids, moderatorUids]);

  const activeListings = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    return marketItems.filter((item) => {
      if (item.status !== 'available') return false;
      if (item.sellerIsDao || teamAdminUids.has(item.sellerUid)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sellerName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [marketItems, marketSearch, teamAdminUids]);

  const publicGroups = useMemo(
    () => groups.filter((g) => g.visibility === 'public'),
    [groups]
  );

  if (!isAllowed) return null;

  const computeMinutes = (): number => {
    const parsed = Number(durationVal.trim());
    const num = Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 15;
    const mult = durationUnit === 'd' ? 1440 : durationUnit === 'h' ? 60 : 1;
    return Math.min(525600, num * mult);
  };

  const handleConfirmMute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteTarget) return;
    if (muteTarget.isDaoSovereign || teamAdminUids.has(muteTarget.uid)) {
      setErrorMsg('Administrator JST tidak dapat membisukan Owner atau sesama Administrator JST.');
      return;
    }
    setBusyId(muteTarget.uid);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const mins = computeMinutes();
      await muteUserAccount({
        targetUid: muteTarget.uid,
        targetUsername: muteTarget.displayName || muteTarget.username,
        durationMinutes: mins,
        reason: muteReason || 'Melanggar ketentuan ruang obrolan JST.',
        actorUid: myProfile.uid,
        actorName: myProfile.displayName || myProfile.username
      });
      setFeedback(`"${muteTarget.displayName || muteTarget.username}" di-mute selama ${mins} menit.`);
      setMuteTarget(null);
      setMuteReason('');
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal melakukan mute pada pengguna.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleUnmute = async (uid: string, name: string) => {
    if (teamAdminUids.has(uid)) {
      setErrorMsg('Tidak dapat memodifikasi status Administrator JST lainnya.');
      return;
    }
    setBusyId(uid);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await unmuteUserAccount(uid);
      setFeedback(`Mute untuk "${name}" telah dicabut.`);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mencabut mute.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleAddModerator = async (targetUid: string, targetUsername: string) => {
    const cleanUid = targetUid.trim();
    if (!cleanUid) return;
    if (teamAdminUids.has(cleanUid) || cleanUid === myProfile.uid) {
      setErrorMsg('Pengguna ini sudah menjadi Administrator atau Owner.');
      return;
    }
    setBusyId(cleanUid);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await addModerator({
        targetUid: cleanUid,
        targetUsername: targetUsername.trim() || 'Moderator JST',
        adminUid: myProfile.uid
      });
      setFeedback(`"${targetUsername}" berhasil diangkat menjadi Moderator JST.`);
      setModUidInput('');
      setModNameInput('');
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mengangkat Moderator baru.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveModerator = async (uid: string, name: string) => {
    setBusyId(uid);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await removeModerator(uid);
      setFeedback(`Jabatan Moderator "${name}" telah dicabut.`);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal memberhentikan Moderator.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRejectItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await rejectMarketplaceItem({
        itemId: rejectTarget.id,
        reason: rejectReason || 'Dagangan melanggar ketentuan Marketplace JST.',
        actorUid: myProfile.uid
      });
      setFeedback(`Dagangan "${rejectTarget.title}" berhasil ditolak.`);
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal menolak dagangan.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePublicGroup = async (grp: ChatGroupRecord) => {
    if (grp.visibility !== 'public') {
      setErrorMsg('Administrator JakartaSecTeam hanya berwenang menghapus grup publik.');
      return;
    }
    setBusyId(grp.id);
    setErrorMsg(null);
    setFeedback(null);
    try {
      await deleteChatGroup({
        groupId: grp.id,
        actorUid: myProfile.uid,
        isOwnerAdmin: isVerifiedOwnerAdmin,
        isTeamAdmin: isVerifiedTeamAdmin
      });
      onGroupDeleted(grp.id);
      setConfirmDeleteGroupId(null);
      setFeedback(`Grup publik "${grp.name}" berhasil dihapus.`);
    } catch (err) {
      setErrorMsg(formatFriendlyError(err, 'Gagal menghapus grup publik.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 text-[#f2f3f5]">
      {/* Header */}
      <div className="rounded-2xl bg-[#1a1d26] border border-sky-500/25 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
            <ShieldCheck className="size-5.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-white">
                Meja Administrator JakartaSecTeam
              </h2>
              <AchievementBadgeSvg badge={SYSTEM_TEAM_ADMIN_BADGE} variant="compact" />
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Kewenangan Administrator JST: mute member &amp; moderator, angkat/ganti moderator, tolak jualan pasar, posting channel, serta hapus grup publik.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenChannelInfo}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Megaphone className="size-4" />
          <span>Posting di Channel Informasi</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('mute')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer border transition-colors ${
            tab === 'mute'
              ? 'bg-sky-600/20 border-sky-400/45 text-sky-200'
              : 'bg-[#1e1f24] border-white/[0.07] text-zinc-400 hover:text-white'
          }`}
        >
          <VolumeX className="size-4" />
          <span>Mute Member &amp; Mod ({activeMutes.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('moderators')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer border transition-colors ${
            tab === 'moderators'
              ? 'bg-sky-600/20 border-sky-400/45 text-sky-200'
              : 'bg-[#1e1f24] border-white/[0.07] text-zinc-400 hover:text-white'
          }`}
        >
          <Shield className="size-4" />
          <span>Kelola Moderator ({moderators.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('market')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer border transition-colors ${
            tab === 'market'
              ? 'bg-sky-600/20 border-sky-400/45 text-sky-200'
              : 'bg-[#1e1f24] border-white/[0.07] text-zinc-400 hover:text-white'
          }`}
        >
          <Store className="size-4" />
          <span>Moderasi Pasar</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('groups')}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer border transition-colors ${
            tab === 'groups'
              ? 'bg-sky-600/20 border-sky-400/45 text-sky-200'
              : 'bg-[#1e1f24] border-white/[0.07] text-zinc-400 hover:text-white'
          }`}
        >
          <Globe className="size-4" />
          <span>Grup Publik ({publicGroups.length})</span>
        </button>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/35 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/35 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: MUTE MEMBER & MODERATOR */}
      {tab === 'mute' && (
        <div className="space-y-4">
          {activeMutes.length > 0 && (
            <div className="rounded-2xl bg-[#1e1f22] border border-amber-500/30 p-4 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <Clock className="size-3.5" />
                <span>Sedang Di-Mute ({activeMutes.length})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {activeMutes.map((m) => {
                  const isTeamAdm = teamAdminUids.has(m.uid);
                  return (
                    <div
                      key={m.uid}
                      className="rounded-xl bg-[#27292f] border border-white/[0.07] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {m.username}
                          {moderatorUids.has(m.uid) && (
                            <span className="ml-1.5 text-[10px] text-emerald-300">(Moderator)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-amber-300 tabular-nums">
                          Sisa {formatRemainingMute(m.mutedUntilMs, nowMs)}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">{m.reason}</div>
                      </div>
                      {!isTeamAdm && (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handleUnmute(m.uid, m.username)}
                          className="min-h-[34px] px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-emerald-200 text-xs font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Volume2 className="size-3.5" />
                          <span>Cabut</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-[#1e1f22] border border-white/[0.07] p-4 space-y-3">
            <div className="relative">
              <Search className="size-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Cari anggota atau moderator yang ingin di-mute..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#111214] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="space-y-2 max-h-[440px] overflow-y-auto oc-scrollbar pr-1">
              {filteredMembers.map((m) => {
                const progress = calculateCultivationProgress(m.exp, m.isDaoSovereign);
                const isTargetTeamAdm = teamAdminUids.has(m.uid);
                const isTargetMod = moderatorUids.has(m.uid);
                const isSelf = m.uid === myProfile.uid;
                const activeMute = activeMuteByUid[m.uid];
                const canMuteThis = !m.isDaoSovereign && !isTargetTeamAdm && !isSelf;

                return (
                  <div
                    key={m.uid}
                    className="rounded-xl bg-[#27292f] border border-white/[0.06] p-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onInspectProfile?.(m)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <LuxuryAvatarFrame
                        avatarUrl={m.avatarUrl}
                        username={m.displayName || m.username}
                        frameId={m.equippedFrame}
                        size="xs"
                        isDaoSovereign={m.isDaoSovereign}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                          <span className="truncate">{m.displayName || m.username}</span>
                          {isTargetTeamAdm && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-bold">
                              ADMIN JST
                            </span>
                          )}
                          {isTargetMod && !isTargetTeamAdm && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                              MODERATOR
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Lv. {m.isDaoSovereign ? 99999 : progress.level} · {progress.realmName}
                        </div>
                      </div>
                    </button>

                    {activeMute ? (
                      <button
                        type="button"
                        disabled={busyId === m.uid || !canMuteThis}
                        onClick={() => void handleUnmute(m.uid, m.displayName || m.username)}
                        className="min-h-[36px] px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-emerald-200 text-xs font-semibold cursor-pointer"
                      >
                        Unmute ({formatRemainingMute(activeMute.mutedUntilMs, nowMs)})
                      </button>
                    ) : canMuteThis ? (
                      <button
                        type="button"
                        onClick={() => {
                          setMuteTarget(m);
                          setDurationVal('15');
                          setDurationUnit('m');
                          setMuteReason('');
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/35 text-amber-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <VolumeX className="size-3.5" />
                        <span>{isTargetMod ? 'Mute Moderator' : 'Mute'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-zinc-500">Dilindungi</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: KELOLA MODERATOR */}
      {tab === 'moderators' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#1e1f22] border border-white/[0.07] p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <Shield className="size-4" />
              <span>Daftar Moderator Aktif ({moderators.length})</span>
            </div>
            {moderators.length === 0 ? (
              <p className="text-xs text-zinc-500">Belum ada Moderator yang ditunjuk.</p>
            ) : (
              <div className="space-y-2">
                {moderators.map((mod) => (
                  <div
                    key={mod.uid}
                    className="rounded-xl bg-[#27292f] border border-emerald-500/20 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{mod.username}</span>
                        <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                      </div>
                      <div className="text-[10px] text-zinc-500 font-mono truncate">{mod.uid}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === mod.uid}
                      onClick={() => void handleRemoveModerator(mod.uid, mod.username)}
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <ShieldOff className="size-3.5" />
                      <span>Berhentikan</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#1e1f22] border border-white/[0.07] p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <UserPlus className="size-4" />
              <span>Angkat / Ganti Moderator Baru</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={modUidInput}
                onChange={(e) => setModUidInput(e.target.value)}
                placeholder="UID target (opsional jika pilih dari daftar)"
                className="min-h-[40px] px-3 rounded-xl bg-[#111214] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
              <input
                type="text"
                value={modNameInput}
                onChange={(e) => setModNameInput(e.target.value)}
                placeholder="Nama tampilan Moderator"
                className="min-h-[40px] px-3 rounded-xl bg-[#111214] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={!modUidInput.trim() || busyId === modUidInput.trim()}
                onClick={() => void handleAddModerator(modUidInput, modNameInput || 'Moderator JST')}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                Angkat via UID
              </button>
            </div>

            <div className="relative">
              <Search className="size-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={modSearch}
                onChange={(e) => setModSearch(e.target.value)}
                placeholder="Atau pilih langsung dari daftar anggota..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#111214] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto oc-scrollbar pr-1">
              {candidateMembersForMod.map((m) => (
                <div
                  key={m.uid}
                  className="rounded-xl bg-[#27292f] border border-white/[0.06] p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <LuxuryAvatarFrame
                      avatarUrl={m.avatarUrl}
                      username={m.displayName || m.username}
                      frameId={m.equippedFrame}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {m.displayName || m.username}
                      </div>
                      <div className="text-[10px] text-zinc-500 font-mono truncate">{m.uid}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === m.uid}
                    onClick={() => void handleAddModerator(m.uid, m.displayName || m.username)}
                    className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Jadikan Mod
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MODERASI MARKETPLACE (REJECT JUALAN) */}
      {tab === 'market' && (
        <div className="rounded-2xl bg-[#1e1f22] border border-white/[0.07] p-4 space-y-3">
          <div className="relative">
            <Search className="size-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              placeholder="Cari dagangan untuk diperiksa / ditolak..."
              className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-[#111214] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
            />
          </div>

          {activeListings.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Tidak ada dagangan member yang aktif saat ini.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto oc-scrollbar pr-1">
              {activeListings.map((item) => {
                const safeImg = sanitizeSafeMediaUrl(item.imageUrl, 125000);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#27292f] border border-white/[0.07] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {safeImg && (
                        <img
                          src={safeImg}
                          alt=""
                          className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{item.title}</div>
                        <div className="text-[11px] text-emerald-300 font-semibold tabular-nums">
                          {formatRupiah(item.priceIdr)} · {item.category}
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          Penjual: {item.sellerName}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setRejectTarget(item);
                        setRejectReason('');
                      }}
                      className="min-h-[36px] px-3.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <XCircle className="size-3.5" />
                      <span>Tolak Jualan</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: HAPUS GRUP PUBLIK */}
      {tab === 'groups' && (
        <div className="rounded-2xl bg-[#1e1f22] border border-white/[0.07] p-4 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <Globe className="size-4" />
            <span>Daftar Grup Publik Chatroom ({publicGroups.length})</span>
          </div>
          <p className="text-[11px] text-zinc-400">
            Administrator JakartaSecTeam dapat menghapus grup publik apabila melanggar aturan. Grup privat hanya dapat dilihat dan dihapus oleh Owner Administrator.
          </p>

          {publicGroups.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">Belum ada grup publik aktif.</p>
          ) : (
            <div className="space-y-2">
              {publicGroups.map((grp) => (
                <div
                  key={grp.id}
                  className="rounded-xl bg-[#27292f] border border-white/[0.07] p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{grp.name}</div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {grp.description || 'Tidak ada deskripsi'} · {grp.memberCount} anggota
                    </div>
                  </div>
                  {confirmDeleteGroupId === grp.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === grp.id}
                        onClick={() => void handleDeletePublicGroup(grp)}
                        className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Konfirmasi Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteGroupId(null)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white/10 text-zinc-300 text-xs cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteGroupId(grp.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/35 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Hapus Grup</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MUTE MODAL */}
      {muteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMuteTarget(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmMute(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#2b2d31] border border-white/10 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Mute {muteTarget.displayName || muteTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {MUTE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setDurationVal(String(p.minutes));
                    setDurationUnit('m');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#1e1f22] hover:bg-amber-600/25 border border-white/10 text-[11px] font-medium text-zinc-200 cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={durationVal}
                onChange={(e) => setDurationVal(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-xs text-white focus:outline-none"
              />
              <select
                value={durationUnit}
                onChange={(e) => setDurationUnit(e.target.value as 'm' | 'h' | 'd')}
                className="min-h-[40px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-xs text-white focus:outline-none"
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
              placeholder="Alasan mute (opsional)"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#1e1f22] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
            />

            <button
              type="submit"
              disabled={busyId === muteTarget.uid}
              className="w-full min-h-[42px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
            >
              Terapkan Mute
            </button>
          </form>
        </div>
      )}

      {/* REJECT MARKETPLACE MODAL */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={(e) => void handleConfirmRejectItem(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#2b2d31] border border-white/10 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Tolak Dagangan: {rejectTarget.title}</h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={200}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Masukkan alasan penolakan dagangan..."
              className="w-full p-3 rounded-xl bg-[#1e1f22] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyId === rejectTarget.id}
              className="w-full min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
            >
              Tolak Dagangan Ini
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
