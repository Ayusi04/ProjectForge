import type { GitHubOAuthSessionUser } from '../oauthHelpers.ts';

const GITHUB_API_BASE = 'https://api.github.com';
const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]{1,180}$/;

function assertRepoSegment(value: string, label: string): string {
  const trimmed = value.trim();
  if (!trimmed || !SAFE_SEGMENT_RE.test(trimmed) || trimmed === '.' || trimmed === '..') {
    throw Object.assign(new Error(`Invalid ${label} name.`), { status: 400 });
  }
  return trimmed;
}

function assertBranchName(value: string): string {
  const trimmed = value.trim().replace(/^refs\/heads\//, '');
  if (
    !trimmed ||
    !SAFE_BRANCH_RE.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.startsWith('/') ||
    trimmed.endsWith('/') ||
    trimmed.endsWith('.lock')
  ) {
    throw Object.assign(new Error('Invalid Git branch name.'), { status: 400 });
  }
  return trimmed;
}

function sanitizeRepoFilePath(rawPath: string): string {
  const clean = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..') || clean.includes('\0')) {
    throw Object.assign(new Error(`Invalid file path: ${rawPath}`), { status: 400 });
  }
  return clean;
}

async function githubRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'ProjectForge-AI',
  };
  if (init.body) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${GITHUB_API_BASE}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });

  if (res.status === 204) {
    return {} as T;
  }

  const payload = (await res.json().catch(() => ({}))) as T & {
    message?: string;
    errors?: Array<{ message?: string }>;
  };

  if (!res.ok) {
    const detail = payload.errors?.[0]?.message
      ? `${payload.message || 'GitHub API error'}: ${payload.errors[0].message}`
      : payload.message || `GitHub API returned ${res.status}`;
    throw Object.assign(new Error(detail), {
      status: res.status === 401 ? 401 : res.status >= 400 && res.status < 500 ? res.status : 502,
      code: res.status === 401 ? 'GITHUB_UNAUTHORIZED' : 'GITHUB_API_ERROR',
    });
  }

  return payload;
}

interface RawGitHubUser {
  login: string;
  name?: string | null;
  avatar_url?: string;
  html_url?: string;
}

export async function fetchGitHubUser(token: string): Promise<GitHubOAuthSessionUser> {
  const user = await githubRequest<RawGitHubUser>(token, '/user');
  return {
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url || '',
    htmlUrl: user.html_url || `https://github.com/${user.login}`,
  };
}

export interface GitHubRepoSummary {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  description: string;
  visibility: 'Private' | 'Public';
  defaultBranch: string;
  language: string;
  updatedAt: string;
  htmlUrl: string;
  openIssues: number;
  stargazersCount: number;
}

interface RawGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  description: string | null;
  private: boolean;
  default_branch: string;
  language: string | null;
  updated_at: string;
  html_url: string;
  open_issues_count?: number;
  stargazers_count?: number;
}

function mapRepo(r: RawGitHubRepo): GitHubRepoSummary {
  return {
    id: String(r.id),
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    description: r.description || '',
    visibility: r.private ? 'Private' : 'Public',
    defaultBranch: r.default_branch || 'main',
    language: r.language || 'TypeScript',
    updatedAt: r.updated_at ? r.updated_at.slice(0, 10) : '',
    htmlUrl: r.html_url,
    openIssues: r.open_issues_count ?? 0,
    stargazersCount: r.stargazers_count ?? 0,
  };
}

export async function listUserRepositories(token: string): Promise<GitHubRepoSummary[]> {
  const repos = await githubRequest<RawGitHubRepo[]>(
    token,
    '/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member'
  );
  return repos.map(mapRepo);
}

