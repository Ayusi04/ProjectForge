import { useMemo } from 'react';

export function AnimatedRedBackground() {
  // Generate random stable coordinates for floating red embers
  const particles = useMemo(() => {
    return Array.from({ length: 14 }).map((_, i) => ({
      id: i,
      left: `${(i * 7.3) % 100}%`,
      top: `${(i * 13.7) % 100}%`,
      size: `${2 + (i % 3)}px`,
      duration: `${5 + (i % 5)}s`,
      delay: `${(i * 0.7) % 4}s`,
      opacity: 0.15 + (i % 4) * 0.1,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
    >
      {/* Deep Red Radial Glow Orbs */}
      <div
        className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full blur-[140px] opacity-25 animate-red-ambient"
        style={{
          background: 'radial-gradient(circle, #FF2020 0%, #8B0000 65%, transparent 100%)',
        }}
      />
      <div
        className="absolute top-1/3 -right-40 w-[550px] h-[550px] rounded-full blur-[150px] opacity-20 animate-red-ambient"
        style={{
          background: 'radial-gradient(circle, #DC143C 0%, #8B0000 70%, transparent 100%)',
          animationDelay: '-6s',
        }}
      />
      <div
        className="absolute -bottom-40 left-1/4 w-[700px] h-[500px] rounded-full blur-[160px] opacity-15 animate-red-ambient"
        style={{
          background: 'radial-gradient(circle, #FF2020 0%, #3D0000 80%, transparent 100%)',
          animationDelay: '-10s',
        }}
      />

      {/* Subtle Animated Crimson Light Streak */}
      <div className="absolute top-1/4 left-0 w-[400px] h-[1px] bg-gradient-to-r from-transparent via-[#FF2020]/30 to-transparent blur-[1px] animate-red-streak pointer-events-none" />

      {/* Subtle Floating Embers / Particles */}
      <div className="absolute inset-0">
        {particles.map((p) => (
          <span
            key={p.id}
            className="absolute rounded-full bg-[#FF2020] shadow-[0_0_8px_#FF2020] red-particle"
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

      {/* Very subtle futuristic grid overlay */}
      <div className="absolute inset-0 opacity-[0.03] bg-[radial-gradient(#FF2020_1px,transparent_1px)] [background-size:24px_24px]" />
    </div>
  );
}
