import type { FeeRateProfile } from '../../core/types/feeLeverage';
import type { MarketTicker, OrderbookSnapshot } from '../../core/types/market';
import { publicRestHeaders } from '../../antiDetection/headers';
import type { MexcDepthResponse, MexcRestTicker24h } from './mexcTypes';

const MEXC_REST = 'https://api.mexc.com';
const COMMISSION_RATE_TO_BPS = 10_000;

interface MexcExchangeInfoResponse {
  symbols?: Array<{
    symbol: string;
    makerCommission?: string;
    takerCommission?: string;
  }>;
}

export const fetchMexc24hTickers = async (): Promise<MarketTicker[]> => {
  const response = await fetch(`${MEXC_REST}/api/v3/ticker/24hr`, { headers: publicRestHeaders() });
  if (!response.ok) throw new Error(`MEXC ticker bootstrap failed: ${response.status}`);
  const payload = (await response.json()) as MexcRestTicker24h[];
  const now = Date.now();
  return payload
    .filter((ticker) => ticker.symbol.endsWith('USDT'))
    .map((ticker) => ({
      symbol: ticker.symbol,
      exchange: 'mexc',
      lastPrice: Number(ticker.lastPrice),
      bidPrice: Number(ticker.bidPrice ?? ticker.lastPrice),
      askPrice: Number(ticker.askPrice ?? ticker.lastPrice),
      bidQty: 0,
      askQty: 0,
      volume24h: Number(ticker.quoteVolume ?? ticker.volume),
      quoteVolume24h: Number(ticker.quoteVolume ?? ticker.volume),
      priceChangePercent: Number(ticker.priceChangePercent ?? 0),
      updatedAt: now
    }));
};

export const fetchMexcDepth = async (symbol: string, limit = 20): Promise<OrderbookSnapshot> => {
  const response = await fetch(`${MEXC_REST}/api/v3/depth?symbol=${symbol}&limit=${limit}`, {
    headers: publicRestHeaders()
  });
  if (!response.ok) throw new Error(`MEXC depth failed for ${symbol}: ${response.status}`);
  const payload = (await response.json()) as MexcDepthResponse;
  return {
    symbol,
    exchange: 'mexc',
    bids: payload.bids.map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) })),
    asks: payload.asks.map(([price, quantity]) => ({ price: Number(price), quantity: Number(quantity) })),
    updatedAt: Date.now()
  };
};

const normalizeMexcSpotFeeProfile = (row: NonNullable<MexcExchangeInfoResponse['symbols']>[number]): [string, FeeRateProfile] => [
  row.symbol,
  {
    makerFeeBps: Number(row.makerCommission ?? 0) * COMMISSION_RATE_TO_BPS,
    takerFeeBps: Number(row.takerCommission ?? 0.0005) * COMMISSION_RATE_TO_BPS
  }
];

const fetchMexcSpotFeeBatch = async (symbols: string[]): Promise<Array<[string, FeeRateProfile]>> => {
  const query = symbols.length === 1 ? `symbol=${symbols[0]}` : `symbols=${symbols.join(',')}`;
  const response = await fetch(`${MEXC_REST}/api/v3/exchangeInfo?${query}`, {
    headers: publicRestHeaders()
  });
  if (!response.ok) return [];
  const payload = (await response.json()) as MexcExchangeInfoResponse;
  return payload.symbols?.map(normalizeMexcSpotFeeProfile) ?? [];
};

export const fetchMexcSpotFeeProfiles = async (symbols: string[]): Promise<Map<string, FeeRateProfile>> => {
  const fees = new Map<string, FeeRateProfile>();
  const uniqueSymbols = [...new Set(symbols)].filter((symbol) => symbol.endsWith('USDT'));
  const batchSize = 20;

  for (let index = 0; index < uniqueSymbols.length; index += batchSize) {
    const batch = uniqueSymbols.slice(index, index + batchSize);
    const results = await fetchMexcSpotFeeBatch(batch);
    results.forEach(([symbol, profile]) => fees.set(symbol, profile));
  }

  return fees;
};
