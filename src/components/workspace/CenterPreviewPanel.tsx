import { useState } from 'react';
import {
  Maximize2,
  Minimize2,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import type { Project } from '../../types';

interface CenterPreviewPanelProps {
  project: Project;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export function CenterPreviewPanel({
  project,
  isFullscreen,
  onToggleFullscreen,
}: CenterPreviewPanelProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [currency, setCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [hardwareEdition, setHardwareEdition] = useState<'Standard' | 'Studio'>('Standard');
  const [endpointFilter, setEndpointFilter] = useState('');

  const frameWidthClass =
    viewport === 'desktop'
      ? 'w-full'
      : viewport === 'tablet'
        ? 'w-full max-w-[768px]'
        : 'w-full max-w-[390px]';

  const balances = {
    USD: { operating: '$4,820,410.00', reserve: '$12,500,000.00', pending: '$184,200.00' },
    EUR: { operating: '€4,412,900.00', reserve: '€11,480,000.00', pending: '€168,500.00' },
    GBP: { operating: '£3,795,120.00', reserve: '£9,840,000.00', pending: '£142,100.00' },
  }[currency];

  const appSourceText = project.files[0]?.content ?? '';
  const hasAuditCopy = appSourceText.toLowerCase().includes('audit trail');

  return (
    <section
      aria-label="Live application preview"
      className="flex flex-col h-full bg-[#09090B] min-h-0"
    >
      {/* Preview Toolbar */}
      <div className="px-3.5 py-2.5 border-b border-zinc-800/80 bg-[#0D0D10] flex flex-wrap items-center justify-between gap-3 shrink-0">
        {/* Viewport Controls */}
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09090B] border border-zinc-800/80">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            aria-label="Desktop preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'desktop' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('tablet')}
            aria-label="Tablet preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'tablet' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            aria-label="Mobile preview"
            className={`p-1.5 rounded-md transition-colors ${
              viewport === 'mobile' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Preview URL */}
        <div className="flex-1 min-w-[160px] max-w-md px-3 py-1 rounded-md bg-[#09090B] border border-zinc-800/80 text-xs font-mono text-zinc-400 truncate">
          {project.previewUrl}
        </div>

        {/* Refresh & Fullscreen */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setRefreshSeed((s) => s + 1)}
            aria-label="Refresh preview"
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen preview' : 'Fullscreen preview'}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Rendered Viewport Canvas */}
      <div className="flex-1 overflow-auto p-4 md:p-6 flex justify-center items-start bg-[#070709]">
        <div
          key={refreshSeed}
          className={`${frameWidthClass} rounded-xl bg-[#0D0D11] border border-zinc-800/90 overflow-hidden shadow-xl transition-all duration-150`}
        >
          {project.previewVariant === 'ledger' && (
            <div className="p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-zinc-100">
                    {project.name}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    {hasAuditCopy
                      ? 'Real-time operating accounts, approvals & audit trail'
                      : 'Operating accounts & settlement approvals'}
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09090B] border border-zinc-800">
                  {(['USD', 'EUR', 'GBP'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => setCurrency(unit)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                        currency === unit
                          ? 'bg-violet-600/25 text-violet-200'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-lg bg-[#111114] border border-zinc-800/80">
                  <div className="text-xs text-zinc-400">Operating Liquidity</div>
                  <div className="text-lg font-semibold text-zinc-100 mt-1.5 tabular-nums">
                    {balances.operating}
                  </div>
                </div>
                <div className="p-4 rounded-lg bg-[#111114] border border-zinc-800/80">
                  <div className="text-xs text-zinc-400">Treasury Reserve</div>
                  <div className="text-lg font-semibold text-zinc-100 mt-1.5 tabular-nums">
                    {balances.reserve}
                  </div>
                </div>
                <div className="p-4 rounded-lg bg-[#111114] border border-zinc-800/80">
                  <div className="text-xs text-zinc-400">Pending Settlements</div>
                  <div className="text-lg font-semibold text-zinc-100 mt-1.5 tabular-nums">
                    {balances.pending}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-zinc-800 overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#111114] text-zinc-400">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Reference</th>
                      <th className="px-3.5 py-2.5 font-medium">Counterparty</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Amount ({currency})</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80 text-zinc-300">
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-400">TX-9041</td>
                      <td className="px-3.5 py-2.5">AWS Cloud Infrastructure</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">42,180.00</td>
                      <td className="px-3.5 py-2.5 text-right text-emerald-400">Settled</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-400">TX-9042</td>
                      <td className="px-3.5 py-2.5">Stripe Settlement Batch</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">118,400.00</td>
                      <td className="px-3.5 py-2.5 text-right text-emerald-400">Cleared</td>
                    </tr>
                    <tr>
                      <td className="px-3.5 py-2.5 font-mono text-zinc-400">TX-9043</td>
                      <td className="px-3.5 py-2.5">Figma Enterprise Annual</td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">14,800.00</td>
                      <td className="px-3.5 py-2.5 text-right text-amber-400">Pending</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {project.previewVariant === 'commerce' && (
            <div className="p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-zinc-100">
                    Kinetix Field Unit M1
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Machined aluminum desktop DAC & local inference interface
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#09090B] border border-zinc-800">
                  {(['Standard', 'Studio'] as const).map((ed) => (
                    <button
                      key={ed}
                      type="button"
                      onClick={() => setHardwareEdition(ed)}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        hardwareEdition === ed
                          ? 'bg-blue-600/25 text-blue-200'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {ed}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <img
                  src="/src/assets/images/template_commerce_preview_1797253923493.jpg"
                  alt="Kinetix Field Unit M1 hardware"
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover rounded-lg border border-zinc-800"
                />
                <div className="space-y-3">
                  <div className="text-2xl font-display font-bold text-zinc-100 tabular-nums">
                    {hardwareEdition === 'Standard' ? '$649.00' : '$899.00'}
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {hardwareEdition === 'Standard'
                      ? 'Dual USB-C PD, CNC 6061 anodized obsidian chassis, passive thermal fin array.'
                      : 'Includes balanced XLR studio outputs, 32GB local NPU cache, and calibration cert.'}
                  </p>
                  <div className="pt-2 border-t border-zinc-800 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Enclosure</span>
                      <span className="text-zinc-200">CNC 6061 Aluminum</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-zinc-500">Thermal Envelope</span>
                      <span className="text-zinc-200 tabular-nums">18W Passive</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {project.previewVariant === 'telemetry' && (
            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-zinc-100">
                    {project.name}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">Service Latency (p95) & Error Budget</p>
                </div>
                <input
                  type="search"
                  value={endpointFilter}
                  onChange={(e) => setEndpointFilter(e.target.value)}
                  placeholder="Filter route..."
                  className="px-3 py-1.5 text-xs rounded-md bg-[#09090B] border border-zinc-800 text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              <div className="divide-y divide-zinc-800/80 border border-zinc-800 rounded-lg bg-[#111114]">
                {[
                  { route: 'POST /v1/embeddings', p95: '42 ms', errorRate: '0.02%' },
                  { route: 'GET /v1/workspaces', p95: '18 ms', errorRate: '0.00%' },
                  { route: 'POST /v1/deployments', p95: '194 ms', errorRate: '0.08%' },
                ]
                  .filter((r) => r.route.toLowerCase().includes(endpointFilter.toLowerCase()))
                  .map((ep) => (
                    <div
                      key={ep.route}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs font-mono"
                    >
                      <span className="text-zinc-200 truncate">{ep.route}</span>
                      <span className="text-zinc-400 tabular-nums shrink-0">
                        {ep.p95} · {ep.errorRate}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {project.previewVariant === 'custom' && (
            <div className="p-8 space-y-5">
              <div className="border-b border-zinc-800 pb-4">
                <h2 className="font-display text-xl font-semibold text-zinc-100">{project.name}</h2>
                <p className="text-xs text-zinc-400 mt-1">{project.description}</p>
              </div>
              <div className="p-4 rounded-lg bg-[#111114] border border-zinc-800/80 text-xs text-zinc-300 space-y-2">
                <div className="flex justify-between">
                  <span className="text-zinc-500">Runtime Preset</span>
                  <span>{project.framework}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Tracked Files</span>
                  <span className="tabular-nums">{project.files.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">Primary Entry</span>
                  <span className="font-mono">{project.files[0]?.path}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
