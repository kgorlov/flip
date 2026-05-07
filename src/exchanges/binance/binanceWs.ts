import type { MarketEvent, MarketTicker, OrderbookSnapshot, TradeEvent } from '../../core/types/market';
import type {
  BinanceAggTradeEvent,
  BinanceBookTickerEvent,
  BinanceStreamMessage,
  BinanceTickerEvent
} from './binanceTypes';

const BINANCE_WS_BASE = 'wss://stream.binance.com:9443/stream?streams=';

export interface BinanceWsOptions {
  symbols: string[];
  onEvent: (event: MarketEvent) => void;
  onStatus: (status: 'connecting' | 'connected' | 'error' | 'idle') => void;
}

export class BinanceWsClient {
  private socket?: WebSocket;

  constructor(private options: BinanceWsOptions) {}

  connect(): void {
    this.close();
    const streams = this.options.symbols
      .flatMap((symbol) => {
        const lower = symbol.toLowerCase();
        return [`${lower}@bookTicker`, `${lower}@aggTrade`, `${lower}@ticker`];
      })
      .join('/');

    this.options.onStatus('connecting');
    this.socket = new WebSocket(`${BINANCE_WS_BASE}${streams}`);
    this.socket.onopen = () => this.options.onStatus('connected');
    this.socket.onerror = () => this.options.onStatus('error');
    this.socket.onclose = () => this.options.onStatus('idle');
    this.socket.onmessage = (message) => this.handleMessage(message.data);
  }

  close(): void {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) this.socket.close();
    this.socket = undefined;
  }

  sendPing(): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send('ping');
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    const message = JSON.parse(raw) as BinanceStreamMessage<unknown>;
    const stream = message.stream;
    const data = message.data as Record<string, unknown>;

    if (stream.endsWith('@bookTicker')) {
      const payload = data as unknown as BinanceBookTickerEvent;
      const timestamp = Date.now();
      const ticker: MarketTicker = {
        symbol: payload.s,
        exchange: 'binance',
        lastPrice: (Number(payload.b) + Number(payload.a)) / 2,
        bidPrice: Number(payload.b),
        askPrice: Number(payload.a),
        bidQty: Number(payload.B),
        askQty: Number(payload.A),
        volume24h: 0,
        quoteVolume24h: 0,
        priceChangePercent: 0,
        updatedAt: timestamp
      };
      this.options.onEvent({ type: 'ticker', exchange: 'binance', payload: ticker });
      const orderbook: OrderbookSnapshot = {
        symbol: payload.s,
        exchange: 'binance',
        bids: [{ price: Number(payload.b), quantity: Number(payload.B) }],
        asks: [{ price: Number(payload.a), quantity: Number(payload.A) }],
        updatedAt: timestamp
      };
      this.options.onEvent({ type: 'orderbook', exchange: 'binance', payload: orderbook });
      return;
    }

    if ((data as BinanceAggTradeEvent).e === 'aggTrade') {
      const payload = data as unknown as BinanceAggTradeEvent;
      const trade: TradeEvent = {
        symbol: payload.s,
        exchange: 'binance',
        price: Number(payload.p),
        quantity: Number(payload.q),
        side: payload.m ? 'sell' : 'buy',
        tradeTime: payload.T
      };
      this.options.onEvent({ type: 'trade', exchange: 'binance', payload: trade });
      return;
    }

    if ((data as BinanceTickerEvent).e === '24hrTicker') {
      const payload = data as unknown as BinanceTickerEvent;
      const ticker: MarketTicker = {
        symbol: payload.s,
        exchange: 'binance',
        lastPrice: Number(payload.c),
        bidPrice: Number(payload.b),
        askPrice: Number(payload.a),
        bidQty: Number(payload.B),
        askQty: Number(payload.A),
        volume24h: Number(payload.q),
        quoteVolume24h: Number(payload.q),
        priceChangePercent: Number(payload.P),
        updatedAt: payload.E
      };
      this.options.onEvent({ type: 'ticker', exchange: 'binance', payload: ticker });
    }
  }
}
