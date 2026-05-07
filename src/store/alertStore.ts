import { create } from 'zustand';
import { alertStorage, DEFAULT_ALERT_RULES } from '../core/storage/alertStorage';
import type { AlertRule, FlipAlert } from '../core/types/alerts';
import type { OpportunityEdgeAnalysis } from '../core/types/edge';
import type { Opportunity } from '../core/types/opportunity';
import { evaluateOpportunityAlerts } from '../engine/alertEngine';

interface AlertStore {
  initialized: boolean;
  rules: AlertRule[];
  alerts: FlipAlert[];
  hydrate: () => Promise<void>;
  evaluate: (opportunities: Opportunity[], analyses: Map<string, OpportunityEdgeAnalysis>) => Promise<void>;
  updateRule: (ruleId: string, patch: Partial<AlertRule>) => Promise<void>;
  clearAlerts: () => Promise<void>;
}

const persist = async (rules: AlertRule[], alerts: FlipAlert[]): Promise<void> => {
  await alertStorage.save({ rules, alerts });
};

export const useAlertStore = create<AlertStore>((set, get) => ({
  initialized: false,
  rules: DEFAULT_ALERT_RULES,
  alerts: [],

  hydrate: async () => {
    if (get().initialized) return;
    const snapshot = await alertStorage.load();
    set({
      initialized: true,
      rules: snapshot.rules,
      alerts: snapshot.alerts
    });
  },

  evaluate: async (opportunities, analyses) => {
    const { rules, alerts } = get();
    const freshAlerts = evaluateOpportunityAlerts(opportunities, analyses, rules, alerts);
    if (freshAlerts.length === 0) return;
    const nextAlerts = [...freshAlerts, ...alerts].slice(0, 200);
    await persist(rules, nextAlerts);
    set({ alerts: nextAlerts });
  },

  updateRule: async (ruleId, patch) => {
    const { rules, alerts } = get();
    const nextRules = rules.map((rule) => (rule.id === ruleId ? { ...rule, ...patch } : rule));
    await persist(nextRules, alerts);
    set({ rules: nextRules });
  },

  clearAlerts: async () => {
    const rules = get().rules;
    await persist(rules, []);
    set({ alerts: [] });
  }
}));
