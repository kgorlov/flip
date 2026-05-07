import type { ScannerSettings } from '../core/config/defaultSettings';
import type { ConnectionStatus, ExchangeId, MarketEvent } from '../core/types/market';
import { BinanceWsClient } from '../exchanges/binance/binanceWs';
import { MexcWsClient } from '../exchanges/mexc/mexcWs';

export interface WebsocketManagerOptions {
  onEvent: (event: MarketEvent) => void;
  onStatus: (exchange: ExchangeId, status: ConnectionStatus) => void;
}

export class WebsocketManager {
  private binance?: BinanceWsClient;
  private mexc?: MexcWsClient;

  constructor(private readonly options: WebsocketManagerOptions) {}

  start(settings: ScannerSettings): void {
    this.stop();
    this.binance = new BinanceWsClient({
      symbols: settings.symbols,
      onEvent: this.options.onEvent,
      onStatus: (status) => this.options.onStatus('binance', status)
    });
    this.mexc = new MexcWsClient({
      symbols: settings.symbols,
      onEvent: this.options.onEvent,
      onStatus: (status) => this.options.onStatus('mexc', status)
    });
    this.binance.connect();
    this.mexc.connect();
  }

  stop(): void {
    this.binance?.close();
    this.mexc?.close();
    this.binance = undefined;
    this.mexc = undefined;
  }

  heartbeat(): void {
    this.binance?.sendPing();
    this.mexc?.sendPing();
  }
}
