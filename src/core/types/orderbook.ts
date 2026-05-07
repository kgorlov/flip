export type OrderbookHealth = 'BAD' | 'NORMAL' | 'GOOD';

export interface OrderbookPressure {
  symbol: string;
  bidPressure: number;
  askPressure: number;
  imbalance: number;
  wallStrength: number;
  spoofingRisk: number;
  aggressiveOrderFlow: number;
  health: OrderbookHealth;
  updatedAt: number;
}
