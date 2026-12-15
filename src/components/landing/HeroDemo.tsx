import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Code2, Database, Eye, FileCode, Terminal } from 'lucide-react';

interface DemoScenario {
  id: string;
  label: string;
  prompt: string;
  model: string;
  files: string[];
  codeSnippet: string;
  previewTitle: string;
  previewMetricA: { label: string; value: string };
  previewMetricB: { label: string; value: string };
  previewRows: { col1: string; col2: string; col3: string }[];
}

const SCENARIOS: DemoScenario[] = [
  {
    id: 'treasury',
    label: 'Fintech Ledger',
    prompt: 'Create a multi-currency treasury dashboard with operating liquidity cards and wire settlement table.',
    model: 'Forge Sonnet 4',
    files: ['src/App.tsx', 'src/components/CashflowSummary.tsx', 'supabase/001_treasury.sql'],
    codeSnippet: `export function CashflowSummary({ currency }: Props) {
  const balances = useTreasuryBalances(currency);
  return (
    <section className="grid grid-cols-2 gap-4">
      <Metric title="Operating Liquidity" value={balances.operating} />
      <Metric title="Pending Settlements" value={balances.pending} />
    </section>
  );
}`,
    previewTitle: 'LedgerFlow Treasury · USD',
    previewMetricA: { label: 'Operating Liquidity', value: '$4,820,410.00' },
    previewMetricB: { label: 'Pending Settlements', value: '$184,200.00' },
    previewRows: [
      { col1: 'TX-9041', col2: 'AWS Infrastructure', col3: '$42,180.00' },
      { col1: 'TX-9042', col2: 'Stripe Batch', col3: '$118,400.00' },
      { col1: 'TX-9043', col2: 'Figma Enterprise', col3: '$14,800.00' },
    ],
  },
  {
    id: 'schema',
    label: 'Database & Auth',
    prompt: 'Add a workspace_events audit table with row-level security and inspect recent sign-in logs.',
    model: 'Forge Pro Reasoner',
    files: ['supabase/002_audit_rls.sql', 'src/lib/auth.ts', 'src/pages/AuditLog.tsx'],
    codeSnippet: `CREATE TABLE audit.workspace_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_email text NOT NULL,
  event_type text NOT NULL,
  occurred_at timestamptz DEFAULT now()
);
ALTER TABLE audit.workspace_events ENABLE ROW LEVEL SECURITY;`,
    previewTitle: 'Schema Inspector · audit.workspace_events',
    previewMetricA: { label: 'Indexed Rows', value: '286' },
    previewMetricB: { label: 'RLS Policies', value: '2 Active' },
    previewRows: [
      { col1: 'schema.inspect', col2: 'daniel@northstarlabs.dev', col3: '04:52 UTC' },
      { col1: 'branch.checkout', col2: 'elena@northstarlabs.dev', col3: '01:15 UTC' },
      { col1: 'deploy.preview', col2: 'marcus@northstarlabs.dev', col3: 'Yesterday' },
    ],
  },
  {
    id: 'deploy',
    label: 'Edge Deploy',
    prompt: 'Configure production build pipeline, environment secrets, and custom domain routing.',
    model: 'Forge Flash',
    files: ['projectforge.config.ts', 'src/routes/health.ts', '.env.example'],
    codeSnippet: `export default defineDeployConfig({
  framework: 'react-vite',
  region: 'global-edge',
  env: ['DATABASE_URL', 'PUBLIC_APP_URL'],
  domain: 'kinetix.northstarlabs.dev',
});`,
    previewTitle: 'Deployment Manifest · Production',
    previewMetricA: { label: 'Bundle Size', value: '148.2 KB' },
    previewMetricB: { label: 'Build Time', value: '18.4 s' },
    previewRows: [
      { col1: 'tsc --noEmit', col2: '0 TypeScript errors', col3: 'Passed' },
      { col1: 'vite build', col2: 'Client + CSS assets', col3: 'Ready' },
      { col1: 'TLS Cert', col2: 'kinetix.northstarlabs.dev', col3: 'Verified' },
    ],
  },
];

interface HeroDemoProps {
  onOpenInteractiveBuilder: () => void;
}

