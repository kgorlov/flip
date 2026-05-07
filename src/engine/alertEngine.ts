import type { AlertRule, AlertSeverity, FlipAlert } from '../core/types/alerts';
import type { OpportunityEdgeAnalysis } from '../core/types/edge';
import type { Opportunity } from '../core/types/opportunity';

const severityFor = (analysis: OpportunityEdgeAnalysis): AlertSeverity => {
  if (analysis.netEdgePercent >= 1.1 && analysis.confidenceScore >= 78 && analysis.risk === 'LOW') return 'CRITICAL';
  if (analysis.netEdgePercent >= 0.55 && analysis.confidenceScore >= 66) return 'HOT';
  return 'INFO';
};

export const evaluateOpportunityAlerts = (
  opportunities: Opportunity[],
  analyses: Map<string, OpportunityEdgeAnalysis>,
  rules: AlertRule[],
  existingAlerts: FlipAlert[],
  now = Date.now()
): FlipAlert[] => {
  const nextAlerts: FlipAlert[] = [];

  for (const opportunity of opportunities) {
    const analysis = analyses.get(opportunity.id);
    if (!analysis) continue;

    for (const rule of rules) {
      if (!rule.enabled) continue;
      if (analysis.netEdgePercent < rule.minNetEdgePercent) continue;
      if (opportunity.finalScore < rule.minFinalScore) continue;
      if (analysis.confidenceScore < rule.minConfidenceScore) continue;
      if (opportunity.liquidityScore < rule.minLiquidityScore) continue;
      if (opportunity.estimatedExecutionRisk === 'HIGH') continue;
      if (!rule.includeMediumRisk && opportunity.estimatedExecutionRisk === 'MEDIUM') continue;

      const recentDuplicate = existingAlerts.find(
        (alert) =>
          alert.ruleId === rule.id &&
          alert.opportunityId === opportunity.id &&
          now - alert.createdAt < rule.cooldownMs
      );
      if (recentDuplicate) continue;

      const severity = severityFor(analysis);
      nextAlerts.push({
        id: crypto.randomUUID(),
        ruleId: rule.id,
        symbol: opportunity.symbol,
        opportunityId: opportunity.id,
        severity,
        spreadPercent: opportunity.spreadPercent,
        netEdgePercent: analysis.netEdgePercent,
        confidenceScore: analysis.confidenceScore,
        finalScore: opportunity.finalScore,
        risk: opportunity.estimatedExecutionRisk,
        message: `${rule.name}: ${opportunity.symbol} net edge ${analysis.netEdgePercent.toFixed(2)}%, confidence ${analysis.confidenceScore.toFixed(0)}`,
        createdAt: now
      });
    }
  }

  return nextAlerts;
};
