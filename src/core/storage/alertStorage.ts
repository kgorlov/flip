import type { AlertRule, AlertStateSnapshot } from '../types/alerts';
import { secureStorage } from './secureStorage';

export const DEFAULT_ALERT_RULES: AlertRule[] = [
  {
    id: 'hot-net-edge',
    name: 'Hot net edge',
    enabled: true,
    minNetEdgePercent: 0.55,
    minFinalScore: 68,
    minConfidenceScore: 66,
    minLiquidityScore: 55,
    includeMediumRisk: true,
    cooldownMs: 30_000
  },
  {
    id: 'critical-flip',
    name: 'Critical flip',
    enabled: true,
    minNetEdgePercent: 1,
    minFinalScore: 78,
    minConfidenceScore: 76,
    minLiquidityScore: 68,
    includeMediumRisk: false,
    cooldownMs: 45_000
  }
];

const ALERT_KEY = 'flipRadar.alerts';

const hasLocalStorage = (): boolean => typeof localStorage !== 'undefined';

export const alertStorage = {
  async load(): Promise<AlertStateSnapshot> {
    const fallback: AlertStateSnapshot = {
      rules: DEFAULT_ALERT_RULES,
      alerts: []
    };

    const stored = await secureStorage.get<Partial<AlertStateSnapshot> | undefined>(ALERT_KEY, undefined);
    if (stored) {
      return {
        rules: stored.rules ?? DEFAULT_ALERT_RULES,
        alerts: stored.alerts ?? []
      };
    }

    if (hasLocalStorage()) {
      const raw = localStorage.getItem(ALERT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AlertStateSnapshot>;
        return {
          rules: parsed.rules ?? DEFAULT_ALERT_RULES,
          alerts: parsed.alerts ?? []
        };
      }
    }

    return fallback;
  },

  async save(snapshot: AlertStateSnapshot): Promise<void> {
    await secureStorage.set(ALERT_KEY, snapshot);
    if (hasLocalStorage()) localStorage.setItem(ALERT_KEY, JSON.stringify(snapshot));
  }
};
