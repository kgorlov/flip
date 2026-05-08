import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../core/config/defaultSettings';
import { DEFAULT_SANDBOX_TRADING_SETTINGS } from '../core/storage/sandboxTradingStorage';
import type { FeeLeverageProfile } from '../core/types/feeLeverage';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import type { SandboxTrade } from '../core/types/sandboxTrading';
import {
  autoFlipProfitGuardState,
  buildAutoFlipPlan,
  rankAutoFlipCandidates
} from '../engine/autoFlipEngine';
import { deriveSandboxSettingsFromMarket } from '../engine/sandboxAutoTuneEngine';
import { trainAutoFlipFromPaperTrades } from '../engine/autoFlipTrainingEngine';
import { selectAutoFlipOpportunities } from '../engine/autoFlipCandidateEngine';
import { deriveProfitSeekingAutoFlipPatch } from '../engine/autoFlipSettingsEngine';
import { hasExecutableAutoFlipTrade } from '../engine/autoFlipRuntimeEngine';
import { calculateSandboxSummary } from '../engine/sandboxTradingEngine';
import { useSandboxTradingStore } from '../store/sandboxTradingStore';

const zeroFeeProfile: FeeLeverageProfile = {
  zeroFeePriority: true,
  zeroFeeExchanges: ['mexc'],
  buyLeg: {
    exchange: 'mexc',
    zeroFee: true,
    zeroMakerFee: true,
    takerFeeBps: 0,
    makerFeeBps: 0
  },
  sellLeg: {
    exchange: 'binance',
    zeroFee: false,
    zeroMakerFee: false,
    takerFeeBps: 10,
    makerFeeBps: 10
  },
  effectiveTakerFeeBps: 10,
  feePriorityBoost: 8,
  exchangeMaxLeverage: 75,
  maxRecommendedLeverage: 8,
  leverageRisk: 'MEDIUM'
};

const opportunity = (patch: Partial<Opportunity> = {}): Opportunity => ({
  id: `${patch.symbol ?? 'BTCUSDT'}-BUY_MEXC_SELL_BINANCE`,
  symbol: patch.symbol ?? 'BTCUSDT',
  binancePrice: 102,
  mexcPrice: 100,
  spreadPercent: 2,
  spreadVelocity: 0.25,
  spreadPersistenceMs: 3200,
  volatilityScore: 'HIGH',
  activityScore: 82,
  liquidityScore: 80,
  orderbookHealth: 'GOOD',
  momentumStrength: 76,
  direction: 'BUY_MEXC_SELL_BINANCE',
  estimatedExecutionRisk: 'LOW',
  volume24h: 15_000_000,
  tradesPerMinute: 120,
  finalScore: 82,
  updatedAt: 10_000,
  ...patch
});

const autoTrade = (netPnlUsdt: number, createdAt: number, patch: Partial<SandboxTrade> = {}): SandboxTrade => ({
  id: crypto.randomUUID(),
  opportunityId: 'test',
  symbol: 'BTCUSDT',
  direction: 'BUY_MEXC_SELL_BINANCE',
  status: 'FILLED',
  requestedNotionalUsdt: 500,
  filledNotionalUsdt: 500,
  filledBaseQuantity: 5,
  buyExchange: 'mexc',
  sellExchange: 'binance',
  buyPrice: 100,
  sellPrice: 102,
  entrySpreadPercent: 2,
  finalScore: 82,
  risk: 'LOW',
  feeBps: 10,
  slippageBps: 4,
  feesUsdt: 1,
  estimatedSlippageUsdt: 0.4,
  grossPnlUsdt: netPnlUsdt + 1,
  netPnlUsdt,
  returnPercent: (netPnlUsdt / 500) * 100,
  fillRatio: 1,
  trigger: 'AUTO_FLIP',
  takeProfitSpreadPercent: 2.4,
  stopLossSpreadPercent: 1.6,
  takeProfitNetUsdt: 2,
  stopLossNetUsdt: -1,
  riskReward: 2,
  exitConfidence: 80,
  sourceMode: 'MOCK',
  createdAt,
  ...patch
});

