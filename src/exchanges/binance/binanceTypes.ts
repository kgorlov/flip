export interface BinanceBookTickerEvent {
  u: number;
  s: string;
  b: string;
  B: string;
  a: string;
  A: string;
}

export interface BinanceAggTradeEvent {
  e: 'aggTrade';
  E: number;
  s: string;
  p: string;
  q: string;
  T: number;
  m: boolean;
}

export interface BinanceTickerEvent {
  e: '24hrTicker';
  E: number;
  s: string;
  c: string;
  b: string;
  B: string;
  a: string;
  A: string;
  v: string;
  q: string;
  P: string;
}

export interface BinanceStreamMessage<T> {
  stream: string;
  data: T;
}

export interface BinanceRestTicker24h {
  symbol: string;
  lastPrice: string;
  bidPrice: string;
  askPrice: string;
  volume: string;
  quoteVolume: string;
  priceChangePercent: string;
}

export interface BinanceDepthResponse {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
}
