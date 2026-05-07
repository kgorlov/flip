import type { PricePoint, VolatilityLevel, VolatilitySnapshot } from '../core/types/volatility';
import { absPctChange, average, clamp, normalizeScore, pctChange } from '../core/utils/math';

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const classifyVolatility = (score: number): VolatilityLevel => {
  if (score >= 85) return 'EXTREME';
  if (score >= 62) return 'HIGH';
  if (score >= 32) return 'MEDIUM';
  return 'LOW';
};

const movementForWindow = (points: PricePoint[], now: number, windowMs: number): number => {
  const latest = points.at(-1);
  if (!latest) return 0;
  const target = now - windowMs;
  const anchor = [...points].reverse().find((point) => point.timestamp <= target) ?? points[0];
  return absPctChange(anchor.price, latest.price);
};

export class VolatilityEngine {
  private readonly points = new Map<string, PricePoint[]>();

  update(symbol: string, price: number, timestamp: number, high = price, low = price): VolatilitySnapshot {
    const point: PricePoint = { price, high, low, timestamp };
    const points = this.points.get(symbol) ?? [];
    points.push(point);
    while (points.length > 0 && timestamp - points[0].timestamp > FIFTEEN_MINUTES) points.shift();
    this.points.set(symbol, points);
    return this.analyze(symbol, timestamp);
  }

  analyze(symbol: string, timestamp: number): VolatilitySnapshot {
    const points = this.points.get(symbol) ?? [];
    const latest = points.at(-1);
    if (!latest || points.length < 2) {
      return this.empty(symbol, timestamp);
    }

    const movement1m = movementForWindow(points, timestamp, 60_000);
    const movement5m = movementForWindow(points, timestamp, 5 * 60_000);
    const movement15m = movementForWindow(points, timestamp, FIFTEEN_MINUTES);
    const highs = points.map((point) => point.high);
    const lows = points.map((point) => point.low);
    const maxHigh = Math.max(...highs);
    const minLow = Math.min(...lows);
    const rangePercent = minLow > 0 ? ((maxHigh - minLow) / minLow) * 100 : 0;
    const ranges = points.map((point) => (point.low > 0 ? ((point.high - point.low) / point.low) * 100 : 0));
    const atrPercent = average(ranges.slice(-30));
    const previous = points.at(-2) ?? latest;
    const deltaSeconds = Math.max(0.001, (latest.timestamp - previous.timestamp) / 1000);
    const priceVelocity = Math.abs(pctChange(previous.price, latest.price)) / deltaSeconds;
    const impulseStrength = clamp(normalizeScore(Math.max(movement1m, movement5m), 3));
    const expansion = clamp(normalizeScore(atrPercent + rangePercent * 0.25, 4));

    const score = clamp(
      normalizeScore(movement1m, 1.2) * 0.32 +
        normalizeScore(movement5m, 3) * 0.22 +
        normalizeScore(movement15m, 6) * 0.14 +
        normalizeScore(atrPercent, 0.8) * 0.16 +
        normalizeScore(priceVelocity, 0.18) * 0.16
    );

    return {
      symbol,
      level: classifyVolatility(score),
      score,
      atrPercent,
      rangePercent,
      priceVelocity,
      impulseStrength,
      expansion,
      movement1m,
      movement5m,
      movement15m,
      updatedAt: timestamp
    };
  }

  history(symbol: string): PricePoint[] {
    return this.points.get(symbol) ?? [];
  }

  private empty(symbol: string, timestamp: number): VolatilitySnapshot {
    return {
      symbol,
      level: 'LOW',
      score: 0,
      atrPercent: 0,
      rangePercent: 0,
      priceVelocity: 0,
      impulseStrength: 0,
      expansion: 0,
      movement1m: 0,
      movement5m: 0,
      movement15m: 0,
      updatedAt: timestamp
    };
  }
}
