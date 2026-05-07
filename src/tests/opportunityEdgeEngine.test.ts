import { describe, expect, it } from 'vitest';
import { DEFAULT_SANDBOX_TRADING_SETTINGS } from '../core/storage/sandboxTradingStorage';
import type { Opportunity } from '../core/types/opportunity';
import { analyzeOpportunityEdge } from '../engine/opportunityEdgeEngine';

const opportunity: Opportunity = {
  id: 'BTCUSDT-BUY_BINANCE_SELL_MEXC',
  symbol: 'BTCUSDT',
  binancePrice: 100,
  mexcPrice: 102,
  spreadPercent: 2,
  spreadVelocity: 0.3,
  spreadPersistenceMs: 4200,
  volatilityScore: 'HIGH',
  activityScore: 84,
  liquidityScore: 82,
  orderbookHealth: 'GOOD',
  momentumStrength: 76,
  direction: 'BUY_BINANCE_SELL_MEXC',
  estimatedExecutionRisk: 'LOW',
  volume24h: 10_000_000,
  tradesPerMinute: 120,
  finalScore: 83,
  updatedAt: 1
};

describe('opportunityEdgeEngine', () => {
  it('calculates positive net edge after fees, slippage, and risk buffer', () => {
    const analysis = analyzeOpportunityEdge(opportunity, DEFAULT_SANDBOX_TRADING_SETTINGS, 10);

    expect(analysis.netEdgePercent).toBeGreaterThan(1.5);
    expect(analysis.confidenceScore).toBeGreaterThan(70);
    expect(analysis.verdict).toBe('EXECUTABLE');
    expect(analysis.reasons.length).toBeGreaterThan(0);
  });

  it('rejects spreads that fail breakeven after costs', () => {
    const analysis = analyzeOpportunityEdge(
      { ...opportunity, spreadPercent: 0.15 },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      10
    );

    expect(analysis.netEdgePercent).toBeLessThan(0);
    expect(analysis.verdict).toBe('REJECT');
    expect(analysis.blockers).toContain('Spread is below fee/slippage breakeven');
  });
});
