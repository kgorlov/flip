import type { SandboxTradingSettings } from '../core/types/sandboxTrading';

export const deriveProfitSeekingAutoFlipPatch = (
  current: SandboxTradingSettings,
  now = Date.now()
): Partial<SandboxTradingSettings> => ({
  autoFlipEnabled: true,
  autoFlipSessionStartedAt: now,
  autoFlipProfitGuardEnabled: true,
  rejectHighRisk: false,
  minFinalScore: Math.min(current.minFinalScore, 0),
  slippageBps: Math.min(current.slippageBps, 2.5),
  autoFlipCooldownMs: Math.min(current.autoFlipCooldownMs, 2500),
  autoFlipMaxTradesPerCycle: Math.max(current.autoFlipMaxTradesPerCycle, 2),
  autoFlipMinNetEdgePercent: Math.min(current.autoFlipMinNetEdgePercent, -0.05),
  autoFlipMinConfidence: Math.min(current.autoFlipMinConfidence, 25),
  autoFlipMinRiskReward: Math.min(current.autoFlipMinRiskReward, 0.05),
  autoFlipMinLiquidityScore: Math.min(current.autoFlipMinLiquidityScore, 15),
  autoFlipMinActivityScore: Math.min(current.autoFlipMinActivityScore, 15),
  autoFlipMinPersistenceMs: Math.min(current.autoFlipMinPersistenceMs, 0),
  autoFlipMaxQuoteAgeMs: Math.max(current.autoFlipMaxQuoteAgeMs, 10_000),
  autoFlipMinExpectedProfitUsdt: Math.min(current.autoFlipMinExpectedProfitUsdt, -0.25),
  autoFlipMaxDrawdownUsdt: Math.max(current.autoFlipMaxDrawdownUsdt, 100),
  autoFlipStopAfterLossStreak: Math.max(current.autoFlipStopAfterLossStreak, 4),
  autoFlipMlEnabled: true,
  autoFlipMlWeight: Math.max(current.autoFlipMlWeight, 0.4),
  autoFlipMlMinScore: Math.min(current.autoFlipMlMinScore, 15),
  autoFlipMlMinConfidence: Math.min(current.autoFlipMlMinConfidence, 0.2),
  autoFlipMlUseServer: true,
  autoFlipMlExploration: true,
  autoFlipExecutionMode: 'MEXC_LEAD_LAG',
  autoFlipMexcCatchupRatio: Math.max(current.autoFlipMexcCatchupRatio, 0.68),
  autoFlipMexcStopRatio: Math.min(current.autoFlipMexcStopRatio, 0.38)
});
