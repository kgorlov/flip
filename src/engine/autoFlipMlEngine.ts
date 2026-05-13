import type { ScannerSettings } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import type {
  SandboxMlDecisionSource,
  SandboxTrade,
  SandboxTradingSettings
} from '../core/types/sandboxTrading';
import { clamp } from '../core/utils/math';
import { extractFeatures } from '../ml/featureExtractor';
import { ModelScoreClient } from '../ml/modelScoreClient';
import { rankAutoFlipCandidates, type AutoFlipPlan } from './autoFlipEngine';

export interface AutoFlipMlContext {
  snapshot?: ScannerSnapshot;
  scannerSettings?: ScannerSettings;
}

export interface AutoFlipMlPlan extends AutoFlipPlan {
  mlScore: number;
  mlCombinedScore: number;
  mlConfidence: number;
  mlModelVersion: string;
  mlDecisionSource: SandboxMlDecisionSource;
}

const riskPenaltyFor = (opportunity: Opportunity): number => {
  const executionPenalty = opportunity.estimatedExecutionRisk === 'HIGH' ? 14 : opportunity.estimatedExecutionRisk === 'MEDIUM' ? 6 : 0;
  const bookPenalty = opportunity.orderbookHealth === 'BAD' ? 8 : opportunity.orderbookHealth === 'NORMAL' ? 2 : 0;
  return executionPenalty + bookPenalty;
};

const disabledMlPlan = (plan: AutoFlipPlan): AutoFlipMlPlan => ({
  ...plan,
  mlScore: plan.priorityScore,
  mlCombinedScore: plan.priorityScore,
  mlConfidence: 0,
  mlModelVersion: 'disabled',
  mlDecisionSource: 'disabled'
});

const normalizeDecisionSource = (source: 'mock' | 'server' | 'fallback'): SandboxMlDecisionSource =>
  source === 'server' ? 'server' : 'fallback';

const scoreAutoFlipPlan = async (
  plan: AutoFlipPlan,
  settings: SandboxTradingSettings,
  context: AutoFlipMlContext,
  now: number
): Promise<AutoFlipMlPlan> => {
  if (!settings.autoFlipMlEnabled || !context.snapshot) return disabledMlPlan(plan);

  const serverUrl = settings.autoFlipMlServerUrl || context.scannerSettings?.mlServerUrl || 'http://localhost:8765';
  const client = new ModelScoreClient(serverUrl, !settings.autoFlipMlUseServer);
  const features = extractFeatures(plan.opportunity, context.snapshot, now);
  const prediction = await client.predict(features);
  const mlScore = prediction.probability * 100;
  const mlWeight = clamp(settings.autoFlipMlWeight, 0, 1);
  const ruleWeight = 1 - mlWeight;
  const weakMlPenalty =
    !settings.autoFlipMlExploration &&
    (mlScore < settings.autoFlipMlMinScore || prediction.confidence < settings.autoFlipMlMinConfidence)
      ? 35
      : 0;
  const positiveEdgeBoost = plan.edge.netEdgePercent > 0 ? clamp(plan.edge.netEdgePercent * 6, 0, 10) : 0;
  const negativeEdgePenalty = plan.edge.netEdgePercent < 0 ? clamp(Math.abs(plan.edge.netEdgePercent) * 10, 0, 12) : 0;
  const confidenceBoost = clamp((prediction.confidence - settings.autoFlipMlMinConfidence) * 12, 0, 8);
  const mlCombinedScore = clamp(
    plan.priorityScore * ruleWeight +
      mlScore * mlWeight +
      positiveEdgeBoost +
      confidenceBoost -
      negativeEdgePenalty -
      riskPenaltyFor(plan.opportunity) -
      weakMlPenalty,
    0,
    100
  );

  return {
    ...plan,
    mlScore,
    mlCombinedScore,
    mlConfidence: prediction.confidence,
    mlModelVersion: prediction.modelVersion,
    mlDecisionSource: normalizeDecisionSource(prediction.source)
  };
};

export const rankAutoFlipCandidatesWithMl = async (
  opportunities: Opportunity[],
  settings: SandboxTradingSettings,
  trades: SandboxTrade[],
  lastAutoFlipAtBySymbol: Record<string, number>,
  force = false,
  now = Date.now(),
  context: AutoFlipMlContext = {}
): Promise<AutoFlipMlPlan[]> => {
  const basePlans = rankAutoFlipCandidates(opportunities, settings, trades, lastAutoFlipAtBySymbol, force, now);
  const mlPlans = await Promise.all(
    basePlans.map((plan) => scoreAutoFlipPlan(plan, settings, context, now))
  );

  return mlPlans.sort((left, right) => {
    const positiveEdgeDelta = Number(right.edge.netEdgePercent > 0) - Number(left.edge.netEdgePercent > 0);
    if (positiveEdgeDelta !== 0) return positiveEdgeDelta;
    if (right.mlCombinedScore !== left.mlCombinedScore) return right.mlCombinedScore - left.mlCombinedScore;
    const zeroFeeDelta =
      Number(Boolean(right.opportunity.feeLeverage?.zeroFeePriority)) -
      Number(Boolean(left.opportunity.feeLeverage?.zeroFeePriority));
    if (zeroFeeDelta !== 0) return zeroFeeDelta;
    return right.expectedProfitUsdt - left.expectedProfitUsdt;
  });
};