export async function createGitHubRepository(
  token: string,
  params: {
    name: string;
    description?: string;
    isPrivate: boolean;
    autoInit?: boolean;
  }
): Promise<GitHubRepoSummary> {
  const name = assertRepoSegment(params.name, 'repository');
  const created = await githubRequest<RawGitHubRepo>(token, '/user/repos', {
    method: 'POST',
    body: JSON.stringify({
      name,
      description: params.description?.trim() || 'Created with ProjectForge AI',
      private: Boolean(params.isPrivate),
      auto_init: params.autoInit ?? true,
    }),
  });
  return mapRepo(created);
}

export async function importGitHubRepository(
  token: string,
  fullNameInput: string
): Promise<GitHubRepoSummary> {
  const cleaned = fullNameInput
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/');
  if (parts.length !== 2) {
    throw Object.assign(
      new Error('Provide a valid repository identifier in owner/repo format or GitHub URL.'),
      { status: 400 }
    );
  }
  const owner = assertRepoSegment(parts[0], 'owner');
  const repo = assertRepoSegment(parts[1], 'repository');
  const found = await githubRequest<RawGitHubRepo>(token, `/repos/${owner}/${repo}`);
  return mapRepo(found);
}

export interface GitHubBranchSummary {
  name: string;
  sha: string;
  protected: boolean;
}

export async function listRepoBranches(
  token: string,
  ownerRaw: string,
  repoRaw: string
): Promise<GitHubBranchSummary[]> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branches = await githubRequest<
    Array<{ name: string; commit: { sha: string }; protected?: boolean }>
  >(token, `/repos/${owner}/${repo}/branches?per_page=100`);

  return branches.map((b) => ({
    name: b.name,
    sha: b.commit.sha,
    protected: Boolean(b.protected),
  }));
}

export async function createRepoBranch(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchNameRaw: string,
  fromBranchRaw: string
): Promise<GitHubBranchSummary> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branchName = assertBranchName(branchNameRaw);
  const fromBranch = assertBranchName(fromBranchRaw);

  const sourceRef = await githubRequest<{ object: { sha: string } }>(
    token,
    `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(fromBranch)}`
  );

  await githubRequest(token, `/repos/${owner}/${repo}/git/refs`, {
    method: 'POST',
    body: JSON.stringify({
      ref: `refs/heads/${branchName}`,
      sha: sourceRef.object.sha,
    }),
  });

  return { name: branchName, sha: sourceRef.object.sha, protected: false };
}

