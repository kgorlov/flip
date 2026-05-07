import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import { calculateOpportunityScore, passesOpportunityFilters } from '../engine/scoringEngine';

const opportunity: Opportunity = {
  id: 'BTCUSDT-BUY_BINANCE_SELL_MEXC',
  symbol: 'BTCUSDT',
  binancePrice: 100,
  mexcPrice: 102,
  spreadPercent: 2,
  spreadVelocity: 0.3,
  spreadPersistenceMs: 2500,
  volatilityScore: 'HIGH',
  activityScore: 80,
  liquidityScore: 75,
  orderbookHealth: 'GOOD',
  momentumStrength: 70,
  direction: 'BUY_BINANCE_SELL_MEXC',
  estimatedExecutionRisk: 'LOW',
  volume24h: 5_000_000,
  tradesPerMinute: 50,
  finalScore: 82,
  updatedAt: Date.now()
};

describe('scoringEngine', () => {
  it('applies weighted score and risk penalty', () => {
    const lowRisk = calculateOpportunityScore({
      spreadPercent: 2,
      volatility: {
        symbol: 'BTCUSDT',
        level: 'HIGH',
        score: 72,
        atrPercent: 1,
        rangePercent: 2,
        priceVelocity: 0.2,
        impulseStrength: 60,
        expansion: 70,
        movement1m: 1,
        movement5m: 2,
        movement15m: 3,
        updatedAt: 1
      },
      activity: { symbol: 'BTCUSDT', score: 80, tradesPerMinute: 50, tradeVelocity: 20, volumeAcceleration: 60, orderbookUpdatesPerMinute: 120, buyPressure: 58, sellPressure: 42, updatedAt: 1 },
      liquidity: { symbol: 'BTCUSDT', score: 75, bidDepth: 1, askDepth: 1, totalDepth: 2, bidAskSpreadPercent: 0.01, estimatedSlippagePercent: 0.02, resilience: 80, health: 'GOOD', updatedAt: 1 },
      momentumStrength: 70,
      persistenceScore: 80,
      risk: 'LOW'
    });

    const highRisk = calculateOpportunityScore({
      spreadPercent: 2,
      volatility: {
        symbol: 'BTCUSDT',
        level: 'HIGH',
        score: 72,
        atrPercent: 1,
        rangePercent: 2,
        priceVelocity: 0.2,
        impulseStrength: 60,
        expansion: 70,
        movement1m: 1,
        movement5m: 2,
        movement15m: 3,
        updatedAt: 1
      },
      activity: { symbol: 'BTCUSDT', score: 80, tradesPerMinute: 50, tradeVelocity: 20, volumeAcceleration: 60, orderbookUpdatesPerMinute: 120, buyPressure: 58, sellPressure: 42, updatedAt: 1 },
      liquidity: { symbol: 'BTCUSDT', score: 75, bidDepth: 1, askDepth: 1, totalDepth: 2, bidAskSpreadPercent: 0.01, estimatedSlippagePercent: 0.02, resilience: 80, health: 'GOOD', updatedAt: 1 },
      momentumStrength: 70,
      persistenceScore: 80,
      risk: 'HIGH'
    });

    expect(lowRisk).toBeGreaterThan(highRisk);
    expect(lowRisk).toBeLessThanOrEqual(100);
    expect(highRisk).toBeGreaterThanOrEqual(0);
  });

  it('filters out opportunities below execution thresholds', () => {
    expect(passesOpportunityFilters(opportunity, DEFAULT_SETTINGS)).toBe(true);
    expect(passesOpportunityFilters({ ...opportunity, spreadPercent: 0.8 }, DEFAULT_SETTINGS)).toBe(false);
    expect(passesOpportunityFilters({ ...opportunity, liquidityScore: 20 }, DEFAULT_SETTINGS)).toBe(false);
    expect(passesOpportunityFilters({ ...opportunity, spreadPersistenceMs: 500 }, DEFAULT_SETTINGS)).toBe(false);
  });
});
