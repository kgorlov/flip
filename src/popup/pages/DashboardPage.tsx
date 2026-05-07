import { Activity, Flame, Layers, Percent, Target, Waves } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useMarketStore } from '../../store/marketStore';
import { formatCompact, formatPercent } from '../../core/utils/formatters';
import CustomizableWidgetGrid, { type CustomizableWidget } from '../components/CustomizableWidgetGrid';
import LiveEmptyState from '../components/LiveEmptyState';
import OpportunityCard from '../components/OpportunityCard';
import ScannerStatus from '../components/ScannerStatus';
import TopSpreadCard from '../components/TopSpreadCard';

export default function DashboardPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const startScanner = useMarketStore((state) => state.startScanner);
  const stopScanner = useMarketStore((state) => state.stopScanner);
  const setMockMode = useMarketStore((state) => state.setMockMode);
  const selectOpportunity = useAppStore((state) => state.selectOpportunity);
  const top = snapshot.opportunities[0];
  const topActivity = [...snapshot.opportunities].sort((left, right) => right.activityScore - left.activityScore)[0];
  const topVolatility = snapshot.opportunities.find((item) => item.volatilityScore === 'EXTREME' || item.volatilityScore === 'HIGH') ?? top;

  const widgets: CustomizableWidget[] = [
    {
      id: 'top-spread',
      title: 'Top spread',
      render: <TopSpreadCard title="Top spread" value={top ? formatPercent(top.spreadPercent) : '0.00%'} hint={top?.symbol ?? snapshot.stats.topSpreadPair} icon={<Percent size={18} />} tone="green" />
    },
    {
      id: 'top-volatility',
      title: 'Top volatility',
      render: <TopSpreadCard title="Top volatility" value={topVolatility?.volatilityScore ?? 'LOW'} hint={topVolatility?.symbol ?? snapshot.stats.topVolatilityPair} icon={<Waves size={18} />} tone="yellow" />
    },
    {
      id: 'top-activity',
      title: 'Top activity',
      render: <TopSpreadCard title="Top activity" value={topActivity ? topActivity.activityScore.toFixed(0) : '0'} hint={topActivity ? `${topActivity.symbol} | ${topActivity.tradesPerMinute.toFixed(0)}/min` : snapshot.stats.mostActivePair} icon={<Activity size={18} />} tone="blue" />
    },
    {
      id: 'radar-score',
      title: 'Radar score',
      render: <TopSpreadCard title="Radar score" value={top ? top.finalScore.toFixed(0) : '0'} hint={`${snapshot.stats.totalOpportunities} live opportunities`} icon={<Target size={18} />} tone={top && top.estimatedExecutionRisk === 'HIGH' ? 'red' : 'green'} />
    },
    {
      id: 'scanner-status',
      title: 'Scanner status',
      className: 'col-span-4',
      render: (
        <ScannerStatus
          status={snapshot.status}
          onStart={() => void startScanner()}
          onStop={() => void stopScanner()}
          onMockToggle={() => void setMockMode(!snapshot.status.mockMode)}
        />
      )
    },
    {
      id: 'prime-candidates',
      title: 'Prime candidates',
      className: 'col-span-3',
      render: <PrimeCandidatesPanel onSelect={selectOpportunity} />
    },
    {
      id: 'market-sidebar',
      title: 'Market sidebar',
      className: 'col-span-1',
      render: <MarketSidebar />
    }
  ];

  return (
    <div className="space-y-4">
      <CustomizableWidgetGrid pageId="dashboard" widgets={widgets} />
      {snapshot.markets.length === 0 && (
        <LiveEmptyState
          status={snapshot.status}
          title="Live scanner is warming up"
          description="FLIP RADAR is opening Binance/MEXC streams and REST fallback. Market rows will appear as soon as both exchanges return the first tick."
        />
      )}
    </div>
  );
}

function PrimeCandidatesPanel({ onSelect }: { onSelect: (opportunityId: string) => void }) {
  const snapshot = useMarketStore((state) => state.snapshot);

  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Prime candidates</div>
          <div className="text-sm font-semibold text-slate-100">Sorted by final execution score</div>
        </div>
        <Flame size={18} className="text-radar-green" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        {snapshot.opportunities.slice(0, 4).map((opportunity) => (
          <OpportunityCard key={opportunity.id} opportunity={opportunity} onOpen={onSelect} />
        ))}
        {snapshot.opportunities.length === 0 && <div className="col-span-2 rounded-lg border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">No valid spreads through the current filters.</div>}
      </div>
    </div>
  );
}

function MarketSidebar() {
  const snapshot = useMarketStore((state) => state.snapshot);

  return (
    <div className="space-y-4">
      <div className="glass-panel rounded-lg p-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="metric-label">Market breadth</div>
          <Layers size={18} className="text-radar-blue" />
        </div>
        <div className="space-y-3 text-sm">
          <StatRow label="Tracked pairs" value={snapshot.status.symbols.length.toString()} />
          <StatRow label="Average spread" value={formatPercent(snapshot.stats.averageSpread)} />
          <StatRow label="Most active pair" value={snapshot.stats.mostActivePair} />
          <StatRow label="Reconnects" value={snapshot.status.reconnects.toString()} />
          <StatRow label="Visible volume" value={formatCompact(snapshot.markets.reduce((acc, market) => acc + market.volume24h, 0))} />
        </div>
      </div>
      <div className="glass-panel rounded-lg p-4">
        <div className="metric-label">Hot pair priority</div>
        <div className="mt-3 space-y-2">
          {snapshot.markets.slice(0, 8).map((market) => (
            <div key={market.symbol} className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-100">{market.symbol}</span>
              <span className="text-radar-blue">{market.activityScore.toFixed(0)} activity</span>
            </div>
          ))}
          {snapshot.markets.length === 0 && (
            <div className="rounded-md border border-white/10 bg-white/5 p-4 text-xs text-slate-400">
              Waiting for live market rows.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2">
      <span className="text-slate-400">{label}</span>
      <span className="font-semibold text-slate-100">{value}</span>
    </div>
  );
}
