import type { Opportunity } from '../core/types/opportunity';

export interface MlSettings {
  mlEnabled: boolean;
  mlServerUrl: string;
  recordDataset: boolean;
  labelHorizonMs: 1000 | 2000 | 3000;
  mlWeight: number;
  ruleWeight: number;
  minMlConfidence: number;
}

export interface MarketDatasetRecord {
  timestamp: number;
  symbol: string;
  binancePrice: number;
  mexcPrice: number;
  spreadPercent: number;
  spreadVelocity: number;
  spreadAcceleration: number;
  spreadPersistenceMs: number;
  binanceBidAskSpread: number;
  mexcBidAskSpread: number;
  binanceOrderbookImbalance: number;
  mexcOrderbookImbalance: number;
  binanceDepthUsd: number;
  mexcDepthUsd: number;
  binanceTradesPerSecond: number;
  mexcTradesPerSecond: number;
  binanceVolumeAcceleration: number;
  mexcVolumeAcceleration: number;
  priceVelocity1s: number;
  priceVelocity5s: number;
  volatility1m: number;
  volatility5m: number;
  volatility15m: number;
  liquidityScore: number;
  activityScore: number;
  momentumStrength: number;
  riskScore: number;
  latencyBinanceMs: number;
  latencyMexcMs: number;
  finalRuleScore: number;
  leadLagSignal: number;
  binanceReturn1: number;
  binanceReturn3: number;
  binanceReturn5: number;
  mexcReturn1: number;
  mexcReturn3: number;
  mexcReturn5: number;
  lagSpreadSigned: number;
  lagSpreadAbs: number;
  lagSpreadVelocity: number;
  lagSpreadAcceleration: number;
  leadStrength: number;
  mexcCatchupVelocity: number;
  volumeRatio: number;
  tradeCountRatio: number;
  volatilityDiff: number;
  catchupTargetPercent: number;
  stopMovePercent: number;
}

export interface MlFeatures {
  spreadPercent: number;
  spreadVelocity: number;
  spreadAcceleration: number;
  spreadPersistenceMs: number;
  orderbookImbalanceDiff: number;
  depthDiffUsd: number;
  bidAskSpreadDiff: number;
  tradesPerSecondDiff: number;
  volumeAccelerationDiff: number;
  volatilityRegime: number;
  momentumStrength: number;
  liquidityScore: number;
  activityScore: number;
  riskScore: number;
  latencyDiffMs: number;
  finalRuleScore: number;
  leadLagSignal: number;
  binanceReturn1: number;
  binanceReturn3: number;
  binanceReturn5: number;
  mexcReturn1: number;
  mexcReturn3: number;
  mexcReturn5: number;
  lagSpreadSigned: number;
  lagSpreadAbs: number;
  lagSpreadVelocity: number;
  lagSpreadAcceleration: number;
  leadStrength: number;
  mexcCatchupVelocity: number;
  volumeRatio: number;
  tradeCountRatio: number;
  volatilityDiff: number;
  catchupTargetPercent: number;
  stopMovePercent: number;
}

export interface ModelScoreResponse {
  probability: number;
  modelVersion: string;
  confidence: number;
}

export interface ModelServerHealth {
  ok: boolean;
  status: 'online' | 'offline' | 'mock';
  modelVersion?: string;
  error?: string;
}

export interface MlOpportunityScore {
  opportunityId: string;
  symbol: string;
  ruleBasedScore: number;
  modelScore: number;
  combinedScore: number;
  modelConfidence: number;
  modelVersion: string;
  riskPenalty: number;
  riskRejected: boolean;
  source: 'disabled' | 'mock' | 'server' | 'fallback';
  updatedAt: number;
}

export interface LabelBuilderSettings {
  horizonMs: 1000 | 2000 | 3000;
  minNetSpread: number;
  minLiquidityScore: number;
  minActivityScore: number;
  maxRiskScore: number;
}

export interface LabeledDatasetRecord extends MarketDatasetRecord {
  target: 0 | 1;
  horizonMs: number;
  labelReason: string;
}

export interface FeatureExtractionInput {
  opportunity: Opportunity;
  timestamp?: number;
}
