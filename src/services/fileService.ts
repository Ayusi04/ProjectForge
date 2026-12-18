import type { FileLanguage, FileOperationProposal, ProjectFile } from '../types';

export interface FileTreeNode {
  type: 'folder' | 'file';
  name: string;
  path: string;
  children?: FileTreeNode[];
  file?: ProjectFile;
}

export function normalizeFilePath(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
}

export function isSafeWorkspaceFilePath(rawPath: string): boolean {
  if (typeof rawPath !== 'string') return false;
  if (/[\x00-\x1f\x7f]/.test(rawPath)) return false;
  if (rawPath.length > 260) return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260) return false;
  // Reject Windows drive paths (e.g. C:\foo, C:/foo, D:bar) and protocol-like paths (e.g. file://, http://)
  if (/^[a-zA-Z]:/.test(trimmed) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('\\')) return false;
  const slashNormalized = trimmed.replace(/\\/g, '/');
  if (slashNormalized.includes('//') || slashNormalized.endsWith('/')) return false;
  const segments = slashNormalized.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') return false;
  }
  return true;
}

export function validateFileOperations(operations: FileOperationProposal[]): {
  validOperations: FileOperationProposal[];
  rejectedPaths: string[];
} {
  if (!Array.isArray(operations)) {
    return { validOperations: [], rejectedPaths: [] };
  }
  const validOperations: FileOperationProposal[] = [];
  const rejectedPaths: string[] = [];

  for (const op of operations) {
    if (!op || typeof op !== 'object') continue;
    const rawPath = typeof op.path === 'string' ? op.path.trim() : '';
    const action = op.action === 'delete' ? 'delete' : op.action === 'upsert' ? 'upsert' : null;
    if (!action || !rawPath) {
      if (rawPath) rejectedPaths.push(rawPath);
      continue;
    }

    if (!isSafeWorkspaceFilePath(rawPath)) {
      rejectedPaths.push(rawPath);
      continue;
    }

    const candidate = rawPath.replace(/\\/g, '/');

    validOperations.push({
      action,
      path: candidate,
      language: op.language ?? detectLanguage(candidate),
      content: action === 'upsert' ? (typeof op.content === 'string' ? op.content : '') : '',
    });
  }

  return { validOperations, rejectedPaths };
}

export function detectLanguage(filePath: string): FileLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.ts')) return 'typescript';
  if (lower.endsWith('.jsx') || lower.endsWith('.js')) return 'javascript';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.html')) return 'html';
  return 'typescript';
}

export function parseFolderAndName(rawPath: string): { path: string; folder: string; name: string } {
  const clean = normalizeFilePath(rawPath);
  const idx = clean.lastIndexOf('/');
  if (idx === -1) {
    return { path: clean, folder: 'root', name: clean };
  }
  return {
    path: clean,
    folder: clean.slice(0, idx),
    name: clean.slice(idx + 1),
  };
}

export function formatTimestampNow(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatIsoDisplayTime(isoOrDisplay?: string): string {
  if (!isoOrDisplay) return 'Just now';
  const parsed = Date.parse(isoOrDisplay);
  if (!Number.isFinite(parsed)) return isoOrDisplay;
  const diffMs = Date.now() - parsed;
  if (diffMs >= 0 && diffMs < 60_000) return 'Just now';
  if (diffMs >= 0 && diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs >= 0 && diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return new Date(parsed).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function createFileObject(
  rawPath: string,
  content = '',
  modified = false
): ProjectFile {
  const { path, folder, name } = parseFolderAndName(rawPath);
  return {
    id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    path,
    folder,
    language: detectLanguage(path),
    content,
    savedContent: modified ? '' : content,
    modified,
    updatedAt: formatTimestampNow(),
  };
}

export function applyFileOperations(
  existingFiles: ProjectFile[],
  existingFolders: string[],
  operations: FileOperationProposal[]
): {
  files: ProjectFile[];
  folders: string[];
  changedPaths: string[];
} {
  const fileMap = new Map<string, ProjectFile>(existingFiles.map((f) => [f.path, f]));
  const folderSet = new Set<string>(existingFolders);
  const changedPaths: string[] = [];

  const { validOperations } = validateFileOperations(operations);

  for (const op of validOperations) {
    const cleanPath = normalizeFilePath(op.path);
    if (!cleanPath) continue;

    if (op.action === 'delete') {
      if (fileMap.delete(cleanPath)) {
        changedPaths.push(cleanPath);
      }
      continue;
    }

    const { folder, name } = parseFolderAndName(cleanPath);
    if (folder !== 'root') {
      const parts = folder.split('/');
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        folderSet.add(acc);
      }
    }

    const prev = fileMap.get(cleanPath);
    const nextContent = op.content ?? '';
    fileMap.set(cleanPath, {
      id: prev?.id ?? `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      path: cleanPath,
      folder,
      language: op.language ?? detectLanguage(cleanPath),
      content: nextContent,
      savedContent: nextContent,
      modified: false,
      updatedAt: formatTimestampNow(),
    });
    changedPaths.push(cleanPath);
  }

  return {
    files: Array.from(fileMap.values()),
    folders: Array.from(folderSet),
    changedPaths,
  };
}

export function renameFileInList(
  files: ProjectFile[],
  oldPath: string,
  newRawPath: string
): { files: ProjectFile[]; newPath: string } {
  const newClean = normalizeFilePath(newRawPath);
  if (!newClean || files.some((f) => f.path === newClean && f.path !== oldPath)) {
    return { files, newPath: oldPath };
  }

  const { path, folder, name } = parseFolderAndName(newClean);
  return {
    newPath: path,
    files: files.map((f) =>
      f.path === oldPath
        ? {
            ...f,
            path,
            folder,
            name,
            language: detectLanguage(path),
            modified: true,
            updatedAt: formatTimestampNow(),
          }
        : f
    ),
  };
}

export function buildNestedFolderTree(
  files: ProjectFile[],
  explicitFolders: string[] = []
): FileTreeNode[] {
  const root: FileTreeNode = { type: 'folder', name: 'root', path: '', children: [] };

  const ensureFolder = (folderPath: string): FileTreeNode => {
    const clean = normalizeFilePath(folderPath);
    if (!clean || clean === 'root') return root;
    const parts = clean.split('/');
    let current = root;
    let runningPath = '';

    for (const part of parts) {
      runningPath = runningPath ? `${runningPath}/${part}` : part;
      let existing = current.children?.find(
        (c) => c.type === 'folder' && c.name === part
      );
      if (!existing) {
        existing = {
          type: 'folder',
          name: part,
          path: runningPath,
          children: [],
        };
        current.children!.push(existing);
      }
      current = existing;
    }
    return current;
  };

  for (const folder of explicitFolders) {
    ensureFolder(folder);
  }

  for (const file of files) {
    const parent = file.folder === 'root' ? root : ensureFolder(file.folder);
    parent.children!.push({
      type: 'file',
      name: file.name,
      path: file.path,
      file,
    });
  }

  const sortNodes = (nodes: FileTreeNode[]): FileTreeNode[] => {
    return nodes
      .map((node) =>
        node.type === 'folder' && node.children
          ? { ...node, children: sortNodes(node.children) }
          : node
      )
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  };

  return sortNodes(root.children ?? []);
}
