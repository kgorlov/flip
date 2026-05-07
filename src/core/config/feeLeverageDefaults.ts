export const DEFAULT_FEE_BPS = {
  binance: {
    makerFeeBps: 10,
    takerFeeBps: 10
  },
  mexc: {
    makerFeeBps: 0,
    takerFeeBps: 5
  }
} as const;

export const DEFAULT_ZERO_FEE_SYMBOLS = {
  binance: ['BTCFDUSD', 'ETHFDUSD', 'BNBFDUSD', 'SOLFDUSD'],
  mexc: []
} as const;

export const DEFAULT_EXCHANGE_LEVERAGE_CAPS: Record<string, number> = {
  BTCUSDT: 125,
  ETHUSDT: 100,
  BNBUSDT: 75,
  SOLUSDT: 75,
  XRPUSDT: 75,
  DOGEUSDT: 50,
  ADAUSDT: 50,
  AVAXUSDT: 50,
  LINKUSDT: 50,
  SUIUSDT: 50
};

export const DEFAULT_FALLBACK_MAX_LEVERAGE = 25;
