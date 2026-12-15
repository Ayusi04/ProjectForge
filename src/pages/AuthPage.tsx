import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, Info } from 'lucide-react';
import { BrandMark } from '../components/ui/BrandMark';
import { AnimatedRedBackground } from '../components/layout/AnimatedRedBackground';
import { getSupabaseAuthClient } from '../services/supabaseAuthClient';

interface AuthPageProps {
  mode: 'login' | 'register';
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackToLanding: () => void;
  onAuthenticate: (name?: string, email?: string) => Promise<void> | void;
}

export function AuthPage({
  mode,
  onSwitchMode,
  onBackToLanding,
  onAuthenticate,
}: AuthPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [googleNotice, setGoogleNotice] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setIsSubmitting(true);

    try {
      const supabase = getSupabaseAuthClient();
      if (mode === 'register') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: import.meta.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ||
              `${window.location.origin}/auth/callback`,
            data: { display_name: name.trim() },
          },
        });
        if (authError) {
          if (authError.status === 429) {
            throw new Error('Too many attempts. Wait a moment and try again.');
          }
          if (authError.code === 'weak_password') {
            throw new Error('Choose a stronger password that meets the password requirements.');
          }
          if (authError.code === 'over_email_send_rate_limit') {
            throw new Error('Email confirmation is temporarily rate limited. Try again later.');
          }
          if (authError.code === 'user_already_exists') {
            setNotice('If this address can be registered, a confirmation email will arrive shortly.');
            return;
          }
          throw new Error('Unable to create the account. Check the details and try again.');
        }
        if (!data.session) {
          setNotice('Check your inbox and confirm your email before signing in.');
          return;
        }
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (authError) {
          if (authError.code === 'email_not_confirmed') {
            throw new Error('Confirm your email address using the link in your inbox.');
          }
          if (authError.status === 429) {
            throw new Error('Too many attempts. Wait a moment and try again.');
          }
          if (authError.code === 'invalid_credentials') {
            throw new Error('Invalid email or password.');
          }
          throw new Error('Unable to sign in right now. Please try again.');
        }
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.access_token) {
        throw new Error('Supabase did not establish a verified session.');
      }
      await onAuthenticate(mode === 'register' ? name.trim() : undefined, email.trim());
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Authentication failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#080817] text-slate-100 flex flex-col justify-between px-6 py-8 overflow-x-hidden">
      <AnimatedRedBackground />

      <div className="relative z-10 max-w-7xl w-full mx-auto flex items-center justify-between">
        <BrandMark onClick={onBackToLanding} />
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm text-[#B6A8D9] hover:text-[#42B9FF] transition-colors"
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
        <div className="pf-animated-border p-[1px] rounded-2xl shadow-[0_0_50px_rgba(130,87,255,0.2)]">
          <div className="p-8 rounded-[15px] bg-[#17102B]/95 backdrop-blur-xl">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              {mode === 'login' ? 'Sign in to ProjectForge AI' : 'Create your workspace'}
            </h1>
            <p className="text-sm text-[#B6A8D9] mt-2">
              {mode === 'login'
                ? 'Access your AI builder workspaces, schemas, and deployment previews.'
                : 'Your ideas. Your AI. Your development universe.'}
            </p>

            <button
              type="button"
              onClick={() => setGoogleNotice(true)}
              className="w-full mt-6 py-2.5 px-4 rounded-xl bg-[#080817] border border-white/[0.1] hover:border-[#42B9FF]/50 text-sm font-medium text-[#DDD6FE] flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF]"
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

            {googleNotice && (
              <div className="mt-3 p-3 rounded-xl bg-[#8257FF]/15 border border-[#8257FF]/35 text-xs text-violet-200 flex items-start gap-2">
                <Info className="w-4 h-4 text-[#42B9FF] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-2">
                  <p>
                    Google sign-in is not configured. Sign in with your verified email and password instead.
                  </p>
                </div>
              </div>
            )}

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/[0.08]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-[#17102B] text-[#B6A8D9]">or continue with email</span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-200 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Daniel Vance"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-200 mb-1.5">
                  Work Email
                </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.dev"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080817] border border-white/[0.1] text-white placeholder:text-[#B6A8D9]/55 focus:outline-none focus:border-[#8257FF] focus:ring-1 focus:ring-[#8257FF]"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-200 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={8}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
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

              {error && <p role="alert" className="text-xs text-[#C4B5FD]">{error}</p>}
              {notice && <p role="status" className="text-xs text-[#B6A8D9]">{notice}</p>}

              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-purple-gradient w-full py-2.5 px-4 text-sm font-semibold text-white rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8257FF] disabled:opacity-60"
              >
                {isSubmitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <p className="text-xs text-[#B6A8D9] text-center mt-6">
              {mode === 'login' ? 'New to ProjectForge AI?' : 'Already have an account?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setNotice('');
                  onSwitchMode(mode === 'login' ? 'register' : 'login');
                }}
                className="text-[#42B9FF] hover:text-[#C4B5FD] font-semibold transition-colors"
              >
                {mode === 'login' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </div>
        </div>
      </motion.div>

      <p className="relative z-10 text-xs text-[#B6A8D9]/70 text-center">
        Authentication and email confirmation are managed by Supabase.
      </p>
    </div>
  );
}
