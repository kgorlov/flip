import type { OrderbookSnapshot } from '../core/types/market';
import type { Opportunity, OpportunityDetails } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { clamp, safeDiv } from '../core/utils/math';
import type { MarketDatasetRecord, MlFeatures } from './modelTypes';

const riskScoreFor = (risk: Opportunity['estimatedExecutionRisk']): number =>
  risk === 'HIGH' ? 90 : risk === 'MEDIUM' ? 55 : 20;

const volatilityRegimeFor = (level: Opportunity['volatilityScore']): number => {
  if (level === 'EXTREME') return 100;
  if (level === 'HIGH') return 75;
  if (level === 'MEDIUM') return 45;
  return 15;
};

const bidAskSpreadPercent = (book?: OrderbookSnapshot): number => {
  const bid = book?.bids[0]?.price ?? 0;
  const ask = book?.asks[0]?.price ?? 0;
  if (bid <= 0 || ask <= 0) return 100;
  return ((ask - bid) / Math.min(bid, ask)) * 100;
};

const orderbookImbalance = (book?: OrderbookSnapshot): number => {
  if (!book) return 0;
  const bids = book.bids.slice(0, 10).reduce((sum, level) => sum + level.price * level.quantity, 0);
  const asks = book.asks.slice(0, 10).reduce((sum, level) => sum + level.price * level.quantity, 0);
  return clamp(safeDiv(bids - asks, bids + asks) * 100, -100, 100);
};

const depthUsd = (book?: OrderbookSnapshot): number => {
  if (!book) return 0;
  return [...book.bids.slice(0, 10), ...book.asks.slice(0, 10)]
    .reduce((sum, level) => sum + level.price * level.quantity, 0);
};

const priceVelocity = (
  details: OpportunityDetails | undefined,
  currentPrice: number,
  windowMs: number,
  timestamp: number
): number => {
  const point = [...(details?.spreadHistory ?? [])]
    .reverse()
    .find((item) => timestamp - item.time >= windowMs);
  if (!point) return 0;
  const previousPrice = (point.binancePrice + point.mexcPrice) / 2;
  return safeDiv(currentPrice - previousPrice, previousPrice) * 100;
};

const volatilityWindow = (
  details: OpportunityDetails | undefined,
  windowMs: number,
  timestamp: number
): number => {
  const points = (details?.spreadHistory ?? []).filter((point) => timestamp - point.time <= windowMs);
  if (points.length < 2) return 0;
  const spreads = points.map((point) => point.spread);
  return Math.max(...spreads) - Math.min(...spreads);
};

const spreadAcceleration = (details: OpportunityDetails | undefined): number => {
  const points = details?.spreadHistory ?? [];
  if (points.length < 3) return 0;
  const [beforePrevious, previous, latest] = points.slice(-3);
  const previousDt = Math.max(1, previous.time - beforePrevious.time) / 1000;
  const latestDt = Math.max(1, latest.time - previous.time) / 1000;
  const previousVelocity = (previous.spread - beforePrevious.spread) / previousDt;
  const latestVelocity = (latest.spread - previous.spread) / latestDt;
  return latestVelocity - previousVelocity;
};

const exchangeReturn = (
  details: OpportunityDetails | undefined,
  exchange: 'binance' | 'mexc',
  steps: number,
  currentPrice: number
): number => {
  const points = details?.spreadHistory ?? [];
  if (points.length <= steps) return 0;
  const previous = points[points.length - 1 - steps];
  const previousPrice = exchange === 'binance' ? previous.binancePrice : previous.mexcPrice;
  return safeDiv(currentPrice - previousPrice, previousPrice) * 100;
};

const leadLagFromPrices = (
  binancePrice: number,
  mexcPrice: number
): Pick<MarketDatasetRecord, 'leadLagSignal' | 'lagSpreadSigned' | 'lagSpreadAbs'> => {
  const lagSpreadSigned = safeDiv(binancePrice - mexcPrice, mexcPrice) * 100;
  return {
    leadLagSignal: lagSpreadSigned >= 0 ? 1 : -1,
    lagSpreadSigned,
    lagSpreadAbs: Math.abs(lagSpreadSigned)
  };
};

