export default function OrderbookPressureCard({
  buyPressure,
  sellPressure,
  imbalance
}: {
  buyPressure: number;
  sellPressure: number;
  imbalance: number;
}) {
  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="metric-label">Orderbook pressure</div>
      <div className="mt-3 space-y-4">
        <PressureRow label="Buy pressure" value={buyPressure} color="bg-radar-green" />
        <PressureRow label="Sell pressure" value={sellPressure} color="bg-radar-red" />
        <div className="rounded-md border border-white/10 bg-white/5 p-3">
          <div className="text-xs text-slate-400">Imbalance</div>
          <div className={imbalance >= 0 ? 'mt-1 text-xl font-bold text-radar-green' : 'mt-1 text-xl font-bold text-radar-red'}>{imbalance.toFixed(1)}</div>
        </div>
      </div>
    </div>
  );
}

function PressureRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-semibold text-slate-100">{value.toFixed(0)}%</span>
      </div>
      <div className="h-2 rounded-full bg-white/10">
        <div className={`h-2 rounded-full ${color}`} style={{ width: `${Math.max(4, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}
