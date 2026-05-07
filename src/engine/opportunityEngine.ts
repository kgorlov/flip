import type { ScannerSettings } from '../core/config/defaultSettings';
import type { ActivitySnapshot } from '../core/types/activity';
import type { FeeRateProfile } from '../core/types/feeLeverage';
import type { LiquiditySnapshot } from '../core/types/liquidity';
import type { ExchangeId, MarketTicker } from '../core/types/market';
import type { MomentumSnapshot } from '../core/types/momentum';
import type { Opportunity } from '../core/types/opportunity';
import type { OrderbookPressure } from '../core/types/orderbook';
import type { SpreadMetrics } from '../core/types/spread';
import type { VolatilitySnapshot } from '../core/types/volatility';
import { assessSpreadPersistence } from './spreadPersistenceEngine';
import { calculateOpportunityScore, passesOpportunityFilters } from './scoringEngine';
import { estimateExecutionRisk } from './riskEngine';
import { analyzeFeeLeverage } from './feeLeverageEngine';
import { clamp } from '../core/utils/math';

export interface OpportunityBuildInput {
  symbol: string;
  binanceTicker: MarketTicker;
  mexcTicker: MarketTicker;
  spread: SpreadMetrics;
  volatility: VolatilitySnapshot;
  activity: ActivitySnapshot;
  liquidity: LiquiditySnapshot;
  orderbook: OrderbookPressure;
  momentum: MomentumSnapshot;
  settings: ScannerSettings;
  now: number;
  exchangeMaxLeverage?: number;
  feeOverrides?: Partial<Record<ExchangeId, FeeRateProfile>>;
}

export const buildOpportunity = (input: OpportunityBuildInput): Opportunity | null => {
  const latestQuoteAt = Math.min(input.binanceTicker.updatedAt, input.mexcTicker.updatedAt);
  const persistence = assessSpreadPersistence(input.spread, input.settings.persistenceThresholdMs);
  const risk = estimateExecutionRisk({
    spread: input.spread,
    liquidity: input.liquidity,
    activity: input.activity,
    orderbook: input.orderbook,
    now: input.now,
    latestQuoteAt
  });

  const baseFinalScore = calculateOpportunityScore({
    spreadPercent: input.spread.spreadPercent,
    volatility: input.volatility,
    activity: input.activity,
    liquidity: input.liquidity,
    momentumStrength: input.momentum.strength,
    persistenceScore: persistence.score,
    risk
  });
  const feeLeverage = analyzeFeeLeverage({
    symbol: input.symbol,
    direction: input.spread.direction,
    finalScore: baseFinalScore,
    spreadPercent: input.spread.spreadPercent,
    liquidityScore: input.liquidity.score,
    activityScore: input.activity.score,
    volatilityScore: input.volatility.level,
    estimatedExecutionRisk: risk,
    exchangeMaxLeverage: input.exchangeMaxLeverage,
    feeOverrides: input.feeOverrides
  });
  const finalScore = clamp(baseFinalScore + feeLeverage.feePriorityBoost);

  const opportunity: Opportunity = {
    id: `${input.symbol}-${input.spread.direction}`,
    symbol: input.symbol,
    binancePrice: input.binanceTicker.lastPrice,
    mexcPrice: input.mexcTicker.lastPrice,
    spreadPercent: input.spread.spreadPercent,
    spreadVelocity: input.spread.velocity,
    spreadPersistenceMs: input.spread.persistenceMs,
    volatilityScore: input.volatility.level,
    activityScore: input.activity.score,
    liquidityScore: input.liquidity.score,
    orderbookHealth: input.orderbook.health,
    momentumStrength: input.momentum.strength,
    direction: input.spread.direction,
    estimatedExecutionRisk: risk,
    volume24h: Math.min(input.binanceTicker.volume24h, input.mexcTicker.volume24h),
    tradesPerMinute: input.activity.tradesPerMinute,
    finalScore,
    feeLeverage,
    updatedAt: input.now
  };

  return persistence.valid && passesOpportunityFilters(opportunity, input.settings) ? opportunity : null;
};
