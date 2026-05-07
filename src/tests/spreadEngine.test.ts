import { describe, expect, it } from 'vitest';
import { calculateSpreadDirection, calculateSpreadPercent, SpreadEngine } from '../engine/spreadEngine';

describe('spreadEngine', () => {
  it('calculates spread percent against the lower price', () => {
    expect(calculateSpreadPercent(100, 102)).toBeCloseTo(2);
    expect(calculateSpreadPercent(102, 100)).toBeCloseTo(2);
  });

  it('returns the executable direction', () => {
    expect(calculateSpreadDirection(99, 101)).toBe('BUY_BINANCE_SELL_MEXC');
    expect(calculateSpreadDirection(101, 99)).toBe('BUY_MEXC_SELL_BINANCE');
  });

  it('tracks velocity, acceleration, lifetime, and persistence windows', () => {
    const engine = new SpreadEngine();
    const first = engine.update({
      symbol: 'BTCUSDT',
      binancePrice: 100,
      mexcPrice: 101.5,
      timestamp: 1000,
      minSpreadPercent: 1
    });
    const second = engine.update({
      symbol: 'BTCUSDT',
      binancePrice: 100,
      mexcPrice: 102,
      timestamp: 2500,
      minSpreadPercent: 1
    });
    const third = engine.update({
      symbol: 'BTCUSDT',
      binancePrice: 100,
      mexcPrice: 102.2,
      timestamp: 4200,
      minSpreadPercent: 1
    });

    expect(first.persistenceMs).toBe(0);
    expect(second.velocity).toBeGreaterThan(0);
    expect(third.persistenceMs).toBe(3200);
    expect(third.lifetimeMs).toBe(3200);
    expect(Number.isFinite(third.acceleration)).toBe(true);
  });
});
