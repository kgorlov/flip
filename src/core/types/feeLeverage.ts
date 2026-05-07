import type { ExchangeId } from './market';

export type LeverageRisk = 'LOW' | 'MEDIUM' | 'HIGH';

export interface FeeRateProfile {
  makerFeeBps: number;
  takerFeeBps: number;
}

export interface FeeLegProfile {
  exchange: ExchangeId;
  zeroFee: boolean;
  zeroMakerFee: boolean;
  takerFeeBps: number;
  makerFeeBps: number;
}

export interface FeeLeverageProfile {
  zeroFeePriority: boolean;
  zeroFeeExchanges: ExchangeId[];
  buyLeg: FeeLegProfile;
  sellLeg: FeeLegProfile;
  effectiveTakerFeeBps: number;
  feePriorityBoost: number;
  exchangeMaxLeverage: number;
  maxRecommendedLeverage: number;
  leverageRisk: LeverageRisk;
}
