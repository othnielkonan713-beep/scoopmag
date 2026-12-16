import { useState } from 'react';
import { ScoopLogoBadge } from './ScoopLogo';

interface BrandMediaProps {
  src?: string;
  alt: string;
  category: string;
  source?: string;
  className?: string;
  aspectClass?: string;
  hideLogo?: boolean;
}

const CATEGORY_PALETTE: Record<string, { bg: string; accent: string }> = {
  Actualités: { bg: 'bg-[#0A0A0B] text-white', accent: 'bg-[#FF5E00]' },
  Recrutements: { bg: 'bg-emerald-950 text-white', accent: 'bg-emerald-500' },
  'Bourses et formations': { bg: 'bg-[#141417] text-white', accent: 'bg-[#FF5E00]' },
  Événements: { bg: 'bg-[#141417] text-white', accent: 'bg-[#FF5E00]' },
  'Culture et sport': { bg: 'bg-[#0A0A0B] text-white', accent: 'bg-emerald-500' },
  'Vie associative': { bg: 'bg-emerald-950 text-white', accent: 'bg-[#FF5E00]' },
};

export function resolveImageSrc(src?: string): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return '';
}

export function BrandMedia({
  src,
  alt,
  category,
  source,
  className = '',
  aspectClass = 'aspect-[16/10]',
  hideLogo = false,
}: BrandMediaProps) {
  const [failed, setFailed] = useState(false);
  const palette = CATEGORY_PALETTE[category] || CATEGORY_PALETTE['Actualités'];
  const proxiedSrc = resolveImageSrc(src);

  if (proxiedSrc && !failed) {
    return (
      <div className={`relative overflow-hidden bg-neutral-900 ${aspectClass} ${className}`}>
        <img
          src={proxiedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/10"
        />
        {!hideLogo && (
          <div className="pointer-events-none absolute top-3 right-3 z-10">
            <ScoopLogoBadge size="xs" />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-5 select-none ${palette.bg} ${aspectClass} ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-[#FF5E00]/20"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 left-10 h-32 w-32 rounded-full bg-emerald-500/15"
      />
      <div className="relative z-10 flex items-start justify-between gap-2">
        <span className={`h-1.5 w-8 rounded-full ${palette.accent}`} />
        {!hideLogo && <ScoopLogoBadge size="xs" />}
      </div>
      <div className="relative z-10">
        <p className="text-xs font-semibold tracking-wider text-[#FF5E00] uppercase">{category}</p>
        {source && <p className="mt-1 truncate text-xs text-neutral-300">{source}</p>}
      </div>
    </div>
  );
}
