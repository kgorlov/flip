import { useAppStore } from '../../store/appStore';
import { useMarketStore } from '../../store/marketStore';
import LiveEmptyState from '../components/LiveEmptyState';
import MarketPreviewTable from '../components/MarketPreviewTable';
import SpreadTable from '../components/SpreadTable';

export default function OpportunitiesPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const selectOpportunity = useAppStore((state) => state.selectOpportunity);
  const { opportunities, markets, status } = snapshot;

  return (
    <div className="space-y-4">
      <SpreadTable opportunities={opportunities} onOpen={selectOpportunity} />
      {opportunities.length === 0 && markets.length > 0 && (
        <LiveEmptyState
          status={status}
          title="No executable opportunities through current filters"
          description="The scanner is receiving live prices, but spread, persistence, liquidity or activity thresholds are filtering the candidates out."
        />
      )}
      {opportunities.length === 0 && <MarketPreviewTable markets={markets} />}
    </div>
  );
}
