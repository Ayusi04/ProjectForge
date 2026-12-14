import { useState, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  GitBranch,
  GitCommitHorizontal,
  Info,
  Link2,
  Plus,
} from 'lucide-react';
import { previewGitAction } from '../services/githubService';
import type { GitHubRepo } from '../types';

interface GitHubPageProps {
  connected: boolean;
  repos: GitHubRepo[];
  onSetConnected: (connected: boolean) => void;
  onUpdateRepo: (repoId: string, updater: (repo: GitHubRepo) => GitHubRepo) => void;
}

export function GitHubPage({
  connected,
  repos,
  onSetConnected,
  onUpdateRepo,
}: GitHubPageProps) {
  const [selectedRepoId, setSelectedRepoId] = useState<string>(repos[0]?.id ?? '');
  const [activeBranch, setActiveBranch] = useState<string>(repos[0]?.defaultBranch ?? 'main');
  const [newBranchName, setNewBranchName] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const selectedRepo = repos.find((r) => r.id === selectedRepoId) ?? repos[0];

  const handleSelectRepo = (repo: GitHubRepo) => {
    setSelectedRepoId(repo.id);
    setActiveBranch(repo.defaultBranch);
    setActionNotice(null);
  };

  const handleConnectToggle = async () => {
    setIsSyncing(true);
    try {
      if (!connected && selectedRepo) {
        const res = await previewGitAction({
          action: 'connect',
          repo: selectedRepo,
          branch: activeBranch,
        });
        onSetConnected(true);
        setActionNotice(res.message);
      } else {
        onSetConnected(false);
        setActionNotice('Disconnected GitHub UI preview.');
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCreateBranch = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !newBranchName.trim()) return;
    const clean = newBranchName.trim().replace(/\s+/g, '-');
    onUpdateRepo(selectedRepo.id, (r) => ({
      ...r,
      branches: [
        ...r.branches,
        { name: clean, isDefault: false, ahead: 0, behind: 0, lastCommitAt: 'Just now' },
      ],
    }));
    setActiveBranch(clean);
    setNewBranchName('');
    setActionNotice(`Created local preview branch "${clean}".`);
  };

  const handleGitAction = async (action: 'push' | 'pull') => {
    if (!selectedRepo) return;
    setIsSyncing(true);
    try {
      const result = await previewGitAction({
        action,
        repo: selectedRepo,
        branch: activeBranch,
        commitMessage,
      });
      if (result.newCommit) {
        onUpdateRepo(selectedRepo.id, (r) => ({
          ...r,
          updatedAt: 'Just now',
          commits: [result.newCommit!, ...r.commits],
        }));
        setCommitMessage('');
      }
      setActionNotice(result.message);
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header & Connection Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
            GitHub Integration
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Inspect linked repositories, manage branches, review commit history, and stage sync
            actions.
          </p>
        </div>

        <button
          type="button"
          disabled={isSyncing}
          onClick={handleConnectToggle}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
            connected
              ? 'bg-[#111114] border border-zinc-700 text-zinc-200 hover:bg-zinc-900'
              : 'text-white bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{connected ? 'Disconnect Preview' : 'Connect GitHub Preview'}</span>
        </button>
      </div>

      {!connected && (
        <div className="p-6 rounded-xl bg-[#111114] border border-zinc-800/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              GitHub OAuth Integration Ready
            </h2>
            <p className="text-xs text-zinc-400 max-w-2xl leading-relaxed">
              Remote GitHub push and pull require OAuth app authorization on the server. Enable
              preview mode to inspect repository structure, branches, and commit staging locally.
            </p>
          </div>
          <button
            type="button"
            onClick={handleConnectToggle}
            className="px-4 py-2 text-xs font-medium text-violet-200 bg-violet-500/15 border border-violet-500/40 rounded-lg hover:bg-violet-500/25 whitespace-nowrap shrink-0"
          >
            Enable Repository Preview
          </button>
        </div>
      )}

      {actionNotice && (
        <div className="p-3.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200 flex items-center gap-2.5">
          <Info className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
          <span>{actionNotice}</span>
        </div>
      )}

      {/* Repository Grid & Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Repo List */}
        <div className="lg:col-span-4 rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden self-start">
          <div className="px-4 py-3 border-b border-zinc-800/80 text-xs font-medium text-zinc-300">
            Repositories ({repos.length})
          </div>
          <div className="divide-y divide-zinc-800/70">
            {repos.map((repo) => (
              <button
                key={repo.id}
                type="button"
                onClick={() => handleSelectRepo(repo)}
                className={`w-full text-left p-4 transition-colors ${
                  selectedRepo?.id === repo.id ? 'bg-zinc-800/70' : 'hover:bg-zinc-900/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-zinc-100 truncate">
                    {repo.fullName}
                  </span>
                  <span className="text-[11px] text-zinc-500 shrink-0">{repo.visibility}</span>
                </div>
                <div className="text-[11px] text-zinc-500 mt-1.5 flex items-center gap-2">
                  <span>{repo.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{repo.branches.length} branches</span>
                  <span aria-hidden="true">·</span>
                  <span>{repo.updatedAt}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Selected Repo Details */}
        {selectedRepo && (
          <div className="lg:col-span-8 space-y-6">
            {/* Branch Management & Sync Actions */}
            <div className="p-5 rounded-xl bg-[#111114] border border-zinc-800/80 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-mono text-sm font-semibold text-zinc-100">
                    {selectedRepo.fullName}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1">
                    Active branch: <span className="font-mono text-zinc-300">{activeBranch}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handleGitAction('pull')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-[#09090B] border border-zinc-800 hover:border-zinc-700 rounded-lg"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pull</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => handleGitAction('push')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500"
                  >
                    <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Stage & Push</span>
                  </button>
                </div>
              </div>

              {/* Commit Message Input */}
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="Commit message for staged preview changes..."
                  aria-label="Commit message"
                  className="flex-1 px-3.5 py-2 text-xs rounded-lg bg-[#09090B] border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
                />
              </div>

              {/* Branch Switcher + Create Branch */}
              <div className="pt-4 border-t border-zinc-800/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-zinc-300">Branches</span>
                  <form onSubmit={handleCreateBranch} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="feat/new-branch"
                      aria-label="New branch name"
                      className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-[#09090B] border border-zinc-800 text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-200 bg-[#09090B] border border-zinc-800 hover:border-zinc-700 rounded-md"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Create</span>
                    </button>
                  </form>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedRepo.branches.map((branch) => (
                    <button
                      key={branch.name}
                      type="button"
                      onClick={() => setActiveBranch(branch.name)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                        activeBranch === branch.name
                          ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                          : 'bg-[#09090B] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <GitBranch className="w-3 h-3" aria-hidden="true" />
                      <span>{branch.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Commit History */}
            <div className="rounded-xl bg-[#111114] border border-zinc-800/80 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-zinc-800/80 text-xs font-medium text-zinc-300">
                Commit History
              </div>
              <div className="divide-y divide-zinc-800/70">
                {selectedRepo.commits.map((commit) => (
                  <div
                    key={commit.sha}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <GitCommitHorizontal
                        className="w-4 h-4 text-violet-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-100 truncate">
                          {commit.message}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          {commit.author} · {commit.branch} · {commit.filesChanged} files
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 text-xs shrink-0">
                      <span className="font-mono text-zinc-400">{commit.sha}</span>
                      <span className="text-zinc-500">{commit.timestamp}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
