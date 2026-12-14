import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileCode, Folder, FolderOpen } from 'lucide-react';
import type { ProjectFile } from '../../types';

interface RightCodePanelProps {
  files: ProjectFile[];
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onChangeFileContent: (path: string, content: string) => void;
}

export function RightCodePanel({
  files,
  selectedFilePath,
  onSelectFile,
  onChangeFileContent,
}: RightCodePanelProps) {
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});

  const groupedByFolder = useMemo(() => {
    const groups: Record<string, ProjectFile[]> = {};
    for (const file of files) {
      if (!groups[file.folder]) groups[file.folder] = [];
      groups[file.folder].push(file);
    }
    return Object.entries(groups);
  }, [files]);

  const activeFile = files.find((f) => f.path === selectedFilePath) ?? files[0];
  const lineCount = activeFile ? activeFile.content.split('\n').length : 0;

  const toggleFolder = (folder: string) => {
    setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }));
  };

  return (
    <section
      aria-label="Code explorer and editor"
      className="flex flex-col h-full bg-[#0C0C0F] border-l border-zinc-800/80 min-h-0"
    >
      {/* File Explorer */}
      <div className="border-b border-zinc-800/80 max-h-56 overflow-y-auto shrink-0">
        <div className="px-3.5 py-2.5 border-b border-zinc-800/80 flex items-center justify-between text-xs font-medium text-zinc-300">
          <span>Explorer</span>
          <span className="text-[11px] text-zinc-500 tabular-nums">{files.length} files</span>
        </div>

        <div className="p-2 space-y-1">
          {groupedByFolder.map(([folder, folderFiles]) => {
            const isCollapsed = !!collapsedFolders[folder];
            return (
              <div key={folder}>
                <button
                  type="button"
                  onClick={() => toggleFolder(folder)}
                  className="w-full flex items-center gap-1.5 px-2 py-1 text-xs text-zinc-400 hover:text-zinc-200 rounded transition-colors"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {isCollapsed ? (
                    <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5 text-violet-400/80 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-mono text-[11px] truncate">{folder}</span>
                </button>

                {!isCollapsed && (
                  <div className="pl-4 mt-0.5 space-y-0.5">
                    {folderFiles.map((file) => {
                      const isActive = activeFile?.path === file.path;
                      return (
                        <button
                          key={file.id}
                          type="button"
                          onClick={() => onSelectFile(file.path)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded transition-colors ${
                            isActive
                              ? 'bg-zinc-800/90 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <FileCode className="w-3.5 h-3.5 text-blue-400/80 shrink-0" aria-hidden="true" />
                            <span className="font-mono text-[11px] truncate">{file.name}</span>
                          </span>
                          {file.modified && (
                            <span
                              title="Modified unsaved buffer"
                              className="text-[10px] font-medium text-amber-400 shrink-0"
                            >
                              M
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Code Editor Header */}
      {activeFile && (
        <>
          <div className="px-3.5 py-2 border-b border-zinc-800/80 bg-[#09090B] flex items-center justify-between gap-2 shrink-0">
            <span className="font-mono text-xs text-zinc-300 truncate">{activeFile.path}</span>
            <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap shrink-0">
              {activeFile.language.toUpperCase()} · {lineCount} lines
            </span>
          </div>

          {/* Code Buffer */}
          <div className="flex-1 flex min-h-0 bg-[#09090B] overflow-hidden">
            <div
              aria-hidden="true"
              className="py-3 px-2.5 text-right font-mono text-[11px] leading-6 text-zinc-600 select-none border-r border-zinc-800/60 bg-[#0B0B0E] overflow-hidden shrink-0 tabular-nums"
            >
              {Array.from({ length: Math.max(lineCount, 12) }).map((_, idx) => (
                <div key={idx}>{idx + 1}</div>
              ))}
            </div>

            <textarea
              aria-label={`Code editor for ${activeFile.path}`}
              value={activeFile.content}
              onChange={(e) => onChangeFileContent(activeFile.path, e.target.value)}
              spellCheck={false}
              className="flex-1 p-3 bg-transparent font-mono text-xs leading-6 text-zinc-200 focus:outline-none resize-none overflow-auto whitespace-pre"
            />
          </div>
        </>
      )}
    </section>
  );
}
