import { create } from 'zustand';
import type { ScannerSettings } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import {
  type SandboxManualOrderInput,
  type SandboxManualPosition,
  type SandboxPortfolioSummary,
  type SandboxTrade,
  type SandboxTradingSettings
} from '../core/types/sandboxTrading';
import {
  DEFAULT_SANDBOX_TRADING_SETTINGS,
  sandboxTradingStorage
} from '../core/storage/sandboxTradingStorage';
import {
  closeManualSandboxPosition,
  calculateSandboxSummary,
  markManualSandboxPositions,
  openManualSandboxPosition,
  simulateMexcLeadLagTrade,
  simulateSandboxTrade
} from '../engine/sandboxTradingEngine';
import {
  autoFlipProfitGuardState
} from '../engine/autoFlipEngine';
import { rankAutoFlipCandidatesWithMl } from '../engine/autoFlipMlEngine';
import { deriveProfitSeekingAutoFlipPatch } from '../engine/autoFlipSettingsEngine';

interface AutoFlipRunContext {
  snapshot?: ScannerSnapshot;
  scannerSettings?: ScannerSettings;
}

interface SandboxTradingStore {
  initialized: boolean;
  settings: SandboxTradingSettings;
  trades: SandboxTrade[];
  positions: SandboxManualPosition[];
  summary: SandboxPortfolioSummary;
  lastAutoFlipAtBySymbol: Record<string, number>;
  hydrate: () => Promise<void>;
  executeOpportunity: (opportunity: Opportunity, sourceMode: 'LIVE' | 'MOCK') => Promise<SandboxTrade>;
  openManualPosition: (input: SandboxManualOrderInput) => Promise<SandboxManualPosition>;
  closeManualPosition: (positionId: string, exitPrice: number) => Promise<void>;
  closeAllManualPositions: (markPrices: Record<string, number>) => Promise<void>;
  markManualPositions: (markPrices: Record<string, number>) => void;
  runAutoFlip: (
    opportunities: Opportunity[],
    sourceMode: 'LIVE' | 'MOCK',
    force?: boolean,
    context?: AutoFlipRunContext
  ) => Promise<SandboxTrade[]>;
  updateSettings: (settings: Partial<SandboxTradingSettings>) => Promise<void>;
  clearTrades: () => Promise<void>;
  clearPositions: () => Promise<void>;
}

const summaryFor = (
  trades: SandboxTrade[],
  settings: SandboxTradingSettings,
  positions: SandboxManualPosition[] = []
): SandboxPortfolioSummary =>
  calculateSandboxSummary(trades, settings.startingBalanceUsdt, positions);

const persist = async (
  settings: SandboxTradingSettings,
  trades: SandboxTrade[],
  positions: SandboxManualPosition[]
): Promise<void> => {
  await sandboxTradingStorage.save({ settings, trades, positions });
};

