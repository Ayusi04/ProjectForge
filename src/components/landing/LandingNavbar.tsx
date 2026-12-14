import { BrandMark } from '../ui/BrandMark';

interface LandingNavbarProps {
  isAuthenticated: boolean;
  onNavigateLanding: () => void;
  onGetStarted: () => void;
}

export function LandingNavbar({
  isAuthenticated,
  onNavigateLanding,
  onGetStarted,
}: LandingNavbarProps) {
  return (
    <header className="sticky top-0 z-40 bg-[#09090B]/90 backdrop-blur-md border-b border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <BrandMark onClick={onNavigateLanding} />

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
          <a
            href="#capabilities"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Capabilities
          </a>
          <a
            href="#workflow"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Workflow
          </a>
          <a
            href="#pricing"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </a>
          <a
            href="#faq"
            className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            FAQ
          </a>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onGetStarted}
            className="px-4 py-2 text-sm font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          >
            {isAuthenticated ? 'Open Workspace' : 'Get Started'}
          </button>
        </div>
      </div>
    </header>
  );
}