export function HeroDemo({ onOpenInteractiveBuilder }: HeroDemoProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SCENARIOS.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [autoPlay]);

  const scenario = SCENARIOS[activeIndex];

  return (
    <div id="product-demo" className="pf-animated-border p-[1px] rounded-2xl shadow-[0_0_55px_rgba(130,87,255,0.22)]">
      <div className="rounded-[15px] bg-[#211638]/95 backdrop-blur-xl overflow-hidden">
        {/* Demo window toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08] bg-[#17102B]/90">
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-white">Workspace Preview</span>
            <span aria-hidden="true" className="text-[#B6A8D9]/50">·</span>
            <span className="text-xs font-mono text-[#42B9FF]">{scenario.model}</span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080817] border border-white/[0.08]">
            {SCENARIOS.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setActiveIndex(idx);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  idx === activeIndex
                    ? 'bg-gradient-to-r from-[#8257FF]/35 to-[#42B9FF]/25 text-white border border-[#8257FF]/45 shadow-sm'
                    : 'text-[#B6A8D9] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenInteractiveBuilder}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#42B9FF] hover:text-[#C4B5FD] transition-colors whitespace-nowrap shrink-0"
          >
            <span>Launch Full Editor</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Three-column demonstration */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.07]">
          {/* Left: Prompt & Changed Files */}
          <div className="lg:col-span-4 p-5 flex flex-col justify-between gap-5 bg-[#211638]/60">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#B6A8D9] mb-3">
                <Terminal className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
                <span>Natural-Language Prompt</span>
              </div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={scenario.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="p-3.5 rounded-xl bg-[#080817] border border-[#8257FF]/30 text-sm text-[#DDD6FE] leading-relaxed"
                >
                  {scenario.prompt}
                </motion.div>
              </AnimatePresence>
            </div>

            <div>
              <p className="text-xs font-medium text-[#B6A8D9] mb-2.5">Modified Workspace Files</p>
              <ul className="space-y-1.5">
                {scenario.files.map((file) => (
                  <li
                    key={file}
                    className="flex items-center gap-2 text-xs font-mono text-[#DDD6FE] py-1.5 px-2.5 rounded-lg bg-[#080817]/90 border border-white/[0.06]"
                  >
                    <FileCode className="w-3.5 h-3.5 text-[#42B9FF] shrink-0" aria-hidden="true" />
                    <span className="truncate">{file}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Center: Live UI Preview */}
          <div className="lg:col-span-4 p-5 bg-[#080817]/90">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B6A8D9]">
                <Eye className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
                <span>Rendered Application</span>
              </span>
              <span className="text-xs font-mono text-[#B6A8D9]/75 truncate">{scenario.previewTitle}</span>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={scenario.id}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-[#211638] border border-white/[0.08]">
                    <div className="text-[11px] text-[#B6A8D9]">{scenario.previewMetricA.label}</div>
                    <div className="text-base font-semibold text-white mt-1 tabular-nums">
                      {scenario.previewMetricA.value}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#211638] border border-white/[0.08]">
                    <div className="text-[11px] text-[#B6A8D9]">{scenario.previewMetricB.label}</div>
                    <div className="text-base font-semibold text-white mt-1 tabular-nums">
                      {scenario.previewMetricB.value}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#211638] border border-white/[0.08] divide-y divide-white/[0.06]">
                  {scenario.previewRows.map((row) => (
                    <div key={row.col1} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#B6A8D9] truncate">{row.col1}</span>
                      <span className="text-[#DDD6FE] truncate">{row.col2}</span>
                      <span className="font-mono text-[#42B9FF] tabular-nums shrink-0">{row.col3}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Right: Code Output */}
          <div className="lg:col-span-4 p-5 bg-[#211638]/60">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B6A8D9]">
                <Code2 className="w-3.5 h-3.5 text-[#8257FF]" aria-hidden="true" />
                <span>Source Editor</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-[#B6A8D9]">
                <Database className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
                <span>TypeScript · SQL</span>
              </span>
            </div>

            <AnimatePresence mode="wait">
              <motion.pre
                key={scenario.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="p-3.5 rounded-xl bg-[#080817] border border-white/[0.08] text-[11px] leading-relaxed font-mono text-[#DDD6FE] overflow-x-auto"
              >
                <code>{scenario.codeSnippet}</code>
              </motion.pre>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
