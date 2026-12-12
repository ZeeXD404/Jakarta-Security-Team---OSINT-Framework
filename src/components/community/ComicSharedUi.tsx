import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, RefreshCw } from 'lucide-react';
import { buildComicImageRenderCandidates } from '../../services/comicService';

interface ComicResilientImageProps {
  src: string;
  fallbackUrls?: string[];
  refererHint?: string;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
  onAllFailed?: () => void;
  showRetryOnFailure?: boolean;
}

export const ComicResilientImage: React.FC<ComicResilientImageProps> = ({
  src,
  fallbackUrls = [],
  refererHint,
  alt,
  className = '',
  loading = 'lazy',
  onAllFailed,
  showRetryOnFailure = false
}) => {
  const candidates = useMemo(
    () => buildComicImageRenderCandidates(src, fallbackUrls, refererHint),
    [src, fallbackUrls, refererHint]
  );

  const [candIndex, setCandIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setCandIndex(0);
  }, [src, fallbackUrls.length, refererHint]);

  const activeSrc = candidates[candIndex] || '';

  useEffect(() => {
    if (candidates.length > 0 && candIndex >= candidates.length) {
      onAllFailed?.();
    }
  }, [candIndex, candidates.length, onAllFailed]);

  if (!activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center p-3 bg-gradient-to-br from-[#1f222d] to-[#121318] text-zinc-400 select-none ${className}`}
      >
        <BookOpen className="w-7 h-7 text-teal-400/70 shrink-0" />
        {alt && (
          <span className="mt-1.5 text-[10px] text-center line-clamp-2 leading-tight text-zinc-400">
            {alt}
          </span>
        )}
        {showRetryOnFailure && candidates.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCandIndex(0);
              setReloadNonce((n) => n + 1);
            }}
            className="mt-2 px-2.5 py-1 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-teal-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Muat Ulang Gambar</span>
          </button>
        )}
      </div>
    );
  }

  const finalSrc =
    reloadNonce > 0
      ? `${activeSrc}${activeSrc.includes('?') ? '&' : '?'}_r=${reloadNonce}`
      : activeSrc;

  return (
    <img
      src={finalSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setCandIndex((prev) => prev + 1)}
      className={className}
    />
  );
};

interface JstReadersLogoProps {
  size?: 'sm' | 'lg';
}

/**
 * Komikku-styled geometric emblem + "JST Readers" display mark
 */
export const JstReadersLogo: React.FC<JstReadersLogoProps> = ({ size = 'lg' }) => {
  const isLg = size === 'lg';
  return (
    <div className="flex flex-col items-center justify-center select-none">
      <div className={`relative flex items-center justify-center ${isLg ? 'w-28 h-28 sm:w-32 sm:h-32' : 'w-9 h-9'}`}>
        {isLg && (
          <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-teal-500/25 via-sky-500/20 to-indigo-500/25 blur-2xl animate-pulse" />
        )}
        <svg
          viewBox="0 0 120 120"
          className="relative w-full h-full drop-shadow-[0_12px_28px_rgba(20,184,166,0.32)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="jstKomikkuBg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#14b8a6" />
              <stop offset="55%" stopColor="#2563eb" />
              <stop offset="100%" stopColor="#4f46e5" />
            </linearGradient>
            <linearGradient id="jstKomikkuPage" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="100%" stopColor="#dbeafe" />
            </linearGradient>
          </defs>

          {/* Komikku-inspired rounded squircle badge */}
          <rect x="8" y="8" width="104" height="104" rx="28" fill="url(#jstKomikkuBg)" />
          <rect
            x="11"
            y="11"
            width="98"
            height="98"
            rx="25"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="2"
          />

          {/* Open comic book wings + center spine + bookmark ribbon (Komikku motif) */}
          <path
            d="M27 36 C27 32, 31 29, 36 30 L57 35 L57 86 L34 81 C30 80, 27 76, 27 72 Z"
            fill="url(#jstKomikkuPage)"
            opacity="0.96"
          />
          <path
            d="M93 36 C93 32, 89 29, 84 30 L63 35 L63 86 L86 81 C90 80, 93 76, 93 72 Z"
            fill="url(#jstKomikkuPage)"
            opacity="0.88"
          />
          {/* Comic panel lines inside pages */}
          <rect x="34" y="40" width="16" height="11" rx="2" fill="#0f766e" opacity="0.32" />
          <rect x="34" y="55" width="16" height="16" rx="2" fill="#2563eb" opacity="0.28" />
          <rect x="70" y="40" width="16" height="16" rx="2" fill="#4f46e5" opacity="0.3" />
          <rect x="70" y="60" width="16" height="11" rx="2" fill="#0f766e" opacity="0.28" />

          {/* Signature Komikku-style top-right bookmark ribbon */}
          <path d="M74 20 L86 20 L86 44 L80 39 L74 44 Z" fill="#f59e0b" />
        </svg>
      </div>

      {isLg && (
        <div className="mt-5 text-center">
          <div className="text-4xl sm:text-5xl font-black tracking-tight text-white leading-none">
            <span className="bg-gradient-to-r from-teal-300 via-sky-200 to-indigo-300 bg-clip-text text-transparent">
              JST
            </span>{' '}
            <span className="text-white">Readers</span>
          </div>
          <p className="mt-3 text-sm sm:text-base font-medium text-zinc-300 tracking-wide px-4">
            Baca Manhwa, Manhua, Manga Berbahasa indonesia
          </p>
        </div>
      )}
    </div>
  );
};

interface JstReadersSplashScreenProps {
  statusText?: string;
}

export const JstReadersSplashScreen: React.FC<JstReadersSplashScreenProps> = ({
  statusText = 'Menyiapkan katalog Manhwa, Manhua & Manga Sub Indo...'
}) => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center min-h-[420px] bg-gradient-to-b from-[#11131a] via-[#151822] to-[#0f1117] px-6 py-10 relative overflow-hidden">
      {/* Subtle Komikku ambient backdrop */}
      <div className="pointer-events-none absolute inset-0 opacity-35">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[380px] h-[380px] rounded-full bg-teal-500/15 blur-[95px]" />
      </div>

      <div className="relative z-10 flex flex-col items-center max-w-md w-full">
        <JstReadersLogo size="lg" />

        {/* Sleek Komikku-style indeterminate loading bar */}
        <div className="mt-8 w-56 sm:w-64 h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-teal-400 via-sky-400 to-indigo-400 animate-[pulse_1.1s_ease-in-out_infinite] translate-x-1/2" />
        </div>
        <p className="mt-3 text-xs text-zinc-400 text-center">{statusText}</p>
      </div>
    </div>
  );
};
