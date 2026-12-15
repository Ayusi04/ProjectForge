import type {
  GitDiffItem,
  GitHubAuthStatus,
  GitHubBranch,
  GitHubCommit,
  GitHubCompareResult,
  GitHubRepo,
  GitHubTreeEntry,
  ProjectFile,
  RemoteGitHubFile,
} from '../types';

import { authorizedFetch } from './authClientService';

export function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
}

async function fetchGitHubJson<T>(
  url: string,
  init?: RequestInit
): Promise<ApiResult<T>> {
  try {
    const res = await authorizedFetch(url, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
    const payload = (await res.json().catch(() => ({}))) as T & {
      error?: string;
      code?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: payload.error || `Request failed (${res.status})`,
        code: payload.code,
      };
    }
    return { ok: true, data: payload };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling GitHub API proxy.',
    };
  }
}

export async function fetchGitHubAuthStatus(): Promise<GitHubAuthStatus> {
  const res = await fetchGitHubJson<GitHubAuthStatus>('/api/github/auth/status');
  if (!res.ok || !res.data) {
    return {
      configured: false,
      clientIdConfigured: false,
      clientSecretConfigured: false,
      connected: false,
      user: null,
      callbackUrl: `${window.location.origin}/auth/callback`,
    };
  }
  return res.data;
}

export async function fetchGitHubOAuthUrl(): Promise<ApiResult<{ url: string }>> {
  return fetchGitHubJson<{ url: string }>('/api/github/auth/url');
}

export async function disconnectGitHubAccount(): Promise<ApiResult<{ ok: boolean }>> {
  return fetchGitHubJson<{ ok: boolean }>('/api/github/auth/logout', { method: 'POST' });
}

export async function fetchGitHubRepos(): Promise<ApiResult<{ repos: GitHubRepo[] }>> {
  const res = await fetchGitHubJson<{
    repos: Array<
      Omit<GitHubRepo, 'branches' | 'commits'> & {
        defaultBranch: string;
      }
    >;
  }>('/api/github/repos');

  if (!res.ok || !res.data) {
    return { ok: false, error: res.error, code: res.code };
  }

  return {
    ok: true,
    data: {
      repos: res.data.repos.map((r) => ({
        ...r,
        branches: [
          {
            name: r.defaultBranch || 'main',
            isDefault: true,
            ahead: 0,
            behind: 0,
            lastCommitAt: r.updatedAt,
          },
        ],
        commits: [],
      })),
    },
  };
}

export async function createGitHubRepo(params: {
  name: string;
  description?: string;
  isPrivate: boolean;
}): Promise<ApiResult<{ repo: GitHubRepo }>> {
  const res = await fetchGitHubJson<{ repo: Omit<GitHubRepo, 'branches' | 'commits'> }>(
    '/api/github/repos',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error, code: res.code };
  }
  return {
    ok: true,
    data: {
      repo: {
        ...res.data.repo,
        branches: [
          {
            name: res.data.repo.defaultBranch || 'main',
            isDefault: true,
            ahead: 0,
            behind: 0,
            lastCommitAt: res.data.repo.updatedAt,
          },
        ],
        commits: [],
      },
    },
  };
}

export async function importGitHubRepo(fullName: string): Promise<ApiResult<{ repo: GitHubRepo }>> {
  const res = await fetchGitHubJson<{ repo: Omit<GitHubRepo, 'branches' | 'commits'> }>(
    '/api/github/repos/import',
    {
      method: 'POST',
      body: JSON.stringify({ fullName }),
    }
  );
  if (!res.ok || !res.data) {
    return { ok: false, error: res.error, code: res.code };
  }
  return {
    ok: true,
    data: {
      repo: {
        ...res.data.repo,
        branches: [
          {
            name: res.data.repo.defaultBranch || 'main',
            isDefault: true,
            ahead: 0,
            behind: 0,
            lastCommitAt: res.data.repo.updatedAt,
          },
        ],
        commits: [],
      },
    },
  };
}

export async function fetchRepoBranches(
  owner: string,
  repo: string,
  defaultBranch: string
): Promise<ApiResult<{ branches: GitHubBranch[] }>> {
  const res = await fetchGitHubJson<{
    branches: Array<{ name: string; sha: string; protected: boolean }>;
  }>(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`);

  if (!res.ok || !res.data) {
    return { ok: false, error: res.error, code: res.code };
  }

  return {
    ok: true,
    data: {
      branches: res.data.branches.map((b) => ({
        name: b.name,
        sha: b.sha,
        protected: b.protected,
        isDefault: b.name === defaultBranch,
        ahead: 0,
        behind: 0,
        lastCommitAt: b.sha.slice(0, 7),
      })),
    },
  };
}

export async function createRepoBranch(
  owner: string,
  repo: string,
  branchName: string,
  fromBranch: string
) {
  return fetchGitHubJson<{ ok: boolean; branch: { name: string; sha: string } }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`,
    {
      method: 'POST',
      body: JSON.stringify({ branchName, fromBranch }),
    }
  );
}

export async function deleteRepoBranch(
  owner: string,
  repo: string,
  branchName: string,
  approved: boolean
) {
  return fetchGitHubJson<{ ok: boolean; deleted: boolean }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches/${encodeURIComponent(branchName)}?approved=${approved ? 'true' : 'false'}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ approved }),
    }
  );
}

