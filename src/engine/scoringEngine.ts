import type { ScannerSettings } from '../core/config/defaultSettings';
import { RISK_PENALTIES, SCORING_WEIGHTS, VOLATILITY_SCORE } from '../core/config/thresholds';
import type { ActivitySnapshot } from '../core/types/activity';
import type { LiquiditySnapshot } from '../core/types/liquidity';
import type { Opportunity } from '../core/types/opportunity';
import type { VolatilityLevel, VolatilitySnapshot } from '../core/types/volatility';
import type { ExecutionRisk } from './riskEngine';
import { clamp, normalizeScore, weighted } from '../core/utils/math';

const VOLATILITY_RANK: Record<VolatilityLevel, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  EXTREME: 3
};

export interface ScoreInput {
  spreadPercent: number;
  volatility: VolatilitySnapshot;
  activity: ActivitySnapshot;
  liquidity: LiquiditySnapshot;
  momentumStrength: number;
  persistenceScore: number;
  risk: ExecutionRisk;
}

export const calculateOpportunityScore = (input: ScoreInput): number => {
  const raw =
    weighted(normalizeScore(input.spreadPercent, 4), SCORING_WEIGHTS.spread) +
    weighted(VOLATILITY_SCORE[input.volatility.level], SCORING_WEIGHTS.volatility) +
    weighted(input.activity.score, SCORING_WEIGHTS.activity) +
    weighted(input.liquidity.score, SCORING_WEIGHTS.liquidity) +
    weighted(input.momentumStrength, SCORING_WEIGHTS.momentum) +
    weighted(input.persistenceScore, SCORING_WEIGHTS.persistence);

  return clamp(raw - RISK_PENALTIES[input.risk]);
};

export const passesOpportunityFilters = (opportunity: Opportunity, settings: ScannerSettings): boolean =>
  opportunity.spreadPercent > settings.minSpreadPercent &&
  VOLATILITY_RANK[opportunity.volatilityScore] >= VOLATILITY_RANK[settings.minVolatility] &&
  opportunity.activityScore > settings.minActivityScore &&
  opportunity.liquidityScore > settings.minLiquidityScore &&
  opportunity.tradesPerMinute > settings.minTradesPerMinute &&
  opportunity.volume24h > settings.minVolume24h &&
  opportunity.spreadPersistenceMs > settings.persistenceThresholdMs;
