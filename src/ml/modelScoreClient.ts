import { clamp } from '../core/utils/math';
import type { MlFeatures, ModelScoreResponse, ModelServerHealth } from './modelTypes';

const modelFromFeatures = (features: MlFeatures): ModelScoreResponse => {
  const edgeScore = clamp(features.spreadPercent * 18 + features.spreadVelocity * 8 + features.spreadAcceleration * 4, 0, 38);
  const leadLagScore = clamp(
    features.lagSpreadAbs * 24 +
      features.leadStrength * 0.22 +
      Math.max(0, Math.abs(features.binanceReturn3) - Math.abs(features.mexcReturn3)) * 18 -
      Math.max(0, features.mexcCatchupVelocity) * 4,
    0,
    28
  );
  const executionScore = features.liquidityScore * 0.22 + features.activityScore * 0.18 + features.momentumStrength * 0.14;
  const persistenceScore = clamp(features.spreadPersistenceMs / 60, 0, 18);
  const latencyPenalty = clamp(Math.abs(features.latencyDiffMs) / 45, 0, 8);
  const riskPenalty = features.riskScore >= 80 ? 34 : features.riskScore >= 60 ? 18 : features.riskScore * 0.08;
  const rawScore = clamp(edgeScore + leadLagScore + executionScore + persistenceScore - latencyPenalty - riskPenalty, 0, 100);
  return {
    probability: rawScore / 100,
    modelVersion: 'mock-linear-v1',
    confidence: clamp((features.liquidityScore + features.activityScore + features.finalRuleScore) / 300, 0.2, 0.95)
  };
};

export class ModelScoreClient {
  constructor(private readonly serverUrl: string, private readonly mockMode = false) {}

  async predict(features: MlFeatures): Promise<ModelScoreResponse & { source: 'mock' | 'server' | 'fallback' }> {
    if (this.mockMode) return { ...modelFromFeatures(features), source: 'mock' };

    try {
      const response = await fetch(`${this.serverUrl.replace(/\/$/, '')}/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ features })
      });
      if (!response.ok) throw new Error(`Model server ${response.status}`);
      const payload = (await response.json()) as Partial<ModelScoreResponse>;
      return {
        probability: clamp(payload.probability ?? 0.5, 0, 1),
        modelVersion: payload.modelVersion ?? 'unknown',
        confidence: clamp(payload.confidence ?? 0, 0, 1),
        source: 'server'
      };
    } catch {
      return { ...modelFromFeatures(features), modelVersion: 'fallback-rule-v1', source: 'fallback' };
    }
  }

  async health(): Promise<ModelServerHealth> {
    if (this.mockMode) return { ok: true, status: 'mock', modelVersion: 'mock-linear-v1' };
    try {
      const response = await fetch(`${this.serverUrl.replace(/\/$/, '')}/health`);
      if (!response.ok) throw new Error(`Model server ${response.status}`);
      const payload = (await response.json()) as { modelVersion?: string; version?: string };
      return { ok: true, status: 'online', modelVersion: payload.modelVersion ?? payload.version ?? 'unknown' };
    } catch (error) {
      return {
        ok: false,
        status: 'offline',
        error: error instanceof Error ? error.message : 'Model server unavailable'
      };
    }
  }
}
