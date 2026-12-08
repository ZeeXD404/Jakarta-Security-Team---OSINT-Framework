import React, { useEffect, useState } from 'react';
import { AnimatedFrameId, getFrameCatalogItem } from '../../shared/cultivationSystem';
import { cn } from '../../lib/utils';

type FrameSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface LuxuryAvatarFrameProps {
  avatarUrl?: string;
  username: string;
  frameId?: AnimatedFrameId | string;
  size?: FrameSize;
  isDaoSovereign?: boolean;
  className?: string;
}

/**
 * Matches Hayanaga/SillyTavern-AvatarDecorations-CSS ratio (84px decoration on 64px avatar = 1.3125x)
 */
const SIZE_MAP: Record<FrameSize, { outer: number; avatar: number; text: string }> = {
  xs: { outer: 42, avatar: 32, text: 'text-[11px]' },
  sm: { outer: 54, avatar: 41, text: 'text-xs' },
  md: { outer: 74, avatar: 56, text: 'text-sm' },
  lg: { outer: 108, avatar: 82, text: 'text-xl' },
  xl: { outer: 136, avatar: 104, text: 'text-2xl' }
};

function sanitizeAvatarSrc(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('https://') ||
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

export default function LuxuryAvatarFrame({
  avatarUrl,
  username,
  frameId = 'none',
  size = 'md',
  isDaoSovereign = false,
  className
}: LuxuryAvatarFrameProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [decoFailed, setDecoFailed] = useState(false);
  const dims = SIZE_MAP[size];
  const safeSrc = sanitizeAvatarSrc(avatarUrl);
  const initial = (username || 'O').trim().charAt(0).toUpperCase() || 'O';
  const catalogItem = getFrameCatalogItem(frameId);

  useEffect(() => {
    setImgFailed(false);
  }, [safeSrc]);

  useEffect(() => {
    setDecoFailed(false);
  }, [frameId, catalogItem?.assetUrl]);

  const renderAnimatedOverlay = () => {
    if (catalogItem?.assetUrl && !decoFailed) {
      return (
        <img
          key={catalogItem.assetUrl}
          src={catalogItem.assetUrl}
          alt={catalogItem.name}
          referrerPolicy="no-referrer"
          loading="eager"
          decoding="async"
          onError={() => setDecoFailed(true)}
          className="jst-dc-decoration-overlay"
        />
      );
    }

    if (frameId === 'dao_supreme') {
      return (
        <>
          <div
            aria-hidden="true"
            className="absolute -inset-1 rounded-full jst-aura-breathe pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(253,224,71,0.58) 44%, rgba(239,68,68,0.28) 68%, transparent 78%)'
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-[7%] rounded-full jst-spin-medium pointer-events-none"
            style={{
              background:
                'conic-gradient(from 0deg, #fde047, #ef4444, #ffffff, #f59e0b, #dc2626, #fef08a, #fde047)',
              WebkitMask:
                'radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px))',
              mask: 'radial-gradient(farthest-side, transparent calc(100% - 5px), #000 calc(100% - 4px))'
            }}
          />
          <svg
            viewBox="0 0 120 120"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full jst-spin-slow pointer-events-none z-10"
          >
            <circle
              cx="60"
              cy="60"
              r="54"
              fill="none"
              stroke="#fde047"
              strokeWidth="1.5"
              strokeDasharray="10 4 2 4"
            />
            {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
              <polygon
                key={deg}
                points="60,2 63,11 57,11"
                fill={deg % 60 === 0 ? '#fde047' : '#ef4444'}
                transform={`rotate(${deg} 60 60)`}
              />
            ))}
          </svg>
        </>
      );
    }

    // Fallback ring for legacy frame IDs
    const legacyColors: Record<string, string> = {
      celestial_crimson: '#ef4444',
      imperial_dragon: '#f59e0b',
      void_nebula: '#a855f7',
      phoenix_inferno: '#fb923c',
      immortal_jade: '#10b981'
    };
    const accent = legacyColors[frameId];
    if (accent) {
      return (
        <div
          aria-hidden="true"
          className="absolute inset-[9%] rounded-full jst-spin-medium pointer-events-none z-10"
          style={{
            background: `conic-gradient(from 0deg, ${accent}, #111827, #ffffff, ${accent})`,
            WebkitMask:
              'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))'
          }}
        />
      );
    }

    return null;
  };

  return (
    <div
      className={cn('jst-dc-avatar-wrap', className)}
      style={{ width: dims.outer, height: dims.outer }}
    >
      {/* Core Avatar Circle */}
      <div
        className={cn(
          'relative rounded-full overflow-hidden flex items-center justify-center bg-gray-900 border z-0',
          isDaoSovereign ? 'border-amber-300/80' : 'border-gray-300/70'
        )}
        style={{ width: dims.avatar, height: dims.avatar }}
      >
        {safeSrc && !imgFailed ? (
          <img
            src={safeSrc}
            alt={username}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center font-semibold text-white"
            style={{
              background: isDaoSovereign
                ? 'radial-gradient(circle at 30% 30%, rgba(253,224,71,0.38), #111827 75%)'
                : 'radial-gradient(circle at 30% 30%, rgba(55,65,81,0.9), #111827 75%)'
            }}
          >
            <span className={dims.text}>{initial}</span>
          </div>
        )}
      </div>

      {/* SillyTavern APNG Decoration / Frame Overlay */}
      {renderAnimatedOverlay()}
    </div>
  );
}
