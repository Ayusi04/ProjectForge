import { useState } from 'react';
import { Layers } from 'lucide-react';

interface FallbackImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function FallbackImage({ src, alt, className = '', fallbackTitle }: FallbackImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#101525] via-[#0B1020] to-[#080B14] text-slate-400 border border-white/10 ${className}`}
      >
        <Layers className="w-6 h-6 text-[#8B5CF6]/75 mb-2" aria-hidden="true" />
        {fallbackTitle && (
          <span className="text-xs font-medium text-slate-300 px-4 text-center">{fallbackTitle}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
