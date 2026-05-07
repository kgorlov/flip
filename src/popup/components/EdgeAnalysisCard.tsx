import { ShieldAlert, Target } from 'lucide-react';
import type { OpportunityEdgeAnalysis } from '../../core/types/edge';
import { formatCurrency, formatPercent } from '../../core/utils/formatters';

const verdictStyle = {
  EXECUTABLE: 'border-radar-green/35 bg-radar-green/10 text-radar-green',
  WATCH: 'border-radar-yellow/35 bg-radar-yellow/10 text-radar-yellow',
  REJECT: 'border-radar-red/35 bg-radar-red/10 text-radar-red'
} as const;

export default function EdgeAnalysisCard({ analysis }: { analysis: OpportunityEdgeAnalysis }) {
  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Net edge viability</div>
          <div className="text-sm font-semibold text-slate-100">Fees, slippage and risk-adjusted spread</div>
        </div>
        <span className={`inline-flex h-8 items-center gap-2 rounded-md border px-3 text-xs font-semibold ${verdictStyle[analysis.verdict]}`}>
          <Target size={14} />
          {analysis.verdict}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <Metric label="Gross spread" value={formatPercent(analysis.grossEdgePercent)} tone="green" />
        <Metric label="Breakeven" value={formatPercent(analysis.breakevenSpreadPercent)} tone="yellow" />
        <Metric label="Net edge" value={formatPercent(analysis.netEdgePercent)} tone={analysis.netEdgePercent >= 0 ? 'green' : 'red'} />
        <Metric label="Confidence" value={analysis.confidenceScore.toFixed(0)} tone="blue" />
      </div>

      <div className="mt-3 grid grid-cols-4 gap-3">
        <Metric label="Fees" value={formatPercent(analysis.feeCostPercent)} tone="muted" />
        <Metric label="Slippage" value={formatPercent(analysis.slippageCostPercent)} tone="muted" />
        <Metric label="Risk buffer" value={formatPercent(analysis.riskBufferPercent)} tone="muted" />
        <Metric label="Expected PnL" value={formatCurrency(analysis.expectedNetPnlUsdt)} tone={analysis.expectedNetPnlUsdt >= 0 ? 'green' : 'red'} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <ReasonList title="Reasons" items={analysis.reasons} empty="No positive confirmations yet." />
        <ReasonList title="Blockers" items={analysis.blockers} empty="No blockers detected." warning />
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: 'green' | 'blue' | 'yellow' | 'red' | 'muted';
}) {
  const tones = {
    green: 'text-radar-green',
    blue: 'text-radar-blue',
    yellow: 'text-radar-yellow',
    red: 'text-radar-red',
    muted: 'text-slate-100'
  };
  return (
    <div className="rounded-md border border-white/10 bg-white/5 p-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className={`mt-1 text-lg font-bold ${tones[tone]}`}>{value}</div>
    </div>
  );
}

function ReasonList({
  title,
  items,
  empty,
  warning = false
}: {
  title: string;
  items: string[];
  empty: string;
  warning?: boolean;
}) {
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase text-slate-400">
        {warning && <ShieldAlert size={13} className="text-radar-yellow" />}
        {title}
      </div>
      <div className="space-y-2 text-xs text-slate-300">
        {(items.length === 0 ? [empty] : items).map((item) => (
          <div key={item} className="rounded bg-white/5 px-2 py-1">
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}
