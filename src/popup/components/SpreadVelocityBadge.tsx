import { Gauge } from 'lucide-react';

export default function SpreadVelocityBadge({ velocity }: { velocity: number }) {
  const hot = Math.abs(velocity) >= 0.35;
  return (
    <span
      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-semibold ${
        hot ? 'border-radar-green/35 bg-radar-green/10 text-radar-green' : 'border-radar-blue/25 bg-radar-blue/10 text-radar-blue'
      }`}
    >
      <Gauge size={13} />
      {velocity.toFixed(2)}/s
    </span>
  );
}
