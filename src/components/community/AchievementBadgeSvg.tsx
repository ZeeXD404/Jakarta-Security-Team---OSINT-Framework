import React, { useId } from 'react';
import {
  AchievementBadgeRecord,
  BADGE_SPEED_OPTIONS,
  BadgeIconKey,
  sanitizeHexColor
} from '../../shared/achievementBadges';

interface AchievementBadgeSvgProps {
  badge: Pick<
    AchievementBadgeRecord,
    | 'name'
    | 'subtitle'
    | 'style'
    | 'icon'
    | 'primaryColor'
    | 'secondaryColor'
    | 'bgColor'
    | 'textColor'
    | 'speed'
  >;
  variant?: 'plaque' | 'compact';
  className?: string;
}

function renderVectorIcon(icon: BadgeIconKey, stroke: string) {
  switch (icon) {
    case 'crown':
      return (
        <path
          d="M3 17h18l-1.5-9-4.5 4-3-6-3 6-4.5-4L3 17zm0 3h18"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'shield':
      return (
        <path
          d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3zm-2.5 9l1.8 1.8L15 10"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'star':
      return (
        <polygon
          points="12 2.8 14.9 8.6 21.3 9.5 16.6 14 17.7 20.4 12 17.3 6.3 20.4 7.4 14 2.7 9.5 9.1 8.6 12 2.8"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'flame':
      return (
        <path
          d="M12 2.8c2.6 3.2 6 5.9 6 10.2a6 6 0 1 1-12 0c0-2.4 1.2-4.6 2.8-6.2.2 1.6 1 2.7 2.2 3.1-.4-2.8.1-5.2 1-7.1z"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'bolt':
      return (
        <polygon
          points="13 2.5 4.5 13.5 11.5 13.5 10.5 21.5 19.5 10.5 12.5 10.5 13 2.5"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'trophy':
      return (
        <path
          d="M7 4h10v5a5 5 0 0 1-10 0V4zm0 2H4v2a3 3 0 0 0 3 3m10-5h3v2a3 3 0 0 1-3 3m-5 3v4m-4 2h8"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'code':
      return (
        <path
          d="M8 7l-5 5 5 5m8-10l5 5-5 5m-3-12l-2 14"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'bug':
      return (
        <path
          d="M9 7a3 3 0 0 1 6 0m-7 3h8v5a4 4 0 0 1-8 0v-5zm-4 2h4m8 0h4M5 8l3 2m11-2-3 2M5 18l3-2m11 2-3-2"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'eye':
      return (
        <g stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="2.8" />
        </g>
      );
    case 'gem':
      return (
        <path
          d="M6.5 4h11L21 9.5 12 20.5 3 9.5 6.5 4zM3 9.5h18M12 20.5L8.5 9.5 12 4l3.5 5.5L12 20.5z"
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'rocket':
      return (
        <path
          d="M14.5 9.5L9.5 14.5M20 4c-4.5 0-8.5 1.8-11 5.5L6 14l4 4 4.5-3c3.7-2.5 5.5-6.5 5.5-11zM6 14l-2.5 2.5.5 3.5 3.5.5L10 18"
          stroke={stroke}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'sword':
      return (
        <path
          d="M19 4l-3 1-8.5 8.5 3 3L19 8l1-4h-1zM6.5 12.5l5 5M7 17l-3 3"
          stroke={stroke}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'heart':
      return (
        <path
          d="M12 20s-7.5-4.7-9-9.2C2 7.5 4.4 4.5 7.7 4.5c2 0 3.4 1.1 4.3 2.5.9-1.4 2.3-2.5 4.3-2.5 3.3 0 5.7 3 4.7 6.3-1.5 4.5-9 9.2-9 9.2z"
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
          fill="none"
        />
      );
    case 'medal':
      return (
        <g stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M8 3h8l-2 6h-4L8 3z" />
          <circle cx="12" cy="14.5" r="5" />
          <path d="M12 12v2.5l1.6 1" />
        </g>
      );
    case 'skull':
      return (
        <g stroke={stroke} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M5 11a7 7 0 1 1 14 0c0 2.5-1.2 4.3-2.5 5.2V19a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7.5 19v-2.8C6.2 15.3 5 13.5 5 11z" />
          <circle cx="9.5" cy="11.5" r="1.1" fill={stroke} />
          <circle cx="14.5" cy="11.5" r="1.1" fill={stroke} />
          <path d="M10.5 18v2.5M13.5 18v2.5" />
        </g>
      );
    case 'terminal':
      return (
        <g stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
          <path d="M7.5 10l3 2.5-3 2.5m5 0h4" />
        </g>
      );
    default:
      return <circle cx="12" cy="12" r="6" stroke={stroke} strokeWidth="2" fill="none" />;
  }
}

/**
 * Pure React animated SVG Achievement Badge inspired by fatcorn753/github-profile-badge.
 * Uses zero dangerouslySetInnerHTML, sanitized hex colors, and React useId() scoped SVG defs.
 */
export default function AchievementBadgeSvg({
  badge,
  variant = 'plaque',
  className = ''
}: AchievementBadgeSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const primary = sanitizeHexColor(badge.primaryColor, '#5865f2');
  const secondary = sanitizeHexColor(badge.secondaryColor, '#a855f7');
  const bg = sanitizeHexColor(badge.bgColor, '#0f1016');
  const textCol = sanitizeHexColor(badge.textColor, '#ffffff');
  const title = (badge.name || 'BADGE').slice(0, 28);
  const subtitle = (badge.subtitle || '').slice(0, 64);

  const speedFactor =
    BADGE_SPEED_OPTIONS.find((s) => s.key === badge.speed)?.factor ?? 1;
  const durGlitch = `${(2.8 * speedFactor).toFixed(2)}s`;
  const durScan = `${(2.6 * speedFactor).toFixed(2)}s`;
  const durNeon = `${(3.6 * speedFactor).toFixed(2)}s`;
  const durHolo = `${(3.4 * speedFactor).toFixed(2)}s`;
  const durBurst = `${(2.2 * speedFactor).toFixed(2)}s`;
  const durCursor = `${(1.1 * speedFactor).toFixed(2)}s`;

  if (variant === 'compact') {
    const labelText = title.slice(0, 16);
    return (
      <span
        title={subtitle ? `${title} — ${subtitle}` : title}
        className={`inline-flex items-center gap-1 px-1.5 py-[2px] rounded-[5px] text-[10px] font-bold tracking-wide leading-none select-none align-middle relative overflow-hidden shrink-0 ${className}`}
        style={{
          backgroundColor: bg,
          color: textCol,
          border: `1px solid ${primary}88`,
          boxShadow:
            badge.style === 'neon'
              ? `0 0 8px ${primary}45`
              : badge.style === 'royal'
                ? `inset 0 0 0 1px ${secondary}35`
                : undefined
        }}
      >
        {badge.style === 'holo' && (
          <span
            aria-hidden="true"
            className="oc-badge-anim pointer-events-none absolute inset-y-0 w-6 opacity-35"
            style={{
              background: `linear-gradient(90deg, transparent, ${secondary}, transparent)`,
              animation: `oc-badge-holo ${durHolo} ease-in-out infinite`
            }}
          />
        )}
        <svg
          viewBox="0 0 24 24"
          className="w-2.5 h-2.5 shrink-0 relative z-10"
          aria-hidden="true"
        >
          {renderVectorIcon(badge.icon, primary)}
        </svg>
        <span
          className={`relative z-10 whitespace-nowrap ${
            badge.style === 'terminal' ? 'font-mono text-[9.5px]' : ''
          }`}
        >
          {labelText}
        </span>
      </span>
    );
  }

  const gradId = `oc_g_${uid}`;
  const clipId = `oc_c_${uid}`;
  const holoId = `oc_h_${uid}`;
  const glowId = `oc_gl_${uid}`;
  const gridId = `oc_gr_${uid}`;

  return (
    <div
      className={`w-full select-none ${className}`}
      title={subtitle ? `${title} — ${subtitle}` : title}
    >
      <svg
        viewBox="0 0 320 68"
        width="100%"
        height="auto"
        role="img"
        aria-label={subtitle ? `${title}: ${subtitle}` : title}
        className="block w-full h-auto overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={primary} />
            <stop offset="100%" stopColor={secondary} />
          </linearGradient>
          <linearGradient id={holoId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="48%" stopColor={primary} stopOpacity="0.28" />
            <stop offset="56%" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="68%" stopColor={secondary} stopOpacity="0.22" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <clipPath id={clipId}>
            <rect x="1.5" y="1.5" width="317" height="65" rx="11" />
          </clipPath>
          <filter id={glowId} x="-15%" y="-25%" width="130%" height="150%">
            <feGaussianBlur stdDeviation="2.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <pattern id={gridId} width="14" height="14" patternUnits="userSpaceOnUse">
            <path
              d="M 14 0 L 0 0 0 14"
              fill="none"
              stroke={primary}
              strokeOpacity="0.1"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>

        {/* Outer Glow Aura for Neon / Explosion */}
        {(badge.style === 'neon' || badge.style === 'explosion') && (
          <rect
            x="2"
            y="2"
            width="316"
            height="64"
            rx="11"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2.5"
            opacity="0.35"
            filter={`url(#${glowId})`}
          />
        )}

        {/* Clipped Interior Layer */}
        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="320" height="68" fill={bg} />

          {/* Ambient gradient wash */}
          <rect x="0" y="0" width="320" height="68" fill={`url(#${gradId})`} opacity="0.11" />

          {/* Style-specific background effects */}
          {badge.style === 'glitch' && (
            <>
              <rect x="0" y="12" width="320" height="1" fill={primary} opacity="0.16" />
              <rect x="0" y="54" width="320" height="1" fill={secondary} opacity="0.16" />
              <rect
                x="0"
                y="0"
                width="320"
                height="12"
                fill={`url(#${gradId})`}
                opacity="0.22"
                className="oc-badge-anim"
                style={{ animation: `oc-badge-scan ${durScan} linear infinite` }}
              />
              <path
                d="M276 0 L320 0 L320 68 L298 68 Z"
                fill={secondary}
                opacity="0.14"
              />
            </>
          )}

          {badge.style === 'neon' && (
            <>
              <ellipse cx="42" cy="34" rx="48" ry="34" fill={primary} opacity="0.18" />
              <ellipse cx="290" cy="34" rx="44" ry="26" fill={secondary} opacity="0.15" />
            </>
          )}

          {badge.style === 'explosion' && (
            <g
              className="oc-badge-anim"
              style={{
                transformOrigin: '36px 34px',
                animation: `oc-badge-burst ${durBurst} ease-in-out infinite`
              }}
            >
              <circle cx="36" cy="34" r="38" fill={primary} opacity="0.14" />
              <circle cx="36" cy="34" r="24" fill={secondary} opacity="0.22" />
              <path
                d="M36 0 L40 20 M70 10 L50 26 M76 34 L54 34 M68 58 L50 44 M36 68 L38 48 M4 56 L22 42 M0 34 L20 34 M8 10 L24 24"
                stroke={secondary}
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.55"
              />
              <circle cx="272" cy="18" r="2.2" fill={secondary} opacity="0.85" />
              <circle cx="294" cy="46" r="1.8" fill={primary} opacity="0.85" />
              <circle cx="250" cy="52" r="1.4" fill={textCol} opacity="0.65" />
            </g>
          )}

          {badge.style === 'holo' && (
            <>
              <rect x="0" y="0" width="320" height="68" fill={`url(#${gridId})`} opacity="0.55" />
              <rect
                x="-60"
                y="0"
                width="96"
                height="68"
                fill={`url(#${holoId})`}
                className="oc-badge-anim"
                style={{ animation: `oc-badge-holo ${durHolo} ease-in-out infinite` }}
              />
            </>
          )}

          {badge.style === 'terminal' && (
            <>
              <rect x="0" y="0" width="320" height="68" fill={`url(#${gridId})`} />
              <circle cx="282" cy="14" r="2.4" fill="#ef4444" opacity="0.7" />
              <circle cx="292" cy="14" r="2.4" fill="#f59e0b" opacity="0.7" />
              <circle cx="302" cy="14" r="2.4" fill="#22c55e" opacity="0.7" />
            </>
          )}

          {badge.style === 'royal' && (
            <>
              <rect
                x="6"
                y="6"
                width="308"
                height="56"
                rx="8"
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth="1"
                strokeDasharray="4 3"
                opacity="0.55"
              />
              <polygon points="300,14 304,18 300,22 296,18" fill={secondary} opacity="0.75" />
              <polygon points="300,46 304,50 300,54 296,50" fill={primary} opacity="0.75" />
            </>
          )}

          {/* Left Icon Medallion */}
          <rect
            x="14"
            y="14"
            width="40"
            height="40"
            rx="10"
            fill={bg}
            stroke={`url(#${gradId})`}
            strokeWidth="1.6"
          />
          <rect
            x="14"
            y="14"
            width="40"
            height="40"
            rx="10"
            fill={`url(#${gradId})`}
            opacity="0.16"
          />
          <g transform="translate(22, 22)">
            {renderVectorIcon(badge.icon, primary)}
          </g>

          {/* Badge Title (with Glitch RGB layers when style === 'glitch') */}
          {badge.style === 'glitch' && (
            <>
              <text
                x="66"
                y={subtitle ? '31' : '39'}
                fill={primary}
                fontSize="15.5"
                fontWeight="800"
                letterSpacing="0.8"
                fontFamily="Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
                className="oc-badge-anim"
                style={{ animation: `oc-badge-glitch-a ${durGlitch} steps(2, end) infinite` }}
              >
                {title}
              </text>
              <text
                x="66"
                y={subtitle ? '31' : '39'}
                fill={secondary}
                fontSize="15.5"
                fontWeight="800"
                letterSpacing="0.8"
                fontFamily="Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif"
                className="oc-badge-anim"
                style={{ animation: `oc-badge-glitch-b ${durGlitch} steps(2, end) infinite` }}
              >
                {title}
              </text>
            </>
          )}

          <text
            x="66"
            y={subtitle ? '31' : '39'}
            fill={textCol}
            fontSize={badge.style === 'terminal' ? '14.5' : '15.5'}
            fontWeight="800"
            letterSpacing={badge.style === 'terminal' ? '0.4' : '0.8'}
            fontFamily={
              badge.style === 'terminal'
                ? 'JetBrains Mono, ui-monospace, monospace'
                : 'Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif'
            }
            filter={badge.style === 'neon' ? `url(#${glowId})` : undefined}
            className={badge.style === 'neon' ? 'oc-badge-anim' : undefined}
            style={
              badge.style === 'neon'
                ? { animation: `oc-badge-neon ${durNeon} ease-in-out infinite` }
                : undefined
            }
          >
            {badge.style === 'terminal' ? `> ${title}` : title}
            {badge.style === 'terminal' && (
              <tspan
                fill={primary}
                className="oc-badge-anim"
                style={{ animation: `oc-badge-cursor ${durCursor} steps(1, end) infinite` }}
              >
                _
              </tspan>
            )}
          </text>

          {/* Optional Subtitle */}
          {subtitle && (
            <text
              x="66"
              y="48"
              fill={textCol}
              fillOpacity="0.72"
              fontSize="10.5"
              fontWeight="500"
              fontFamily={
                badge.style === 'terminal'
                  ? 'JetBrains Mono, ui-monospace, monospace'
                  : 'Plus Jakarta Sans, ui-sans-serif, system-ui, sans-serif'
              }
            >
              {subtitle.length > 36 ? `${subtitle.slice(0, 35)}…` : subtitle}
            </text>
          )}
        </g>

        {/* Crisp Outer Border */}
        <rect
          x="1.5"
          y="1.5"
          width="317"
          height="65"
          rx="11"
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={badge.style === 'neon' ? '1.8' : '1.4'}
          className={badge.style === 'neon' ? 'oc-badge-anim' : undefined}
          style={
            badge.style === 'neon'
              ? { animation: `oc-badge-neon ${durNeon} ease-in-out infinite` }
              : undefined
          }
        />
      </svg>
    </div>
  );
}
