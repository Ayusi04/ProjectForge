import type {
  AIModelOption,
  AuthProviderConfig,
  DatabaseTable,
  DatabaseUserRecord,
  DeploymentRecord,
  DomainRecord,
  EnvVariable,
  GitHubRepo,
  Project,
  StorageBucket,
  TemplateItem,
  UserProfile,
} from '../types';

export const DEFAULT_USER: UserProfile = {
  id: 'usr_01',
  name: 'Daniel Vance',
  email: 'daniel@northstarlabs.dev',
  role: 'Staff Product Engineer',
  avatarUrl: '/src/assets/images/avatar_developer_user_1797253923464.jpg',
  plan: 'Pro',
};

export const AI_MODELS: AIModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Default AI provider · Fast full-stack React, TypeScript & UI synthesis',
    contextWindow: '1M tokens',
    envVarName: 'GEMINI_API_KEY',
    configured: true,
    optional: false,
    isDefault: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Ultra-low latency edits and small component tasks',
    contextWindow: '1M tokens',
    envVarName: 'GEMINI_API_KEY',
    configured: true,
    optional: false,
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    providerLabel: 'OpenAI',
    description: 'Optional integration · Multi-file code generation & refactoring',
    contextWindow: '1M tokens',
    envVarName: 'OPENAI_API_KEY',
    configured: false,
    optional: true,
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'openai',
    providerLabel: 'OpenAI',
    description: 'Optional integration · Rapid component edits & Tailwind styling',
    contextWindow: '1M tokens',
    envVarName: 'OPENAI_API_KEY',
    configured: false,
    optional: true,
  },
  {
    id: 'claude-sonnet-4-20250514',
    name: 'Claude Sonnet 4',
    provider: 'anthropic',
    providerLabel: 'Anthropic',
    description: 'Optional integration · Structured frontend architecture & TypeScript',
    contextWindow: '200k tokens',
    envVarName: 'ANTHROPIC_API_KEY',
    configured: false,
    optional: true,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    providerLabel: 'Anthropic',
    description: 'Optional integration · Detailed reasoning & incremental diff editing',
    contextWindow: '200k tokens',
    envVarName: 'ANTHROPIC_API_KEY',
    configured: false,
    optional: true,
  },
];

