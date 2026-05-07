import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { analyzeFeeLeverage } from '../engine/feeLeverageEngine';

const now = Date.now();

const createMockOrderbook = (symbol: string, exchange: 'binance' | 'mexc', price: number) => ({
  symbol,
  exchange,
  bids: Array.from({ length: 12 }, (_, index) => ({
    price: price * (1 - 0.00035 * (index + 1)),
    quantity: 24 + index * 4 + (exchange === 'mexc' ? 3 : 0)
  })),
  asks: Array.from({ length: 12 }, (_, index) => ({
    price: price * (1 + 0.00035 * (index + 1)),
    quantity: 22 + index * 3 + (exchange === 'mexc' ? 4 : 0)
  })),
  updatedAt: now
});

const withFeeLeverage = (opportunity: Opportunity): Opportunity => ({
  ...opportunity,
  feeLeverage: analyzeFeeLeverage({
    symbol: opportunity.symbol,
    direction: opportunity.direction,
    finalScore: opportunity.finalScore,
    spreadPercent: opportunity.spreadPercent,
    liquidityScore: opportunity.liquidityScore,
    activityScore: opportunity.activityScore,
    volatilityScore: opportunity.volatilityScore,
    estimatedExecutionRisk: opportunity.estimatedExecutionRisk,
    exchangeMaxLeverage: opportunity.symbol === 'XRPUSDT' ? 500 : undefined,
    feeOverrides: {
      mexc: {
        makerFeeBps: 0,
        takerFeeBps: opportunity.symbol === 'XRPUSDT' ? 0 : 5
      }
    }
  })
});

export const fallbackOpportunities: Opportunity[] = [
  {
    id: 'BTCUSDT-BUY_BINANCE_SELL_MEXC',
    symbol: 'BTCUSDT',
    binancePrice: 68420.12,
    mexcPrice: 69448.31,
    spreadPercent: 1.58,
    spreadVelocity: 0.34,
    spreadPersistenceMs: 4200,
    volatilityScore: 'HIGH',
    activityScore: 82,
    liquidityScore: 76,
    orderbookHealth: 'GOOD',
    momentumStrength: 78,
    direction: 'BUY_BINANCE_SELL_MEXC',
    estimatedExecutionRisk: 'LOW',
    volume24h: 983_000_000,
    tradesPerMinute: 182,
    finalScore: 81,
    updatedAt: now
  },
  {
    id: 'SOLUSDT-BUY_MEXC_SELL_BINANCE',
    symbol: 'SOLUSDT',
    binancePrice: 182.21,
    mexcPrice: 179.92,
    spreadPercent: 1.31,
    spreadVelocity: 0.18,
    spreadPersistenceMs: 3100,
    volatilityScore: 'MEDIUM',
    activityScore: 74,
    liquidityScore: 67,
    orderbookHealth: 'NORMAL',
    momentumStrength: 66,
    direction: 'BUY_MEXC_SELL_BINANCE',
    estimatedExecutionRisk: 'MEDIUM',
    volume24h: 186_000_000,
    tradesPerMinute: 116,
    finalScore: 64,
    updatedAt: now
  },
  {
    id: 'XRPUSDT-BUY_MEXC_SELL_BINANCE',
    symbol: 'XRPUSDT',
    binancePrice: 2.48,
    mexcPrice: 2.44,
    spreadPercent: 1.76,
    spreadVelocity: 0.27,
    spreadPersistenceMs: 3600,
    volatilityScore: 'HIGH',
    activityScore: 79,
    liquidityScore: 72,
    orderbookHealth: 'GOOD',
    momentumStrength: 73,
    direction: 'BUY_MEXC_SELL_BINANCE',
    estimatedExecutionRisk: 'LOW',
    volume24h: 412_000_000,
    tradesPerMinute: 154,
    finalScore: 78,
    updatedAt: now
  }
].map(withFeeLeverage);

