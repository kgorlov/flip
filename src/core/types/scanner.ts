import type { Opportunity, OpportunityDetails } from './opportunity';
import type { MarketRow, ScannerStatus } from './market';

export interface ScannerStats {
  totalOpportunities: number;
  averageSpread: number;
  mostActivePair: string;
  topSpreadPair: string;
  topVolatilityPair: string;
}

export interface ScannerSnapshot {
  status: ScannerStatus;
  opportunities: Opportunity[];
  markets: MarketRow[];
  details: OpportunityDetails[];
  stats: ScannerStats;
  updatedAt: number;
}
