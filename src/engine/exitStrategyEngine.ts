import type { SandboxTradingSettings } from '../core/types/sandboxTrading';
import type { Opportunity } from '../core/types/opportunity';
import type { ExitStrategy } from '../core/types/exitStrategy';
import { clamp, safeDiv } from '../core/utils/math';

const riskBufferPercent: Record<Opportunity['estimatedExecutionRisk'], number> = {
  LOW: 0.06,
  MEDIUM: 0.18,
  HIGH: 0.42
};

const volatilityBufferPercent: Record<Opportunity['volatilityScore'], number> = {
  LOW: 0.12,
  MEDIUM: 0.2,
  HIGH: 0.34,
  EXTREME: 0.55
};

const directionSign = (opportunity: Opportunity): 1 | -1 =>
  opportunity.direction === 'BUY_BINANCE_SELL_MEXC' ? 1 : -1;

const gapFromSpread = (opportunity: Opportunity, spreadPercent: number): number => {
  const referencePrice = Math.min(opportunity.binancePrice, opportunity.mexcPrice);
  return directionSign(opportunity) * referencePrice * (spreadPercent / 100);
};

export const analyzeExitStrategy = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings
): ExitStrategy => {
  const feePercent = (opportunity.feeLeverage?.effectiveTakerFeeBps ?? settings.feeBps * 2) / 100;
  const roundTripSlippagePercent = (settings.slippageBps * 2) / 100;
  const riskBuffer = riskBufferPercent[opportunity.estimatedExecutionRisk];
  const volatilityBuffer = volatilityBufferPercent[opportunity.volatilityScore];
  const momentumBoost = clamp(opportunity.momentumStrength / 100, 0, 1) * 0.22;
  const liquidityDrag = clamp((70 - opportunity.liquidityScore) / 100, 0, 0.35);
  const activityBoost = clamp(opportunity.activityScore / 100, 0, 1) * 0.12;
  const executionCostPercent = feePercent + roundTripSlippagePercent + riskBuffer + liquidityDrag;
  const expectedNetEdgePercent = opportunity.spreadPercent - executionCostPercent;
  const targetExpansionPercent = Math.max(0.12, volatilityBuffer + momentumBoost + activityBoost);
  const stopCompressionPercent = Math.max(0.16, volatilityBuffer * 0.72 + liquidityDrag + riskBuffer * 0.55);
  const takeProfitSpreadPercent = clamp(
    opportunity.spreadPercent + targetExpansionPercent,
    opportunity.spreadPercent + 0.08,
    opportunity.spreadPercent * 1.85
  );
  const stopLossSpreadPercent = clamp(
    opportunity.spreadPercent - stopCompressionPercent,
    0,
    Math.max(0, opportunity.spreadPercent - 0.06)
  );
  const takeProfitNetPercent = takeProfitSpreadPercent - opportunity.spreadPercent - feePercent - roundTripSlippagePercent;
  const stopLossNetPercent = stopLossSpreadPercent - opportunity.spreadPercent - feePercent - roundTripSlippagePercent;
  const requestedNotionalUsdt = Math.max(0, Math.min(settings.defaultNotionalUsdt, settings.maxNotionalUsdt));
  const riskReward = safeDiv(Math.max(0, takeProfitNetPercent), Math.abs(Math.min(0, stopLossNetPercent)));
  const confidence = clamp(
    opportunity.finalScore * 0.38 +
      opportunity.liquidityScore * 0.18 +
      opportunity.activityScore * 0.16 +
      opportunity.momentumStrength * 0.12 +
      clamp(expectedNetEdgePercent * 12, 0, 16) -
      (opportunity.estimatedExecutionRisk === 'HIGH' ? 22 : opportunity.estimatedExecutionRisk === 'MEDIUM' ? 8 : 0),
    0,
    100
  );

  return {
    entrySpreadPercent: opportunity.spreadPercent,
    takeProfitSpreadPercent,
    stopLossSpreadPercent,
    takeProfitPriceGap: gapFromSpread(opportunity, takeProfitSpreadPercent),
    stopLossPriceGap: gapFromSpread(opportunity, stopLossSpreadPercent),
    expectedNetEdgePercent,
    takeProfitNetPercent,
    stopLossNetPercent,
    takeProfitNetUsdt: requestedNotionalUsdt * (takeProfitNetPercent / 100),
    stopLossNetUsdt: requestedNotionalUsdt * (stopLossNetPercent / 100),
    riskReward,
    confidence,
    reason:
      expectedNetEdgePercent > 0
        ? 'Positive net edge after fees, slippage and risk buffer'
        : 'Spread is not covering execution cost buffer yet'
  };
};

export const isAutoFlipCandidate = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings
): boolean => {
  const strategy = analyzeExitStrategy(opportunity, settings);
  if (!settings.autoFlipEnabled) return false;
  if (settings.rejectHighRisk && opportunity.estimatedExecutionRisk === 'HIGH') return false;
  if (opportunity.finalScore < settings.minFinalScore) return false;
  if (strategy.expectedNetEdgePercent < settings.autoFlipMinNetEdgePercent) return false;
  return strategy.confidence >= settings.autoFlipMinConfidence && strategy.riskReward >= settings.autoFlipMinRiskReward;
};
