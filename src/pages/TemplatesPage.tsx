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
    <div className="max-w-6xl mx-auto space-y-8 relative z-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[rgba(255,32,32,0.12)] border border-[rgba(255,50,50,0.3)] text-[#FF4D4D] text-xs font-semibold mb-3 shadow-[0_0_12px_rgba(255,32,32,0.2)]">
            <Sparkles className="w-3.5 h-3.5 text-[#FF2020]" />
            <span>Curated Full-Stack Templates</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Starter Architecture Templates
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1.5 max-w-2xl leading-relaxed">
            Jumpstart production apps with ready-to-run React and Next.js repositories, pre-configured
            Tailwind CSS tokens, Postgres schemas, and AI workflow prompts.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101010] border border-[rgba(255,50,50,0.15)] overflow-x-auto shrink-0">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[rgba(255,32,32,0.2)] border border-[rgba(255,50,50,0.4)] text-white shadow-sm'
                  : 'text-[#A1A1AA] hover:text-white'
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
            className="group rounded-xl bg-[#171313] border border-[rgba(255,50,50,0.15)] hover:border-[rgba(255,32,32,0.45)] transition-all duration-300 overflow-hidden flex flex-col justify-between shadow-xl shadow-black/30 hover:shadow-[0_0_30px_rgba(255,32,32,0.18)] hover:-translate-y-0.5"
          >
            <div>
              {/* Image Preview with Hover Overlay */}
              <div className="aspect-[4/3] bg-[#080808] border-b border-[rgba(255,50,50,0.15)] overflow-hidden relative group/img">
                <FallbackImage
                  src={template.imageUrl}
                  alt={template.name}
                  fallbackTitle={template.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-105"
                />

                {/* Framework tag badge on image */}
                <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-medium tracking-wide text-zinc-200 bg-[#080808]/85 backdrop-blur-md px-2 py-0.5 rounded border border-[rgba(255,50,50,0.3)] shadow">
                    {template.framework}
                  </span>
                </div>

                {/* Hover overlay preview trigger */}
                <div className="absolute inset-0 bg-black/70 opacity-0 group-hover/img:opacity-100 backdrop-blur-[2px] transition-opacity duration-200 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(template)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-lg bg-[#101010]/95 border border-[rgba(255,50,50,0.3)] hover:bg-[#171313] transition-colors shadow-lg"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#FF4D4D]" />
                    <span>Quick Specs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseTemplate(template)}
                    className="btn-red-gradient inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg shadow-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Use Now</span>
                  </button>
                </div>
              </div>

              {/* Template Body */}
              <div className="p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                  <span className="text-[#FF4D4D] font-semibold">{template.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{template.framework}</span>
                </div>

                <h2 className="font-display text-base font-bold text-white group-hover:text-[#FF4D4D] transition-colors">
                  {template.name}
                </h2>

                <p className="text-xs text-[#A1A1AA] leading-relaxed line-clamp-3">
                  {template.description}
                </p>
              </div>
            </div>

            {/* Template Card Footer */}
            <div className="px-5 py-3.5 border-t border-[rgba(255,50,50,0.15)] bg-[#120E0E] flex items-center justify-between gap-3 text-xs">
              <span className="text-[11px] text-[#A1A1AA] font-mono truncate">
                {template.estimatedSetup}
              </span>

              <button
                type="button"
                onClick={() => onUseTemplate(template)}
                className="btn-red-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 active:scale-95"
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
            <div className="aspect-[16/9] rounded-xl overflow-hidden border border-[rgba(255,50,50,0.25)] bg-[#080808]">
              <FallbackImage
                src={previewTemplate.imageUrl}
                alt={previewTemplate.name}
                fallbackTitle={previewTemplate.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#101010] border border-[rgba(255,50,50,0.2)] space-y-2 text-xs">
              <div className="font-semibold text-white">Included Workspace Components:</div>
              <ul className="space-y-1.5 text-[#A1A1AA]">
                <li className="flex items-center gap-2">
                  <Code2 className="w-3.5 h-3.5 text-[#FF2020] shrink-0" />
                  <span>Production TypeScript components with modular layouts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Postgres SQL schema, migrations, and seed scripts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#FF4D4D] shrink-0" />
                  <span>Configured Tailwind CSS design tokens and custom variables</span>
                </li>
              </ul>
            </div>

            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {previewTemplate.description}
            </p>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-mono text-[#A1A1AA]">
                {previewTemplate.estimatedSetup}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="px-3.5 py-2 text-xs font-medium text-zinc-300 rounded-lg border border-[rgba(255,50,50,0.25)] bg-[#101010] hover:bg-[#171313]"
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
                  className="btn-red-gradient inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg"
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
