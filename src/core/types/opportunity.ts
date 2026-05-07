import type { OrderbookHealth } from './orderbook';
import type { OrderbookSnapshot } from './market';
import type { SpreadDirection } from './spread';
import type { VolatilityLevel } from './volatility';
import type { FeeLeverageProfile } from './feeLeverage';

export interface Opportunity {
  id: string;

  symbol: string;

  binancePrice: number;
  mexcPrice: number;

  spreadPercent: number;

  spreadVelocity: number;

  spreadPersistenceMs: number;

  volatilityScore: VolatilityLevel;

  activityScore: number;

  liquidityScore: number;

  orderbookHealth: OrderbookHealth;

  momentumStrength: number;

  direction: SpreadDirection;

  estimatedExecutionRisk: 'LOW' | 'MEDIUM' | 'HIGH';

  volume24h: number;

  tradesPerMinute: number;

  finalScore: number;

  feeLeverage?: FeeLeverageProfile;

  updatedAt: number;
}

export interface OpportunityDetails extends Opportunity {
  spreadHistory: Array<{
    time: number;
    spread: number;
    binancePrice: number;
    mexcPrice: number;
    priceGap: number;
  }>;
  volatilityHistory: Array<{ time: number; score: number }>;
  orderbooks: {
    binance?: OrderbookSnapshot;
    mexc?: OrderbookSnapshot;
  };
  buyPressure: number;
  sellPressure: number;
  orderbookImbalance: number;
  recommendation: 'WATCH' | 'MANUAL_REVIEW' | 'AVOID';
}
