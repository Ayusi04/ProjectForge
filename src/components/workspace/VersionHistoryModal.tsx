import { useState, type FormEvent } from 'react';
import { History, Plus, RotateCcw } from 'lucide-react';
import type { ProjectVersion } from '../../types';
import { Modal } from '../ui/Modal';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  versions: ProjectVersion[];
  onSaveSnapshot: (label: string) => Promise<{ ok: boolean; error?: string } | void> | void;
  onRestoreVersion: (versionId: string) => Promise<{ ok: boolean; error?: string } | void> | void;
}

export function VersionHistoryModal({
  open,
  onClose,
  versions,
  onSaveSnapshot,
  onRestoreVersion,
}: VersionHistoryModalProps) {
  const [label, setLabel] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    setActionError(null);
    setBusyAction('save');
    try {
      const res = await onSaveSnapshot(label);
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setActionError(res.error || 'Failed to save snapshot.');
        return;
      }
      setLabel('');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestore = async (verId: string) => {
    if (busyAction) return;
    setActionError(null);
    setBusyAction(verId);
    try {
      const res = await onRestoreVersion(verId);
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        setActionError(res.error || 'Failed to restore snapshot.');
        return;
      }
      onClose();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Project Version History"
      subtitle="Inspect saved workspace snapshots, see modified files, or restore an earlier checkpoint."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <form onSubmit={(e) => void handleSave(e)} className="flex items-center gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Checkpoint label (e.g. Before auth refactor)"
            className="flex-1 px-3.5 py-2 text-xs rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:border-[#8257FF]"
          />
          <button
            type="submit"
            disabled={busyAction !== null}
            className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-xl whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busyAction === 'save' ? 'Saving...' : 'Save Snapshot'}</span>
          </button>
        </form>

        {actionError && (
          <div className="p-3 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#EDE9FE]">
            {actionError}
          </div>
        )}

        <div className="max-h-96 overflow-y-auto divide-y divide-white/[0.06] border border-white/[0.08] rounded-xl bg-[#080817]">
          {versions.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#B6A8D9]">
              No snapshots recorded yet. Save a snapshot or apply AI edits to create one.
            </div>
          ) : (
            versions.map((ver, idx) => (
              <div
                key={ver.id}
                className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <History className="w-3.5 h-3.5 text-[#8257FF] shrink-0" aria-hidden="true" />
                    <span className="font-medium text-white">{ver.label}</span>
                    {idx === 0 && (
                      <span className="text-[10px] font-semibold text-[#42B9FF]">Latest</span>
                    )}
                    <span className="text-[#B6A8D9]/75">{ver.createdAt}</span>
                  </div>
                  <p className="text-xs text-[#B6A8D9]">{ver.summary}</p>
                  {ver.modifiedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {ver.modifiedFiles.map((file) => (
                        <span
                          key={file}
                          className="text-[10px] font-mono text-[#DDD6FE] bg-[#211638] border border-white/[0.08] rounded-md px-1.5 py-0.5"
                        >
                          {file}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {idx > 0 && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleRestore(ver.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#DDD6FE] bg-[#211638] border border-white/[0.1] hover:border-[#42B9FF]/45 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{busyAction === ver.id ? 'Restoring...' : 'Restore'}</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