export async function deleteRepoBranch(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchNameRaw: string,
  approved: boolean
) {
  if (!approved) {
    throw Object.assign(
      new Error('Explicit confirmation is required before deleting a GitHub branch.'),
      { status: 409, code: 'DESTRUCTIVE_APPROVAL_REQUIRED' }
    );
  }
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branchName = assertBranchName(branchNameRaw);

  const repoInfo = await githubRequest<RawGitHubRepo>(token, `/repos/${owner}/${repo}`);
  if (repoInfo.default_branch === branchName) {
    throw Object.assign(
      new Error(`Cannot delete default branch "${branchName}". Switch the default branch first.`),
      { status: 400 }
    );
  }

  await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branchName)}`,
    { method: 'DELETE' }
  );

  return { deleted: true, branch: branchName };
}

export async function setDefaultBranch(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchNameRaw: string
) {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branchName = assertBranchName(branchNameRaw);

  const updated = await githubRequest<RawGitHubRepo>(token, `/repos/${owner}/${repo}`, {
    method: 'PATCH',
    body: JSON.stringify({ default_branch: branchName }),
  });
  return mapRepo(updated);
}

export interface GitHubCommitRecord {
  sha: string;
  shortSha: string;
  message: string;
  author: string;
  timestamp: string;
  htmlUrl: string;
}

export async function listRepoCommits(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchRaw: string
): Promise<GitHubCommitRecord[]> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branch = assertBranchName(branchRaw);

  const commits = await githubRequest<
    Array<{
      sha: string;
      html_url: string;
      commit: {
        message: string;
        author?: { name?: string; date?: string };
      };
    }>
  >(
    token,
    `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=25`
  );

  return commits.map((c) => {
    const authorDate = c.commit.author?.date;
    return {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.commit.message.split('\n')[0] || 'Commit',
      author: c.commit.author?.name || 'GitHub User',
      timestamp: authorDate ? authorDate.replace('T', ' ').slice(0, 16) + ' UTC' : '',
      htmlUrl: c.html_url,
    };
  });
}

export interface GitHubCompareResult {
  status: string;
  aheadBy: number;
  behindBy: number;
  totalCommits: number;
  files: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }>;
  commits: GitHubCommitRecord[];
}

export async function compareRepoRefs(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  baseRaw: string,
  headRaw: string
): Promise<GitHubCompareResult> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const base = assertBranchName(baseRaw);
  const head = assertBranchName(headRaw);

  const data = await githubRequest<{
    status: string;
    ahead_by: number;
    behind_by: number;
    total_commits: number;
    files?: Array<{
      filename: string;
      status: string;
      additions: number;
      deletions: number;
      patch?: string;
    }>;
    commits?: Array<{
      sha: string;
      html_url: string;
      commit: { message: string; author?: { name?: string; date?: string } };
    }>;
  }>(
    token,
    `/repos/${owner}/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`
  );

  return {
    status: data.status,
    aheadBy: data.ahead_by,
    behindBy: data.behind_by,
    totalCommits: data.total_commits,
    files: (data.files ?? []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
    })),
    commits: (data.commits ?? []).map((c) => ({
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.commit.message.split('\n')[0] || 'Commit',
      author: c.commit.author?.name || 'GitHub User',
      timestamp: c.commit.author?.date
        ? c.commit.author.date.replace('T', ' ').slice(0, 16) + ' UTC'
        : '',
      htmlUrl: c.html_url,
    })),
  };
}

export interface RepoTreeEntry {
  path: string;
  type: 'blob' | 'tree';
  sha: string;
  size: number;
}

export async function getRepoTree(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchRaw: string
): Promise<{ commitSha: string; treeSha: string; entries: RepoTreeEntry[] }> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const branch = assertBranchName(branchRaw);

  const ref = await githubRequest<{ object: { sha: string } }>(
    token,
    `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
  ).catch((err: Error & { status?: number }) => {
    if (err.status === 404 || err.status === 409) {
      return null;
    }
    throw err;
  });

  if (!ref) {
    return { commitSha: '', treeSha: '', entries: [] };
  }

  const commit = await githubRequest<{ sha: string; tree: { sha: string } }>(
    token,
    `/repos/${owner}/${repo}/git/commits/${ref.object.sha}`
  );

  const tree = await githubRequest<{
    sha: string;
    tree: Array<{ path: string; type: 'blob' | 'tree'; sha: string; size?: number }>;
  }>(token, `/repos/${owner}/${repo}/git/trees/${commit.tree.sha}?recursive=1`);

  return {
    commitSha: commit.sha,
    treeSha: tree.sha,
    entries: (tree.tree ?? []).map((e) => ({
      path: e.path,
      type: e.type,
      sha: e.sha,
      size: e.size ?? 0,
    })),
  };
}

export async function getRepoFileContent(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  filePathRaw: string,
  refRaw: string
): Promise<{ path: string; sha: string; content: string; size: number }> {
  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');
  const safePath = sanitizeRepoFilePath(filePathRaw);
  const encodedPath = safePath.split('/').map(encodeURIComponent).join('/');
  const ref = assertBranchName(refRaw);

  const data = await githubRequest<{
    path: string;
    sha: string;
    content?: string;
    encoding?: string;
    size: number;
  }>(token, `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`);

  const decoded =
    data.encoding === 'base64' && data.content
      ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
      : data.content || '';

  return {
    path: data.path,
    sha: data.sha,
    content: decoded,
    size: data.size ?? decoded.length,
  };
}

const SKIP_SYNC_PREFIXES = ['node_modules/', '.git/', 'dist/'];
const MAX_PULL_FILES = 60;
const MAX_FILE_BYTES = 350_000;