export const INITIAL_PROJECTS: Project[] = [
  {
    id: 'proj_ledgerflow',
    name: 'LedgerFlow Treasury',
    slug: 'ledgerflow-treasury',
    description:
      'Multi-currency corporate treasury dashboard with approval workflows, cashflow rules, and Postgres ledger schema.',
    framework: 'React + Vite',
    status: 'Ready',
    updatedAt: '14 minutes ago',
    previewUrl: 'https://ledgerflow-treasury.preview.projectforge.dev',
    branch: 'main',
    repoName: 'northstar/ledgerflow-treasury',
    previewVariant: 'ledger',
    folders: ['src', 'src/components', 'supabase/migrations'],
    files: [
      {
        id: 'f_app',
        name: 'App.tsx',
        path: 'src/App.tsx',
        folder: 'src',
        language: 'tsx',
        modified: false,
        updatedAt: '14m ago',
        content: `import { useState } from 'react';
import { CashflowSummary } from './components/CashflowSummary';
import { TransferTable } from './components/TransferTable';

export function App() {
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6 mb-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">LedgerFlow Treasury</h1>
          <p className="text-sm text-zinc-400 mt-1">Operating accounts & settlement approvals</p>
        </div>
        <div className="flex items-center gap-2">
          {(['USD', 'EUR', 'GBP'] as const).map((unit) => (
            <button
              key={unit}
              onClick={() => setCurrency(unit)}
              className={\`px-3 py-1.5 text-xs font-medium rounded-md border \${
                currency === unit
                  ? 'bg-violet-600/20 border-violet-500 text-violet-200'
                  : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
              }\`}
            >
              {unit}
            </button>
          ))}
        </div>
      </header>
      <CashflowSummary currency={currency} />
      <TransferTable currency={currency} />
    </main>
  );
}`,
      },
      {
        id: 'f_summary',
        name: 'CashflowSummary.tsx',
        path: 'src/components/CashflowSummary.tsx',
        folder: 'src/components',
        language: 'tsx',
        modified: false,
        updatedAt: '14m ago',
        content: `interface CashflowSummaryProps {
  currency: 'USD' | 'EUR' | 'GBP';
}

const BALANCES = {
  USD: { operating: '$4,820,410.00', reserve: '$12,500,000.00', pending: '$184,200.00' },
  EUR: { operating: '€4,412,900.00', reserve: '€11,480,000.00', pending: '€168,500.00' },
  GBP: { operating: '£3,795,120.00', reserve: '£9,840,000.00', pending: '£142,100.00' },
};

export function CashflowSummary({ currency }: CashflowSummaryProps) {
  const data = BALANCES[currency];
  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
      <div className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800">
        <span className="text-xs text-zinc-400">Operating Liquidity</span>
        <p className="text-2xl font-semibold mt-2 tabular-nums">{data.operating}</p>
      </div>
      <div className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800">
        <span className="text-xs text-zinc-400">Treasury Reserve</span>
        <p className="text-2xl font-semibold mt-2 tabular-nums">{data.reserve}</p>
      </div>
      <div className="p-5 rounded-xl bg-zinc-900/70 border border-zinc-800">
        <span className="text-xs text-zinc-400">Pending Settlements</span>
        <p className="text-2xl font-semibold mt-2 tabular-nums">{data.pending}</p>
      </div>
    </section>
  );
}`,
      },
      {
        id: 'f_table',
        name: 'TransferTable.tsx',
        path: 'src/components/TransferTable.tsx',
        folder: 'src/components',
        language: 'tsx',
        modified: false,
        updatedAt: '2h ago',
        content: `export function TransferTable({ currency }: { currency: string }) {
  const rows = [
    { id: 'TX-9041', vendor: 'AWS Cloud Infrastructure', amount: '42,180.00', status: 'Settled' },
    { id: 'TX-9042', vendor: 'Stripe Settlement Batch', amount: '118,400.00', status: 'Cleared' },
    { id: 'TX-9043', vendor: 'Figma Enterprise Annual', amount: '14,800.00', status: 'Pending' },
  ];

  return (
    <div className="rounded-xl border border-zinc-800 overflow-hidden">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-900 text-zinc-400 text-xs">
          <tr>
            <th className="px-4 py-3 font-medium">Reference</th>
            <th className="px-4 py-3 font-medium">Counterparty</th>
            <th className="px-4 py-3 font-medium text-right">Amount ({currency})</th>
            <th className="px-4 py-3 font-medium text-right">State</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800/80">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="px-4 py-3 font-mono text-xs text-zinc-400">{row.id}</td>
              <td className="px-4 py-3 text-zinc-200">{row.vendor}</td>
              <td className="px-4 py-3 text-right font-mono tabular-nums">{row.amount}</td>
              <td className="px-4 py-3 text-right text-zinc-300">{row.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}`,
      },
      {
        id: 'f_schema',
        name: '001_treasury.sql',
        path: 'supabase/migrations/001_treasury.sql',
        folder: 'supabase/migrations',
        language: 'sql',
        modified: false,
        updatedAt: '1d ago',
        content: `CREATE TABLE treasury_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  currency_code char(3) NOT NULL DEFAULT 'USD',
  balance_cents bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE wire_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES treasury_accounts(id),
  counterparty text NOT NULL,
  amount_cents bigint NOT NULL,
  approval_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);`,
      },
      {
        id: 'f_pkg',
        name: 'package.json',
        path: 'package.json',
        folder: 'root',
        language: 'json',
        modified: false,
        updatedAt: '2d ago',
        content: `{
  "name": "ledgerflow-treasury",
  "version": "1.2.0",
  "private": true,
  "scripts": {
    "dev": "vite --port 3000",
    "build": "vite build"
  },
  "dependencies": {
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "lucide-react": "^0.546.0"
  }
}`,
      },
    ],
    messages: [
      {
        id: 'm_01',
        role: 'user',
        content:
          'Build a multi-currency corporate treasury dashboard with operating balances, pending settlements, and a clean wire transfer ledger.',
        timestamp: '10:14 AM',
      },
      {
        id: 'm_02',
        role: 'assistant',
        modelId: 'gemini-4-hydrogen',
        content:
          'Scaffolded the treasury layout in `src/App.tsx`, created `CashflowSummary.tsx` with tabular currency balances for USD, EUR, and GBP, and added the initial Postgres migration for `treasury_accounts` and `wire_transfers`.',
        timestamp: '10:14 AM',
        changedFiles: ['src/App.tsx', 'src/components/CashflowSummary.tsx', 'supabase/migrations/001_treasury.sql'],
      },
    ],
    versions: [],
  },
  {
    id: 'proj_kinetix',
    name: 'Kinetix Hardware Storefront',
    slug: 'kinetix-hardware',
    description:
      'Direct-to-developer audio & compute hardware storefront with cart drawer, spec matrix, and Stripe checkout scaffolding.',
    framework: 'Next.js App',
    status: 'Deployed',
    updatedAt: '3 hours ago',
    previewUrl: 'https://kinetix-hardware.preview.projectforge.dev',
    branch: 'feat/spec-comparator',
    repoName: 'northstar/kinetix-storefront',
    previewVariant: 'commerce',
    folders: ['src', 'src/app', 'src/components'],
    files: [
      {
        id: 'k_app',
        name: 'page.tsx',
        path: 'src/app/page.tsx',
        folder: 'src/app',
        language: 'tsx',
        modified: false,
        updatedAt: '3h ago',
        content: `import { useState } from 'react';
import { HARDWARE_SPECS } from '../components/SpecMatrix';

export default function StorefrontPage() {
  const [edition, setEdition] = useState<'Standard' | 'Studio'>('Standard');

  return (
    <main className="bg-zinc-950 text-zinc-100 min-h-screen px-8 py-12">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Kinetix Field Unit M1</h1>
            <p className="text-zinc-400 mt-2 max-w-xl text-sm">
              Machined aluminum desktop DAC and local inference interface with dual rotary encoders.
            </p>
          </div>
          <div className="flex gap-2">
            {(['Standard', 'Studio'] as const).map((tier) => (
              <button
                key={tier}
                onClick={() => setEdition(tier)}
                className={\`px-3 py-1.5 text-xs font-medium rounded-md border \${
                  edition === tier
                    ? 'bg-blue-600/20 border-blue-500 text-blue-200'
                    : 'border-zinc-800 text-zinc-400'
                }\`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>
        <div className="text-2xl font-bold tabular-nums">
          {edition === 'Standard' ? '$649.00' : '$899.00'}
        </div>
        <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl bg-zinc-900/50">
          {HARDWARE_SPECS.map((spec) => (
            <div key={spec.label} className="px-4 py-3 flex justify-between text-sm">
              <span className="text-zinc-400">{spec.label}</span>
              <span className="text-zinc-100 font-medium">{spec.value}</span>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}`,
      },
      {
        id: 'k_specs',
        name: 'SpecMatrix.tsx',
        path: 'src/components/SpecMatrix.tsx',
        folder: 'src/components',
        language: 'tsx',
        modified: false,
        updatedAt: '3h ago',
        content: `export const HARDWARE_SPECS = [
  { label: 'Enclosure', value: 'CNC 6061 Anodized Aluminum' },
  { label: 'Connectivity', value: 'Dual USB-C PD + Balanced XLR' },
  { label: 'Thermal Envelope', value: 'Passive Fin Array · 18W Max' },
];`,
      },
    ],
    messages: [
      {
        id: 'km_01',
        role: 'user',
        content: 'Create a hardware product landing view with machined aluminum specs and an order configurator.',
        timestamp: 'Yesterday',
      },
      {
        id: 'km_02',
        role: 'assistant',
        modelId: 'gemini-4-hydrogen',
        content:
          'Generated `src/app/page.tsx` and `src/components/SpecMatrix.tsx` with clean hardware specification tables and dark obsidian surfaces.',
        timestamp: 'Yesterday',
        changedFiles: ['src/app/page.tsx', 'src/components/SpecMatrix.tsx'],
      },
    ],
    versions: [],
  },
  {
    id: 'proj_prism',
    name: 'Prism Telemetry Console',
    slug: 'prism-telemetry',
    description:
      'Real-time API latency & error-budget analyzer with service health tables, trace inspection, and alert routing rules.',
    framework: 'Analytics UI',
    status: 'Building',
    updatedAt: '1 day ago',
    previewUrl: 'https://prism-telemetry.preview.projectforge.dev',
    branch: 'main',
    repoName: 'northstar/prism-console',
    previewVariant: 'telemetry',
    folders: ['src'],
    files: [
      {
        id: 'p_app',
        name: 'Dashboard.tsx',
        path: 'src/Dashboard.tsx',
        folder: 'src',
        language: 'tsx',
        modified: false,
        updatedAt: '1d ago',
        content: `import { useState } from 'react';

export function Dashboard() {
  const [query, setQuery] = useState('');
  const endpoints = [
    { route: 'POST /v1/embeddings', p95: '42 ms', errorRate: '0.02%' },
    { route: 'GET /v1/workspaces', p95: '18 ms', errorRate: '0.00%' },
    { route: 'POST /v1/deployments', p95: '194 ms', errorRate: '0.08%' },
  ].filter((ep) => ep.route.toLowerCase().includes(query.toLowerCase()));

  return (
    <section className="min-h-screen p-8 bg-zinc-950 text-zinc-100 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <h2 className="text-xl font-semibold">Service Latency (p95)</h2>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter endpoint..."
          className="px-3 py-1.5 text-xs rounded-md bg-zinc-900 border border-zinc-800 text-zinc-100"
        />
      </div>
      <ul className="divide-y divide-zinc-800 border border-zinc-800 rounded-xl bg-zinc-900/50 font-mono text-xs">
        {endpoints.map((ep) => (
          <li key={ep.route} className="flex justify-between px-4 py-3">
            <span>{ep.route}</span>
            <span className="text-zinc-400">{ep.p95} · {ep.errorRate}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}`,
      },
    ],
    messages: [
      {
        id: 'pm_01',
        role: 'user',
        content: 'Build an API latency table sorted by p95 response time and error budget consumption.',
        timestamp: '2 days ago',
      },
      {
        id: 'pm_02',
        role: 'assistant',
        modelId: 'gemini-3.5-flash-lite',
        content: 'Created `src/Dashboard.tsx` with tabular latency columns and endpoint breakdown.',
        timestamp: '2 days ago',
        changedFiles: ['src/Dashboard.tsx'],
      },
    ],
    versions: [],
  },
];

