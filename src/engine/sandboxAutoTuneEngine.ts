import type { ScannerSettings } from '../core/config/defaultSettings';
import type { ScannerSnapshot } from '../core/types/scanner';
import type { SandboxTradingSettings } from '../core/types/sandboxTrading';
import { average, clamp } from '../core/utils/math';

export interface SandboxAutoTuneResult {
  patch: Partial<SandboxTradingSettings>;
  scannerPatch: Partial<ScannerSettings>;
  summary: {
    mode: 'DEFENSIVE' | 'BALANCED' | 'AGGRESSIVE';
    averageSpread: number;
    averageLiquidity: number;
    averageActivity: number;
    averageTradesPerMinute: number;
    medianVolume24h: number;
    highRiskRate: number;
    liveOpportunityCount: number;
  };
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};

export const deriveSandboxSettingsFromMarket = (
  snapshot: ScannerSnapshot,
  current: SandboxTradingSettings,
  currentScanner?: ScannerSettings
): SandboxAutoTuneResult => {
  const opportunities = snapshot.opportunities;
  const markets = snapshot.markets;
  const spreads = opportunities.length > 0 ? opportunities.map((item) => item.spreadPercent) : markets.map((item) => item.spreadPercent);
  const liquidities = opportunities.length > 0 ? opportunities.map((item) => item.liquidityScore) : markets.map((item) => item.liquidityScore);
  const activities = opportunities.length > 0 ? opportunities.map((item) => item.activityScore) : markets.map((item) => item.activityScore);
  const tradesPerMinuteValues =
    opportunities.length > 0 ? opportunities.map((item) => item.tradesPerMinute) : markets.map((item) => item.tradesPerMinute);
  const volumeValues = opportunities.length > 0 ? opportunities.map((item) => item.volume24h) : markets.map((item) => item.volume24h);
  const averageSpread = average(spreads);
  const medianSpread = median(spreads);
  const averageLiquidity = average(liquidities);
  const averageActivity = average(activities);
  const averageTradesPerMinute = average(tradesPerMinuteValues);
  const medianVolume24h = median(volumeValues);
  const highRiskRate =
    opportunities.length === 0
      ? 0
      : opportunities.filter((item) => item.estimatedExecutionRisk === 'HIGH' || item.orderbookHealth === 'BAD').length /
        opportunities.length;
  const hotMarket =
    opportunities.length >= 4 ||
    (averageActivity >= 70 && averageLiquidity >= 65 && averageSpread >= 0.9 && highRiskRate < 0.25);
  const thinOrNoisyMarket = markets.length === 0 || averageLiquidity < 52 || highRiskRate >= 0.35;
  const mode: SandboxAutoTuneResult['summary']['mode'] = thinOrNoisyMarket ? 'DEFENSIVE' : hotMarket ? 'AGGRESSIVE' : 'BALANCED';

  const autoFlipMinNetEdgePercent = clamp(Math.max(0.08, medianSpread * 0.08, averageSpread * 0.07), 0.08, 0.45);
  const autoFlipMinLiquidityScore = clamp(averageLiquidity * (mode === 'DEFENSIVE' ? 0.92 : 0.76), 45, mode === 'DEFENSIVE' ? 78 : 68);
  const autoFlipMinActivityScore = clamp(averageActivity * (mode === 'DEFENSIVE' ? 0.9 : 0.72), 42, mode === 'DEFENSIVE' ? 76 : 68);
  const slippageBps = clamp(3 + (100 - averageLiquidity) * 0.08 + highRiskRate * 10, 3, 14);
  const minFinalScore = clamp(50 + highRiskRate * 24 + (mode === 'DEFENSIVE' ? 8 : mode === 'AGGRESSIVE' ? -3 : 2), 48, 76);
  const scannerMinSpread = clamp(Math.max(0.18, medianSpread * 0.55, averageSpread * 0.45), 0.18, mode === 'DEFENSIVE' ? 1.25 : 0.95);
  const scannerMinActivity = clamp(averageActivity * (mode === 'DEFENSIVE' ? 0.82 : 0.64), 35, mode === 'DEFENSIVE' ? 72 : 62);
  const scannerMinLiquidity = clamp(averageLiquidity * (mode === 'DEFENSIVE' ? 0.86 : 0.68), 38, mode === 'DEFENSIVE' ? 74 : 64);
  const scannerMinTradesPerMinute = clamp(averageTradesPerMinute * (mode === 'DEFENSIVE' ? 0.5 : 0.32), 8, mode === 'AGGRESSIVE' ? 75 : 55);
  const scannerMinVolume24h = clamp(medianVolume24h * (mode === 'DEFENSIVE' ? 0.35 : 0.18), 250_000, 25_000_000);
  const scanIntervalMs = mode === 'AGGRESSIVE' ? 150 : mode === 'BALANCED' ? 250 : 400;
  const persistenceThresholdMs = mode === 'AGGRESSIVE' ? 900 : mode === 'BALANCED' ? 1400 : 2200;
  const defaultNotionalUsdt = clamp(
    current.defaultNotionalUsdt * (mode === 'AGGRESSIVE' ? 1.12 : mode === 'DEFENSIVE' ? 0.72 : 0.9),
    100,
    current.maxNotionalUsdt
  );

  return {
    patch: {
      defaultNotionalUsdt: Math.round(defaultNotionalUsdt / 25) * 25,
      minFinalScore: Math.round(minFinalScore),
      slippageBps: Number(slippageBps.toFixed(1)),
      rejectHighRisk: true,
      autoFlipCooldownMs: mode === 'AGGRESSIVE' ? 3500 : mode === 'BALANCED' ? 6500 : 11_000,
      autoFlipMaxTradesPerCycle: mode === 'AGGRESSIVE' && opportunities.length >= 6 ? 2 : 1,
      autoFlipMinNetEdgePercent: Number(autoFlipMinNetEdgePercent.toFixed(2)),
      autoFlipMinConfidence: mode === 'DEFENSIVE' ? 66 : mode === 'AGGRESSIVE' ? 52 : 58,
      autoFlipMinRiskReward: mode === 'DEFENSIVE' ? 0.65 : mode === 'AGGRESSIVE' ? 0.35 : 0.42,
      autoFlipMinLiquidityScore: Math.round(autoFlipMinLiquidityScore),
      autoFlipMinActivityScore: Math.round(autoFlipMinActivityScore),
      autoFlipMinPersistenceMs: mode === 'AGGRESSIVE' ? 900 : mode === 'BALANCED' ? 1400 : 2200,
      autoFlipMaxQuoteAgeMs: snapshot.status.mockMode ? 7000 : mode === 'DEFENSIVE' ? 3200 : 5000,
      autoFlipProfitGuardEnabled: true,
      autoFlipMinExpectedProfitUsdt: Number(Math.max(0.1, defaultNotionalUsdt * (autoFlipMinNetEdgePercent / 100) * 0.35).toFixed(2)),
      autoFlipMaxDrawdownUsdt: mode === 'AGGRESSIVE' ? 95 : mode === 'BALANCED' ? 70 : 45,
      autoFlipStopAfterLossStreak: mode === 'DEFENSIVE' ? 2 : 3
    },
    scannerPatch: {
      minSpreadPercent: Number(scannerMinSpread.toFixed(2)),
      minVolatility: mode === 'AGGRESSIVE' ? 'LOW' : currentScanner?.minVolatility ?? 'LOW',
      minActivityScore: Math.round(scannerMinActivity),
      minLiquidityScore: Math.round(scannerMinLiquidity),
      minTradesPerMinute: Math.round(scannerMinTradesPerMinute),
      minVolume24h: Math.round(scannerMinVolume24h / 50_000) * 50_000,
      scanIntervalMs,
      maxDisplayedOpportunities: mode === 'AGGRESSIVE' ? 75 : currentScanner?.maxDisplayedOpportunities ?? 50,
      persistenceThresholdMs
    },
    summary: {
      mode,
      averageSpread,
      averageLiquidity,
      averageActivity,
      averageTradesPerMinute,
      medianVolume24h,
      highRiskRate,
      liveOpportunityCount: opportunities.length
    }
  };
};
