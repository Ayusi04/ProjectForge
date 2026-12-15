import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  FileCode,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  Github,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { GitHubConnectModal } from '../components/github/GitHubConnectModal';
import { GitSyncReviewModal } from '../components/github/GitSyncReviewModal';
import { Modal } from '../components/ui/Modal';
import {
  compareRepoBranches,
  computeWorkspaceSyncDiff,
  createGitHubRepo,
  createRepoBranch,
  deleteRepoBranch,
  disconnectGitHubAccount,
  fetchGitHubAuthStatus,
  fetchGitHubRepos,
  fetchRepoBranches,
  fetchRepoCommits,
  fetchRepoFileContent,
  fetchRepoTree,
  importGitHubRepo,
  pullRepoBranchSnapshot,
  pushProjectToGitHub,
  updateDefaultBranch,
} from '../services/githubService';
import type {
  GitDiffItem,
  GitHubAuthStatus,
  GitHubBranch,
  GitHubCommit,
  GitHubCompareResult,
  GitHubRepo,
  GitHubTreeEntry,
  Project,
  ProjectGitHubLink,
  RemoteGitHubFile,
} from '../types';

interface GitHubPageProps {
  connected: boolean;
  repos: GitHubRepo[];
  projects: Project[];
  onSetConnected: (connected: boolean) => void;
  onUpdateRepo: (repoId: string, updater: (repo: GitHubRepo) => GitHubRepo) => void;
  onLinkProjectToRepo: (projectId: string, link: ProjectGitHubLink | undefined) => void;
  onMarkProjectGitSynced: (
    projectId: string,
    info: { commitSha: string; branch: string; syncedFileShas: Record<string, string> }
  ) => void;
  onApplyPulledFiles: (
    projectId: string,
    resolvedFiles: Array<{ path: string; content: string }>,
    meta: {
      commitSha: string;
      branch: string;
      syncedFileShas: Record<string, string>;
      summary?: string;
    }
  ) => void;
}

type RepoTab = 'sync' | 'branches' | 'files' | 'commits';