export const INITIAL_DB_TABLES: DatabaseTable[] = [
  {
    id: 'tbl_projects',
    name: 'projects',
    schema: 'public',
    rowCount: 14,
    sizeLabel: '128 KB',
    rlsEnabled: true,
    columns: [
      { name: 'id', type: 'uuid', nullable: false, isPrimary: true, defaultValue: 'gen_random_uuid()' },
      { name: 'owner_id', type: 'uuid', nullable: false },
      { name: 'name', type: 'text', nullable: false },
      { name: 'framework', type: 'text', nullable: false, defaultValue: "'React + Vite'" },
      { name: 'status', type: 'text', nullable: false, defaultValue: "'Draft'" },
      { name: 'created_at', type: 'timestamptz', nullable: false, defaultValue: 'now()' },
    ],
    rows: [
      {
        id: '8a19c20e-4f1a',
        owner_id: 'usr_01',
        name: 'LedgerFlow Treasury',
        framework: 'React + Vite',
        status: 'Ready',
        created_at: '2026-12-10 09:14:22',
      },
      {
        id: '5f31d84b-91e2',
        owner_id: 'usr_01',
        name: 'Kinetix Hardware Storefront',
        framework: 'Next.js App',
        status: 'Deployed',
        created_at: '2026-12-08 16:40:05',
      },
      {
        id: '2c77b10a-38c0',
        owner_id: 'usr_01',
        name: 'Prism Telemetry Console',
        framework: 'Analytics UI',
        status: 'Building',
        created_at: '2026-12-06 11:02:49',
      },
    ],
  },
  {
    id: 'tbl_deployments',
    name: 'deployments',
    schema: 'public',
    rowCount: 42,
    sizeLabel: '312 KB',
    rlsEnabled: true,
    columns: [
      { name: 'id', type: 'uuid', nullable: false, isPrimary: true },
      { name: 'project_id', type: 'uuid', nullable: false },
      { name: 'commit_sha', type: 'varchar(7)', nullable: false },
      { name: 'environment', type: 'text', nullable: false },
      { name: 'duration_ms', type: 'integer', nullable: false },
      { name: 'deployed_at', type: 'timestamptz', nullable: false },
    ],
    rows: [
      {
        id: 'dep_9912',
        project_id: '5f31d84b-91e2',
        commit_sha: 'a4f89c2',
        environment: 'Production',
        duration_ms: 18420,
        deployed_at: '2026-12-14 02:18:10',
      },
      {
        id: 'dep_9911',
        project_id: '8a19c20e-4f1a',
        commit_sha: '7c12d04',
        environment: 'Preview',
        duration_ms: 14110,
        deployed_at: '2026-12-13 21:05:33',
      },
    ],
  },
  {
    id: 'tbl_audit_logs',
    name: 'workspace_events',
    schema: 'audit',
    rowCount: 286,
    sizeLabel: '1.4 MB',
    rlsEnabled: true,
    columns: [
      { name: 'id', type: 'bigint', nullable: false, isPrimary: true },
      { name: 'actor_email', type: 'text', nullable: false },
      { name: 'event_type', type: 'text', nullable: false },
      { name: 'target_resource', type: 'text', nullable: false },
      { name: 'occurred_at', type: 'timestamptz', nullable: false },
    ],
    rows: [
      {
        id: 1048,
        actor_email: 'daniel@northstarlabs.dev',
        event_type: 'schema.inspect',
        target_resource: 'public.projects',
        occurred_at: '2026-12-14 04:52:19',
      },
      {
        id: 1047,
        actor_email: 'daniel@northstarlabs.dev',
        event_type: 'branch.checkout',
        target_resource: 'feat/spec-comparator',
        occurred_at: '2026-12-14 01:15:44',
      },
    ],
  },
];

