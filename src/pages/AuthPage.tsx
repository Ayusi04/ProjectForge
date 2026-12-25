import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
} from 'lucide-react';
import { BrandMark } from '../components/ui/BrandMark';
import { AnimatedRedBackground } from '../components/layout/AnimatedRedBackground';
import {
  getSupabaseAuthAvailability,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmail,
  signInWithGoogleOAuth,
  signUpWithEmail,
  updateRecoveredPassword,
} from '../services/authClientService';

interface AuthPageProps {
  mode: 'login' | 'register';
  recoveryMode?: boolean;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackToLanding: () => void;
  onAuthenticate: () => void | Promise<void>;
  onRecoveryComplete?: () => void;
}

type AuthSubView = 'login' | 'register' | 'forgot' | 'recovery';

export function AuthPage({
  mode,
  recoveryMode = false,
  onSwitchMode,
  onBackToLanding,
  onAuthenticate,
  onRecoveryComplete,
}: AuthPageProps) {
  const [view, setView] = useState<AuthSubView>(recoveryMode ? 'recovery' : mode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    setView(recoveryMode ? 'recovery' : mode);
    setError('');
    setSuccessMsg('');
  }, [mode, recoveryMode]);

  useEffect(() => {
    let active = true;
    void getSupabaseAuthAvailability().then((res) => {
      if (active) setSupabaseConfigured(res.configured);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setSuccessMsg('');
    setLoading(true);
    const res = await signInWithGoogleOAuth();
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Unable to initiate Google sign-in.');
    }
  };

  const handleResendVerification = async () => {
    const targetEmail = pendingVerificationEmail || email;
    setError('');
    setSuccessMsg('');
    setResending(true);
    const res = await resendVerificationEmail(targetEmail);
    setResending(false);
    if (!res.ok) {
      setError(res.error || 'Failed to resend verification email.');
      return;
    }
    setSuccessMsg(res.message || 'Verification email sent.');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setPendingVerificationEmail(null);

    if (view === 'forgot') {
      setLoading(true);
      const res = await sendPasswordResetEmail(email);
      setLoading(false);
      if (!res.ok) {
        setError(res.error || 'Unable to send password reset email.');
        return;
      }
      setSuccessMsg(res.message || 'Password reset email sent.');
      return;
    }

    if (view === 'recovery') {
      if (password.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      const res = await updateRecoveredPassword(password);
      setLoading(false);
      if (!res.ok) {
        setError(res.error || 'Failed to update password.');
        return;
      }
      setSuccessMsg(res.message || 'Password updated. You are now signed in.');
      onRecoveryComplete?.();
      await onAuthenticate();
      return;
    }

    if (view === 'register') {
      setLoading(true);
      const res = await signUpWithEmail({ name, email, password });
      setLoading(false);
      if (!res.ok) {
        setError(res.error || 'Registration failed.');
        return;
      }
      if (res.requiresEmailVerification) {
        setPendingVerificationEmail(email.trim().toLowerCase());
        setSuccessMsg(
          res.message ||
            'Account created! Please check your inbox and confirm your email before signing in.'
        );
        return;
      }
      await onAuthenticate();
      return;
    }

    // Login
    setLoading(true);
    const res = await signInWithEmail({ email, password });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Invalid email or password.');
      if (res.requiresEmailVerification) {
        setPendingVerificationEmail(email.trim().toLowerCase());
      }
      return;
    }
    await onAuthenticate();
  };

  const titleText =
    view === 'register'
      ? 'Create your workspace'
      : view === 'forgot'
        ? 'Reset your password'
        : view === 'recovery'
          ? 'Set a new password'
          : 'Sign in to ProjectForge AI';

  const subtitleText =
    view === 'register'
      ? 'Your ideas. Your AI. Your development universe.'
      : view === 'forgot'
        ? 'Enter your account email and we will send a secure password reset link.'
        : view === 'recovery'
          ? 'Choose a new strong password (minimum 8 characters) for your account.'
          : 'Access your AI builder workspaces, schemas, and deployment previews.';

  return (
    <div className="relative min-h-screen bg-[#040714] text-slate-100 flex flex-col justify-between px-6 py-8 overflow-x-hidden">
      <AnimatedRedBackground />

      <div className="relative z-10 max-w-7xl w-full mx-auto flex items-center justify-between">
        <BrandMark onClick={onBackToLanding} />
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm text-[#A9B5DC] hover:text-[#42B9FF] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Home</span>
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md mx-auto my-10"
      >
        <div className="pf-animated-border p-[1px] rounded-2xl shadow-[0_24px_60px_-16px_rgba(2,5,18,0.92),0_0_44px_rgba(66,185,255,0.16)]">
          <div className="p-8 rounded-[15px] bg-[linear-gradient(160deg,rgba(10,16,40,0.92)_0%,rgba(5,9,24,0.95)_100%)]">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              {titleText}
            </h1>
            <p className="text-sm text-[#A9B5DC] mt-2">{subtitleText}</p>

            {supabaseConfigured === false && (
              <div className="mt-4 p-3 rounded-xl bg-[#211638] border border-amber-400/35 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-medium text-white">Supabase Auth Not Configured</p>
                  <p className="text-[#B6A8D9] mt-0.5">
                    Configure <code className="text-amber-200">SUPABASE_URL</code>,{' '}
                    <code className="text-amber-200">SUPABASE_ANON_KEY</code>, and{' '}
                    <code className="text-amber-200">SUPABASE_SERVICE_ROLE_KEY</code> on the server to
                    enable live authentication.
                  </p>
                </div>
              </div>
            )}

            {(view === 'login' || view === 'register') && (
              <>
                <button
                  type="button"
                  disabled={loading || supabaseConfigured === false}
                  onClick={() => void handleGoogleSignIn()}
                  className="w-full mt-6 py-2.5 px-4 rounded-xl bg-[#080817] border border-white/[0.1] hover:border-[#42B9FF]/50 disabled:opacity-50 text-sm font-medium text-[#DDD6FE] flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    className="text-[#DDD6FE]"
                    aria-hidden="true"
                  >
                    <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-white/[0.08]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 bg-[#17102B] text-[#B6A8D9]">or continue with email</span>
                  </div>
                </div>
              </>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 mt-4">
              {view === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-200 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                  />
                </div>
              )}

              {view !== 'recovery' && (
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-200 mb-1.5">
                    Work Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.dev"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                  />
                </div>
              )}

              {(view === 'login' || view === 'register' || view === 'recovery') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="auth-password" className="block text-xs font-medium text-slate-200">
                      {view === 'recovery' ? 'New Password' : 'Password'}
                    </label>
                    {view === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setSuccessMsg('');
                          setView('forgot');
                        }}
                        className="text-xs text-[#42B9FF] hover:text-[#C4B5FD] transition-colors"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        view === 'register' || view === 'recovery'
                          ? 'Minimum 8 characters'
                          : 'Enter password'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#B6A8D9] hover:text-white rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {view === 'recovery' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-xs font-medium text-slate-200 mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                  />
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-[#8257FF]/15 border border-[#C4B5FD]/35 text-xs text-[#EDE9FE]">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="p-3 rounded-xl bg-[#42B9FF]/10 border border-[#42B9FF]/35 text-xs text-sky-100 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#42B9FF] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{successMsg}</span>
                </div>
              )}

              {pendingVerificationEmail && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void handleResendVerification()}
                  className="w-full py-2 px-3 rounded-xl bg-[#080817] border border-[#42B9FF]/35 hover:border-[#42B9FF] text-xs font-medium text-[#42B9FF] inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {resending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Resend Verification Email</span>
                </button>
              )}

              <button
                type="submit"
                disabled={loading || supabaseConfigured === false}
                className="btn-purple-gradient w-full py-2.5 px-4 text-sm font-semibold text-white rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {view === 'login'
                    ? 'Sign In'
                    : view === 'register'
                      ? 'Create Account'
                      : view === 'forgot'
                        ? 'Send Reset Link'
                        : 'Update Password'}
                </span>
              </button>
            </form>

            {view === 'forgot' ? (
              <p className="text-xs text-[#B6A8D9] text-center mt-6">
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setSuccessMsg('');
                    setView('login');
                  }}
                  className="text-[#42B9FF] hover:text-[#C4B5FD] font-semibold transition-colors"
                >
                  Back to Sign In
                </button>
              </p>
            ) : view !== 'recovery' ? (
              <p className="text-xs text-[#B6A8D9] text-center mt-6">
                {view === 'login' ? 'New to ProjectForge AI?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setSuccessMsg('');
                    setPendingVerificationEmail(null);
                    onSwitchMode(view === 'login' ? 'register' : 'login');
                  }}
                  className="text-[#42B9FF] hover:text-[#C4B5FD] font-semibold transition-colors"
                >
                  {view === 'login' ? 'Create an account' : 'Sign in'}
                </button>
              </p>
            ) : null}
          </div>
        </div>
      </motion.div>

      <p className="relative z-10 text-xs text-[#B6A8D9]/70 text-center">
        Protected by Supabase Auth · Server-verified JWT sessions &amp; role-based access control.
      </p>
    </div>
  );
}