export const findOpportunityContext = (
  snapshot: ScannerSnapshot,
  opportunity: Opportunity
): { details?: OpportunityDetails; binanceOrderbook?: OrderbookSnapshot; mexcOrderbook?: OrderbookSnapshot } => {
  const details = snapshot.details.find((item) => item.id === opportunity.id || item.symbol === opportunity.symbol);
  const market = snapshot.markets.find((item) => item.symbol === opportunity.symbol);
  return {
    details,
    binanceOrderbook: details?.orderbooks.binance ?? market?.orderbooks?.binance,
    mexcOrderbook: details?.orderbooks.mexc ?? market?.orderbooks?.mexc
  };
};

export const extractDatasetRecord = (
  opportunity: Opportunity,
  snapshot: ScannerSnapshot,
  timestamp = Date.now()
): MarketDatasetRecord => {
  const context = findOpportunityContext(snapshot, opportunity);
  const midPrice = (opportunity.binancePrice + opportunity.mexcPrice) / 2;
  const binanceDepthUsd = depthUsd(context.binanceOrderbook);
  const mexcDepthUsd = depthUsd(context.mexcOrderbook);
  const binanceImbalance = orderbookImbalance(context.binanceOrderbook);
  const mexcImbalance = orderbookImbalance(context.mexcOrderbook);
  const tradesPerSecond = opportunity.tradesPerMinute / 60;
  const riskScore = riskScoreFor(opportunity.estimatedExecutionRisk);
  const latencyBinanceMs = Math.max(0, timestamp - (context.binanceOrderbook?.updatedAt ?? opportunity.updatedAt));
  const latencyMexcMs = Math.max(0, timestamp - (context.mexcOrderbook?.updatedAt ?? opportunity.updatedAt));
  const leadLag = leadLagFromPrices(opportunity.binancePrice, opportunity.mexcPrice);
  const binanceReturn1 = exchangeReturn(context.details, 'binance', 1, opportunity.binancePrice);
  const binanceReturn3 = exchangeReturn(context.details, 'binance', 3, opportunity.binancePrice);
  const binanceReturn5 = exchangeReturn(context.details, 'binance', 5, opportunity.binancePrice);
  const mexcReturn1 = exchangeReturn(context.details, 'mexc', 1, opportunity.mexcPrice);
  const mexcReturn3 = exchangeReturn(context.details, 'mexc', 3, opportunity.mexcPrice);
  const mexcReturn5 = exchangeReturn(context.details, 'mexc', 5, opportunity.mexcPrice);
  const lagSpreadVelocity = opportunity.spreadVelocity * leadLag.leadLagSignal;
  const lagSpreadAcceleration = spreadAcceleration(context.details) * leadLag.leadLagSignal;
  const leadStrength = clamp(
    Math.abs(binanceReturn1) * 28 +
      Math.abs(binanceReturn3) * 18 +
      Math.max(0, Math.abs(binanceReturn3) - Math.abs(mexcReturn3)) * 25 +
      leadLag.lagSpreadAbs * 12,
    0,
    100
  );

  return {
    timestamp,
    symbol: opportunity.symbol,
    binancePrice: opportunity.binancePrice,
    mexcPrice: opportunity.mexcPrice,
    spreadPercent: opportunity.spreadPercent,
    spreadVelocity: opportunity.spreadVelocity,
    spreadAcceleration: spreadAcceleration(context.details),
    spreadPersistenceMs: opportunity.spreadPersistenceMs,
    binanceBidAskSpread: bidAskSpreadPercent(context.binanceOrderbook),
    mexcBidAskSpread: bidAskSpreadPercent(context.mexcOrderbook),
    binanceOrderbookImbalance: binanceImbalance,
    mexcOrderbookImbalance: mexcImbalance,
    binanceDepthUsd,
    mexcDepthUsd,
    binanceTradesPerSecond: tradesPerSecond * clamp(0.5 + binanceImbalance / 200, 0.1, 0.9),
    mexcTradesPerSecond: tradesPerSecond * clamp(0.5 + mexcImbalance / 200, 0.1, 0.9),
    binanceVolumeAcceleration: opportunity.activityScore * clamp(Math.abs(binanceImbalance) / 100, 0.05, 1),
    mexcVolumeAcceleration: opportunity.activityScore * clamp(Math.abs(mexcImbalance) / 100, 0.05, 1),
    priceVelocity1s: priceVelocity(context.details, midPrice, 1000, timestamp),
    priceVelocity5s: priceVelocity(context.details, midPrice, 5000, timestamp),
    volatility1m: volatilityWindow(context.details, 60_000, timestamp) || volatilityRegimeFor(opportunity.volatilityScore) / 100,
    volatility5m: volatilityWindow(context.details, 300_000, timestamp),
    volatility15m: volatilityWindow(context.details, 900_000, timestamp),
    liquidityScore: opportunity.liquidityScore,
    activityScore: opportunity.activityScore,
    momentumStrength: opportunity.momentumStrength,
    riskScore,
    latencyBinanceMs,
    latencyMexcMs,
    finalRuleScore: opportunity.finalScore,
    leadLagSignal: leadLag.leadLagSignal,
    binanceReturn1,
    binanceReturn3,
    binanceReturn5,
    mexcReturn1,
    mexcReturn3,
    mexcReturn5,
    lagSpreadSigned: leadLag.lagSpreadSigned,
    lagSpreadAbs: leadLag.lagSpreadAbs,
    lagSpreadVelocity,
    lagSpreadAcceleration,
    leadStrength,
    mexcCatchupVelocity: mexcReturn1 * leadLag.leadLagSignal - binanceReturn1 * leadLag.leadLagSignal,
    volumeRatio: safeDiv(binanceDepthUsd, Math.max(1, mexcDepthUsd)),
    tradeCountRatio: safeDiv(
      tradesPerSecond * clamp(0.5 + binanceImbalance / 200, 0.1, 0.9),
      Math.max(1e-9, tradesPerSecond * clamp(0.5 + mexcImbalance / 200, 0.1, 0.9))
    ),
    volatilityDiff: volatilityWindow(context.details, 60_000, timestamp) - volatilityWindow(context.details, 300_000, timestamp),
    catchupTargetPercent: leadLag.lagSpreadAbs * 0.55,
    stopMovePercent: leadLag.lagSpreadAbs * 0.45
  };
};

