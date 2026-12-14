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
  let colorClass = 'text-zinc-400';
  let Icon = Clock;

  if (status === 'Ready' || status === 'Deployed' || status === 'Live' || status === 'Verified') {
    colorClass = 'text-emerald-400';
    Icon = CheckCircle2;
  } else if (status === 'Building' || status === 'Queued') {
    colorClass = 'text-blue-400';
    Icon = Loader2;
  } else if (status === 'Pending' || status === 'Pending DNS') {
    colorClass = 'text-amber-400';
    Icon = Clock;
  } else if (status === 'Failed') {
    colorClass = 'text-rose-400';
    Icon = AlertTriangle;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${colorClass}`}>
      <Icon className={`w-3.5 h-3.5 shrink-0 ${status === 'Building' ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
