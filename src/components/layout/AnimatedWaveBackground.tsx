import { useMemo } from 'react';

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: string;
  duration: string;
  delay: string;
  variant: 'violet' | 'blue' | 'lavender';
}

export function AnimatedWaveBackground() {
  const particles = useMemo<ParticleSpec[]>(() => {
    const variants: ParticleSpec['variant'][] = ['violet', 'blue', 'lavender'];
    return Array.from({ length: 14 }).map((_, i) => ({
      id: i,
      left: `${(i * 17.3 + 6) % 94}%`,
      top: `${(i * 21.7 + 8) % 90}%`,
      size: `${1.5 + (i % 2) * 1}px`,
      duration: `${8 + (i % 5) * 2}s`,
      delay: `${-((i * 1.4) % 9)}s`,
      variant: variants[i % variants.length],
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none bg-[#080817]"
    >
      {/* Deep midnight navy atmospheric base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 85% 65% at 50% 0%, rgba(23, 16, 43, 0.88) 0%, #080817 75%)',
        }}
      />

      {/* Subtle architectural coordinate grid (masked toward edges) */}
      <div
        className="absolute inset-0 pf-grid-pattern opacity-70"
        style={{
          maskImage: 'radial-gradient(ellipse 75% 55% at 50% 18%, black 20%, transparent 90%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 55% at 50% 18%, black 20%, transparent 90%)',
        }}
      />

      {/* Soft violet and electric blue ambient lighting */}
      <div
        className="absolute -top-44 -left-32 w-[620px] h-[540px] rounded-full blur-[165px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(130, 87, 255, 0.22) 0%, rgba(33, 22, 56, 0.16) 55%, transparent 100%)',
        }}
      />
      <div
        className="absolute top-1/4 -right-36 w-[580px] h-[520px] rounded-full blur-[175px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(66, 185, 255, 0.16) 0%, rgba(130, 87, 255, 0.12) 55%, transparent 100%)',
          animationDelay: '-7s',
        }}
      />
      <div
        className="absolute -bottom-44 left-1/3 w-[680px] h-[440px] rounded-full blur-[180px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(130, 87, 255, 0.16) 0%, rgba(23, 16, 43, 0.2) 60%, transparent 100%)',
          animationDelay: '-12s',
        }}
      />

      {/* LAYER 1: Subtle Atmospheric Purple-Blue Horizon Wave (Slow forward drift) */}
      <div className="absolute inset-0 pf-wave-bob-slow opacity-75">
        <svg
          className="w-[200%] h-full pf-wave-flow-slow will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-subtle-fill-1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#8257FF" stopOpacity="0.11" />
              <stop offset="48%" stopColor="#42B9FF" stopOpacity="0.07" />
              <stop offset="100%" stopColor="#080817" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pf-subtle-edge-1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8257FF" stopOpacity="0.12" />
              <stop offset="25%" stopColor="#42B9FF" stopOpacity="0.28" />
              <stop offset="50%" stopColor="#8257FF" stopOpacity="0.12" />
              <stop offset="75%" stopColor="#42B9FF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#8257FF" stopOpacity="0.12" />
            </linearGradient>
          </defs>

          <path
            d="M 0 440 C 190 440, 260 365, 430 365 C 610 365, 700 490, 880 490 C 1060 490, 1140 395, 1280 395 C 1360 395, 1400 440, 1440 440 C 1630 440, 1700 365, 1870 365 C 2050 365, 2140 490, 2320 490 C 2500 490, 2580 395, 2720 395 C 2800 395, 2840 440, 2880 440 L 2880 900 L 0 900 Z"
            fill="url(#pf-subtle-fill-1)"
          />
          <path
            d="M 0 440 C 190 440, 260 365, 430 365 C 610 365, 700 490, 880 490 C 1060 490, 1140 395, 1280 395 C 1360 395, 1400 440, 1440 440 C 1630 440, 1700 365, 1870 365 C 2050 365, 2140 490, 2320 490 C 2500 490, 2580 395, 2720 395 C 2800 395, 2840 440, 2880 440"
            fill="none"
            stroke="url(#pf-subtle-edge-1)"
            strokeWidth="1.25"
          />
        </svg>
      </div>

      {/* LAYER 2: Translucent Blue-Violet Silk Ribbon (Gentle reverse drift) */}
      <div className="absolute inset-0 pf-wave-bob-mid opacity-80">
        <svg
          className="w-[200%] h-full pf-wave-flow-reverse will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-subtle-ribbon-2" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#42B9FF" stopOpacity="0.09" />
              <stop offset="45%" stopColor="#8257FF" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#080817" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pf-subtle-edge-2" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#42B9FF" stopOpacity="0.14" />
              <stop offset="25%" stopColor="#C4B5FD" stopOpacity="0.34" />
              <stop offset="50%" stopColor="#42B9FF" stopOpacity="0.14" />
              <stop offset="75%" stopColor="#C4B5FD" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#42B9FF" stopOpacity="0.14" />
            </linearGradient>
          </defs>

          <path
            d="M 0 560 C 160 560, 240 470, 410 470 C 590 470, 680 605, 860 605 C 1040 605, 1130 495, 1290 495 C 1370 495, 1410 560, 1440 560 C 1600 560, 1680 470, 1850 470 C 2030 470, 2120 605, 2300 605 C 2480 605, 2570 495, 2730 495 C 2810 495, 2850 560, 2880 560 L 2880 685 C 2720 685, 2630 620, 2470 620 C 2290 620, 2190 725, 2010 725 C 1830 725, 1740 615, 1580 615 C 1500 615, 1470 685, 1440 685 C 1280 685, 1190 620, 1030 620 C 850 620, 750 725, 570 725 C 390 725, 300 615, 140 615 C 60 615, 30 685, 0 685 Z"
            fill="url(#pf-subtle-ribbon-2)"
          />
          <path
            d="M 0 560 C 160 560, 240 470, 410 470 C 590 470, 680 605, 860 605 C 1040 605, 1130 495, 1290 495 C 1370 495, 1410 560, 1440 560 C 1600 560, 1680 470, 1850 470 C 2030 470, 2120 605, 2300 605 C 2480 605, 2570 495, 2730 495 C 2810 495, 2850 560, 2880 560"
            fill="none"
            stroke="#8257FF"
            strokeOpacity="0.12"
            strokeWidth="6"
          />
          <path
            d="M 0 560 C 160 560, 240 470, 410 470 C 590 470, 680 605, 860 605 C 1040 605, 1130 495, 1290 495 C 1370 495, 1410 560, 1440 560 C 1600 560, 1680 470, 1850 470 C 2030 470, 2120 605, 2300 605 C 2480 605, 2570 495, 2730 495 C 2810 495, 2850 560, 2880 560"
            fill="none"
            stroke="url(#pf-subtle-edge-2)"
            strokeWidth="1.15"
          />
        </svg>
      </div>

      {/* LAYER 3: Deep Midnight Violet Horizon Mist (Grounds into #080817) */}
      <div className="absolute inset-0">
        <svg
          className="w-[200%] h-full pf-wave-flow-medium will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-subtle-fill-3" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#211638" stopOpacity="0.28" />
              <stop offset="48%" stopColor="#17102B" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#080817" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <path
            d="M 0 715 C 180 715, 270 655, 460 655 C 650 655, 760 755, 950 755 C 1130 755, 1230 685, 1360 685 C 1410 685, 1425 715, 1440 715 C 1620 715, 1710 655, 1900 655 C 2090 655, 2200 755, 2390 755 C 2570 755, 2670 685, 2800 685 C 2850 685, 2865 715, 2880 715 L 2880 900 L 0 900 Z"
            fill="url(#pf-subtle-fill-3)"
          />
          <path
            d="M 0 715 C 180 715, 270 655, 460 655 C 650 655, 760 755, 950 755 C 1130 755, 1230 685, 1360 685 C 1410 685, 1425 715, 1440 715 C 1620 715, 1710 655, 1900 655 C 2090 655, 2200 755, 2390 755 C 2570 755, 2670 685, 2800 685 C 2850 685, 2865 715, 2880 715"
            fill="none"
            stroke="#8257FF"
            strokeOpacity="0.18"
            strokeWidth="1"
          />
        </svg>
      </div>

      {/* Very Subtle Floating Violet & Electric Blue Micro-Particles */}
      <div className="absolute inset-0">
        {particles.map((p) => (
          <span
            key={p.id}
            className={`absolute rounded-full animate-pf-particle ${
              p.variant === 'blue'
                ? 'bg-[#42B9FF] shadow-[0_0_8px_rgba(66,185,255,0.45)]'
                : p.variant === 'lavender'
                  ? 'bg-[#DDD6FE] shadow-[0_0_8px_rgba(221,214,254,0.4)]'
                  : 'bg-[#8257FF] shadow-[0_0_8px_rgba(130,87,255,0.45)]'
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

      {/* Gentle Readability Scrim */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(8, 8, 23, 0.14) 0%, rgba(8, 8, 23, 0.58) 100%)',
        }}
      />
    </div>
  );
}
