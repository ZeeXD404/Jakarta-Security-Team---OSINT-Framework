import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DISCORD_NAMEPLATE_CATEGORIES,
  DISCORD_NAMEPLATES_CATALOG,
  getNameplateFallbackGradient
} from '../../shared/discordNameplatesSystem';
import {
  Camera,
  Image as ImageIcon,
  Save,
  Trophy,
  Crown,
  Check,
  X,
  QrCode,
  Plus,
  Ban,
  ShieldCheck
} from 'lucide-react';
import {
  AnimatedFrameId,
  CULTIVATION_REALMS_OVERVIEW,
  DC_FRAME_CATEGORIES,
  DcCategoryKey,
  PROFILE_FRAMES_CATALOG,
  PaidFrameId,
  calculateCultivationProgress
} from '../../shared/cultivationSystem';
import {
  ActivityType,
  PublicProfile,
  banUserAccount,
  compressImageFileToDataUrl,
  fetchLeaderboardProfiles,
  formatFriendlyError,
  unbanUserAccount,
  updateMyCosmeticProfile
} from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';
import DiscordNameplateCard, { encodeRoleTag, parseRoleTags } from './DiscordNameplateCard';

interface ProfileEditorPanelProps {
  myProfile: PublicProfile;
  isVerifiedAdmin?: boolean;
  bannedUids?: Set<string>;
  onOpenFrameStore: (frameId?: PaidFrameId) => void;
}

