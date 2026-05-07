import type { Opportunity } from '../../core/types/opportunity';

const styles: Record<Opportunity['estimatedExecutionRisk'], string> = {
  LOW: 'border-radar-green/35 bg-radar-green/10 text-radar-green',
  MEDIUM: 'border-radar-yellow/35 bg-radar-yellow/10 text-radar-yellow',
  HIGH: 'border-radar-red/40 bg-radar-red/10 text-radar-red'
};

export default function RiskBadge({ value }: { value: Opportunity['estimatedExecutionRisk'] }) {
  return <span className={`inline-flex h-7 items-center rounded-md border px-2 text-xs font-semibold ${styles[value]}`}>{value}</span>;
}
