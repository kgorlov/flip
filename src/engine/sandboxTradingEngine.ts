import type { Opportunity } from '../core/types/opportunity';
import {
  type SandboxManualOrderInput,
  type SandboxManualPosition,
  type SandboxExchange,
  type SandboxPortfolioSummary,
  type SandboxTrade,
  type SandboxLeadLagSide,
  type SandboxTradeTrigger,
  type SandboxTradingSettings
} from '../core/types/sandboxTrading';
import { clamp, safeDiv } from '../core/utils/math';
import { analyzeExitStrategy } from './exitStrategyEngine';

const riskSlippageBps: Record<Opportunity['estimatedExecutionRisk'], number> = {
  LOW: 0,
  MEDIUM: 2.5,
  HIGH: 8
};

const riskFillRatio: Record<Opportunity['estimatedExecutionRisk'], number> = {
  LOW: 1,
  MEDIUM: 0.82,
  HIGH: 0.46
};

const exchangesForDirection = (
  direction: Opportunity['direction']
): { buyExchange: SandboxExchange; sellExchange: SandboxExchange } =>
  direction === 'BUY_BINANCE_SELL_MEXC'
    ? { buyExchange: 'binance', sellExchange: 'mexc' }
    : { buyExchange: 'mexc', sellExchange: 'binance' };

const priceForExchange = (opportunity: Opportunity, exchange: SandboxExchange): number =>
  exchange === 'binance' ? opportunity.binancePrice : opportunity.mexcPrice;

const mexcLeadLagSideFor = (opportunity: Opportunity): SandboxLeadLagSide =>
  opportunity.binancePrice >= opportunity.mexcPrice ? 'MEXC_LONG' : 'MEXC_SHORT';

const sideMultiplier = (side: SandboxManualPosition['side']): 1 | -1 => (side === 'LONG' ? 1 : -1);

const takeProfitPriceFor = (entryPrice: number, side: SandboxManualPosition['side'], takeProfitPercent: number): number =>
  side === 'LONG' ? entryPrice * (1 + takeProfitPercent / 100) : entryPrice * (1 - takeProfitPercent / 100);

const stopLossPriceFor = (entryPrice: number, side: SandboxManualPosition['side'], stopLossPercent: number): number =>
  side === 'LONG' ? entryPrice * (1 - stopLossPercent / 100) : entryPrice * (1 + stopLossPercent / 100);

const manualFeeUsdt = (positionNotionalUsdt: number, settings: SandboxTradingSettings): number =>
  settings.manualFeesEnabled ? positionNotionalUsdt * (settings.feeBps / 10_000) : 0;

const cleanZero = (value: number): number => (Object.is(value, -0) ? 0 : value);

const markManualPosition = (
  position: SandboxManualPosition,
  currentPrice: number,
  settings: SandboxTradingSettings,
  now = Date.now(),
  closing = false
): SandboxManualPosition => {
  const grossPnlUsdt = cleanZero((currentPrice - position.entryPrice) * position.baseQuantity * sideMultiplier(position.side));
  const exitFeeUsdt = closing ? manualFeeUsdt(position.positionNotionalUsdt, settings) : 0;
  const netPnlUsdt = cleanZero(grossPnlUsdt - position.entryFeeUsdt - exitFeeUsdt);
  return {
    ...position,
    currentPrice,
    exitFeeUsdt,
    grossPnlUsdt,
    netPnlUsdt,
    returnOnMarginPercent: safeDiv(netPnlUsdt, position.marginUsdt) * 100,
    updatedAt: now,
    status: closing ? 'CLOSED' : position.status,
    closedAt: closing ? now : position.closedAt
  };
};

