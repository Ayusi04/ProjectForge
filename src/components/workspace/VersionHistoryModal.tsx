import { useState, type FormEvent } from 'react';
import { History, Plus, RotateCcw } from 'lucide-react';
import type { ProjectVersion } from '../../types';
import { Modal } from '../ui/Modal';

interface VersionHistoryModalProps {
  open: boolean;
  onClose: () => void;
  versions: ProjectVersion[];
  onSaveSnapshot: (label: string) => void;
  onRestoreVersion: (versionId: string) => void;
}

export function VersionHistoryModal({
  open,
  onClose,
  versions,
  onSaveSnapshot,
  onRestoreVersion,
}: VersionHistoryModalProps) {
  const [label, setLabel] = useState('');

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    onSaveSnapshot(label);
    setLabel('');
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
        <form onSubmit={handleSave} className="flex items-center gap-2">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Checkpoint label (e.g. Before auth refactor)"
            className="flex-1 px-3.5 py-2 text-xs rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Save Snapshot</span>
          </button>
        </form>

        <div className="max-h-96 overflow-y-auto divide-y divide-zinc-800/80 border border-zinc-800/80 rounded-xl bg-[#09090B]">
          {versions.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No snapshots recorded yet. Save a snapshot or apply AI edits to create one.
            </div>
          ) : (
            versions.map((ver, idx) => (
              <div key={ver.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <History className="w-3.5 h-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                    <span className="font-medium text-zinc-100">{ver.label}</span>
                    {idx === 0 && (
                      <span className="text-[10px] font-medium text-emerald-400">Latest</span>
                    )}
                    <span className="text-zinc-500">{ver.createdAt}</span>
                  </div>
                  <p className="text-xs text-zinc-400">{ver.summary}</p>
                  {ver.modifiedFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {ver.modifiedFiles.map((file) => (
                        <span
                          key={file}
                          className="text-[10px] font-mono text-zinc-300 bg-[#111114] border border-zinc-800 rounded px-1.5 py-0.5"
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
                    onClick={() => {
                      onRestoreVersion(ver.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#111114] border border-zinc-800 hover:border-zinc-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Restore</span>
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
