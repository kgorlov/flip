export const SCORING_WEIGHTS = {
  spread: 25,
  volatility: 15,
  activity: 15,
  liquidity: 15,
  momentum: 15,
  persistence: 15
} as const;

export const RISK_PENALTIES = {
  LOW: 0,
  MEDIUM: 14,
  HIGH: 32
} as const;

export const VOLATILITY_SCORE = {
  LOW: 15,
  MEDIUM: 45,
  HIGH: 72,
  EXTREME: 100
} as const;

export const DEFAULT_FILTER_THRESHOLDS = {
  minSpreadPercent: 1,
  minActivityScore: 35,
  minLiquidityScore: 35,
  minTradesPerMinute: 8,
  minVolume24h: 1_000_000,
  persistenceThresholdMs: 1500
} as const;
