import { AlertTriangle, CheckCircle2, Clock, Loader2 } from 'lucide-react';

export type SemanticStatus =
  | 'Ready'
  | 'Deployed'
  | 'Live'
  | 'Verified'
  | 'Building'
  | 'Queued'
  | 'Pending'
  | 'Pending DNS'
  | 'Draft'
  | 'Failed';

interface StatusBadgeProps {
  status: SemanticStatus | string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  let colorClass = 'text-slate-300 border-white/10 bg-[#080B14]/80';
  let dotClass = 'bg-slate-400';
  let Icon = Clock;

  if (status === 'Ready' || status === 'Deployed' || status === 'Live' || status === 'Verified') {
    colorClass = 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10';
    dotClass = 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]';
    Icon = CheckCircle2;
  } else if (status === 'Building' || status === 'Queued') {
    colorClass = 'text-[#38BDF8] border-[#38BDF8]/35 bg-[#38BDF8]/10';
    dotClass = 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.8)] animate-pulse';
    Icon = Loader2;
  } else if (status === 'Pending' || status === 'Pending DNS') {
    colorClass = 'text-amber-300 border-amber-500/30 bg-amber-500/10';
    dotClass = 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]';
    Icon = Clock;
  } else if (status === 'Draft') {
    colorClass = 'text-violet-300 border-[#8B5CF6]/30 bg-[#8B5CF6]/10';
    dotClass = 'bg-[#8B5CF6] shadow-[0_0_6px_rgba(139,92,246,0.5)]';
    Icon = Clock;
  } else if (status === 'Failed') {
    colorClass = 'text-rose-300 border-rose-500/35 bg-rose-500/10';
    dotClass = 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.7)]';
    Icon = AlertTriangle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-full border backdrop-blur-md ${colorClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
      <Icon
        className={`w-3 h-3 shrink-0 ${status === 'Building' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
