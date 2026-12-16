import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, HardDriveUpload, Loader2, Trash2, X } from 'lucide-react';
import type { LocalMigrationCandidate, Project, ProjectFramework } from '../../types';
import { Modal } from './Modal';

const FRAMEWORKS: ProjectFramework[] = [
  'React + Vite',
  'Vite',
  'Next.js App',
  'Node.js',
  'Full-Stack API',
  'Analytics UI',
];

interface RenameProjectModalProps {
  project: Project | null;
  onClose: () => void;
  onSave: (
    projectId: string,
    patch: { name: string; description: string; framework: ProjectFramework }
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function RenameProjectModal({ project, onClose, onSave }: RenameProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [framework, setFramework] = useState<ProjectFramework>('React + Vite');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setDescription(project.description);
    setFramework(project.framework);
    setError(null);
  }, [project]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!project) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Project name cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await onSave(project.id, {
        name: trimmed,
        description: description.trim(),
        framework,
      });
      if (!res.ok) {
        setError(res.error || 'Failed to update project.');
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Rename & Edit Project"
      subtitle="Changes are saved directly to your workspace database."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label htmlFor="rename-proj-name" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
            Project Name
          </label>
          <input
            id="rename-proj-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
          />
        </div>

        <div>
          <label htmlFor="rename-proj-fw" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
            Framework
          </label>
          <select
            id="rename-proj-fw"
            value={framework}
            onChange={(e) => setFramework(e.target.value as ProjectFramework)}
            className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF]"
          >
            {FRAMEWORKS.map((fw) => (
              <option key={fw} value={fw}>
                {fw}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="rename-proj-desc" className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
            Description
          </label>
          <textarea
            id="rename-proj-desc"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white focus:outline-none focus:border-[#8257FF] resize-none"
          />
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/40 text-xs text-[#DDD6FE]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/[0.08] hover:bg-white/[0.05]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="btn-purple-gradient px-4 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface DeleteProjectModalProps {
  project: Project | null;
  onClose: () => void;
  onConfirmDelete: (projectId: string) => Promise<{ ok: boolean; error?: string }>;
}

export function DeleteProjectModal({
  project,
  onClose,
  onConfirmDelete,
}: DeleteProjectModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [project]);

  const handleDelete = async () => {
    if (!project) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await onConfirmDelete(project.id);
      if (!res.ok) {
        setError(res.error || 'Failed to delete project.');
        return;
      }
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={Boolean(project)}
      onClose={onClose}
      title="Delete Project"
      subtitle="This permanently removes the project, its source files, version snapshots, and settings."
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/30 text-xs text-slate-200 flex items-start gap-3">
          <Trash2 className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" />
          <div>
            Are you sure you want to delete{' '}
            <span className="font-semibold text-white">{project?.name}</span> ({project?.files.length ?? 0}{' '}
            files)? This action cannot be undone.
          </div>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/40 text-xs text-[#DDD6FE]">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/[0.08] hover:bg-white/[0.05]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleDelete()}
            className="px-4 py-2 text-xs font-semibold text-white rounded-xl bg-[#8257FF]/28 border border-[#C4B5FD]/45 hover:bg-[#8257FF]/45 transition-colors disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

interface LocalMigrationBannerProps {
  candidates: LocalMigrationCandidate[];
  isImporting: boolean;
  importResult: { importedCount: number; skippedCount: number; error?: string } | null;
  dismissed?: boolean;
  onImport: (localIds?: string[]) => Promise<unknown>;
  onDismiss?: () => void;
}

export function LocalMigrationBanner({
  candidates,
  isImporting,
  importResult,
  dismissed = false,
  onImport,
  onDismiss,
}: LocalMigrationBannerProps) {
  const unimported = candidates.filter((c) => !c.alreadyImported);
  if (dismissed || (unimported.length === 0 && !importResult)) return null;

  return (
    <div className="p-4 rounded-2xl bg-[#17102B]/90 border border-[#42B9FF]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[#42B9FF]/15 border border-[#42B9FF]/35 flex items-center justify-center shrink-0 text-[#42B9FF]">
          {importResult && unimported.length === 0 ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <HardDriveUpload className="w-4 h-4" />
          )}
        </div>
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-semibold text-white">
            {unimported.length > 0
              ? `Found ${unimported.length} local browser project${unimported.length === 1 ? '' : 's'} ready to import`
              : 'Local workspace projects synced to your account'}
          </div>
          <p className="text-[11px] text-[#B6A8D9] leading-relaxed">
            {importResult?.error
              ? importResult.error
              : importResult
                ? `Imported ${importResult.importedCount} project(s), skipped ${importResult.skippedCount} duplicate(s). Browser backup preserved.`
                : 'Import your existing localStorage files, folders, and snapshots into your Supabase account without overwriting local backups.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {unimported.length > 0 && (
          <button
            type="button"
            disabled={isImporting}
            onClick={() => void onImport(unimported.map((u) => u.localId))}
            className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-xl disabled:opacity-50 whitespace-nowrap"
          >
            {isImporting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isImporting ? 'Importing...' : `Import (${unimported.length})`}</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss local import notice"
            className="p-2 rounded-xl text-[#B6A8D9] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