export const INITIAL_AUTH_PROVIDERS: AuthProviderConfig[] = [
  { id: 'email', name: 'Email & Password', enabled: true, usersCount: 148, note: 'Argon2id + PKCE session flow' },
  { id: 'google', name: 'Google Workspace OAuth', enabled: true, usersCount: 94, note: 'OAuth 2.0 client consent' },
  { id: 'github', name: 'GitHub OAuth', enabled: true, usersCount: 62, note: 'Developer org SSO' },
  { id: 'saml', name: 'Enterprise SAML 2.0', enabled: false, usersCount: 0, note: 'Available on Team plan' },
];

export const INITIAL_DB_USERS: DatabaseUserRecord[] = [
  {
    id: 'u_9401',
    email: 'daniel@northstarlabs.dev',
    provider: 'Google',
    createdAt: '2026-10-12',
    lastSignIn: 'Today, 04:48 UTC',
    status: 'Verified',
  },
  {
    id: 'u_9402',
    email: 'elena.rodriguez@northstarlabs.dev',
    provider: 'GitHub',
    createdAt: '2026-11-03',
    lastSignIn: 'Yesterday, 19:12 UTC',
    status: 'Verified',
  },
  {
    id: 'u_9403',
    email: 'marcus.chen@northstarlabs.dev',
    provider: 'Email',
    createdAt: '2026-12-09',
    lastSignIn: 'Pending verification',
    status: 'Pending',
  },
];

