import { Minus, Plus } from 'lucide-react';
import type { OpportunityEdgeAnalysis } from '../../core/types/edge';
import type { ExitStrategy } from '../../core/types/exitStrategy';
import { formatCurrency, formatPercent } from '../../core/utils/formatters';

export default function FinancialResultCard({
  analysis,
  exitPlan
}: {
  analysis: OpportunityEdgeAnalysis;
  exitPlan: ExitStrategy;
}) {
  const positive = analysis.netEdgePercent >= 0;

  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Financial result</div>
          <div className="text-sm font-semibold text-slate-100">Expected sandbox PnL after fees, slippage and risk buffer</div>
        </div>
        <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${positive ? 'border-radar-green/30 bg-radar-green/10 text-radar-green' : 'border-radar-red/30 bg-radar-red/10 text-radar-red'}`}>
          {analysis.verdict}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <FinMetric label="Gross spread" value={formatPercent(analysis.grossEdgePercent)} tone="green" />
        <FinMetric label="Costs" value={formatPercent(analysis.feeCostPercent + analysis.slippageCostPercent + analysis.riskBufferPercent)} tone="yellow" />
        <FinMetric label="Net edge" value={formatPercent(analysis.netEdgePercent)} tone={positive ? 'green' : 'red'} />
        <FinMetric label="Expected PnL" value={formatCurrency(analysis.expectedNetPnlUsdt)} tone={analysis.expectedNetPnlUsdt >= 0 ? 'green' : 'red'} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-3">
        <ResultBox
          icon="plus"
          label="Take profit"
          value={formatCurrency(exitPlan.takeProfitNetUsdt)}
          hint={`${formatPercent(exitPlan.takeProfitSpreadPercent)} spread`}
          tone="green"
        />
        <ResultBox
          icon="minus"
          label="Stop loss"
          value={formatCurrency(exitPlan.stopLossNetUsdt)}
          hint={`${formatPercent(exitPlan.stopLossSpreadPercent)} spread`}
          tone="red"
        />
        <ResultBox
          icon="plus"
          label="Risk / reward"
          value={exitPlan.riskReward.toFixed(2)}
          hint={`${exitPlan.confidence.toFixed(0)} confidence`}
          tone={exitPlan.riskReward >= 1 ? 'green' : 'yellow'}
        />
      </div>
    </div>
  );
}

function FinMetric({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: 'green' | 'yellow' | 'red';
}) {
  const tones = {
    green: 'text-radar-green',
    yellow: 'text-radar-yellow',
    red: 'text-radar-red'
  };

  return (
    <div className="rounded-md border border-white/10 bg-white/5 p-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`mt-1 truncate text-lg font-bold ${tones[tone]}`}>{value}</div>
    </div>
  );
}

function ResultBox({
  icon,
  label,
  value,
  hint,
  tone
}: {
  icon: 'plus' | 'minus';
  label: string;
  value: string;
  hint: string;
  tone: 'green' | 'yellow' | 'red';
}) {
  const Icon = icon === 'plus' ? Plus : Minus;
  const tones = {
    green: 'border-radar-green/25 bg-radar-green/10 text-radar-green',
    yellow: 'border-radar-yellow/25 bg-radar-yellow/10 text-radar-yellow',
    red: 'border-radar-red/25 bg-radar-red/10 text-radar-red'
  };

  return (
    <div className={`rounded-md border p-3 ${tones[tone]}`}>
      <div className="flex items-center gap-2 text-xs font-semibold">
        <Icon size={13} />
        {label}
      </div>
      <div className="mt-2 text-lg font-bold">{value}</div>
      <div className="mt-1 truncate text-xs opacity-75">{hint}</div>
    </div>
  );
}