export const extractFeaturesFromRecord = (record: MarketDatasetRecord): MlFeatures => ({
  spreadPercent: record.spreadPercent,
  spreadVelocity: record.spreadVelocity,
  spreadAcceleration: record.spreadAcceleration,
  spreadPersistenceMs: record.spreadPersistenceMs,
  orderbookImbalanceDiff: record.binanceOrderbookImbalance - record.mexcOrderbookImbalance,
  depthDiffUsd: record.binanceDepthUsd - record.mexcDepthUsd,
  bidAskSpreadDiff: record.binanceBidAskSpread - record.mexcBidAskSpread,
  tradesPerSecondDiff: record.binanceTradesPerSecond - record.mexcTradesPerSecond,
  volumeAccelerationDiff: record.binanceVolumeAcceleration - record.mexcVolumeAcceleration,
  volatilityRegime: Math.max(record.volatility1m, record.volatility5m, record.volatility15m),
  momentumStrength: record.momentumStrength,
  liquidityScore: record.liquidityScore,
  activityScore: record.activityScore,
  riskScore: record.riskScore,
  latencyDiffMs: record.latencyBinanceMs - record.latencyMexcMs,
  finalRuleScore: record.finalRuleScore,
  leadLagSignal: record.leadLagSignal,
  binanceReturn1: record.binanceReturn1,
  binanceReturn3: record.binanceReturn3,
  binanceReturn5: record.binanceReturn5,
  mexcReturn1: record.mexcReturn1,
  mexcReturn3: record.mexcReturn3,
  mexcReturn5: record.mexcReturn5,
  lagSpreadSigned: record.lagSpreadSigned,
  lagSpreadAbs: record.lagSpreadAbs,
  lagSpreadVelocity: record.lagSpreadVelocity,
  lagSpreadAcceleration: record.lagSpreadAcceleration,
  leadStrength: record.leadStrength,
  mexcCatchupVelocity: record.mexcCatchupVelocity,
  volumeRatio: record.volumeRatio,
  tradeCountRatio: record.tradeCountRatio,
  volatilityDiff: record.volatilityDiff,
  catchupTargetPercent: record.catchupTargetPercent,
  stopMovePercent: record.stopMovePercent
});

export const extractFeatures = (
  opportunity: Opportunity,
  snapshot: ScannerSnapshot,
  timestamp = Date.now()
): MlFeatures => extractFeaturesFromRecord(extractDatasetRecord(opportunity, snapshot, timestamp));