export const createFallbackSnapshot = (): ScannerSnapshot => ({
  status: {
    running: true,
    mockMode: true,
    lastUpdateAt: now,
    binance: 'connected',
    mexc: 'connected',
    symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'],
    internalLatencyMs: 7.8,
    reconnects: 0
  },
  opportunities: fallbackOpportunities,
  markets: fallbackOpportunities.map((opportunity) => ({
    symbol: opportunity.symbol,
    binancePrice: opportunity.binancePrice,
    mexcPrice: opportunity.mexcPrice,
    spreadPercent: opportunity.spreadPercent,
    volume24h: opportunity.volume24h,
    tradesPerMinute: opportunity.tradesPerMinute,
    activityScore: opportunity.activityScore,
    liquidityScore: opportunity.liquidityScore,
    orderbooks: {
      binance: createMockOrderbook(opportunity.symbol, 'binance', opportunity.binancePrice),
      mexc: createMockOrderbook(opportunity.symbol, 'mexc', opportunity.mexcPrice)
    },
    history: Array.from({ length: 40 }, (_, index) => {
      const spreadWave = opportunity.spreadPercent + Math.sin(index / 4) * 0.18;
      const binancePrice = opportunity.binancePrice * (1 + Math.sin(index / 5) * 0.0008);
      const directionMultiplier = opportunity.direction === 'BUY_BINANCE_SELL_MEXC' ? 1 : -1;
      const mexcPrice =
        binancePrice * (1 + directionMultiplier * (spreadWave / 100)) +
        Math.cos(index / 3) * opportunity.binancePrice * 0.00008;
      return {
        time: now - (39 - index) * 1000,
        binancePrice,
        mexcPrice,
        spreadPercent: Math.abs(spreadWave),
        priceGap: mexcPrice - binancePrice
      };
    }),
    updatedAt: now
  })),
  details: fallbackOpportunities.map((opportunity) => ({
    ...opportunity,
    spreadHistory: Array.from({ length: 32 }, (_, index) => {
      const spreadWave = opportunity.spreadPercent + Math.sin(index / 4) * 0.18;
      const binancePrice = opportunity.binancePrice * (1 + Math.sin(index / 5) * 0.0008);
      const directionMultiplier = opportunity.direction === 'BUY_BINANCE_SELL_MEXC' ? 1 : -1;
      const mexcPrice =
        binancePrice * (1 + directionMultiplier * (spreadWave / 100)) +
        Math.cos(index / 3) * opportunity.binancePrice * 0.00008;
      return {
        time: now - (31 - index) * 1000,
        spread: Math.abs(spreadWave),
        binancePrice,
        mexcPrice,
        priceGap: mexcPrice - binancePrice
      };
    }),
    volatilityHistory: Array.from({ length: 32 }, (_, index) => ({ time: now - (31 - index) * 1000, score: 40 + Math.sin(index / 3) * 22 })),
    orderbooks: {
      binance: createMockOrderbook(opportunity.symbol, 'binance', opportunity.binancePrice),
      mexc: createMockOrderbook(opportunity.symbol, 'mexc', opportunity.mexcPrice)
    },
    buyPressure: 62,
    sellPressure: 38,
    orderbookImbalance: 24,
    recommendation: 'MANUAL_REVIEW'
  })),
  stats: {
    totalOpportunities: fallbackOpportunities.length,
    averageSpread: 1.39,
    mostActivePair: 'BTCUSDT',
    topSpreadPair: 'BTCUSDT',
    topVolatilityPair: 'BTCUSDT'
  },
  updatedAt: now
});

export const createWarmingLiveSnapshot = (): ScannerSnapshot => ({
  status: {
    running: true,
    mockMode: false,
    lastUpdateAt: 0,
    binance: 'connecting',
    mexc: 'connecting',
    symbols: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT'],
    internalLatencyMs: 0,
    reconnects: 0
  },
  opportunities: [],
  markets: [],
  details: [],
  stats: {
    totalOpportunities: 0,
    averageSpread: 0,
    mostActivePair: 'N/A',
    topSpreadPair: 'N/A',
    topVolatilityPair: 'N/A'
  },
  updatedAt: Date.now()
});
