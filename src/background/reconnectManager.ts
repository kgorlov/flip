import type { ExchangeId } from '../core/types/market';
import { ReconnectBackoff } from '../antiDetection/reconnectBackoff';

export class ReconnectManager {
  private readonly backoffs: Record<ExchangeId, ReconnectBackoff> = {
    binance: new ReconnectBackoff(800, 25_000),
    mexc: new ReconnectBackoff(1000, 30_000)
  };

  private readonly timers = new Map<ExchangeId, number>();

  schedule(exchange: ExchangeId, reconnect: () => void): void {
    if (this.timers.has(exchange)) return;
    const delay = this.backoffs[exchange].nextDelay();
    const timer = setTimeout(() => {
      this.timers.delete(exchange);
      reconnect();
    }, delay) as unknown as number;
    this.timers.set(exchange, timer);
  }

  markHealthy(exchange: ExchangeId): void {
    this.backoffs[exchange].reset();
    const timer = this.timers.get(exchange);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(exchange);
  }

  clear(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }
}
