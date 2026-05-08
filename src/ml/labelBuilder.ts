import type { MarketDatasetRecord, LabelBuilderSettings, LabeledDatasetRecord } from './modelTypes';

export const DEFAULT_LABEL_SETTINGS: LabelBuilderSettings = {
  horizonMs: 2000,
  minNetSpread: 0.3,
  minLiquidityScore: 55,
  minActivityScore: 55,
  maxRiskScore: 60
};

export const buildLabel = (
  current: MarketDatasetRecord,
  future: MarketDatasetRecord | undefined,
  settings: LabelBuilderSettings = DEFAULT_LABEL_SETTINGS
): { target: 0 | 1; reason: string } => {
  if (!future) return { target: 0, reason: 'opportunity disappeared before horizon' };
  if (future.symbol !== current.symbol) return { target: 0, reason: 'symbol mismatch' };
  if (future.spreadPercent < settings.minNetSpread) return { target: 0, reason: 'spread below min net spread' };
  if (future.liquidityScore <= settings.minLiquidityScore) return { target: 0, reason: 'liquidity below threshold' };
  if (future.activityScore <= settings.minActivityScore) return { target: 0, reason: 'activity below threshold' };
  if (future.riskScore >= settings.maxRiskScore) return { target: 0, reason: 'risk above max score' };
  if (future.spreadPercent < current.spreadPercent * 0.38) return { target: 0, reason: 'spread collapsed' };
  return { target: 1, reason: 'opportunity survived horizon' };
};

export const labelDataset = (
  records: MarketDatasetRecord[],
  settings: LabelBuilderSettings = DEFAULT_LABEL_SETTINGS
): LabeledDatasetRecord[] => {
  const bySymbol = new Map<string, MarketDatasetRecord[]>();
  records.forEach((record) => {
    bySymbol.set(record.symbol, [...(bySymbol.get(record.symbol) ?? []), record]);
  });

  return records.map((record) => {
    const future = (bySymbol.get(record.symbol) ?? [])
      .filter((item) => item.timestamp >= record.timestamp + settings.horizonMs)
      .sort((left, right) => left.timestamp - right.timestamp)[0];
    const label = buildLabel(record, future, settings);
    return {
      ...record,
      target: label.target,
      horizonMs: settings.horizonMs,
      labelReason: label.reason
    };
  });
};
