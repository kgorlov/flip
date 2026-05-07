export type SpreadDirection = 'BUY_BINANCE_SELL_MEXC' | 'BUY_MEXC_SELL_BINANCE';

export interface SpreadSample {
  symbol: string;
  binancePrice: number;
  mexcPrice: number;
  spreadPercent: number;
  direction: SpreadDirection;
  timestamp: number;
}

export interface SpreadMetrics extends SpreadSample {
  velocity: number;
  acceleration: number;
  persistenceMs: number;
  lifetimeMs: number;
  stable: boolean;
}
