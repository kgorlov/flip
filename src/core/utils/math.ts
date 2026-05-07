export const clamp = (value: number, min = 0, max = 100): number => Math.min(max, Math.max(min, value));

export const safeDiv = (numerator: number, denominator: number, fallback = 0): number =>
  denominator === 0 || Number.isNaN(denominator) ? fallback : numerator / denominator;

export const sum = (values: number[]): number => values.reduce((acc, value) => acc + value, 0);

export const average = (values: number[]): number => (values.length === 0 ? 0 : sum(values) / values.length);

export const pctChange = (from: number, to: number): number =>
  from <= 0 ? 0 : ((to - from) / from) * 100;

export const absPctChange = (from: number, to: number): number => Math.abs(pctChange(from, to));

export const stddev = (values: number[]): number => {
  if (values.length < 2) return 0;
  const mean = average(values);
  const variance = average(values.map((value) => (value - mean) ** 2));
  return Math.sqrt(variance);
};

export const normalizeScore = (value: number, maxUsefulValue: number): number =>
  clamp(safeDiv(value, maxUsefulValue) * 100);

export const weighted = (score: number, weight: number): number => (clamp(score) / 100) * weight;

export const round = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
};
