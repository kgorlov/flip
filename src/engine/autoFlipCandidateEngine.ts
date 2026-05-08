import type { MarketRow } from '../core/types/market';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import type { SpreadDirection } from '../core/types/spread';
import type { SandboxTradingSettings } from '../core/types/sandboxTrading';
import { clamp, safeDiv } from '../core/utils/math';

const directionForMarket = (market: MarketRow): SpreadDirection =>
  market.binancePrice <= market.mexcPrice ? 'BUY_BINANCE_SELL_MEXC' : 'BUY_MEXC_SELL_BINANCE';

const volatilityForMarket = (market: MarketRow): Opportunity['volatilityScore'] => {
  if (market.spreadPercent >= 2) return 'EXTREME';
  if (market.spreadPercent >= 1) return 'HIGH';
  if (market.spreadPercent >= 0.35) return 'MEDIUM';
  return 'LOW';
};

const riskForMarket = (market: MarketRow): Opportunity['estimatedExecutionRisk'] => {
  if (market.liquidityScore < 35 || market.activityScore < 25 || market.spreadPercent >= 4) return 'HIGH';
  if (market.liquidityScore < 55 || market.activityScore < 45 || market.spreadPercent >= 2.4) return 'MEDIUM';
  return 'LOW';
};

const orderbookHealthForMarket = (market: MarketRow): Opportunity['orderbookHealth'] => {
  if (market.liquidityScore < 35) return 'BAD';
  if (market.liquidityScore < 62) return 'NORMAL';
  return 'GOOD';
};

const spreadVelocityForMarket = (market: MarketRow): number => {
  const history = market.history ?? [];
  if (history.length < 2) return 0;
  const previous = history[history.length - 2];
  const latest = history[history.length - 1];
  return safeDiv(latest.spreadPercent - previous.spreadPercent, Math.max(1, latest.time - previous.time)) * 1000;
};

const spreadPersistenceForMarket = (market: MarketRow, settings: SandboxTradingSettings): number => {
  const history = market.history ?? [];
  if (history.length < 2) return settings.autoFlipMinPersistenceMs + 100;
  const minUsefulSpread = Math.max(0.08, settings.autoFlipMinNetEdgePercent);
  const newest = history[history.length - 1];
  const firstFailFromEnd = [...history].reverse().find((point) => point.spreadPercent < minUsefulSpread);
  const startTime = firstFailFromEnd ? firstFailFromEnd.time : history[0].time;
  return Math.max(0, newest.time - startTime);
};

export const buildAutoFlipMarketCandidate = (
  market: MarketRow,
  settings: SandboxTradingSettings,
  now = Date.now()
): Opportunity | null => {
  if (market.binancePrice <= 0 || market.mexcPrice <= 0 || market.spreadPercent <= 0) return null;

  const direction = directionForMarket(market);
  const risk = riskForMarket(market);
  const spreadVelocity = spreadVelocityForMarket(market);
  const spreadPersistenceMs = spreadPersistenceForMarket(market, settings);
  const momentumStrength = clamp(
    Math.abs(spreadVelocity) * 18 +
      market.activityScore * 0.42 +
      market.liquidityScore * 0.18 +
      clamp(spreadPersistenceMs / 50, 0, 20),
    0,
    100
  );
  const finalScore = clamp(
    clamp(market.spreadPercent / 1.2, 0, 1) * 34 +
      market.activityScore * 0.22 +
      market.liquidityScore * 0.22 +
      momentumStrength * 0.14 +
      clamp(spreadPersistenceMs / 2500, 0, 1) * 12 -
      (risk === 'HIGH' ? 30 : risk === 'MEDIUM' ? 12 : 0),
    0,
    100
  );

  return {
    id: `${market.symbol}-${direction}-MARKET`,
    symbol: market.symbol,
    binancePrice: market.binancePrice,
    mexcPrice: market.mexcPrice,
    spreadPercent: market.spreadPercent,
    spreadVelocity,
    spreadPersistenceMs,
    volatilityScore: volatilityForMarket(market),
    activityScore: market.activityScore,
    liquidityScore: market.liquidityScore,
    orderbookHealth: orderbookHealthForMarket(market),
    momentumStrength,
    direction,
    estimatedExecutionRisk: risk,
    volume24h: market.volume24h,
    tradesPerMinute: market.tradesPerMinute,
    finalScore,
    updatedAt: market.updatedAt || now
  };
};

export const selectAutoFlipOpportunities = (
  snapshot: ScannerSnapshot,
  settings: SandboxTradingSettings,
  now = Date.now()
): Opportunity[] => {
  const bySymbolDirection = new Set(snapshot.opportunities.map((item) => `${item.symbol}:${item.direction}`));
  const marketCandidates = snapshot.markets
    .map((market) => buildAutoFlipMarketCandidate(market, settings, now))
    .filter(Boolean)
    .filter((candidate) => !bySymbolDirection.has(`${candidate.symbol}:${candidate.direction}`)) as Opportunity[];

  return [...snapshot.opportunities, ...marketCandidates];
};
