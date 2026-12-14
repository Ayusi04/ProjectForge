import { useState, useMemo } from 'react';
import {
  ArrowRight,
  Code2,
  Database,
  ExternalLink,
  Eye,
  Layers,
  Sparkles,
} from 'lucide-react';
import { STARTER_TEMPLATES } from '../data/mockData';
import type { TemplateItem } from '../types';
import { FallbackImage } from '../components/ui/FallbackImage';
import { Modal } from '../components/ui/Modal';

interface TemplatesPageProps {
  onUseTemplate: (template: TemplateItem) => void;
}

const CATEGORIES = ['All', 'Enterprise', 'Commerce', 'Creative', 'AI', 'Marketing'];

export function TemplatesPage({ onUseTemplate }: TemplatesPageProps) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [previewTemplate, setPreviewTemplate] = useState<TemplateItem | null>(null);

  const filteredTemplates = useMemo(() => {
    if (selectedCategory === 'All') return STARTER_TEMPLATES;
    return STARTER_TEMPLATES.filter((tpl) =>
      tpl.category.toLowerCase().includes(selectedCategory.toLowerCase())
    );
  }, [selectedCategory]);

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/25 text-violet-300 text-xs font-medium mb-3">
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>Curated Full-Stack Templates</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50">
            Starter Architecture Templates
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5 max-w-2xl leading-relaxed">
            Jumpstart production apps with ready-to-run React and Next.js repositories, pre-configured
            Tailwind CSS tokens, Postgres schemas, and AI workflow prompts.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#111114] border border-zinc-800/80 overflow-x-auto shrink-0">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredTemplates.map((template) => (
          <div
            key={template.id}
            className="group rounded-xl bg-[#18181B] border border-zinc-800/80 hover:border-zinc-700 transition-all duration-200 overflow-hidden flex flex-col justify-between shadow-xl shadow-black/20 hover:shadow-violet-950/10"
          >
            <div>
              {/* Image Preview with Hover Overlay */}
              <div className="aspect-[4/3] bg-[#09090B] border-b border-zinc-800/80 overflow-hidden relative group/img">
                <FallbackImage
                  src={template.imageUrl}
                  alt={template.name}
                  fallbackTitle={template.name}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover/img:scale-105"
                />

                {/* Framework tag badge on image */}
                <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-medium tracking-wide text-zinc-200 bg-[#09090B]/85 backdrop-blur-md px-2 py-0.5 rounded border border-zinc-700/80 shadow">
                    {template.framework}
                  </span>
                </div>

                {/* Hover overlay preview trigger */}
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover/img:opacity-100 backdrop-blur-[2px] transition-opacity duration-200 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(template)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-lg bg-zinc-900/90 border border-zinc-700 hover:bg-zinc-800 transition-colors shadow-lg"
                  >
                    <Eye className="w-3.5 h-3.5 text-zinc-300" />
                    <span>Quick Specs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseTemplate(template)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg bg-violet-600 hover:bg-violet-500 transition-colors shadow-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Use Now</span>
                  </button>
                </div>
              </div>

              {/* Template Body */}
              <div className="p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span className="text-violet-400 font-medium">{template.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{template.framework}</span>
                </div>

                <h2 className="font-display text-base font-semibold text-zinc-100 group-hover:text-violet-300 transition-colors">
                  {template.name}
                </h2>

                <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
                  {template.description}
                </p>
              </div>
            </div>

            {/* Template Card Footer */}
            <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-[#141417] flex items-center justify-between gap-3 text-xs">
              <span className="text-[11px] text-zinc-500 font-mono truncate">
                {template.estimatedSetup}
              </span>

              <button
                type="button"
                onClick={() => onUseTemplate(template)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0 shadow-md shadow-violet-900/20 active:scale-95"
              >
                <span>Use Template</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Specs / Live Preview Modal */}
      {previewTemplate && (
        <Modal
          open={Boolean(previewTemplate)}
          onClose={() => setPreviewTemplate(null)}
          title={previewTemplate.name}
          subtitle={`${previewTemplate.category} · ${previewTemplate.framework}`}
        >
          <div className="space-y-4">
            <div className="aspect-[16/9] rounded-xl overflow-hidden border border-zinc-800 bg-[#09090B]">
              <FallbackImage
                src={previewTemplate.imageUrl}
                alt={previewTemplate.name}
                fallbackTitle={previewTemplate.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#09090B] border border-zinc-800/80 space-y-2 text-xs">
              <div className="font-medium text-zinc-200">Included Workspace Components:</div>
              <ul className="space-y-1.5 text-zinc-400">
                <li className="flex items-center gap-2">
                  <Code2 className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>Production TypeScript components with modular layouts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Postgres SQL schema, migrations, and seed scripts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span>Configured Tailwind CSS design tokens and custom variables</span>
                </li>
              </ul>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              {previewTemplate.description}
            </p>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-mono text-zinc-500">
                {previewTemplate.estimatedSetup}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="px-3.5 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-zinc-800 hover:bg-zinc-900"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const chosen = previewTemplate;
                    setPreviewTemplate(null);
                    onUseTemplate(chosen);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 shadow-md shadow-violet-900/30"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Create Workspace from Template</span>
                </button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
