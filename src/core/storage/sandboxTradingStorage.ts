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
  manualFeesEnabled: false,
  slippageBps: 4,
  minFinalScore: 50,
  rejectHighRisk: true,
  autoFlipEnabled: false,
  autoFlipSessionStartedAt: 0,
  autoFlipCooldownMs: 5000,
  autoFlipMaxTradesPerCycle: 1,
  autoFlipMinNetEdgePercent: 0.08,
  autoFlipMinConfidence: 50,
  autoFlipMinRiskReward: 0.35,
  autoFlipMinLiquidityScore: 45,
  autoFlipMinActivityScore: 45,
  autoFlipMinPersistenceMs: 900,
  autoFlipMaxQuoteAgeMs: 8000,
  autoFlipProfitGuardEnabled: true,
  autoFlipMinExpectedProfitUsdt: 0.08,
  autoFlipMaxDrawdownUsdt: 75,
  autoFlipStopAfterLossStreak: 3,
  autoFlipMlEnabled: true,
  autoFlipMlServerUrl: 'http://localhost:8765',
  autoFlipMlWeight: 0.4,
  autoFlipMlMinScore: 15,
  autoFlipMlMinConfidence: 0.2,
  autoFlipMlUseServer: true,
  autoFlipMlExploration: true,
  autoFlipExecutionMode: 'MEXC_LEAD_LAG',
  autoFlipMexcCatchupRatio: 0.68,
  autoFlipMexcStopRatio: 0.38
};

const SANDBOX_KEY = 'flipRadar.sandboxTrading';

const hasLocalStorage = (): boolean => typeof localStorage !== 'undefined';

const normalizeSettings = (storedSettings?: Partial<SandboxTradingSettings>): SandboxTradingSettings => {
  const settings = { ...DEFAULT_SANDBOX_TRADING_SETTINGS, ...storedSettings };
  const isLegacyAutoFlipSettings =
    Boolean(storedSettings) &&
    !('autoFlipMinLiquidityScore' in storedSettings) &&
    !('autoFlipProfitGuardEnabled' in storedSettings);

  if (isLegacyAutoFlipSettings) {
    if (settings.autoFlipMinNetEdgePercent === 0.35) settings.autoFlipMinNetEdgePercent = 0.12;
    if (settings.autoFlipMinConfidence === 62) settings.autoFlipMinConfidence = 55;
    if (settings.autoFlipMinRiskReward === 0.75) settings.autoFlipMinRiskReward = 0.55;
  }

  return settings;
};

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
        settings: normalizeSettings(stored.settings),
        trades: stored.trades ?? [],
        positions: stored.positions ?? []
      };
    }

    if (hasLocalStorage()) {
      const raw = localStorage.getItem(SANDBOX_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<SandboxTradingStateSnapshot>;
        return {
          settings: normalizeSettings(parsed.settings),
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
