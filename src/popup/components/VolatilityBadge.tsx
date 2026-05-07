import type { VolatilityLevel } from '../../core/types/volatility';

const styles: Record<VolatilityLevel, string> = {
  LOW: 'border-radar-blue/30 bg-radar-blue/10 text-radar-blue',
  MEDIUM: 'border-radar-yellow/35 bg-radar-yellow/10 text-radar-yellow',
  HIGH: 'border-radar-green/35 bg-radar-green/10 text-radar-green',
  EXTREME: 'border-radar-red/40 bg-radar-red/10 text-radar-red'
};

export default function VolatilityBadge({ value }: { value: VolatilityLevel }) {
  return <span className={`inline-flex h-7 items-center rounded-md border px-2 text-xs font-semibold ${styles[value]}`}>{value}</span>;
}
