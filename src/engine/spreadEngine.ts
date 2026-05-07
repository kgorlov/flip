import type { SpreadDirection, SpreadMetrics, SpreadSample } from '../core/types/spread';
import { clamp } from '../core/utils/math';

interface SpreadState {
  samples: SpreadSample[];
  firstSeenAt: number;
  aboveThresholdSince?: number;
  previousVelocity: number;
}

export interface SpreadUpdateInput {
  symbol: string;
  binancePrice: number;
  mexcPrice: number;
  timestamp: number;
  minSpreadPercent?: number;
}

export const calculateSpreadPercent = (binancePrice: number, mexcPrice: number): number => {
  const minPrice = Math.min(binancePrice, mexcPrice);
  if (minPrice <= 0) return 0;
  return (Math.abs(binancePrice - mexcPrice) / minPrice) * 100;
};

export const calculateSpreadDirection = (
  binancePrice: number,
  mexcPrice: number
): SpreadDirection => (binancePrice < mexcPrice ? 'BUY_BINANCE_SELL_MEXC' : 'BUY_MEXC_SELL_BINANCE');

export class SpreadEngine {
  private readonly states = new Map<string, SpreadState>();

  update(input: SpreadUpdateInput): SpreadMetrics {
    const spreadPercent = calculateSpreadPercent(input.binancePrice, input.mexcPrice);
    const direction = calculateSpreadDirection(input.binancePrice, input.mexcPrice);
    const threshold = input.minSpreadPercent ?? 1;
    const sample: SpreadSample = {
      symbol: input.symbol,
      binancePrice: input.binancePrice,
      mexcPrice: input.mexcPrice,
      spreadPercent,
      direction,
      timestamp: input.timestamp
    };

    const state =
      this.states.get(input.symbol) ??
      ({
        samples: [],
        firstSeenAt: input.timestamp,
        previousVelocity: 0
      } satisfies SpreadState);

    const previous = state.samples.at(-1);
    state.samples.push(sample);
    if (state.samples.length > 240) state.samples.shift();

    if (spreadPercent >= threshold) {
      state.aboveThresholdSince ??= input.timestamp;
    } else {
      state.aboveThresholdSince = undefined;
    }

    const elapsedSeconds = previous ? Math.max(0.001, (input.timestamp - previous.timestamp) / 1000) : 0;
    const velocity = previous ? (spreadPercent - previous.spreadPercent) / elapsedSeconds : 0;
    const acceleration = previous ? (velocity - state.previousVelocity) / elapsedSeconds : 0;
    state.previousVelocity = velocity;
    this.states.set(input.symbol, state);

    const persistenceMs = state.aboveThresholdSince === undefined ? 0 : input.timestamp - state.aboveThresholdSince;
    const lifetimeMs = input.timestamp - state.firstSeenAt;

    return {
      ...sample,
      binancePrice: input.binancePrice,
      mexcPrice: input.mexcPrice,
      velocity,
      acceleration,
      persistenceMs,
      lifetimeMs,
      stable: persistenceMs >= 1500 && Math.abs(acceleration) < 10
    };
  }

  history(symbol: string): SpreadSample[] {
    return this.states.get(symbol)?.samples ?? [];
  }

  velocityScore(metrics: SpreadMetrics): number {
    return clamp(Math.abs(metrics.velocity) * 25 + Math.abs(metrics.acceleration) * 4);
  }
}