export const INITIAL_STORAGE_BUCKETS: StorageBucket[] = [
  {
    id: 'bkt_assets',
    name: 'project-assets',
    visibility: 'Public',
    objectCount: 124,
    sizeLabel: '48.2 MB',
    allowedMime: 'image/*, application/pdf',
  },
  {
    id: 'bkt_exports',
    name: 'ledger-exports',
    visibility: 'Private',
    objectCount: 19,
    sizeLabel: '12.6 MB',
    allowedMime: 'text/csv, application/json',
  },
  {
    id: 'bkt_backups',
    name: 'schema-snapshots',
    visibility: 'Private',
    objectCount: 8,
    sizeLabel: '96.0 MB',
    allowedMime: 'application/sql, application/gzip',
  },
];

export const INITIAL_GITHUB_REPOS: GitHubRepo[] = [
  {
    id: 'repo_01',
    fullName: 'northstar/ledgerflow-treasury',
    visibility: 'Private',
    defaultBranch: 'main',
    language: 'TypeScript',
    updatedAt: '14m ago',
    linkedProjectId: 'proj_ledgerflow',
    branches: [
      { name: 'main', isDefault: true, ahead: 0, behind: 0, lastCommitAt: '14m ago' },
      { name: 'feat/eur-settlement-rules', isDefault: false, ahead: 3, behind: 1, lastCommitAt: '2h ago' },
      { name: 'fix/tabular-column-align', isDefault: false, ahead: 1, behind: 0, lastCommitAt: '1d ago' },
    ],
    commits: [
      {
        sha: '7c12d04',
        message: 'feat(treasury): add multi-currency liquidity summary component',
        author: 'Daniel Vance',
        timestamp: '14m ago',
        branch: 'main',
        filesChanged: 3,
      },
      {
        sha: '9e401a8',
        message: 'chore(db): add wire_transfers foreign key constraint',
        author: 'Elena Rodriguez',
        timestamp: '3h ago',
        branch: 'main',
        filesChanged: 1,
      },
      {
        sha: '3b88f19',
        message: 'init: scaffold Vite + TypeScript workspace',
        author: 'Daniel Vance',
        timestamp: '2d ago',
        branch: 'main',
        filesChanged: 12,
      },
    ],
  },
  {
    id: 'repo_02',
    fullName: 'northstar/kinetix-storefront',
    visibility: 'Public',
    defaultBranch: 'main',
    language: 'TypeScript',
    updatedAt: '3h ago',
    linkedProjectId: 'proj_kinetix',
    branches: [
      { name: 'main', isDefault: true, ahead: 0, behind: 0, lastCommitAt: '5h ago' },
      { name: 'feat/spec-comparator', isDefault: false, ahead: 2, behind: 0, lastCommitAt: '3h ago' },
    ],
    commits: [
      {
        sha: 'a4f89c2',
        message: 'feat(ui): build hardware spec matrix and thermal table',
        author: 'Daniel Vance',
        timestamp: '3h ago',
        branch: 'feat/spec-comparator',
        filesChanged: 4,
      },
      {
        sha: '1d04e77',
        message: 'style(theme): refine obsidian surface contrast tokens',
        author: 'Marcus Chen',
        timestamp: '1d ago',
        branch: 'main',
        filesChanged: 2,
      },
    ],
  },
  {
    id: 'repo_03',
    fullName: 'northstar/prism-console',
    visibility: 'Private',
    defaultBranch: 'main',
    language: 'TypeScript',
    updatedAt: '1d ago',
    linkedProjectId: 'proj_prism',
    branches: [
      { name: 'main', isDefault: true, ahead: 0, behind: 0, lastCommitAt: '1d ago' },
    ],
    commits: [
      {
        sha: 'f21c88e',
        message: 'feat(metrics): add p95 latency endpoint table',
        author: 'Daniel Vance',
        timestamp: '1d ago',
        branch: 'main',
        filesChanged: 2,
      },
    ],
  },
];

