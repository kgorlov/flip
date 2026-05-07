import { Area, AreaChart, ReferenceDot, ReferenceLine, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowRightLeft, FlaskConical, ShieldCheck, Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { useAppStore } from '../../store/appStore';
import { useMarketStore } from '../../store/marketStore';
import { formatClockTime, formatCompact, formatDuration, formatPercent, formatPrice } from '../../core/utils/formatters';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { analyzeExitStrategy } from '../../engine/exitStrategyEngine';
import { analyzeOpportunityEdge } from '../../engine/opportunityEdgeEngine';
import EdgeAnalysisCard from '../components/EdgeAnalysisCard';
import FeeLeverageBadges from '../components/FeeLeverageBadges';
import FinancialResultCard from '../components/FinancialResultCard';
import LiveEmptyState from '../components/LiveEmptyState';
import MarketPreviewTable from '../components/MarketPreviewTable';
import MomentumBadge from '../components/MomentumBadge';
import OrderbookLadder from '../components/OrderbookLadder';
import OrderbookPressureCard from '../components/OrderbookPressureCard';
import RiskBadge from '../components/RiskBadge';
import SpreadVelocityBadge from '../components/SpreadVelocityBadge';
import VolatilityBadge from '../components/VolatilityBadge';

export default function OpportunityDetailsPage() {
  const selectedId = useAppStore((state) => state.selectedOpportunityId);
  const setPage = useAppStore((state) => state.setPage);
  const snapshot = useMarketStore((state) => state.snapshot);
  const details = useMarketStore((state) => state.snapshot.details);
  const executeOpportunity = useSandboxTradingStore((state) => state.executeOpportunity);
  const hydrateSandbox = useSandboxTradingStore((state) => state.hydrate);
  const sandboxSettings = useSandboxTradingStore((state) => state.settings);
  const opportunity = details.find((item) => item.id === selectedId) ?? details[0];
  const peakGapPoint = opportunity?.spreadHistory.reduce((peak, point) => (Math.abs(point.priceGap) > Math.abs(peak.priceGap) ? point : peak), opportunity.spreadHistory[0]);
  const exitPlan = opportunity ? analyzeExitStrategy(opportunity, sandboxSettings) : undefined;
  const edgeAnalysis = opportunity ? analyzeOpportunityEdge(opportunity, sandboxSettings) : undefined;

  useEffect(() => {
    void hydrateSandbox();
  }, [hydrateSandbox]);

  if (!opportunity) {
    return (
      <div className="space-y-4">
        <LiveEmptyState
          status={snapshot.status}
          title="No active opportunity selected"
          description="Open an opportunity from the matrix, or wait for a candidate to pass the spread, liquidity, activity and persistence filters."
        />
        <MarketPreviewTable markets={snapshot.markets} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-lg p-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-50">{opportunity.symbol}</h1>
              <ArrowRightLeft size={18} className="text-radar-blue" />
              <span className="rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 text-xs font-semibold text-radar-green">{opportunity.direction.replaceAll('_', ' ')}</span>
              <FeeLeverageBadges profile={opportunity.feeLeverage} />
            </div>
            <div className="mt-2 text-sm text-slate-400">Binance {formatPrice(opportunity.binancePrice)} · MEXC {formatPrice(opportunity.mexcPrice)}</div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold text-radar-green">{formatPercent(opportunity.spreadPercent)}</div>
            <div className="text-xs text-slate-400">final score {opportunity.finalScore.toFixed(0)}</div>
            <button
              onClick={async () => {
                await hydrateSandbox();
                await executeOpportunity(opportunity, snapshot.status.mockMode ? 'MOCK' : 'LIVE');
                setPage('sandbox');
              }}
              className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 px-3 text-sm font-semibold text-radar-green"
              title="Simulate paper trade"
            >
              <FlaskConical size={15} />
              Paper trade
            </button>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Metric label="Persistence" value={formatDuration(opportunity.spreadPersistenceMs)} />
          <Metric label="24h volume" value={formatCompact(opportunity.volume24h)} />
          <Metric label="Trades/min" value={opportunity.tradesPerMinute.toFixed(0)} />
          <Metric label="Activity" value={opportunity.activityScore.toFixed(0)} />
          <Metric label="Liquidity" value={opportunity.liquidityScore.toFixed(0)} />
          <Metric label="Orderbook" value={opportunity.orderbookHealth} />
          <Metric label="Max lev" value={`${opportunity.feeLeverage?.exchangeMaxLeverage ?? 1}x`} />
          <Metric label="Risk cap" value={`${opportunity.feeLeverage?.maxRecommendedLeverage ?? 1}x`} />
        </div>
      </div>

      <div className="grid grid-cols-[1.2fr_0.8fr] gap-4">
        <div className="glass-panel rounded-lg p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="metric-label">Exchange divergence</div>
              <div className="text-sm font-semibold text-slate-100">Binance and MEXC price tracks</div>
            </div>
            <SpreadVelocityBadge velocity={opportunity.spreadVelocity} />
          </div>
          <div className="mb-3 flex items-center gap-3 text-xs">
            <ChartKey color="bg-radar-blue" label="Binance" />
            <ChartKey color="bg-radar-yellow" label="MEXC" />
            <ChartKey color="bg-radar-green" label="Gap" />
            {peakGapPoint && (
              <span className="ml-auto rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 font-semibold text-radar-green">
                Peak {formatPrice(Math.abs(peakGapPoint.priceGap))} at {formatClockTime(peakGapPoint.time)}
              </span>
            )}
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={opportunity.spreadHistory}>
                <XAxis dataKey="time" hide />
                <YAxis yAxisId="price" width={62} domain={['auto', 'auto']} tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(value: number) => formatPrice(value)} />
                <YAxis yAxisId="gap" orientation="right" width={52} tick={{ fill: '#20f59a', fontSize: 11 }} tickFormatter={(value: number) => formatPrice(value)} />
                <Tooltip
                  contentStyle={{ background: '#0c171d', border: '1px solid rgba(32,245,154,0.2)', borderRadius: 6 }}
                  formatter={(value, name) => [name === 'Spread %' ? formatPercent(Number(value)) : formatPrice(Number(value)), name]}
                  labelFormatter={(value) => formatClockTime(Number(value))}
                />
                {peakGapPoint && (
                  <>
                    <ReferenceLine yAxisId="gap" x={peakGapPoint.time} stroke="#20f59a" strokeDasharray="3 3" ifOverflow="extendDomain" />
                    <ReferenceDot yAxisId="gap" x={peakGapPoint.time} y={peakGapPoint.priceGap} r={5} fill="#20f59a" stroke="#071116" strokeWidth={2} ifOverflow="extendDomain" />
                  </>
                )}
                <Line yAxisId="price" name="Binance" type="monotone" dataKey="binancePrice" stroke="#2ea8ff" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line yAxisId="price" name="MEXC" type="monotone" dataKey="mexcPrice" stroke="#f6d650" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line yAxisId="gap" name="Gap" type="monotone" dataKey="priceGap" stroke="#20f59a" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4">
          <div className="glass-panel rounded-lg p-4">
            <div className="metric-label">Signal stack</div>
            <div className="mt-4 flex flex-wrap gap-2">
              <VolatilityBadge value={opportunity.volatilityScore} />
              <RiskBadge value={opportunity.estimatedExecutionRisk} />
              <MomentumBadge strength={opportunity.momentumStrength} />
            </div>
            <div className="mt-4 rounded-md border border-white/10 bg-white/5 p-4">
              <div className="mb-2 flex items-center gap-2 text-radar-green">
                <ShieldCheck size={16} />
                <span className="text-sm font-semibold text-slate-100">Recommendation</span>
              </div>
              <div className="text-2xl font-bold text-slate-50">{opportunity.recommendation.replaceAll('_', ' ')}</div>
            </div>
          </div>
          <OrderbookPressureCard buyPressure={opportunity.buyPressure} sellPressure={opportunity.sellPressure} imbalance={opportunity.orderbookImbalance} />
        </div>
      </div>

      {edgeAnalysis && <EdgeAnalysisCard analysis={edgeAnalysis} />}

      {edgeAnalysis && exitPlan && <FinancialResultCard analysis={edgeAnalysis} exitPlan={exitPlan} />}

      <div className="grid grid-cols-2 gap-4">
        <OrderbookLadder title="Binance" book={opportunity.orderbooks.binance} />
        <OrderbookLadder title="MEXC" book={opportunity.orderbooks.mexc} />
      </div>

      {exitPlan && (
        <div className="glass-panel rounded-lg p-4">
          <div className="mb-4">
            <div className="metric-label">TP / SL planner</div>
            <div className="text-sm font-semibold text-slate-100">Sandbox exit levels from live spread, fees, slippage and risk buffer</div>
          </div>
          <div className="grid grid-cols-4 gap-3">
            <Metric label="Take profit +" value={`${formatPercent(exitPlan.takeProfitSpreadPercent)} / ${formatPrice(Math.abs(exitPlan.takeProfitPriceGap))}`} />
            <Metric label="Stop loss -" value={`${formatPercent(exitPlan.stopLossSpreadPercent)} / ${formatPrice(Math.abs(exitPlan.stopLossPriceGap))}`} />
            <Metric label="Net edge" value={formatPercent(exitPlan.expectedNetEdgePercent)} />
            <Metric label="Confidence" value={exitPlan.confidence.toFixed(0)} />
          </div>
        </div>
      )}

      <div className="glass-panel rounded-lg p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="metric-label">Volatility graph</div>
            <div className="text-sm font-semibold text-slate-100">Expansion and impulse intensity</div>
          </div>
          <Sparkles size={18} className="text-radar-yellow" />
        </div>
        <div className="h-[170px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={opportunity.volatilityHistory}>
              <XAxis dataKey="time" hide />
              <YAxis width={40} tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#0c171d', border: '1px solid rgba(46,168,255,0.2)', borderRadius: 6 }} />
              <Area type="monotone" dataKey="score" stroke="#2ea8ff" fill="#2ea8ff" fillOpacity={0.18} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-white/5 p-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="mt-1 truncate font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function ChartKey({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-slate-400">
      <span className={`h-2 w-5 rounded-full ${color}`} />
      {label}
    </span>
  );
}
