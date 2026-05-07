import { describe, expect, it } from 'vitest';
import type { OrderbookSnapshot } from '../core/types/market';
import { calculateBidAskSpreadPercent, estimateSlippagePercent, evaluateLiquidity } from '../engine/liquidityEngine';

const deepBook: OrderbookSnapshot = {
  symbol: 'ETHUSDT',
  exchange: 'binance',
  bids: [
    { price: 3000, quantity: 30 },
    { price: 2999, quantity: 40 },
    { price: 2998, quantity: 50 }
  ],
  asks: [
    { price: 3001, quantity: 28 },
    { price: 3002, quantity: 42 },
    { price: 3003, quantity: 55 }
  ],
  updatedAt: 1
};

const thinBook: OrderbookSnapshot = {
  symbol: 'ETHUSDT',
  exchange: 'binance',
  bids: [{ price: 2990, quantity: 0.02 }],
  asks: [{ price: 3010, quantity: 0.02 }],
  updatedAt: 1
};

describe('liquidityEngine', () => {
  it('calculates bid/ask gap and slippage', () => {
    expect(calculateBidAskSpreadPercent(deepBook)).toBeCloseTo(0.0333, 3);
    expect(estimateSlippagePercent(deepBook.asks, 'buy', 5000)).toBeLessThan(0.1);
  });

  it('scores deep books higher than thin books', () => {
    const deep = evaluateLiquidity(deepBook);
    const thin = evaluateLiquidity(thinBook);

    expect(deep.score).toBeGreaterThan(thin.score);
    expect(deep.health).toBe('GOOD');
    expect(thin.health).toBe('BAD');
    expect(thin.estimatedSlippagePercent).toBe(100);
  });
});
