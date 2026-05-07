import { Zap } from 'lucide-react';
import { formatNumber } from '../../core/utils/formatters';

export default function MomentumBadge({ strength }: { strength: number }) {
  const color = strength >= 70 ? 'text-radar-green border-radar-green/35 bg-radar-green/10' : strength >= 45 ? 'text-radar-yellow border-radar-yellow/35 bg-radar-yellow/10' : 'text-slate-300 border-white/10 bg-white/5';
  return (
    <span className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold ${color}`}>
      <Zap size={13} />
      {formatNumber(strength, 0)}
    </span>
  );
}