export const useSandboxTradingStore = create<SandboxTradingStore>((set, get) => ({
  initialized: false,
  settings: DEFAULT_SANDBOX_TRADING_SETTINGS,
  trades: [],
  positions: [],
  summary: summaryFor([], DEFAULT_SANDBOX_TRADING_SETTINGS, []),
  lastAutoFlipAtBySymbol: {},

  hydrate: async () => {
    if (get().initialized) return;
    const snapshot = await sandboxTradingStorage.load();
    set({
      initialized: true,
      settings: snapshot.settings,
      trades: snapshot.trades,
      positions: snapshot.positions,
      summary: summaryFor(snapshot.trades, snapshot.settings, snapshot.positions)
    });
  },

  executeOpportunity: async (opportunity, sourceMode) => {
    const { settings, trades, positions } = get();
    const trade = simulateSandboxTrade(opportunity, settings, sourceMode, 'MANUAL');
    const nextTrades = [trade, ...trades].slice(0, 500);
    await persist(settings, nextTrades, positions);
    set({
      trades: nextTrades,
      summary: summaryFor(nextTrades, settings, positions)
    });
    return trade;
  },

  openManualPosition: async (input) => {
    const { settings, trades, positions } = get();
    const position = openManualSandboxPosition(input, settings);
    const nextPositions = [position, ...positions].slice(0, 300);
    await persist(settings, trades, nextPositions);
    set({
      positions: nextPositions,
      summary: summaryFor(trades, settings, nextPositions)
    });
    return position;
  },

  closeManualPosition: async (positionId, exitPrice) => {
    const { settings, trades, positions } = get();
    const nextPositions = positions.map((position) =>
      position.id === positionId && position.status === 'OPEN'
        ? closeManualSandboxPosition(position, exitPrice, settings)
        : position
    );
    await persist(settings, trades, nextPositions);
    set({
      positions: nextPositions,
      summary: summaryFor(trades, settings, nextPositions)
    });
  },

  closeAllManualPositions: async (markPrices) => {
    const { settings, trades, positions } = get();
    const nextPositions = positions.map((position) =>
      position.status === 'OPEN'
        ? closeManualSandboxPosition(position, markPrices[position.symbol] ?? position.currentPrice, settings)
        : position
    );
    await persist(settings, trades, nextPositions);
    set({
      positions: nextPositions,
      summary: summaryFor(trades, settings, nextPositions)
    });
  },

  markManualPositions: (markPrices) => {
    const { settings, trades, positions } = get();
    const nextPositions = markManualSandboxPositions(positions, markPrices, settings);
    set({
      positions: nextPositions,
      summary: summaryFor(trades, settings, nextPositions)
    });
  },

  runAutoFlip: async (opportunities, sourceMode, force = false, context = {}) => {
    const { settings, trades, positions, lastAutoFlipAtBySymbol } = get();
    if (!settings.autoFlipEnabled && !force) return [];
    const now = Date.now();
    const hasSessionAutoTrade = trades.some(
      (trade) =>
        trade.trigger === 'AUTO_FLIP' &&
        trade.status !== 'REJECTED' &&
        (settings.autoFlipSessionStartedAt <= 0 || trade.createdAt >= settings.autoFlipSessionStartedAt)
    );
    const explorationSettings =
      force || !hasSessionAutoTrade
        ? {
            ...settings,
            ...deriveProfitSeekingAutoFlipPatch(
              settings,
              settings.autoFlipSessionStartedAt > 0 ? settings.autoFlipSessionStartedAt : now
            )
          }
        : settings;
    const guard = autoFlipProfitGuardState(trades, explorationSettings);
    if (!guard.allowed) return [];

    const ranked = await rankAutoFlipCandidatesWithMl(
      opportunities,
      explorationSettings,
      trades,
      lastAutoFlipAtBySymbol,
      force,
      now,
      context
    );
    const warmupRanked =
      ranked.length > 0 || hasSessionAutoTrade
        ? ranked
        : await rankAutoFlipCandidatesWithMl(
            opportunities,
            explorationSettings,
            trades,
            lastAutoFlipAtBySymbol,
            true,
            now,
            context
          );
    const candidates = warmupRanked
      .slice(0, explorationSettings.autoFlipMaxTradesPerCycle);

    if (candidates.length === 0) {
      if (explorationSettings !== settings) {
        await persist(explorationSettings, trades, positions);
        set({
          settings: explorationSettings,
          summary: summaryFor(trades, explorationSettings, positions)
        });
      }
      return [];
    }

    let balanceAfterUsdt = summaryFor(trades, explorationSettings, positions).equityUsdt;
    const autoTrades = candidates.map((plan) => {
      const trade = explorationSettings.autoFlipExecutionMode === 'MEXC_LEAD_LAG'
        ? simulateMexcLeadLagTrade(plan.opportunity, explorationSettings, sourceMode, now, plan.sizedNotionalUsdt)
        : simulateSandboxTrade(plan.opportunity, explorationSettings, sourceMode, 'AUTO_FLIP', now, plan.sizedNotionalUsdt);
      if (trade.status !== 'REJECTED') balanceAfterUsdt += trade.netPnlUsdt;
      return {
        ...trade,
        autoFlipPriorityScore: plan.priorityScore,
        expectedNetEdgePercent: plan.edge.netEdgePercent,
        breakevenSpreadPercent: plan.edge.breakevenSpreadPercent,
        autoFlipReason: plan.reasons[0] ?? 'ML AutoFlip paper candidate',
        mlScore: plan.mlScore,
        mlCombinedScore: plan.mlCombinedScore,
        mlConfidence: plan.mlConfidence,
        mlModelVersion: plan.mlModelVersion,
        mlDecisionSource: plan.mlDecisionSource,
        balanceAfterUsdt
      };
    });
    const nextTrades = [...autoTrades, ...trades].slice(0, 500);
    const nextAutoFlipAtBySymbol = { ...lastAutoFlipAtBySymbol };
    candidates.forEach((plan) => {
      nextAutoFlipAtBySymbol[plan.opportunity.symbol] = now;
    });
    await persist(explorationSettings, nextTrades, positions);
    set({
      settings: explorationSettings,
      trades: nextTrades,
      summary: summaryFor(nextTrades, explorationSettings, positions),
      lastAutoFlipAtBySymbol: nextAutoFlipAtBySymbol
    });
    return autoTrades;
  },

  updateSettings: async (patch) => {
    const { settings, trades, positions } = get();
    const enablingAutoFlip = patch.autoFlipEnabled === true && !settings.autoFlipEnabled;
    const patchedSettings = { ...settings, ...patch };
    const nextSettings = enablingAutoFlip
      ? {
          ...patchedSettings,
          ...deriveProfitSeekingAutoFlipPatch(patchedSettings, Date.now())
        }
      : patchedSettings;
    await persist(nextSettings, trades, positions);
    set({
      settings: nextSettings,
      summary: summaryFor(trades, nextSettings, positions)
    });
  },

  clearTrades: async () => {
    const { settings, positions } = get();
    await persist(settings, [], positions);
    set({
      trades: [],
      summary: summaryFor([], settings, positions)
    });
  },

  clearPositions: async () => {
    const { settings, trades } = get();
    await persist(settings, trades, []);
    set({
      positions: [],
      summary: summaryFor(trades, settings, [])
    });
  }
}));