export function GitHubPage({
  repos: fallbackRepos,
  projects,
  onSetConnected,
  onLinkProjectToRepo,
  onMarkProjectGitSynced,
  onApplyPulledFiles,
}: GitHubPageProps) {
  const [authStatus, setAuthStatus] = useState<GitHubAuthStatus>({
    configured: false,
    clientIdConfigured: false,
    clientSecretConfigured: false,
    connected: false,
    user: null,
    callbackUrl: `${window.location.origin}/auth/callback`,
  });
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [liveRepos, setLiveRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState<string>(fallbackRepos[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<RepoTab>('sync');

  // Repo details for selected live repository
  const [branches, setBranches] = useState<GitHubBranch[]>([]);
  const [activeBranch, setActiveBranch] = useState<string>('main');
  const [commits, setCommits] = useState<GitHubCommit[]>([]);
  const [treeEntries, setTreeEntries] = useState<GitHubTreeEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Branch create / delete / compare
  const [newBranchName, setNewBranchName] = useState('');
  const [confirmDeleteBranch, setConfirmDeleteBranch] = useState<string | null>(null);
  const [compareBaseBranch, setCompareBaseBranch] = useState('main');
  const [compareResult, setCompareResult] = useState<GitHubCompareResult | null>(null);

  // Create & Import repo modals
  const [createRepoOpen, setCreateRepoOpen] = useState(false);
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoDesc, setNewRepoDesc] = useState('');
  const [newRepoPrivate, setNewRepoPrivate] = useState(true);
  const [importRepoOpen, setImportRepoOpen] = useState(false);
  const [importRepoName, setImportRepoName] = useState('');

  // Project sync & review modal
  const [linkProjectId, setLinkProjectId] = useState<string>(projects[0]?.id ?? '');
  const [syncModalState, setSyncModalState] = useState<{
    open: boolean;
    mode: 'push' | 'pull';
    diffs: GitDiffItem[];
    remoteFiles: RemoteGitHubFile[];
    remoteCommitSha: string;
  } | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const displayedRepos = authStatus.connected ? liveRepos : fallbackRepos;
  const selectedRepo =
    displayedRepos.find((r) => r.id === selectedRepoId) ?? displayedRepos[0];

  const getOwnerAndRepo = (repo: GitHubRepo) => {
    const parts = repo.fullName.split('/');
    return {
      owner: repo.owner || parts[0] || '',
      name: repo.name || parts[1] || '',
    };
  };

  const loadRepositories = useCallback(async () => {
    setLoadingRepos(true);
    setBannerError(null);
    try {
      const res = await fetchGitHubRepos();
      if (!res.ok || !res.data) {
        setBannerError(res.error || 'Failed to load GitHub repositories.');
        return;
      }
      setLiveRepos(res.data.repos);
      if (res.data.repos.length > 0) {
        setSelectedRepoId((prev) =>
          res.data!.repos.some((r) => r.id === prev) ? prev : res.data!.repos[0].id
        );
      }
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    const status = await fetchGitHubAuthStatus();
    setAuthStatus(status);
    onSetConnected(status.connected);
    if (status.connected) {
      await loadRepositories();
    } else {
      setLiveRepos([]);
    }
  }, [loadRepositories, onSetConnected]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const loadRepoDetails = useCallback(
    async (repo: GitHubRepo, branchOverride?: string) => {
      if (!authStatus.connected) {
        setBranches(repo.branches);
        setCommits(repo.commits);
        setActiveBranch(branchOverride || repo.defaultBranch);
        setTreeEntries([]);
        setSelectedFile(null);
        return;
      }

      const { owner, name } = getOwnerAndRepo(repo);
      if (!owner || !name) return;

      setLoadingDetail(true);
      setBannerError(null);
      try {
        const branchToUse = branchOverride || repo.defaultBranch || 'main';
        setActiveBranch(branchToUse);
        setCompareBaseBranch(repo.defaultBranch || 'main');

        const [branchRes, commitRes, treeRes] = await Promise.all([
          fetchRepoBranches(owner, name, repo.defaultBranch),
          fetchRepoCommits(owner, name, branchToUse),
          fetchRepoTree(owner, name, branchToUse),
        ]);

        if (branchRes.ok && branchRes.data) {
          setBranches(branchRes.data.branches);
        }
        if (commitRes.ok && commitRes.data) {
          setCommits(commitRes.data.commits);
        } else {
          setCommits([]);
        }
        if (treeRes.ok && treeRes.data) {
          setTreeEntries(treeRes.data.entries.filter((e) => e.type === 'blob'));
        } else {
          setTreeEntries([]);
        }
        setSelectedFile(null);
        setCompareResult(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [authStatus.connected]
  );

  useEffect(() => {
    if (selectedRepo) {
      void loadRepoDetails(selectedRepo);
    }
  }, [selectedRepo?.id, authStatus.connected]);

  const handleDisconnect = async () => {
    await disconnectGitHubAccount();
    setAuthStatus((prev) => ({ ...prev, connected: false, user: null }));
    onSetConnected(false);
    setLiveRepos([]);
    setBannerSuccess('Disconnected GitHub account.');
  };

  const handleCreateRepo = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setBannerError(null);
    const res = await createGitHubRepo({
      name: newRepoName.trim(),
      description: newRepoDesc.trim(),
      isPrivate: newRepoPrivate,
    });
    if (!res.ok || !res.data) {
      setBannerError(res.error || 'Failed to create repository.');
      return;
    }
    setLiveRepos((prev) => [res.data!.repo, ...prev]);
    setSelectedRepoId(res.data.repo.id);
    setCreateRepoOpen(false);
    setNewRepoName('');
    setNewRepoDesc('');
    setBannerSuccess(`Created repository ${res.data.repo.fullName}.`);
  };

  const handleImportRepo = async (e: FormEvent) => {
    e.preventDefault();
    if (!importRepoName.trim()) return;
    setBannerError(null);
    const res = await importGitHubRepo(importRepoName.trim());
    if (!res.ok || !res.data) {
      setBannerError(res.error || 'Failed to import repository.');
      return;
    }
    setLiveRepos((prev) => {
      const exists = prev.some((r) => r.fullName === res.data!.repo.fullName);
      return exists ? prev : [res.data!.repo, ...prev];
    });
    setSelectedRepoId(res.data.repo.id);
    setImportRepoOpen(false);
    setImportRepoName('');
    setBannerSuccess(`Imported repository ${res.data.repo.fullName}.`);
  };

  const handleCreateBranch = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedRepo || !newBranchName.trim()) return;
    if (!authStatus.connected) {
      setConnectModalOpen(true);
      return;
    }
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setBannerError(null);
    const res = await createRepoBranch(owner, name, newBranchName.trim(), activeBranch);
    if (!res.ok || !res.data) {
      setBannerError(res.error || 'Failed to create branch.');
      return;
    }
    setNewBranchName('');
    setBannerSuccess(`Created branch "${res.data.branch.name}" from "${activeBranch}".`);
    await loadRepoDetails(selectedRepo, res.data.branch.name);
  };

  const handleDeleteBranch = async (branchName: string) => {
    if (!selectedRepo || !authStatus.connected) return;
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setBannerError(null);
    const res = await deleteRepoBranch(owner, name, branchName, true);
    if (!res.ok) {
      setBannerError(res.error || 'Failed to delete branch.');
      return;
    }
    setConfirmDeleteBranch(null);
    setBannerSuccess(`Deleted branch "${branchName}".`);
    await loadRepoDetails(selectedRepo, selectedRepo.defaultBranch);
  };

  const handleSetDefaultBranch = async (branchName: string) => {
    if (!selectedRepo || !authStatus.connected) return;
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setBannerError(null);
    const res = await updateDefaultBranch(owner, name, branchName);
    if (!res.ok || !res.data) {
      setBannerError(res.error || 'Failed to update default branch.');
      return;
    }
    setLiveRepos((prev) =>
      prev.map((r) =>
        r.id === selectedRepo.id ? { ...r, defaultBranch: branchName } : r
      )
    );
    setBannerSuccess(`Updated default branch to "${branchName}".`);
    await loadRepoDetails({ ...selectedRepo, defaultBranch: branchName }, branchName);
  };

  const handleCompareBranches = async () => {
    if (!selectedRepo || !authStatus.connected) return;
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setBannerError(null);
    const res = await compareRepoBranches(owner, name, compareBaseBranch, activeBranch);
    if (!res.ok || !res.data) {
      setBannerError(res.error || 'Failed to compare branches.');
      return;
    }
    setCompareResult(res.data);
  };

  const handleOpenRemoteFile = async (filePath: string) => {
    if (!selectedRepo || !authStatus.connected) return;
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    const res = await fetchRepoFileContent(owner, name, filePath, activeBranch);
    if (res.ok && res.data) {
      setSelectedFile({ path: res.data.path, content: res.data.content });
    } else {
      setBannerError(res.error || 'Failed to load repository file.');
    }
  };

  const linkedProject = projects.find(
    (p) => selectedRepo && p.githubLink?.fullName === selectedRepo.fullName
  );
  const projectToLink = projects.find((p) => p.id === linkProjectId) ?? projects[0];

  const handleLinkProject = () => {
    if (!selectedRepo || !projectToLink) return;
    if (!authStatus.connected) {
      setConnectModalOpen(true);
      return;
    }
    const { owner, name } = getOwnerAndRepo(selectedRepo);
    onLinkProjectToRepo(projectToLink.id, {
      fullName: selectedRepo.fullName,
      owner,
      repo: name,
      branch: activeBranch,
    });
    setBannerSuccess(`Linked "${projectToLink.name}" to ${selectedRepo.fullName} (${activeBranch}).`);
  };

  const handleOpenSyncReview = async (mode: 'push' | 'pull') => {
    if (!selectedRepo) return;
    if (!authStatus.connected) {
      setConnectModalOpen(true);
      return;
    }
    const targetProject = linkedProject ?? projectToLink;
    if (!targetProject) return;

    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setBannerError(null);
    setIsSyncing(true);
    try {
      const pullRes = await pullRepoBranchSnapshot(owner, name, activeBranch);
      if (!pullRes.ok || !pullRes.data) {
        setBannerError(pullRes.error || 'Failed to fetch remote branch state.');
        return;
      }

      const diffs = computeWorkspaceSyncDiff({
        localFiles: targetProject.files,
        remoteFiles: pullRes.data.files,
        lastSyncedShas: targetProject.githubLink?.syncedFileShas,
      });

      setSyncError(null);
      setSyncModalState({
        open: true,
        mode,
        diffs,
        remoteFiles: pullRes.data.files,
        remoteCommitSha: pullRes.data.commitSha,
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmPush = async ({
    commitMessage,
    resolvedDiffs,
    approvedDestructive,
  }: {
    commitMessage: string;
    resolvedDiffs: GitDiffItem[];
    approvedDestructive: boolean;
  }) => {
    if (!selectedRepo || !syncModalState) return;
    const targetProject = linkedProject ?? projectToLink;
    if (!targetProject) return;

    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setIsSyncing(true);
    setSyncError(null);
    try {
      // Build final file set honoring any conflict resolutions
      const conflictAcceptRemote = new Map(
        resolvedDiffs
          .filter((d) => d.status === 'conflict' && d.resolution === 'remote')
          .map((d) => [d.path, d.remoteContent ?? ''])
      );

      const filesToPush = targetProject.files.map((f) => ({
        path: f.path,
        content: conflictAcceptRemote.has(f.path)
          ? conflictAcceptRemote.get(f.path)!
          : f.content,
      }));

      const deletedPaths = approvedDestructive
        ? resolvedDiffs.filter((d) => d.status === 'deleted').map((d) => d.path)
        : [];

      const res = await pushProjectToGitHub({
        owner,
        repo: name,
        branch: activeBranch,
        commitMessage,
        files: filesToPush,
        deletedPaths,
        expectedParentSha: syncModalState.remoteCommitSha || undefined,
        approvedDestructive,
      });

      if (!res.ok || !res.data) {
        setSyncError(res.error || 'Failed to push commit to GitHub.');
        return;
      }

      if (!linkedProject) {
        onLinkProjectToRepo(targetProject.id, {
          fullName: selectedRepo.fullName,
          owner,
          repo: name,
          branch: activeBranch,
        });
      }

      onMarkProjectGitSynced(targetProject.id, {
        commitSha: res.data.commitSha,
        branch: activeBranch,
        syncedFileShas: res.data.syncedFileShas,
      });

      setSyncModalState(null);
      setBannerSuccess(
        `Pushed commit ${res.data.shortSha} to ${selectedRepo.fullName} (${activeBranch}).`
      );
      await loadRepoDetails(selectedRepo, activeBranch);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmPull = async (resolvedDiffs: GitDiffItem[]) => {
    if (!selectedRepo || !syncModalState) return;
    const targetProject = linkedProject ?? projectToLink;
    if (!targetProject) return;

    const { owner, name } = getOwnerAndRepo(selectedRepo);
    setIsSyncing(true);
    setSyncError(null);
    try {
      const keepLocalConflictMap = new Map(
        resolvedDiffs
          .filter((d) => d.status === 'conflict' && d.resolution === 'local')
          .map((d) => [d.path, d.localContent ?? ''])
      );

      const resolvedFiles = syncModalState.remoteFiles.map((rf) => ({
        path: rf.path,
        content: keepLocalConflictMap.has(rf.path)
          ? keepLocalConflictMap.get(rf.path)!
          : rf.content,
      }));

      const syncedFileShas: Record<string, string> = {};
      for (const rf of syncModalState.remoteFiles) {
        syncedFileShas[rf.path] = rf.sha;
      }

      if (!linkedProject) {
        onLinkProjectToRepo(targetProject.id, {
          fullName: selectedRepo.fullName,
          owner,
          repo: name,
          branch: activeBranch,
        });
      }

      onApplyPulledFiles(targetProject.id, resolvedFiles, {
        commitSha: syncModalState.remoteCommitSha,
        branch: activeBranch,
        syncedFileShas,
        summary: `Pulled ${resolvedFiles.length} file(s) from ${selectedRepo.fullName}@${activeBranch}`,
      });

      setSyncModalState(null);
      setBannerSuccess(
        `Synchronized ${resolvedFiles.length} file(s) from ${selectedRepo.fullName} (${activeBranch}).`
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const syncStatusLabel = !authStatus.connected
    ? 'OAuth Not Connected'
    : !linkedProject
      ? 'Not Linked'
      : linkedProject.files.some((f) => f.modified)
        ? 'Local Changes Ready'
        : linkedProject.githubLink?.lastSyncedCommitSha
          ? `Synced (${linkedProject.githubLink.lastSyncedCommitSha.slice(0, 7)})`
          : 'Linked · Initial Sync Recommended';

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="max-w-6xl mx-auto space-y-6"
    >
      {/* Header & Connected Account */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
            GitHub Integration
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Connect your GitHub account, manage repositories and branches, browse code, and sync
            ProjectForge projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {authStatus.connected && authStatus.user ? (
            <div className="inline-flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[#101525] border border-white/10">
              {authStatus.user.avatarUrl && (
                <img
                  src={authStatus.user.avatarUrl}
                  alt={authStatus.user.login}
                  className="w-6 h-6 rounded-full object-cover"
                />
              )}
              <div className="text-xs">
                <div className="font-medium text-slate-100">@{authStatus.user.login}</div>
                <div className="text-[11px] text-emerald-400">Connected</div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
              >
                <LogOut className="w-3 h-3" aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConnectModalOpen(true)}
              className="btn-purple-gradient inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl text-white transition-all whitespace-nowrap"
            >
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Connect GitHub Account</span>
            </button>
          )}
        </div>
      </div>

      {/* Unconfigured / Disconnected Banner */}
      {!authStatus.connected && (
        <div className="p-5 rounded-2xl card-glass-purple flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-sm font-semibold text-white">
              {authStatus.configured
                ? 'GitHub OAuth Ready · Account Not Connected'
                : 'GitHub OAuth: Not Configured'}
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              {authStatus.configured
                ? 'Authorize your GitHub account via OAuth to list your repositories, create branches, pull files, and push commits.'
                : 'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets, then authorize your GitHub account. Sample repository blueprints are shown below in the meantime.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="px-4 py-2 text-xs font-medium text-[#38BDF8] bg-[#38BDF8]/10 border border-[#38BDF8]/30 rounded-xl hover:bg-[#38BDF8]/20 whitespace-nowrap shrink-0 transition-colors shadow-sm"
          >
            {authStatus.configured ? 'Connect GitHub' : 'OAuth Setup Instructions'}
          </button>
        </div>
      )}

      {bannerError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          <span>{bannerError}</span>
        </div>
      )}

      {bannerSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {bannerSuccess}
        </div>
      )}

      {/* Main Repository Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Repository List + Create/Import */}
        <div className="lg:col-span-4 rounded-2xl card-glass-purple overflow-hidden self-start">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-200">
              {authStatus.connected ? `Your Repositories (${displayedRepos.length})` : 'Repository Blueprints'}
            </span>
            <div className="flex items-center gap-1">
              {authStatus.connected && (
                <button
                  type="button"
                  onClick={loadRepositories}
                  disabled={loadingRepos}
                  aria-label="Refresh repositories"
                  className="p-1 text-slate-400 hover:text-white rounded"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={() => (authStatus.connected ? setImportRepoOpen(true) : setConnectModalOpen(true))}
                className="px-2.5 py-1 text-[11px] text-slate-300 bg-[#080B14] border border-white/10 hover:border-[#8B5CF6]/40 rounded-lg transition-colors"
              >
                Import
              </button>
              <button
                type="button"
                onClick={() => (authStatus.connected ? setCreateRepoOpen(true) : setConnectModalOpen(true))}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] transition-colors"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>New</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-white/[0.06] max-h-[540px] overflow-y-auto">
            {displayedRepos.map((repo) => {
              const isLinked = projects.some((p) => p.githubLink?.fullName === repo.fullName);
              return (
                <button
                  key={repo.id}
                  type="button"
                  onClick={() => setSelectedRepoId(repo.id)}
                  className={`w-full text-left p-4 transition-colors ${
                    selectedRepo?.id === repo.id
                      ? 'bg-gradient-to-r from-[#8B5CF6]/15 to-transparent border-l-2 border-[#8B5CF6]'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-white truncate">
                      {repo.fullName}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 shrink-0">
                      {repo.visibility === 'Private' ? (
                        <Lock className="w-3 h-3 text-amber-400" aria-hidden="true" />
                      ) : (
                        <Unlock className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                      )}
                      <span>{repo.visibility}</span>
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1.5 flex flex-wrap items-center gap-2">
                    <span>{repo.language}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{repo.defaultBranch}</span>
                    {isLinked && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#38BDF8]">Linked</span>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Repository Inspector & Git Operations */}
        {selectedRepo && (
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {/* Repo Summary Header + Branch Selector */}
            <div className="p-5 rounded-2xl card-glass-purple space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="w-4 h-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                    <h2 className="font-mono text-sm font-semibold text-white truncate">
                      {selectedRepo.fullName}
                    </h2>
                    {selectedRepo.htmlUrl && (
                      <a
                        href={selectedRepo.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="Open on GitHub"
                        className="text-slate-400 hover:text-[#38BDF8]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  {selectedRepo.description && (
                    <p className="text-xs text-slate-400 mt-1">{selectedRepo.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#080B14] border border-white/10">
                    <GitBranch className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <select
                      aria-label="Select branch"
                      value={activeBranch}
                      onChange={(e) => void loadRepoDetails(selectedRepo, e.target.value)}
                      className="bg-transparent text-xs font-mono text-slate-100 focus:outline-none"
                    >
                      {(branches.length > 0 ? branches : selectedRepo.branches).map((b) => (
                        <option key={b.name} value={b.name} className="bg-[#101525]">
                          {b.name} {b.name === selectedRepo.defaultBranch ? '(default)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleOpenSyncReview('pull')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#080B14] border border-white/10 hover:border-[#8B5CF6]/45 rounded-xl transition-colors"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pull</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void handleOpenSyncReview('push')}
                    className="btn-purple-gradient inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white rounded-xl shadow-sm"
                  >
                    <ArrowUpFromLine className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Commit &amp; Push</span>
                  </button>
                </div>
              </div>

              {/* Sub-tabs */}
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080B14]/85 border border-white/10 overflow-x-auto">
                {(
                  [
                    { id: 'sync', label: 'Project Sync & Changes' },
                    { id: 'branches', label: 'Branches & Compare' },
                    { id: 'files', label: 'Repository Files' },
                    { id: 'commits', label: 'Commit History' },
                  ] as const
                ).map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`relative px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                        active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="githubPageTabPill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#8B5CF6]/25 to-[#38BDF8]/15 border border-[#8B5CF6]/40"
                        />
                      )}
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {loadingDetail && (
              <div className="p-4 rounded-2xl card-glass-purple text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#8B5CF6]" aria-hidden="true" />
                <span>Loading repository metadata from GitHub...</span>
              </div>
            )}

            {/* TAB 1: PROJECT SYNCHRONIZATION */}
            {activeTab === 'sync' && (
              <div className="p-5 rounded-2xl card-glass-purple space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-medium text-white">
                      ProjectForge Synchronization
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Link a ProjectForge project to sync files, inspect diffs, resolve conflicts,
                      and push commits.
                    </p>
                  </div>
                  <span className="text-xs font-mono text-[#38BDF8]">{syncStatusLabel}</span>
                </div>

                {linkedProject ? (
                  <div className="p-4 rounded-xl bg-[#080B14]/85 border border-white/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-slate-400">Linked Project: </span>
                        <span className="font-medium text-white">{linkedProject.name}</span>
                        <span className="text-slate-500 ml-2 font-mono">
                          ({linkedProject.files.length} files)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onLinkProjectToRepo(linkedProject.id, undefined)}
                        className="text-slate-400 hover:text-rose-400 text-[11px]"
                      >
                        Unlink Repository
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-slate-400">
                        Modified / Tracked Local Files
                      </div>
                      <div className="max-h-44 overflow-y-auto divide-y divide-white/[0.06] rounded-lg border border-white/10">
                        {linkedProject.files.map((file) => (
                          <div
                            key={file.id}
                            className="px-3 py-2 flex items-center justify-between text-xs"
                          >
                            <span className="font-mono text-slate-200 flex items-center gap-1.5">
                              <FileCode className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                              {file.path}
                            </span>
                            <span
                              className={`text-[11px] ${
                                file.modified ? 'text-amber-300' : 'text-slate-500'
                              }`}
                            >
                              {file.modified ? 'Modified' : 'Tracked'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#080B14]/85 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-1">
                      <Link2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <select
                        aria-label="Select ProjectForge project to link"
                        value={linkProjectId}
                        onChange={(e) => setLinkProjectId(e.target.value)}
                        className="flex-1 bg-[#101525] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-[#8B5CF6]"
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.framework})
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleLinkProject}
                      className="btn-purple-gradient px-3.5 py-1.5 text-xs font-medium text-white rounded-lg shrink-0"
                    >
                      Link Project to Repo
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: BRANCHES & COMPARE */}
            {activeTab === 'branches' && (
              <div className="space-y-5">
                <div className="p-5 rounded-2xl card-glass-purple space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-medium text-white">Branch Management</h3>
                    <form onSubmit={handleCreateBranch} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="feat/profile-page"
                        className="px-3 py-1.5 text-xs font-mono rounded-lg bg-[#080B14] border border-white/10 text-slate-100 focus:outline-none focus:border-[#8B5CF6]"
                      />
                      <button
                        type="submit"
                        className="btn-purple-gradient inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Create from {activeBranch}</span>
                      </button>
                    </form>
                  </div>

                  <div className="divide-y divide-white/[0.06] rounded-xl bg-[#080B14]/85 border border-white/10">
                    {(branches.length > 0 ? branches : selectedRepo.branches).map((b) => {
                      const isDef = b.name === selectedRepo.defaultBranch;
                      return (
                        <div
                          key={b.name}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 font-mono">
                            <GitBranch className="w-3.5 h-3.5 text-[#8B5CF6]" aria-hidden="true" />
                            <button
                              type="button"
                              onClick={() => void loadRepoDetails(selectedRepo, b.name)}
                              className={
                                activeBranch === b.name
                                  ? 'text-[#38BDF8] font-semibold'
                                  : 'text-slate-200 hover:text-white'
                              }
                            >
                              {b.name}
                            </button>
                            {isDef && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                                default
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {authStatus.connected && !isDef && (
                              <button
                                type="button"
                                onClick={() => void handleSetDefaultBranch(b.name)}
                                className="px-2 py-1 text-[11px] text-slate-300 rounded border border-white/10 hover:bg-white/5"
                              >
                                Set Default
                              </button>
                            )}
                            {authStatus.connected && !isDef && (
                              confirmDeleteBranch === b.name ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteBranch(b.name)}
                                    className="px-2 py-1 text-[11px] bg-rose-600 text-white rounded"
                                  >
                                    Confirm Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBranch(null)}
                                    className="text-[11px] text-slate-400 px-1"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteBranch(b.name)}
                                  aria-label={`Delete branch ${b.name}`}
                                  className="p-1 text-slate-500 hover:text-rose-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Compare Branches */}
                <div className="p-5 rounded-2xl card-glass-purple space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <GitCompare className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                      <span>Compare Changes</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <select
                        value={compareBaseBranch}
                        onChange={(e) => setCompareBaseBranch(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#080B14] border border-white/10 font-mono text-slate-200"
                      >
                        {(branches.length > 0 ? branches : selectedRepo.branches).map((b) => (
                          <option key={b.name} value={b.name}>
                            base: {b.name}
                          </option>
                        ))}
                      </select>
                      <span className="text-slate-500">...</span>
                      <span className="px-2.5 py-1.5 rounded-lg bg-[#080B14] border border-white/10 font-mono text-[#8B5CF6]">
                        head: {activeBranch}
                      </span>
                      <button
                        type="button"
                        disabled={!authStatus.connected}
                        onClick={handleCompareBranches}
                        className="px-3 py-1.5 rounded-lg bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 hover:bg-[#8B5CF6]/30 text-white disabled:opacity-40 transition-colors"
                      >
                        Compare
                      </button>
                    </div>
                  </div>

                  {compareResult && (
                    <div className="space-y-3 text-xs">
                      <div className="text-slate-400">
                        Status: <span className="text-slate-100 font-mono">{compareResult.status}</span> ·{' '}
                        {compareResult.aheadBy} ahead, {compareResult.behindBy} behind ·{' '}
                        {compareResult.files.length} changed file(s)
                      </div>
                      {compareResult.files.map((f) => (
                        <div
                          key={f.filename}
                          className="rounded-xl bg-[#080B14] border border-white/10 overflow-hidden"
                        >
                          <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between font-mono">
                            <span className="text-slate-200">{f.filename}</span>
                            <span className="text-[11px]">
                              <span className="text-emerald-400">+{f.additions}</span>{' '}
                              <span className="text-rose-400">-{f.deletions}</span>
                            </span>
                          </div>
                          {f.patch && (
                            <pre className="p-3 text-[11px] font-mono text-slate-400 overflow-x-auto max-h-40">
                              <code>{f.patch}</code>
                            </pre>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: REPOSITORY FILE BROWSER */}
            {activeTab === 'files' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5 rounded-2xl card-glass-purple overflow-hidden max-h-96 overflow-y-auto">
                  <div className="px-4 py-2.5 border-b border-white/10 text-xs font-medium text-slate-300">
                    Files on {activeBranch} ({treeEntries.length})
                  </div>
                  {!authStatus.connected ? (
                    <div className="p-4 text-xs text-slate-500">
                      Connect GitHub OAuth to browse live repository files.
                    </div>
                  ) : treeEntries.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500">No files found on this branch.</div>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {treeEntries.map((entry) => (
                        <button
                          key={entry.path}
                          type="button"
                          onClick={() => void handleOpenRemoteFile(entry.path)}
                          className={`w-full text-left px-3.5 py-2 text-xs font-mono truncate flex items-center gap-2 transition-colors ${
                            selectedFile?.path === entry.path
                              ? 'bg-[#8B5CF6]/20 text-white'
                              : 'text-slate-300 hover:bg-white/[0.04]'
                          }`}
                        >
                          <FileCode className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                          <span className="truncate">{entry.path}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="md:col-span-7 rounded-2xl card-glass-purple overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-white/10 text-xs font-mono text-slate-300">
                    {selectedFile ? selectedFile.path : 'Select a file to inspect'}
                  </div>
                  <pre className="p-4 text-xs font-mono text-slate-300 bg-[#080B14] overflow-auto max-h-80">
                    <code>
                      {selectedFile
                        ? selectedFile.content
                        : '// Choose any file from the branch tree to view its contents.'}
                    </code>
                  </pre>
                </div>
              </div>
            )}

            {/* TAB 4: COMMIT HISTORY */}
            {activeTab === 'commits' && (
              <div className="rounded-2xl card-glass-purple overflow-hidden">
                <div className="px-5 py-3.5 border-b border-white/10 text-xs font-medium text-slate-300">
                  Commit History ({activeBranch})
                </div>
                <div className="divide-y divide-white/[0.06]">
                  {(commits.length > 0 ? commits : selectedRepo.commits).map((commit) => (
                    <div
                      key={commit.sha}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <GitCommitHorizontal
                          className="w-4 h-4 text-[#8B5CF6] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-100 truncate">
                            {commit.message}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {commit.author} · {commit.branch}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-xs shrink-0">
                        <span className="font-mono text-slate-400">{commit.sha}</span>
                        <span className="text-slate-500">{commit.timestamp}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Repository Modal */}
      <Modal
        open={createRepoOpen}
        onClose={() => setCreateRepoOpen(false)}
        title="Create GitHub Repository"
        subtitle="Creates a new repository directly in your connected GitHub account."
      >
        <form onSubmit={handleCreateRepo} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Repository Name</label>
            <input
              type="text"
              required
              value={newRepoName}
              onChange={(e) => setNewRepoName(e.target.value)}
              placeholder="my-projectforge-app"
              className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-[#080B14] border border-white/10 text-slate-100 focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Description</label>
            <input
              type="text"
              value={newRepoDesc}
              onChange={(e) => setNewRepoDesc(e.target.value)}
              placeholder="Full-stack web application built with ProjectForge AI"
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080B14] border border-white/10 text-slate-100 focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <div className="flex gap-3 text-xs">
            <label className="flex-1 flex items-center gap-2 p-2.5 rounded-xl bg-[#080B14] border border-white/10 cursor-pointer">
              <input
                type="radio"
                checked={newRepoPrivate}
                onChange={() => setNewRepoPrivate(true)}
                className="accent-[#8B5CF6]"
              />
              <span>Private</span>
            </label>
            <label className="flex-1 flex items-center gap-2 p-2.5 rounded-xl bg-[#080B14] border border-white/10 cursor-pointer">
              <input
                type="radio"
                checked={!newRepoPrivate}
                onChange={() => setNewRepoPrivate(false)}
                className="accent-[#8B5CF6]"
              />
              <span>Public</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCreateRepoOpen(false)}
              className="px-4 py-2 text-xs text-slate-300 rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-purple-gradient px-4 py-2 text-xs font-medium text-white rounded-xl"
            >
              Create Repository
            </button>
          </div>
        </form>
      </Modal>

      {/* Import Existing Repository Modal */}
      <Modal
        open={importRepoOpen}
        onClose={() => setImportRepoOpen(false)}
        title="Import Existing Repository"
        subtitle="Enter an owner/repo slug or GitHub repository URL you have access to."
      >
        <form onSubmit={handleImportRepo} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Repository (owner/repo or URL)
            </label>
            <input
              type="text"
              required
              value={importRepoName}
              onChange={(e) => setImportRepoName(e.target.value)}
              placeholder="owner/repository-name"
              className="w-full px-3.5 py-2 text-sm font-mono rounded-xl bg-[#080B14] border border-white/10 text-slate-100 focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportRepoOpen(false)}
              className="px-4 py-2 text-xs text-slate-300 rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-purple-gradient px-4 py-2 text-xs font-medium text-white rounded-xl"
            >
              Import Repository
            </button>
          </div>
        </form>
      </Modal>

      <GitHubConnectModal
        open={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        authStatus={authStatus}
        onAuthChanged={(next) => {
          setAuthStatus(next);
          onSetConnected(next.connected);
          if (next.connected) {
            void loadRepositories();
          }
        }}
      />

      {syncModalState && selectedRepo && (
        <GitSyncReviewModal
          open={syncModalState.open}
          mode={syncModalState.mode}
          repoFullName={selectedRepo.fullName}
          branch={activeBranch}
          diffs={syncModalState.diffs}
          isSubmitting={isSyncing}
          error={syncError}
          onClose={() => setSyncModalState(null)}
          onConfirmPush={handleConfirmPush}
          onConfirmPull={handleConfirmPull}
        />
      )}
    </motion.div>
  );
}
