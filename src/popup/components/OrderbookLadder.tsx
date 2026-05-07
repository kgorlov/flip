import type { OrderbookLevel, OrderbookSnapshot } from '../../core/types/market';
import { formatCompact, formatPrice } from '../../core/utils/formatters';

export default function OrderbookLadder({
  title,
  book
}: {
  title: string;
  book?: OrderbookSnapshot;
}) {
  const asks = book?.asks.slice(0, 8).reverse() ?? [];
  const bids = book?.bids.slice(0, 8) ?? [];
  const maxNotional = Math.max(1, ...[...asks, ...bids].map((level) => level.price * level.quantity));
  const bestBid = book?.bids[0]?.price ?? 0;
  const bestAsk = book?.asks[0]?.price ?? 0;
  const spread = bestBid > 0 && bestAsk > 0 ? ((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 100 : 0;

  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">{title} orderbook</div>
          <div className="text-sm font-semibold text-slate-100">
            {book ? `Bid ${formatPrice(bestBid)} · Ask ${formatPrice(bestAsk)}` : 'Waiting for depth'}
          </div>
        </div>
        <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs font-semibold text-slate-300">
          {spread.toFixed(3)}%
        </span>
      </div>

      <div className="space-y-1">
        {asks.map((level, index) => (
          <BookRow key={`ask-${level.price}-${index}`} level={level} maxNotional={maxNotional} side="ask" />
        ))}
        <div className="my-2 rounded-md border border-white/10 bg-black/30 px-3 py-2 text-center text-xs font-semibold text-slate-300">
          MID {bestBid > 0 && bestAsk > 0 ? formatPrice((bestBid + bestAsk) / 2) : 'warming'}
        </div>
        {bids.map((level, index) => (
          <BookRow key={`bid-${level.price}-${index}`} level={level} maxNotional={maxNotional} side="bid" />
        ))}
      </div>
    </div>
  );
}

function BookRow({
  level,
  maxNotional,
  side
}: {
  level: OrderbookLevel;
  maxNotional: number;
  side: 'bid' | 'ask';
}) {
  const notional = level.price * level.quantity;
  const width = Math.max(3, Math.min(100, (notional / maxNotional) * 100));
  const sideClass = side === 'bid' ? 'text-radar-green' : 'text-radar-red';
  const barClass = side === 'bid' ? 'bg-radar-green/12' : 'bg-radar-red/12';

  return (
    <div className="relative grid h-8 grid-cols-[1fr_0.9fr_0.9fr] items-center overflow-hidden rounded-md bg-white/[0.035] px-3 text-xs">
      <div className={`absolute inset-y-0 right-0 ${barClass}`} style={{ width: `${width}%` }} />
      <span className={`relative z-10 font-semibold ${sideClass}`}>{formatPrice(level.price)}</span>
      <span className="relative z-10 text-right text-slate-300">{formatCompact(level.quantity)}</span>
      <span className="relative z-10 text-right text-slate-500">{formatCompact(notional)}</span>
    </div>
  );
}
