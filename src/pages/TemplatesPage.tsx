import { ArrowRight } from 'lucide-react';
import { STARTER_TEMPLATES } from '../data/mockData';
import type { TemplateItem } from '../types';
import { FallbackImage } from '../components/ui/FallbackImage';

interface TemplatesPageProps {
  onUseTemplate: (template: TemplateItem) => void;
}

export function TemplatesPage({ onUseTemplate }: TemplatesPageProps) {
  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
          Starter Templates
        </h1>
        <p className="text-sm text-zinc-400 mt-1.5 max-w-2xl">
          Launch an application workspace pre-populated with clean TypeScript components, styling
          tokens, and database schema scaffolding.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {STARTER_TEMPLATES.map((template) => (
          <div
            key={template.id}
            className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="aspect-[4/3] bg-[#09090B] border-b border-zinc-800/80 overflow-hidden">
                <FallbackImage
                  src={template.imageUrl}
                  alt={template.name}
                  fallbackTitle={template.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-5">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span>{template.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{template.framework}</span>
                </div>
                <h2 className="font-display text-base font-semibold text-zinc-100 mt-2">
                  {template.name}
                </h2>
                <p className="text-sm text-zinc-400 leading-relaxed mt-2">
                  {template.description}
                </p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-zinc-800/80 flex items-center justify-between gap-3">
              <span className="text-xs text-zinc-500 truncate">{template.estimatedSetup}</span>
              <button
                type="button"
                onClick={() => onUseTemplate(template)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0"
              >
                <span>Use Template</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
