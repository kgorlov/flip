import { BellRing, Eraser, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { analyzeOpportunityEdge } from '../../engine/opportunityEdgeEngine';
import { useAlertStore } from '../../store/alertStore';
import { useAppStore } from '../../store/appStore';
import { useMarketStore } from '../../store/marketStore';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { formatPercent } from '../../core/utils/formatters';
import LiveEmptyState from '../components/LiveEmptyState';
import MarketPreviewTable from '../components/MarketPreviewTable';

const severityStyle = {
  INFO: 'border-radar-blue/30 bg-radar-blue/10 text-radar-blue',
  HOT: 'border-radar-green/35 bg-radar-green/10 text-radar-green',
  CRITICAL: 'border-radar-red/35 bg-radar-red/10 text-radar-red'
} as const;

export default function AlertsPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const settings = useSandboxTradingStore((state) => state.settings);
  const hydrateSandbox = useSandboxTradingStore((state) => state.hydrate);
  const hydrateAlerts = useAlertStore((state) => state.hydrate);
  const evaluate = useAlertStore((state) => state.evaluate);
  const rules = useAlertStore((state) => state.rules);
  const alerts = useAlertStore((state) => state.alerts);
  const updateRule = useAlertStore((state) => state.updateRule);
  const clearAlerts = useAlertStore((state) => state.clearAlerts);
  const selectOpportunity = useAppStore((state) => state.selectOpportunity);

  const analyses = useMemo(
    () => new Map(snapshot.opportunities.map((opportunity) => [opportunity.id, analyzeOpportunityEdge(opportunity, settings)])),
    [snapshot.opportunities, settings]
  );

  useEffect(() => {
    void hydrateSandbox();
    void hydrateAlerts();
  }, [hydrateAlerts, hydrateSandbox]);

  useEffect(() => {
    void evaluate(snapshot.opportunities, analyses);
  }, [analyses, evaluate, snapshot.opportunities]);

  return (
    <div className="grid grid-cols-[0.72fr_1fr] gap-4">
      <div className="space-y-4">
        <div className="glass-panel rounded-lg p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="metric-label">Alert rules</div>
              <div className="text-sm font-semibold text-slate-100">Net-edge triggers with cooldowns</div>
            </div>
            <SlidersHorizontal size={18} className="text-radar-yellow" />
          </div>
          <div className="space-y-4">
            {rules.map((rule) => (
              <div key={rule.id} className="rounded-lg border border-white/10 bg-white/5 p-4">
                <label className="mb-4 flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-100">{rule.name}</span>
                  <input type="checkbox" checked={rule.enabled} onChange={(event) => void updateRule(rule.id, { enabled: event.target.checked })} className="h-5 w-5 accent-radar-green" />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <RuleField label="Net edge %" value={rule.minNetEdgePercent} step={0.05} onChange={(value) => void updateRule(rule.id, { minNetEdgePercent: value })} />
                  <RuleField label="Final score" value={rule.minFinalScore} step={1} onChange={(value) => void updateRule(rule.id, { minFinalScore: value })} />
                  <RuleField label="Confidence" value={rule.minConfidenceScore} step={1} onChange={(value) => void updateRule(rule.id, { minConfidenceScore: value })} />
                  <RuleField label="Liquidity" value={rule.minLiquidityScore} step={1} onChange={(value) => void updateRule(rule.id, { minLiquidityScore: value })} />
                </div>
                <label className="mt-3 flex items-center justify-between rounded-md bg-black/20 p-3 text-xs text-slate-300">
                  Include medium risk
                  <input type="checkbox" checked={rule.includeMediumRisk} onChange={(event) => void updateRule(rule.id, { includeMediumRisk: event.target.checked })} className="h-4 w-4 accent-radar-yellow" />
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="glass-panel overflow-hidden rounded-lg">
        <div className="flex items-center justify-between border-b border-white/10 p-5">
          <div>
            <div className="metric-label">Alert center</div>
            <div className="text-sm font-semibold text-slate-100">Triggered opportunity signals</div>
          </div>
          <div className="flex items-center gap-2">
            <BellRing size={18} className="text-radar-green" />
            <button onClick={() => void clearAlerts()} title="Clear alerts" className="grid h-9 w-9 place-items-center rounded-md border border-radar-red/30 bg-radar-red/10 text-radar-red">
              <Eraser size={15} />
            </button>
          </div>
        </div>
        <div className="max-h-[640px] overflow-auto p-4">
          <div className="space-y-3">
            {alerts.map((alert) => (
              <button key={alert.id} onClick={() => selectOpportunity(alert.opportunityId)} className="w-full rounded-lg border border-white/10 bg-white/5 p-4 text-left transition hover:border-radar-green/30">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${severityStyle[alert.severity]}`}>{alert.severity}</span>
                    <span className="font-bold text-slate-50">{alert.symbol}</span>
                  </div>
                  <span className="text-xs text-slate-500">{new Date(alert.createdAt).toLocaleTimeString()}</span>
                </div>
                <div className="text-sm text-slate-300">{alert.message}</div>
                <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                  <MiniMetric label="Spread" value={formatPercent(alert.spreadPercent)} />
                  <MiniMetric label="Net edge" value={formatPercent(alert.netEdgePercent)} />
                  <MiniMetric label="Confidence" value={alert.confidenceScore.toFixed(0)} />
                  <MiniMetric label="Score" value={alert.finalScore.toFixed(0)} />
                </div>
              </button>
            ))}
            {alerts.length === 0 && (
              <>
                <LiveEmptyState
                  status={snapshot.status}
                  title="No alerts have triggered yet"
                  description="Alert rules are active, but no live opportunity has crossed the configured net-edge, score and confidence thresholds."
                />
                <MarketPreviewTable markets={snapshot.markets} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RuleField({
  label,
  value,
  step,
  onChange
}: {
  label: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input type="number" value={value} step={step} onChange={(event) => onChange(Number(event.target.value))} className="mt-2 h-9 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50" />
    </label>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-black/20 p-2">
      <div className="text-slate-500">{label}</div>
      <div className="mt-1 font-semibold text-slate-100">{value}</div>
    </div>
  );
}
