import type { ActivitySnapshot } from '../core/types/activity';
import type { TradeEvent } from '../core/types/market';
import { clamp, normalizeScore, safeDiv, sum } from '../core/utils/math';

interface ActivityState {
  trades: TradeEvent[];
  orderbookUpdates: number[];
}

export class ActivityEngine {
  private readonly states = new Map<string, ActivityState>();

  recordTrade(trade: TradeEvent): ActivitySnapshot {
    const state = this.ensureState(trade.symbol);
    state.trades.push(trade);
    this.trim(state, trade.tradeTime);
    return this.analyze(trade.symbol, trade.tradeTime);
  }

  recordOrderbookUpdate(symbol: string, timestamp: number): ActivitySnapshot {
    const state = this.ensureState(symbol);
    state.orderbookUpdates.push(timestamp);
    this.trim(state, timestamp);
    return this.analyze(symbol, timestamp);
  }

  analyze(symbol: string, timestamp: number): ActivitySnapshot {
    const state = this.ensureState(symbol);
    this.trim(state, timestamp);
    const minuteAgo = timestamp - 60_000;
    const previousMinute = timestamp - 120_000;
    const tradesMinute = state.trades.filter((trade) => trade.tradeTime >= minuteAgo);
    const tradesPreviousMinute = state.trades.filter(
      (trade) => trade.tradeTime >= previousMinute && trade.tradeTime < minuteAgo
    );
    const volumeCurrent = sum(tradesMinute.map((trade) => trade.price * trade.quantity));
    const volumePrevious = sum(tradesPreviousMinute.map((trade) => trade.price * trade.quantity));
    const buyVolume = sum(tradesMinute.filter((trade) => trade.side === 'buy').map((trade) => trade.quantity));
    const sellVolume = sum(tradesMinute.filter((trade) => trade.side === 'sell').map((trade) => trade.quantity));
    const totalSideVolume = buyVolume + sellVolume;
    const orderbookUpdatesPerMinute = state.orderbookUpdates.filter((eventAt) => eventAt >= minuteAgo).length;
    const tradesPerMinute = tradesMinute.length;
    const tradeVelocity = Math.max(0, tradesPerMinute - tradesPreviousMinute.length);
    const volumeAcceleration = volumePrevious <= 0 ? normalizeScore(volumeCurrent, 150_000) : safeDiv(volumeCurrent, volumePrevious) * 50;
    const buyPressure = safeDiv(buyVolume, totalSideVolume) * 100;
    const sellPressure = safeDiv(sellVolume, totalSideVolume) * 100;
    const score = clamp(
      normalizeScore(tradesPerMinute, 120) * 0.34 +
        normalizeScore(tradeVelocity, 40) * 0.16 +
        normalizeScore(volumeCurrent, 2_000_000) * 0.2 +
        clamp(volumeAcceleration) * 0.16 +
        normalizeScore(orderbookUpdatesPerMinute, 240) * 0.14
    );

    return {
      symbol,
      score,
      tradesPerMinute,
      tradeVelocity,
      volumeAcceleration: clamp(volumeAcceleration),
      orderbookUpdatesPerMinute,
      buyPressure,
      sellPressure,
      updatedAt: timestamp
    };
  }

  private ensureState(symbol: string): ActivityState {
    const existing = this.states.get(symbol);
    if (existing) return existing;
    const state = { trades: [], orderbookUpdates: [] };
    this.states.set(symbol, state);
    return state;
  }

  private trim(state: ActivityState, timestamp: number): void {
    const cutoff = timestamp - 120_000;
    while (state.trades.length > 0 && state.trades[0].tradeTime < cutoff) state.trades.shift();
    while (state.orderbookUpdates.length > 0 && state.orderbookUpdates[0] < cutoff) state.orderbookUpdates.shift();
  }
}
