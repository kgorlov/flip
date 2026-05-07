import type { MarketRow } from '../../core/types/market';
import { formatCompact, formatPercent, formatPrice } from '../../core/utils/formatters';
import ActivityIndicator from './ActivityIndicator';
import LiquidityBar from './LiquidityBar';

export default function MarketCard({ market }: { market: MarketRow }) {
  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="font-bold text-slate-50">{market.symbol}</div>
        <div className="rounded-md border border-radar-green/25 bg-radar-green/10 px-2 py-1 text-xs font-semibold text-radar-green">{formatPercent(market.spreadPercent)}</div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-md bg-white/5 p-3">
          <div className="text-slate-400">Binance</div>
          <div className="mt-1 font-semibold text-slate-100">{formatPrice(market.binancePrice)}</div>
        </div>
        <div className="rounded-md bg-white/5 p-3">
          <div className="text-slate-400">MEXC</div>
          <div className="mt-1 font-semibold text-slate-100">{formatPrice(market.mexcPrice)}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <ActivityIndicator score={market.activityScore} tradesPerMinute={market.tradesPerMinute} />
        <LiquidityBar score={market.liquidityScore} />
      </div>
      <div className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-400">24h volume {formatCompact(market.volume24h)}</div>
    </div>
  );
}