export const INITIAL_DEPLOYMENTS: DeploymentRecord[] = [
  {
    id: 'dep_live_01',
    projectId: 'proj_kinetix',
    projectName: 'Kinetix Hardware Storefront',
    environment: 'Production',
    branch: 'main',
    commitSha: 'a4f89c2',
    status: 'Live',
    duration: '18.4s',
    url: 'https://kinetix.northstarlabs.dev',
    createdAt: '3 hours ago',
    logs: [
      '[02:17:51] Preparing build environment (Node 22.14 · Vite 8.3)',
      '[02:17:54] Installing dependencies from lockfile (142 packages)',
      '[02:18:01] Running TypeScript typecheck (tsc --noEmit) — 0 errors',
      '[02:18:06] Bundling client modules and optimizing static assets',
      '[02:18:09] Edge bundle ready: 148.2 KB gzipped',
      '[02:18:10] Preview configuration staged (connect deployment provider to publish live)',
    ],
  },
  {
    id: 'dep_prev_02',
    projectId: 'proj_ledgerflow',
    projectName: 'LedgerFlow Treasury',
    environment: 'Preview',
    branch: 'feat/eur-settlement-rules',
    commitSha: '7c12d04',
    status: 'Live',
    duration: '14.1s',
    url: 'https://preview-7c12d04.ledgerflow.dev',
    createdAt: '14 minutes ago',
    logs: [
      '[04:57:11] Checking out branch feat/eur-settlement-rules @ 7c12d04',
      '[04:57:16] Compiling React components & Tailwind CSS v4 bundle',
      '[04:57:22] Validating SQL migration checksums (001_treasury.sql)',
      '[04:57:25] Sandbox preview manifest generated',
    ],
  },
  {
    id: 'dep_fail_03',
    projectId: 'proj_prism',
    projectName: 'Prism Telemetry Console',
    environment: 'Preview',
    branch: 'main',
    commitSha: 'f21c88e',
    status: 'Failed',
    duration: '9.8s',
    url: 'https://prism-f21c88e.preview.dev',
    createdAt: '1 day ago',
    logs: [
      '[11:04:02] Preparing build environment',
      '[11:04:07] Running tsc --noEmit',
      '[11:04:11] Error TS2304: Cannot find name "TelemetrySpan" in src/Dashboard.tsx:18',
      '[11:04:12] Build halted with exit code 1',
    ],
  },
];

