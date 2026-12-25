import { SpaceBackdrop } from '../space/SpaceBackdrop';

export interface AnimatedWaveBackgroundProps {
  variant?: 'ambient' | 'hero';
}

/**
 * Upgraded to host the lazy-loaded 3D WebGL deep-space universe (nebulae,
 * distant galaxy, twinkling stars, ringed planet, exoplanet, moon, and
 * mouse-responsive parallax) with an instant CSS cosmic fallback.
 */
export function AnimatedWaveBackground({ variant = 'ambient' }: AnimatedWaveBackgroundProps) {
  return <SpaceBackdrop variant={variant} />;
}
