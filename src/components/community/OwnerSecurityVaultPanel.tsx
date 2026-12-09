import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Globe,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlock,
  Wifi
} from 'lucide-react';
import {
  ActiveSessionRecord,
  BannedUserRecord,
  OwnerSecurityBanRecord,
  PublicProfile,
  banEmailAddressOwner,
  banIpAddressOwner,
  banUserAccount,
  deleteActiveSessionOwner,
  formatFriendlyError,
  isValidIpAddressFormat,
  normalizeIpDocId,
  subscribeActiveSessionsOwner,
  subscribeOwnerSecurityBans,
  unbanOwnerSecurityEntry
} from '../../services/communityService';
import { OWNER_DAO_EMAIL } from '../../shared/cultivationSystem';

interface OwnerSecurityVaultPanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin: boolean;
  bannedUsers: BannedUserRecord[];
}

type VaultTab = 'sessions' | 'bans';
type SessionFilter = 'all' | 'online' | 'android' | 'web';

interface PendingBanTarget {
  mode: 'ip' | 'email' | 'lockdown';
  session: ActiveSessionRecord;
}

const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function formatRelativeTime(ms: number, nowMs: number): string {
  const diff = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diff < 60) return `${diff}d lalu`;
  const mins = Math.floor(diff / 60);
  if (mins < 60) return `${mins}m lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}j lalu`;
  const days = Math.floor(hours / 24);
  return `${days}h lalu`;
}

