import type { SandboxTrade, SandboxTradingSettings } from '../core/types/sandboxTrading';
import { average, clamp, round, safeDiv } from '../core/utils/math';

export type AutoFlipTrainingProfile = 'COLD_START' | 'DEFENSIVE' | 'RECOVERY' | 'BALANCED' | 'GROWTH';
export type AutoFlipSymbolMode = 'HOT' | 'NEUTRAL' | 'COLD';

export interface AutoFlipSymbolTraining {
  symbol: string;
  trades: number;
  winRate: number;
  netPnlUsdt: number;
  averageReturnPercent: number;
  profitFactor: number;
  averageExpectedEdgePercent: number;
  score: number;
  mode: AutoFlipSymbolMode;
}

export interface AutoFlipTrainingSummary {
  profile: AutoFlipTrainingProfile;
  sampleCount: number;
  rejectedCount: number;
  winRate: number;
  netPnlUsdt: number;
  profitFactor: number;
  drawdownUsdt: number;
  lossStreak: number;
  averageReturnPercent: number;
  averageExpectedEdgePercent: number;
  reason: string;
}

export interface AutoFlipTrainingResult {
  patch: Partial<SandboxTradingSettings>;
  summary: AutoFlipTrainingSummary;
  symbols: AutoFlipSymbolTraining[];
}

const executableAutoTrades = (trades: SandboxTrade[]): SandboxTrade[] =>
  trades
    .filter((trade) => trade.trigger === 'AUTO_FLIP' && trade.status !== 'REJECTED')
    .sort((left, right) => left.createdAt - right.createdAt);

const autoRejectedCount = (trades: SandboxTrade[]): number =>
  trades.filter((trade) => trade.trigger === 'AUTO_FLIP' && trade.status === 'REJECTED').length;

const profitFactorFor = (trades: SandboxTrade[]): number => {
  const grossWin = trades.filter((trade) => trade.netPnlUsdt > 0).reduce((sum, trade) => sum + trade.netPnlUsdt, 0);
  const grossLoss = Math.abs(
    trades.filter((trade) => trade.netPnlUsdt < 0).reduce((sum, trade) => sum + trade.netPnlUsdt, 0)
  );

  if (grossLoss === 0) return grossWin > 0 ? 99 : 0;
  return grossWin / grossLoss;
};

const drawdownFor = (trades: SandboxTrade[]): number => {
  let cumulative = 0;
  let peak = 0;
  let maxDrawdown = 0;

  trades.forEach((trade) => {
    cumulative += trade.netPnlUsdt;
    peak = Math.max(peak, cumulative);
    maxDrawdown = Math.max(maxDrawdown, peak - cumulative);
  });

  return maxDrawdown;
};

const lossStreakFor = (trades: SandboxTrade[]): number => {
  let streak = 0;
  for (const trade of [...trades].sort((left, right) => right.createdAt - left.createdAt)) {
    if (trade.netPnlUsdt >= 0) break;
    streak += 1;
  }
  return streak;
};

const roundLot = (value: number, maxNotionalUsdt: number): number =>
  Math.round(clamp(value, 50, maxNotionalUsdt) / 25) * 25;

const basePatch = (): Partial<SandboxTradingSettings> => ({
  autoFlipEnabled: true,
  autoFlipProfitGuardEnabled: true,
  rejectHighRisk: true
});

