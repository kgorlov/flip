import type { Opportunity } from './opportunity';
import type { SpreadDirection } from './spread';

export type SandboxTradeStatus = 'FILLED' | 'PARTIAL' | 'REJECTED';
export type SandboxExchange = 'binance' | 'mexc';
export type SandboxTradeTrigger = 'MANUAL' | 'AUTO_FLIP';
export type SandboxManualSide = 'LONG' | 'SHORT';
export type SandboxPositionStatus = 'OPEN' | 'CLOSED';
export type SandboxMlDecisionSource = 'server' | 'fallback' | 'disabled';
export type SandboxAutoFlipExecutionMode = 'CROSS_EXCHANGE_SPREAD' | 'MEXC_LEAD_LAG';
export type SandboxLeadLagSide = 'MEXC_LONG' | 'MEXC_SHORT';

export interface SandboxTradingSettings {
  startingBalanceUsdt: number;
  defaultNotionalUsdt: number;
  maxNotionalUsdt: number;
  feeBps: number;
  manualFeesEnabled: boolean;
  slippageBps: number;
  minFinalScore: number;
  rejectHighRisk: boolean;
  autoFlipEnabled: boolean;
  autoFlipSessionStartedAt: number;
  autoFlipCooldownMs: number;
  autoFlipMaxTradesPerCycle: number;
  autoFlipMinNetEdgePercent: number;
  autoFlipMinConfidence: number;
  autoFlipMinRiskReward: number;
  autoFlipMinLiquidityScore: number;
  autoFlipMinActivityScore: number;
  autoFlipMinPersistenceMs: number;
  autoFlipMaxQuoteAgeMs: number;
  autoFlipProfitGuardEnabled: boolean;
  autoFlipMinExpectedProfitUsdt: number;
  autoFlipMaxDrawdownUsdt: number;
  autoFlipStopAfterLossStreak: number;
  autoFlipMlEnabled: boolean;
  autoFlipMlServerUrl: string;
  autoFlipMlWeight: number;
  autoFlipMlMinScore: number;
  autoFlipMlMinConfidence: number;
  autoFlipMlUseServer: boolean;
  autoFlipMlExploration: boolean;
  autoFlipExecutionMode: SandboxAutoFlipExecutionMode;
  autoFlipMexcCatchupRatio: number;
  autoFlipMexcStopRatio: number;
}

export interface SandboxTrade {
  id: string;
  opportunityId: string;
  symbol: string;
  direction: SpreadDirection;
  status: SandboxTradeStatus;
  requestedNotionalUsdt: number;
  filledNotionalUsdt: number;
  filledBaseQuantity: number;
  buyExchange: SandboxExchange;
  sellExchange: SandboxExchange;
  buyPrice: number;
  sellPrice: number;
  entrySpreadPercent: number;
  finalScore: number;
  risk: Opportunity['estimatedExecutionRisk'];
  feeBps: number;
  slippageBps: number;
  feesUsdt: number;
  estimatedSlippageUsdt: number;
  grossPnlUsdt: number;
  netPnlUsdt: number;
  returnPercent: number;
  fillRatio: number;
  trigger: SandboxTradeTrigger;
  takeProfitSpreadPercent: number;
  stopLossSpreadPercent: number;
  takeProfitNetUsdt: number;
  stopLossNetUsdt: number;
  riskReward: number;
  exitConfidence: number;
  rejectReason?: string;
  sourceMode: 'LIVE' | 'MOCK';
  createdAt: number;
  autoFlipPriorityScore?: number;
  expectedNetEdgePercent?: number;
  breakevenSpreadPercent?: number;
  autoFlipReason?: string;
  mlScore?: number;
  mlCombinedScore?: number;
  mlConfidence?: number;
  mlModelVersion?: string;
  mlDecisionSource?: SandboxMlDecisionSource;
  balanceAfterUsdt?: number;
  executionMode?: SandboxAutoFlipExecutionMode;
  leadLagSide?: SandboxLeadLagSide;
  tradeExchange?: SandboxExchange;
  referenceExchange?: SandboxExchange;
  entryMexcPrice?: number;
  referenceBinancePrice?: number;
  targetMexcPrice?: number;
  stopMexcPrice?: number;
  expectedCatchupPercent?: number;
}

export interface SandboxManualPosition {
  id: string;
  symbol: string;
  side: SandboxManualSide;
  status: SandboxPositionStatus;
  entryPrice: number;
  currentPrice: number;
  marginUsdt: number;
  leverage: number;
  positionNotionalUsdt: number;
  baseQuantity: number;
  feeBps: number;
  entryFeeUsdt: number;
  exitFeeUsdt: number;
  grossPnlUsdt: number;
  netPnlUsdt: number;
  returnOnMarginPercent: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  takeProfitPrice: number;
  stopLossPrice: number;
  sourceMode: 'LIVE' | 'MOCK';
  createdAt: number;
  updatedAt: number;
  closedAt?: number;
}

export interface SandboxManualOrderInput {
  symbol: string;
  side: SandboxManualSide;
  markPrice: number;
  marginUsdt: number;
  leverage: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  sourceMode: 'LIVE' | 'MOCK';
}

export interface SandboxPortfolioSummary {
  startingBalanceUsdt: number;
  equityUsdt: number;
  totalGrossPnlUsdt: number;
  totalNetPnlUsdt: number;
  openUnrealizedPnlUsdt: number;
  closedManualPnlUsdt: number;
  tradeCount: number;
  openPositionCount: number;
  closedPositionCount: number;
  filledCount: number;
  partialCount: number;
  rejectedCount: number;
  winRate: number;
  avgReturnPercent: number;
  bestTradePnlUsdt: number;
  worstTradePnlUsdt: number;
}

export interface SandboxTradingStateSnapshot {
  settings: SandboxTradingSettings;
  trades: SandboxTrade[];
  positions: SandboxManualPosition[];
}
