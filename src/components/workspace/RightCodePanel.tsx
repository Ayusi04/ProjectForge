import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileCode,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { buildNestedFolderTree, type FileTreeNode } from '../../services/fileService';
import type { FileLanguage, ProjectFile } from '../../types';

interface RightCodePanelProps {
  files: ProjectFile[];
  folders: string[];
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
  onChangeFileContent: (path: string, content: string) => void;
  onSaveFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onCreateFolder: (folderPath: string) => void;
  onRenameFile: (oldPath: string, newPath: string) => void;
  onDeleteFile: (path: string) => void;
}

function mapLanguageToMonaco(lang: FileLanguage): string {
  if (lang === 'tsx' || lang === 'typescript') return 'typescript';
  if (lang === 'javascript') return 'javascript';
  if (lang === 'css') return 'css';
  if (lang === 'json') return 'json';
  if (lang === 'sql') return 'sql';
  if (lang === 'markdown') return 'markdown';
  if (lang === 'html') return 'html';
  return 'plaintext';
}

export function RightCodePanel({
  files,
  folders,
  selectedFilePath,
  onSelectFile,
  onChangeFileContent,
  onSaveFile,
  onCreateFile,
  onCreateFolder,
  onRenameFile,
  onDeleteFile,
}: RightCodePanelProps) {
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    selectedFilePath ? [selectedFilePath] : files[0] ? [files[0].path] : []
  );
  const [createMode, setCreateMode] = useState<'file' | 'folder' | null>(null);
  const [newPathInput, setNewPathInput] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const treeNodes = useMemo(
    () => buildNestedFolderTree(files, folders),
    [files, folders]
  );

  useEffect(() => {
    setOpenTabs((prev) => {
      const validPaths = new Set(files.map((f) => f.path));
      const filtered = prev.filter((p) => validPaths.has(p));
      if (selectedFilePath && validPaths.has(selectedFilePath) && !filtered.includes(selectedFilePath)) {
        return [...filtered, selectedFilePath];
      }
      if (filtered.length === 0 && files[0]) {
        return [files[0].path];
      }
      return filtered;
    });
  }, [files, selectedFilePath]);

  const activeFile = files.find((f) => f.path === selectedFilePath) ?? files[0];

  const handleOpenFile = (path: string) => {
    onSelectFile(path);
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const handleCloseTab = (path: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path);
      if (selectedFilePath === path) {
        const fallback = next[next.length - 1] ?? files.find((f) => f.path !== path)?.path ?? '';
        if (fallback) onSelectFile(fallback);
      }
      return next;
    });
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = newPathInput.trim();
    if (!clean) return;
    if (createMode === 'file') {
      onCreateFile(clean);
      handleOpenFile(clean.replace(/^\/+/, ''));
    } else if (createMode === 'folder') {
      onCreateFolder(clean);
    }
    setNewPathInput('');
    setCreateMode(null);
  };

  const handleRenameSubmit = (e: FormEvent, oldPath: string) => {
    e.preventDefault();
    const clean = renameValue.trim();
    if (clean && clean !== oldPath) {
      onRenameFile(oldPath, clean);
      setOpenTabs((prev) => prev.map((t) => (t === oldPath ? clean : t)));
      onSelectFile(clean);
    }
    setRenamingPath(null);
    setRenameValue('');
  };

  const handleEditorMount: OnMount = (editor, monaco) => {
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      target: monaco.languages.typescript.ScriptTarget.ES2022,
      allowNonTsExtensions: true,
      moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
      noEmit: true,
    });
    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      if (activeFile) onSaveFile(activeFile.path);
    });
  };

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const isCollapsed = !!collapsedFolders[node.path];
        return (
          <div key={`folder:${node.path}`}>
            <button
              type="button"
              onClick={() =>
                setCollapsedFolders((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
              }
              style={{ paddingLeft: `${depth * 12 + 8}px` }}
              className="w-full flex items-center gap-1.5 py-1 pr-2 text-xs text-zinc-400 hover:text-zinc-200 rounded transition-colors"
            >
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              {isCollapsed ? (
                <Folder className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 text-red-400/90 shrink-0" aria-hidden="true" />
              )}
              <span className="font-mono text-[11px] truncate">{node.name}</span>
            </button>
            {!isCollapsed && node.children && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}
          </div>
        );
      }

      const file = node.file!;
      const isActive = activeFile?.path === file.path;

      if (renamingPath === file.path) {
        return (
          <form
            key={file.path}
            onSubmit={(e) => handleRenameSubmit(e, file.path)}
            style={{ paddingLeft: `${depth * 12 + 12}px` }}
            className="pr-2 py-1 flex items-center gap-1"
          >
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="flex-1 min-w-0 px-2 py-0.5 text-[11px] font-mono rounded bg-[#080808] border border-red-500/60 text-zinc-100 focus:outline-none focus:ring-1 focus:ring-red-500"
            />
            <button type="submit" aria-label="Confirm rename" className="p-0.5 text-emerald-400">
              <Check className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setRenamingPath(null)}
              aria-label="Cancel rename"
              className="p-0.5 text-zinc-400"
            >
              <X className="w-3 h-3" />
            </button>
          </form>
        );
      }

      return (
        <div
          key={file.path}
          style={{ paddingLeft: `${depth * 12 + 12}px` }}
          className={`group flex items-center justify-between gap-1 pr-2 py-1 rounded transition-colors ${
            isActive
              ? 'bg-red-950/40 text-red-100 border-l-2 border-red-500 pl-2'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#171313]'
          }`}
        >
          <button
            type="button"
            onClick={() => handleOpenFile(file.path)}
            className="flex-1 flex items-center gap-1.5 min-w-0 text-left"
          >
            <FileCode className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-red-400' : 'text-zinc-500 group-hover:text-zinc-300'}`} aria-hidden="true" />
            <span className="font-mono text-[11px] truncate">{file.name}</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {file.modified && (
              <span
                title="Unsaved changes"
                className="text-[10px] font-medium text-amber-400 px-1"
              >
                M
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setRenamingPath(file.path);
                setRenameValue(file.path);
              }}
              aria-label={`Rename ${file.name}`}
              title="Rename file"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-zinc-500 hover:text-zinc-200 transition-opacity"
            >
              <Edit3 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteFile(file.path)}
              aria-label={`Delete ${file.name}`}
              title="Delete file"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-zinc-500 hover:text-rose-400 transition-opacity"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      );
    });
  };

  return (
    <section
      aria-label="Code explorer and Monaco editor"
      className="flex flex-col h-full bg-[#101010] border-l border-[rgba(255,50,50,0.15)] min-h-0"
    >
      {/* File Explorer */}
      <div className="border-b border-[rgba(255,50,50,0.15)] max-h-56 overflow-y-auto shrink-0">
        <div className="px-3.5 py-2 border-b border-[rgba(255,50,50,0.12)] bg-[#101010] flex items-center justify-between text-xs font-medium text-zinc-300">
          <span>Explorer ({files.length})</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setCreateMode(createMode === 'file' ? null : 'file');
                setNewPathInput('src/components/');
              }}
              aria-label="New file"
              title="New file"
              className="p-1 text-zinc-400 hover:text-zinc-100 rounded hover:bg-zinc-800/70"
            >
              <FilePlus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateMode(createMode === 'folder' ? null : 'folder');
                setNewPathInput('src/');
              }}
              aria-label="New folder"
              title="New folder"
              className="p-1 text-zinc-400 hover:text-zinc-100 rounded hover:bg-zinc-800/70"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {createMode && (
          <form onSubmit={handleCreateSubmit} className="p-2 border-b border-[rgba(255,50,50,0.15)] bg-[#080808] flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newPathInput}
              onChange={(e) => setNewPathInput(e.target.value)}
              placeholder={createMode === 'file' ? 'src/components/Card.tsx' : 'src/hooks'}
              className="flex-1 min-w-0 px-2.5 py-1 text-[11px] font-mono rounded bg-[#101010] border border-red-500/50 text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-red-500"
            />
            <button
              type="submit"
              className="btn-red-gradient px-2.5 py-1 text-[11px] font-medium text-white rounded shadow-sm"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setCreateMode(null)}
              className="p-1 text-zinc-400 hover:text-zinc-200"
              aria-label="Cancel"
            >
              <X className="w-3 h-3" />
            </button>
          </form>
        )}

        <div className="p-1.5 space-y-0.5">{renderTreeNodes(treeNodes)}</div>
      </div>

      {/* File Tabs */}
      {openTabs.length > 0 && (
        <div className="flex items-center bg-[#080808] border-b border-[rgba(255,50,50,0.15)] overflow-x-auto shrink-0 scrollbar-thin">
          {openTabs.map((tabPath) => {
            const tabFile = files.find((f) => f.path === tabPath);
            if (!tabFile) return null;
            const isActive = activeFile?.path === tabPath;
            return (
              <div
                key={tabPath}
                className={`flex items-center gap-1.5 px-3 py-2 text-[11px] font-mono border-r border-[rgba(255,50,50,0.12)] shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#171313] text-red-100 border-t-2 border-t-[#FF2020] shadow-[inset_0_1px_10px_rgba(255,32,32,0.1)]'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#121214]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(tabPath)}
                  className="truncate max-w-[140px]"
                  title={tabPath}
                >
                  {tabFile.name}
                </button>
                {tabFile.modified && (
                  <span className="text-[10px] text-amber-400" title="Unsaved changes">
                    ●
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCloseTab(tabPath)}
                  aria-label={`Close ${tabFile.name}`}
                  className="text-zinc-500 hover:text-red-400 ml-0.5 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Active File Status Bar & Save Button */}
      {activeFile ? (
        <>
          <div className="px-3.5 py-1.5 border-b border-[rgba(255,50,50,0.15)] bg-[#101010] flex items-center justify-between gap-2 shrink-0">
            <span className="font-mono text-[11px] text-zinc-400 truncate">{activeFile.path}</span>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-[10px] font-mono text-zinc-500">
                {activeFile.language.toUpperCase()} · {activeFile.updatedAt}
              </span>
              <button
                type="button"
                onClick={() => onSaveFile(activeFile.path)}
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] rounded border transition-colors ${
                  activeFile.modified
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/20'
                    : 'text-zinc-400 border-[rgba(255,50,50,0.18)] hover:text-red-300 hover:border-red-500/40 bg-[#171313]'
                }`}
              >
                <Save className="w-3 h-3" aria-hidden="true" />
                <span>{activeFile.modified ? 'Save' : 'Saved'}</span>
              </button>
            </div>
          </div>

          {/* Monaco Editor */}
          <div className="flex-1 min-h-0 bg-[#080808]">
            <Editor
              height="100%"
              path={activeFile.path}
              language={mapLanguageToMonaco(activeFile.language)}
              value={activeFile.content}
              theme="vs-dark"
              onMount={handleEditorMount}
              onChange={(val) => onChangeFileContent(activeFile.path, val ?? '')}
              options={{
                minimap: { enabled: false },
                fontSize: 12,
                lineHeight: 20,
                fontFamily: '"JetBrains Mono", ui-monospace, monospace',
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                automaticLayout: true,
                tabSize: 2,
                padding: { top: 12, bottom: 12 },
              }}
            />
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-zinc-500">
          Select or create a file in the explorer to start editing.
        </div>
      )}
    </section>
  );
}
