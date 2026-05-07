import type { MarketRow } from '../../core/types/market';
import { formatCompact, formatPercent, formatPrice } from '../../core/utils/formatters';

export default function MarketPreviewTable({ markets }: { markets: MarketRow[] }) {
  if (markets.length === 0) return null;

  return (
    <div className="glass-panel overflow-hidden rounded-lg">
      <div className="border-b border-white/10 p-4">
        <div className="metric-label">Live market preview</div>
        <div className="text-sm font-semibold text-slate-100">Online Binance/MEXC prices before opportunity filters</div>
      </div>
      <div className="max-h-[360px] overflow-auto">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="sticky top-0 bg-radar-panel/95 text-xs text-slate-400 backdrop-blur">
            <tr>
              <th className="w-[110px] px-4 py-3">Pair</th>
              <th className="w-[140px] px-4 py-3">Binance</th>
              <th className="w-[140px] px-4 py-3">MEXC</th>
              <th className="w-[110px] px-4 py-3">Spread</th>
              <th className="w-[110px] px-4 py-3">Activity</th>
              <th className="px-4 py-3">Volume</th>
            </tr>
          </thead>
          <tbody>
            {markets.slice(0, 18).map((market) => (
              <tr key={market.symbol} className="border-t border-white/10">
                <td className="px-4 py-3 font-semibold text-slate-50">{market.symbol}</td>
                <td className="px-4 py-3 text-slate-300">{formatPrice(market.binancePrice)}</td>
                <td className="px-4 py-3 text-slate-300">{formatPrice(market.mexcPrice)}</td>
                <td className="px-4 py-3 font-semibold text-radar-green">{formatPercent(market.spreadPercent)}</td>
                <td className="px-4 py-3 text-radar-blue">{market.activityScore.toFixed(0)}</td>
                <td className="px-4 py-3 text-slate-400">{formatCompact(market.volume24h)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
