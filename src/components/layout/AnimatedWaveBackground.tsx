import { useMemo } from 'react';

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: string;
  duration: string;
  delay: string;
  variant: 'violet' | 'lavender' | 'deep';
}

export function AnimatedWaveBackground() {
  const particles = useMemo<ParticleSpec[]>(() => {
    const variants: ParticleSpec['variant'][] = ['violet', 'lavender', 'deep'];
    return Array.from({ length: 24 }).map((_, i) => ({
      id: i,
      left: `${(i * 13.7 + 4) % 95}%`,
      top: `${(i * 19.3 + 7) % 92}%`,
      size: `${2 + (i % 3)}px`,
      duration: `${7 + (i % 6) * 1.6}s`,
      delay: `${-((i * 1.15) % 9)}s`,
      variant: variants[i % variants.length],
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none bg-[#05070E]"
    >
      {/* Deep midnight black to midnight navy vertical foundation */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, #04060C 0%, #080B16 38%, #0B1024 72%, #05070E 100%)',
        }}
      />

      {/* Ambient gently pulsing purple & electric violet light blooms */}
      <div
        className="absolute -top-44 -left-36 w-[720px] h-[640px] rounded-full blur-[160px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(109, 40, 217, 0.36) 0%, rgba(46, 16, 101, 0.22) 55%, transparent 100%)',
        }}
      />
      <div
        className="absolute top-1/4 -right-40 w-[680px] h-[620px] rounded-full blur-[175px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(139, 92, 246, 0.3) 0%, rgba(59, 7, 100, 0.18) 55%, transparent 100%)',
          animationDelay: '-6s',
        }}
      />
      <div
        className="absolute -bottom-48 left-1/3 w-[820px] h-[520px] rounded-full blur-[180px] pf-wave-ambient"
        style={{
          background:
            'radial-gradient(circle, rgba(167, 139, 250, 0.22) 0%, rgba(76, 29, 149, 0.2) 55%, transparent 100%)',
          animationDelay: '-11s',
        }}
      />

      {/* LAYER 1: Deep Atmospheric Back Wave Sheet (Slow forward flow) */}
      <div className="absolute inset-0 pf-wave-bob-slow opacity-85">
        <svg
          className="w-[200%] h-full pf-wave-flow-slow will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-wave-fill-1" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6D28D9" stopOpacity="0.30" />
              <stop offset="35%" stopColor="#3B0764" stopOpacity="0.22" />
              <stop offset="80%" stopColor="#0B1024" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#05070E" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pf-wave-edge-1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.25" />
              <stop offset="25%" stopColor="#A78BFA" stopOpacity="0.65" />
              <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.25" />
              <stop offset="75%" stopColor="#A78BFA" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.25" />
            </linearGradient>
          </defs>

          <path
            d="M 0 380 C 180 380, 220 270, 380 270 C 560 270, 640 440, 820 440 C 1000 440, 1080 310, 1220 310 C 1320 310, 1360 380, 1440 380 C 1620 380, 1660 270, 1820 270 C 2000 270, 2080 440, 2260 440 C 2440 440, 2520 310, 2660 310 C 2760 310, 2800 380, 2880 380 L 2880 900 L 0 900 Z"
            fill="url(#pf-wave-fill-1)"
          />
          <path
            d="M 0 380 C 180 380, 220 270, 380 270 C 560 270, 640 440, 820 440 C 1000 440, 1080 310, 1220 310 C 1320 310, 1360 380, 1440 380 C 1620 380, 1660 270, 1820 270 C 2000 270, 2080 440, 2260 440 C 2440 440, 2520 310, 2660 310 C 2760 310, 2800 380, 2880 380"
            fill="none"
            stroke="#7C3AED"
            strokeOpacity="0.2"
            strokeWidth="10"
          />
          <path
            d="M 0 380 C 180 380, 220 270, 380 270 C 560 270, 640 440, 820 440 C 1000 440, 1080 310, 1220 310 C 1320 310, 1360 380, 1440 380 C 1620 380, 1660 270, 1820 270 C 2000 270, 2080 440, 2260 440 C 2440 440, 2520 310, 2660 310 C 2760 310, 2800 380, 2880 380"
            fill="none"
            stroke="url(#pf-wave-edge-1)"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* LAYER 2: Mid Flowing Translucent Violet Ribbon (Reverse drift, organic swell) */}
      <div className="absolute inset-0 pf-wave-bob-mid opacity-90">
        <svg
          className="w-[200%] h-full pf-wave-flow-reverse will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-wave-ribbon-2" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.28" />
              <stop offset="32%" stopColor="#7C3AED" stopOpacity="0.24" />
              <stop offset="72%" stopColor="#4C1D95" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#080B14" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pf-wave-edge-2" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.45" />
              <stop offset="25%" stopColor="#DDD6FE" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#C4B5FD" stopOpacity="0.45" />
              <stop offset="75%" stopColor="#DDD6FE" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#C4B5FD" stopOpacity="0.45" />
            </linearGradient>
          </defs>

          <path
            d="M 0 510 C 130 510, 190 385, 340 385 C 510 385, 590 570, 770 570 C 950 570, 1040 420, 1200 420 C 1320 420, 1370 510, 1440 510 C 1570 510, 1630 385, 1780 385 C 1950 385, 2030 570, 2210 570 C 2390 570, 2480 420, 2640 420 C 2760 420, 2810 510, 2880 510 L 2880 650 C 2760 650, 2690 565, 2550 565 C 2390 565, 2290 715, 2120 715 C 1940 715, 1850 550, 1690 550 C 1560 550, 1510 650, 1440 650 C 1320 650, 1250 565, 1110 565 C 950 565, 850 715, 680 715 C 500 715, 410 550, 250 550 C 120 550, 70 650, 0 650 Z"
            fill="url(#pf-wave-ribbon-2)"
          />
          <path
            d="M 0 510 C 130 510, 190 385, 340 385 C 510 385, 590 570, 770 570 C 950 570, 1040 420, 1200 420 C 1320 420, 1370 510, 1440 510 C 1570 510, 1630 385, 1780 385 C 1950 385, 2030 570, 2210 570 C 2390 570, 2480 420, 2640 420 C 2760 420, 2810 510, 2880 510"
            fill="none"
            stroke="#8B5CF6"
            strokeOpacity="0.22"
            strokeWidth="12"
          />
          <path
            d="M 0 510 C 130 510, 190 385, 340 385 C 510 385, 590 570, 770 570 C 950 570, 1040 420, 1200 420 C 1320 420, 1370 510, 1440 510 C 1570 510, 1630 385, 1780 385 C 1950 385, 2030 570, 2210 570 C 2390 570, 2480 420, 2640 420 C 2760 420, 2810 510, 2880 510"
            fill="none"
            stroke="url(#pf-wave-edge-2)"
            strokeWidth="1.75"
          />
        </svg>
      </div>

      {/* LAYER 3: Primary Electric Violet Liquid Energy Ribbon (Medium forward speed) */}
      <div className="absolute inset-0 pf-wave-bob-fast">
        <svg
          className="w-[200%] h-full pf-wave-flow-medium will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-wave-ribbon-3" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.26" />
              <stop offset="28%" stopColor="#8B5CF6" stopOpacity="0.24" />
              <stop offset="68%" stopColor="#5B21B6" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#080B14" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="pf-wave-edge-3" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.35" />
              <stop offset="25%" stopColor="#E9D5FF" stopOpacity="0.92" />
              <stop offset="50%" stopColor="#A78BFA" stopOpacity="0.35" />
              <stop offset="75%" stopColor="#E9D5FF" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#A78BFA" stopOpacity="0.35" />
            </linearGradient>
          </defs>

          <path
            d="M 0 600 C 160 600, 240 475, 410 475 C 580 475, 670 645, 860 645 C 1030 645, 1120 510, 1270 510 C 1360 510, 1400 600, 1440 600 C 1600 600, 1680 475, 1850 475 C 2020 475, 2110 645, 2300 645 C 2470 645, 2560 510, 2710 510 C 2800 510, 2840 600, 2880 600 L 2880 770 C 2720 770, 2610 680, 2440 680 C 2260 680, 2150 810, 1980 810 C 1800 810, 1710 670, 1560 670 C 1490 670, 1470 770, 1440 770 C 1280 770, 1170 680, 1000 680 C 820 680, 710 810, 540 810 C 360 810, 270 670, 120 670 C 50 670, 30 770, 0 770 Z"
            fill="url(#pf-wave-ribbon-3)"
          />
          {/* Wide soft neon-purple halo along wave crest */}
          <path
            d="M 0 600 C 160 600, 240 475, 410 475 C 580 475, 670 645, 860 645 C 1030 645, 1120 510, 1270 510 C 1360 510, 1400 600, 1440 600 C 1600 600, 1680 475, 1850 475 C 2020 475, 2110 645, 2300 645 C 2470 645, 2560 510, 2710 510 C 2800 510, 2840 600, 2880 600"
            fill="none"
            stroke="#8B5CF6"
            strokeOpacity="0.28"
            strokeWidth="16"
          />
          <path
            d="M 0 600 C 160 600, 240 475, 410 475 C 580 475, 670 645, 860 645 C 1030 645, 1120 510, 1270 510 C 1360 510, 1400 600, 1440 600 C 1600 600, 1680 475, 1850 475 C 2020 475, 2110 645, 2300 645 C 2470 645, 2560 510, 2710 510 C 2800 510, 2840 600, 2880 600"
            fill="none"
            stroke="#A78BFA"
            strokeOpacity="0.45"
            strokeWidth="4.5"
          />
          <path
            d="M 0 600 C 160 600, 240 475, 410 475 C 580 475, 670 645, 860 645 C 1030 645, 1120 510, 1270 510 C 1360 510, 1400 600, 1440 600 C 1600 600, 1680 475, 1850 475 C 2020 475, 2110 645, 2300 645 C 2470 645, 2560 510, 2710 510 C 2800 510, 2840 600, 2880 600"
            fill="none"
            stroke="url(#pf-wave-edge-3)"
            strokeWidth="1.6"
          />
        </svg>
      </div>

      {/* LAYER 4: Upper Lavender Silk Filament Wave (Fastest delicate stream) */}
      <div className="absolute inset-0 pf-wave-bob-mid opacity-75">
        <svg
          className="w-[200%] h-full pf-wave-flow-fast will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-wave-ribbon-4" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#DDD6FE" stopOpacity="0.14" />
              <stop offset="45%" stopColor="#8B5CF6" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#080B14" stopOpacity="0" />
            </linearGradient>
          </defs>

          <path
            d="M 0 230 C 150 230, 230 150, 390 150 C 560 150, 660 285, 840 285 C 1010 285, 1110 180, 1260 180 C 1350 180, 1390 230, 1440 230 C 1590 230, 1670 150, 1830 150 C 2000 150, 2100 285, 2280 285 C 2450 285, 2550 180, 2700 180 C 2790 180, 2830 230, 2880 230 L 2880 315 C 2740 315, 2630 245, 2470 245 C 2310 245, 2200 355, 2030 355 C 1860 355, 1760 250, 1610 250 C 1520 250, 1480 315, 1440 315 C 1300 315, 1190 245, 1030 245 C 870 245, 760 355, 590 355 C 420 355, 320 250, 170 250 C 80 250, 40 315, 0 315 Z"
            fill="url(#pf-wave-ribbon-4)"
          />
          <path
            d="M 0 230 C 150 230, 230 150, 390 150 C 560 150, 660 285, 840 285 C 1010 285, 1110 180, 1260 180 C 1350 180, 1390 230, 1440 230 C 1590 230, 1670 150, 1830 150 C 2000 150, 2100 285, 2280 285 C 2450 285, 2550 180, 2700 180 C 2790 180, 2830 230, 2880 230"
            fill="none"
            stroke="#A78BFA"
            strokeOpacity="0.18"
            strokeWidth="8"
          />
          <path
            d="M 0 230 C 150 230, 230 150, 390 150 C 560 150, 660 285, 840 285 C 1010 285, 1110 180, 1260 180 C 1350 180, 1390 230, 1440 230 C 1590 230, 1670 150, 1830 150 C 2000 150, 2100 285, 2280 285 C 2450 285, 2550 180, 2700 180 C 2790 180, 2830 230, 2880 230"
            fill="none"
            stroke="#DDD6FE"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
        </svg>
      </div>

      {/* LAYER 5: Deep Foreground Velvet Horizon Swell (Grounds canvas into midnight black) */}
      <div className="absolute inset-0">
        <svg
          className="w-[200%] h-full pf-wave-flow-reverse-slow will-change-transform"
          viewBox="0 0 2880 900"
          preserveAspectRatio="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="pf-wave-fill-5" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#4C1D95" stopOpacity="0.22" />
              <stop offset="40%" stopColor="#1E1B4B" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#05070E" stopOpacity="0.92" />
            </linearGradient>
          </defs>
          <path
            d="M 0 735 C 180 735, 260 665, 450 665 C 640 665, 740 770, 930 770 C 1110 770, 1220 695, 1340 695 C 1400 695, 1420 735, 1440 735 C 1620 735, 1700 665, 1890 665 C 2080 665, 2180 770, 2370 770 C 2550 770, 2660 695, 2780 695 C 2840 695, 2860 735, 2880 735 L 2880 900 L 0 900 Z"
            fill="url(#pf-wave-fill-5)"
          />
          <path
            d="M 0 735 C 180 735, 260 665, 450 665 C 640 665, 740 770, 930 770 C 1110 770, 1220 695, 1340 695 C 1400 695, 1420 735, 1440 735 C 1620 735, 1700 665, 1890 665 C 2080 665, 2180 770, 2370 770 C 2550 770, 2660 695, 2780 695 C 2840 695, 2860 735, 2880 735"
            fill="none"
            stroke="#C4B5FD"
            strokeOpacity="0.32"
            strokeWidth="1.25"
          />
        </svg>
      </div>

      {/* Subtle Floating Violet & Lavender Glowing Particles */}
      <div className="absolute inset-0">
        {particles.map((p) => (
          <span
            key={p.id}
            className={`absolute rounded-full animate-pf-particle ${
              p.variant === 'lavender'
                ? 'bg-[#DDD6FE] shadow-[0_0_12px_rgba(221,214,254,0.75)]'
                : p.variant === 'violet'
                  ? 'bg-[#A78BFA] shadow-[0_0_12px_rgba(167,139,250,0.8)]'
                  : 'bg-[#7C3AED] shadow-[0_0_10px_rgba(124,58,237,0.75)]'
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

      {/* Subtle Readability Scrim & Edge Vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 45%, rgba(8, 11, 20, 0.16) 0%, rgba(5, 7, 14, 0.62) 100%)',
        }}
      />
    </div>
  );
}
