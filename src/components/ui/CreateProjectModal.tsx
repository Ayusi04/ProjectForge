import { useEffect, useState, type FormEvent } from 'react';
import type { ProjectFramework } from '../../types';
import { Modal } from './Modal';

export interface CreateProjectModalResult {
  error?: string;
  code?: string;
}

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    description: string;
    framework: ProjectFramework;
  }) => Promise<CreateProjectModalResult | string | void> | CreateProjectModalResult | string | void;
  onUpgradePlan?: () => void;
}

const FRAMEWORKS: ProjectFramework[] = [
  'React + Vite',
  'Vite',
  'Next.js App',
  'Node.js',
  'Full-Stack API',
  'Analytics UI',
];

export function CreateProjectModal({
  open,
  onClose,
  onCreate,
  onUpgradePlan,
}: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [framework, setFramework] = useState<ProjectFramework>('React + Vite');
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setError('');
      setErrorCode(undefined);
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a project name to initialize the workspace.');
      setErrorCode('INVALID_PROJECT_NAME');
      return;
    }
    setSubmitting(true);
    setError('');
    setErrorCode(undefined);
    const result = await onCreate({ name: name.trim(), description: description.trim(), framework });
    setSubmitting(false);
    if (typeof result === 'string' && result) {
      setError(result);
      setErrorCode(undefined);
      return;
    }
    if (result && typeof result === 'object' && result.error) {
      setError(result.error);
      setErrorCode(result.code);
      return;
    }
    setName('');
    setDescription('');
    setFramework('React + Vite');
    setError('');
    setErrorCode(undefined);
    onClose();
  };

  const isQuotaError = errorCode === 'PROJECT_LIMIT_EXCEEDED';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create New Project"
      subtitle="Initialize a workspace with file explorer, preview runtime, and schema scaffolding."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="project-name" className="block text-xs font-medium text-[#DCD4F5] mb-1.5">
            Project Name
          </label>
          <input
            id="project-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) {
                setError('');
                setErrorCode(undefined);
              }
            }}
            placeholder="e.g. Atlas Billing Portal"
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-[#8257FF]/25 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#42B9FF] focus:ring-1 focus:ring-[#42B9FF]"
          />
          {error && (
            <div className="mt-2 p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#8257FF]/40 text-xs text-[#DDD6FE] flex items-center justify-between gap-2">
              <span>{error}</span>
              {onUpgradePlan && isQuotaError && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onUpgradePlan();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#080817] border border-[#42B9FF]/40 text-[#42B9FF] hover:text-white shrink-0"
                >
                  Upgrade
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="project-framework" className="block text-xs font-medium text-[#DCD4F5] mb-1.5">
            Runtime Preset
          </label>
          <select
            id="project-framework"
            value={framework}
            onChange={(e) => setFramework(e.target.value as ProjectFramework)}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-[#8257FF]/25 text-white focus:outline-none focus:border-[#42B9FF] focus:ring-1 focus:ring-[#42B9FF]"
          >
            {FRAMEWORKS.map((fw) => (
              <option key={fw} value={fw}>
                {fw}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="project-desc" className="block text-xs font-medium text-[#DCD4F5] mb-1.5">
            Initial Prompt or Brief
          </label>
          <textarea
            id="project-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the application layout, key data models, and workflows..."
            className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-[#8257FF]/25 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#42B9FF] focus:ring-1 focus:ring-[#42B9FF] resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-[#B6A8D9] hover:text-white rounded-xl border border-[#8257FF]/20 hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-semibold text-white rounded-xl btn-purple-gradient disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting ? 'Creating Project...' : 'Open in AI Builder'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
