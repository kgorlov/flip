import { BadgePercent, Gauge } from 'lucide-react';
import type { FeeLeverageProfile } from '../../core/types/feeLeverage';

export default function FeeLeverageBadges({ profile }: { profile?: FeeLeverageProfile }) {
  const zeroFeeLabel = profile?.zeroFeeExchanges.length
    ? `0FEE ${profile.zeroFeeExchanges.map((exchange) => exchange.toUpperCase()).join('/')}`
    : `FEE ${(profile?.effectiveTakerFeeBps ?? 0).toFixed(0)}bps`;
  const exchangeMaxLeverage = profile?.exchangeMaxLeverage ?? 1;
  const recommendedLeverage = profile?.maxRecommendedLeverage ?? 1;
  const recommendedClass =
    profile?.leverageRisk === 'HIGH'
      ? 'border-radar-red/35 bg-radar-red/10 text-radar-red'
      : profile?.leverageRisk === 'MEDIUM'
        ? 'border-radar-yellow/35 bg-radar-yellow/10 text-radar-yellow'
        : 'border-radar-blue/35 bg-radar-blue/10 text-radar-blue';

  return (
    <>
      <span
        className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-xs font-semibold ${
          profile?.zeroFeePriority
            ? 'border-radar-green/35 bg-radar-green/10 text-radar-green'
            : 'border-white/10 bg-white/5 text-slate-400'
        }`}
      >
        <BadgePercent size={13} />
        {zeroFeeLabel}
      </span>
      <span className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-white/10 bg-white/5 px-2 text-xs font-semibold text-slate-200">
        <Gauge size={13} />
        MAX {exchangeMaxLeverage}x
      </span>
      <span className={`inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-xs font-semibold ${recommendedClass}`}>
        <Gauge size={13} />
        CAP {recommendedLeverage}x
      </span>
    </>
  );
}
