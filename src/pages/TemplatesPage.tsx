import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Code2,
  Database,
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
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-[#38BDF8] text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span>Curated Full-Stack Templates</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Starter Architecture Templates
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-2xl leading-relaxed">
            Jumpstart production apps with ready-to-run React and Next.js repositories, pre-configured
            Tailwind CSS tokens, Postgres schemas, and AI workflow prompts.
          </p>
        </div>

        {/* Category Filters */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#101525]/85 border border-white/[0.08] overflow-x-auto shrink-0">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-[#8B5CF6]/25 border border-[#8B5CF6]/45 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredTemplates.map((template, idx) => (
          <motion.div
            key={template.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: idx * 0.04 }}
            whileHover={{ y: -4 }}
            className="card-glass-purple group rounded-2xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="aspect-[4/3] bg-[#080B14] border-b border-white/[0.08] overflow-hidden relative group/img">
                <FallbackImage
                  src={template.imageUrl}
                  alt={template.name}
                  fallbackTitle={template.name}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover/img:scale-105"
                />

                <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5">
                  <span className="font-mono text-[10px] font-medium tracking-wide text-slate-200 bg-[#080B14]/85 backdrop-blur-md px-2.5 py-0.5 rounded-md border border-[#8B5CF6]/30 shadow">
                    {template.framework}
                  </span>
                </div>

                <div className="absolute inset-0 bg-[#080B14]/75 opacity-0 group-hover/img:opacity-100 backdrop-blur-[2px] transition-opacity duration-200 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewTemplate(template)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-xl bg-[#101525] border border-white/[0.15] hover:border-[#38BDF8]/50 transition-colors shadow-lg"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Quick Specs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUseTemplate(template)}
                    className="btn-purple-gradient inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl shadow-lg"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Use Now</span>
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="text-[#38BDF8] font-semibold">{template.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{template.framework}</span>
                </div>

                <h2 className="font-display text-base font-bold text-white group-hover:text-[#38BDF8] transition-colors">
                  {template.name}
                </h2>

                <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                  {template.description}
                </p>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#080B14]/55 flex items-center justify-between gap-3 text-xs">
              <span className="text-[11px] text-slate-400 font-mono truncate">
                {template.estimatedSetup}
              </span>

              <button
                type="button"
                onClick={() => onUseTemplate(template)}
                className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
              >
                <span>Use Template</span>
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        ))}
      </div>

      {/* Quick Specs Modal */}
      {previewTemplate && (
        <Modal
          open={Boolean(previewTemplate)}
          onClose={() => setPreviewTemplate(null)}
          title={previewTemplate.name}
          subtitle={`${previewTemplate.category} · ${previewTemplate.framework}`}
        >
          <div className="space-y-4">
            <div className="aspect-[16/9] rounded-xl overflow-hidden border border-white/[0.1] bg-[#080B14]">
              <FallbackImage
                src={previewTemplate.imageUrl}
                alt={previewTemplate.name}
                fallbackTitle={previewTemplate.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#080B14] border border-white/[0.08] space-y-2 text-xs">
              <div className="font-semibold text-white">Included Workspace Components:</div>
              <ul className="space-y-1.5 text-slate-400">
                <li className="flex items-center gap-2">
                  <Code2 className="w-3.5 h-3.5 text-[#8B5CF6] shrink-0" />
                  <span>Production TypeScript components with modular layouts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Postgres SQL schema, migrations, and seed scripts</span>
                </li>
                <li className="flex items-center gap-2">
                  <Layers className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  <span>Configured Tailwind CSS design tokens and custom variables</span>
                </li>
              </ul>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              {previewTemplate.description}
            </p>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-mono text-slate-400">
                {previewTemplate.estimatedSetup}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-300 rounded-xl border border-white/[0.1] bg-[#080B14] hover:bg-white/[0.05]"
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
                  className="btn-purple-gradient inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl"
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
