import type { Opportunity } from './opportunity';

export type EdgeVerdict = 'EXECUTABLE' | 'WATCH' | 'REJECT';

export interface OpportunityEdgeAnalysis {
  opportunityId: string;
  symbol: string;
  grossEdgePercent: number;
  feeCostPercent: number;
  slippageCostPercent: number;
  riskBufferPercent: number;
  breakevenSpreadPercent: number;
  netEdgePercent: number;
  confidenceScore: number;
  expectedNetPnlUsdt: number;
  maxPaperNotionalUsdt: number;
  verdict: EdgeVerdict;
  reasons: string[];
  blockers: string[];
  risk: Opportunity['estimatedExecutionRisk'];
  updatedAt: number;
}