export const buildAutoFlipSymbolTraining = (trades: SandboxTrade[]): AutoFlipSymbolTraining[] => {
  const grouped = new Map<string, SandboxTrade[]>();
  executableAutoTrades(trades).forEach((trade) => {
    grouped.set(trade.symbol, [...(grouped.get(trade.symbol) ?? []), trade]);
  });

  return [...grouped.entries()]
    .map(([symbol, symbolTrades]) => {
      const wins = symbolTrades.filter((trade) => trade.netPnlUsdt > 0).length;
      const winRate = safeDiv(wins, symbolTrades.length) * 100;
      const netPnlUsdt = symbolTrades.reduce((sum, trade) => sum + trade.netPnlUsdt, 0);
      const profitFactor = profitFactorFor(symbolTrades);
      const averageReturnPercent = average(symbolTrades.map((trade) => trade.returnPercent));
      const averageExpectedEdgePercent = average(
        symbolTrades.map((trade) => trade.expectedNetEdgePercent ?? trade.entrySpreadPercent)
      );
      const notional = symbolTrades.reduce((sum, trade) => sum + trade.filledNotionalUsdt, 0);
      const pnlEfficiency = safeDiv(netPnlUsdt, Math.max(1, notional)) * 10_000;
      const score = clamp(
        winRate * 0.45 +
          clamp(profitFactor, 0, 3) * 12 +
          clamp(pnlEfficiency + 20, 0, 35) +
          clamp(averageExpectedEdgePercent * 8, 0, 18),
        0,
        100
      );
      const mode: AutoFlipSymbolMode =
        symbolTrades.length >= 3 && netPnlUsdt > 0 && winRate >= 55 && profitFactor >= 1.15
          ? 'HOT'
          : symbolTrades.length >= 3 && (netPnlUsdt < 0 || winRate < 40 || profitFactor < 0.85)
            ? 'COLD'
            : 'NEUTRAL';

      return {
        symbol,
        trades: symbolTrades.length,
        winRate: round(winRate, 1),
        netPnlUsdt: round(netPnlUsdt, 2),
        averageReturnPercent: round(averageReturnPercent, 3),
        profitFactor: round(profitFactor, 2),
        averageExpectedEdgePercent: round(averageExpectedEdgePercent, 3),
        score: round(score, 1),
        mode
      };
    })
    .sort((left, right) => right.score - left.score);
};