const rejectTrade = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings,
  sourceMode: 'LIVE' | 'MOCK',
  trigger: SandboxTradeTrigger,
  now: number,
  reason: string,
  requestedNotionalOverrideUsdt?: number
): SandboxTrade => {
  const { buyExchange, sellExchange } = exchangesForDirection(opportunity.direction);
  const exitStrategy = analyzeExitStrategy(opportunity, settings);
  const requestedNotionalUsdt = clamp(
    requestedNotionalOverrideUsdt ?? settings.defaultNotionalUsdt,
    0,
    settings.maxNotionalUsdt
  );
  return {
    id: crypto.randomUUID(),
    opportunityId: opportunity.id,
    symbol: opportunity.symbol,
    direction: opportunity.direction,
    status: 'REJECTED',
    requestedNotionalUsdt,
    filledNotionalUsdt: 0,
    filledBaseQuantity: 0,
    buyExchange,
    sellExchange,
    buyPrice: priceForExchange(opportunity, buyExchange),
    sellPrice: priceForExchange(opportunity, sellExchange),
    entrySpreadPercent: opportunity.spreadPercent,
    finalScore: opportunity.finalScore,
    risk: opportunity.estimatedExecutionRisk,
    feeBps: settings.feeBps,
    slippageBps: settings.slippageBps,
    feesUsdt: 0,
    estimatedSlippageUsdt: 0,
    grossPnlUsdt: 0,
    netPnlUsdt: 0,
    returnPercent: 0,
    fillRatio: 0,
    trigger,
    takeProfitSpreadPercent: exitStrategy.takeProfitSpreadPercent,
    stopLossSpreadPercent: exitStrategy.stopLossSpreadPercent,
    takeProfitNetUsdt: exitStrategy.takeProfitNetUsdt,
    stopLossNetUsdt: exitStrategy.stopLossNetUsdt,
    riskReward: exitStrategy.riskReward,
    exitConfidence: exitStrategy.confidence,
    rejectReason: reason,
    sourceMode,
    createdAt: now
  };
};

export const simulateSandboxTrade = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings,
  sourceMode: 'LIVE' | 'MOCK',
  trigger: SandboxTradeTrigger = 'MANUAL',
  now = Date.now(),
  requestedNotionalOverrideUsdt?: number
): SandboxTrade => {
  if (settings.rejectHighRisk && opportunity.estimatedExecutionRisk === 'HIGH') {
    return rejectTrade(opportunity, settings, sourceMode, trigger, now, 'High execution risk rejected by sandbox rules', requestedNotionalOverrideUsdt);
  }

  if (opportunity.finalScore < settings.minFinalScore) {
    return rejectTrade(opportunity, settings, sourceMode, trigger, now, 'Final score below sandbox minimum', requestedNotionalOverrideUsdt);
  }

  const requestedNotionalUsdt = clamp(
    requestedNotionalOverrideUsdt ?? settings.defaultNotionalUsdt,
    0,
    settings.maxNotionalUsdt
  );
  if (requestedNotionalUsdt <= 0) {
    return rejectTrade(opportunity, settings, sourceMode, trigger, now, 'Requested notional is zero', requestedNotionalOverrideUsdt);
  }

  const { buyExchange, sellExchange } = exchangesForDirection(opportunity.direction);
  const rawBuyPrice = priceForExchange(opportunity, buyExchange);
  const rawSellPrice = priceForExchange(opportunity, sellExchange);
  const liquidityFillRatio = clamp(opportunity.liquidityScore / 70, 0.18, 1);
  const fillRatio = clamp(Math.min(liquidityFillRatio, riskFillRatio[opportunity.estimatedExecutionRisk]), 0, 1);
  const filledNotionalUsdt = requestedNotionalUsdt * fillRatio;
  const totalSlippageBps =
    settings.slippageBps +
    riskSlippageBps[opportunity.estimatedExecutionRisk] +
    Math.max(0, 55 - opportunity.liquidityScore) * 0.18;
  const slippageRate = totalSlippageBps / 10_000;
  const effectiveFeeBps = opportunity.feeLeverage?.effectiveTakerFeeBps ?? settings.feeBps * 2;
  const buyPrice = rawBuyPrice * (1 + slippageRate);
  const sellPrice = rawSellPrice * (1 - slippageRate);
  const filledBaseQuantity = safeDiv(filledNotionalUsdt, buyPrice);
  const sellProceedsUsdt = filledBaseQuantity * sellPrice;
  const feesUsdt = filledNotionalUsdt * (effectiveFeeBps / 10_000);
  const grossPnlUsdt = sellProceedsUsdt - filledNotionalUsdt;
  const netPnlUsdt = grossPnlUsdt - feesUsdt;
  const estimatedSlippageUsdt = requestedNotionalUsdt * (totalSlippageBps / 10_000) * 2;
  const exitStrategy = analyzeExitStrategy(opportunity, settings);

  return {
    id: crypto.randomUUID(),
    opportunityId: opportunity.id,
    symbol: opportunity.symbol,
    direction: opportunity.direction,
    status: fillRatio >= 0.999 ? 'FILLED' : 'PARTIAL',
    requestedNotionalUsdt,
    filledNotionalUsdt,
    filledBaseQuantity,
    buyExchange,
    sellExchange,
    buyPrice,
    sellPrice,
    entrySpreadPercent: opportunity.spreadPercent,
    finalScore: opportunity.finalScore,
    risk: opportunity.estimatedExecutionRisk,
    feeBps: effectiveFeeBps,
    slippageBps: totalSlippageBps,
    feesUsdt,
    estimatedSlippageUsdt,
    grossPnlUsdt,
    netPnlUsdt,
    returnPercent: safeDiv(netPnlUsdt, filledNotionalUsdt) * 100,
    fillRatio,
    trigger,
    takeProfitSpreadPercent: exitStrategy.takeProfitSpreadPercent,
    stopLossSpreadPercent: exitStrategy.stopLossSpreadPercent,
    takeProfitNetUsdt: exitStrategy.takeProfitNetUsdt,
    stopLossNetUsdt: exitStrategy.stopLossNetUsdt,
    riskReward: exitStrategy.riskReward,
    exitConfidence: exitStrategy.confidence,
    sourceMode,
    createdAt: now
  };
};

