import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Code2,
  Database,
  GitBranch,
  Globe,
  Layers,
  Terminal,
} from 'lucide-react';
import { FAQ_ITEMS, PRICING_TIERS } from '../data/mockData';
import { BrandMark } from '../components/ui/BrandMark';
import { HeroDemo } from '../components/landing/HeroDemo';
import { LandingNavbar } from '../components/landing/LandingNavbar';

import { AnimatedRedBackground } from '../components/layout/AnimatedRedBackground';

interface LandingPageProps {
  isAuthenticated: boolean;
  onGetStarted: () => void;
  onLogin: () => void;
  onOpenDemoBuilder: () => void;
  onViewFullPricing?: () => void;
}

export function LandingPage({
  isAuthenticated,
  onGetStarted,
  onLogin,
  onOpenDemoBuilder,
  onViewFullPricing,
}: LandingPageProps) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const scrollToDemo = () => {
    const el = document.getElementById('product-demo');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  return (
    <div className="relative min-h-screen bg-[#080808] text-zinc-100 overflow-x-hidden">
      <AnimatedRedBackground />
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        onNavigateLanding={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onGetStarted={onGetStarted}
      />

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-20 pb-20">
          <div className="max-w-3xl">
            <p className="text-sm font-medium text-red-400 mb-4 tracking-wide uppercase font-mono text-[11px]">
              Your ideas. Your AI. Your development universe.
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white text-balance"
              style={{ fontSize: 'clamp(2.4rem, 4.4vw, 3.85rem)', lineHeight: 1.08 }}
            >
              Build Beyond Limits. <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#FF2020] via-[#DC143C] to-[#FF6B6B]">Just by Prompting.</span>
            </h1>
            <p className="text-base md:text-lg text-zinc-400 leading-relaxed mt-6 max-w-2xl">
              ProjectForge AI unifies natural-language code synthesis, a three-panel live editor,
              managed Postgres tables, GitHub repository sync, and production deployments inside a
              single cinematic cloud workspace.
            </p>

            <div className="flex flex-wrap items-center gap-4 mt-9">
              <button
                type="button"
                onClick={onGetStarted}
                className="btn-red-gradient inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white rounded-lg transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 shadow-[0_0_25px_rgba(255,32,32,0.4)]"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={scrollToDemo}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-zinc-200 rounded-lg bg-[#171313] border border-[rgba(255,50,50,0.2)] hover:border-red-500/50 hover:bg-[#201818] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 shadow-sm"
              >
                <span>View Demo</span>
              </button>
            </div>
          </div>

          <div className="mt-14">
            <HeroDemo onOpenInteractiveBuilder={onOpenDemoBuilder} />
          </div>
        </section>

        {/* Feature Showcase (Asymmetric Bento) */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-20 border-t border-zinc-800/80">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-zinc-100 text-balance">
              Five fragmented developer tools consolidated into one workspace
            </h2>
            <p className="text-sm md:text-base text-zinc-400 mt-3 leading-relaxed">
              Move directly from architectural prompt to inspected TypeScript, relational schema,
              branch history, and preview builds without leaving the browser.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 p-7 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] flex flex-col justify-between gap-6 shadow-[0_0_20px_rgba(255,32,32,0.04)]">
              <div>
                <div className="w-10 h-10 rounded-lg bg-red-500/10 border border-[rgba(255,50,50,0.25)] flex items-center justify-center mb-5">
                  <Terminal className="w-5 h-5 text-red-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-zinc-100">
                  Three-Panel AI Builder Workspace
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed mt-2 max-w-xl">
                  Keep prompt history on the left, responsive Desktop/Tablet/Mobile live preview in
                  the center, and a structured file tree with an editable code buffer on the right.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 border-t border-[rgba(255,50,50,0.12)] pt-4">
                <span>Model switcher</span>
                <span aria-hidden="true">·</span>
                <span>File modification tracking</span>
                <span aria-hidden="true">·</span>
                <span>Fullscreen device preview</span>
              </div>
            </div>

            <div className="p-7 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] flex flex-col justify-between gap-6 shadow-[0_0_20px_rgba(255,32,32,0.04)]">
              <div>
                <div className="w-10 h-10 rounded-lg bg-red-500/10 border border-[rgba(255,50,50,0.25)] flex items-center justify-center mb-5">
                  <Database className="w-5 h-5 text-red-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-zinc-100">
                  Integrated Database Studio
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed mt-2">
                  Browse tables, run SQL queries, configure authentication providers, inspect storage
                  buckets, and copy REST endpoint snippets.
                </p>
              </div>
              <div className="text-xs text-zinc-400 border-t border-[rgba(255,50,50,0.12)] pt-4">
                Postgres tables · SQL editor · Auth & Storage
              </div>
            </div>

            <div className="p-7 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] flex flex-col justify-between gap-6 shadow-[0_0_20px_rgba(255,32,32,0.04)]">
              <div>
                <div className="w-10 h-10 rounded-lg bg-red-500/10 border border-[rgba(255,50,50,0.25)] flex items-center justify-center mb-5">
                  <GitBranch className="w-5 h-5 text-red-400" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-zinc-100">
                  GitHub Branch & Commit Sync
                </h3>
                <p className="text-sm text-zinc-400 leading-relaxed mt-2">
                  Link repositories, switch feature branches, review commit diffs, and stage push or
                  pull actions directly from your project context.
                </p>
              </div>
              <div className="text-xs text-zinc-400 border-t border-[rgba(255,50,50,0.12)] pt-4">
                Repository linking · Commit history
              </div>
            </div>

            <div className="md:col-span-2 p-7 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] flex flex-col justify-between gap-6 shadow-[0_0_20px_rgba(255,32,32,0.04)]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-red-500/10 border border-[rgba(255,50,50,0.25)] flex items-center justify-center mb-5">
                    <Globe className="w-5 h-5 text-red-400" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-zinc-100">
                    Deployments, Logs & Custom Domains
                  </h3>
                  <p className="text-sm text-zinc-400 leading-relaxed mt-2">
                    Inspect build logs line by line, manage scoped environment variables, and bind
                    custom domains with TLS verification status.
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-[#080808] border border-[rgba(255,50,50,0.2)] font-mono text-xs text-zinc-400 space-y-2 self-center shadow-[inset_0_0_15px_rgba(255,32,32,0.04)]">
                  <div className="flex items-center justify-between text-zinc-300">
                    <span>Production · main</span>
                    <span className="tabular-nums text-emerald-400">18.4s</span>
                  </div>
                  <div className="text-zinc-500">tsc --noEmit · 0 errors</div>
                  <div className="text-zinc-500">vite build · 148.2 KB gzipped</div>
                  <div className="text-red-300 truncate">kinetix.northstarlabs.dev</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 border-t border-[rgba(255,50,50,0.12)] pt-4">
                <span>Build log inspection</span>
                <span aria-hidden="true">·</span>
                <span>Environment variables</span>
                <span aria-hidden="true">·</span>
                <span>Domain DNS mapping</span>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-20 border-t border-[rgba(255,50,50,0.15)]">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-zinc-100">
              How ProjectForge AI works
            </h2>
            <p className="text-sm md:text-base text-zinc-400 mt-3">
              A clear, inspectable engineering workflow from initial prompt to release configuration.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)]">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-400 mb-3">
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>01. Describe the Architecture</span>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Start from a blank workspace or starter template, choose your preferred AI model,
                and specify components, routes, and database tables in plain English.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)]">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-400 mb-3">
                <Code2 className="w-4 h-4" aria-hidden="true" />
                <span>02. Edit Code & Schema Side-by-Side</span>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Verify responsive behavior across desktop, tablet, and mobile viewports while
                editing TypeScript source files and testing SQL queries locally.
              </p>
            </div>

            <div className="p-6 rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)]">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-400 mb-3">
                <GitBranch className="w-4 h-4" aria-hidden="true" />
                <span>03. Connect GitHub & Deploy</span>
              </div>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Track branches and commit history, configure environment variables, and manage
                production or preview deployments from one unified console.
              </p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-7xl mx-auto px-6 py-20 border-t border-[rgba(255,50,50,0.15)]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-zinc-100">
                Predictable pricing for solo engineers and teams
              </h2>
              <p className="text-sm md:text-base text-zinc-400 mt-3">
                Start in the local workspace for free and scale when you connect team repositories and
                hosted infrastructure.
              </p>
            </div>
            {onViewFullPricing && (
              <button
                type="button"
                onClick={onViewFullPricing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-zinc-200 rounded-lg bg-[#171313] border border-[rgba(255,50,50,0.2)] hover:border-red-500/50 hover:text-red-300 transition-colors shrink-0"
              >
                <span>Compare All 4 Tiers</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.id}
                className={`p-7 rounded-xl flex flex-col justify-between gap-8 border transition-all ${
                  tier.highlighted
                    ? 'bg-gradient-to-b from-[#1F1414] to-[#171313] border-[#FF2020] shadow-[0_0_35px_rgba(255,32,32,0.22)]'
                    : 'bg-[#171313] border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,50,50,0.3)]'
                }`}
              >
                <div>
                  <h3 className="font-display text-lg font-semibold text-zinc-100">{tier.name}</h3>
                  <p className="text-xs text-zinc-400 mt-1">{tier.audience}</p>

                  <div className="mt-6 pb-6 border-b border-[rgba(255,50,50,0.12)] flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold text-white tabular-nums">
                      {tier.price}
                    </span>
                    <span className="text-xs text-zinc-400">{tier.cadence}</span>
                  </div>

                  <ul className="mt-6 space-y-3 text-sm text-zinc-300">
                    {tier.limits.map((limit) => (
                      <li key={limit} className="flex items-start gap-2.5">
                        <span className="text-red-400 mt-0.5" aria-hidden="true">
                          —
                        </span>
                        <span>{limit}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onGetStarted}
                  className={`w-full py-2.5 px-4 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    tier.highlighted
                      ? 'btn-red-gradient text-white shadow-[0_0_20px_rgba(255,32,32,0.35)]'
                      : 'text-zinc-200 bg-[#080808] border border-[rgba(255,50,50,0.2)] hover:border-red-500/50 hover:text-white'
                  }`}
                >
                  {tier.cta}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-20 border-t border-[rgba(255,50,50,0.15)]">
          <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-zinc-100 mb-8">
            Frequently asked questions
          </h2>

          <div className="divide-y divide-[rgba(255,50,50,0.12)] border-y border-[rgba(255,50,50,0.15)]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
                  >
                    <span className="text-sm md:text-base font-medium text-zinc-100">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-red-400' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-zinc-400 leading-relaxed max-w-3xl">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-[rgba(255,50,50,0.15)] bg-[#080808]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandMark />
            <p className="text-xs text-zinc-500 mt-2">
              Your ideas. Your AI. Your development universe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
            <a href="#capabilities" className="hover:text-red-300 transition-colors">
              Capabilities
            </a>
            <a href="#pricing" className="hover:text-red-300 transition-colors">
              Pricing
            </a>
            <button
              type="button"
              onClick={onLogin}
              className="hover:text-red-300 transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onOpenDemoBuilder}
              className="hover:text-red-300 transition-colors"
            >
              Workspace Demo
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
