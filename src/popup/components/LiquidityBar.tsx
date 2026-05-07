import { formatNumber } from '../../core/utils/formatters';

const colorForScore = (score: number): string => {
  if (score >= 70) return 'bg-radar-green';
  if (score >= 45) return 'bg-radar-yellow';
  return 'bg-radar-red';
};

export default function LiquidityBar({ score }: { score: number }) {
  return (
    <div className="min-w-[112px]">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-slate-400">Liquidity</span>
        <span className="font-semibold text-slate-100">{formatNumber(score, 0)}</span>
      </div>
      <div className="h-2 rounded-full bg-white/10">
        <div className={`h-2 rounded-full ${colorForScore(score)}`} style={{ width: `${Math.max(6, Math.min(100, score))}%` }} />
      </div>
    </div>
  );
}
