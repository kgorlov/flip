import type { LiquiditySnapshot } from '../core/types/liquidity';
import type { OrderbookSnapshot } from '../core/types/market';
import type { OrderbookHealth } from '../core/types/orderbook';
import { clamp, normalizeScore, safeDiv, sum } from '../core/utils/math';

const DEFAULT_NOTIONAL = 5000;

const depthValue = (levels: Array<{ price: number; quantity: number }>, maxLevels = 10): number =>
  sum(levels.slice(0, maxLevels).map((level) => level.price * level.quantity));

export const calculateBidAskSpreadPercent = (orderbook: OrderbookSnapshot): number => {
  const bid = orderbook.bids[0]?.price ?? 0;
  const ask = orderbook.asks[0]?.price ?? 0;
  const mid = (bid + ask) / 2;
  if (bid <= 0 || ask <= 0 || mid <= 0) return 100;
  return ((ask - bid) / mid) * 100;
};

export const estimateSlippagePercent = (
  levels: Array<{ price: number; quantity: number }>,
  side: 'buy' | 'sell',
  targetNotional = DEFAULT_NOTIONAL
): number => {
  if (levels.length === 0 || targetNotional <= 0) return 100;
  const bestPrice = levels[0].price;
  let remaining = targetNotional;
  let filledBase = 0;
  let paid = 0;

  for (const level of levels) {
    const levelNotional = level.price * level.quantity;
    const takeNotional = Math.min(remaining, levelNotional);
    const takeBase = takeNotional / level.price;
    filledBase += takeBase;
    paid += takeBase * level.price;
    remaining -= takeNotional;
    if (remaining <= 0) break;
  }

  if (remaining > 0 || filledBase <= 0) return 100;
  const averagePrice = paid / filledBase;
  const raw = side === 'buy' ? ((averagePrice - bestPrice) / bestPrice) * 100 : ((bestPrice - averagePrice) / bestPrice) * 100;
  return Math.max(0, raw);
};

export const healthFromLiquidityScore = (score: number): OrderbookHealth => {
  if (score >= 70) return 'GOOD';
  if (score >= 35) return 'NORMAL';
  return 'BAD';
};

export const evaluateLiquidity = (
  orderbook: OrderbookSnapshot,
  timestamp = orderbook.updatedAt,
  targetNotional = DEFAULT_NOTIONAL
): LiquiditySnapshot => {
  const bidDepth = depthValue(orderbook.bids);
  const askDepth = depthValue(orderbook.asks);
  const totalDepth = bidDepth + askDepth;
  const bidAskSpreadPercent = calculateBidAskSpreadPercent(orderbook);
  const buySlippage = estimateSlippagePercent(orderbook.asks, 'buy', targetNotional);
  const sellSlippage = estimateSlippagePercent(orderbook.bids, 'sell', targetNotional);
  const estimatedSlippagePercent = (buySlippage + sellSlippage) / 2;
  const symmetry = 100 - clamp(Math.abs(safeDiv(bidDepth - askDepth, totalDepth)) * 100);
  const resilience = clamp(symmetry * 0.58 + normalizeScore(Math.min(bidDepth, askDepth), 150_000) * 0.42);
  const spreadPenalty = clamp(bidAskSpreadPercent * 900);
  const slippagePenalty = clamp(estimatedSlippagePercent * 240);
  const score = clamp(normalizeScore(totalDepth, 350_000) * 0.46 + resilience * 0.34 + (100 - spreadPenalty) * 0.1 + (100 - slippagePenalty) * 0.1);

  return {
    symbol: orderbook.symbol,
    score,
    bidDepth,
    askDepth,
    totalDepth,
    bidAskSpreadPercent,
    estimatedSlippagePercent,
    resilience,
    health: healthFromLiquidityScore(score),
    updatedAt: timestamp
  };
};