export interface RemoteWorkspaceFile {
  path: string;
  sha: string;
  content: string;
}

export async function pullBranchWorkspaceSnapshot(
  token: string,
  ownerRaw: string,
  repoRaw: string,
  branchRaw: string
): Promise<{
  commitSha: string;
  treeSha: string;
  files: RemoteWorkspaceFile[];
  skippedCount: number;
}> {
  const treeInfo = await getRepoTree(token, ownerRaw, repoRaw, branchRaw);
  if (!treeInfo.commitSha) {
    return { commitSha: '', treeSha: '', files: [], skippedCount: 0 };
  }

  const owner = assertRepoSegment(ownerRaw, 'owner');
  const repo = assertRepoSegment(repoRaw, 'repository');

  const candidateBlobs = treeInfo.entries.filter(
    (e) =>
      e.type === 'blob' &&
      !SKIP_SYNC_PREFIXES.some((prefix) => e.path.startsWith(prefix)) &&
      e.size <= MAX_FILE_BYTES
  );

  const toFetch = candidateBlobs.slice(0, MAX_PULL_FILES);
  const skippedCount = Math.max(0, candidateBlobs.length - toFetch.length);

  const files: RemoteWorkspaceFile[] = [];
  for (let i = 0; i < toFetch.length; i += 8) {
    const batch = toFetch.slice(i, i + 8);
    const results = await Promise.all(
      batch.map(async (blob) => {
        const blobData = await githubRequest<{ content?: string; encoding?: string }>(
          token,
          `/repos/${owner}/${repo}/git/blobs/${blob.sha}`
        );
        const buf =
          blobData.encoding === 'base64' && blobData.content
            ? Buffer.from(blobData.content.replace(/\n/g, ''), 'base64')
            : Buffer.from(blobData.content || '', 'utf8');
        // Skip binary files containing null bytes
        if (buf.includes(0)) return null;
        return {
          path: blob.path,
          sha: blob.sha,
          content: buf.toString('utf8'),
        };
      })
    );
    for (const item of results) {
      if (item) files.push(item);
    }
  }

  return {
    commitSha: treeInfo.commitSha,
    treeSha: treeInfo.treeSha,
    files,
    skippedCount,
  };
}

