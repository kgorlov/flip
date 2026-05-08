import type { OpportunityEdgeAnalysis } from '../core/types/edge';
import type { ExitStrategy } from '../core/types/exitStrategy';
import type { Opportunity } from '../core/types/opportunity';
import type { SandboxTrade, SandboxTradingSettings } from '../core/types/sandboxTrading';
import { clamp } from '../core/utils/math';
import { analyzeExitStrategy } from './exitStrategyEngine';
import { analyzeOpportunityEdge } from './opportunityEdgeEngine';
import { buildAutoFlipSymbolTraining } from './autoFlipTrainingEngine';

export interface AutoFlipGuardState {
  enabled: boolean;
  allowed: boolean;
  reason: string;
  netPnlUsdt: number;
  drawdownUsdt: number;
  lossStreak: number;
  trades: number;
}

export interface AutoFlipPlan {
  opportunity: Opportunity;
  edge: OpportunityEdgeAnalysis;
  exitStrategy: ExitStrategy;
  priorityScore: number;
  sizedNotionalUsdt: number;
  expectedProfitUsdt: number;
  blockers: string[];
  reasons: string[];
}

const riskPenalty = {
  LOW: 0,
  MEDIUM: 12,
  HIGH: 42
} as const;

const volatilityBoost = {
  LOW: 0,
  MEDIUM: 3,
  HIGH: 7,
  EXTREME: 4
} as const;

const forcedHardBlockers = new Set([
  'Invalid prices',
  'No executable spread',
  'Quote is too stale'
]);

export const autoFlipProfitGuardState = (
  trades: SandboxTrade[],
  settings: SandboxTradingSettings
): AutoFlipGuardState => {
  const executable = trades
    .filter((trade) => trade.trigger === 'AUTO_FLIP' && trade.status !== 'REJECTED')
    .filter((trade) => settings.autoFlipSessionStartedAt <= 0 || trade.createdAt >= settings.autoFlipSessionStartedAt)
    .sort((left, right) => left.createdAt - right.createdAt);
  const netPnlUsdt = executable.reduce((sum, trade) => sum + trade.netPnlUsdt, 0);
  let cumulative = 0;
  let peak = 0;
  let drawdownUsdt = 0;

  executable.forEach((trade) => {
    cumulative += trade.netPnlUsdt;
    peak = Math.max(peak, cumulative);
    drawdownUsdt = Math.max(drawdownUsdt, peak - cumulative);
  });

  const newestFirst = [...executable].sort((left, right) => right.createdAt - left.createdAt);
  let lossStreak = 0;
  for (const trade of newestFirst) {
    if (trade.netPnlUsdt >= 0) break;
    lossStreak += 1;
  }

  if (!settings.autoFlipProfitGuardEnabled) {
    return {
      enabled: false,
      allowed: true,
      reason: 'Guard disabled',
      netPnlUsdt,
      drawdownUsdt,
      lossStreak,
      trades: executable.length
    };
  }

  if (drawdownUsdt >= settings.autoFlipMaxDrawdownUsdt) {
    return {
      enabled: true,
      allowed: false,
      reason: `Drawdown ${drawdownUsdt.toFixed(2)} USDT`,
      netPnlUsdt,
      drawdownUsdt,
      lossStreak,
      trades: executable.length
    };
  }

  if (lossStreak >= settings.autoFlipStopAfterLossStreak) {
    return {
      enabled: true,
      allowed: false,
      reason: `${lossStreak} loss streak`,
      netPnlUsdt,
      drawdownUsdt,
      lossStreak,
      trades: executable.length
    };
  }

  return {
    enabled: true,
    allowed: true,
    reason: 'Guard clear',
    netPnlUsdt,
    drawdownUsdt,
    lossStreak,
    trades: executable.length
  };
};

const candidateNotional = (
  opportunity: Opportunity,
  edge: OpportunityEdgeAnalysis,
  settings: SandboxTradingSettings
): number => {
  const baseNotional = Math.min(settings.defaultNotionalUsdt, settings.maxNotionalUsdt);
  const edgeRamp = clamp(edge.netEdgePercent / 0.8, 0.25, 1);
  const liquidityRamp = clamp(opportunity.liquidityScore / 100, 0.2, 1);
  const riskRamp =
    opportunity.estimatedExecutionRisk === 'LOW' ? 1 : opportunity.estimatedExecutionRisk === 'MEDIUM' ? 0.55 : 0.15;
  const scoreRamp = clamp(opportunity.finalScore / 100, 0.35, 1);
  return clamp(baseNotional * edgeRamp * liquidityRamp * riskRamp * scoreRamp, 25, settings.maxNotionalUsdt);
};

