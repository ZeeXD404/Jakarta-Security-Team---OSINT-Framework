import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Crown, Search, ShieldAlert, ShieldCheck, UserCheck } from 'lucide-react';
import {
  BannedUserRecord,
  PublicProfile,
  banUserAccount,
  fetchLeaderboardProfiles,
  unbanUserAccount
} from '../../services/communityService';
import { calculateCultivationProgress } from '../../shared/cultivationSystem';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

interface AdminBanPanelProps {
  myProfile: PublicProfile;
  bannedUsers: BannedUserRecord[];
  onInspectProfile?: (profile: PublicProfile) => void;
}

export default function AdminBanPanel({
  myProfile,
  bannedUsers,
  onInspectProfile
}: AdminBanPanelProps) {
  const [members, setMembers] = useState<PublicProfile[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [manualUid, setManualUid] = useState('');
  const [manualUsername, setManualUsername] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void fetchLeaderboardProfiles(50)
      .then(setMembers)
      .catch(() => {});
  }, []);

  const bannedUidSet = useMemo(
    () => new Set(bannedUsers.map((b) => b.uid)),
    [bannedUsers]
  );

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

  if (!myProfile.isDaoSovereign) {
    return null;
  }

  const handleBan = async (targetUid: string, targetUsername: string, reason: string) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyUid(targetUid);
    try {
      await banUserAccount({
        targetUid: targetUid.trim(),
        targetUsername: targetUsername.trim() || 'Pengguna JST',
        reason,
        adminUid: myProfile.uid
      });
      setFeedback(`Akun "${targetUsername}" berhasil di-banned dari seluruh APK JST.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mem-banned akun.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleUnban = async (targetUid: string, username: string) => {
    setErrorMsg(null);
    setFeedback(null);
    setBusyUid(targetUid);
    try {
      await unbanUserAccount(targetUid);
      setFeedback(`Pemblokiran "${username}" telah dicabut.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal mencabut status banned.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleManualBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUid.trim()) return;
    await handleBan(manualUid, manualUsername || 'Pengguna JST', manualReason);
    setManualUid('');
    setManualUsername('');
    setManualReason('');
  };

  return (
    <div className="space-y-6 text-gray-900">
      <div className="border-b border-gray-200 pb-4 flex items-center gap-2.5">
        <ShieldAlert className="size-5 text-red-600 shrink-0" />
        <div>
          <h3 className="text-lg font-bold text-gray-900">
            Panel Moderasi &amp; Banned Pengguna — Admin DAO SURGAWI
          </h3>
          <p className="text-xs text-gray-600 mt-0.5">
            Pengguna yang di-banned otomatis diblokir dari APK JST-OSINT, Room Chat, dan Marketplace.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 border border-red-200 bg-red-50 rounded-xl text-xs text-red-700">
          {errorMsg}
        </div>
      )}
      {feedback && (
        <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-xl text-xs text-emerald-700">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Active Banned Users + Direct Ban Form */}
        <div className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleManualBanSubmit}
            className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-xs"
          >
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide border-b border-gray-100 pb-2">
              Banned Manual via UID
            </h4>
            <input
              type="text"
              required
              value={manualUid}
              onChange={(e) => setManualUid(e.target.value)}
              placeholder="UID Pengguna Firebase"
              className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-red-500 rounded-xl text-xs text-gray-900 outline-none"
            />
            <input
              type="text"
              maxLength={32}
              value={manualUsername}
              onChange={(e) => setManualUsername(e.target.value)}
              placeholder="Nama Pengguna (opsional)"
              className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-red-500 rounded-xl text-xs text-gray-900 outline-none"
            />
            <input
              type="text"
              maxLength={160}
              value={manualReason}
              onChange={(e) => setManualReason(e.target.value)}
              placeholder="Alasan pemblokiran"
              className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-red-500 rounded-xl text-xs text-gray-900 outline-none"
            />
            <button
              type="submit"
              disabled={busyUid !== null}
              className="w-full min-h-[42px] bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Ban className="size-4" />
              <span>Banned Akun Ini</span>
            </button>
          </form>

          <div className="bg-white border border-red-200 rounded-2xl p-4 space-y-3 shadow-xs">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2">
              <h4 className="text-xs font-bold text-red-700 uppercase tracking-wide">
                Daftar Akun Ter-Banned ({bannedUsers.length})
              </h4>
            </div>

            {bannedUsers.length === 0 ? (
              <p className="text-xs text-gray-500 py-3">
                Belum ada akun pengguna yang sedang di-banned.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
                {bannedUsers.map((b) => (
                  <div
                    key={b.uid}
                    className="p-3 border border-red-100 bg-red-50/40 rounded-xl flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 truncate">{b.username}</div>
                      <div className="text-[11px] text-red-700 truncate">{b.reason}</div>
                      <div className="text-[10px] text-gray-400 truncate">UID: {b.uid}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyUid === b.uid}
                      onClick={() => void handleUnban(b.uid, b.username)}
                      className="min-h-[36px] px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-50"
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

        {/* Registered Member Directory */}
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-2xl p-4 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide flex items-center gap-1.5">
              <UserCheck className="size-4 text-gray-700" />
              <span>Direktori Pengguna ({filteredMembers.length})</span>
            </h4>
            <div className="relative w-full sm:w-56">
              <Search className="size-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Cari username atau UID..."
                className="w-full min-h-[36px] pl-8 pr-3 py-1 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-lg text-xs text-gray-900 outline-none"
              />
            </div>
          </div>

          <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
            {filteredMembers.map((member) => {
              const p = calculateCultivationProgress(member.exp, member.isDaoSovereign);
              const isBanned = bannedUidSet.has(member.uid);
              const isSelfOrAdmin = member.uid === myProfile.uid || member.isDaoSovereign;

              return (
                <div
                  key={member.uid}
                  className="p-2.5 border border-gray-200 rounded-xl flex items-center justify-between gap-2 text-xs bg-white"
                >
                  <button
                    type="button"
                    onClick={() => onInspectProfile?.(member)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer hover:opacity-80"
                  >
                    <LuxuryAvatarFrame
                      avatarUrl={member.avatarUrl}
                      username={member.username}
                      frameId={member.equippedFrame}
                      size="xs"
                      isDaoSovereign={member.isDaoSovereign}
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 truncate flex items-center gap-1">
                        <span>{member.displayName || member.username}</span>
                        {member.isDaoSovereign && (
                          <Crown className="size-3 text-amber-500 shrink-0" />
                        )}
                        {isBanned && (
                          <span className="px-1.5 py-0.2 bg-red-100 text-red-700 text-[10px] rounded font-bold">
                            BANNED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-gray-500 truncate">
                        Lv. {p.level} · UID: {member.uid}
                      </div>
                    </div>
                  </button>

                  {!isSelfOrAdmin && (
                    isBanned ? (
                      <button
                        type="button"
                        disabled={busyUid === member.uid}
                        onClick={() => void handleUnban(member.uid, member.username)}
                        className="min-h-[34px] px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer shrink-0"
                      >
                        Cabut Banned
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyUid === member.uid}
                        onClick={() =>
                          void handleBan(
                            member.uid,
                            member.displayName || member.username,
                            'Diblokir oleh Admin JST (DAO SURGAWI)'
                          )
                        }
                        className="min-h-[34px] px-3 py-1 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg cursor-pointer shrink-0"
                      >
                        Banned
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
