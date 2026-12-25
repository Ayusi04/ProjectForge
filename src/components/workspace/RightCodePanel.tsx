import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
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
  PanelLeftClose,
  PanelLeftOpen,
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
  editorPreferences?: {
    editorFont?: string;
    tabSize?: number;
    wordWrap?: boolean;
  };
  onSelectFile: (path: string) => void;
  onChangeFileContent: (path: string, content: string) => void;
  onSaveFile: (path: string) => void;
  onCreateFile: (path: string) => void;
  onCreateFolder: (folderPath: string) => void;
  onRenameFolder?: (oldFolderPath: string, newFolderPath: string) => void;
  onDeleteFolder?: (folderPath: string) => void;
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

export function registerSaveCommand(
  editor: { addCommand: (keybinding: number, handler: () => void) => string | null },
  monaco: { KeyMod: { CtrlCmd: number }; KeyCode: { KeyS: number } },
  activeFilePathRef: { current: string | null },
  onSaveFileRef: { current: (path: string) => void }
): string | null {
  return editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
    const currentPath = activeFilePathRef.current;
    if (currentPath) {
      onSaveFileRef.current(currentPath);
    }
  });
}

export function RightCodePanel({
  files,
  folders,
  selectedFilePath,
  editorPreferences,
  onSelectFile,
  onChangeFileContent,
  onSaveFile,
  onCreateFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onRenameFile,
  onDeleteFile,
}: RightCodePanelProps) {
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    selectedFilePath ? [selectedFilePath] : files[0] ? [files[0].path] : []
  );
  const [createMode, setCreateMode] = useState<'file' | 'folder' | null>(null);
  const [newPathInput, setNewPathInput] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renamingFolderPath, setRenamingFolderPath] = useState<string | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState('');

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
  const activeFilePathRef = useRef<string | null>(activeFile?.path ?? null);
  const onSaveFileRef = useRef(onSaveFile);

  useEffect(() => {
    activeFilePathRef.current = activeFile?.path ?? null;
  }, [activeFile?.path]);

  useEffect(() => {
    onSaveFileRef.current = onSaveFile;
  }, [onSaveFile]);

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

  const handleRenameFolderSubmit = (e: FormEvent, oldFolderPath: string) => {
    e.preventDefault();
    const clean = renameFolderValue.trim().replace(/^\/+|\/+$/g, '');
    if (clean && clean !== oldFolderPath && onRenameFolder) {
      onRenameFolder(oldFolderPath, clean);
    }
    setRenamingFolderPath(null);
    setRenameFolderValue('');
  };

  const handleEditorMount: OnMount = (editor, monaco) => {
    monaco.editor.defineTheme('projectforge-midnight', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#040714',
        'editor.lineHighlightBackground': '#0E1738',
        'editorCursor.foreground': '#42B9FF',
        'editor.selectionBackground': '#42B9FF32',
        'editorLineNumber.foreground': '#566996',
        'editorLineNumber.activeForeground': '#7DD3FC',
      },
    });
    monaco.editor.setTheme('projectforge-midnight');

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

    registerSaveCommand(editor, monaco, activeFilePathRef, onSaveFileRef);
  };

  const renderTreeNodes = (nodes: FileTreeNode[], depth = 0) => {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        const isCollapsed = !!collapsedFolders[node.path];
        if (renamingFolderPath === node.path) {
          return (
            <div key={`folder:${node.path}`}>
              <form
                onSubmit={(e) => handleRenameFolderSubmit(e, node.path)}
                style={{ paddingLeft: `${depth * 10 + 8}px` }}
                className="pr-2 py-1 flex items-center gap-1"
              >
                <input
                  type="text"
                  autoFocus
                  value={renameFolderValue}
                  onChange={(e) => setRenameFolderValue(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-0.5 text-[11px] font-mono rounded bg-[#080817] border border-[#8257FF]/60 text-white focus:outline-none focus:ring-1 focus:ring-[#8257FF]"
                />
                <button type="submit" aria-label="Confirm folder rename" className="p-0.5 text-[#42B9FF]">
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setRenamingFolderPath(null)}
                  aria-label="Cancel folder rename"
                  className="p-0.5 text-[#B6A8D9]"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
              {!isCollapsed && node.children && (
                <div>{renderTreeNodes(node.children, depth + 1)}</div>
              )}
            </div>
          );
        }

        return (
          <div key={`folder:${node.path}`}>
            <div
              style={{ paddingLeft: `${depth * 10 + 8}px` }}
              className="group flex items-center justify-between gap-1 pr-2 py-1 text-xs text-[#B6A8D9] hover:text-white rounded-md hover:bg-white/[0.04] transition-colors"
            >
              <button
                type="button"
                onClick={() =>
                  setCollapsedFolders((prev) => ({ ...prev, [node.path]: !prev[node.path] }))
                }
                className="flex-1 flex items-center gap-1.5 min-w-0 text-left"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                {isCollapsed ? (
                  <Folder className="w-3.5 h-3.5 text-[#B6A8D9]/75 shrink-0" aria-hidden="true" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 text-[#8257FF] shrink-0" aria-hidden="true" />
                )}
                <span className="font-mono text-[11px] truncate">{node.name}</span>
              </button>

              {(onRenameFolder || onDeleteFolder) && (
                <div className="flex items-center gap-1 shrink-0">
                  {onRenameFolder && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingFolderPath(node.path);
                        setRenameFolderValue(node.path);
                      }}
                      aria-label={`Rename folder ${node.name}`}
                      title="Rename folder"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#B6A8D9] hover:text-white transition-opacity"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                  )}
                  {onDeleteFolder && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFolder(node.path);
                      }}
                      aria-label={`Delete folder ${node.name}`}
                      title="Delete folder"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#B6A8D9] hover:text-[#C4B5FD] transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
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
            style={{ paddingLeft: `${depth * 10 + 12}px` }}
            className="pr-2 py-1 flex items-center gap-1"
          >
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="flex-1 min-w-0 px-2 py-0.5 text-[11px] font-mono rounded bg-[#080817] border border-[#8257FF]/60 text-white focus:outline-none focus:ring-1 focus:ring-[#8257FF]"
            />
            <button type="submit" aria-label="Confirm rename" className="p-0.5 text-[#42B9FF]">
              <Check className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setRenamingPath(null)}
              aria-label="Cancel rename"
              className="p-0.5 text-[#B6A8D9]"
            >
              <X className="w-3 h-3" />
            </button>
          </form>
        );
      }

      return (
        <div
          key={file.path}
          style={{ paddingLeft: `${depth * 10 + 10}px` }}
          className={`group flex items-center justify-between gap-1 pr-2 py-1 rounded-lg transition-colors ${
            isActive
              ? 'bg-[#8257FF]/20 text-white border border-[#8257FF]/35'
              : 'text-[#B6A8D9] hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <button
            type="button"
            onClick={() => handleOpenFile(file.path)}
            className="flex-1 flex items-center gap-1.5 min-w-0 text-left"
          >
            <FileCode
              className={`w-3.5 h-3.5 shrink-0 ${
                isActive ? 'text-[#42B9FF]' : 'text-[#B6A8D9]/75 group-hover:text-white'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] truncate">{file.name}</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {file.modified && (
              <span title="Unsaved changes" className="text-[10px] font-medium text-[#42B9FF] px-1">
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
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#B6A8D9] hover:text-white transition-opacity"
            >
              <Edit3 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteFile(file.path)}
              aria-label={`Delete ${file.name}`}
              title="Delete file"
              className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 text-[#B6A8D9] hover:text-[#C4B5FD] transition-opacity"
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
      className="flex flex-col md:flex-row h-full bg-[#040714] min-h-0"
    >
      {/* Left File Explorer Sidebar */}
      {explorerOpen && (
        <aside className="w-full md:w-52 lg:w-56 border-b md:border-b-0 md:border-r border-[#6EA8FF]/16 bg-[#060B1F] flex flex-col max-h-48 md:max-h-none shrink-0 min-h-0">
          <div className="px-3 py-2 border-b border-[#6EA8FF]/14 bg-[#080E24]/92 flex items-center justify-between text-xs font-semibold text-[#DCE4FF] shrink-0">
            <span className="truncate">Explorer ({files.length})</span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setCreateMode(createMode === 'file' ? null : 'file');
                  setNewPathInput('src/components/');
                }}
                aria-label="New file"
                title="New file"
                className="p-1 text-[#B6A8D9] hover:text-white rounded-md hover:bg-white/[0.06]"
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
                className="p-1 text-[#B6A8D9] hover:text-white rounded-md hover:bg-white/[0.06]"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setExplorerOpen(false)}
                aria-label="Collapse explorer"
                title="Collapse explorer"
                className="p-1 text-[#B6A8D9] hover:text-[#42B9FF] rounded-md hover:bg-white/[0.06] hidden md:inline-flex"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {createMode && (
            <form
              onSubmit={handleCreateSubmit}
              className="p-2 border-b border-white/[0.08] bg-[#080817] flex items-center gap-1.5 shrink-0"
            >
              <input
                type="text"
                autoFocus
                value={newPathInput}
                onChange={(e) => setNewPathInput(e.target.value)}
                placeholder={createMode === 'file' ? 'src/components/Card.tsx' : 'src/hooks'}
                className="flex-1 min-w-0 px-2 py-1 text-[11px] font-mono rounded-md bg-[#211638] border border-[#8257FF]/50 text-white placeholder:text-[#B6A8D9]/60 focus:outline-none focus:ring-1 focus:ring-[#8257FF]"
              />
              <button
                type="submit"
                className="btn-purple-gradient px-2 py-1 text-[11px] font-medium text-white rounded-md"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setCreateMode(null)}
                className="p-1 text-[#B6A8D9] hover:text-white"
                aria-label="Cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </form>
          )}

          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">{renderTreeNodes(treeNodes)}</div>
        </aside>
      )}

      {/* Center Tabbed Monaco Editor */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#040714]">
        {/* Tabs Bar */}
        <div className="flex items-center bg-[#080E24]/94 border-b border-[#6EA8FF]/16 overflow-x-auto shrink-0">
          {!explorerOpen && (
            <button
              type="button"
              onClick={() => setExplorerOpen(true)}
              aria-label="Expand explorer"
              title="Show File Explorer"
              className="px-2.5 py-2 text-[#B6A8D9] hover:text-[#42B9FF] border-r border-white/[0.08] shrink-0"
            >
              <PanelLeftOpen className="w-3.5 h-3.5" />
            </button>
          )}

          {openTabs.map((tabPath) => {
            const tabFile = files.find((f) => f.path === tabPath);
            if (!tabFile) return null;
            const isActive = activeFile?.path === tabPath;
            return (
              <div
                key={tabPath}
                className={`relative flex items-center gap-1.5 px-3 py-2 text-[11px] font-mono border-r border-white/[0.06] shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#080817] text-white'
                    : 'text-[#B6A8D9] hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="pf-editor-tab-indicator"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#8257FF] to-[#42B9FF]"
                    aria-hidden="true"
                  />
                )}
                <button
                  type="button"
                  onClick={() => onSelectFile(tabPath)}
                  className="truncate max-w-[140px]"
                  title={tabPath}
                >
                  {tabFile.name}
                </button>
                {tabFile.modified && (
                  <span className="text-[10px] text-[#42B9FF]" title="Unsaved changes">
                    ●
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleCloseTab(tabPath)}
                  aria-label={`Close ${tabFile.name}`}
                  className="text-[#B6A8D9] hover:text-[#42B9FF] ml-0.5 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Active File Status Bar & Save Button */}
        {activeFile ? (
          <>
            <div className="px-3.5 py-1.5 border-b border-white/[0.06] bg-[#080817] flex items-center justify-between gap-2 shrink-0">
              <span className="font-mono text-[11px] text-[#B6A8D9] truncate">{activeFile.path}</span>
              <div className="flex items-center gap-3 shrink-0">
                <span className="text-[10px] font-mono text-[#B6A8D9]/80">
                  {activeFile.language.toUpperCase()} · {activeFile.updatedAt}
                </span>
                <button
                  type="button"
                  onClick={() => onSaveFile(activeFile.path)}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] rounded-md border transition-colors ${
                    activeFile.modified
                      ? 'text-[#42B9FF] bg-[#42B9FF]/10 border-[#42B9FF]/35 hover:bg-[#42B9FF]/20'
                      : 'text-[#DDD6FE] border-white/[0.08] hover:text-white hover:border-[#8257FF]/45 bg-[#211638]'
                  }`}
                >
                  <Save className="w-3 h-3" aria-hidden="true" />
                  <span>{activeFile.modified ? 'Save' : 'Saved'}</span>
                </button>
              </div>
            </div>

            {/* Monaco Editor */}
            <div className="flex-1 min-h-0 bg-[#040714]">
              <Editor
                height="100%"
                path={activeFile.path}
                language={mapLanguageToMonaco(activeFile.language)}
                value={activeFile.content}
                theme="projectforge-midnight"
                onMount={handleEditorMount}
                onChange={(val) => onChangeFileContent(activeFile.path, val ?? '')}
                options={{
                  minimap: { enabled: false },
                  fontSize: 12,
                  lineHeight: 20,
                  fontFamily: `"${editorPreferences?.editorFont || 'JetBrains Mono'}", ui-monospace, monospace`,
                  scrollBeyondLastLine: false,
                  wordWrap: editorPreferences?.wordWrap === false ? 'off' : 'on',
                  automaticLayout: true,
                  tabSize:
                    typeof editorPreferences?.tabSize === 'number'
                      ? editorPreferences.tabSize
                      : 2,
                  padding: { top: 12, bottom: 12 },
                }}
              />
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-[#B6A8D9]">
            Select or create a file in the explorer to start editing.
          </div>
        )}
      </div>
    </section>
  );
}