export const simulateMexcLeadLagTrade = (
  opportunity: Opportunity,
  settings: SandboxTradingSettings,
  sourceMode: 'LIVE' | 'MOCK',
  now = Date.now(),
  requestedNotionalOverrideUsdt?: number
): SandboxTrade => {
  if (opportunity.binancePrice <= 0 || opportunity.mexcPrice <= 0 || opportunity.spreadPercent <= 0) {
    return rejectTrade(opportunity, settings, sourceMode, 'AUTO_FLIP', now, 'Invalid MEXC lead-lag quote', requestedNotionalOverrideUsdt);
  }

  const requestedNotionalUsdt = clamp(
    requestedNotionalOverrideUsdt ?? settings.defaultNotionalUsdt,
    0,
    settings.maxNotionalUsdt
  );
  if (requestedNotionalUsdt <= 0) {
    return rejectTrade(opportunity, settings, sourceMode, 'AUTO_FLIP', now, 'Requested notional is zero', requestedNotionalOverrideUsdt);
  }

  const side = mexcLeadLagSideFor(opportunity);
  const directionSign = side === 'MEXC_LONG' ? 1 : -1;
  const rawEntryPrice = opportunity.mexcPrice;
  const referenceBinancePrice = opportunity.binancePrice;
  const rawGap = referenceBinancePrice - rawEntryPrice;
  const targetGapCapture = Math.abs(rawGap) * clamp(settings.autoFlipMexcCatchupRatio, 0.1, 1);
  const stopGapMove = Math.abs(rawGap) * clamp(settings.autoFlipMexcStopRatio, 0.05, 1);
  const targetMexcPrice = rawEntryPrice + directionSign * targetGapCapture;
  const stopMexcPrice = rawEntryPrice - directionSign * stopGapMove;
  const liquidityFillRatio = clamp(opportunity.liquidityScore / 70, 0.18, 1);
  const fillRatio = clamp(Math.min(liquidityFillRatio, riskFillRatio[opportunity.estimatedExecutionRisk]), 0, 1);
  const filledNotionalUsdt = requestedNotionalUsdt * fillRatio;
  const totalSlippageBps =
    settings.slippageBps +
    riskSlippageBps[opportunity.estimatedExecutionRisk] +
    Math.max(0, 55 - opportunity.liquidityScore) * 0.18;
  const slippageRate = totalSlippageBps / 10_000;
  const entryMexcPrice = rawEntryPrice * (1 + directionSign * slippageRate);
  const filledBaseQuantity = safeDiv(filledNotionalUsdt, entryMexcPrice);
  const exitMexcPrice = targetMexcPrice * (1 - directionSign * slippageRate);
  const grossPnlUsdt = cleanZero((exitMexcPrice - entryMexcPrice) * filledBaseQuantity * directionSign);
  const effectiveFeeBps = opportunity.feeLeverage?.zeroFeeExchanges.includes('mexc')
    ? 0
    : opportunity.feeLeverage?.effectiveTakerFeeBps ?? settings.feeBps * 2;
  const feesUsdt = filledNotionalUsdt * (effectiveFeeBps / 10_000);
  const netPnlUsdt = grossPnlUsdt - feesUsdt;
  const estimatedSlippageUsdt = requestedNotionalUsdt * (totalSlippageBps / 10_000) * 2;
  const exitStrategy = analyzeExitStrategy(opportunity, settings);
  const expectedCatchupPercent = safeDiv(targetGapCapture, rawEntryPrice) * 100;

  return {
    id: crypto.randomUUID(),
    opportunityId: opportunity.id,
    symbol: opportunity.symbol,
    direction: opportunity.direction,
    status: fillRatio >= 0.999 ? 'FILLED' : 'PARTIAL',
    requestedNotionalUsdt,
    filledNotionalUsdt,
    filledBaseQuantity,
    buyExchange: 'mexc',
    sellExchange: 'mexc',
    buyPrice: side === 'MEXC_LONG' ? entryMexcPrice : exitMexcPrice,
    sellPrice: side === 'MEXC_LONG' ? exitMexcPrice : entryMexcPrice,
    entrySpreadPercent: opportunity.spreadPercent,
    finalScore: opportunity.finalScore,
    risk: opportunity.estimatedExecutionRisk,
    feeBps: effectiveFeeBps,
    slippageBps: totalSlippageBps,
    feesUsdt,
    estimatedSlippageUsdt,
    grossPnlUsdt,
    netPnlUsdt,
    returnPercent: safeDiv(netPnlUsdt, filledNotionalUsdt) * 100,
    fillRatio,
    trigger: 'AUTO_FLIP',
    takeProfitSpreadPercent: exitStrategy.takeProfitSpreadPercent,
    stopLossSpreadPercent: exitStrategy.stopLossSpreadPercent,
    takeProfitNetUsdt: exitStrategy.takeProfitNetUsdt,
    stopLossNetUsdt: exitStrategy.stopLossNetUsdt,
    riskReward: exitStrategy.riskReward,
    exitConfidence: exitStrategy.confidence,
    sourceMode,
    createdAt: now,
    executionMode: 'MEXC_LEAD_LAG',
    leadLagSide: side,
    tradeExchange: 'mexc',
    referenceExchange: 'binance',
    entryMexcPrice,
    referenceBinancePrice,
    targetMexcPrice,
    stopMexcPrice,
    expectedCatchupPercent
  };
};