export const INITIAL_ENV_VARS: EnvVariable[] = [
  {
    id: 'env_1',
    key: 'DATABASE_URL',
    value: 'postgresql://postgres:********@db.projectforge.internal:5432/ledgerflow',
    environment: 'Production',
    updatedAt: '2d ago',
  },
  {
    id: 'env_2',
    key: 'PUBLIC_APP_URL',
    value: 'https://ledgerflow.northstarlabs.dev',
    environment: 'All',
    updatedAt: '5d ago',
  },
  {
    id: 'env_3',
    key: 'STRIPE_WEBHOOK_SECRET',
    value: 'whsec_********************************a91c',
    environment: 'Production',
    updatedAt: '1w ago',
  },
];

export const INITIAL_DOMAINS: DomainRecord[] = [
  {
    id: 'dom_1',
    domain: 'kinetix.northstarlabs.dev',
    projectName: 'Kinetix Hardware Storefront',
    sslStatus: 'Verified',
    target: 'cname.projectforge.dev',
  },
  {
    id: 'dom_2',
    domain: 'treasury.northstarlabs.dev',
    projectName: 'LedgerFlow Treasury',
    sslStatus: 'Pending DNS',
    target: 'cname.projectforge.dev',
  },
];

export const STARTER_TEMPLATES: TemplateItem[] = [
  {
    id: 'tpl_saas_dashboard',
    name: 'SaaS Dashboard',
    category: 'Fintech & Enterprise',
    framework: 'React + Vite',
    description: 'Corporate liquidity overview, recurring billing metrics, approval queues, and normalized SQL ledger migrations.',
    imageUrl: '/src/assets/images/template_fintech_preview_1797253923364.jpg',
    previewVariant: 'ledger',
    estimatedSetup: '14 files · Postgres schema included',
  },
  {
    id: 'tpl_ecommerce_store',
    name: 'E-commerce Store',
    category: 'Commerce & Retail',
    framework: 'Next.js App',
    description: 'High-contrast product storefront template with specification matrix, cart drawer, and Stripe checkout scaffolding.',
    imageUrl: '/src/assets/images/template_commerce_preview_1797253923493.jpg',
    previewVariant: 'commerce',
    estimatedSetup: '12 files · Checkout UI included',
  },
  {
    id: 'tpl_portfolio_site',
    name: 'Portfolio Website',
    category: 'Creative & Agency',
    framework: 'React + Vite',
    description: 'Minimalist editorial design portfolio showcasing projects, case study layouts, typography tokens, and contact dialog.',
    imageUrl: '/src/assets/images/template_portfolio_preview_1797259203331.jpg',
    previewVariant: 'telemetry',
    estimatedSetup: '8 files · Custom animations included',
  },
  {
    id: 'tpl_ai_chat_app',
    name: 'AI Chat Application',
    category: 'AI & Machine Learning',
    framework: 'React + Vite',
    description: 'Conversational assistant with streaming message bubbles, markdown code highlighting, token counter, and prompt presets.',
    imageUrl: '/src/assets/images/template_aichat_preview_1797259205161.jpg',
    previewVariant: 'telemetry',
    estimatedSetup: '10 files · Streaming hook included',
  },
  {
    id: 'tpl_landing_page',
    name: 'Landing Page',
    category: 'Marketing & Conversion',
    framework: 'Next.js App',
    description: 'Conversion-optimized SaaS landing page with animated hero, feature bento grid, testimonial carousel, and pricing table.',
    imageUrl: '/src/assets/images/template_fintech_preview_1797253923364.jpg',
    previewVariant: 'commerce',
    estimatedSetup: '9 files · Tailwind v4 styled',
  },
  {
    id: 'tpl_admin_dashboard',
    name: 'Admin Dashboard',
    category: 'Developer & Operations',
    framework: 'Analytics UI',
    description: 'Enterprise control plane with user management table, RBAC role switches, API quota meters, and real-time audit logs.',
    imageUrl: '/src/assets/images/template_admin_preview_1797259203032.jpg',
    previewVariant: 'ledger',
    estimatedSetup: '15 files · Auth & RBAC ready',
  },
];

