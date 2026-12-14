interface BrandMarkProps {
  onClick?: () => void;
  compact?: boolean;
}

export function BrandMark({ onClick, compact = false }: BrandMarkProps) {
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="pf-brand-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#111114" stroke="url(#pf-brand-grad)" strokeWidth="1.5" />
        <path
          d="M8 8.5L12 6.5L16 8.5V15.5L12 17.5L8 15.5V8.5Z"
          stroke="url(#pf-brand-grad)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M12 6.5V17.5M8 8.5L16 15.5" stroke="#A78BFA" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
      </svg>
      {!compact && (
        <span className="font-display text-base font-semibold tracking-tight text-zinc-100">
          ProjectForge AI
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 whitespace-nowrap shrink-0"
      >
        {content}
      </button>
    );
  }

  return content;
}
