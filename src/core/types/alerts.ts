import type { Opportunity } from './opportunity';

export type AlertSeverity = 'INFO' | 'HOT' | 'CRITICAL';

export interface AlertRule {
  id: string;
  name: string;
  enabled: boolean;
  minNetEdgePercent: number;
  minFinalScore: number;
  minConfidenceScore: number;
  minLiquidityScore: number;
  includeMediumRisk: boolean;
  cooldownMs: number;
}

export interface FlipAlert {
  id: string;
  ruleId: string;
  symbol: string;
  opportunityId: string;
  severity: AlertSeverity;
  spreadPercent: number;
  netEdgePercent: number;
  confidenceScore: number;
  finalScore: number;
  risk: Opportunity['estimatedExecutionRisk'];
  message: string;
  createdAt: number;
}

export interface AlertStateSnapshot {
  rules: AlertRule[];
  alerts: FlipAlert[];
}
