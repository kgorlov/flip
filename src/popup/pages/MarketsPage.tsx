import { useMarketStore } from '../../store/marketStore';
import LiveEmptyState from '../components/LiveEmptyState';
import MarketCard from '../components/MarketCard';

export default function MarketsPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const { markets, status } = snapshot;

  return (
    <div className="space-y-4">
      {markets.length === 0 && (
        <LiveEmptyState
          status={status}
          title="Market cache is warming up"
          description="Waiting for Binance and MEXC live ticks. REST fallback and WebSocket streams are both enabled."
        />
      )}
      <div className="grid grid-cols-3 gap-4">
        {markets.map((market) => (
          <MarketCard key={market.symbol} market={market} />
        ))}
      </div>
    </div>
  );
}
