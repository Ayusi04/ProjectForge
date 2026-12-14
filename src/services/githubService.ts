import type { GitHubCommit, GitHubRepo } from '../types';

export interface GitSyncActionResult {
  ok: boolean;
  message: string;
  newCommit?: GitHubCommit;
}

/**
 * Modular GitHub Integration Service.
 * Simulates UI state transitions (branch selection, commit staging preview)
 * while clearly communicating that GitHub OAuth / remote push requires backend wiring.
 */
export async function previewGitAction(params: {
  action: 'push' | 'pull' | 'connect';
  repo: GitHubRepo;
  branch: string;
  commitMessage?: string;
}): Promise<GitSyncActionResult> {
  await new Promise((resolve) => setTimeout(resolve, 420));

  if (params.action === 'connect') {
    return {
      ok: true,
      message: 'GitHub UI preview connected. Configure a GitHub App / OAuth callback on the backend for live repository access.',
    };
  }

  if (params.action === 'pull') {
    return {
      ok: true,
      message: `Preview checked ${params.repo.fullName} (${params.branch}): workspace matches latest local snapshot. Live git fetch requires backend integration.`,
    };
  }

  const sha = Math.random().toString(16).slice(2, 9);
  return {
    ok: true,
    message: `Staged local commit ${sha} on "${params.branch}" in UI preview. Connect GitHub integration to push to remote.`,
    newCommit: {
      sha,
      message: params.commitMessage?.trim() || 'chore(workspace): stage local editor changes',
      author: 'Daniel Vance (Local Preview)',
      timestamp: 'Just now',
      branch: params.branch,
      filesChanged: 1,
    },
  };
}
