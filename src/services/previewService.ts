import type { ProjectFile } from '../types';
import { authorizedFetch } from './authClientService';

export interface PreviewBundleResult {
  ok: boolean;
  html?: string;
  entryPath?: string;
  error?: string;
  warnings?: string[];
}

export async function bundleWorkspacePreview(
  files: ProjectFile[]
): Promise<PreviewBundleResult> {
  try {
    const response = await authorizedFetch('/api/preview/bundle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: files.map((f) => ({ path: f.path, content: f.content })),
      }),
    });

    const data = (await response.json()) as PreviewBundleResult;
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach preview bundler endpoint.',
    };
  }
}
