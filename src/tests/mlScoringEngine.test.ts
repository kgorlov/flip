import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { extractDatasetRecord, extractFeaturesFromRecord } from '../ml/featureExtractor';
import { buildLabel } from '../ml/labelBuilder';
import { scoreOpportunityWithMl } from '../ml/mlScoringEngine';

const opportunity: Opportunity = {
  id: 'BTCUSDT-BUY_MEXC_SELL_BINANCE',
  symbol: 'BTCUSDT',
  binancePrice: 102,
  mexcPrice: 100,
  spreadPercent: 2,
  spreadVelocity: 0.22,
  spreadPersistenceMs: 2600,
  volatilityScore: 'HIGH',
  activityScore: 78,
  liquidityScore: 82,
  orderbookHealth: 'GOOD',
  momentumStrength: 74,
  direction: 'BUY_MEXC_SELL_BINANCE',
  estimatedExecutionRisk: 'LOW',
  volume24h: 10_000_000,
  tradesPerMinute: 120,
  finalScore: 84,
  updatedAt: 10_000
};

const snapshot: ScannerSnapshot = {
  status: {
    running: true,
    mockMode: true,
    lastUpdateAt: 10_000,
    binance: 'connected',
    mexc: 'connected',
    symbols: ['BTCUSDT'],
    internalLatencyMs: 4,
    reconnects: 0
  },
  opportunities: [opportunity],
  markets: [],
  details: [
    {
      ...opportunity,
      spreadHistory: [
        { time: 8000, spread: 1.6, binancePrice: 101.5, mexcPrice: 99.9, priceGap: -1.6 },
        { time: 9000, spread: 1.8, binancePrice: 101.8, mexcPrice: 100, priceGap: -1.8 },
        { time: 10_000, spread: 2, binancePrice: 102, mexcPrice: 100, priceGap: -2 }
      ],
      volatilityHistory: [],
      orderbooks: {
        binance: {
          symbol: 'BTCUSDT',
          exchange: 'binance',
          bids: [{ price: 101.99, quantity: 10 }],
          asks: [{ price: 102.01, quantity: 10 }],
          updatedAt: 10_000
        },
        mexc: {
          symbol: 'BTCUSDT',
          exchange: 'mexc',
          bids: [{ price: 99.99, quantity: 8 }],
          asks: [{ price: 100.01, quantity: 9 }],
          updatedAt: 10_000
        }
      },
      buyPressure: 60,
      sellPressure: 40,
      orderbookImbalance: 18,
      recommendation: 'MANUAL_REVIEW'
    }
  ],
  stats: {
    totalOpportunities: 1,
    averageSpread: 2,
    mostActivePair: 'BTCUSDT',
    topSpreadPair: 'BTCUSDT',
    topVolatilityPair: 'BTCUSDT'
  },
  updatedAt: 10_000
};

describe('ML scoring layer', () => {
  it('extracts dataset rows and compact model features', () => {
    const record = extractDatasetRecord(opportunity, snapshot, 10_000);
    const features = extractFeaturesFromRecord(record);

    expect(record.symbol).toBe('BTCUSDT');
    expect(record.spreadAcceleration).toBeGreaterThanOrEqual(0);
    expect(features.spreadPercent).toBe(2);
    expect(features.liquidityScore).toBe(82);
  });

  it('builds survivability labels without allowing collapsed spreads', () => {
    const current = extractDatasetRecord(opportunity, snapshot, 10_000);
    const survived = { ...current, timestamp: 12_000, spreadPercent: 1.2 };
    const collapsed = { ...current, timestamp: 12_000, spreadPercent: 0.1 };

    expect(buildLabel(current, survived).target).toBe(1);
    expect(buildLabel(current, collapsed).target).toBe(0);
  });

  it('uses mock scoring but never lets ML override high risk rejection', async () => {
    const score = await scoreOpportunityWithMl(
      { ...opportunity, estimatedExecutionRisk: 'HIGH' },
      snapshot,
      { ...DEFAULT_SETTINGS, mlEnabled: true }
    );

    expect(score.source).toBe('mock');
    expect(score.riskRejected).toBe(true);
    expect(score.combinedScore).toBeLessThan(20);
  });
});
