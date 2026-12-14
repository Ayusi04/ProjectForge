interface BrandMarkProps {
  onClick?: () => void;
  compact?: boolean;
}

export function BrandMark({ onClick, compact = false }: BrandMarkProps) {
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group">
      <div className="relative">
        {/* Subtle breathing red glow behind logo */}
        <div className="absolute -inset-1 rounded-lg bg-gradient-to-r from-[#FF2020] to-[#DC143C] opacity-40 blur-sm group-hover:opacity-75 transition-opacity duration-300 animate-pulse" />

        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="relative z-10 shrink-0 drop-shadow-[0_0_8px_rgba(255,32,32,0.5)] transition-transform duration-200 group-hover:scale-105"
        >
          <defs>
            <linearGradient id="pf-brand-red-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF2020" />
              <stop offset="55%" stopColor="#DC143C" />
              <stop offset="100%" stopColor="#8B0000" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="2"
            width="20"
            height="20"
            rx="5"
            fill="#101010"
            stroke="url(#pf-brand-red-grad)"
            strokeWidth="1.5"
          />
          <path
            d="M8 8.5L12 6.5L16 8.5V15.5L12 17.5L8 15.5V8.5Z"
            stroke="url(#pf-brand-red-grad)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M12 6.5V17.5M8 8.5L16 15.5"
            stroke="#FF4D4D"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>
      </div>

      {!compact && (
        <span className="font-display text-base font-bold tracking-tight text-white flex items-center gap-1.5">
          <span>ProjectForge</span>
          <span className="text-[11px] font-mono px-1.5 py-0.2 rounded bg-[#FF2020]/15 border border-[#FF2020]/40 text-[#FF4D4D] font-semibold">
            AI
          </span>
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF2020] whitespace-nowrap shrink-0"
      >
        {content}
      </button>
    );
  }

  return content;
}
