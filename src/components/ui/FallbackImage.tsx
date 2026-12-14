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
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#141419] via-[#111114] to-[#0d1220] text-zinc-400 border border-zinc-800/80 ${className}`}
      >
        <Layers className="w-6 h-6 text-violet-400/70 mb-2" aria-hidden="true" />
        {fallbackTitle && <span className="text-xs font-medium text-zinc-400 px-4 text-center">{fallbackTitle}</span>}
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
