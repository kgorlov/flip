import { ArrowRightLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Opportunity } from '../../core/types/opportunity';
import { formatCompact, formatDuration, formatPercent, formatPrice } from '../../core/utils/formatters';
import type { MlOpportunityScore } from '../../ml/modelTypes';
import { useMarketStore } from '../../store/marketStore';
import { useMlStore } from '../../store/mlStore';
import { useSettingsStore } from '../../store/settingsStore';
import ActivityIndicator from './ActivityIndicator';
import LiquidityBar from './LiquidityBar';
import MomentumBadge from './MomentumBadge';
import RiskBadge from './RiskBadge';
import SpreadVelocityBadge from './SpreadVelocityBadge';
import VolatilityBadge from './VolatilityBadge';
import FeeLeverageBadges from './FeeLeverageBadges';

export default function OpportunityCard({ opportunity, onOpen }: { opportunity: Opportunity; onOpen: (id: string) => void }) {
  const strong = opportunity.finalScore >= 72;
  const snapshot = useMarketStore((state) => state.snapshot);
  const settings = useSettingsStore((state) => state.settings);
  const loadSettings = useSettingsStore((state) => state.load);
  const scoreOpportunity = useMlStore((state) => state.scoreOpportunity);
  const [mlScore, setMlScore] = useState<MlOpportunityScore>();

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    let cancelled = false;
    void scoreOpportunity(opportunity, snapshot, settings).then((score) => {
      if (!cancelled) setMlScore(score);
    });
    return () => {
      cancelled = true;
    };
  }, [opportunity, scoreOpportunity, settings, snapshot]);

  return (
    <button onClick={() => onOpen(opportunity.id)} className="glass-panel w-full rounded-lg p-4 text-left transition hover:border-radar-green/35 hover:shadow-neon">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-slate-50">{opportunity.symbol}</span>
            <ArrowRightLeft size={16} className="text-radar-blue" />
          </div>
          <div className="mt-1 text-xs text-slate-400">{opportunity.direction.replaceAll('_', ' ')}</div>
        </div>
        <div className="text-right">
          <div className={strong ? 'text-2xl font-bold text-radar-green' : 'text-2xl font-bold text-radar-yellow'}>{formatPercent(opportunity.spreadPercent)}</div>
          <div className="text-xs text-slate-400">score {opportunity.finalScore.toFixed(0)}</div>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-md bg-white/5 p-3">
          <div className="text-slate-400">Binance</div>
          <div className="mt-1 font-semibold text-slate-100">{formatPrice(opportunity.binancePrice)}</div>
        </div>
        <div className="rounded-md bg-white/5 p-3">
          <div className="text-slate-400">MEXC</div>
          <div className="mt-1 font-semibold text-slate-100">{formatPrice(opportunity.mexcPrice)}</div>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <VolatilityBadge value={opportunity.volatilityScore} />
        <RiskBadge value={opportunity.estimatedExecutionRisk} />
        <FeeLeverageBadges profile={opportunity.feeLeverage} />
        <SpreadVelocityBadge velocity={opportunity.spreadVelocity} />
        <MomentumBadge strength={opportunity.momentumStrength} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <ActivityIndicator score={opportunity.activityScore} tradesPerMinute={opportunity.tradesPerMinute} />
        <LiquidityBar score={opportunity.liquidityScore} />
      </div>
      <div className="mt-4 grid grid-cols-4 gap-2 text-xs">
        <ScorePill label="Rule" value={opportunity.finalScore.toFixed(0)} tone="green" />
        <ScorePill label="ML" value={mlScore ? mlScore.modelScore.toFixed(0) : 'off'} tone="blue" />
        <ScorePill label="Combined" value={mlScore ? mlScore.combinedScore.toFixed(0) : opportunity.finalScore.toFixed(0)} tone={mlScore?.riskRejected ? 'red' : 'yellow'} />
        <ScorePill label="Conf" value={mlScore ? `${(mlScore.modelConfidence * 100).toFixed(0)}%` : '0%'} tone="blue" />
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-400">
        <span>Persistence {formatDuration(opportunity.spreadPersistenceMs)}</span>
        <span>24h vol {formatCompact(opportunity.volume24h)}</span>
      </div>
    </button>
  );
}

function ScorePill({ label, value, tone }: { label: string; value: string; tone: 'green' | 'blue' | 'yellow' | 'red' }) {
  const tones = {
    green: 'text-radar-green',
    blue: 'text-radar-blue',
    yellow: 'text-radar-yellow',
    red: 'text-radar-red'
  };
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-2">
      <div className="truncate text-[10px] uppercase text-slate-500">{label}</div>
      <div className={`mt-1 truncate font-semibold ${tones[tone]}`}>{value}</div>
    </div>
  );
}