export const openManualSandboxPosition = (
  input: SandboxManualOrderInput,
  settings: SandboxTradingSettings,
  now = Date.now()
): SandboxManualPosition => {
  const entryPrice = Math.max(0.000001, input.markPrice);
  const marginUsdt = clamp(input.marginUsdt, 0, settings.maxNotionalUsdt);
  const requestedLeverage = Math.floor(clamp(input.leverage, 1, 125));
  const requestedNotionalUsdt = marginUsdt * requestedLeverage;
  const positionNotionalUsdt = clamp(requestedNotionalUsdt, 0, settings.maxNotionalUsdt);
  const leverage = safeDiv(positionNotionalUsdt, marginUsdt, 1);
  const baseQuantity = safeDiv(positionNotionalUsdt, entryPrice);
  const entryFeeUsdt = manualFeeUsdt(positionNotionalUsdt, settings);
  const position: SandboxManualPosition = {
    id: crypto.randomUUID(),
    symbol: input.symbol,
    side: input.side,
    status: 'OPEN',
    entryPrice,
    currentPrice: entryPrice,
    marginUsdt,
    leverage,
    positionNotionalUsdt,
    baseQuantity,
    feeBps: settings.feeBps,
    entryFeeUsdt,
    exitFeeUsdt: 0,
    grossPnlUsdt: 0,
    netPnlUsdt: -entryFeeUsdt,
    returnOnMarginPercent: safeDiv(-entryFeeUsdt, marginUsdt) * 100,
    takeProfitPercent: Math.max(0, input.takeProfitPercent),
    stopLossPercent: Math.max(0, input.stopLossPercent),
    takeProfitPrice: takeProfitPriceFor(entryPrice, input.side, input.takeProfitPercent),
    stopLossPrice: stopLossPriceFor(entryPrice, input.side, input.stopLossPercent),
    sourceMode: input.sourceMode,
    createdAt: now,
    updatedAt: now
  };
  return position;
};

