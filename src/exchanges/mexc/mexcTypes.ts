export interface MexcRestTicker24h {
  symbol: string;
  lastPrice: string;
  bidPrice?: string;
  askPrice?: string;
  volume: string;
  quoteVolume?: string;
  priceChangePercent?: string;
}

export interface MexcDepthResponse {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
}

export interface MexcDecodedMessage {
  channel?: string;
  symbol?: string;
  sendTime?: number | LongLike;
  publicAggreDeals?: {
    deals?: Array<{
      price?: string;
      quantity?: string;
      tradeType?: number;
      time?: number | LongLike;
    }>;
  };
  publicDeals?: {
    deals?: Array<{
      price?: string;
      quantity?: string;
      tradeType?: number;
      time?: number | LongLike;
    }>;
  };
  publicAggreBookTicker?: {
    bidPrice?: string;
    bidQuantity?: string;
    askPrice?: string;
    askQuantity?: string;
  };
  publicBookTicker?: {
    bidPrice?: string;
    bidQuantity?: string;
    askPrice?: string;
    askQuantity?: string;
  };
  publicLimitDepths?: {
    asks?: Array<{ price?: string; quantity?: string }>;
    bids?: Array<{ price?: string; quantity?: string }>;
  };
}

export interface LongLike {
  toNumber?: () => number;
  low?: number;
  high?: number;
}
