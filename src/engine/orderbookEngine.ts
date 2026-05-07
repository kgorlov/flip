import type { OrderbookSnapshot } from '../core/types/market';
import type { OrderbookHealth, OrderbookPressure } from '../core/types/orderbook';
import { evaluateLiquidity } from './liquidityEngine';
import { clamp, median, safeDiv, sum } from '../core/utils/math';

export const analyzeOrderbookPressure = (orderbook: OrderbookSnapshot): OrderbookPressure => {
  const bidNotionals = orderbook.bids.slice(0, 10).map((level) => level.price * level.quantity);
  const askNotionals = orderbook.asks.slice(0, 10).map((level) => level.price * level.quantity);
  const bidDepth = sum(bidNotionals);
  const askDepth = sum(askNotionals);
  const totalDepth = bidDepth + askDepth;
  const bidPressure = safeDiv(bidDepth, totalDepth) * 100;
  const askPressure = safeDiv(askDepth, totalDepth) * 100;
  const imbalance = bidPressure - askPressure;
  const allLevels = [...bidNotionals, ...askNotionals];
  const medianDepth = median(allLevels);
  const largestWall = Math.max(0, ...allLevels);
  const wallStrength = medianDepth <= 0 ? 0 : clamp((largestWall / medianDepth) * 12);
  const liquidity = evaluateLiquidity(orderbook);
  const spoofingRisk = clamp(wallStrength * 0.45 + liquidity.bidAskSpreadPercent * 350 + (100 - liquidity.resilience) * 0.25);
  const aggressiveOrderFlow = clamp(Math.abs(imbalance) * 1.2 + wallStrength * 0.2);
  const health: OrderbookHealth =
    liquidity.health === 'BAD' || spoofingRisk > 72 ? 'BAD' : liquidity.health === 'GOOD' && spoofingRisk < 42 ? 'GOOD' : 'NORMAL';

  return {
    symbol: orderbook.symbol,
    bidPressure,
    askPressure,
    imbalance,
    wallStrength,
    spoofingRisk,
    aggressiveOrderFlow,
    health,
    updatedAt: orderbook.updatedAt
  };
};