export async function updateDefaultBranch(owner: string, repo: string, branch: string) {
  return fetchGitHubJson<{ ok: boolean; repo: GitHubRepo }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/default-branch`,
    {
      method: 'PATCH',
      body: JSON.stringify({ branch }),
    }
  );
}

export async function fetchRepoCommits(
  owner: string,
  repo: string,
  branch: string
): Promise<ApiResult<{ commits: GitHubCommit[] }>> {
  const res = await fetchGitHubJson<{
    commits: Array<{
      sha: string;
      shortSha: string;
      message: string;
      author: string;
      timestamp: string;
      htmlUrl: string;
    }>;
  }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?branch=${encodeURIComponent(branch)}`
  );

  if (!res.ok || !res.data) {
    return { ok: false, error: res.error, code: res.code };
  }

  return {
    ok: true,
    data: {
      commits: res.data.commits.map((c) => ({
        sha: c.shortSha || c.sha.slice(0, 7),
        shortSha: c.shortSha,
        message: c.message,
        author: c.author,
        timestamp: c.timestamp,
        branch,
        filesChanged: 1,
        htmlUrl: c.htmlUrl,
      })),
    },
  };
}

export async function fetchRepoTree(owner: string, repo: string, branch: string) {
  return fetchGitHubJson<{
    commitSha: string;
    treeSha: string;
    entries: GitHubTreeEntry[];
  }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/tree?branch=${encodeURIComponent(branch)}`
  );
}

export async function fetchRepoFileContent(
  owner: string,
  repo: string,
  path: string,
  ref: string
) {
  return fetchGitHubJson<{ path: string; sha: string; content: string; size: number }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/file?path=${encodeURIComponent(path)}&ref=${encodeURIComponent(ref)}`
  );
}

export async function compareRepoBranches(
  owner: string,
  repo: string,
  base: string,
  head: string
) {
  return fetchGitHubJson<GitHubCompareResult>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/compare?base=${encodeURIComponent(base)}&head=${encodeURIComponent(head)}`
  );
}

export async function pullRepoBranchSnapshot(
  owner: string,
  repo: string,
  branch: string
) {
  return fetchGitHubJson<{
    ok: boolean;
    commitSha: string;
    treeSha: string;
    files: RemoteGitHubFile[];
    skippedCount: number;
  }>(
    `/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pull`,
    {
      method: 'POST',
      body: JSON.stringify({ branch }),
    }
  );
}

export async function pushProjectToGitHub(params: {
  owner: string;
  repo: string;
  branch: string;
  commitMessage: string;
  files: Array<{ path: string; content: string }>;
  deletedPaths?: string[];
  expectedParentSha?: string;
  approvedDestructive?: boolean;
}) {
  return fetchGitHubJson<{
    ok: boolean;
    commitSha: string;
    shortSha: string;
    treeSha: string;
    filesCount: number;
    syncedFileShas: Record<string, string>;
  }>(
    `/api/github/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/push`,
    {
      method: 'POST',
      body: JSON.stringify({
        branch: params.branch,
        commitMessage: params.commitMessage,
        files: params.files,
        deletedPaths: params.deletedPaths,
        expectedParentSha: params.expectedParentSha,
        approvedDestructive: params.approvedDestructive,
      }),
    }
  );
}

/**
 * Computes diff + 3-way conflict detection between local ProjectForge files
 * and a pulled GitHub branch snapshot.
 */
export function computeWorkspaceSyncDiff(params: {
  localFiles: ProjectFile[];
  remoteFiles: RemoteGitHubFile[];
  lastSyncedShas?: Record<string, string>;
}): GitDiffItem[] {
  const localMap = new Map(params.localFiles.map((f) => [f.path, f]));
  const remoteMap = new Map(params.remoteFiles.map((f) => [f.path, f]));
  const allPaths = Array.from(new Set([...localMap.keys(), ...remoteMap.keys()])).sort();
  const baseShas = params.lastSyncedShas ?? {};

  const diffs: GitDiffItem[] = [];

  for (const filePath of allPaths) {
    const local = localMap.get(filePath);
    const remote = remoteMap.get(filePath);

    if (local && !remote) {
      diffs.push({
        path: filePath,
        status: 'added',
        localContent: local.content,
      });
      continue;
    }

    if (!local && remote) {
      diffs.push({
        path: filePath,
        status: 'deleted',
        remoteContent: remote.content,
        remoteSha: remote.sha,
      });
      continue;
    }

    if (local && remote && local.content !== remote.content) {
      const baseSha = baseShas[filePath];
      const remoteChangedSinceSync = Boolean(baseSha && baseSha !== remote.sha);
      const localChangedSinceSync = local.modified || local.content !== (local.savedContent ?? local.content);

      if (remoteChangedSinceSync && localChangedSinceSync) {
        diffs.push({
          path: filePath,
          status: 'conflict',
          localContent: local.content,
          remoteContent: remote.content,
          remoteSha: remote.sha,
        });
      } else {
        diffs.push({
          path: filePath,
          status: 'modified',
          localContent: local.content,
          remoteContent: remote.content,
          remoteSha: remote.sha,
        });
      }
    }
  }

  return diffs;
}
