import { describe, expect, it } from 'vitest';
import type { Opportunity } from '../core/types/opportunity';
import { DEFAULT_SANDBOX_TRADING_SETTINGS } from '../core/storage/sandboxTradingStorage';
import { deriveProfitSeekingAutoFlipPatch } from '../engine/autoFlipSettingsEngine';
import {
  calculateSandboxSummary,
  closeManualSandboxPosition,
  openManualSandboxPosition,
  simulateMexcLeadLagTrade,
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

  it('simulates MEXC lead-lag AutoFlip using Binance only as reference', () => {
    const trade = simulateMexcLeadLagTrade(
      { ...baseOpportunity, binancePrice: 102, mexcPrice: 100, direction: 'BUY_MEXC_SELL_BINANCE' },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      'MOCK',
      10
    );

    expect(trade.status).toBe('FILLED');
    expect(trade.executionMode).toBe('MEXC_LEAD_LAG');
    expect(trade.leadLagSide).toBe('MEXC_LONG');
    expect(trade.tradeExchange).toBe('mexc');
    expect(trade.referenceExchange).toBe('binance');
    expect(trade.buyExchange).toBe('mexc');
    expect(trade.sellExchange).toBe('mexc');
    expect(trade.targetMexcPrice).toBeGreaterThan(trade.entryMexcPrice ?? 0);
  });

  it('shorts MEXC in paper mode when Binance leads lower', () => {
    const trade = simulateMexcLeadLagTrade(
      baseOpportunity,
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      'MOCK',
      10
    );

    expect(trade.executionMode).toBe('MEXC_LEAD_LAG');
    expect(trade.leadLagSide).toBe('MEXC_SHORT');
    expect(trade.tradeExchange).toBe('mexc');
    expect(trade.referenceExchange).toBe('binance');
    expect(trade.targetMexcPrice).toBeLessThan(trade.entryMexcPrice ?? Number.POSITIVE_INFINITY);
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

  it('allows high-risk paper AutoFlip attempts in exploratory sandbox mode', () => {
    const settings = {
      ...DEFAULT_SANDBOX_TRADING_SETTINGS,
      ...deriveProfitSeekingAutoFlipPatch(DEFAULT_SANDBOX_TRADING_SETTINGS, 50)
    };
    const trade = simulateSandboxTrade(
      {
        ...baseOpportunity,
        spreadPercent: 0.1,
        finalScore: 5,
        liquidityScore: 10,
        orderbookHealth: 'BAD',
        estimatedExecutionRisk: 'HIGH'
      },
      settings,
      'MOCK',
      'AUTO_FLIP',
      51
    );

    expect(trade.status).not.toBe('REJECTED');
    expect(trade.trigger).toBe('AUTO_FLIP');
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

  it('caps manual leveraged positions by notional so close fees cannot drain oversized phantom volume', () => {
    const settings = { ...DEFAULT_SANDBOX_TRADING_SETTINGS, manualFeesEnabled: true };
    const position = openManualSandboxPosition(
      {
        symbol: 'BTCUSDT',
        side: 'LONG',
        marginUsdt: 500,
        leverage: 20,
        markPrice: 100,
        takeProfitPercent: 1.2,
        stopLossPercent: 0.6,
        sourceMode: 'LIVE'
      },
      settings,
      20
    );

    const expectedFeePerLeg =
      settings.maxNotionalUsdt * (settings.feeBps / 10_000);
    const closed = closeManualSandboxPosition(position, 100, settings, 21);

    expect(position.positionNotionalUsdt).toBe(settings.maxNotionalUsdt);
    expect(position.leverage).toBe(5);
    expect(position.entryFeeUsdt).toBeCloseTo(expectedFeePerLeg);
    expect(closed.grossPnlUsdt).toBeCloseTo(0);
    expect(closed.exitFeeUsdt).toBeCloseTo(expectedFeePerLeg);
    expect(closed.netPnlUsdt).toBeCloseTo(-expectedFeePerLeg * 2);
  });

  it('does not reduce manual LONG or SHORT equity at unchanged price when manual fees are off', () => {
    const longPosition = openManualSandboxPosition(
      {
        symbol: 'BTCUSDT',
        side: 'LONG',
        marginUsdt: 500,
        leverage: 3,
        markPrice: 100,
        takeProfitPercent: 1.2,
        stopLossPercent: 0.6,
        sourceMode: 'LIVE'
      },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      20
    );
    const shortPosition = openManualSandboxPosition(
      {
        symbol: 'BTCUSDT',
        side: 'SHORT',
        marginUsdt: 500,
        leverage: 3,
        markPrice: 100,
        takeProfitPercent: 1.2,
        stopLossPercent: 0.6,
        sourceMode: 'LIVE'
      },
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      21
    );
    const closedLong = closeManualSandboxPosition(longPosition, 100, DEFAULT_SANDBOX_TRADING_SETTINGS, 22);
    const closedShort = closeManualSandboxPosition(shortPosition, 100, DEFAULT_SANDBOX_TRADING_SETTINGS, 23);
    const summary = calculateSandboxSummary([], 10_000, [closedLong, closedShort]);

    expect(longPosition.entryFeeUsdt).toBe(0);
    expect(shortPosition.entryFeeUsdt).toBe(0);
    expect(closedLong.netPnlUsdt).toBe(0);
    expect(closedShort.netPnlUsdt).toBe(0);
    expect(summary.equityUsdt).toBe(10_000);
  });
});