export async function pushWorkspaceChanges(
  token: string,
  params: {
    owner: string;
    repo: string;
    branch: string;
    commitMessage: string;
    files: Array<{ path: string; content: string }>;
    deletedPaths?: string[];
    expectedParentSha?: string;
    approvedDestructive?: boolean;
  }
): Promise<{
  commitSha: string;
  shortSha: string;
  treeSha: string;
  filesCount: number;
  syncedFileShas: Record<string, string>;
}> {
  const owner = assertRepoSegment(params.owner, 'owner');
  const repo = assertRepoSegment(params.repo, 'repository');
  const branch = assertBranchName(params.branch);
  const commitMessage = params.commitMessage.trim();
  if (!commitMessage) {
    throw Object.assign(new Error('Commit message is required.'), { status: 400 });
  }

  const deletedPaths = (params.deletedPaths ?? []).map(sanitizeRepoFilePath);
  if (deletedPaths.length > 0 && !params.approvedDestructive) {
    throw Object.assign(
      new Error(
        `Explicit approval is required before deleting ${deletedPaths.length} file(s) from GitHub.`
      ),
      { status: 409, code: 'DESTRUCTIVE_APPROVAL_REQUIRED' }
    );
  }

  const sanitizedFiles = params.files.map((f) => ({
    path: sanitizeRepoFilePath(f.path),
    content: f.content,
  }));

  // Resolve current remote head ref
  let parentCommitSha: string | null = null;
  let baseTreeSha: string | null = null;

  try {
    const ref = await githubRequest<{ object: { sha: string } }>(
      token,
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
    );
    parentCommitSha = ref.object.sha;

    if (params.expectedParentSha && params.expectedParentSha !== parentCommitSha) {
      throw Object.assign(
        new Error(
          `Remote branch "${branch}" has newer commits (${parentCommitSha.slice(0, 7)}) than your last sync (${params.expectedParentSha.slice(0, 7)}). Pull remote changes and resolve any conflicts first.`
        ),
        { status: 409, code: 'SYNC_CONFLICT' }
      );
    }

    const parentCommit = await githubRequest<{ tree: { sha: string } }>(
      token,
      `/repos/${owner}/${repo}/git/commits/${parentCommitSha}`
    );
    baseTreeSha = parentCommit.tree.sha;
  } catch (err) {
    const e = err as Error & { status?: number; code?: string };
    if (e.code === 'SYNC_CONFLICT') throw err;
    if (e.status !== 404 && e.status !== 409) throw err;
  }

  // Create blobs for all local files in small batches
  const syncedFileShas: Record<string, string> = {};
  const treeEntries: Array<{
    path: string;
    mode: '100644';
    type: 'blob';
    sha: string | null;
  }> = [];

  for (let i = 0; i < sanitizedFiles.length; i += 8) {
    const batch = sanitizedFiles.slice(i, i + 8);
    const createdBlobs = await Promise.all(
      batch.map(async (file) => {
        const blob = await githubRequest<{ sha: string }>(
          token,
          `/repos/${owner}/${repo}/git/blobs`,
          {
            method: 'POST',
            body: JSON.stringify({
              content: Buffer.from(file.content, 'utf8').toString('base64'),
              encoding: 'base64',
            }),
          }
        );
        return { path: file.path, sha: blob.sha };
      })
    );
    for (const b of createdBlobs) {
      syncedFileShas[b.path] = b.sha;
      treeEntries.push({
        path: b.path,
        mode: '100644',
        type: 'blob',
        sha: b.sha,
      });
    }
  }

  for (const delPath of deletedPaths) {
    treeEntries.push({
      path: delPath,
      mode: '100644',
      type: 'blob',
      sha: null,
    });
  }

  // Note: If the repository was completely empty, seed via Contents API first if needed,
  // otherwise create tree + commit + ref update directly.
  if (!parentCommitSha) {
    const first = sanitizedFiles[0] ?? {
      path: 'README.md',
      content: `# ${repo}\n\nInitialized by ProjectForge AI.\n`,
    };
    const encoded = first.path.split('/').map(encodeURIComponent).join('/');
    await githubRequest(token, `/repos/${owner}/${repo}/contents/${encoded}`, {
      method: 'PUT',
      body: JSON.stringify({
        message: 'chore: initialize repository',
        content: Buffer.from(first.content, 'utf8').toString('base64'),
        branch,
      }),
    });
    const refAfterInit = await githubRequest<{ object: { sha: string } }>(
      token,
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
    );
    parentCommitSha = refAfterInit.object.sha;
    const parentCommit = await githubRequest<{ tree: { sha: string } }>(
      token,
      `/repos/${owner}/${repo}/git/commits/${parentCommitSha}`
    );
    baseTreeSha = parentCommit.tree.sha;
  }

  const createdTree = await githubRequest<{ sha: string }>(
    token,
    `/repos/${owner}/${repo}/git/trees`,
    {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
    }
  );

  const createdCommit = await githubRequest<{ sha: string }>(
    token,
    `/repos/${owner}/${repo}/git/commits`,
    {
      method: 'POST',
      body: JSON.stringify({
        message: commitMessage,
        tree: createdTree.sha,
        parents: [parentCommitSha],
      }),
    }
  );

  await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        sha: createdCommit.sha,
        force: false,
      }),
    }
  );

  return {
    commitSha: createdCommit.sha,
    shortSha: createdCommit.sha.slice(0, 7),
    treeSha: createdTree.sha,
    filesCount: treeEntries.length,
    syncedFileShas,
  };
}