export const buildAutoFlipPlan = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings,
  lastAutoFlipAtBySymbol: Record<string, number>,
  now = Date.now(),
  force = false
): AutoFlipPlan => {
  const edge = analyzeOpportunityEdge(opportunity, settings, now);
  const exitStrategy = analyzeExitStrategy(opportunity, settings);
  const blockers = [...edge.blockers];
  const reasons = [...edge.reasons];
  const quoteAgeMs = now - opportunity.updatedAt;
  const lastAutoFlipAt = lastAutoFlipAtBySymbol[opportunity.symbol] ?? 0;
  const cooldownLeftMs = settings.autoFlipCooldownMs - (now - lastAutoFlipAt);
  const stronglyStaleQuoteMs = Math.max(settings.autoFlipMaxQuoteAgeMs * 4, 45_000);

  if (opportunity.binancePrice <= 0 || opportunity.mexcPrice <= 0) blockers.push('Invalid prices');
  if (opportunity.spreadPercent <= 0) blockers.push('No executable spread');
  if (quoteAgeMs > stronglyStaleQuoteMs) blockers.push('Quote is too stale');

  if (settings.rejectHighRisk && opportunity.estimatedExecutionRisk === 'HIGH') blockers.push('High risk is rejected');
  if (opportunity.finalScore < settings.minFinalScore) blockers.push('Final score below minimum');
  if (edge.netEdgePercent < settings.autoFlipMinNetEdgePercent) blockers.push('Net edge below AutoFlip minimum');
  if (edge.confidenceScore < settings.autoFlipMinConfidence) blockers.push('Confidence below minimum');
  if (exitStrategy.riskReward < settings.autoFlipMinRiskReward) blockers.push('Risk/reward below minimum');
  if (opportunity.liquidityScore < settings.autoFlipMinLiquidityScore) blockers.push('Liquidity below minimum');
  if (opportunity.activityScore < settings.autoFlipMinActivityScore) blockers.push('Activity below minimum');
  if (opportunity.spreadPersistenceMs < settings.autoFlipMinPersistenceMs) blockers.push('Persistence below minimum');
  if (quoteAgeMs > settings.autoFlipMaxQuoteAgeMs) blockers.push('Quote is stale');
  if (!force && lastAutoFlipAt > 0 && cooldownLeftMs > 0) blockers.push('Symbol cooldown active');

  const sizedNotionalUsdt = candidateNotional(opportunity, edge, settings);
  const expectedProfitUsdt = sizedNotionalUsdt * (edge.netEdgePercent / 100);
  if (expectedProfitUsdt < settings.autoFlipMinExpectedProfitUsdt) blockers.push('Expected profit below minimum');

  const relaxedForceBlockers = force
    ? blockers.filter((blocker) => forcedHardBlockers.has(blocker))
    : blockers;
  const zeroFeeBoost = opportunity.feeLeverage?.zeroFeePriority ? 10 : 0;
  const leverageBoost = clamp((opportunity.feeLeverage?.maxRecommendedLeverage ?? 1) / 12, 0, 1) * 4;
  const persistenceBoost = clamp(opportunity.spreadPersistenceMs / 5000, 0, 1) * 7;
  const priorityScore = clamp(
    edge.netEdgePercent * 18 +
      edge.confidenceScore * 0.28 +
      opportunity.liquidityScore * 0.16 +
      opportunity.activityScore * 0.14 +
      opportunity.momentumStrength * 0.11 +
      persistenceBoost +
      volatilityBoost[opportunity.volatilityScore] +
      zeroFeeBoost +
      leverageBoost -
      riskPenalty[opportunity.estimatedExecutionRisk],
    0,
    100
  );

  if (opportunity.feeLeverage?.zeroFeePriority) reasons.push('0-fee route gets priority');
  if (opportunity.feeLeverage?.maxRecommendedLeverage) {
    reasons.push(`Max useful leverage ${opportunity.feeLeverage.maxRecommendedLeverage}x`);
  }

  return {
    opportunity,
    edge,
    exitStrategy,
    priorityScore,
    sizedNotionalUsdt,
    expectedProfitUsdt,
    blockers: relaxedForceBlockers,
    reasons
  };
};

export const rankAutoFlipCandidates = (
  opportunities: Opportunity[],
  settings: SandboxTradingSettings,
  trades: SandboxTrade[],
  lastAutoFlipAtBySymbol: Record<string, number>,
  force = false,
  now = Date.now()
): AutoFlipPlan[] => {
  const guard = autoFlipProfitGuardState(trades, settings);
  if (!guard.allowed) return [];
  const symbolTrainingBySymbol = new Map(
    buildAutoFlipSymbolTraining(trades).map((training) => [training.symbol, training])
  );

  return opportunities
    .map((opportunity) => buildAutoFlipPlan(opportunity, settings, lastAutoFlipAtBySymbol, now, force))
    .map((plan) => {
      const symbolTraining = symbolTrainingBySymbol.get(plan.opportunity.symbol);
      if (!symbolTraining) return plan;

      const blockers = [...plan.blockers];
      const reasons = [...plan.reasons];
      let priorityScore = plan.priorityScore;

      if (symbolTraining.mode === 'HOT') {
        priorityScore = clamp(priorityScore + 6, 0, 100);
        reasons.push('Paper training favors this symbol');
      }

      if (symbolTraining.mode === 'COLD') {
        priorityScore = clamp(priorityScore - 10, 0, 100);
        reasons.push('Paper training cooled this symbol');
        if (!force && symbolTraining.trades >= 4) blockers.push('Paper training cooled this symbol');
      }

      return {
        ...plan,
        blockers,
        reasons,
        priorityScore
      };
    })
    .filter((plan) => plan.blockers.length === 0)
    .filter((plan) =>
      force ? plan.expectedProfitUsdt >= settings.autoFlipMinExpectedProfitUsdt : plan.expectedProfitUsdt > 0
    )
    .sort((left, right) => {
      const zeroFeeDelta =
        Number(Boolean(right.opportunity.feeLeverage?.zeroFeePriority)) -
        Number(Boolean(left.opportunity.feeLeverage?.zeroFeePriority));
      if (zeroFeeDelta !== 0) return zeroFeeDelta;
      const positiveEdgeDelta = Number(right.edge.netEdgePercent > 0) - Number(left.edge.netEdgePercent > 0);
      if (positiveEdgeDelta !== 0) return positiveEdgeDelta;
      if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
      return right.expectedProfitUsdt - left.expectedProfitUsdt;
    });
};