export const PRICING_TIERS = [
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For solo builders exploring prototypes',
    price: '$0',
    cadence: 'per month',
    cta: 'Start Free Workspace',
    highlighted: false,
    limits: [
      '3 active workspaces',
      '100 prompt iterations / month',
      'Local schema & code export',
      'Community starter templates',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    audience: 'For full-stack engineers shipping weekly',
    price: '$29',
    cadence: 'per developer / month',
    cta: 'Get Started with Pro',
    highlighted: true,
    limits: [
      'Unlimited workspaces & branches',
      '2,500 fast + reasoning prompt runs',
      'Managed Postgres & auth console',
      'Custom domains & GitHub two-way sync',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    audience: 'For product teams collaborating in real time',
    price: '$79',
    cadence: 'per seat / month',
    cta: 'Configure Team Plan',
    highlighted: false,
    limits: [
      'Shared team workspaces & RBAC',
      'Dedicated build runners & previews',
      'SAML SSO & audit event logs',
      'Priority model routing & SLA',
    ],
  },
];

export const FAQ_ITEMS = [
  {
    q: 'How is ProjectForge AI different from a standalone code editor or chat assistant?',
    a: 'Instead of copying snippets between a chat window, local editor, database dashboard, and deployment host, ProjectForge AI keeps your prompt history, file tree, live viewport preview, schema explorer, and release pipeline in one unified environment.',
  },
  {
    q: 'Do I own the generated source code and database migrations?',
    a: 'Yes. Every project uses standard React, TypeScript, Tailwind CSS, and PostgreSQL SQL files. You can inspect every line in the Monaco editor and sync directly with your GitHub repository.',
  },
  {
    q: 'How do AI models and previews work?',
    a: 'Selected AI providers connect through secure server-side API endpoints without exposing API keys in the browser. React workspace files are bundled safely in isolation and rendered in a sandboxed preview frame.',
  },
  {
    q: 'Can I switch AI models mid-project?',
    a: 'Yes. Use the model selector in the workspace toolbar or prompt composer to switch between Gemini, OpenAI, and Anthropic models configured on the server.',
  },
];
