import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/config/defaultSettings';
import { DEFAULT_SANDBOX_TRADING_SETTINGS } from '../core/storage/sandboxTradingStorage';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { rankAutoFlipCandidatesWithMl } from '../engine/autoFlipMlEngine';
import { deriveProfitSeekingAutoFlipPatch } from '../engine/autoFlipSettingsEngine';
import { calculateSandboxSummary } from '../engine/sandboxTradingEngine';
import { useSandboxTradingStore } from '../store/sandboxTradingStore';

const opportunity = (patch: Partial<Opportunity> = {}): Opportunity => ({
  id: `${patch.symbol ?? 'BTCUSDT'}-BUY_BINANCE_SELL_MEXC`,
  symbol: patch.symbol ?? 'BTCUSDT',
  binancePrice: 100,
  mexcPrice: 102,
  spreadPercent: 2,
  spreadVelocity: 0.3,
  spreadPersistenceMs: 2500,
  volatilityScore: 'HIGH',
  activityScore: 82,
  liquidityScore: 84,
  orderbookHealth: 'GOOD',
  momentumStrength: 76,
  direction: 'BUY_BINANCE_SELL_MEXC',
  estimatedExecutionRisk: 'LOW',
  volume24h: 12_000_000,
  tradesPerMinute: 150,
  finalScore: 82,
  updatedAt: Date.now(),
  ...patch
});

const snapshot = (opportunities: Opportunity[], mockMode = true): ScannerSnapshot => ({
  status: {
    running: true,
    mockMode,
    lastUpdateAt: Date.now(),
    binance: 'connected',
    mexc: 'connected',
    symbols: opportunities.map((item) => item.symbol),
    internalLatencyMs: 5,
    reconnects: 0
  },
  opportunities,
  markets: opportunities.map((item) => ({
    symbol: item.symbol,
    binancePrice: item.binancePrice,
    mexcPrice: item.mexcPrice,
    spreadPercent: item.spreadPercent,
    volume24h: item.volume24h,
    tradesPerMinute: item.tradesPerMinute,
    activityScore: item.activityScore,
    liquidityScore: item.liquidityScore,
    updatedAt: item.updatedAt
  })),
  details: [],
  stats: {
    totalOpportunities: opportunities.length,
    averageSpread: opportunities.reduce((sum, item) => sum + item.spreadPercent, 0) / Math.max(1, opportunities.length),
    mostActivePair: opportunities[0]?.symbol ?? 'N/A',
    topSpreadPair: opportunities[0]?.symbol ?? 'N/A',
    topVolatilityPair: opportunities[0]?.symbol ?? 'N/A'
  },
  updatedAt: Date.now()
});

const profitSeekingSettings = () => ({
  ...DEFAULT_SANDBOX_TRADING_SETTINGS,
  ...deriveProfitSeekingAutoFlipPatch(DEFAULT_SANDBOX_TRADING_SETTINGS, Date.now()),
  autoFlipMlEnabled: true,
  autoFlipMlUseServer: true,
  autoFlipMlExploration: true,
  autoFlipMlWeight: 0.8,
  autoFlipMlMinScore: 0,
  autoFlipMlMinConfidence: 0
});