export const trainAutoFlipFromPaperTrades = (
  trades: SandboxTrade[],
  settings: SandboxTradingSettings
): AutoFlipTrainingResult => {
  const executable = executableAutoTrades(trades);
  const sampleCount = executable.length;
  const wins = executable.filter((trade) => trade.netPnlUsdt > 0).length;
  const winRate = safeDiv(wins, sampleCount) * 100;
  const netPnlUsdt = executable.reduce((sum, trade) => sum + trade.netPnlUsdt, 0);
  const profitFactor = profitFactorFor(executable);
  const drawdownUsdt = drawdownFor(executable);
  const lossStreak = lossStreakFor(executable);
  const averageReturnPercent = average(executable.map((trade) => trade.returnPercent));
  const averageExpectedEdgePercent = average(
    executable.map((trade) => trade.expectedNetEdgePercent ?? trade.entrySpreadPercent)
  );
  const symbols = buildAutoFlipSymbolTraining(trades);

  let profile: AutoFlipTrainingProfile = 'BALANCED';
  let reason = 'Paper AutoFlip is close to neutral, keeping balanced filters.';
  let patch: Partial<SandboxTradingSettings> = {
    ...basePatch(),
    autoFlipMaxTradesPerCycle: 1,
    autoFlipCooldownMs: Math.round(clamp(settings.autoFlipCooldownMs, 3500, 18_000)),
    autoFlipMinNetEdgePercent: round(clamp(settings.autoFlipMinNetEdgePercent, 0.1, 0.65), 2),
    autoFlipMinConfidence: Math.round(clamp(settings.autoFlipMinConfidence, 54, 78)),
    autoFlipMinRiskReward: round(clamp(settings.autoFlipMinRiskReward, 0.5, 1.2), 2),
    autoFlipMinLiquidityScore: Math.round(clamp(settings.autoFlipMinLiquidityScore, 52, 82)),
    autoFlipMinActivityScore: Math.round(clamp(settings.autoFlipMinActivityScore, 50, 82)),
    autoFlipMinPersistenceMs: Math.round(clamp(settings.autoFlipMinPersistenceMs, 1200, 4000)),
    autoFlipMaxQuoteAgeMs: Math.round(clamp(settings.autoFlipMaxQuoteAgeMs, 2500, 6000)),
    autoFlipMinExpectedProfitUsdt: round(clamp(settings.autoFlipMinExpectedProfitUsdt, 0.2, 4), 2)
  };

  if (sampleCount < 6) {
    profile = 'COLD_START';
    reason = 'Need at least 6 filled AutoFlip paper trades before loosening risk.';
    patch = {
      ...basePatch(),
      defaultNotionalUsdt: roundLot(Math.min(settings.defaultNotionalUsdt, settings.maxNotionalUsdt * 0.25), settings.maxNotionalUsdt),
      autoFlipMaxTradesPerCycle: 1,
      autoFlipCooldownMs: Math.round(clamp(settings.autoFlipCooldownMs, 8000, 18_000)),
      autoFlipMinNetEdgePercent: round(Math.max(settings.autoFlipMinNetEdgePercent, 0.12), 2),
      autoFlipMinConfidence: Math.round(Math.max(settings.autoFlipMinConfidence, 58)),
      autoFlipMinRiskReward: round(Math.max(settings.autoFlipMinRiskReward, 0.58), 2),
      autoFlipMinLiquidityScore: Math.round(Math.max(settings.autoFlipMinLiquidityScore, 55)),
      autoFlipMinActivityScore: Math.round(Math.max(settings.autoFlipMinActivityScore, 55)),
      autoFlipMinPersistenceMs: Math.round(Math.max(settings.autoFlipMinPersistenceMs, 1500)),
      autoFlipMinExpectedProfitUsdt: round(Math.max(settings.autoFlipMinExpectedProfitUsdt, 0.25), 2),
      autoFlipMaxDrawdownUsdt: round(clamp(settings.autoFlipMaxDrawdownUsdt, 35, 80), 2),
      autoFlipStopAfterLossStreak: Math.min(settings.autoFlipStopAfterLossStreak, 3)
    };
  } else if (lossStreak >= 2 || drawdownUsdt >= settings.autoFlipMaxDrawdownUsdt * 0.6) {
    profile = 'RECOVERY';
    reason = 'Loss streak or drawdown detected, reducing size and tightening entry quality.';
    patch = {
      ...basePatch(),
      defaultNotionalUsdt: roundLot(settings.defaultNotionalUsdt * 0.7, settings.maxNotionalUsdt),
      autoFlipMaxTradesPerCycle: 1,
      autoFlipCooldownMs: Math.round(clamp(settings.autoFlipCooldownMs * 1.55, 8000, 30_000)),
      autoFlipMinNetEdgePercent: round(clamp(settings.autoFlipMinNetEdgePercent + 0.08, 0.14, 0.85), 2),
      autoFlipMinConfidence: Math.round(clamp(settings.autoFlipMinConfidence + 8, 60, 90)),
      autoFlipMinRiskReward: round(clamp(settings.autoFlipMinRiskReward + 0.12, 0.65, 1.6), 2),
      autoFlipMinLiquidityScore: Math.round(clamp(settings.autoFlipMinLiquidityScore + 7, 60, 90)),
      autoFlipMinActivityScore: Math.round(clamp(settings.autoFlipMinActivityScore + 6, 58, 88)),
      autoFlipMinPersistenceMs: Math.round(clamp(settings.autoFlipMinPersistenceMs + 550, 1800, 5500)),
      autoFlipMaxQuoteAgeMs: Math.round(clamp(settings.autoFlipMaxQuoteAgeMs * 0.8, 1800, 4500)),
      autoFlipMinExpectedProfitUsdt: round(clamp(settings.autoFlipMinExpectedProfitUsdt + 0.2, 0.35, 6), 2),
      autoFlipMaxDrawdownUsdt: round(clamp(Math.min(settings.autoFlipMaxDrawdownUsdt, settings.startingBalanceUsdt * 0.006), 25, 120), 2),
      autoFlipStopAfterLossStreak: 2
    };
  } else if (netPnlUsdt < 0 || winRate < 45 || profitFactor < 1) {
    profile = 'DEFENSIVE';
    reason = 'Negative expectancy detected, making AutoFlip more selective.';
    patch = {
      ...basePatch(),
      defaultNotionalUsdt: roundLot(settings.defaultNotionalUsdt * 0.85, settings.maxNotionalUsdt),
      autoFlipMaxTradesPerCycle: 1,
      autoFlipCooldownMs: Math.round(clamp(settings.autoFlipCooldownMs * 1.25, 6500, 24_000)),
      autoFlipMinNetEdgePercent: round(clamp(settings.autoFlipMinNetEdgePercent + 0.04, 0.12, 0.75), 2),
      autoFlipMinConfidence: Math.round(clamp(settings.autoFlipMinConfidence + 4, 58, 86)),
      autoFlipMinRiskReward: round(clamp(settings.autoFlipMinRiskReward + 0.07, 0.58, 1.45), 2),
      autoFlipMinLiquidityScore: Math.round(clamp(settings.autoFlipMinLiquidityScore + 4, 56, 86)),
      autoFlipMinActivityScore: Math.round(clamp(settings.autoFlipMinActivityScore + 4, 54, 84)),
      autoFlipMinPersistenceMs: Math.round(clamp(settings.autoFlipMinPersistenceMs + 300, 1500, 5000)),
      autoFlipMaxQuoteAgeMs: Math.round(clamp(settings.autoFlipMaxQuoteAgeMs * 0.9, 2200, 5200)),
      autoFlipMinExpectedProfitUsdt: round(clamp(settings.autoFlipMinExpectedProfitUsdt + 0.1, 0.25, 5), 2),
      autoFlipMaxDrawdownUsdt: round(clamp(settings.autoFlipMaxDrawdownUsdt * 0.85, 30, 120), 2),
      autoFlipStopAfterLossStreak: 2
    };
  } else if (sampleCount >= 10 && netPnlUsdt > 0 && winRate >= 60 && profitFactor >= 1.35) {
    profile = 'GROWTH';
    reason = 'Positive paper expectancy detected, allowing slightly faster and larger AutoFlip.';
    patch = {
      ...basePatch(),
      defaultNotionalUsdt: roundLot(settings.defaultNotionalUsdt * 1.12, settings.maxNotionalUsdt),
      autoFlipMaxTradesPerCycle: sampleCount >= 20 && winRate >= 65 ? 2 : 1,
      autoFlipCooldownMs: Math.round(clamp(settings.autoFlipCooldownMs * 0.78, 2500, 12_000)),
      autoFlipMinNetEdgePercent: round(clamp(settings.autoFlipMinNetEdgePercent - 0.02, 0.08, 0.55), 2),
      autoFlipMinConfidence: Math.round(clamp(settings.autoFlipMinConfidence - 2, 50, 76)),
      autoFlipMinRiskReward: round(clamp(settings.autoFlipMinRiskReward - 0.03, 0.45, 1.1), 2),
      autoFlipMinLiquidityScore: Math.round(clamp(settings.autoFlipMinLiquidityScore - 2, 45, 75)),
      autoFlipMinActivityScore: Math.round(clamp(settings.autoFlipMinActivityScore - 2, 44, 75)),
      autoFlipMinPersistenceMs: Math.round(clamp(settings.autoFlipMinPersistenceMs - 150, 900, 3000)),
      autoFlipMaxQuoteAgeMs: Math.round(clamp(settings.autoFlipMaxQuoteAgeMs + 500, 3000, 6500)),
      autoFlipMinExpectedProfitUsdt: round(clamp(settings.autoFlipMinExpectedProfitUsdt * 0.9, 0.1, 3), 2),
      autoFlipMaxDrawdownUsdt: round(clamp(settings.autoFlipMaxDrawdownUsdt * 1.15, 50, 150), 2),
      autoFlipStopAfterLossStreak: 3
    };
  }

  return {
    patch,
    summary: {
      profile,
      sampleCount,
      rejectedCount: autoRejectedCount(trades),
      winRate: round(winRate, 1),
      netPnlUsdt: round(netPnlUsdt, 2),
      profitFactor: round(profitFactor, 2),
      drawdownUsdt: round(drawdownUsdt, 2),
      lossStreak,
      averageReturnPercent: round(averageReturnPercent, 3),
      averageExpectedEdgePercent: round(averageExpectedEdgePercent, 3),
      reason
    },
    symbols
  };
};