const snapshot = (opportunities: Opportunity[]): ScannerSnapshot => ({
  status: {
    running: true,
    mockMode: false,
    lastUpdateAt: 10_000,
    binance: 'connected',
    mexc: 'connected',
    symbols: opportunities.map((item) => item.symbol),
    internalLatencyMs: 4,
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
  updatedAt: 10_000
});

describe('autoFlipEngine', () => {
  it('builds an executable plan with positive edge and sized paper notional', () => {
    const plan = buildAutoFlipPlan(opportunity(), DEFAULT_SANDBOX_TRADING_SETTINGS, {}, 10_100);

    expect(plan.blockers).toEqual([]);
    expect(plan.priorityScore).toBeGreaterThan(60);
    expect(plan.expectedProfitUsdt).toBeGreaterThan(0);
    expect(plan.sizedNotionalUsdt).toBeGreaterThan(0);
  });

  it('prioritizes zero-fee candidates before regular candidates', () => {
    const regular = opportunity({ symbol: 'BTCUSDT' });
    const zeroFee = opportunity({ symbol: 'XRPUSDT', feeLeverage: zeroFeeProfile });
    const ranked = rankAutoFlipCandidates(
      [regular, zeroFee],
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      [],
      {},
      false,
      10_100
    );

    expect(ranked[0].opportunity.symbol).toBe('XRPUSDT');
  });

  it('blocks weak edge and low-liquidity candidates', () => {
    const ranked = rankAutoFlipCandidates(
      [opportunity({ spreadPercent: 0.2, liquidityScore: 30 })],
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      [],
      {},
      false,
      10_100
    );

    expect(ranked).toEqual([]);
  });

  it('respects cooldown during auto mode but lets warmup force a fresh scan', () => {
    const settings = { ...DEFAULT_SANDBOX_TRADING_SETTINGS, autoFlipCooldownMs: 12_000 };
    const lastAutoFlipAtBySymbol = { BTCUSDT: 10_000 };
    const autoRanked = rankAutoFlipCandidates([opportunity()], settings, [], lastAutoFlipAtBySymbol, false, 10_100);
    const forcedRanked = rankAutoFlipCandidates([opportunity()], settings, [], lastAutoFlipAtBySymbol, true, 10_100);

    expect(autoRanked).toEqual([]);
    expect(forcedRanked.length).toBe(1);
  });

  it('uses forced warmup to bypass soft filters while keeping invalid markets out', () => {
    const softBlocked = opportunity({
      activityScore: 35,
      liquidityScore: 48,
      finalScore: 54,
      spreadPersistenceMs: 950
    });
    const invalidMarket = opportunity({
      symbol: 'ETHUSDT',
      binancePrice: 0,
      mexcPrice: 100,
      spreadPercent: 2,
      orderbookHealth: 'BAD',
      estimatedExecutionRisk: 'HIGH'
    });
    const normalRanked = rankAutoFlipCandidates(
      [softBlocked],
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      [],
      {},
      false,
      10_100
    );
    const forcedRanked = rankAutoFlipCandidates(
      [softBlocked, invalidMarket],
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      [],
      {},
      true,
      10_100
    );

    expect(normalRanked).toEqual([]);
    expect(forcedRanked.map((plan) => plan.opportunity.symbol)).toEqual(['BTCUSDT']);
  });

  it('forced exploration returns a risky paper candidate when prices and spread are valid', () => {
    const settings = {
      ...DEFAULT_SANDBOX_TRADING_SETTINGS,
      ...deriveProfitSeekingAutoFlipPatch(DEFAULT_SANDBOX_TRADING_SETTINGS, 10_000)
    };
    const risky = opportunity({
      spreadPercent: 0.1,
      finalScore: 5,
      activityScore: 10,
      liquidityScore: 10,
      orderbookHealth: 'BAD',
      estimatedExecutionRisk: 'HIGH',
      spreadPersistenceMs: 0
    });
    const ranked = rankAutoFlipCandidates([risky], settings, [], {}, true, 10_100);

    expect(ranked).toHaveLength(1);
    expect(ranked[0].opportunity.estimatedExecutionRisk).toBe('HIGH');
  });

  it('stops after the configured AutoFlip loss streak', () => {
    const guard = autoFlipProfitGuardState(
      [autoTrade(-2, 1), autoTrade(-3, 2), autoTrade(-1, 3)],
      DEFAULT_SANDBOX_TRADING_SETTINGS
    );

    expect(guard.allowed).toBe(false);
    expect(guard.lossStreak).toBe(3);
  });

  it('starts a fresh AutoFlip session so old losses do not block new paper trading', () => {
    const guard = autoFlipProfitGuardState(
      [autoTrade(-2, 1), autoTrade(-3, 2), autoTrade(-1, 3)],
      { ...DEFAULT_SANDBOX_TRADING_SETTINGS, autoFlipSessionStartedAt: 10 }
    );

    expect(guard.allowed).toBe(true);
    expect(guard.lossStreak).toBe(0);
    expect(guard.trades).toBe(0);
  });

  it('derives a profit-seeking AutoFlip patch for sandbox sessions', () => {
    const patch = deriveProfitSeekingAutoFlipPatch(
      {
        ...DEFAULT_SANDBOX_TRADING_SETTINGS,
        minFinalScore: 70,
        slippageBps: 8,
        autoFlipMinConfidence: 70,
        autoFlipMinLiquidityScore: 70,
        autoFlipStopAfterLossStreak: 2
      },
      50_000
    );

    expect(patch.autoFlipEnabled).toBe(true);
    expect(patch.autoFlipSessionStartedAt).toBe(50_000);
    expect(patch.rejectHighRisk).toBe(false);
    expect(patch.minFinalScore).toBe(0);
    expect(patch.slippageBps).toBe(2.5);
    expect(patch.autoFlipMinConfidence).toBe(25);
    expect(patch.autoFlipStopAfterLossStreak).toBe(4);
  });

  it('auto-tunes sandbox rules from live market conditions', () => {
    const tuned = deriveSandboxSettingsFromMarket(
      snapshot([
        opportunity({ symbol: 'BTCUSDT', spreadPercent: 2.1, activityScore: 86, liquidityScore: 82 }),
        opportunity({ symbol: 'XRPUSDT', spreadPercent: 1.8, activityScore: 78, liquidityScore: 76 }),
        opportunity({ symbol: 'SOLUSDT', spreadPercent: 1.5, activityScore: 81, liquidityScore: 74 }),
        opportunity({ symbol: 'ETHUSDT', spreadPercent: 1.4, activityScore: 75, liquidityScore: 70 })
      ]),
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      DEFAULT_SETTINGS
    );

    expect(tuned.summary.mode).toBe('AGGRESSIVE');
    expect(tuned.patch.autoFlipCooldownMs).toBeLessThan(DEFAULT_SANDBOX_TRADING_SETTINGS.autoFlipCooldownMs);
    expect(tuned.patch.autoFlipMinLiquidityScore).toBeGreaterThanOrEqual(45);
    expect(tuned.scannerPatch.minSpreadPercent).toBeGreaterThanOrEqual(0.35);
    expect(tuned.scannerPatch.scanIntervalMs).toBe(150);
  });

  it('trains AutoFlip into recovery mode after losing paper results', () => {
    const trained = trainAutoFlipFromPaperTrades(
      [
        autoTrade(1, 1),
        autoTrade(-4, 2),
        autoTrade(-5, 3),
        autoTrade(-3, 4),
        autoTrade(-2, 5),
        autoTrade(-1, 6)
      ],
      DEFAULT_SANDBOX_TRADING_SETTINGS
    );

    expect(trained.summary.profile).toBe('RECOVERY');
    expect(trained.patch.autoFlipEnabled).toBe(true);
    expect(trained.patch.defaultNotionalUsdt).toBeLessThan(DEFAULT_SANDBOX_TRADING_SETTINGS.defaultNotionalUsdt);
    expect(trained.patch.autoFlipMinNetEdgePercent).toBeGreaterThan(DEFAULT_SANDBOX_TRADING_SETTINGS.autoFlipMinNetEdgePercent);
    expect(trained.patch.autoFlipStopAfterLossStreak).toBe(2);
  });

  it('trains AutoFlip into growth mode and ranks hot symbols', () => {
    const trained = trainAutoFlipFromPaperTrades(
      [
        autoTrade(2.2, 1, { symbol: 'SOLUSDT' }),
        autoTrade(2.4, 2, { symbol: 'SOLUSDT' }),
        autoTrade(1.9, 3, { symbol: 'SOLUSDT' }),
        autoTrade(2.1, 4, { symbol: 'SOLUSDT' }),
        autoTrade(2.6, 5, { symbol: 'SOLUSDT' }),
        autoTrade(1.7, 6, { symbol: 'ETHUSDT' }),
        autoTrade(2.3, 7, { symbol: 'ETHUSDT' }),
        autoTrade(2.5, 8, { symbol: 'ETHUSDT' }),
        autoTrade(1.8, 9, { symbol: 'ETHUSDT' }),
        autoTrade(2.7, 10, { symbol: 'ETHUSDT' })
      ],
      DEFAULT_SANDBOX_TRADING_SETTINGS
    );

    expect(trained.summary.profile).toBe('GROWTH');
    expect(trained.patch.defaultNotionalUsdt).toBeGreaterThan(DEFAULT_SANDBOX_TRADING_SETTINGS.defaultNotionalUsdt);
    expect(trained.patch.autoFlipCooldownMs).toBeLessThan(DEFAULT_SANDBOX_TRADING_SETTINGS.autoFlipCooldownMs);
    expect(trained.symbols[0].mode).toBe('HOT');
  });

  it('cools repeatedly losing symbols out of automatic ranking', () => {
    const trades = [
      autoTrade(-2, 1),
      autoTrade(-1.5, 2),
      autoTrade(-1.2, 3),
      autoTrade(0.1, 4)
    ];
    const ranked = rankAutoFlipCandidates(
      [opportunity({ symbol: 'BTCUSDT' })],
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      trades,
      {},
      false,
      10_100
    );

    expect(ranked).toEqual([]);
  });

  it('builds AutoFlip candidates from live market rows when scanner filters hide opportunities', () => {
    const hiddenOpportunity = opportunity({ spreadPercent: 0.72, finalScore: 70 });
    const marketOnlySnapshot = {
      ...snapshot([hiddenOpportunity]),
      opportunities: []
    };
    const candidates = selectAutoFlipOpportunities(marketOnlySnapshot, DEFAULT_SANDBOX_TRADING_SETTINGS, 10_200);
    const ranked = rankAutoFlipCandidates(
      candidates,
      DEFAULT_SANDBOX_TRADING_SETTINGS,
      [],
      {},
      false,
      10_300
    );

    expect(candidates[0].id).toContain('MARKET');
    expect(ranked.length).toBe(1);
  });

  it('keeps AutoFlip warmup active until a filled or partial paper trade is created', () => {
    expect(hasExecutableAutoFlipTrade([])).toBe(false);
    expect(hasExecutableAutoFlipTrade([autoTrade(0, 10, { status: 'REJECTED' })])).toBe(false);
    expect(hasExecutableAutoFlipTrade([autoTrade(0, 10, { status: 'PARTIAL' })])).toBe(true);
  });

  it('creates an AutoFlip paper trade from market-only candidates during warmup', async () => {
    const now = Date.now();
    const settings = {
      ...DEFAULT_SANDBOX_TRADING_SETTINGS,
      ...deriveProfitSeekingAutoFlipPatch(DEFAULT_SANDBOX_TRADING_SETTINGS, now)
    };
    useSandboxTradingStore.setState({
      initialized: true,
      settings,
      trades: [],
      positions: [],
      summary: calculateSandboxSummary([], settings.startingBalanceUsdt, []),
      lastAutoFlipAtBySymbol: {}
    });
    const marketOnlySnapshot = {
      ...snapshot([opportunity({ spreadPercent: 0.52, finalScore: 36, updatedAt: now })]),
      opportunities: [],
      updatedAt: now,
      status: {
        ...snapshot([]).status,
        lastUpdateAt: now
      }
    };
    const candidates = selectAutoFlipOpportunities(marketOnlySnapshot, settings, now);
    const trades = await useSandboxTradingStore.getState().runAutoFlip(candidates, 'MOCK', true);

    expect(trades.length).toBeGreaterThan(0);
    expect(trades[0].trigger).toBe('AUTO_FLIP');
    expect(trades[0].status).not.toBe('REJECTED');
  });

  it('applies exploratory AutoFlip settings when enabled from settings', async () => {
    useSandboxTradingStore.setState({
      initialized: true,
      settings: DEFAULT_SANDBOX_TRADING_SETTINGS,
      trades: [],
      positions: [],
      summary: calculateSandboxSummary([], DEFAULT_SANDBOX_TRADING_SETTINGS.startingBalanceUsdt, []),
      lastAutoFlipAtBySymbol: {}
    });

    await useSandboxTradingStore.getState().updateSettings({ autoFlipEnabled: true });

    const settings = useSandboxTradingStore.getState().settings;
    expect(settings.autoFlipEnabled).toBe(true);
    expect(settings.rejectHighRisk).toBe(false);
    expect(settings.autoFlipMinConfidence).toBe(25);
    expect(settings.autoFlipSessionStartedAt).toBeGreaterThan(0);
  });
});
