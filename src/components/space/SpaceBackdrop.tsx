import {
  Component,
  createContext,
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { SpaceFallbackBackdrop } from './SpaceFallbackBackdrop';

const LazySpaceSceneCanvas = lazy(() => import('./SpaceSceneCanvas'));

interface SpaceErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface SpaceErrorBoundaryState {
  hasError: boolean;
}

class SpaceErrorBoundary extends Component<SpaceErrorBoundaryProps, SpaceErrorBoundaryState> {
  state: SpaceErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SpaceErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface SpaceMotionContextValue {
  paused: boolean;
  setPaused: (next: boolean) => void;
  togglePaused: () => void;
}

const SpaceMotionContext = createContext<SpaceMotionContextValue>({
  paused: false,
  setPaused: () => {},
  togglePaused: () => {},
});

const STORAGE_KEY = 'pf_space_motion_paused';

export function SpaceMotionProvider({ children }: { children: ReactNode }) {
  const [paused, setPausedState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const setPaused = (next: boolean) => {
    setPausedState(next);
    try {
      localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // ignore storage errors
    }
  };

  return (
    <SpaceMotionContext.Provider
      value={{
        paused,
        setPaused,
        togglePaused: () => setPaused(!paused),
      }}
    >
      {children}
    </SpaceMotionContext.Provider>
  );
}

export function useSpaceMotion(): SpaceMotionContextValue {
  return useContext(SpaceMotionContext);
}

export interface SpaceBackdropProps {
  variant?: 'ambient' | 'hero';
}

/**
 * Lazy-loaded WebGL deep-space backdrop with instant CSS cosmic fallback,
 * ErrorBoundary protection, and reduced-motion/user-pause compliance.
 */
export function SpaceBackdrop({ variant = 'ambient' }: SpaceBackdropProps) {
  const { paused } = useSpaceMotion();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fallback = <SpaceFallbackBackdrop variant={variant} />;

  if (!mounted) {
    return fallback;
  }

  return (
    <SpaceErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LazySpaceSceneCanvas variant={variant} paused={paused} />
      </Suspense>
    </SpaceErrorBoundary>
  );
}
