import { Radio } from 'lucide-react';
import { formatNumber } from '../../core/utils/formatters';

export default function ActivityIndicator({ score, tradesPerMinute }: { score: number; tradesPerMinute: number }) {
  return (
    <div className="flex items-center gap-2 text-radar-blue">
      <span className="grid h-8 w-8 place-items-center rounded-md border border-radar-blue/25 bg-radar-blue/10">
        <Radio size={15} />
      </span>
      <div>
        <div className="text-xs font-semibold text-slate-100">{formatNumber(score, 0)} activity</div>
        <div className="text-[11px] text-slate-400">{formatNumber(tradesPerMinute, 0)} trades/min</div>
      </div>
    </div>
  );
}
