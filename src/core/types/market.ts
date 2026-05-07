export type ExchangeId = 'binance' | 'mexc';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'stale' | 'reconnecting' | 'error';

export interface MarketTicker {
  symbol: string;
  exchange: ExchangeId;
  lastPrice: number;
  bidPrice: number;
  askPrice: number;
  bidQty: number;
  askQty: number;
  volume24h: number;
  quoteVolume24h: number;
  priceChangePercent: number;
  updatedAt: number;
}

export interface TradeEvent {
  symbol: string;
  exchange: ExchangeId;
  price: number;
  quantity: number;
  side: 'buy' | 'sell';
  tradeTime: number;
}

export interface OrderbookLevel {
  price: number;
  quantity: number;
}

export interface OrderbookSnapshot {
  symbol: string;
  exchange: ExchangeId;
  bids: OrderbookLevel[];
  asks: OrderbookLevel[];
  updatedAt: number;
}

export type MarketEvent =
  | { type: 'ticker'; exchange: ExchangeId; payload: MarketTicker }
  | { type: 'trade'; exchange: ExchangeId; payload: TradeEvent }
  | { type: 'orderbook'; exchange: ExchangeId; payload: OrderbookSnapshot };

export interface ExchangeMarketState {
  ticker?: MarketTicker;
  orderbook?: OrderbookSnapshot;
  lastTrade?: TradeEvent;
  lastEventAt: number;
}

export interface CrossMarketState {
  symbol: string;
  binance: ExchangeMarketState;
  mexc: ExchangeMarketState;
}

export interface MarketHistoryPoint {
  time: number;
  binancePrice: number;
  mexcPrice: number;
  spreadPercent: number;
  priceGap: number;
}

export interface MarketRow {
  symbol: string;
  binancePrice: number;
  mexcPrice: number;
  spreadPercent: number;
  volume24h: number;
  tradesPerMinute: number;
  activityScore: number;
  liquidityScore: number;
  orderbooks?: {
    binance?: OrderbookSnapshot;
    mexc?: OrderbookSnapshot;
  };
  history?: MarketHistoryPoint[];
  updatedAt: number;
}

export interface ScannerStatus {
  running: boolean;
  mockMode: boolean;
  lastUpdateAt: number;
  binance: ConnectionStatus;
  mexc: ConnectionStatus;
  symbols: string[];
  internalLatencyMs: number;
  reconnects: number;
}
