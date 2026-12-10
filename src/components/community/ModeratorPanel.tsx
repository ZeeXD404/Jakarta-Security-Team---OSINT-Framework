import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Globe,
  Package,
  Search,
  Shield,
  Store,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle
} from 'lucide-react';
import {
  ChatGroupRecord,
  MarketplaceItemRecord,
  MutedUserRecord,
  PublicProfile,
  deleteChatGroup,
  fetchLeaderboardProfiles,
  formatFriendlyError,
  formatRemainingMute,
  isMuteActive,
  muteUserAccount,
  rejectMarketplaceItem,
  sanitizeSafeMediaUrl,
  subscribeMarketplaceItems,
  unmuteUserAccount
} from '../../services/communityService';
import { SYSTEM_MODERATOR_BADGE } from '../../shared/achievementBadges';
import { calculateCultivationProgress } from '../../shared/cultivationSystem';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';
import AchievementBadgeSvg from './AchievementBadgeSvg';

interface ModeratorPanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin: boolean;
  isVerifiedModerator: boolean;
  moderatorUids: Set<string>;
  teamAdminUids?: Set<string>;
  mutedUsers: MutedUserRecord[];
  groups?: ChatGroupRecord[];
  onGroupDeleted?: (groupId: string) => void;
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
 * Dedicated Moderator Workspace (strictly for appointed Moderators & Admin).
 * Contains ZERO Admin-only tools, banned list, QRIS orders, badge studio, or role management.
 */
