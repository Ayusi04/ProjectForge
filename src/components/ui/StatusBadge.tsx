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
  let colorClass = 'text-[#DCD4F5] border-white/[0.1] bg-[#0B0B1B]/80';
  let Icon = Clock;

  if (status === 'Ready' || status === 'Deployed' || status === 'Live' || status === 'Verified') {
    colorClass = 'text-[#42B9FF] border-[#42B9FF]/30 bg-[#42B9FF]/10';
    Icon = CheckCircle2;
  } else if (status === 'Building' || status === 'Queued') {
    colorClass = 'text-[#C4B5FD] border-[#8257FF]/40 bg-[#8257FF]/15';
    Icon = Loader2;
  } else if (status === 'Pending' || status === 'Pending DNS') {
    colorClass = 'text-[#B6A8D9] border-[#8257FF]/25 bg-[#1D1536]/85';
    Icon = Clock;
  } else if (status === 'Draft') {
    colorClass = 'text-[#C4B5FD] border-white/[0.12] bg-[#1A1432]/75';
    Icon = Clock;
  } else if (status === 'Failed') {
    colorClass = 'text-[#DDD6FE] border-[#8257FF]/35 bg-[#231B42]/90';
    Icon = AlertTriangle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-md border backdrop-blur-md ${colorClass}`}
    >
      <Icon
        className={`w-3 h-3 shrink-0 ${status === 'Building' || status === 'Queued' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
