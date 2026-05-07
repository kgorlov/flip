export interface MomentumSnapshot {
  symbol: string;
  strength: number;
  directionBias: -1 | 0 | 1;
  ignition: number;
  continuation: number;
  spreadExpansionSpeed: number;
  tradeAggression: number;
  updatedAt: number;
}
