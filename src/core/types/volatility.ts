export type VolatilityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME';

export interface PricePoint {
  price: number;
  high: number;
  low: number;
  timestamp: number;
}

export interface VolatilitySnapshot {
  symbol: string;
  level: VolatilityLevel;
  score: number;
  atrPercent: number;
  rangePercent: number;
  priceVelocity: number;
  impulseStrength: number;
  expansion: number;
  movement1m: number;
  movement5m: number;
  movement15m: number;
  updatedAt: number;
}
