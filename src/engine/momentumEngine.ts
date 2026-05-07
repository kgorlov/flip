import type { MomentumSnapshot } from '../core/types/momentum';
import { clamp, pctChange } from '../core/utils/math';

interface MomentumPoint {
  price: number;
  timestamp: number;
}

export class MomentumEngine {
  private readonly points = new Map<string, MomentumPoint[]>();

  update(symbol: string, price: number, timestamp: number, spreadVelocity = 0, tradeAggression = 0): MomentumSnapshot {
    const points = this.points.get(symbol) ?? [];
    points.push({ price, timestamp });
    while (points.length > 0 && timestamp - points[0].timestamp > 90_000) points.shift();
    this.points.set(symbol, points);
    return this.analyze(symbol, timestamp, spreadVelocity, tradeAggression);
  }

  analyze(symbol: string, timestamp: number, spreadVelocity = 0, tradeAggression = 0): MomentumSnapshot {
    const points = this.points.get(symbol) ?? [];
    const latest = points.at(-1);
    const oneMinuteAnchor = [...points].reverse().find((point) => point.timestamp <= timestamp - 60_000) ?? points[0];
    const shortAnchor = [...points].reverse().find((point) => point.timestamp <= timestamp - 15_000) ?? points[0];
    if (!latest || !oneMinuteAnchor || !shortAnchor) return this.empty(symbol, timestamp);

    const move1m = pctChange(oneMinuteAnchor.price, latest.price);
    const move15s = pctChange(shortAnchor.price, latest.price);
    const directionBias = move15s > 0.08 ? 1 : move15s < -0.08 ? -1 : 0;
    const ignition = clamp(Math.abs(move15s) * 650);
    const continuation = clamp(Math.abs(move1m) * 240);
    const spreadExpansionSpeed = clamp(Math.abs(spreadVelocity) * 22);
    const normalizedAggression = clamp(Math.abs(tradeAggression - 50) * 2);
    const strength = clamp(ignition * 0.3 + continuation * 0.26 + spreadExpansionSpeed * 0.24 + normalizedAggression * 0.2);

    return {
      symbol,
      strength,
      directionBias,
      ignition,
      continuation,
      spreadExpansionSpeed,
      tradeAggression: normalizedAggression,
      updatedAt: timestamp
    };
  }

  private empty(symbol: string, timestamp: number): MomentumSnapshot {
    return {
      symbol,
      strength: 0,
      directionBias: 0,
      ignition: 0,
      continuation: 0,
      spreadExpansionSpeed: 0,
      tradeAggression: 0,
      updatedAt: timestamp
    };
  }
}
