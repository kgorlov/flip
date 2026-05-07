import type { Opportunity } from '../../core/types/opportunity';
import { formatCompact, formatPercent } from '../../core/utils/formatters';
import { useOpportunityStore } from '../../store/opportunityStore';
import LiquidityBar from './LiquidityBar';
import RiskBadge from './RiskBadge';
import VolatilityBadge from './VolatilityBadge';
import FeeLeverageBadges from './FeeLeverageBadges';

const volatilityRank = { LOW: 0, MEDIUM: 1, HIGH: 2, EXTREME: 3 } as const;

export default function SpreadTable({ opportunities, onOpen }: { opportunities: Opportunity[]; onOpen: (id: string) => void }) {
  const { sortBy, setSortBy } = useOpportunityStore();
  const sorted = [...opportunities].sort((left, right) => {
    const zeroFeeDelta = Number(Boolean(right.feeLeverage?.zeroFeePriority)) - Number(Boolean(left.feeLeverage?.zeroFeePriority));
    if (zeroFeeDelta !== 0) return zeroFeeDelta;
    if (sortBy === 'spread') return right.spreadPercent - left.spreadPercent;
    if (sortBy === 'volatility') return volatilityRank[right.volatilityScore] - volatilityRank[left.volatilityScore];
    if (sortBy === 'activity') return right.activityScore - left.activityScore;
    return right.finalScore - left.finalScore;
  });
  const headers = [
    ['spread', 'Spread'],
    ['volatility', 'Volatility'],
    ['activity', 'Activity'],
    ['finalScore', 'Score']
  ] as const;

  return (
    <div className="glass-panel overflow-hidden rounded-lg">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <div>
          <div className="metric-label">Opportunity matrix</div>
          <div className="text-sm font-semibold text-slate-100">Executable spread candidates</div>
        </div>
        <div className="flex items-center gap-2">
          {headers.map(([key, label]) => (
            <button key={key} onClick={() => setSortBy(key)} className={`h-8 rounded-md border px-3 text-xs ${sortBy === key ? 'border-radar-green/35 bg-radar-green/10 text-radar-green' : 'border-white/10 bg-white/5 text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-[500px] overflow-auto">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="sticky top-0 bg-radar-panel/95 text-xs text-slate-400 backdrop-blur">
            <tr>
              <th className="w-[120px] px-4 py-3">Pair</th>
              <th className="w-[110px] px-4 py-3">Spread</th>
              <th className="w-[130px] px-4 py-3">Volatility</th>
              <th className="w-[120px] px-4 py-3">Activity</th>
              <th className="w-[170px] px-4 py-3">Liquidity</th>
              <th className="w-[220px] px-4 py-3">Fee / Lev</th>
              <th className="w-[100px] px-4 py-3">Risk</th>
              <th className="px-4 py-3">Direction</th>
              <th className="w-[90px] px-4 py-3 text-right">Score</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((opportunity) => (
              <tr key={opportunity.id} onClick={() => onOpen(opportunity.id)} className="cursor-pointer border-t border-white/10 transition hover:bg-white/[0.04]">
                <td className="px-4 py-4 font-semibold text-slate-50">{opportunity.symbol}</td>
                <td className="px-4 py-4 font-bold text-radar-green">{formatPercent(opportunity.spreadPercent)}</td>
                <td className="px-4 py-4"><VolatilityBadge value={opportunity.volatilityScore} /></td>
                <td className="px-4 py-4">
                  <div className="font-semibold text-radar-blue">{opportunity.activityScore.toFixed(0)}</div>
                  <div className="text-xs text-slate-500">{opportunity.tradesPerMinute.toFixed(0)}/min</div>
                </td>
                <td className="px-4 py-4"><LiquidityBar score={opportunity.liquidityScore} /></td>
                <td className="px-4 py-4">
                  <div className="flex flex-wrap gap-1">
                    <FeeLeverageBadges profile={opportunity.feeLeverage} />
                  </div>
                </td>
                <td className="px-4 py-4"><RiskBadge value={opportunity.estimatedExecutionRisk} /></td>
                <td className="truncate px-4 py-4 text-xs text-slate-300">{opportunity.direction.replaceAll('_', ' ')}</td>
                <td className="px-4 py-4 text-right">
                  <div className="font-bold text-slate-50">{opportunity.finalScore.toFixed(0)}</div>
                  <div className="text-xs text-slate-500">{formatCompact(opportunity.volume24h)}</div>
                </td>
              </tr>
            ))}
          </tbody>
          {sorted.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-400">
                  No opportunities pass the execution filters right now.
                </td>
              </tr>
            </tbody>
          )}
        </table>
      </div>
    </div>
  );
}
