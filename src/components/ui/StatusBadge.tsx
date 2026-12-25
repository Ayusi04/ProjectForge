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
  let colorClass = 'text-[#DCE4FF] border-[#6EA8FF]/20 bg-[#080E24]/85';
  let Icon = Clock;

  if (status === 'Ready' || status === 'Deployed' || status === 'Live' || status === 'Verified') {
    colorClass = 'text-[#7DD3FC] border-[#42B9FF]/38 bg-[#42B9FF]/12';
    Icon = CheckCircle2;
  } else if (status === 'Building' || status === 'Queued') {
    colorClass = 'text-[#C4B5FD] border-[#8257FF]/45 bg-[#8257FF]/16';
    Icon = Loader2;
  } else if (status === 'Pending' || status === 'Pending DNS') {
    colorClass = 'text-[#A9B5DC] border-[#6EA8FF]/24 bg-[#10183A]/85';
    Icon = Clock;
  } else if (status === 'Draft') {
    colorClass = 'text-[#C4B5FD] border-[#C4B5FD]/24 bg-[#0D1430]/80';
    Icon = Clock;
  } else if (status === 'Failed') {
    colorClass = 'text-[#FDE68A] border-[#FBBF24]/35 bg-[#1B182E]/90';
    Icon = AlertTriangle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-md border ${colorClass}`}
    >
      <Icon
        className={`w-3 h-3 shrink-0 ${status === 'Building' || status === 'Queued' ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span>{status}</span>
    </span>
  );
}
