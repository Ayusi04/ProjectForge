import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Github,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  fetchGitHubAuthStatus,
  fetchGitHubOAuthUrl,
  isTrustedOAuthOrigin,
} from '../../services/githubService';
import type { GitHubAuthStatus } from '../../types';
import { Modal } from '../ui/Modal';

interface GitHubConnectModalProps {
  open: boolean;
  onClose: () => void;
  authStatus: GitHubAuthStatus;
  onAuthChanged: (next: GitHubAuthStatus) => void;
}

export function GitHubConnectModal({
  open,
  onClose,
  authStatus,
  onAuthChanged,
}: GitHubConnectModalProps) {
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void fetchGitHubAuthStatus().then((status) => {
          onAuthChanged(status);
          if (status.connected) onClose();
        });
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'GitHub authorization failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onAuthChanged, onClose]);

  const handleStartOAuth = async () => {
    setError(null);
    setConnecting(true);

    try {
      const res = await fetchGitHubOAuthUrl();
      if (!res.ok || !res.data?.url) {
        setConnecting(false);
        setError(res.error || 'Unable to start GitHub OAuth flow.');
        return;
      }

      const popup = window.open(res.data.url, 'github_oauth_popup', 'width=600,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Please allow popups for this site to authorize your GitHub account.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const next = await fetchGitHubAuthStatus();
          onAuthChanged(next);
          if (next.connected) onClose();
        } catch {
          // Ignore transient polling error on manual close
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'GitHub OAuth failed.');
    }
  };

  const displayCallbackUrl = `${window.location.origin}/auth/callback`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect GitHub Account (OAuth)"
      subtitle="Authorize GitHub via server-side OAuth so tokens stay in secure HttpOnly sessions."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Detected Server OAuth Secrets */}
        <div className="rounded-xl bg-[#080817] border border-white/10 divide-y divide-white/10 text-xs">
          <div className="px-4 py-2.5 flex items-center justify-between">
            <span className="font-medium text-[#DDD6FE] inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#42B9FF]" aria-hidden="true" />
              <span>GitHub OAuth Configuration (Settings &gt; Secrets)</span>
            </span>
            <span className={authStatus.configured ? 'text-[#42B9FF]' : 'text-[#B6A8D9]'}>
              {authStatus.configured ? 'Ready' : 'Not Configured'}
            </span>
          </div>

          <div className="px-4 py-2.5 flex items-center justify-between">
            <span className="font-mono text-[#DDD6FE]">GITHUB_CLIENT_ID</span>
            {authStatus.clientIdConfigured ? (
              <span className="inline-flex items-center gap-1 text-[#42B9FF]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Configured</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#B6A8D9]">
                <XCircle className="w-3.5 h-3.5 text-[#B6A8D9]/60" aria-hidden="true" />
                <span>Not Configured</span>
              </span>
            )}
          </div>

          <div className="px-4 py-2.5 flex items-center justify-between">
            <span className="font-mono text-[#DDD6FE]">GITHUB_CLIENT_SECRET</span>
            {authStatus.clientSecretConfigured ? (
              <span className="inline-flex items-center gap-1 text-[#42B9FF]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Configured</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#B6A8D9]">
                <XCircle className="w-3.5 h-3.5 text-[#B6A8D9]/60" aria-hidden="true" />
                <span>Not Configured</span>
              </span>
            )}
          </div>
        </div>

        {/* Setup Guide */}
        <div className="p-3.5 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/25 text-[11px] text-[#DDD6FE] space-y-2 leading-relaxed">
          <div className="font-medium text-[#42B9FF] flex items-center justify-between">
            <span>GitHub OAuth App Setup Instructions</span>
            <a
              href="https://github.com/settings/developers"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#42B9FF] hover:underline"
            >
              <span>Developer Settings</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[#DDD6FE]/90">
            <li>Create a GitHub OAuth App at <span className="font-mono">github.com/settings/developers</span>.</li>
            <li>
              Set Authorization callback URL to:{' '}
              <code className="px-1.5 py-0.5 rounded bg-[#080817] border border-[#42B9FF]/30 font-mono text-[#42B9FF] select-all">
                {displayCallbackUrl}
              </code>
            </li>
            <li>
              Add <span className="font-mono">GITHUB_CLIENT_ID</span> and{' '}
              <span className="font-mono">GITHUB_CLIENT_SECRET</span> in{' '}
              <span className="font-medium">Settings &gt; Secrets</span>.
            </li>
          </ol>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#8257FF]/12 border border-[#C4B5FD]/35 text-xs text-[#DDD6FE] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#C4B5FD] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={connecting}
            onClick={handleStartOAuth}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient disabled:opacity-50"
          >
            {connecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Github className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{connecting ? 'Authorizing...' : 'Authorize with GitHub'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
