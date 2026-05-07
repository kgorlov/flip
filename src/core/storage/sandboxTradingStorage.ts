import {
  type SandboxTradingSettings,
  type SandboxTradingStateSnapshot
} from '../types/sandboxTrading';
import { secureStorage } from './secureStorage';

export const DEFAULT_SANDBOX_TRADING_SETTINGS: SandboxTradingSettings = {
  startingBalanceUsdt: 10_000,
  defaultNotionalUsdt: 500,
  maxNotionalUsdt: 2_500,
  feeBps: 10,
  slippageBps: 4,
  minFinalScore: 55,
  rejectHighRisk: true,
  autoFlipEnabled: false,
  autoFlipCooldownMs: 12_000,
  autoFlipMaxTradesPerCycle: 1,
  autoFlipMinNetEdgePercent: 0.35,
  autoFlipMinConfidence: 62,
  autoFlipMinRiskReward: 0.75
};

const SANDBOX_KEY = 'flipRadar.sandboxTrading';

const hasLocalStorage = (): boolean => typeof localStorage !== 'undefined';

export const sandboxTradingStorage = {
  async load(): Promise<SandboxTradingStateSnapshot> {
    const fallback: SandboxTradingStateSnapshot = {
      settings: DEFAULT_SANDBOX_TRADING_SETTINGS,
      trades: [],
      positions: []
    };

    const stored = await secureStorage.get<Partial<SandboxTradingStateSnapshot> | undefined>(SANDBOX_KEY, undefined);
    if (stored) {
      return {
        settings: { ...DEFAULT_SANDBOX_TRADING_SETTINGS, ...stored.settings },
        trades: stored.trades ?? [],
        positions: stored.positions ?? []
      };
    }

    if (hasLocalStorage()) {
      const raw = localStorage.getItem(SANDBOX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SandboxTradingStateSnapshot>;
        return {
          settings: { ...DEFAULT_SANDBOX_TRADING_SETTINGS, ...parsed.settings },
          trades: parsed.trades ?? [],
          positions: parsed.positions ?? []
        };
      }
    }

    return fallback;
  },

  async save(snapshot: SandboxTradingStateSnapshot): Promise<void> {
    await secureStorage.set(SANDBOX_KEY, snapshot);
    if (hasLocalStorage()) localStorage.setItem(SANDBOX_KEY, JSON.stringify(snapshot));
  }
};
