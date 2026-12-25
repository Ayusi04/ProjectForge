/**
 * Instant, zero-layout-shift CSS deep-space backdrop shown before the lazy
 * Three.js bundle arrives, when WebGL is unavailable/lost, or as a static layer
 * beneath the canvas.
 */
export function SpaceFallbackBackdrop({ variant = 'ambient' }: { variant?: 'ambient' | 'hero' }) {
  const isHero = variant === 'hero';
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none bg-[#040714]"
    >
      {/* Deep space nebula radial wash */}
      <div
        className="absolute inset-0"
        style={{
          background: isHero
            ? 'radial-gradient(ellipse 75% 58% at 72% 24%, rgba(66, 185, 255, 0.20) 0%, transparent 60%), radial-gradient(ellipse 72% 56% at 24% 18%, rgba(130, 87, 255, 0.24) 0%, transparent 62%), radial-gradient(ellipse 90% 70% at 50% 100%, rgba(16, 24, 62, 0.72) 0%, #040714 76%)'
            : 'radial-gradient(ellipse 75% 55% at 78% 18%, rgba(66, 185, 255, 0.12) 0%, transparent 60%), radial-gradient(ellipse 70% 52% at 20% 24%, rgba(130, 87, 255, 0.15) 0%, transparent 62%), radial-gradient(ellipse 95% 75% at 50% 100%, rgba(12, 18, 46, 0.78) 0%, #040714 78%)',
        }}
      />

      {/* Crisp static starfield pattern */}
      <div
        className="absolute inset-0 opacity-55"
        style={{
          backgroundImage:
            'radial-gradient(1.2px 1.2px at 14% 22%, rgba(235, 244, 255, 0.85), transparent 60%), radial-gradient(1px 1px at 32% 48%, rgba(196, 181, 253, 0.7), transparent 60%), radial-gradient(1.5px 1.5px at 56% 18%, rgba(125, 211, 252, 0.8), transparent 60%), radial-gradient(1px 1px at 78% 36%, rgba(255, 255, 255, 0.75), transparent 60%), radial-gradient(1.2px 1.2px at 88% 72%, rgba(196, 181, 253, 0.65), transparent 60%), radial-gradient(1px 1px at 22% 84%, rgba(125, 211, 252, 0.7), transparent 60%), radial-gradient(1.3px 1.3px at 66% 64%, rgba(255, 255, 255, 0.6), transparent 60%)',
          backgroundSize: '420px 320px',
        }}
      />

      {/* Subtle planet horizon silhouette for instant hero framing */}
      {isHero && (
        <div
          className="absolute -right-28 top-16 w-[440px] h-[440px] rounded-full opacity-55"
          style={{
            background:
              'radial-gradient(circle at 30% 28%, rgba(125, 211, 252, 0.28) 0%, rgba(74, 56, 160, 0.22) 38%, rgba(6, 10, 28, 0.92) 76%)',
            boxShadow: 'inset -24px -20px 60px rgba(4, 7, 20, 0.95), 0 0 80px rgba(66, 185, 255, 0.14)',
          }}
        />
      )}

      {/* Faint coordinate grid masked into deep space */}
      <div
        className="absolute inset-0 pf-grid-pattern opacity-40"
        style={{
          maskImage: 'radial-gradient(ellipse 70% 52% at 50% 20%, black 15%, transparent 88%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 70% 52% at 50% 20%, black 15%, transparent 88%)',
        }}
      />
    </div>
  );
}
