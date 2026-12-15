import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  FileCode,
  Loader2,
} from 'lucide-react';
import type { GitDiffItem } from '../../types';
import { Modal } from '../ui/Modal';

interface GitSyncReviewModalProps {
  open: boolean;
  mode: 'push' | 'pull';
  repoFullName: string;
  branch: string;
  diffs: GitDiffItem[];
  defaultCommitMessage?: string;
  isSubmitting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirmPush?: (params: {
    commitMessage: string;
    resolvedDiffs: GitDiffItem[];
    approvedDestructive: boolean;
  }) => Promise<void>;
  onConfirmPull?: (resolvedDiffs: GitDiffItem[]) => Promise<void>;
}

export function GitSyncReviewModal({
  open,
  mode,
  repoFullName,
  branch,
  diffs,
  defaultCommitMessage = '',
  isSubmitting,
  error,
  onClose,
  onConfirmPush,
  onConfirmPull,
}: GitSyncReviewModalProps) {
  const [commitMessage, setCommitMessage] = useState(
    defaultCommitMessage || 'chore(workspace): sync ProjectForge changes'
  );
  const [selectedPath, setSelectedPath] = useState<string>(diffs[0]?.path ?? '');
  const [resolutions, setResolutions] = useState<Record<string, 'local' | 'remote'>>({});
  const [approvedDestructive, setApprovedDestructive] = useState(false);

  useEffect(() => {
    if (open) {
      setCommitMessage(defaultCommitMessage || 'chore(workspace): sync ProjectForge changes');
      setSelectedPath(diffs[0]?.path ?? '');
      setResolutions({});
      setApprovedDestructive(false);
    }
  }, [open, defaultCommitMessage, diffs]);

  const resolvedDiffs = diffs.map((d) => ({
    ...d,
    resolution:
      d.status === 'conflict'
        ? resolutions[d.path]
        : mode === 'push'
          ? ('local' as const)
          : ('remote' as const),
  }));

  const unresolvedConflicts = resolvedDiffs.filter(
    (d) => d.status === 'conflict' && !d.resolution
  );
  const destructiveItems =
    mode === 'push'
      ? resolvedDiffs.filter((d) => d.status === 'deleted')
      : resolvedDiffs.filter((d) => d.status === 'added');

  const activeItem =
    resolvedDiffs.find((d) => d.path === selectedPath) ?? resolvedDiffs[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (unresolvedConflicts.length > 0) return;
    if (destructiveItems.length > 0 && !approvedDestructive) return;

    if (mode === 'push' && onConfirmPush) {
      await onConfirmPush({
        commitMessage: commitMessage.trim() || 'chore(workspace): update project files',
        resolvedDiffs,
        approvedDestructive,
      });
    } else if (mode === 'pull' && onConfirmPull) {
      await onConfirmPull(resolvedDiffs);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === 'push' ? `Review & Push to ${repoFullName}` : `Review Remote Pull from ${repoFullName}`}
      subtitle={`Branch: ${branch} · ${diffs.length} changed file(s)`}
      maxWidthClass="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === 'push' && (
          <div>
            <label htmlFor="sync-commit-msg" className="block text-xs font-medium text-slate-300 mb-1.5">
              Commit Message
            </label>
            <input
              id="sync-commit-msg"
              type="text"
              required
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="feat: add user profile page"
              className="w-full px-3.5 py-2 text-xs rounded-xl bg-[#080B14] border border-white/10 text-white focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
        )}

        {diffs.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#080B14] border border-white/10 text-center text-xs text-slate-400">
            Workspace matches remote branch <span className="font-mono text-white">{branch}</span>. No file differences detected.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 h-72">
            {/* Changed Files List */}
            <div className="md:col-span-5 rounded-xl bg-[#080B14] border border-white/10 overflow-y-auto divide-y divide-white/10">
              {resolvedDiffs.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => setSelectedPath(item.path)}
                  className={`w-full text-left px-3 py-2.5 text-xs flex items-center justify-between gap-2 transition-colors ${
                    activeItem?.path === item.path
                      ? 'bg-[#8B5CF6]/15 text-white'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <span className="font-mono text-slate-200 truncate flex items-center gap-1.5 min-w-0">
                    <FileCode className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.path}</span>
                  </span>
                  <span
                    className={`text-[10px] font-mono uppercase shrink-0 ${
                      item.status === 'conflict'
                        ? item.resolution
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                        : item.status === 'deleted'
                          ? 'text-rose-400'
                          : item.status === 'added'
                            ? 'text-emerald-400'
                            : 'text-[#8B5CF6]'
                    }`}
                  >
                    {item.status === 'conflict' && item.resolution
                      ? `resolved:${item.resolution}`
                      : item.status}
                  </span>
                </button>
              ))}
            </div>

            {/* Diff & Conflict Inspector */}
            <div className="md:col-span-7 rounded-xl bg-[#080B14] border border-white/10 flex flex-col overflow-hidden">
              {activeItem && (
                <>
                  <div className="px-3 py-2 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-300 truncate">{activeItem.path}</span>
                    {activeItem.status === 'conflict' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setResolutions((p) => ({ ...p, [activeItem.path]: 'local' }))
                          }
                          className={`px-2 py-0.5 rounded-lg border text-[11px] transition-colors ${
                            activeItem.resolution === 'local'
                              ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white'
                              : 'border-white/15 text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          Keep Local
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setResolutions((p) => ({ ...p, [activeItem.path]: 'remote' }))
                          }
                          className={`px-2 py-0.5 rounded-lg border text-[11px] transition-colors ${
                            activeItem.resolution === 'remote'
                              ? 'bg-[#38BDF8] border-[#38BDF8] text-[#080B14] font-medium'
                              : 'border-white/15 text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          Accept Remote
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="space-y-1">
                      <div className="text-slate-500">Local (ProjectForge)</div>
                      <pre className="p-2 rounded-lg bg-[#101525] border border-white/10 text-slate-300 overflow-x-auto max-h-48">
                        <code>{activeItem.localContent ?? '// Not present locally'}</code>
                      </pre>
                    </div>
                    <div className="space-y-1">
                      <div className="text-slate-500">Remote ({branch})</div>
                      <pre className="p-2 rounded-lg bg-[#101525] border border-white/10 text-slate-300 overflow-x-auto max-h-48">
                        <code>{activeItem.remoteContent ?? '// Not present on remote'}</code>
                      </pre>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {unresolvedConflicts.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              Resolve {unresolvedConflicts.length} merge conflict(s) by choosing Keep Local or Accept
              Remote before continuing.
            </span>
          </div>
        )}

        {destructiveItems.length > 0 && (
          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 cursor-pointer">
            <input
              type="checkbox"
              checked={approvedDestructive}
              onChange={(e) => setApprovedDestructive(e.target.checked)}
              className="mt-0.5 accent-rose-500"
            />
            <span>
              <strong>Destructive change approval required:</strong>{' '}
              {mode === 'push'
                ? `${destructiveItems.length} remote file(s) not present locally will be deleted from branch "${branch}".`
                : `${destructiveItems.length} local-only file(s) will be removed when applying remote branch "${branch}".`}{' '}
              Check to explicitly confirm.
            </span>
          </label>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-300 rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={
              isSubmitting ||
              diffs.length === 0 ||
              unresolvedConflicts.length > 0 ||
              (destructiveItems.length > 0 && !approvedDestructive)
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-40"
          >
            {isSubmitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : mode === 'push' ? (
              <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isSubmitting
                ? mode === 'push'
                  ? 'Pushing Commit...'
                  : 'Applying Pull...'
                : mode === 'push'
                  ? 'Approve & Push to GitHub'
                  : 'Apply Pulled Changes'}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
