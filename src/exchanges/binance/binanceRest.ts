import type { MarketTicker, OrderbookSnapshot } from '../../core/types/market';
import { publicRestHeaders } from '../../antiDetection/headers';
import type { BinanceDepthResponse, BinanceRestTicker24h } from './binanceTypes';

const BINANCE_REST_ENDPOINTS = [
  'https://api.binance.com',
  'https://api1.binance.com',
  'https://api2.binance.com',
  'https://api3.binance.com'
];
const REQUEST_TIMEOUT_MS = 7_000;

const timeoutSignal = (): AbortSignal | undefined =>
  typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
    ? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    : undefined;

const fetchBinanceJson = async <T>(path: string): Promise<T> => {
  const errors: string[] = [];
  for (const endpoint of BINANCE_REST_ENDPOINTS) {
    try {
      const response = await fetch(`${endpoint}${path}`, {
        headers: publicRestHeaders(),
        signal: timeoutSignal()
      });
      if (!response.ok) {
        errors.push(`${endpoint}: ${response.status}`);
        continue;
      }
      return (await response.json()) as T;
    } catch (error) {
      errors.push(`${endpoint}: ${(error as Error).message}`);
    }
  }
  throw new Error(`Binance REST failed for ${path}: ${errors.join(' | ')}`);
};

export const fetchBinance24hTickers = async (): Promise<MarketTicker[]> => {
  const payload = await fetchBinanceJson<BinanceRestTicker24h[]>('/api/v3/ticker/24hr');
  const now = Date.now();
  return payload
    .filter((ticker) => ticker.symbol.endsWith('USDT'))
    .map((ticker) => ({
      symbol: ticker.symbol,
      exchange: 'binance',
      lastPrice: Number(ticker.lastPrice),
      bidPrice: Number(ticker.bidPrice),
      askPrice: Number(ticker.askPrice),
      bidQty: 0,
      askQty: 0,
      volume24h: Number(ticker.quoteVolume),
      quoteVolume24h: Number(ticker.quoteVolume),
      priceChangePercent: Number(ticker.priceChangePercent),
      updatedAt: now
    }));
};

export const fetchBinanceDepth = async (symbol: string, limit = 20): Promise<OrderbookSnapshot> => {
  const payload = await fetchBinanceJson<BinanceDepthResponse>(`/api/v3/depth?symbol=${symbol}&limit=${limit}`);
  return {
    symbol,
    exchange: 'binance',
    bids: payload.bids.map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) })),
    asks: payload.asks.map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) })),
    updatedAt: Date.now()
  };
};
