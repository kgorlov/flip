import {
  DEFAULT_EXCHANGE_LEVERAGE_CAPS,
  DEFAULT_FALLBACK_MAX_LEVERAGE,
  DEFAULT_FEE_BPS,
  DEFAULT_ZERO_FEE_SYMBOLS
} from '../core/config/feeLeverageDefaults';
import type { ExchangeId } from '../core/types/market';
import type { Opportunity } from '../core/types/opportunity';
import type { FeeLegProfile, FeeLeverageProfile, FeeRateProfile, LeverageRisk } from '../core/types/feeLeverage';
import type { VolatilityLevel } from '../core/types/volatility';
import { clamp } from '../core/utils/math';

interface FeeLeverageInput {
  symbol: string;
  direction: Opportunity['direction'];
  finalScore: number;
  spreadPercent: number;
  liquidityScore: number;
  activityScore: number;
  volatilityScore: VolatilityLevel;
  estimatedExecutionRisk: Opportunity['estimatedExecutionRisk'];
  exchangeMaxLeverage?: number;
  feeOverrides?: Partial<Record<ExchangeId, FeeRateProfile>>;
}

const exchangeForLegs = (
  direction: Opportunity['direction']
): { buyExchange: ExchangeId; sellExchange: ExchangeId } =>
  direction === 'BUY_BINANCE_SELL_MEXC'
    ? { buyExchange: 'binance', sellExchange: 'mexc' }
    : { buyExchange: 'mexc', sellExchange: 'binance' };

const isZeroFeeSymbol = (exchange: ExchangeId, symbol: string): boolean => {
  const symbols = DEFAULT_ZERO_FEE_SYMBOLS[exchange];
  return symbols.includes('*') || symbols.includes(symbol);
};

const legProfile = (
  exchange: ExchangeId,
  symbol: string,
  feeOverrides?: Partial<Record<ExchangeId, FeeRateProfile>>
): FeeLegProfile => {
  const defaultRate = DEFAULT_FEE_BPS[exchange];
  const overrideRate = feeOverrides?.[exchange];
  const makerFeeBps = overrideRate?.makerFeeBps ?? defaultRate.makerFeeBps;
  const takerFeeBps = isZeroFeeSymbol(exchange, symbol)
    ? 0
    : (overrideRate?.takerFeeBps ?? defaultRate.takerFeeBps);
  const zeroFee = takerFeeBps <= 0;
  return {
    exchange,
    zeroFee,
    zeroMakerFee: makerFeeBps <= 0,
    takerFeeBps,
    makerFeeBps
  };
};

const volatilityCap = (level: VolatilityLevel): number => {
  if (level === 'EXTREME') return 2;
  if (level === 'HIGH') return 4;
  if (level === 'MEDIUM') return 8;
  return 12;
};

const riskCap = (risk: Opportunity['estimatedExecutionRisk']): number => {
  if (risk === 'HIGH') return 1;
  if (risk === 'MEDIUM') return 5;
  return 12;
};

const leverageRiskFor = (leverage: number): LeverageRisk => {
  if (leverage >= 8) return 'HIGH';
  if (leverage >= 4) return 'MEDIUM';
  return 'LOW';
};

export const analyzeFeeLeverage = (input: FeeLeverageInput): FeeLeverageProfile => {
  const { buyExchange, sellExchange } = exchangeForLegs(input.direction);
  const buyLeg = legProfile(buyExchange, input.symbol, input.feeOverrides);
  const sellLeg = legProfile(sellExchange, input.symbol, input.feeOverrides);
  const zeroFeeExchanges = [buyLeg, sellLeg]
    .filter((leg) => leg.zeroFee)
    .map((leg) => leg.exchange);
  const effectiveTakerFeeBps = buyLeg.takerFeeBps + sellLeg.takerFeeBps;
  const feePriorityBoost = zeroFeeExchanges.length === 2 ? 8 : zeroFeeExchanges.length === 1 ? 4 : 0;
  const exchangeMaxLeverage =
    input.exchangeMaxLeverage ??
    DEFAULT_EXCHANGE_LEVERAGE_CAPS[input.symbol] ??
    DEFAULT_FALLBACK_MAX_LEVERAGE;
  const edgeLeverageCap = clamp(1 + Math.max(0, input.spreadPercent - effectiveTakerFeeBps / 100) * 4, 1, 12);
  const liquidityCap = clamp(1 + (input.liquidityScore / 100) * 11, 1, 12);
  const activityCap = clamp(1 + (input.activityScore / 100) * 9, 1, 10);
  const scoreCap = clamp(1 + (input.finalScore / 100) * 11, 1, 12);
  const maxRecommendedLeverage = Math.max(
    1,
    Math.floor(
      Math.min(
        exchangeMaxLeverage,
        riskCap(input.estimatedExecutionRisk),
        volatilityCap(input.volatilityScore),
        edgeLeverageCap,
        liquidityCap,
        activityCap,
        scoreCap
      )
    )
  );

  return {
    zeroFeePriority: zeroFeeExchanges.length > 0,
    zeroFeeExchanges,
    buyLeg,
    sellLeg,
    effectiveTakerFeeBps,
    feePriorityBoost,
    exchangeMaxLeverage,
    maxRecommendedLeverage,
    leverageRisk: leverageRiskFor(maxRecommendedLeverage)
  };
};
