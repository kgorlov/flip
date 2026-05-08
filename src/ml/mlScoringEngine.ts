import type { ScannerSettings } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { clamp } from '../core/utils/math';
import { extractFeatures } from './featureExtractor';
import { ModelScoreClient } from './modelScoreClient';
import type { MlOpportunityScore } from './modelTypes';

const riskPenaltyFor = (risk: Opportunity['estimatedExecutionRisk']): number =>
  risk === 'HIGH' ? 55 : risk === 'MEDIUM' ? 14 : 0;

export const scoreOpportunityWithMl = async (
  opportunity: Opportunity,
  snapshot: ScannerSnapshot,
  settings: ScannerSettings
): Promise<MlOpportunityScore> => {
  const riskRejected = opportunity.estimatedExecutionRisk === 'HIGH' || opportunity.orderbookHealth === 'BAD';
  const baseScore: MlOpportunityScore = {
    opportunityId: opportunity.id,
    symbol: opportunity.symbol,
    ruleBasedScore: opportunity.finalScore,
    modelScore: opportunity.finalScore,
    combinedScore: riskRejected ? Math.min(12, opportunity.finalScore * 0.15) : opportunity.finalScore,
    modelConfidence: 0,
    modelVersion: settings.mlEnabled ? 'unavailable' : 'disabled',
    riskPenalty: riskPenaltyFor(opportunity.estimatedExecutionRisk),
    riskRejected,
    source: settings.mlEnabled ? 'fallback' : 'disabled',
    updatedAt: Date.now()
  };

  if (!settings.mlEnabled) return baseScore;

  const features = extractFeatures(opportunity, snapshot);
  const client = new ModelScoreClient(settings.mlServerUrl, snapshot.status.mockMode);
  const prediction = await client.predict(features);
  const modelScore = prediction.probability * 100;
  const modelUsable = prediction.confidence >= settings.minMlConfidence;
  const ruleWeight = clamp(settings.ruleWeight, 0, 1);
  const mlWeight = modelUsable ? clamp(settings.mlWeight, 0, 1) : 0;
  const weightSum = Math.max(0.0001, ruleWeight + mlWeight);
  const normalizedRuleWeight = ruleWeight / weightSum;
  const normalizedMlWeight = mlWeight / weightSum;
  const riskPenalty = riskPenaltyFor(opportunity.estimatedExecutionRisk);
  const combinedScore = riskRejected
    ? Math.min(12, opportunity.finalScore * 0.15)
    : clamp(opportunity.finalScore * normalizedRuleWeight + modelScore * normalizedMlWeight - riskPenalty, 0, 100);

  return {
    ...baseScore,
    modelScore,
    combinedScore,
    modelConfidence: prediction.confidence,
    modelVersion: prediction.modelVersion,
    riskPenalty,
    source: prediction.source,
    updatedAt: Date.now()
  };
};