export function PublicProfileModal({
  profile,
  onClose,
  viewerIsDaoAdmin = false,
  adminUid = '',
  bannedUids,
  onBanChanged
}: {
  profile: PublicProfile | null;
  onClose: () => void;
  viewerIsDaoAdmin?: boolean;
  adminUid?: string;
  bannedUids?: Set<string>;
  onBanChanged?: () => void;
}) {
  const [banReason, setBanReason] = useState('');
  const [banBusy, setBanBusy] = useState(false);
  const [banFeedback, setBanFeedback] = useState<string | null>(null);
  const [localBanned, setLocalBanned] = useState<boolean | null>(null);

  useEffect(() => {
    setBanReason('');
    setBanFeedback(null);
    setLocalBanned(null);
  }, [profile?.uid]);

  if (!profile) return null;

  const progress = calculateCultivationProgress(profile.exp, profile.isDaoSovereign);
  const isTargetBanned =
    localBanned !== null ? localBanned : Boolean(bannedUids?.has(profile.uid));
  const canModerateTarget =
    viewerIsDaoAdmin &&
    Boolean(adminUid) &&
    profile.uid !== adminUid &&
    !profile.isDaoSovereign;

  const handleToggleBan = async () => {
    if (!canModerateTarget) return;
    setBanBusy(true);
    setBanFeedback(null);
    try {
      if (isTargetBanned) {
        await unbanUserAccount(profile.uid);
        setLocalBanned(false);
        setBanFeedback(`Pemblokiran ${profile.username} telah dicabut.`);
      } else {
        await banUserAccount({
          targetUid: profile.uid,
          targetUsername: profile.displayName || profile.username,
          reason: banReason || 'Melanggar aturan komunitas JST.',
          adminUid
        });
        setLocalBanned(true);
        setBanReason('');
        setBanFeedback(`${profile.username} resmi di-banned dari APK JST.`);
      }
      onBanChanged?.();
    } catch (err: any) {
      setBanFeedback(formatFriendlyError(err, 'Gagal memperbarui status banned.'));
    } finally {
      setBanBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] relative my-auto space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Profil"
            className="absolute top-3 right-3 z-20 min-h-[36px] min-w-[36px] bg-black/75 border border-white/15 hover:bg-black text-white flex items-center justify-center rounded-full cursor-pointer shadow-md"
          >
            <X className="size-4" />
          </button>

          <DiscordNameplateCard profile={profile} />
        </div>

        {/* Cultivation Stats Strip */}
        <div className="bg-[#111214] border border-[#2b2d31] rounded-xl p-3.5 grid grid-cols-2 gap-3 text-xs text-white shadow-lg">
          <div>
            <div className="text-[#949ba4]">Total EXP Kultivasi</div>
            <div className="font-bold text-sm tabular-nums mt-0.5 text-white">
              {profile.isDaoSovereign
                ? 'Tak Terbatas'
                : `${progress.currentExp.toLocaleString('id-ID')} EXP`}
            </div>
          </div>
          <div>
            <div className="text-[#949ba4]">Pesan Terkirim</div>
            <div className="font-bold text-sm tabular-nums mt-0.5 text-white">
              {profile.messageCount.toLocaleString('id-ID')} pesan
            </div>
          </div>
        </div>

        {/* Admin Moderation Controls (Visible only to DAO SURGAWI Admin) */}
        {canModerateTarget && (
          <div className="bg-white border border-red-200 rounded-xl p-3.5 space-y-2.5 shadow-lg text-gray-900">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-700">
                <Ban className="size-4 shrink-0" />
                <span>Kontrol Admin · Banned Pengguna</span>
              </div>
              {isTargetBanned && (
                <span className="px-2 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded">
                  SEDANG DIBLOKIR
                </span>
              )}
            </div>

            {banFeedback && (
              <div className="text-xs px-2.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200 text-gray-800">
                {banFeedback}
              </div>
            )}

            {!isTargetBanned && (
              <input
                type="text"
                maxLength={160}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Alasan banned (opsional, mis. Spam / Penipuan)..."
                className="w-full min-h-[38px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-red-500 rounded-lg text-xs text-gray-900 outline-none"
              />
            )}

            <button
              type="button"
              disabled={banBusy}
              onClick={() => void handleToggleBan()}
              className={`w-full min-h-[40px] px-3 py-2 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                isTargetBanned
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-red-600 hover:bg-red-700 text-white'
              }`}
            >
              {isTargetBanned ? (
                <>
                  <ShieldCheck className="size-4" />
                  <span>{banBusy ? 'Memproses...' : 'Cabut Status Banned'}</span>
                </>
              ) : (
                <>
                  <Ban className="size-4" />
                  <span>{banBusy ? 'Memblokir...' : 'Banned dari APK JST'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProfileEditorPanel({
  myProfile,
  isVerifiedAdmin = false,
  bannedUids,
  onOpenFrameStore
}: ProfileEditorPanelProps) {
  const [displayName, setDisplayName] = useState(myProfile.displayName || myProfile.username);
  const [username, setUsername] = useState(myProfile.username);
  const [bio, setBio] = useState(myProfile.bio);
  const [avatarUrl, setAvatarUrl] = useState(myProfile.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState(myProfile.bannerUrl);
  const [equippedFrame, setEquippedFrame] = useState<AnimatedFrameId>(myProfile.equippedFrame);

  // Discord Nameplate fields
  const [activityType, setActivityType] = useState<ActivityType>(myProfile.activityType || 'none');
  const [activityTitle, setActivityTitle] = useState(myProfile.activityTitle || '');
  const [activitySubtitle, setActivitySubtitle] = useState(myProfile.activitySubtitle || '');
  const [activityExtra, setActivityExtra] = useState(myProfile.activityExtra || '');
  const [roles, setRoles] = useState<string[]>(myProfile.roles || []);
  const [newRoleColor, setNewRoleColor] = useState('#ef3abc');
  const [newRoleName, setNewRoleName] = useState('');

  const [equippedNameplate, setEquippedNameplate] = useState<string>(
    myProfile.equippedNameplate || (myProfile.isDaoSovereign ? '2035' : 'aurora')
  );
  const [nameplateCatFilter, setNameplateCatFilter] = useState<string>('all');
  const [nameplateSearch, setNameplateSearch] = useState<string>('');
  const [hoveredNameplateId, setHoveredNameplateId] = useState<string | null>(null);
  const [brokenPosterIds, setBrokenPosterIds] = useState<Set<string>>(() => new Set());

  const [frameSearch, setFrameSearch] = useState('');
  const [frameCatFilter, setFrameCatFilter] = useState<'all' | 'owned' | DcCategoryKey>('all');

  const [saving, setSaving] = useState(false);
  const [processingImg, setProcessingImg] = useState<'avatar' | 'banner' | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<PublicProfile[]>([]);
  const [inspectProfile, setInspectProfile] = useState<PublicProfile | null>(null);

  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedUidRef = useRef<string>(myProfile.uid);
  const lastEquippedFrameRef = useRef<AnimatedFrameId>(myProfile.equippedFrame);

  // Only reset draft inputs when switching accounts; don't clobber unsaved edits on EXP/snapshot ticks
  useEffect(() => {
    if (lastSyncedUidRef.current !== myProfile.uid) {
      lastSyncedUidRef.current = myProfile.uid;
      lastEquippedFrameRef.current = myProfile.equippedFrame;
      setDisplayName(myProfile.displayName || myProfile.username);
      setUsername(myProfile.username);
      setBio(myProfile.bio);
      setAvatarUrl(myProfile.avatarUrl);
      setBannerUrl(myProfile.bannerUrl);
      setEquippedFrame(myProfile.equippedFrame);
      setEquippedNameplate(myProfile.equippedNameplate || (myProfile.isDaoSovereign ? '2035' : 'aurora'));
      setActivityType(myProfile.activityType || 'none');
      setActivityTitle(myProfile.activityTitle || '');
      setActivitySubtitle(myProfile.activitySubtitle || '');
      setActivityExtra(myProfile.activityExtra || '');
      setRoles(myProfile.roles || []);
    } else if (lastEquippedFrameRef.current !== myProfile.equippedFrame) {
      lastEquippedFrameRef.current = myProfile.equippedFrame;
      setEquippedFrame(myProfile.equippedFrame);
    }
  }, [myProfile]);

  useEffect(() => {
    void fetchLeaderboardProfiles(20)
      .then(setLeaderboard)
      .catch(() => {});
  }, [myProfile.exp, myProfile.equippedFrame, myProfile.displayName]);

  const progress = calculateCultivationProgress(myProfile.exp, myProfile.isDaoSovereign);
  const parsedRoleTags = parseRoleTags(roles);

  const filteredNameplates = useMemo(() => {
    const q = nameplateSearch.trim().toLowerCase();
    return DISCORD_NAMEPLATES_CATALOG.filter((item) => {
      if (nameplateCatFilter !== 'all' && item.category !== nameplateCatFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [nameplateCatFilter, nameplateSearch]);

  const handleUploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSaveError(null);
    setProcessingImg('avatar');
    try {
      const compressed = await compressImageFileToDataUrl(file, 200, 200, 27500);
      setAvatarUrl(compressed);
      setSaveMessage('Foto profil siap disimpan.');
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal memproses foto profil.');
    } finally {
      setProcessingImg(null);
    }
  };

  const handleUploadBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSaveError(null);
    setProcessingImg('banner');
    try {
      const compressed = await compressImageFileToDataUrl(file, 720, 240, 64000);
      setBannerUrl(compressed);
      setSaveMessage('Banner profil siap disimpan.');
    } catch (err: any) {
      setSaveError(err?.message || 'Gagal memproses banner profil.');
    } finally {
      setProcessingImg(null);
    }
  };

  const handleAddRoleTag = () => {
    const clean = newRoleName.replace(/\|/g, '').trim().slice(0, 24);
    if (!clean) return;
    if (roles.length >= 8) {
      setSaveError('Maksimal 8 role kustom pada Nameplate.');
      return;
    }
    const isDuplicate = parseRoleTags(roles).some(
      (tag) => tag.name.toLowerCase() === clean.toLowerCase()
    );
    if (isDuplicate) {
      setSaveError(`Role "${clean}" sudah ada di Nameplate Anda.`);
      return;
    }
    const encoded = encodeRoleTag(newRoleColor, clean);
    setRoles((prev) => [...prev, encoded]);
    setNewRoleName('');
    setSaveError(null);
  };

  const handleRemoveRoleTag = (targetName: string, targetColor: string) => {
    setRoles((prev) => {
      const encoded = `${targetColor}|${targetName}`;
      const matchIdx = prev.findIndex((entry) => entry.trim() === encoded);
      if (matchIdx >= 0) {
        return prev.filter((_, i) => i !== matchIdx);
      }
      return prev.filter((entry) => !entry.endsWith(`|${targetName}`));
    });
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaveMessage(null);
    setSaving(true);
    try {
      await updateMyCosmeticProfile(
        myProfile.uid,
        myProfile,
        {
          username,
          displayName,
          bio,
          avatarUrl,
          bannerUrl,
          equippedFrame,
          equippedNameplate,
          activityType,
          activityTitle,
          activitySubtitle,
          activityExtra,
          roles
        },
        isVerifiedAdmin
      );
      lastEquippedFrameRef.current = equippedFrame;
      setSaveMessage('Nameplate & perubahan profil berhasil disimpan.');
    } catch (err: any) {
      setSaveError(formatFriendlyError(err, 'Gagal menyimpan perubahan profil.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 text-gray-900">
      {/* Live Discord Nameplate Preview + Cultivation Level Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-4">
          <div className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            Pratinjau Nameplate Langsung
          </div>
          <DiscordNameplateCard
            profile={myProfile}
            overrideDisplayName={displayName}
            overrideUsername={username || myProfile.username}
            overrideBio={bio}
            overrideAvatarUrl={avatarUrl}
            overrideBannerUrl={bannerUrl}
            overrideFrameId={equippedFrame}
            overrideNameplateId={equippedNameplate}
            overrideActivityType={activityType}
            overrideActivityTitle={activityTitle}
            overrideActivitySubtitle={activitySubtitle}
            overrideActivityExtra={activityExtra}
            overrideRoles={roles}
          />

          <div className="border border-gray-200 bg-white p-4 rounded-xl space-y-2 shadow-xs">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="text-gray-600 font-semibold">Kemajuan Level Kultivasi</span>
              <span className="text-gray-900 font-bold">
                {myProfile.isDaoSovereign
                  ? 'MAX (99999)'
                  : progress.expNeededForNextLevel > 0
                    ? `${progress.expIntoLevel} / ${progress.expNeededForNextLevel} EXP`
                    : 'Level 100 Maksimal'}
              </span>
            </div>
            <div className="w-full h-2.5 bg-gray-200 rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-300 rounded-full"
                style={{
                  width: `${progress.progressPercent}%`,
                  backgroundColor: '#111827'
                }}
              />
            </div>
            <div className="text-[11px] text-gray-500 tabular-nums">
              Total EXP: {myProfile.exp.toLocaleString('id-ID')} · Pesan:{' '}
              {myProfile.messageCount.toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        {/* Profile & Nameplate Editor Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 border border-gray-200 bg-white rounded-xl p-5 space-y-5 shadow-xs"
        >
          <h4 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
            Ubah Nameplate, Profil, Foto, Banner &amp; Bingkai
          </h4>

          {saveError && (
            <div className="p-3 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700">
              {saveError}
            </div>
          )}
          {saveMessage && (
            <div className="p-3 border border-emerald-200 bg-emerald-50 rounded-lg text-xs text-emerald-700">
              {saveMessage}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Nama Tampilan (Display Name)
              </label>
              <input
                type="text"
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Nama tampilan di Nameplate"
                className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-sm text-gray-900 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-sm text-gray-900 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              About Me / Bio Singkat
            </label>
            <textarea
              rows={2}
              maxLength={180}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tulis status atau bio About Me Anda..."
              className="w-full px-3.5 py-2 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-sm text-gray-900 rounded-lg resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">Foto Profil</label>
              <input
                ref={avatarFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUploadAvatar(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingImg !== null}
                onClick={() => avatarFileRef.current?.click()}
                className="w-full min-h-[44px] px-3.5 py-2 border border-gray-200 hover:bg-gray-50 bg-white text-gray-900 text-xs font-semibold flex items-center justify-center gap-2 rounded-lg cursor-pointer"
              >
                <Camera className="size-4 text-gray-700" />
                <span>{processingImg === 'avatar' ? 'Memproses...' : 'Pilih Foto Profil'}</span>
              </button>
              <input
                type="url"
                value={avatarUrl.startsWith('data:') ? '' : avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="Atau URL gambar https://..."
                className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-xs text-gray-900 rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">Banner Cover</label>
              <input
                ref={bannerFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleUploadBanner(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingImg !== null}
                onClick={() => bannerFileRef.current?.click()}
                className="w-full min-h-[44px] px-3.5 py-2 border border-gray-200 hover:bg-gray-50 bg-white text-gray-900 text-xs font-semibold flex items-center justify-center gap-2 rounded-lg cursor-pointer"
              >
                <ImageIcon className="size-4 text-gray-700" />
                <span>{processingImg === 'banner' ? 'Memproses...' : 'Pilih Banner Profil'}</span>
              </button>
              <input
                type="url"
                value={bannerUrl.startsWith('data:') ? '' : bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                placeholder="Atau URL banner https://..."
                className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white outline-none text-xs text-gray-900 rounded-lg"
              />
            </div>
          </div>

          {/* Discord Nameplate Activity Section */}
          <div className="border-t border-gray-100 pt-4 space-y-3">
            <label className="block text-xs font-semibold text-gray-700">
              Aktivitas Nameplate (Discord Activity)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { key: 'none', label: 'Tidak Ada' },
                  { key: 'listen', label: 'Mendengarkan' },
                  { key: 'game', label: 'Bermain Game' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setActivityType(opt.key)}
                  className={`min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                    activityType === opt.key
                      ? 'bg-gray-900 border-gray-900 text-white'
                      : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {activityType !== 'none' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  maxLength={64}
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder={activityType === 'listen' ? 'Judul Lagu' : 'Nama Game'}
                  className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-lg text-xs text-gray-900 outline-none"
                />
                <input
                  type="text"
                  maxLength={64}
                  value={activitySubtitle}
                  onChange={(e) => setActivitySubtitle(e.target.value)}
                  placeholder={activityType === 'listen' ? 'by Artis' : 'Detail / Mode'}
                  className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-lg text-xs text-gray-900 outline-none"
                />
                <input
                  type="text"
                  maxLength={64}
                  value={activityExtra}
                  onChange={(e) => setActivityExtra(e.target.value)}
                  placeholder={activityType === 'listen' ? 'Nama Album' : 'Status Tambahan'}
                  className="w-full min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-lg text-xs text-gray-900 outline-none"
                />
              </div>
            )}
          </div>

          {/* Discord Nameplate Custom Colored Roles */}
          <div className="border-t border-gray-100 pt-4 space-y-2.5">
            <label className="block text-xs font-semibold text-gray-700">
              Role Kustom Nameplate (maks. 8)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={newRoleColor}
                onChange={(e) => setNewRoleColor(e.target.value)}
                aria-label="Warna Role"
                className="w-10 h-10 p-1 bg-white border border-gray-200 rounded-lg cursor-pointer shrink-0"
              />
              <input
                type="text"
                maxLength={24}
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="Nama role (mis. Developer, Trader)"
                className="flex-1 min-h-[40px] px-3 py-1.5 bg-gray-50 border border-gray-200 focus:border-gray-900 rounded-lg text-xs text-gray-900 outline-none"
              />
              <button
                type="button"
                onClick={handleAddRoleTag}
                className="min-h-[40px] px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="size-3.5" />
                <span>Tambah</span>
              </button>
            </div>
            {parsedRoleTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {parsedRoleTags.map((tag, idx) => (
                  <span
                    key={`${tag.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#222328] text-white text-xs rounded-md"
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: tag.color }}
                    />
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRoleTag(tag.name, tag.color)}
                      className="text-gray-400 hover:text-white cursor-pointer ml-0.5"
                      aria-label={`Hapus role ${tag.name}`}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Official Discord Shop Nameplates Section (236 Animasi WebM) */}
          <div className="border-t border-gray-100 pt-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-semibold text-gray-700">
                  Nameplate Discord Shop (236 Animasi WebM)
                </label>
                <p className="text-[11px] text-gray-500">
                  Pilih banner nameplate animasi resmi untuk menghiasi nama tampilan profil Anda.
                </p>
              </div>
              <input
                type="text"
                value={nameplateSearch}
                onChange={(e) => setNameplateSearch(e.target.value)}
                placeholder="Cari nama nameplate..."
                className="w-full sm:w-48 min-h-[34px] px-3 py-1 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-lg text-xs text-gray-900 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {DISCORD_NAMEPLATE_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setNameplateCatFilter(cat.key)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    nameplateCatFilter === cat.key
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setEquippedNameplate('none')}
                className={`min-h-[56px] p-3 border text-left rounded-xl flex items-center justify-between gap-2 cursor-pointer ${
                  equippedNameplate === 'none'
                    ? 'border-gray-900 bg-gray-100 text-gray-900'
                    : 'border-gray-200 bg-white text-gray-700'
                }`}
              >
                <span className="text-xs font-semibold">Tanpa Nameplate (Standar)</span>
                {equippedNameplate === 'none' && <Check className="size-4 text-gray-900" />}
              </button>

              {filteredNameplates.map((np) => {
                const selected = equippedNameplate === np.id;
                const isHovered = hoveredNameplateId === np.id;
                const shouldPlayVideo = selected || isHovered;

                return (
                  <button
                    key={np.id}
                    type="button"
                    onClick={() => setEquippedNameplate(np.id)}
                    onMouseEnter={() => setHoveredNameplateId(np.id)}
                    onMouseLeave={() => setHoveredNameplateId(null)}
                    className={`relative min-h-[64px] rounded-xl overflow-hidden border p-2.5 text-left cursor-pointer transition-all flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-gray-900 ring-2 ring-gray-900 shadow-md'
                        : 'border-gray-200 hover:border-gray-400 bg-gray-900'
                    }`}
                  >
                    <div
                      className="absolute inset-0 bg-[#16171a] overflow-hidden pointer-events-none"
                      style={{ background: getNameplateFallbackGradient(np.id, np.category) }}
                    >
                      {/* Static poster image when available; cleanly hidden on missing file */}
                      {np.posterUrl && !brokenPosterIds.has(np.id) && (
                        <img
                          src={np.posterUrl}
                          alt=""
                          loading="lazy"
                          onError={() =>
                            setBrokenPosterIds((prev) => {
                              if (prev.has(np.id)) return prev;
                              const next = new Set(prev);
                              next.add(np.id);
                              return next;
                            })
                          }
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}

                      {/* Smooth looping video when hovered or selected */}
                      {shouldPlayVideo && !brokenPosterIds.has(np.id) && (
                        <video
                          key={np.assetUrl}
                          src={np.assetUrl}
                          poster={np.posterUrl}
                          autoPlay
                          loop
                          muted
                          playsInline
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="absolute inset-0 w-full h-full object-cover opacity-90"
                        />
                      )}

                      <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-transparent pointer-events-none" />
                    </div>

                    <div className="relative z-10 min-w-0 pr-2">
                      <div className="text-xs font-extrabold text-white truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                        {np.name}
                      </div>
                      <div className="text-[10px] text-gray-200 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                        {np.categoryLabel}
                      </div>
                    </div>

                    <div className="relative z-10 shrink-0">
                      {selected ? (
                        <span className="px-2 py-0.5 rounded-md bg-white text-gray-900 text-[10px] font-bold shadow-xs">
                          Dipilih
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md bg-black/60 text-white border border-white/20 text-[10px] font-medium">
                          Pilih
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frame Selector */}
          <div className="border-t border-gray-100 pt-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-gray-700">
                Bingkai Profil ({PROFILE_FRAMES_CATALOG.length - 1} Koleksi Animasi)
              </label>
              <input
                type="text"
                value={frameSearch}
                onChange={(e) => setFrameSearch(e.target.value)}
                placeholder="Cari bingkai..."
                className="w-full sm:w-48 min-h-[34px] px-3 py-1 bg-gray-50 border border-gray-200 focus:border-gray-900 focus:bg-white rounded-lg text-xs text-gray-900 outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setFrameCatFilter('all')}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  frameCatFilter === 'all'
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                onClick={() => setFrameCatFilter('owned')}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                  frameCatFilter === 'owned'
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                Dimiliki
              </button>
              {DC_FRAME_CATEGORIES.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setFrameCatFilter(cat.key)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                    frameCatFilter === cat.key
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[360px] overflow-y-auto pr-1">
              <button
                type="button"
                onClick={() => setEquippedFrame('none')}
                className={`min-h-[56px] p-3 border text-left rounded-xl flex items-center justify-between gap-2 cursor-pointer ${
                  equippedFrame === 'none'
                    ? 'border-gray-900 bg-gray-100 text-gray-900'
                    : 'border-gray-200 bg-white text-gray-700'
                }`}
              >
                <span className="text-xs font-semibold">Tanpa Bingkai</span>
                {equippedFrame === 'none' && <Check className="size-4 text-gray-900" />}
              </button>

              {PROFILE_FRAMES_CATALOG.filter((frame) => {
                if (frame.exclusiveOwner && !myProfile.isDaoSovereign) return false;
                const unlocked =
                  isVerifiedAdmin || myProfile.unlockedFrames.includes(frame.id);
                if (frameCatFilter === 'owned' && !unlocked) return false;
                if (
                  frameCatFilter !== 'all' &&
                  frameCatFilter !== 'owned' &&
                  frame.category !== frameCatFilter
                ) {
                  return false;
                }
                if (frameSearch.trim()) {
                  const q = frameSearch.trim().toLowerCase();
                  return (
                    frame.name.toLowerCase().includes(q) ||
                    frame.categoryLabel.toLowerCase().includes(q)
                  );
                }
                return true;
              }).map((frame) => {
                const unlocked =
                  isVerifiedAdmin || myProfile.unlockedFrames.includes(frame.id);
                const selected = equippedFrame === frame.id;

                return (
                  <div
                    key={frame.id}
                    className={`p-3 border rounded-xl flex items-center justify-between gap-2 ${
                      selected ? 'border-gray-900 bg-gray-50' : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="p-1.5 rounded-full border border-[#383a40] shrink-0"
                        style={{ background: 'radial-gradient(circle, #383a40 0%, #222328 100%)' }}
                      >
                        <LuxuryAvatarFrame
                          avatarUrl={avatarUrl}
                          username={username || myProfile.username}
                          frameId={frame.id}
                          size="xs"
                          isDaoSovereign={myProfile.isDaoSovereign}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 truncate">
                          {frame.name}
                        </div>
                        <div className="text-[11px] text-gray-500 truncate">
                          {unlocked ? 'Terbuka' : 'Rp 15.000'}
                        </div>
                      </div>
                    </div>

                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => setEquippedFrame(frame.id)}
                        className="min-h-[36px] px-2.5 py-1 border border-gray-300 hover:bg-gray-100 text-xs font-semibold text-gray-900 rounded-lg cursor-pointer shrink-0"
                      >
                        {selected ? 'Dipilih' : 'Pilih'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenFrameStore(frame.id as PaidFrameId)}
                        className="min-h-[36px] px-2.5 py-1 bg-gray-900 hover:bg-gray-800 text-xs font-semibold text-white rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <QrCode className="size-3" />
                        <span>Beli</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] px-5 py-3 bg-gray-900 hover:bg-gray-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Save className="size-4" />
            <span>{saving ? 'Menyimpan Perubahan...' : 'Simpan Nameplate & Profil'}</span>
          </button>
        </form>
      </div>

      {/* Leaderboard & Realm Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 border border-gray-200 bg-white rounded-xl p-4 space-y-3 shadow-xs">
          <div className="flex items-center gap-2 border-b border-gray-100 pb-2.5">
            <Trophy className="size-4 text-amber-500" />
            <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide">
              Peringkat Kultivator Teratas
            </h4>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {leaderboard.map((row, idx) => {
              const p = calculateCultivationProgress(row.exp, row.isDaoSovereign);
              return (
                <button
                  key={row.uid}
                  type="button"
                  onClick={() => setInspectProfile(row)}
                  className="w-full p-2.5 border border-gray-200 hover:bg-gray-50 bg-white rounded-xl flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-semibold text-gray-500 w-5 tabular-nums">
                      #{idx + 1}
                    </span>
                    <LuxuryAvatarFrame
                      avatarUrl={row.avatarUrl}
                      username={row.username}
                      frameId={row.equippedFrame}
                      size="xs"
                      isDaoSovereign={row.isDaoSovereign}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 truncate flex items-center gap-1">
                        <span>{row.displayName || row.username}</span>
                        {row.isDaoSovereign && <Crown className="size-3 text-amber-500 shrink-0" />}
                      </div>
                      <div className="text-[11px] text-gray-600 truncate">
                        Lv. {p.level} · {p.realmName}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-gray-600 tabular-nums shrink-0">
                    {row.isDaoSovereign ? '∞ EXP' : `${row.exp} EXP`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 border border-gray-200 bg-white rounded-xl p-4 space-y-2.5 shadow-xs">
          <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wide border-b border-gray-100 pb-2">
            Tingkatan Alam Kultivasi
          </h4>
          <div className="space-y-1.5 text-xs">
            {CULTIVATION_REALMS_OVERVIEW.map((r) => (
              <div
                key={r.range}
                className="flex items-center justify-between gap-2 py-1 border-b border-gray-100 last:border-none"
              >
                <span className="font-semibold text-gray-900">{r.name}</span>
                <span className="text-gray-500 shrink-0 tabular-nums">{r.range}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 pt-1">
            Setiap pesan di Room Publik atau Grup memberikan +25 EXP. Kebutuhan EXP meningkat eksponensial di level lebih tinggi.
          </p>
        </div>
      </div>

      <PublicProfileModal
        profile={inspectProfile}
        onClose={() => setInspectProfile(null)}
        viewerIsDaoAdmin={isVerifiedAdmin}
        adminUid={myProfile.uid}
        bannedUids={bannedUids}
      />
    </div>
  );
}
