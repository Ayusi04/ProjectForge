import { AlertTriangle, CheckCircle2, Clock, Loader2, Sparkles } from 'lucide-react';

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
  let colorClass = 'text-[#A1A1AA]';
  let dotClass = 'bg-[#A1A1AA]';
  let Icon = Clock;

  if (status === 'Ready' || status === 'Deployed' || status === 'Live' || status === 'Verified') {
    colorClass = 'text-emerald-400';
    dotClass = 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]';
    Icon = CheckCircle2;
  } else if (status === 'Building' || status === 'Queued') {
    colorClass = 'text-[#FF4D4D]';
    dotClass = 'bg-[#FF2020] shadow-[0_0_8px_rgba(255,32,32,0.8)] animate-pulse';
    Icon = Loader2;
  } else if (status === 'Pending' || status === 'Pending DNS') {
    colorClass = 'text-amber-400';
    dotClass = 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]';
    Icon = Clock;
  } else if (status === 'Failed') {
    colorClass = 'text-[#FF2020]';
    dotClass = 'bg-[#FF2020] shadow-[0_0_8px_rgba(255,32,32,0.8)]';
    Icon = AlertTriangle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full bg-[#101010] border border-[rgba(255,50,50,0.18)] ${colorClass}`}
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
