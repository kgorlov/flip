import type { OpportunityEdgeAnalysis } from '../core/types/edge';
import type { Opportunity } from '../core/types/opportunity';
import type { SandboxTradingSettings } from '../core/types/sandboxTrading';
import { clamp } from '../core/utils/math';

const riskBufferPercent = {
  LOW: 0.04,
  MEDIUM: 0.18,
  HIGH: 0.55
} as const;

const riskConfidencePenalty = {
  LOW: 0,
  MEDIUM: 12,
  HIGH: 32
} as const;

export const analyzeOpportunityEdge = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings,
  now = Date.now()
): OpportunityEdgeAnalysis => {
  const feeCostPercent =
    (opportunity.feeLeverage?.effectiveTakerFeeBps ?? settings.feeBps * 2) / 100;
  const slippageCostPercent =
    (settings.slippageBps * 2) / 100 +
    Math.max(0, 55 - opportunity.liquidityScore) * 0.003;
  const riskBuffer = riskBufferPercent[opportunity.estimatedExecutionRisk];
  const breakevenSpreadPercent = feeCostPercent + slippageCostPercent + riskBuffer;
  const netEdgePercent = opportunity.spreadPercent - breakevenSpreadPercent;
  const confidenceScore = clamp(
    opportunity.finalScore * 0.32 +
      opportunity.liquidityScore * 0.22 +
      opportunity.activityScore * 0.18 +
      Math.min(100, opportunity.spreadPersistenceMs / 60) * 0.14 +
      opportunity.momentumStrength * 0.14 -
      riskConfidencePenalty[opportunity.estimatedExecutionRisk]
  );
  const liquidityCapRatio = clamp(opportunity.liquidityScore / 100, 0.15, 1);
  const riskCapRatio = opportunity.estimatedExecutionRisk === 'LOW' ? 1 : opportunity.estimatedExecutionRisk === 'MEDIUM' ? 0.55 : 0.2;
  const maxPaperNotionalUsdt = Math.min(settings.maxNotionalUsdt, settings.defaultNotionalUsdt * liquidityCapRatio * riskCapRatio);
  const expectedNetPnlUsdt = Math.max(0, maxPaperNotionalUsdt) * (netEdgePercent / 100);
  const blockers: string[] = [];
  const reasons: string[] = [];

  if (netEdgePercent <= 0) blockers.push('Spread is below fee/slippage breakeven');
  if (opportunity.estimatedExecutionRisk === 'HIGH') blockers.push('Execution risk is high');
  if (opportunity.orderbookHealth === 'BAD') blockers.push('Orderbook health is bad');
  if (confidenceScore < 45) blockers.push('Confidence score is weak');
  if (opportunity.spreadPersistenceMs < settings.autoFlipMinPersistenceMs) blockers.push('Spread has not persisted long enough');

  if (netEdgePercent > 0) reasons.push(`Net edge ${netEdgePercent.toFixed(2)}% after costs`);
  if (confidenceScore >= 70) reasons.push('Strong confidence stack');
  if (opportunity.liquidityScore >= 70) reasons.push('Liquidity supports execution');
  if (opportunity.activityScore >= 70) reasons.push('Activity confirms the move');
  if (opportunity.spreadPersistenceMs >= 3000) reasons.push('Spread persistence is healthy');

  const verdict =
    blockers.length > 0
      ? 'REJECT'
      : netEdgePercent >= 0.45 && confidenceScore >= 70
        ? 'EXECUTABLE'
        : 'WATCH';

  return {
    opportunityId: opportunity.id,
    symbol: opportunity.symbol,
    grossEdgePercent: opportunity.spreadPercent,
    feeCostPercent,
    slippageCostPercent,
    riskBufferPercent: riskBuffer,
    breakevenSpreadPercent,
    netEdgePercent,
    confidenceScore,
    expectedNetPnlUsdt,
    maxPaperNotionalUsdt,
    verdict,
    reasons,
    blockers,
    risk: opportunity.estimatedExecutionRisk,
    updatedAt: now
  };
};