export default function ModeratorPanel({
  myProfile,
  isVerifiedAdmin,
  isVerifiedModerator,
  moderatorUids,
  teamAdminUids,
  mutedUsers,
  groups = [],
  onGroupDeleted,
  onInspectProfile
}: ModeratorPanelProps) {
  const [tab, setTab] = useState<'mute' | 'market' | 'groups'>('mute');
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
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

  const isAllowed = isVerifiedAdmin || isVerifiedModerator;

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
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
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

  const activeListings = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    return marketItems.filter((item) => {
      if (item.status !== 'available') return false;
      if (!isVerifiedAdmin && (item.sellerIsDao || Boolean(teamAdminUids?.has(item.sellerUid)))) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.sellerName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [marketItems, marketSearch, isVerifiedAdmin, teamAdminUids]);

  const publicGroups = useMemo(
    () => groups.filter((g) => g.visibility === 'public'),
    [groups]
  );

  const rejectedListings = useMemo(
    () => marketItems.filter((item) => item.status === 'rejected').slice(0, 15),
    [marketItems]
  );

  if (!isAllowed) return null;

  const computeMinutes = (): number => {
    const trimmed = durationVal.trim();
    const parsed = trimmed !== '' ? Number(trimmed) : NaN;
    const num = Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 15;
    const mult = durationUnit === 'd' ? 1440 : durationUnit === 'h' ? 60 : 1;
    return Math.min(525600, num * mult);
  };

  const handleConfirmMute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!muteTarget) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(muteTarget.uid);
    try {
      const mins = computeMinutes();
      await muteUserAccount({
        targetUid: muteTarget.uid,
        targetUsername: muteTarget.displayName || muteTarget.username,
        durationMinutes: mins,
        reason: muteReason || 'Melanggar tata tertib ruang obrolan JST.',
        actorUid: myProfile.uid,
        actorName: myProfile.displayName || myProfile.username
      });
      setFeedback(
        `${muteTarget.displayName || muteTarget.username} berhasil di-mute selama ${mins.toLocaleString('id-ID')} menit.`
      );
      setMuteTarget(null);
      setMuteReason('');
    } catch (err: any) {
      setErrorMsg(formatFriendlyError(err, 'Gagal melakukan mute pengguna.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleUnmute = async (uid: string, name: string) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(uid);
    try {
      await unmuteUserAccount(uid);
      setFeedback(`Mute untuk "${name}" telah dicabut.`);
    } catch (err: any) {
      setErrorMsg(formatFriendlyError(err, 'Gagal mencabut mute.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(rejectTarget.id);
    try {
      await rejectMarketplaceItem({
        itemId: rejectTarget.id,
        reason: rejectReason || 'Dagangan tidak sesuai ketentuan Marketplace JST.',
        actorUid: myProfile.uid
      });
      setFeedback(`Dagangan "${rejectTarget.title}" berhasil ditolak.`);
      setRejectTarget(null);
      setRejectReason('');
    } catch (err: any) {
      setErrorMsg(formatFriendlyError(err, 'Gagal menolak dagangan.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeletePublicGroup = async (grp: ChatGroupRecord) => {
    if (grp.visibility !== 'public') {
      setErrorMsg('Moderator hanya dapat menghapus grup publik.');
      return;
    }
    setErrorMsg(null);
    setFeedback(null);
    setBusyId(grp.id);
    try {
      await deleteChatGroup({
        groupId: grp.id,
        actorUid: myProfile.uid,
        isOwnerAdmin: isVerifiedAdmin,
        isModerator: isVerifiedModerator
      });
      onGroupDeleted?.(grp.id);
      setConfirmDeleteGroupId(null);
      setFeedback(`Grup publik "${grp.name}" berhasil dihapus.`);
    } catch (err: any) {
      setErrorMsg(formatFriendlyError(err, 'Gagal menghapus grup publik.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5 text-[#f2f3f5]">
      <div className="border-b border-white/[0.07] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Shield className="size-5 text-[#23a55a]" />
            <h3 className="text-base sm:text-lg font-bold text-[#f2f3f5]">Ruang Kerja Moderator</h3>
            <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
          </div>
          <p className="text-xs text-[#949ba4]">
            Kelola mute berbatas waktu untuk member, tinjau dagangan Marketplace, serta hapus grup publik yang melanggar aturan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('mute')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'mute'
                ? 'bg-[#23a55a] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <VolumeX className="size-3.5" />
            <span>Mute ({activeMutes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('market')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'market'
                ? 'bg-[#23a55a] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <Store className="size-3.5" />
            <span>Moderasi Pasar</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('groups')}
            className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'groups'
                ? 'bg-[#23a55a] text-white'
                : 'bg-[#1e1f22] border border-white/[0.07] text-[#b5bac1] hover:text-white'
            }`}
          >
            <Globe className="size-3.5" />
            <span>Grup Publik ({publicGroups.length})</span>
          </button>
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

      {tab === 'mute' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Active Mutes List */}
          <div className="lg:col-span-5 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#f0b232] uppercase tracking-wider flex items-center gap-1.5 border-b border-white/[0.06] pb-2">
              <Clock className="size-3.5" />
              <span>Sedang Di-Mute ({activeMutes.length})</span>
            </h4>
            {activeMutes.length === 0 ? (
              <p className="text-xs text-[#80848e] py-4 text-center">
                Tidak ada member yang sedang di-mute saat ini.
              </p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto oc-scrollbar pr-1">
                {activeMutes.map((m) => {
                  const targetIsMod = moderatorUids.has(m.uid);
                  const targetIsTeamAdm = Boolean(teamAdminUids?.has(m.uid));
                  const canUnmute = isVerifiedAdmin || (!targetIsMod && !targetIsTeamAdm);
                  return (
                    <div
                      key={m.uid}
                      className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-[#f2f3f5] truncate">{m.username}</div>
                        <div className="text-[11px] text-[#f0b232] font-semibold tabular-nums">
                          Sisa: {formatRemainingMute(m.mutedUntilMs, nowMs)}
                        </div>
                        <div className="text-[11px] text-[#949ba4] truncate">{m.reason}</div>
                      </div>
                      {canUnmute && (
                        <button
                          type="button"
                          disabled={busyId === m.uid}
                          onClick={() => void handleUnmute(m.uid, m.username)}
                          className="min-h-[36px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <Volume2 className="size-3.5" />
                          <span>Cabut</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Member Picker for Timed Mute */}
          <div className="lg:col-span-7 bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Daftar Member ({filteredMembers.length})
              </h4>
              <div className="relative w-full sm:w-52">
                <Search className="size-3.5 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Cari nama member..."
                  className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5 max-h-[420px] overflow-y-auto oc-scrollbar pr-1">
              {filteredMembers.map((member) => {
                const p = calculateCultivationProgress(member.exp, member.isDaoSovereign);
                const isTargetTeamAdm = Boolean(teamAdminUids?.has(member.uid)) && !member.isDaoSovereign;
                const isTargetMod = moderatorUids.has(member.uid) && !member.isDaoSovereign && !isTargetTeamAdm;
                const isProtected =
                  member.uid === myProfile.uid ||
                  member.isDaoSovereign ||
                  isTargetTeamAdm ||
                  (!isVerifiedAdmin && isTargetMod);
                const activeMute = activeMuteByUid[member.uid];

                return (
                  <div
                    key={member.uid}
                    className="p-2.5 bg-[#111214] border border-white/[0.05] rounded-xl flex items-center justify-between gap-2 text-xs"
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
                        <div className="font-semibold text-[#f2f3f5] truncate flex items-center gap-1.5">
                          <span className="truncate">{member.displayName || member.username}</span>
                          {isTargetMod && (
                            <AchievementBadgeSvg badge={SYSTEM_MODERATOR_BADGE} variant="compact" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#80848e] truncate">
                          Lv. {p.level}
                          {activeMute
                            ? ` · Mute ${formatRemainingMute(activeMute.mutedUntilMs, nowMs)}`
                            : ''}
                        </div>
                      </div>
                    </button>

                    {!isProtected && (
                      activeMute ? (
                        <button
                          type="button"
                          disabled={busyId === member.uid}
                          onClick={() =>
                            void handleUnmute(member.uid, member.displayName || member.username)
                          }
                          className="min-h-[36px] px-3 bg-[#23a55a] hover:bg-[#1f904e] text-white font-semibold rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          Cabut Mute
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setMuteTarget(member);
                            setDurationVal('15');
                            setDurationUnit('m');
                            setMuteReason('');
                          }}
                          className="min-h-[36px] px-3 bg-[#f0b232]/15 hover:bg-[#f0b232]/25 border border-[#f0b232]/35 text-[#f0b232] font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <VolumeX className="size-3.5" />
                          <span>Mute</span>
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === 'market' && (
        <div className="space-y-4">
          <div className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
              <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider">
                Dagangan Aktif ({activeListings.length})
              </h4>
              <div className="relative w-full sm:w-56">
                <Search className="size-3.5 text-[#80848e] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={marketSearch}
                  onChange={(e) => setMarketSearch(e.target.value)}
                  placeholder="Cari judul atau penjual..."
                  className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
                />
              </div>
            </div>

            {activeListings.length === 0 ? (
              <p className="text-xs text-[#80848e] py-6 text-center">
                Tidak ada dagangan aktif yang perlu ditinjau.
              </p>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto oc-scrollbar pr-1">
                {activeListings.map((item) => {
                  const safeImg = sanitizeSafeMediaUrl(item.imageUrl, 125000);
                  return (
                    <div
                      key={item.id}
                      className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-[#2b2d31] overflow-hidden shrink-0 flex items-center justify-center">
                          {safeImg ? (
                            <img
                              src={safeImg}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Package className="size-5 text-[#80848e]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-[#f2f3f5] truncate">{item.title}</div>
                          <div className="text-[11px] text-[#b5bac1] truncate tabular-nums">
                            {formatRupiah(item.priceIdr)} · {item.sellerName} · {item.category}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => {
                          setRejectTarget(item);
                          setRejectReason('');
                        }}
                        className="min-h-[38px] px-3 bg-[#da373c] hover:bg-[#be2d32] text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <XCircle className="size-3.5" />
                        <span>Tolak</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {rejectedListings.length > 0 && (
            <div className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[#ff8b8e] uppercase tracking-wider">
                Riwayat Ditolak ({rejectedListings.length})
              </h4>
              <div className="space-y-1.5 max-h-52 overflow-y-auto oc-scrollbar pr-1">
                {rejectedListings.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#111214] border border-[#da373c]/25 rounded-lg text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#f2f3f5]">{item.title}</span>
                      <span className="text-[#80848e]"> · {item.sellerName}</span>
                    </div>
                    <div className="text-[11px] text-[#ff8b8e] truncate">
                      {item.rejectedReason || 'Ditolak moderasi'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'groups' && (
        <div className="bg-[#1e1f22] border border-white/[0.07] rounded-xl p-4 space-y-3">
          <div className="border-b border-white/[0.06] pb-3">
            <h4 className="text-xs font-bold text-[#f2f3f5] uppercase tracking-wider flex items-center gap-1.5">
              <Globe className="size-4 text-[#23a55a]" />
              <span>Daftar Grup Publik Chatroom ({publicGroups.length})</span>
            </h4>
            <p className="text-[11px] text-[#949ba4] mt-1">
              Moderator dapat menghapus grup publik yang tidak sesuai ketentuan komunitas. Grup privat hanya terlihat dan dikelola oleh Owner Administrator.
            </p>
          </div>

          {publicGroups.length === 0 ? (
            <p className="text-xs text-[#80848e] py-8 text-center">Belum ada grup publik aktif.</p>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto oc-scrollbar pr-1">
              {publicGroups.map((grp) => (
                <div
                  key={grp.id}
                  className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#f2f3f5] truncate">{grp.name}</div>
                    <div className="text-[11px] text-[#80848e] truncate">
                      {grp.description || 'Tidak ada deskripsi'} · {grp.memberCount} anggota
                    </div>
                  </div>
                  {confirmDeleteGroupId === grp.id ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === grp.id}
                        onClick={() => void handleDeletePublicGroup(grp)}
                        className="min-h-[34px] px-3 bg-[#da373c] hover:bg-[#be2d32] text-white font-bold rounded-lg cursor-pointer"
                      >
                        Konfirmasi Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteGroupId(null)}
                        className="min-h-[34px] px-2.5 bg-[#2b2d31] text-[#dbdee1] rounded-lg cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteGroupId(grp.id)}
                      className="min-h-[34px] px-3 bg-[#da373c]/15 hover:bg-[#da373c]/30 border border-[#da373c]/35 text-[#ff8b8e] font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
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

      {/* Timed Mute Modal */}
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
              <div>
                <h4 className="text-sm font-bold text-[#f2f3f5]">
                  Mute {muteTarget.displayName || muteTarget.username}
                </h4>
                <p className="text-[11px] text-[#949ba4]">
                  Member tidak dapat mengirim pesan atau masuk panggilan suara/video sampai durasi berakhir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="p-1.5 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#b5bac1]">Pilih Durasi Cepat</div>
              <div className="flex flex-wrap gap-1.5">
                {MUTE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setDurationVal(String(p.minutes));
                      setDurationUnit('m');
                    }}
                    className="min-h-[34px] px-2.5 bg-[#2b2d31] hover:bg-[#5865f2] text-[#dbdee1] hover:text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">Angka</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={525600}
                  value={durationVal}
                  onChange={(e) => setDurationVal(e.target.value)}
                  className="w-full min-h-[42px] px-3 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-sm text-[#f2f3f5] outline-none tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#b5bac1] mb-1">Satuan</label>
                <select
                  value={durationUnit}
                  onChange={(e) => setDurationUnit(e.target.value as 'm' | 'h' | 'd')}
                  className="w-full min-h-[42px] px-3 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-sm text-[#f2f3f5] outline-none"
                >
                  <option value="m">Menit</option>
                  <option value="h">Jam</option>
                  <option value="d">Hari</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1">Alasan Mute</label>
              <input
                type="text"
                maxLength={160}
                value={muteReason}
                onChange={(e) => setMuteReason(e.target.value)}
                placeholder="Contoh: Spam di room publik / bahasa tidak pantas"
                className="w-full min-h-[42px] px-3 bg-[#111214] border border-white/[0.08] focus:border-[#5865f2] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => setMuteTarget(null)}
                className="min-h-[40px] px-4 bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === muteTarget.uid}
                className="min-h-[40px] px-4 bg-[#f0b232] hover:bg-[#dda022] text-[#111214] text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busyId === muteTarget.uid
                  ? 'Memproses...'
                  : `Terapkan (${computeMinutes().toLocaleString('id-ID')} menit)`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Marketplace Listing Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setRejectTarget(null)}
        >
          <form
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#1e1f22] border border-white/[0.1] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3">
              <h4 className="text-sm font-bold text-[#f2f3f5]">Tolak Dagangan Marketplace</h4>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1.5 text-[#949ba4] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="p-3 bg-[#111214] border border-white/[0.06] rounded-xl text-xs space-y-0.5">
              <div className="font-bold text-[#f2f3f5]">{rejectTarget.title}</div>
              <div className="text-[#949ba4]">
                Penjual: {rejectTarget.sellerName} · {formatRupiah(rejectTarget.priceIdr)}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#b5bac1] mb-1">
                Alasan Penolakan
              </label>
              <textarea
                rows={3}
                required
                maxLength={200}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Indikasi penipuan / produk terlarang / informasi tidak jelas..."
                className="w-full px-3 py-2 bg-[#111214] border border-white/[0.08] focus:border-[#da373c] rounded-lg text-xs text-[#f2f3f5] placeholder:text-[#80848e] outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="min-h-[40px] px-4 bg-[#2b2d31] hover:bg-[#35373c] text-[#dbdee1] text-xs font-semibold rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busyId === rejectTarget.id}
                className="min-h-[40px] px-4 bg-[#da373c] hover:bg-[#be2d32] text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busyId === rejectTarget.id ? 'Menolak...' : 'Tolak Dagangan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
