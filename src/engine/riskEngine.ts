import type { ActivitySnapshot } from '../core/types/activity';
import type { LiquiditySnapshot } from '../core/types/liquidity';
import type { OrderbookPressure } from '../core/types/orderbook';
import type { SpreadMetrics } from '../core/types/spread';
import { clamp } from '../core/utils/math';

export type ExecutionRisk = 'LOW' | 'MEDIUM' | 'HIGH';

export interface RiskInput {
  spread: SpreadMetrics;
  liquidity: LiquiditySnapshot;
  activity: ActivitySnapshot;
  orderbook: OrderbookPressure;
  now: number;
  latestQuoteAt: number;
}

export const calculateRiskPenaltyScore = (input: RiskInput): number => {
  const stalePenalty = input.now - input.latestQuoteAt > 3000 ? 28 : 0;
  const thinBookPenalty = input.liquidity.score < 35 ? 24 : input.liquidity.score < 55 ? 12 : 0;
  const gapPenalty = clamp(input.liquidity.bidAskSpreadPercent * 700);
  const instabilityPenalty = clamp(Math.abs(input.spread.acceleration) * 2 + Math.max(0, -input.spread.velocity) * 5);
  const activityPenalty = input.activity.score < 35 ? 18 : 0;
  const spoofingPenalty = input.orderbook.spoofingRisk > 65 ? 18 : input.orderbook.spoofingRisk > 45 ? 8 : 0;
  const collapsePenalty = input.spread.persistenceMs < 1500 ? 12 : 0;
  return clamp(stalePenalty + thinBookPenalty + gapPenalty * 0.18 + instabilityPenalty * 0.16 + activityPenalty + spoofingPenalty + collapsePenalty);
};

export const estimateExecutionRisk = (input: RiskInput): ExecutionRisk => {
  const penalty = calculateRiskPenaltyScore(input);
  if (penalty >= 54) return 'HIGH';
  if (penalty >= 25) return 'MEDIUM';
  return 'LOW';
};
