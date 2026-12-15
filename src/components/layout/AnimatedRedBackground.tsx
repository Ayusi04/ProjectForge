import { useMemo } from 'react';

export function AnimatedRedBackground() {
  const particles = useMemo(() => {
    return Array.from({ length: 16 }).map((_, i) => ({
      id: i,
      left: `${(i * 6.7) % 100}%`,
      top: `${(i * 12.3) % 100}%`,
      size: `${2 + (i % 3)}px`,
      duration: `${6 + (i % 5)}s`,
      delay: `${(i * 0.5) % 4}s`,
      opacity: 0.2 + (i % 4) * 0.12,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
    >
      {/* Electric Purple, Violet & Blue Radial Glow Orbs */}
      <div
        className="absolute -top-40 -left-40 w-[650px] h-[650px] rounded-full blur-[150px] opacity-30 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #9333EA 0%, #4F46E5 55%, transparent 100%)',
        }}
      />
      <div
        className="absolute top-1/3 -right-40 w-[600px] h-[600px] rounded-full blur-[160px] opacity-25 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #6366F1 0%, #3B82F6 60%, transparent 100%)',
          animationDelay: '-5s',
        }}
      />
      <div
        className="absolute -bottom-40 left-1/4 w-[750px] h-[550px] rounded-full blur-[180px] opacity-20 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #8B5CF6 0%, #1E1B4B 75%, transparent 100%)',
          animationDelay: '-10s',
        }}
      />

      {/* Subtle Floating Electric Particles */}
      <div className="absolute inset-0">
        {particles.map((p) => (
          <span
            key={p.id}
            className="absolute rounded-full bg-[#A855F7] shadow-[0_0_10px_#A855F7] red-particle"
            style={{
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              animationDuration: p.duration,
              animationDelay: p.delay,
              opacity: p.opacity,
            }}
          />
        ))}
      </div>

      {/* Crisp futuristic grid overlay */}
      <div className="absolute inset-0 opacity-[0.04] bg-[radial-gradient(#A855F7_1px,transparent_1px)] [background-size:28px_28px]" />
    </div>
  );
}
