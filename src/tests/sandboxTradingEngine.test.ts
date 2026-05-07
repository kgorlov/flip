import { describe, expect, it } from 'vitest';
import type { Opportunity } from '../core/types/opportunity';
import { DEFAULT_SANDBOX_TRADING_SETTINGS } from '../core/storage/sandboxTradingStorage';
import {
  calculateSandboxSummary,
  simulateSandboxTrade
} from '../engine/sandboxTradingEngine';

const baseOpportunity: Opportunity = {
  id: 'BTCUSDT-BUY_BINANCE_SELL_MEXC',
  symbol: 'BTCUSDT',
  binancePrice: 100,
  mexcPrice: 102,
  spreadPercent: 2,
  spreadVelocity: 0.2,
  spreadPersistenceMs: 2500,
  volatilityScore: 'HIGH',
  activityScore: 82,
  liquidityScore: 88,
  orderbookHealth: 'GOOD',
  momentumStrength: 75,
  direction: 'BUY_BINANCE_SELL_MEXC',
  estimatedExecutionRisk: 'LOW',
  volume24h: 10_000_000,
  tradesPerMinute: 100,
  finalScore: 84,
  updatedAt: 1
};

describe('sandboxTradingEngine', () => {
  it('simulates a filled two-leg paper flip with fees and slippage', () => {
    const trade = simulateSandboxTrade(baseOpportunity, DEFAULT_SANDBOX_TRADING_SETTINGS, 'MOCK', 10);

    expect(trade.status).toBe('FILLED');
    expect(trade.buyExchange).toBe('binance');
    expect(trade.sellExchange).toBe('mexc');
    expect(trade.grossPnlUsdt).toBeGreaterThan(0);
    expect(trade.netPnlUsdt).toBeLessThan(trade.grossPnlUsdt);
    expect(trade.returnPercent).toBeGreaterThan(0);
  });

  it('rejects high-risk opportunities when sandbox rules require it', () => {
    const trade = simulateSandboxTrade(
      { ...baseOpportunity, estimatedExecutionRisk: 'HIGH' },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      'LIVE',
      10
    );

    expect(trade.status).toBe('REJECTED');
    expect(trade.rejectReason).toContain('High execution risk');
  });

  it('uses partial fills when liquidity is weak', () => {
    const trade = simulateSandboxTrade(
      { ...baseOpportunity, liquidityScore: 30, estimatedExecutionRisk: 'MEDIUM' },
      { ...DEFAULT_SANDBOX_TRADING_SETTINGS, rejectHighRisk: false },
      'MOCK',
      10
    );

    expect(trade.status).toBe('PARTIAL');
    expect(trade.fillRatio).toBeLessThan(1);
    expect(trade.filledNotionalUsdt).toBeLessThan(trade.requestedNotionalUsdt);
  });

  it('summarizes paper portfolio equity and win rate', () => {
    const winner = simulateSandboxTrade(baseOpportunity, DEFAULT_SANDBOX_TRADING_SETTINGS, 'MOCK', 10);
    const rejected = simulateSandboxTrade(
      { ...baseOpportunity, estimatedExecutionRisk: 'HIGH' },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      'MOCK',
      11
    );
    const summary = calculateSandboxSummary([winner, rejected], 10_000);

    expect(summary.tradeCount).toBe(2);
    expect(summary.rejectedCount).toBe(1);
    expect(summary.equityUsdt).toBeGreaterThan(10_000);
    expect(summary.winRate).toBe(100);
  });
});
