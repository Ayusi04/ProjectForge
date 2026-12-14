import type { ProjectFile, ProjectVersion } from '../types';
import { formatTimestampNow } from './fileService';

export function createVersionSnapshot(params: {
  label: string;
  summary: string;
  files: ProjectFile[];
  modifiedFiles: string[];
}): ProjectVersion {
  return {
    id: `ver_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: params.label,
    summary: params.summary,
    createdAt: formatTimestampNow(),
    modifiedFiles: [...params.modifiedFiles],
    filesSnapshot: params.files.map((f) => ({
      ...f,
      modified: false,
      savedContent: f.content,
    })),
  };
}

export function restoreVersionSnapshot(version: ProjectVersion): {
  files: ProjectFile[];
  folders: string[];
} {
  const folderSet = new Set<string>();
  const files = version.filesSnapshot.map((f) => {
    if (f.folder && f.folder !== 'root') {
      folderSet.add(f.folder);
    }
    return {
      ...f,
      modified: false,
      savedContent: f.content,
    };
  });

  return {
    files,
    folders: Array.from(folderSet),
  };
}
