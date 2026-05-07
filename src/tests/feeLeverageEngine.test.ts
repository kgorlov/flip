import { describe, expect, it } from 'vitest';
import { analyzeFeeLeverage } from '../engine/feeLeverageEngine';

describe('feeLeverageEngine', () => {
  it('prioritizes opportunities with a zero-fee leg', () => {
    const profile = analyzeFeeLeverage({
      symbol: 'BTCUSDT',
      direction: 'BUY_BINANCE_SELL_MEXC',
      finalScore: 82,
      spreadPercent: 1.5,
      liquidityScore: 76,
      activityScore: 82,
      volatilityScore: 'HIGH',
      estimatedExecutionRisk: 'LOW',
      feeOverrides: {
        mexc: {
          makerFeeBps: 0,
          takerFeeBps: 0
        }
      }
    });

    expect(profile.zeroFeePriority).toBe(true);
    expect(profile.zeroFeeExchanges).toContain('mexc');
    expect(profile.effectiveTakerFeeBps).toBe(10);
    expect(profile.feePriorityBoost).toBe(4);
  });

  it('caps recommended leverage by volatility and risk', () => {
    const highRisk = analyzeFeeLeverage({
      symbol: 'BTCUSDT',
      direction: 'BUY_BINANCE_SELL_MEXC',
      finalScore: 90,
      spreadPercent: 3,
      liquidityScore: 95,
      activityScore: 95,
      volatilityScore: 'LOW',
      estimatedExecutionRisk: 'HIGH'
    });
    const extremeVol = analyzeFeeLeverage({
      symbol: 'BTCUSDT',
      direction: 'BUY_BINANCE_SELL_MEXC',
      finalScore: 90,
      spreadPercent: 3,
      liquidityScore: 95,
      activityScore: 95,
      volatilityScore: 'EXTREME',
      estimatedExecutionRisk: 'LOW'
    });

    expect(highRisk.maxRecommendedLeverage).toBe(1);
    expect(extremeVol.maxRecommendedLeverage).toBeLessThanOrEqual(2);
  });

  it('keeps exchange max leverage separate from risk capped leverage', () => {
    const profile = analyzeFeeLeverage({
      symbol: 'BTCUSDT',
      direction: 'BUY_MEXC_SELL_BINANCE',
      finalScore: 88,
      spreadPercent: 2.2,
      liquidityScore: 90,
      activityScore: 90,
      volatilityScore: 'HIGH',
      estimatedExecutionRisk: 'LOW',
      exchangeMaxLeverage: 500,
      feeOverrides: {
        mexc: {
          makerFeeBps: 0,
          takerFeeBps: 5
        }
      }
    });

    expect(profile.zeroFeePriority).toBe(false);
    expect(profile.effectiveTakerFeeBps).toBe(15);
    expect(profile.exchangeMaxLeverage).toBe(500);
    expect(profile.maxRecommendedLeverage).toBeLessThan(profile.exchangeMaxLeverage);
  });
});