function OwnerSecurityVaultInner({
  myProfile,
  isVerifiedAdmin,
  bannedUsers
}: OwnerSecurityVaultPanelProps) {
  const [vaultTab, setVaultTab] = useState<VaultTab>('sessions');
  const [sessions, setSessions] = useState<ActiveSessionRecord[]>([]);
  const [securityBans, setSecurityBans] = useState<OwnerSecurityBanRecord[]>([]);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [bansError, setBansError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Pending row ban modal/bar state
  const [pendingBan, setPendingBan] = useState<PendingBanTarget | null>(null);
  const [rowBanReason, setRowBanReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Manual IP/Gmail ban form state
  const [manualBanType, setManualBanType] = useState<'ip' | 'email'>('ip');
  const [manualTarget, setManualTarget] = useState('');
  const [manualReason, setManualReason] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setSessions([]);
      return;
    }
    setSessionsError(null);
    return subscribeActiveSessionsOwner(isVerifiedAdmin, setSessions, setSessionsError);
  }, [isVerifiedAdmin]);

  useEffect(() => {
    if (!isVerifiedAdmin) {
      setSecurityBans([]);
      return;
    }
    setBansError(null);
    return subscribeOwnerSecurityBans(isVerifiedAdmin, setSecurityBans, setBansError);
  }, [isVerifiedAdmin]);

  const bannedUidSet = useMemo(() => new Set(bannedUsers.map((b) => b.uid)), [bannedUsers]);

  const bannedIpKeySet = useMemo(() => {
    const s = new Set<string>();
    for (const b of securityBans) {
      if (b.banType === 'ip') s.add(b.sentinelId);
    }
    return s;
  }, [securityBans]);

  const bannedEmailLowerSet = useMemo(() => {
    const s = new Set<string>();
    for (const b of securityBans) {
      if (b.banType === 'email') s.add(b.targetValue.trim().toLowerCase());
    }
    return s;
  }, [securityBans]);

  const onlineSessionsCount = useMemo(
    () => sessions.filter((s) => nowMs - s.lastActiveAtMs <= ONLINE_WINDOW_MS).length,
    [sessions, nowMs]
  );
  const bannedIpCount = useMemo(
    () => securityBans.filter((b) => b.banType === 'ip').length,
    [securityBans]
  );
  const bannedEmailCount = useMemo(
    () => securityBans.filter((b) => b.banType === 'email').length,
    [securityBans]
  );

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      const isOnline = nowMs - s.lastActiveAtMs <= ONLINE_WINDOW_MS;
      if (sessionFilter === 'online' && !isOnline) return false;
      if (sessionFilter === 'android' && s.platform !== 'android-apk') return false;
      if (sessionFilter === 'web' && s.platform !== 'web') return false;
      if (!q) return true;
      return (
        s.username.toLowerCase().includes(q) ||
        s.displayName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.ipAddress.toLowerCase().includes(q) ||
        s.uid.toLowerCase().includes(q) ||
        s.deviceLabel.toLowerCase().includes(q)
      );
    });
  }, [sessions, searchQuery, sessionFilter, nowMs]);

  const filteredBans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return securityBans;
    return securityBans.filter(
      (b) =>
        b.targetValue.toLowerCase().includes(q) ||
        b.targetUsername.toLowerCase().includes(q) ||
        b.reason.toLowerCase().includes(q)
    );
  }, [securityBans, searchQuery]);

  const copyText = (key: string, val: string) => {
    if (!val) return;
    void navigator.clipboard?.writeText(val);
    setCopiedToken(key);
    setTimeout(() => {
      setCopiedToken((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  const openPendingRowBan = (mode: PendingBanTarget['mode'], session: ActiveSessionRecord) => {
    setActionFeedback(null);
    setPendingBan({ mode, session });
    if (mode === 'ip') {
      setRowBanReason(`Blokir IP (${session.ipAddress}) dari aktivitas mencurigakan`);
    } else if (mode === 'email') {
      setRowBanReason(`Blokir Gmail (${session.email}) oleh Owner JST`);
    } else {
      setRowBanReason(`Lockdown total akun, IP, dan Gmail oleh Owner JST`);
    }
  };

  const handleConfirmRowBan = async () => {
    if (!pendingBan || actionBusy) return;
    const { mode, session } = pendingBan;
    const cleanReason = rowBanReason.trim() || 'Diblokir oleh Owner Security Vault.';
    setActionBusy(true);
    setActionFeedback(null);

    try {
      if (mode === 'ip') {
        await banIpAddressOwner({
          ipAddress: session.ipAddress,
          reason: cleanReason,
          adminUid: myProfile.uid,
          isVerifiedAdmin,
          targetUid: session.uid,
          targetUsername: session.username
        });
        setActionFeedback({ type: 'ok', msg: `IP ${session.ipAddress} berhasil diblokir.` });
      } else if (mode === 'email') {
        await banEmailAddressOwner({
          email: session.email,
          reason: cleanReason,
          adminUid: myProfile.uid,
          isVerifiedAdmin,
          targetUid: session.uid,
          targetUsername: session.username
        });
        setActionFeedback({ type: 'ok', msg: `Gmail ${session.email} berhasil diblokir.` });
      } else {
        const tasks: Array<Promise<void>> = [
          banUserAccount({
            targetUid: session.uid,
            targetUsername: session.username,
            reason: cleanReason,
            adminUid: myProfile.uid
          })
        ];
        if (isValidIpAddressFormat(session.ipAddress) && session.ipAddress !== 'unavailable') {
          tasks.push(
            banIpAddressOwner({
              ipAddress: session.ipAddress,
              reason: cleanReason,
              adminUid: myProfile.uid,
              isVerifiedAdmin,
              targetUid: session.uid,
              targetUsername: session.username
            })
          );
        }
        if (session.email && session.email.toLowerCase() !== OWNER_DAO_EMAIL.toLowerCase()) {
          tasks.push(
            banEmailAddressOwner({
              email: session.email,
              reason: cleanReason,
              adminUid: myProfile.uid,
              isVerifiedAdmin,
              targetUid: session.uid,
              targetUsername: session.username
            })
          );
        }
        await Promise.all(tasks);
        setActionFeedback({
          type: 'ok',
          msg: `Lockdown penuh (UID + IP + Gmail) diterapkan pada ${session.username}.`
        });
      }
      setPendingBan(null);
    } catch (err) {
      setActionFeedback({
        type: 'err',
        msg: formatFriendlyError(err, 'Gagal mengeksekusi pemblokiran.')
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actionBusy) return;
    setActionFeedback(null);
    const target = manualTarget.trim();
    const reason =
      manualReason.trim() ||
      (manualBanType === 'ip' ? 'IP diblokir manual oleh Owner.' : 'Gmail diblokir manual oleh Owner.');

    setActionBusy(true);
    try {
      if (manualBanType === 'ip') {
        await banIpAddressOwner({
          ipAddress: target,
          reason,
          adminUid: myProfile.uid,
          isVerifiedAdmin
        });
        setActionFeedback({ type: 'ok', msg: `IP ${target} resmi dimasukkan ke daftar blokir.` });
      } else {
        await banEmailAddressOwner({
          email: target,
          reason,
          adminUid: myProfile.uid,
          isVerifiedAdmin
        });
        setActionFeedback({ type: 'ok', msg: `Gmail ${target.toLowerCase()} resmi diblokir.` });
      }
      setManualTarget('');
      setManualReason('');
    } catch (err) {
      setActionFeedback({
        type: 'err',
        msg: formatFriendlyError(err, 'Gagal menyimpan blokir manual.')
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleUnbanEntry = async (entry: OwnerSecurityBanRecord) => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionFeedback(null);
    try {
      await unbanOwnerSecurityEntry({ banRecord: entry, isVerifiedAdmin });
      setActionFeedback({
        type: 'ok',
        msg: `Blokir ${entry.banType === 'ip' ? 'IP' : 'Gmail'} (${entry.targetValue}) telah dicabut.`
      });
    } catch (err) {
      setActionFeedback({
        type: 'err',
        msg: formatFriendlyError(err, 'Gagal mencabut blokir.')
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteSession = async (session: ActiveSessionRecord) => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionFeedback(null);
    try {
      await deleteActiveSessionOwner({ targetUid: session.uid, isVerifiedAdmin });
      setActionFeedback({ type: 'ok', msg: `Catatan sesi ${session.username} dibersihkan.` });
    } catch (err) {
      setActionFeedback({
        type: 'err',
        msg: formatFriendlyError(err, 'Gagal menghapus sesi.')
      });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5 text-zinc-100">
      {/* Vault Hero Banner */}
      <div className="bg-gradient-to-br from-[#1b0b12] via-[#191622] to-[#121318] border border-rose-500/35 rounded-2xl p-4 sm:p-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-600/20 border border-rose-500/45 text-rose-400 flex items-center justify-center shrink-0">
              <Lock className="size-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Brankas Keamanan Owner JST
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                  Khusus Pemilik
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                Pantau alamat IP aktif, Gmail terverifikasi, username, dan perangkat pengguna APK secara rahasia — terisolasi penuh dari anggota maupun moderator.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setNowMs(Date.now())}
            className="self-start sm:self-center min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <RefreshCw className="size-3.5 text-rose-400" />
            <span>Segarkan Status</span>
          </button>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4">
          <div className="bg-black/35 border border-white/[0.07] rounded-xl p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Aktif (&lt;5m)</span>
              <Wifi className="size-3.5 text-emerald-400" />
            </div>
            <div className="text-lg font-bold text-emerald-400 mt-1 tabular-nums">
              {onlineSessionsCount}
            </div>
          </div>
          <div className="bg-black/35 border border-white/[0.07] rounded-xl p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Total Sesi</span>
              <Smartphone className="size-3.5 text-indigo-400" />
            </div>
            <div className="text-lg font-bold text-white mt-1 tabular-nums">{sessions.length}</div>
          </div>
          <div className="bg-black/35 border border-white/[0.07] rounded-xl p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>IP Diblokir</span>
              <Globe className="size-3.5 text-rose-400" />
            </div>
            <div className="text-lg font-bold text-rose-400 mt-1 tabular-nums">{bannedIpCount}</div>
          </div>
          <div className="bg-black/35 border border-white/[0.07] rounded-xl p-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Gmail Diblokir</span>
              <Mail className="size-3.5 text-amber-400" />
            </div>
            <div className="text-lg font-bold text-amber-400 mt-1 tabular-nums">
              {bannedEmailCount}
            </div>
          </div>
        </div>
      </div>

      {/* Firestore Error Notice (if rules not published yet) */}
      {(sessionsError || bansError) && (
        <div className="p-3.5 rounded-xl bg-amber-950/45 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="size-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Akses koleksi brankas keamanan perlu aturan Firestore terbaru</p>
            <p className="text-amber-200/80">{sessionsError || bansError}</p>
          </div>
        </div>
      )}

      {/* Action Feedback */}
      {actionFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            actionFeedback.type === 'ok'
              ? 'bg-emerald-950/45 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-950/45 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{actionFeedback.msg}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Tabs + Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-[#1e1f22] border border-white/[0.08] rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setVaultTab('sessions')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              vaultTab === 'sessions'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Wifi className="size-3.5" />
            <span>Sesi Aktif ({sessions.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setVaultTab('bans')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
              vaultTab === 'bans'
                ? 'bg-rose-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Ban className="size-3.5" />
            <span>Blokir IP &amp; Gmail ({securityBans.length})</span>
          </button>
        </div>

        <div className="relative sm:w-72">
          <Search className="size-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari IP, Gmail, username..."
            className="w-full min-h-[40px] pl-8 pr-3 bg-[#1e1f22] border border-white/10 rounded-xl text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-400"
          />
        </div>
      </div>

      {/* Inline Confirm Modal / Bar for Row Ban */}
      {pendingBan && (
        <div className="p-4 rounded-2xl bg-[#241319] border border-rose-500/45 space-y-3 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                <ShieldAlert className="size-4 text-rose-400" />
                <span>
                  {pendingBan.mode === 'ip'
                    ? `Konfirmasi Blokir IP: ${pendingBan.session.ipAddress}`
                    : pendingBan.mode === 'email'
                      ? `Konfirmasi Blokir Gmail: ${pendingBan.session.email}`
                      : `Lockdown Total (UID + IP + Gmail): ${pendingBan.session.username}`}
                </span>
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Pengguna yang terkena blokir akan langsung terkunci keluar dari seluruh APK &amp; Room Chat.
              </p>
            </div>
          </div>

          <input
            type="text"
            maxLength={160}
            value={rowBanReason}
            onChange={(e) => setRowBanReason(e.target.value)}
            placeholder="Alasan pemblokiran (maks 160 karakter)..."
            className="w-full min-h-[40px] px-3 rounded-xl bg-black/45 border border-white/15 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-400"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setPendingBan(null)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-zinc-200 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleConfirmRowBan()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white cursor-pointer"
            >
              {actionBusy ? 'Memproses...' : 'Eksekusi Blokir'}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB 1: LIVE ACTIVE SESSIONS ==================== */}
      {vaultTab === 'sessions' ? (
        <div className="space-y-3">
          {/* Platform / Online Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua Sesi' },
                { id: 'online', label: `Online (${onlineSessionsCount})` },
                { id: 'android', label: 'Android APK' },
                { id: 'web', label: 'Web Browser' }
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSessionFilter(chip.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  sessionFilter === chip.id
                    ? 'bg-white/15 text-white border border-white/20'
                    : 'bg-[#1e1f22] text-zinc-400 border border-white/[0.06] hover:text-zinc-200'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {filteredSessions.length === 0 ? (
            <div className="bg-[#232428] border border-white/[0.07] rounded-2xl p-8 text-center text-xs text-zinc-400">
              {sessions.length === 0
                ? 'Belum ada catatan sesi pengguna masuk yang terekam.'
                : 'Tidak ada sesi yang cocok dengan filter pencarian.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSessions.map((s) => {
                const isOnline = nowMs - s.lastActiveAtMs <= ONLINE_WINDOW_MS;
                const isSelfOwner =
                  s.uid === myProfile.uid ||
                  s.email.trim().toLowerCase() === OWNER_DAO_EMAIL.toLowerCase();
                const hasIp = isValidIpAddressFormat(s.ipAddress) && s.ipAddress !== 'unavailable';
                const ipDocKey = hasIp ? normalizeIpDocId(s.ipAddress) : '';
                const isIpBanned = Boolean(ipDocKey && bannedIpKeySet.has(ipDocKey));
                const isEmailBanned = bannedEmailLowerSet.has(s.email.trim().toLowerCase());
                const isUidBanned = bannedUidSet.has(s.uid);

                return (
                  <div
                    key={s.uid}
                    className={`bg-[#232428] border rounded-2xl p-3.5 sm:p-4 space-y-3 transition-colors ${
                      isIpBanned || isEmailBanned || isUidBanned
                        ? 'border-rose-500/45 bg-rose-950/15'
                        : isOnline
                          ? 'border-emerald-500/30'
                          : 'border-white/[0.07]'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                              isOnline
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                                : 'bg-zinc-800 text-zinc-400 border border-white/10'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                              }`}
                            />
                            {isOnline ? 'Aktif' : 'Offline'}
                          </span>

                          <span className="text-sm font-bold text-white truncate">
                            {s.displayName || s.username}
                          </span>
                          <span className="text-xs font-mono text-zinc-400">@{s.username}</span>

                          {isSelfOwner && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-[10px] font-bold text-amber-300">
                              OWNER
                            </span>
                          )}
                          {isUidBanned && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-[10px] font-bold text-rose-200">
                              UID BANNED
                            </span>
                          )}
                          {isIpBanned && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-[10px] font-bold text-rose-200">
                              IP BANNED
                            </span>
                          )}
                          {isEmailBanned && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-500/25 text-[10px] font-bold text-rose-200">
                              GMAIL BANNED
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            Platform:{' '}
                            <strong className="text-zinc-200">
                              {s.platform === 'android-apk' ? 'Android APK' : 'Web Browser'}
                            </strong>
                          </span>
                          {s.deviceLabel && <span>Perangkat: {s.deviceLabel}</span>}
                          <span className="tabular-nums">
                            Terlihat: {formatRelativeTime(s.lastActiveAtMs, nowMs)}
                          </span>
                        </div>
                      </div>

                      {!isSelfOwner && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => void handleDeleteSession(s)}
                          title="Hapus catatan sesi ini"
                          className="self-start p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer transition-colors"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Telemetry Grid: IP, Gmail, UID */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <div className="bg-[#18191c] border border-white/[0.06] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Alamat IP
                          </div>
                          <div className="font-mono text-xs text-emerald-300 truncate select-all">
                            {s.ipAddress === 'unavailable' ? 'Tidak terdeteksi' : s.ipAddress}
                          </div>
                        </div>
                        {hasIp && (
                          <button
                            type="button"
                            onClick={() => copyText(`ip:${s.uid}`, s.ipAddress)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                            title="Salin IP"
                          >
                            {copiedToken === `ip:${s.uid}` ? (
                              <Check className="size-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      <div className="bg-[#18191c] border border-white/[0.06] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Gmail Terverifikasi
                          </div>
                          <div className="font-mono text-xs text-sky-300 truncate select-all">
                            {s.email}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(`em:${s.uid}`, s.email)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                          title="Salin Gmail"
                        >
                          {copiedToken === `em:${s.uid}` ? (
                            <Check className="size-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="bg-[#18191c] border border-white/[0.06] rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                            Firebase UID
                          </div>
                          <div className="font-mono text-xs text-zinc-300 truncate select-all">
                            {s.uid}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(`uid:${s.uid}`, s.uid)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                          title="Salin UID"
                        >
                          {copiedToken === `uid:${s.uid}` ? (
                            <Check className="size-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="size-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Action Bar (hidden for Owner self-session) */}
                    {!isSelfOwner && (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={!hasIp || isIpBanned}
                          onClick={() => openPendingRowBan('ip', s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-600 disabled:opacity-40 border border-rose-500/35 text-xs font-semibold text-rose-200 hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Globe className="size-3.5" />
                          <span>{isIpBanned ? 'IP Sudah Diblokir' : 'Ban IP'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={!s.email || isEmailBanned}
                          onClick={() => openPendingRowBan('email', s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-950/60 hover:bg-amber-600 disabled:opacity-40 border border-amber-500/35 text-xs font-semibold text-amber-200 hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Mail className="size-3.5" />
                          <span>{isEmailBanned ? 'Gmail Sudah Diblokir' : 'Ban Gmail'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openPendingRowBan('lockdown', s)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <ShieldAlert className="size-3.5" />
                          <span>Lockdown (UID + IP + Gmail)</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* ==================== TAB 2: BAN IP & GMAIL REGISTRY ==================== */
        <div className="space-y-4">
          {/* Manual Ban Form */}
          <form
            onSubmit={(e) => void handleManualBanSubmit(e)}
            className="bg-[#232428] border border-white/[0.08] rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Plus className="size-4 text-rose-400" />
                <span>Tambah Blokir IP atau Gmail Manual</span>
              </h3>
              <div className="inline-flex bg-[#18191c] border border-white/10 rounded-xl p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setManualBanType('ip')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    manualBanType === 'ip'
                      ? 'bg-rose-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Alamat IP
                </button>
                <button
                  type="button"
                  onClick={() => setManualBanType('email')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    manualBanType === 'email'
                      ? 'bg-amber-600 text-white'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Akun Gmail
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={manualTarget}
                onChange={(e) => setManualTarget(e.target.value)}
                placeholder={
                  manualBanType === 'ip'
                    ? 'Contoh: 182.1.45.90 atau 2001:db8::1'
                    : 'Contoh: pelaku.spam@gmail.com'
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#18191c] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-400"
              />
              <input
                type="text"
                maxLength={160}
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Alasan pemblokiran (opsional)..."
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#18191c] border border-white/10 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-400"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={actionBusy || !manualTarget.trim()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Ban className="size-3.5" />
                <span>
                  {actionBusy
                    ? 'Menyimpan...'
                    : manualBanType === 'ip'
                      ? 'Blokir IP Sekarang'
                      : 'Blokir Gmail Sekarang'}
                </span>
              </button>
            </div>
          </form>

          {/* Active Banned IP & Gmail Registry */}
          {filteredBans.length === 0 ? (
            <div className="bg-[#232428] border border-white/[0.07] rounded-2xl p-8 text-center space-y-2">
              <ShieldCheck className="size-8 text-emerald-400 mx-auto" />
              <p className="text-xs text-zinc-400">
                Belum ada IP atau Gmail yang masuk daftar blokir Owner.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredBans.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-[#232428] border border-white/[0.08] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          entry.banType === 'ip'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                        }`}
                      >
                        {entry.banType === 'ip' ? 'IP BAN' : 'GMAIL BAN'}
                      </span>
                      <span className="font-mono text-xs sm:text-sm font-bold text-white break-all select-all">
                        {entry.targetValue}
                      </span>
                      {entry.targetUsername && (
                        <span className="text-[11px] text-zinc-400">
                          (Akun: {entry.targetUsername})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-300 break-words">Alasan: {entry.reason}</p>
                    <p className="text-[10px] text-zinc-500 tabular-nums">
                      Diblokir {formatRelativeTime(entry.bannedAtMs, nowMs)}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleUnbanEntry(entry)}
                    className="self-start sm:self-center min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/40 text-xs font-semibold text-emerald-300 hover:text-white flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                  >
                    <Unlock className="size-3.5" />
                    <span>Cabut Blokir</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function OwnerSecurityVaultPanel({
  myProfile,
  isVerifiedAdmin,
  bannedUsers
}: OwnerSecurityVaultPanelProps) {
  // Hard runtime guard: zero subscriptions or DOM output for non-owners
  if (!isVerifiedAdmin || !myProfile?.uid) {
    return null;
  }

  return (
    <OwnerSecurityVaultInner
      myProfile={myProfile}
      isVerifiedAdmin={isVerifiedAdmin}
      bannedUsers={bannedUsers}
    />
  );
}
