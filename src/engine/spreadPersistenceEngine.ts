import type { SpreadMetrics } from '../core/types/spread';
import { clamp } from '../core/utils/math';

export interface PersistenceAssessment {
  valid: boolean;
  score: number;
  stable: boolean;
  lifetimeMs: number;
}

export const assessSpreadPersistence = (
  metrics: SpreadMetrics,
  minPersistenceMs: number
): PersistenceAssessment => {
  const stable = metrics.persistenceMs >= minPersistenceMs && Math.abs(metrics.acceleration) <= 12;
  return {
    valid: metrics.persistenceMs >= minPersistenceMs,
    score: clamp((metrics.persistenceMs / Math.max(1, minPersistenceMs * 3)) * 100 - Math.abs(metrics.acceleration) * 1.4),
    stable,
    lifetimeMs: metrics.lifetimeMs
  };
};
