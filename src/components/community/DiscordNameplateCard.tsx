import React, { useEffect, useState } from 'react';
import { Crown, Disc3, Gamepad2 } from 'lucide-react';
import { calculateCultivationProgress } from '../../shared/cultivationSystem';
import { getNameplateFallbackGradient, getNameplateItem } from '../../shared/discordNameplatesSystem';
import { PublicProfile, sanitizeSafeMediaUrl } from '../../services/communityService';
import LuxuryAvatarFrame from './LuxuryAvatarFrame';

export interface NameplateRoleTag {
  color: string;
  name: string;
}

export function parseRoleTags(rawRoles?: string[]): NameplateRoleTag[] {
  if (!Array.isArray(rawRoles)) return [];
  const parsed: NameplateRoleTag[] = [];
  for (const entry of rawRoles) {
    if (typeof entry !== 'string') continue;
    const pipeIdx = entry.indexOf('|');
    if (pipeIdx > 0) {
      const color = entry.slice(0, pipeIdx).trim();
      const name = entry.slice(pipeIdx + 1).trim();
      if (/^#[0-9a-fA-F]{6}$/.test(color) && name) {
        parsed.push({ color, name });
      }
    }
  }
  return parsed;
}

export function encodeRoleTag(color: string, name: string): string {
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color.trim()) ? color.trim() : '#ef3abc';
  const cleanName = name.replace(/\|/g, '').trim().slice(0, 24);
  return `${safeColor}|${cleanName}`;
}

function formatMemberSince(ms: number): string {
  try {
    return new Date(ms || Date.now()).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return 'Recently';
  }
}

interface DiscordNameplateCardProps {
  profile: PublicProfile;
  /** Optional live overrides for previewing unsaved edits */
  overrideDisplayName?: string;
  overrideUsername?: string;
  overrideBio?: string;
  overrideAvatarUrl?: string;
  overrideBannerUrl?: string;
  overrideFrameId?: string;
  overrideNameplateId?: string;
  overrideActivityType?: 'none' | 'listen' | 'game';
  overrideActivityTitle?: string;
  overrideActivitySubtitle?: string;
  overrideActivityExtra?: string;
  overrideRoles?: string[];
  className?: string;
}

/**
 * Profile Nameplate powered by official Discord Shop Nameplates (236 Animated WebM assets)
 * combined with SillyTavern-AvatarDecorations animated frames.
 */
