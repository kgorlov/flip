export interface ExitStrategy {
  entrySpreadPercent: number;
  takeProfitSpreadPercent: number;
  stopLossSpreadPercent: number;
  takeProfitPriceGap: number;
  stopLossPriceGap: number;
  expectedNetEdgePercent: number;
  takeProfitNetPercent: number;
  stopLossNetPercent: number;
  takeProfitNetUsdt: number;
  stopLossNetUsdt: number;
  riskReward: number;
  confidence: number;
  reason: string;
}
