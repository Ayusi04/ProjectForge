import { motion } from 'motion/react';

interface BrandMarkProps {
  onClick?: () => void;
  compact?: boolean;
}

export function BrandMark({ onClick, compact = false }: BrandMarkProps) {
  const content = (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 group">
      <motion.div
        whileHover={{ scale: 1.06, rotate: 2 }}
        whileTap={{ scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 400, damping: 24 }}
        className="relative"
      >
        <div className="absolute -inset-1 rounded-xl bg-gradient-to-tr from-[#8B5CF6] to-[#38BDF8] opacity-40 blur-sm group-hover:opacity-75 transition-opacity duration-300" />

        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="relative z-10 shrink-0 drop-shadow-[0_0_10px_rgba(139,92,246,0.55)]"
        >
          <defs>
            <linearGradient id="pf-brand-violet-grad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="55%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="2"
            width="20"
            height="20"
            rx="6"
            fill="#101525"
            stroke="url(#pf-brand-violet-grad)"
            strokeWidth="1.5"
          />
          <path
            d="M8 8.5L12 6.5L16 8.5V15.5L12 17.5L8 15.5V8.5Z"
            stroke="url(#pf-brand-violet-grad)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M12 6.5V17.5M8 8.5L16 15.5"
            stroke="#38BDF8"
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>
      </motion.div>

      {!compact && (
        <span className="font-display text-base font-bold tracking-tight text-white flex items-center gap-1.5">
          <span>ProjectForge</span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-gradient-to-r from-[#8B5CF6]/20 to-[#38BDF8]/20 border border-[#8B5CF6]/40 text-[#38BDF8] font-semibold tracking-wider">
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
        className="inline-flex items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] whitespace-nowrap shrink-0"
      >
        {content}
      </button>
    );
  }

  return content;
}