export const markManualSandboxPositions = (
  positions: SandboxManualPosition[],
  markPrices: Record<string, number>,
  settings: SandboxTradingSettings,
  now = Date.now()
): SandboxManualPosition[] =>
  positions.map((position) => {
    if (position.status === 'CLOSED') return position;
    const currentPrice = markPrices[position.symbol] ?? position.currentPrice;
    return markManualPosition(position, currentPrice, settings, now);
  });

export const closeManualSandboxPosition = (
  position: SandboxManualPosition,
  exitPrice: number,
  settings: SandboxTradingSettings,
  now = Date.now()
): SandboxManualPosition => markManualPosition(position, exitPrice, settings, now, true);

export const calculateSandboxSummary = (
  trades: SandboxTrade[],
  startingBalanceUsdt: number,
  positions: SandboxManualPosition[] = []
): SandboxPortfolioSummary => {
  const executable = trades.filter((trade) => trade.status !== 'REJECTED');
  const wins = executable.filter((trade) => trade.netPnlUsdt > 0);
  const openPositions = positions.filter((position) => position.status === 'OPEN');
  const closedPositions = positions.filter((position) => position.status === 'CLOSED');
  const openUnrealizedPnlUsdt = openPositions.reduce((sum, position) => sum + position.netPnlUsdt, 0);
  const closedManualPnlUsdt = closedPositions.reduce((sum, position) => sum + position.netPnlUsdt, 0);
  const totalNetPnlUsdt = executable.reduce((sum, trade) => sum + trade.netPnlUsdt, 0) + closedManualPnlUsdt;
  const totalGrossPnlUsdt = executable.reduce((sum, trade) => sum + trade.grossPnlUsdt, 0) + closedPositions.reduce((sum, position) => sum + position.grossPnlUsdt, 0);
  const pnlValues = [...executable.map((trade) => trade.netPnlUsdt), ...closedPositions.map((position) => position.netPnlUsdt)];

  return {
    startingBalanceUsdt,
    equityUsdt: startingBalanceUsdt + totalNetPnlUsdt + openUnrealizedPnlUsdt,
    totalGrossPnlUsdt,
    totalNetPnlUsdt,
    openUnrealizedPnlUsdt,
    closedManualPnlUsdt,
    tradeCount: trades.length,
    openPositionCount: openPositions.length,
    closedPositionCount: closedPositions.length,
    filledCount: trades.filter((trade) => trade.status === 'FILLED').length,
    partialCount: trades.filter((trade) => trade.status === 'PARTIAL').length,
    rejectedCount: trades.filter((trade) => trade.status === 'REJECTED').length,
    winRate: executable.length === 0 ? 0 : (wins.length / executable.length) * 100,
    avgReturnPercent:
      executable.length === 0
        ? 0
        : executable.reduce((sum, trade) => sum + trade.returnPercent, 0) / executable.length,
    bestTradePnlUsdt: pnlValues.length === 0 ? 0 : Math.max(...pnlValues),
    worstTradePnlUsdt: pnlValues.length === 0 ? 0 : Math.min(...pnlValues)
  };
};
