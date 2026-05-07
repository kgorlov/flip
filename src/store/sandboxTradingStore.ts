import { create } from 'zustand';
import type { Opportunity } from '../core/types/opportunity';
import {
  type SandboxManualOrderInput,
  type SandboxManualPosition,
  type SandboxPortfolioSummary,
  type SandboxTrade,
  type SandboxTradingSettings
} from '../core/types/sandboxTrading';
import { isAutoFlipCandidate } from '../engine/exitStrategyEngine';
import {
  DEFAULT_SANDBOX_TRADING_SETTINGS,
  sandboxTradingStorage
} from '../core/storage/sandboxTradingStorage';
import {
  closeManualSandboxPosition,
  calculateSandboxSummary,
  markManualSandboxPositions,
  openManualSandboxPosition,
  simulateSandboxTrade
} from '../engine/sandboxTradingEngine';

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
  runAutoFlip: (opportunities: Opportunity[], sourceMode: 'LIVE' | 'MOCK') => Promise<SandboxTrade[]>;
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

  runAutoFlip: async (opportunities, sourceMode) => {
    const { settings, trades, positions, lastAutoFlipAtBySymbol } = get();
    if (!settings.autoFlipEnabled) return [];
    const now = Date.now();
    const candidates = opportunities
      .filter((opportunity) => isAutoFlipCandidate(opportunity, settings))
      .filter((opportunity) => now - (lastAutoFlipAtBySymbol[opportunity.symbol] ?? 0) >= settings.autoFlipCooldownMs)
      .sort((left, right) => {
        const feeDelta = Number(Boolean(right.feeLeverage?.zeroFeePriority)) - Number(Boolean(left.feeLeverage?.zeroFeePriority));
        if (feeDelta !== 0) return feeDelta;
        return right.finalScore - left.finalScore;
      })
      .slice(0, settings.autoFlipMaxTradesPerCycle);

    if (candidates.length === 0) return [];

    const autoTrades = candidates.map((opportunity) => simulateSandboxTrade(opportunity, settings, sourceMode, 'AUTO_FLIP', now));
    const nextTrades = [...autoTrades, ...trades].slice(0, 500);
    const nextAutoFlipAtBySymbol = { ...lastAutoFlipAtBySymbol };
    candidates.forEach((opportunity) => {
      nextAutoFlipAtBySymbol[opportunity.symbol] = now;
    });
    await persist(settings, nextTrades, positions);
    set({
      trades: nextTrades,
      summary: summaryFor(nextTrades, settings, positions),
      lastAutoFlipAtBySymbol: nextAutoFlipAtBySymbol
    });
    return autoTrades;
  },

  updateSettings: async (patch) => {
    const { settings, trades, positions } = get();
    const nextSettings = { ...settings, ...patch };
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
