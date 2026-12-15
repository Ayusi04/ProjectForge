import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import {
  createLiveAuthUser,
  deleteLiveAuthUser,
  fetchLiveAuthUsers,
  resetLiveAuthUserPassword,
} from '../../services/authService';
import type {
  AuthProviderConfig,
  DatabaseActivityEvent,
  DatabaseUserRecord,
  PasswordPolicyConfig,
} from '../../types';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';

interface AuthManagementPanelProps {
  supabaseConnected: boolean;
  providers: AuthProviderConfig[];
  passwordPolicy: PasswordPolicyConfig;
  fallbackUsers: DatabaseUserRecord[];
  activityLog: DatabaseActivityEvent[];
  onToggleProvider: (providerId: string) => void;
  onUpdateProviderConfig: (providerId: string, patch: Partial<AuthProviderConfig>) => void;
  onUpdatePasswordPolicy: (patch: Partial<PasswordPolicyConfig>) => void;
  onOpenConnectModal: () => void;
}

export function AuthManagementPanel({
  supabaseConnected,
  providers,
  passwordPolicy,
  fallbackUsers,
  activityLog,
  onToggleProvider,
  onUpdateProviderConfig,
  onUpdatePasswordPolicy,
  onOpenConnectModal,
}: AuthManagementPanelProps) {
  const [liveUsers, setLiveUsers] = useState<DatabaseUserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const googleProvider = providers.find((p) => p.id === 'google');

  const loadLiveUsers = async () => {
    if (!supabaseConnected) return;
    setLoadingUsers(true);
    setAuthError(null);
    try {
      const res = await fetchLiveAuthUsers();
      if (!res.ok) {
        setAuthError(res.error || 'Failed to load Supabase Auth users.');
      } else {
        setLiveUsers(res.users);
      }
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (supabaseConnected) {
      void loadLiveUsers();
    }
  }, [supabaseConnected]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await createLiveAuthUser({ email: newEmail, password: newPassword });
    if (!res.ok) {
      setAuthError(res.error || 'Failed to create user.');
      return;
    }
    setCreateUserOpen(false);
    setNewEmail('');
    setNewPassword('');
    await loadLiveUsers();
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetUserId) return;
    setAuthError(null);
    const res = await resetLiveAuthUserPassword(resetUserId, resetPassword);
    if (!res.ok) {
      setAuthError(res.error || 'Failed to update password.');
      return;
    }
    setResetUserId(null);
    setResetPassword('');
  };

  const handleDeleteUser = async (userId: string) => {
    setAuthError(null);
    const res = await deleteLiveAuthUser(userId, true);
    if (!res.ok) {
      setAuthError(res.error || 'Failed to delete user.');
      return;
    }
    setConfirmDeleteId(null);
    await loadLiveUsers();
  };

  const displayedUsers = supabaseConnected ? liveUsers : fallbackUsers;

  return (
    <div className="space-y-6">
      {/* Providers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providers.map((provider) => (
          <div
            key={provider.id}
            className="p-5 rounded-2xl card-glass-purple space-y-3"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-medium text-white">{provider.name}</h3>
                <p className="text-xs text-[#B6A8D9] mt-1">{provider.note}</p>
              </div>
              <button
                type="button"
                onClick={() => onToggleProvider(provider.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors shrink-0 ${
                  provider.enabled
                    ? 'bg-[#42B9FF]/15 border-[#42B9FF]/40 text-[#42B9FF]'
                    : 'bg-[#080817] border-white/10 text-[#B6A8D9] hover:text-white'
                }`}
              >
                {provider.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            {provider.id === 'google' && (
              <div className="pt-3 border-t border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#B6A8D9]">OAuth Client ID</span>
                  <input
                    type="text"
                    value={googleProvider?.clientId ?? ''}
                    onChange={(e) => onUpdateProviderConfig('google', { clientId: e.target.value })}
                    placeholder="your-client-id.apps.googleusercontent.com"
                    className="w-60 px-2.5 py-1 text-[11px] font-mono rounded-lg bg-[#080817] border border-white/10 text-[#DDD6FE] focus:outline-none focus:border-[#8257FF]"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#B6A8D9]/75">
                  <span>Authorized Redirect URI</span>
                  <span className="font-mono text-[#DDD6FE] truncate max-w-[240px]">
                    {googleProvider?.redirectUri || '/auth/v1/callback'}
                  </span>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Password Management Policy */}
      <div className="p-5 rounded-2xl card-glass-purple space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-white">
          <Shield className="w-4 h-4 text-[#8257FF]" aria-hidden="true" />
          <span>Password Policy &amp; Security Rules</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-[#B6A8D9] mb-1">Minimum Length</label>
            <input
              type="number"
              min={6}
              max={64}
              value={passwordPolicy.minLength}
              onChange={(e) =>
                onUpdatePasswordPolicy({ minLength: Math.max(6, Number(e.target.value) || 8) })
              }
              className="w-full px-3 py-1.5 font-mono rounded-lg bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>
          <label className="flex items-center gap-2 text-[#DDD6FE] pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={passwordPolicy.requireUppercase}
              onChange={(e) => onUpdatePasswordPolicy({ requireUppercase: e.target.checked })}
              className="accent-[#8257FF]"
            />
            Require uppercase
          </label>
          <label className="flex items-center gap-2 text-[#DDD6FE] pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={passwordPolicy.requireNumber}
              onChange={(e) => onUpdatePasswordPolicy({ requireNumber: e.target.checked })}
              className="accent-[#8257FF]"
            />
            Require number
          </label>
          <label className="flex items-center gap-2 text-[#DDD6FE] pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={passwordPolicy.requireSymbol}
              onChange={(e) => onUpdatePasswordPolicy({ requireSymbol: e.target.checked })}
              className="accent-[#8257FF]"
            />
            Require symbol
          </label>
        </div>
      </div>

      {/* User Directory */}
      <div className="rounded-2xl card-glass-purple overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-white">Authentication Users</h3>
            <p className="text-[11px] text-[#B6A8D9]">
              {supabaseConnected
                ? 'Live users from Supabase Auth Admin'
                : 'Supabase Auth: Not Configured · Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Settings > Secrets to manage live users'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {supabaseConnected ? (
              <>
                <button
                  type="button"
                  onClick={loadLiveUsers}
                  disabled={loadingUsers}
                  className="p-1.5 text-[#B6A8D9] hover:text-white rounded-lg border border-white/10 hover:bg-white/5 transition-colors"
                  aria-label="Refresh users"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setCreateUserOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white rounded-xl btn-purple-gradient"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Create User</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenConnectModal}
                className="px-3 py-1.5 text-xs font-medium text-[#DDD6FE] rounded-xl border border-white/15 hover:bg-white/5 transition-colors"
              >
                Setup Instructions
              </button>
            )}
          </div>
        </div>

        {authError && (
          <div className="px-5 py-2.5 bg-[#8257FF]/12 border-b border-[#C4B5FD]/35 text-xs text-[#DDD6FE]">
            {authError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#080817]/75 text-[#B6A8D9] border-b border-white/10">
              <tr>
                <th className="px-5 py-3 font-medium">User ID</th>
                <th className="px-5 py-3 font-medium">Email</th>
                <th className="px-5 py-3 font-medium">Provider</th>
                <th className="px-5 py-3 font-medium">Last Sign-In</th>
                <th className="px-5 py-3 font-medium">Status</th>
                {supabaseConnected && <th className="px-5 py-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {displayedUsers.map((u) => (
                <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-5 py-3 font-mono text-[#B6A8D9] max-w-[140px] truncate">{u.id}</td>
                  <td className="px-5 py-3 text-[#DDD6FE]">{u.email}</td>
                  <td className="px-5 py-3 text-[#B6A8D9] capitalize">{u.provider}</td>
                  <td className="px-5 py-3 text-[#B6A8D9]">{u.lastSignIn}</td>
                  <td className="px-5 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  {supabaseConnected && (
                    <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => setResetUserId(u.id)}
                        className="inline-flex items-center gap-1 text-xs text-[#B6A8D9] hover:text-white"
                      >
                        <KeyRound className="w-3 h-3" aria-hidden="true" />
                        <span>Reset Password</span>
                      </button>
                      {confirmDeleteId === u.id ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          className="text-xs text-[#C4B5FD] hover:text-white font-medium"
                        >
                          Confirm Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(u.id)}
                          className="text-[#B6A8D9]/75 hover:text-[#C4B5FD]"
                          aria-label={`Delete ${u.email}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Activity Log */}
      <div className="rounded-2xl card-glass-purple overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 text-xs font-medium text-white">
          Recent Authentication &amp; Workspace Activity
        </div>
        <div className="divide-y divide-white/10">
          {activityLog.slice(0, 6).map((act) => (
            <div key={act.id} className="px-5 py-2.5 flex items-center justify-between text-xs hover:bg-white/[0.02] transition-colors">
              <div>
                <span className="font-mono text-[#DDD6FE]">{act.action}</span>
                <span className="text-[#B6A8D9]/75 ml-2">· {act.target}</span>
              </div>
              <span className="text-[#B6A8D9]/75 font-mono">{act.timestamp}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Create Live Auth User Modal */}
      <Modal
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title="Create Supabase Auth User"
        subtitle="Creates a verified user record directly inside your connected Supabase instance."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">Email</label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="developer@company.com"
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">
              Initial Password (min {passwordPolicy.minLength} chars)
            </label>
            <input
              type="password"
              required
              minLength={passwordPolicy.minLength}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateUserOpen(false)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              Create User
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetUserId)}
        onClose={() => setResetUserId(null)}
        title="Reset User Password"
        subtitle="Updates the user password via Supabase Auth Admin."
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#DDD6FE] mb-1.5">New Password</label>
            <input
              type="password"
              required
              minLength={passwordPolicy.minLength}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              className="w-full px-3.5 py-2 text-sm rounded-xl bg-[#080817] border border-white/10 text-white focus:outline-none focus:border-[#8257FF]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetUserId(null)}
              className="px-4 py-2 text-xs text-[#DDD6FE] rounded-xl border border-white/10 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white rounded-xl btn-purple-gradient"
            >
              Update Password
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
