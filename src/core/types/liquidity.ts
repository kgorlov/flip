import type { OrderbookHealth } from './orderbook';

export interface LiquiditySnapshot {
  symbol: string;
  score: number;
  bidDepth: number;
  askDepth: number;
  totalDepth: number;
  bidAskSpreadPercent: number;
  estimatedSlippagePercent: number;
  resilience: number;
  health: OrderbookHealth;
  updatedAt: number;
}
