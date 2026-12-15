import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, Info } from 'lucide-react';
import { BrandMark } from '../components/ui/BrandMark';
import { AnimatedRedBackground } from '../components/layout/AnimatedRedBackground';

interface AuthPageProps {
  mode: 'login' | 'register';
  onSwitchMode: (mode: 'login' | 'register') => void;
  onBackToLanding: () => void;
  onAuthenticate: (name?: string, email?: string) => void;
}

export function AuthPage({
  mode,
  onSwitchMode,
  onBackToLanding,
  onAuthenticate,
}: AuthPageProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('daniel@northstarlabs.dev');
  const [password, setPassword] = useState('••••••••••••');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [googleNotice, setGoogleNotice] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.includes('@')) {
      setError('Enter a valid developer email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Enter your full name to create your workspace account.');
      return;
    }
    onAuthenticate(mode === 'register' ? name : undefined, email);
  };

  return (
    <div className="relative min-h-screen bg-[#080B14] text-slate-100 flex flex-col justify-between px-6 py-8 overflow-x-hidden">
      <AnimatedRedBackground />

      <div className="relative z-10 max-w-7xl w-full mx-auto flex items-center justify-between">
        <BrandMark onClick={onBackToLanding} />
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-[#38BDF8] transition-colors"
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
        <div className="pf-animated-border p-[1px] rounded-2xl shadow-[0_0_50px_rgba(139,92,246,0.2)]">
          <div className="p-8 rounded-[15px] bg-[#101525]/95 backdrop-blur-xl">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white">
              {mode === 'login' ? 'Sign in to ProjectForge AI' : 'Create your workspace'}
            </h1>
            <p className="text-sm text-slate-400 mt-2">
              {mode === 'login'
                ? 'Access your AI builder workspaces, schemas, and deployment previews.'
                : 'Your ideas. Your AI. Your development universe.'}
            </p>

            <button
              type="button"
              onClick={() => setGoogleNotice(true)}
              className="w-full mt-6 py-2.5 px-4 rounded-xl bg-[#080B14] border border-white/[0.1] hover:border-[#38BDF8]/50 text-sm font-medium text-slate-200 flex items-center justify-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                />
                <path
                  fill="#4285F4"
                  d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 8.9 0 11.1 0 13.5s.6 4.6 1.6 6.5l3.7-2.8z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.2 0 6-1.1 8-2.9l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            {googleNotice && (
              <div className="mt-3 p-3 rounded-xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-xs text-violet-200 flex items-start gap-2">
                <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-2">
                  <p>
                    Google OAuth UI preview active. Connect your OAuth client to authenticate live, or
                    enter the frontend workspace preview now.
                  </p>
                  <button
                    type="button"
                    onClick={() => onAuthenticate('Daniel Vance', 'daniel@northstarlabs.dev')}
                    className="font-semibold text-[#38BDF8] underline underline-offset-4 hover:text-white"
                  >
                    Enter Workspace Preview
                  </button>
                </div>
              </div>
            )}

            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/[0.08]" />
              </div>
              <div className="relative flex justify-center text-xs">
                <span className="px-3 bg-[#101525] text-slate-400">or continue with email</span>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Daniel Vance"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080B14] border border-white/[0.1] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6] focus:ring-1 focus:ring-[#8B5CF6]"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Work Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.dev"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-[#080B14] border border-white/[0.1] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6] focus:ring-1 focus:ring-[#8B5CF6]"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl bg-[#080B14] border border-white/[0.1] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6] focus:ring-1 focus:ring-[#8B5CF6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              <button
                type="submit"
                className="btn-purple-gradient w-full py-2.5 px-4 text-sm font-semibold text-white rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            </form>

            <p className="text-xs text-slate-400 text-center mt-6">
              {mode === 'login' ? 'New to ProjectForge AI?' : 'Already have an account?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setError('');
                  onSwitchMode(mode === 'login' ? 'register' : 'login');
                }}
                className="text-[#38BDF8] hover:text-violet-300 font-semibold transition-colors"
              >
                {mode === 'login' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </div>
        </div>
      </motion.div>

      <p className="relative z-10 text-xs text-slate-500 text-center">
        Frontend authentication preview — local session stored in browser storage.
      </p>
    </div>
  );
}
