interface ScoopLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export function ScoopLogoBadge({ className = '', size = 'md', showText = false }: ScoopLogoProps) {
  const heightClass =
    size === 'xs'
      ? 'h-6'
      : size === 'sm'
      ? 'h-8 sm:h-9'
      : size === 'lg'
      ? 'h-11 sm:h-12'
      : 'h-9 sm:h-10';

  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <img
        src="/assets/scoop-mag-logo-orange.png"
        alt="Logo Scoop Mag"
        className={`${heightClass} w-auto object-contain block drop-shadow-[0_2px_8px_rgba(0,0,0,0.35)]`}
      />
      {showText && (
        <span className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap text-white">
          Scoop <span className="text-[#FF5E00]">Mag</span>
        </span>
      )}
    </span>
  );
}
