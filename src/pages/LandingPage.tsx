import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  Code2,
  Database,
  GitBranch,
  Globe,
  Layers,
  Sparkles,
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
    <div className="relative min-h-screen bg-[#080B14] text-slate-100 overflow-x-hidden">
      <AnimatedRedBackground />
      <LandingNavbar
        isAuthenticated={isAuthenticated}
        onNavigateLanding={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        onGetStarted={onGetStarted}
      />

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-20 pb-20">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl"
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-[#38BDF8] mb-5 text-xs font-mono">
              <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
              <span>Your ideas. Your AI. Your development universe.</span>
            </div>
            <h1
              className="font-display font-bold tracking-tight text-white text-balance"
              style={{ fontSize: 'clamp(2.4rem, 4.4vw, 3.85rem)', lineHeight: 1.08 }}
            >
              Build Beyond Limits.{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#8B5CF6] via-violet-300 to-[#38BDF8]">
                Just by Prompting.
              </span>
            </h1>
            <p className="text-base md:text-lg text-slate-400 leading-relaxed mt-6 max-w-2xl">
              ProjectForge AI unifies natural-language code synthesis, a resizable cloud code editor,
              managed Postgres tables, GitHub repository sync, and production deployments inside one
              futuristic development OS.
            </p>

            <div className="flex flex-wrap items-center gap-4 mt-9">
              <button
                type="button"
                onClick={onGetStarted}
                className="btn-purple-gradient inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white rounded-xl whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={scrollToDemo}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-slate-200 rounded-xl bg-[#101525] border border-white/[0.1] hover:border-[#38BDF8]/50 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                <span>View Demo</span>
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="mt-14"
          >
            <HeroDemo onOpenInteractiveBuilder={onOpenDemoBuilder} />
          </motion.div>
        </section>

        {/* Feature Showcase */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-20 border-t border-white/[0.08]">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-white text-balance">
              Five fragmented developer tools consolidated into one workspace
            </h2>
            <p className="text-sm md:text-base text-slate-400 mt-3 leading-relaxed">
              Move directly from architectural prompt to inspected TypeScript, relational schema,
              branch history, and preview builds without leaving the browser.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2 card-glass-purple p-7 rounded-2xl flex flex-col justify-between gap-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 flex items-center justify-center mb-5">
                  <Terminal className="w-5 h-5 text-[#8B5CF6]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Three-Panel AI Builder Workspace
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed mt-2 max-w-xl">
                  Keep prompt history on the left, a Monaco editor and file explorer in the center,
                  and responsive Desktop/Tablet/Mobile live preview on the right.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 border-t border-white/[0.08] pt-4">
                <span>Model switcher</span>
                <span aria-hidden="true">·</span>
                <span>File modification tracking</span>
                <span aria-hidden="true">·</span>
                <span>Fullscreen device preview</span>
              </div>
            </div>

            <div className="card-glass-purple p-7 rounded-2xl flex flex-col justify-between gap-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/35 flex items-center justify-center mb-5">
                  <Database className="w-5 h-5 text-[#38BDF8]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Integrated Database Studio
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed mt-2">
                  Browse tables, run SQL queries, configure authentication providers, inspect storage
                  buckets, and copy REST endpoint snippets.
                </p>
              </div>
              <div className="text-xs text-slate-400 border-t border-white/[0.08] pt-4">
                Postgres tables · SQL editor · Auth &amp; Storage
              </div>
            </div>

            <div className="card-glass-purple p-7 rounded-2xl flex flex-col justify-between gap-6">
              <div>
                <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 flex items-center justify-center mb-5">
                  <GitBranch className="w-5 h-5 text-[#8B5CF6]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  GitHub Branch &amp; Commit Sync
                </h3>
                <p className="text-sm text-slate-400 leading-relaxed mt-2">
                  Link repositories, switch feature branches, review commit diffs, and stage push or
                  pull actions directly from your project context.
                </p>
              </div>
              <div className="text-xs text-slate-400 border-t border-white/[0.08] pt-4">
                Repository linking · Commit history
              </div>
            </div>

            <div className="md:col-span-2 card-glass-purple p-7 rounded-2xl flex flex-col justify-between gap-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/35 flex items-center justify-center mb-5">
                    <Globe className="w-5 h-5 text-[#38BDF8]" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    Deployments, Logs &amp; Custom Domains
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed mt-2">
                    Inspect build logs line by line, manage scoped environment variables, and bind
                    custom domains with TLS verification status.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#080B14] border border-white/[0.08] font-mono text-xs text-slate-400 space-y-2 self-center">
                  <div className="flex items-center justify-between text-slate-200">
                    <span>Production · main</span>
                    <span className="tabular-nums text-emerald-400">18.4s</span>
                  </div>
                  <div className="text-slate-500">tsc --noEmit · 0 errors</div>
                  <div className="text-slate-500">vite build · 148.2 KB gzipped</div>
                  <div className="text-[#38BDF8] truncate">kinetix.northstarlabs.dev</div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 border-t border-white/[0.08] pt-4">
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
        <section id="workflow" className="max-w-7xl mx-auto px-6 py-20 border-t border-white/[0.08]">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-white">
              How ProjectForge AI works
            </h2>
            <p className="text-sm md:text-base text-slate-400 mt-3">
              A clear, inspectable engineering workflow from initial prompt to release configuration.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="card-glass-purple p-6 rounded-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#8B5CF6] mb-3">
                <Layers className="w-4 h-4" aria-hidden="true" />
                <span>01. Describe the Architecture</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Start from a blank workspace or starter template, choose your preferred AI model,
                and specify components, routes, and database tables in plain English.
              </p>
            </div>

            <div className="card-glass-purple p-6 rounded-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#38BDF8] mb-3">
                <Code2 className="w-4 h-4" aria-hidden="true" />
                <span>02. Edit Code &amp; Schema Side-by-Side</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Verify responsive behavior across desktop, tablet, and mobile viewports while
                editing TypeScript source files and testing SQL queries locally.
              </p>
            </div>

            <div className="card-glass-purple p-6 rounded-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-violet-300 mb-3">
                <GitBranch className="w-4 h-4" aria-hidden="true" />
                <span>03. Connect GitHub &amp; Deploy</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Track branches and commit history, configure environment variables, and manage
                production or preview deployments from one unified console.
              </p>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="max-w-7xl mx-auto px-6 py-20 border-t border-white/[0.08]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-white">
                Predictable pricing for solo engineers and teams
              </h2>
              <p className="text-sm md:text-base text-slate-400 mt-3">
                Start in the local workspace for free and scale when you connect team repositories and
                hosted infrastructure.
              </p>
            </div>
            {onViewFullPricing && (
              <button
                type="button"
                onClick={onViewFullPricing}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 rounded-xl bg-[#101525] border border-white/[0.1] hover:border-[#38BDF8]/50 hover:text-white transition-colors shrink-0"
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
                className={`p-7 rounded-2xl flex flex-col justify-between gap-8 border transition-all ${
                  tier.highlighted
                    ? 'bg-gradient-to-b from-[#1A1635] to-[#101525] border-[#8B5CF6] shadow-[0_0_40px_rgba(139,92,246,0.22)]'
                    : 'bg-[#101525]/85 border-white/[0.08] hover:border-[#8B5CF6]/35'
                }`}
              >
                <div>
                  <h3 className="font-display text-lg font-semibold text-white">{tier.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">{tier.audience}</p>

                  <div className="mt-6 pb-6 border-b border-white/[0.08] flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold text-white tabular-nums">
                      {tier.price}
                    </span>
                    <span className="text-xs text-slate-400">{tier.cadence}</span>
                  </div>

                  <ul className="mt-6 space-y-3 text-sm text-slate-300">
                    {tier.limits.map((limit) => (
                      <li key={limit} className="flex items-start gap-2.5">
                        <span className="text-[#38BDF8] mt-0.5" aria-hidden="true">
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
                  className={`w-full py-2.5 px-4 text-sm font-semibold rounded-xl transition-all whitespace-nowrap ${
                    tier.highlighted
                      ? 'btn-purple-gradient text-white'
                      : 'text-slate-200 bg-[#080B14] border border-white/[0.1] hover:border-[#8B5CF6]/50 hover:text-white'
                  }`}
                >
                  {tier.cta}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-20 border-t border-white/[0.08]">
          <h2 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-white mb-8">
            Frequently asked questions
          </h2>

          <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                  >
                    <span className="text-sm md:text-base font-medium text-white">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#38BDF8]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-slate-400 leading-relaxed max-w-3xl">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.08] bg-[#080B14]">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandMark />
            <p className="text-xs text-slate-500 mt-2">
              Your ideas. Your AI. Your development universe.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <a href="#capabilities" className="hover:text-[#38BDF8] transition-colors">
              Capabilities
            </a>
            <a href="#pricing" className="hover:text-[#38BDF8] transition-colors">
              Pricing
            </a>
            <button
              type="button"
              onClick={onLogin}
              className="hover:text-[#38BDF8] transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onOpenDemoBuilder}
              className="hover:text-[#38BDF8] transition-colors"
            >
              Workspace Demo
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
