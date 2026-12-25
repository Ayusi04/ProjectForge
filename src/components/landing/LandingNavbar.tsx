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
    <header className="sticky top-0 z-40 bg-[#050919]/84 border-b border-[#6EA8FF]/16 shadow-[0_10px_30px_-14px_rgba(2,5,16,0.9)]">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <BrandMark onClick={onNavigateLanding} />

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#B6A8D9]">
          <a
            href="#capabilities"
            className="hover:text-[#42B9FF] transition-colors whitespace-nowrap shrink-0"
          >
            Capabilities
          </a>
          <a
            href="#workflow"
            className="hover:text-[#42B9FF] transition-colors whitespace-nowrap shrink-0"
          >
            Workflow
          </a>
          <a
            href="#pricing"
            className="hover:text-[#42B9FF] transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </a>
          <a
            href="#faq"
            className="hover:text-[#42B9FF] transition-colors whitespace-nowrap shrink-0"
          >
            FAQ
          </a>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onGetStarted}
            className="btn-purple-gradient px-4 py-2 text-sm font-semibold text-white rounded-xl whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
          >
            {isAuthenticated ? 'Open Workspace' : 'Get Started'}
          </button>
        </div>
      </div>
    </header>
  );
}
