export interface ActivitySnapshot {
  symbol: string;
  score: number;
  tradesPerMinute: number;
  tradeVelocity: number;
  volumeAcceleration: number;
  orderbookUpdatesPerMinute: number;
  buyPressure: number;
  sellPressure: number;
  updatedAt: number;
}