export default function DiscordNameplateCard({
  profile,
  overrideDisplayName,
  overrideUsername,
  overrideBio,
  overrideAvatarUrl,
  overrideBannerUrl,
  overrideFrameId,
  overrideNameplateId,
  overrideActivityType,
  overrideActivityTitle,
  overrideActivitySubtitle,
  overrideActivityExtra,
  overrideRoles,
  className = ''
}: DiscordNameplateCardProps) {
  const username = overrideUsername ?? profile.username;
  const displayName = (overrideDisplayName ?? profile.displayName ?? '').trim() || username;
  const bio = overrideBio ?? profile.bio;
  const avatarUrl = overrideAvatarUrl ?? profile.avatarUrl;
  const safeBanner = sanitizeSafeMediaUrl(overrideBannerUrl ?? profile.bannerUrl, 65000);
  const frameId = overrideFrameId ?? profile.equippedFrame;
  const nameplateId = overrideNameplateId ?? profile.equippedNameplate ?? (profile.isDaoSovereign ? '2035' : 'aurora');
  const nameplateItem = getNameplateItem(nameplateId);
  const activityType = overrideActivityType ?? profile.activityType ?? 'none';
  const activityTitle = overrideActivityTitle ?? profile.activityTitle ?? '';
  const activitySubtitle = overrideActivitySubtitle ?? profile.activitySubtitle ?? '';
  const activityExtra = overrideActivityExtra ?? profile.activityExtra ?? '';
  const customRoles = parseRoleTags(overrideRoles ?? profile.roles);

  const [bannerFailed, setBannerFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    setBannerFailed(false);
  }, [safeBanner]);

  useEffect(() => {
    setPosterFailed(false);
    setVideoFailed(false);
  }, [nameplateItem?.id]);

  const progress = calculateCultivationProgress(profile.exp, profile.isDaoSovereign);
  const fallbackNameplateGradient = nameplateItem
    ? getNameplateFallbackGradient(nameplateItem.id, nameplateItem.category)
    : undefined;

  return (
    <div
      className={`relative rounded-[15px] bg-[#222328] text-white overflow-hidden shadow-lg w-full ${className}`}
    >
      {/* Cover Banner (Discord Nameplate .cover) */}
      <div
        className="w-full h-[108px] bg-[#1e1f22] relative overflow-hidden"
        style={{
          background: profile.isDaoSovereign
            ? 'linear-gradient(135deg, #f59e0b 0%, #dc2626 55%, #111214 100%)'
            : 'linear-gradient(135deg, #4f46e5 0%, #2563eb 55%, #111214 100%)'
        }}
      >
        {safeBanner && !bannerFailed && (
          <img
            src={safeBanner}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover pointer-events-none select-none"
          />
        )}
      </div>

      {/* Overlapping Avatar on Top-Left */}
      <div className="px-5 relative">
        <div className="-mt-[62px] inline-flex rounded-full bg-[#222328] p-1.5 border-[6px] border-[#222328] shadow-md">
          <LuxuryAvatarFrame
            avatarUrl={avatarUrl}
            username={displayName}
            frameId={frameId}
            size="lg"
            isDaoSovereign={profile.isDaoSovereign}
          />
        </div>
      </div>

      {/* Official Discord Shop Nameplate Banner (Animated 448x84 WebM Header) */}
      {nameplateItem ? (
        <div className="relative mx-4 mt-2 rounded-[12px] overflow-hidden border border-white/10 shadow-md">
          <div
            className="relative w-full h-[72px] sm:h-[80px] bg-[#16171a] flex items-center px-4 overflow-hidden"
            style={fallbackNameplateGradient ? { background: fallbackNameplateGradient } : undefined}
          >
            {nameplateItem.posterUrl && !posterFailed && (
              <img
                src={nameplateItem.posterUrl}
                alt=""
                onError={() => setPosterFailed(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
              />
            )}
            {!videoFailed && (
              <video
                key={nameplateItem.assetUrl}
                src={nameplateItem.assetUrl}
                poster={!posterFailed ? nameplateItem.posterUrl : undefined}
                autoPlay
                loop
                muted
                playsInline
                onError={() => setVideoFailed(true)}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
              />
            )}
            {/* Subtle dark gradient overlay for text readability */}
            <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/40 to-black/25 pointer-events-none" />

            <div className="relative z-10 flex flex-col justify-center min-w-0 pr-2">
              <div className="flex items-center gap-2">
                <span className="text-[20px] sm:text-[22px] font-black text-white leading-tight break-words drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
                  {displayName}
                </span>
                {profile.isDaoSovereign && (
                  <Crown className="size-5 text-amber-300 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] mt-0.5">
                <span className="text-[#dbdee1]">@{username}</span>
                <span aria-hidden="true">·</span>
                <span
                  className="px-1.5 py-0.5 rounded text-[11px] font-bold text-white shadow-xs"
                  style={{ backgroundColor: progress.realmBadgeHex }}
                >
                  Lv. {progress.level} · {progress.realmName}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-[#111214] rounded-[15px] p-4 mx-4 mb-2 mt-2 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[22px] sm:text-[25px] font-bold text-white leading-tight break-words">
              {displayName}
            </span>
            {profile.isDaoSovereign && (
              <Crown className="size-5 text-amber-400 shrink-0" />
            )}
          </div>
          <div className="text-sm font-semibold text-[#b5bac1] flex flex-wrap items-center gap-1.5 mt-0.5">
            <span>@{username}</span>
            <span aria-hidden="true">·</span>
            <span style={{ color: progress.realmBadgeHex }}>
              Lv. {progress.level} · {progress.realmName}
            </span>
          </div>
        </div>
      )}

      {/* Inner Dark Nameplate Details Block */}
      <div className="bg-[#111214] rounded-[15px] p-4 mx-4 mb-4 mt-2 space-y-3">
        {nameplateItem && (
          <div className="text-[11px] font-semibold text-[#949ba4] flex items-center justify-between pb-1 border-b border-[#1d1e21]">
            <span>Discord Nameplate</span>
            <span className="text-white font-bold">{nameplateItem.name}</span>
          </div>
        )}

        <div className="border-b-[3px] border-[#1d1e21]" />

        {/* About Me */}
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
            About Me
          </div>
          <p className="text-sm text-[#dbdee1] leading-relaxed break-words">
            {bio || 'Kultivator aktif di JST Room Chat.'}
          </p>
        </div>

        {/* Member Since */}
        <div className="space-y-1">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
            Member Since
          </div>
          <div className="text-sm text-[#dbdee1]">
            {formatMemberSince(profile.createdAtMs)}
          </div>
        </div>

        {/* Optional Activity (Listening / Playing) */}
        {activityType !== 'none' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
              {activityType === 'listen' ? 'Listening to Music' : 'Playing a Game'}
            </div>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-[#1d1e21] flex items-center justify-center shrink-0">
                {activityType === 'listen' ? (
                  <Disc3 className="size-6 text-emerald-400" />
                ) : (
                  <Gamepad2 className="size-6 text-indigo-400" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {activityTitle || (activityType === 'listen' ? 'Sedang Mendengarkan Musik' : 'Sedang Bermain')}
                </div>
                {activitySubtitle && (
                  <div className="text-xs text-[#b5bac1] truncate">{activitySubtitle}</div>
                )}
                {activityExtra && (
                  <div className="text-xs text-[#949ba4] truncate">{activityExtra}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Roles (.rolelist & .role) */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#b5bac1]">
            Roles
          </div>
          <div className="flex flex-wrap gap-1.5">
            {profile.isDaoSovereign && (
              <div className="flex items-center gap-1.5 bg-[#1d1e21] px-2.5 py-1 rounded-[6px]">
                <span className="w-3.5 h-3.5 rounded-full bg-amber-400 shrink-0" />
                <span className="text-xs font-medium text-white">Admin · DAO SURGAWI</span>
              </div>
            )}
            <div className="flex items-center gap-1.5 bg-[#1d1e21] px-2.5 py-1 rounded-[6px]">
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0"
                style={{ backgroundColor: progress.realmBadgeHex }}
              />
              <span className="text-xs font-medium text-white">{progress.realmName}</span>
            </div>
            {customRoles.map((r, idx) => (
              <div
                key={`${r.name}-${idx}`}
                className="flex items-center gap-1.5 bg-[#1d1e21] px-2.5 py-1 rounded-[6px]"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0"
                  style={{ backgroundColor: r.color }}
                />
                <span className="text-xs font-medium text-white">{r.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
