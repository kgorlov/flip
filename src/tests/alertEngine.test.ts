import { describe, expect, it } from 'vitest';
import { DEFAULT_ALERT_RULES } from '../core/storage/alertStorage';
import type { OpportunityEdgeAnalysis } from '../core/types/edge';
import type { Opportunity } from '../core/types/opportunity';
import { evaluateOpportunityAlerts } from '../engine/alertEngine';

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

const analysis: OpportunityEdgeAnalysis = {
  opportunityId: opportunity.id,
  symbol: opportunity.symbol,
  grossEdgePercent: 2,
  feeCostPercent: 0.2,
  slippageCostPercent: 0.08,
  riskBufferPercent: 0.04,
  breakevenSpreadPercent: 0.32,
  netEdgePercent: 1.68,
  confidenceScore: 82,
  expectedNetPnlUsdt: 8,
  maxPaperNotionalUsdt: 500,
  verdict: 'EXECUTABLE',
  reasons: [],
  blockers: [],
  risk: 'LOW',
  updatedAt: 10
};

describe('alertEngine', () => {
  it('creates alerts when an opportunity passes rules', () => {
    const alerts = evaluateOpportunityAlerts(
      [opportunity],
      new Map([[opportunity.id, analysis]]),
      DEFAULT_ALERT_RULES,
      [],
      10
    );

    expect(alerts.length).toBe(2);
    expect(alerts[0].symbol).toBe('BTCUSDT');
  });

  it('respects duplicate cooldown', () => {
    const first = evaluateOpportunityAlerts(
      [opportunity],
      new Map([[opportunity.id, analysis]]),
      DEFAULT_ALERT_RULES,
      [],
      10
    );
    const second = evaluateOpportunityAlerts(
      [opportunity],
      new Map([[opportunity.id, analysis]]),
      DEFAULT_ALERT_RULES,
      first,
      20
    );

    expect(second).toHaveLength(0);
  });
});
