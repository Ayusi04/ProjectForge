import { useMemo } from 'react';

export function AnimatedRedBackground() {
  const particles = useMemo(() => {
    return Array.from({ length: 20 }).map((_, i) => ({
      id: i,
      left: `${(i * 11.3 + 5) % 96}%`,
      top: `${(i * 17.7 + 8) % 94}%`,
      size: `${2 + (i % 3)}px`,
      duration: `${6 + (i % 5) * 1.4}s`,
      delay: `${(i * 0.45) % 4}s`,
      isBlue: i % 3 === 0,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none bg-[#080B14]"
    >
      {/* Top-left Electric Purple ambient orb */}
      <div
        className="absolute -top-48 -left-40 w-[680px] h-[680px] rounded-full blur-[160px] opacity-30 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #8B5CF6 0%, #4F46E5 55%, transparent 100%)',
        }}
      />

      {/* Mid-right Neon Blue ambient orb */}
      <div
        className="absolute top-1/4 -right-44 w-[620px] h-[620px] rounded-full blur-[170px] opacity-25 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #38BDF8 0%, #6366F1 55%, transparent 100%)',
          animationDelay: '-5.5s',
        }}
      />

      {/* Bottom Soft Violet ambient orb */}
      <div
        className="absolute -bottom-52 left-1/4 w-[760px] h-[540px] rounded-full blur-[180px] opacity-20 animate-futuristic-ambient"
        style={{
          background: 'radial-gradient(circle, #A78BFA 0%, #101525 75%, transparent 100%)',
          animationDelay: '-10s',
        }}
      />

      {/* Subtle Floating Electric Particles */}
      <div className="absolute inset-0">
        {particles.map((p) => (
          <span
            key={p.id}
            className={`absolute rounded-full animate-pf-particle ${
              p.isBlue
                ? 'bg-[#38BDF8] shadow-[0_0_10px_rgba(56,189,248,0.8)]'
                : 'bg-[#8B5CF6] shadow-[0_0_10px_rgba(139,92,246,0.8)]'
            }`}
            style={{
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              animationDuration: p.duration,
              animationDelay: p.delay,
            }}
          />
        ))}
      </div>

      {/* Crisp geometric dot grid */}
      <div className="absolute inset-0 opacity-[0.045] bg-[radial-gradient(#8B5CF6_1px,transparent_1px)] [background-size:28px_28px]" />
    </div>
  );
}
