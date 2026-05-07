import protobuf from 'protobufjs';
import type { MarketEvent, MarketTicker, OrderbookSnapshot, TradeEvent } from '../../core/types/market';
import type { LongLike, MexcDecodedMessage } from './mexcTypes';

const MEXC_WS = 'wss://wbs-api.mexc.com/ws';
const SYMBOLS_PER_SHARD = 10;

const MEXC_PROTO = `
syntax = "proto3";

message PushDataV3ApiWrapper {
  string channel = 1;
  string symbol = 3;
  string symbolId = 4;
  int64 createTime = 5;
  int64 sendTime = 6;
  PublicDealsV3Api publicDeals = 301;
  PublicIncreaseDepthsV3Api publicIncreaseDepths = 302;
  PublicLimitDepthsV3Api publicLimitDepths = 303;
  PublicBookTickerV3Api publicBookTicker = 305;
  PublicMiniTickerV3Api publicMiniTicker = 309;
  PublicMiniTickersV3Api publicMiniTickers = 310;
  PublicBookTickerBatchV3Api publicBookTickerBatch = 311;
  PublicIncreaseDepthsBatchV3Api publicIncreaseDepthsBatch = 312;
  PublicAggreDepthsV3Api publicAggreDepths = 313;
  PublicAggreDealsV3Api publicAggreDeals = 314;
  PublicAggreBookTickerV3Api publicAggreBookTicker = 315;
}

message PublicAggreBookTickerV3Api {
  string bidPrice = 1;
  string bidQuantity = 2;
  string askPrice = 3;
  string askQuantity = 4;
}

message PublicBookTickerV3Api {
  string bidPrice = 1;
  string bidQuantity = 2;
  string askPrice = 3;
  string askQuantity = 4;
}

message PublicAggreDealsV3Api {
  repeated PublicAggreDealsV3ApiItem deals = 1;
}

message PublicAggreDealsV3ApiItem {
  string price = 1;
  string quantity = 2;
  int32 tradeType = 3;
  int64 time = 4;
}

message PublicDealsV3Api {
  repeated PublicAggreDealsV3ApiItem deals = 1;
}

message PublicLimitDepthsV3Api {
  repeated DepthLevel asks = 1;
  repeated DepthLevel bids = 2;
}

message PublicIncreaseDepthsV3Api {
  repeated DepthLevel asks = 1;
  repeated DepthLevel bids = 2;
}

message PublicAggreDepthsV3Api {
  repeated DepthLevel asks = 1;
  repeated DepthLevel bids = 2;
}

message DepthLevel {
  string price = 1;
  string quantity = 2;
}

message PublicMiniTickerV3Api {}
message PublicMiniTickersV3Api {}
message PublicBookTickerBatchV3Api {}
message PublicIncreaseDepthsBatchV3Api {}
`;

const wrapperType = protobuf.parse(MEXC_PROTO).root.lookupType('PushDataV3ApiWrapper');

export interface MexcWsOptions {
  symbols: string[];
  onEvent: (event: MarketEvent) => void;
  onStatus: (status: 'connecting' | 'connected' | 'error' | 'idle') => void;
}

const toNumber = (value: number | LongLike | undefined): number => {
  if (value === undefined) return Date.now();
  if (typeof value === 'number') return value;
  if (typeof value.toNumber === 'function') return value.toNumber();
  return Date.now();
};

const chunks = <T>(values: T[], size: number): T[][] => {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
};

export class MexcWsClient {
  private sockets: WebSocket[] = [];

  constructor(private options: MexcWsOptions) {}

  connect(): void {
    this.close();
    this.options.onStatus('connecting');
    chunks(this.options.symbols, SYMBOLS_PER_SHARD).forEach((symbols) => this.openShard(symbols));
  }

  close(): void {
    this.sockets.forEach((socket) => {
      if (socket.readyState <= WebSocket.OPEN) socket.close();
    });
    this.sockets = [];
  }

  sendPing(): void {
    this.sockets.forEach((socket) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ method: 'PING' }));
    });
  }

  private openShard(symbols: string[]): void {
    const socket = new WebSocket(MEXC_WS);
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => {
      this.options.onStatus('connected');
      const params = symbols.flatMap((symbol) => [
        `spot@public.aggre.bookTicker.v3.api.pb@100ms@${symbol}`,
        `spot@public.aggre.deals.v3.api.pb@100ms@${symbol}`,
        `spot@public.limit.depth.v3.api.pb@${symbol}@5`
      ]);
      socket.send(JSON.stringify({ method: 'SUBSCRIPTION', params }));
    };
    socket.onerror = () => this.options.onStatus('error');
    socket.onclose = () => this.options.onStatus('idle');
    socket.onmessage = (message) => this.handleMessage(message.data);
    this.sockets.push(socket);
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw === 'string') return;
    const buffer = raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw instanceof Blob ? undefined : undefined;
    if (!buffer) return;

    const decoded = wrapperType.decode(buffer) as unknown as MexcDecodedMessage;
    const timestamp = toNumber(decoded.sendTime);
    const symbol = decoded.symbol;
    if (!symbol) return;

    const decodedBookTicker = decoded.publicAggreBookTicker ?? decoded.publicBookTicker;
    if (decodedBookTicker) {
      const book = decodedBookTicker;
      const bidPrice = Number(book.bidPrice ?? 0);
      const askPrice = Number(book.askPrice ?? 0);
      const ticker: MarketTicker = {
        symbol,
        exchange: 'mexc',
        lastPrice: bidPrice > 0 && askPrice > 0 ? (bidPrice + askPrice) / 2 : Math.max(bidPrice, askPrice),
        bidPrice,
        askPrice,
        bidQty: Number(book.bidQuantity ?? 0),
        askQty: Number(book.askQuantity ?? 0),
        volume24h: 0,
        quoteVolume24h: 0,
        priceChangePercent: 0,
        updatedAt: timestamp
      };
      this.options.onEvent({ type: 'ticker', exchange: 'mexc', payload: ticker });
      this.options.onEvent({
        type: 'orderbook',
        exchange: 'mexc',
        payload: {
          symbol,
          exchange: 'mexc',
          bids: [{ price: bidPrice, quantity: Number(book.bidQuantity ?? 0) }],
          asks: [{ price: askPrice, quantity: Number(book.askQuantity ?? 0) }],
          updatedAt: timestamp
        }
      });
    }

    if (decoded.publicLimitDepths) {
      const depth: OrderbookSnapshot = {
        symbol,
        exchange: 'mexc',
        bids: (decoded.publicLimitDepths.bids ?? []).map((level) => ({
          price: Number(level.price ?? 0),
          quantity: Number(level.quantity ?? 0)
        })),
        asks: (decoded.publicLimitDepths.asks ?? []).map((level) => ({
          price: Number(level.price ?? 0),
          quantity: Number(level.quantity ?? 0)
        })),
        updatedAt: timestamp
      };
      this.options.onEvent({ type: 'orderbook', exchange: 'mexc', payload: depth });
    }

    const deals = decoded.publicAggreDeals?.deals ?? decoded.publicDeals?.deals ?? [];
    for (const deal of deals) {
      const trade: TradeEvent = {
        symbol,
        exchange: 'mexc',
        price: Number(deal.price ?? 0),
        quantity: Number(deal.quantity ?? 0),
        side: deal.tradeType === 2 ? 'sell' : 'buy',
        tradeTime: toNumber(deal.time) || timestamp
      };
      this.options.onEvent({ type: 'trade', exchange: 'mexc', payload: trade });
    }
  }
}