const mockPredictSequence = (probabilities: number[]) => {
  const queue = [...probabilities];
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        probability: queue.shift() ?? 0.5,
        modelVersion: 'test-model-v1',
        confidence: 0.9
      })
    }))
  );
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('autoFlipMlEngine', () => {
  it('lets ML rerank sandbox AutoFlip candidates while preserving executable BUY/SELL plans', async () => {
    mockPredictSequence([0.1, 0.95]);
    const ruleFavorite = opportunity({ symbol: 'BTCUSDT', finalScore: 95, spreadPercent: 1.6 });
    const mlFavorite = opportunity({ symbol: 'ETHUSDT', finalScore: 45, spreadPercent: 1.55 });
    const plans = await rankAutoFlipCandidatesWithMl(
      [ruleFavorite, mlFavorite],
      profitSeekingSettings(),
      [],
      {},
      true,
      Date.now(),
      { snapshot: snapshot([ruleFavorite, mlFavorite]), scannerSettings: DEFAULT_SETTINGS }
    );

    expect(plans[0].opportunity.symbol).toBe('ETHUSDT');
    expect(plans[0].mlDecisionSource).toBe('server');
    expect(plans[0].mlCombinedScore).toBeGreaterThan(plans[1].mlCombinedScore);
  });

  it('keeps AutoFlip trading through fallback scoring when the model server is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    const settings = profitSeekingSettings();
    const candidate = opportunity({ symbol: 'SOLUSDT' });
    useSandboxTradingStore.setState({
      initialized: true,
      settings,
      trades: [],
      positions: [],
      summary: calculateSandboxSummary([], settings.startingBalanceUsdt, []),
      lastAutoFlipAtBySymbol: {}
    });

    const trades = await useSandboxTradingStore.getState().runAutoFlip(
      [candidate],
      'MOCK',
      true,
      { snapshot: snapshot([candidate]), scannerSettings: DEFAULT_SETTINGS }
    );

    expect(trades).toHaveLength(1);
    expect(trades[0].status).not.toBe('REJECTED');
    expect(trades[0].mlDecisionSource).toBe('fallback');
    expect(trades[0].mlScore).toBeGreaterThanOrEqual(0);
    expect(trades[0].executionMode).toBe('MEXC_LEAD_LAG');
    expect(trades[0].leadLagSide).toBe('MEXC_SHORT');
    expect(trades[0].referenceExchange).toBe('binance');
    expect(trades[0].tradeExchange).toBe('mexc');
    expect(trades[0].buyExchange).toBe('mexc');
    expect(trades[0].sellExchange).toBe('mexc');
  });

  it('records ML fields and applies only net PnL to sandbox equity', async () => {
    mockPredictSequence([0.8]);
    const settings = profitSeekingSettings();
    const candidate = opportunity({ symbol: 'XRPUSDT' });
    useSandboxTradingStore.setState({
      initialized: true,
      settings,
      trades: [],
      positions: [],
      summary: calculateSandboxSummary([], settings.startingBalanceUsdt, []),
      lastAutoFlipAtBySymbol: {}
    });

    const trades = await useSandboxTradingStore.getState().runAutoFlip(
      [candidate],
      'MOCK',
      true,
      { snapshot: snapshot([candidate]), scannerSettings: DEFAULT_SETTINGS }
    );
    const summary = useSandboxTradingStore.getState().summary;

    expect(trades[0].mlModelVersion).toBe('test-model-v1');
    expect(trades[0].mlCombinedScore).toBeGreaterThan(0);
    expect(summary.equityUsdt).toBeCloseTo(settings.startingBalanceUsdt + trades[0].netPnlUsdt);
    expect(trades[0].balanceAfterUsdt).toBeCloseTo(summary.equityUsdt);
  });

  it('allows high-risk sandbox exploration trades when ML AutoFlip is enabled', async () => {
    mockPredictSequence([0.7]);
    const settings = profitSeekingSettings();
    const risky = opportunity({
      symbol: 'DOGEUSDT',
      spreadPercent: 0.18,
      finalScore: 8,
      activityScore: 15,
      liquidityScore: 14,
      orderbookHealth: 'BAD',
      estimatedExecutionRisk: 'HIGH',
      spreadPersistenceMs: 0
    });
    useSandboxTradingStore.setState({
      initialized: true,
      settings,
      trades: [],
      positions: [],
      summary: calculateSandboxSummary([], settings.startingBalanceUsdt, []),
      lastAutoFlipAtBySymbol: {}
    });

    const trades = await useSandboxTradingStore.getState().runAutoFlip(
      [risky],
      'MOCK',
      true,
      { snapshot: snapshot([risky]), scannerSettings: DEFAULT_SETTINGS }
    );

    expect(trades).toHaveLength(1);
    expect(trades[0].trigger).toBe('AUTO_FLIP');
    expect(trades[0].status).not.toBe('REJECTED');
    expect(trades[0].risk).toBe('HIGH');
  });
});
