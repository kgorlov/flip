import { Pause, Play, RefreshCcw, Signal } from 'lucide-react';
import type { ScannerStatus as ScannerStatusType } from '../../core/types/market';
import { formatDuration } from '../../core/utils/formatters';

const statusClass = (status: ScannerStatusType['binance']): string => {
  if (status === 'connected') return 'bg-radar-green';
  if (status === 'connecting' || status === 'reconnecting') return 'bg-radar-yellow';
  if (status === 'stale' || status === 'error') return 'bg-radar-red';
  return 'bg-slate-500';
};

export default function ScannerStatus({
  status,
  onStart,
  onStop,
  onMockToggle
}: {
  status: ScannerStatusType;
  onStart: () => void;
  onStop: () => void;
  onMockToggle: () => void;
}) {
  const ageLabel = status.lastUpdateAt > 0 ? formatDuration(Date.now() - status.lastUpdateAt) : 'warming';

  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Scanner status</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Signal size={16} className="text-radar-green" />
            {status.running ? 'Realtime radar online' : 'Scanner paused'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button title="Start scanner" onClick={onStart} className="grid h-9 w-9 place-items-center rounded-md border border-radar-green/25 bg-radar-green/10 text-radar-green">
            <Play size={15} />
          </button>
          <button title="Pause scanner" onClick={onStop} className="grid h-9 w-9 place-items-center rounded-md border border-radar-red/25 bg-radar-red/10 text-radar-red">
            <Pause size={15} />
          </button>
          <button title="Toggle mock mode" onClick={onMockToggle} className="grid h-9 w-9 place-items-center rounded-md border border-radar-blue/25 bg-radar-blue/10 text-radar-blue">
            <RefreshCcw size={15} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-3 text-xs">
        <div className="rounded-md border border-white/10 bg-white/5 p-3">
          <div className="mb-2 flex items-center gap-2 text-slate-400"><span className={`h-2 w-2 rounded-full ${statusClass(status.binance)}`} /> Binance</div>
          <div className="font-semibold text-slate-100">{status.binance}</div>
        </div>
        <div className="rounded-md border border-white/10 bg-white/5 p-3">
          <div className="mb-2 flex items-center gap-2 text-slate-400"><span className={`h-2 w-2 rounded-full ${statusClass(status.mexc)}`} /> MEXC</div>
          <div className="font-semibold text-slate-100">{status.mexc}</div>
        </div>
        <div className="rounded-md border border-white/10 bg-white/5 p-3">
          <div className="mb-2 text-slate-400">Latency</div>
          <div className="font-semibold text-slate-100">{status.internalLatencyMs.toFixed(1)}ms</div>
        </div>
        <div className="rounded-md border border-white/10 bg-white/5 p-3">
          <div className="mb-2 text-slate-400">Mode</div>
          <div className="font-semibold text-slate-100">{status.mockMode ? 'mock' : 'live'} · {ageLabel}</div>
        </div>
      </div>
    </div>
  );
}
