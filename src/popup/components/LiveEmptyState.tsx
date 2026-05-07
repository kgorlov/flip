import { RadioTower } from 'lucide-react';
import type { ScannerStatus } from '../../core/types/market';
import { formatClockTime } from '../../core/utils/formatters';

export default function LiveEmptyState({
  status,
  title,
  description
}: {
  status: ScannerStatus;
  title: string;
  description: string;
}) {
  const lastUpdate = status.lastUpdateAt > 0 ? formatClockTime(status.lastUpdateAt) : 'waiting';

  return (
    <div className="glass-panel rounded-lg p-6">
      <div className="flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-radar-blue/25 bg-radar-blue/10 text-radar-blue">
          <RadioTower size={20} />
        </div>
        <div className="min-w-0">
          <div className="text-lg font-bold text-slate-50">{title}</div>
          <div className="mt-2 text-sm text-slate-400">{description}</div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-xs">
            <StatusPill label="Binance" value={status.binance} />
            <StatusPill label="MEXC" value={status.mexc} />
            <StatusPill label="Mode" value={status.mockMode ? 'mock' : 'live'} />
            <StatusPill label="Last tick" value={lastUpdate} />
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-white/5 p-3">
      <div className="text-slate-500">{label}</div>
      <div className="mt-1 truncate font-semibold text-slate-100">{value}</div>
    </div>
  );
}
