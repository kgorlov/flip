import { describe, expect, it } from 'vitest';
import { classifyVolatility, VolatilityEngine } from '../engine/volatilityEngine';

describe('volatilityEngine', () => {
  it('classifies normalized volatility scores', () => {
    expect(classifyVolatility(12)).toBe('LOW');
    expect(classifyVolatility(38)).toBe('MEDIUM');
    expect(classifyVolatility(70)).toBe('HIGH');
    expect(classifyVolatility(92)).toBe('EXTREME');
  });

  it('detects expansion from movement and candle ranges', () => {
    const engine = new VolatilityEngine();
    const start = 1_000_000;
    engine.update('SOLUSDT', 100, start, 100.2, 99.8);
    engine.update('SOLUSDT', 100.4, start + 15_000, 100.6, 100.1);
    engine.update('SOLUSDT', 101.8, start + 45_000, 102.4, 100.2);
    const snapshot = engine.update('SOLUSDT', 103.6, start + 65_000, 104.2, 101.2);

    expect(snapshot.movement1m).toBeGreaterThan(3);
    expect(snapshot.atrPercent).toBeGreaterThan(0.5);
    expect(['HIGH', 'EXTREME']).toContain(snapshot.level);
  });
});
