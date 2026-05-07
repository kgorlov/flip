import { Keyboard, RotateCcw, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type ScannerSettings } from '../../core/config/defaultSettings';
import {
  eventToHotkeyBinding,
  HOTKEY_ACTION_COPY,
  HOTKEY_ACTION_LABELS,
  type HotkeyAction,
  type HotkeySettings
} from '../../core/types/hotkeys';
import { useHotkeyStore } from '../../store/hotkeyStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useMarketStore } from '../../store/marketStore';

const HOTKEY_ACTIONS: HotkeyAction[] = [
  'OPEN_LONG',
  'OPEN_SHORT',
  'CLOSE_ALL_POSITIONS',
  'TOGGLE_CHART_FOLLOW'
];

export default function SettingsPage() {
  const settings = useSettingsStore((state) => state.settings);
  const load = useSettingsStore((state) => state.load);
  const save = useSettingsStore((state) => state.save);
  const refresh = useMarketStore((state) => state.refresh);
  const applyScannerSettings = useMarketStore((state) => state.updateSettings);
  const hotkeySettings = useHotkeyStore((state) => state.settings);
  const hydrateHotkeys = useHotkeyStore((state) => state.hydrate);
  const updateHotkeySettings = useHotkeyStore((state) => state.updateSettings);
  const updateHotkeyBinding = useHotkeyStore((state) => state.updateBinding);
  const resetHotkeys = useHotkeyStore((state) => state.reset);
  const [draft, setDraft] = useState<ScannerSettings>(settings);
  const [recordingAction, setRecordingAction] = useState<HotkeyAction>();

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void hydrateHotkeys();
  }, [hydrateHotkeys]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (!recordingAction) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        setRecordingAction(undefined);
        return;
      }

      const binding = eventToHotkeyBinding(recordingAction, event);
      if (!binding) return;

      void updateHotkeyBinding(recordingAction, binding);
      setRecordingAction(undefined);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [recordingAction, updateHotkeyBinding]);

  const update = <K extends keyof ScannerSettings>(key: K, value: ScannerSettings[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const persist = async () => {
    await applyScannerSettings(draft);
    await save(draft);
    await refresh();
  };

  return (
    <div className="grid grid-cols-[1fr_0.7fr] gap-4">
      <div className="glass-panel rounded-lg p-5">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <div className="metric-label">Scanner settings</div>
            <div className="text-sm font-semibold text-slate-100">Realtime filters and timing</div>
          </div>
          <button onClick={() => void persist()} className="inline-flex h-9 items-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 px-3 text-sm font-semibold text-radar-green">
            <Save size={15} />
            Save
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <NumberField label="Min spread %" value={draft.minSpreadPercent} step={0.1} onChange={(value) => update('minSpreadPercent', value)} />
          <SelectField label="Min volatility" value={draft.minVolatility} onChange={(value) => update('minVolatility', value)} />
          <NumberField label="Min activity" value={draft.minActivityScore} step={1} onChange={(value) => update('minActivityScore', value)} />
          <NumberField label="Min liquidity" value={draft.minLiquidityScore} step={1} onChange={(value) => update('minLiquidityScore', value)} />
          <NumberField label="Trades/min" value={draft.minTradesPerMinute} step={1} onChange={(value) => update('minTradesPerMinute', value)} />
          <NumberField label="24h volume" value={draft.minVolume24h} step={100000} onChange={(value) => update('minVolume24h', value)} />
          <NumberField label="Scan interval ms" value={draft.scanIntervalMs} step={50} onChange={(value) => update('scanIntervalMs', value)} />
          <NumberField label="Reconnect timeout ms" value={draft.reconnectTimeoutMs} step={1000} onChange={(value) => update('reconnectTimeoutMs', value)} />
          <NumberField label="Max opportunities" value={draft.maxDisplayedOpportunities} step={1} onChange={(value) => update('maxDisplayedOpportunities', value)} />
          <NumberField label="Persistence ms" value={draft.persistenceThresholdMs} step={100} onChange={(value) => update('persistenceThresholdMs', value)} />
        </div>
      </div>

      <div className="space-y-4">
        <div className="glass-panel rounded-lg p-5">
          <div className="metric-label">Mode</div>
          <label className="mt-4 flex items-center justify-between rounded-md border border-white/10 bg-white/5 p-4 text-sm">
            <span className="font-semibold text-slate-100">Mock market feed</span>
            <input type="checkbox" checked={draft.mockMode} onChange={(event) => update('mockMode', event.target.checked)} className="h-5 w-5 accent-radar-green" />
          </label>
        </div>
        <HotkeyPanel
          settings={hotkeySettings}
          recordingAction={recordingAction}
          onRecord={setRecordingAction}
          onToggleEnabled={(enabled) => void updateHotkeySettings({ enabled })}
          onToggleFollow={(chartAutoFollow) => void updateHotkeySettings({ chartAutoFollow })}
          onReset={() => {
            setRecordingAction(undefined);
            void resetHotkeys();
          }}
        />
        <div className="glass-panel rounded-lg p-5">
          <div className="metric-label">Scan universe</div>
          <textarea
            value={draft.symbols.join('\n')}
            onChange={(event) =>
              update(
                'symbols',
                event.target.value
                  .split(/\s+/)
                  .map((symbol) => symbol.trim().toUpperCase())
                  .filter(Boolean)
              )
            }
            className="mt-4 h-[330px] w-full resize-none rounded-md border border-white/10 bg-black/20 p-3 font-mono text-xs text-slate-100 outline-none focus:border-radar-blue/50"
          />
        </div>
      </div>
    </div>
  );
}

function HotkeyPanel({
  settings,
  recordingAction,
  onRecord,
  onToggleEnabled,
  onToggleFollow,
  onReset
}: {
  settings: HotkeySettings;
  recordingAction?: HotkeyAction;
  onRecord: (action?: HotkeyAction) => void;
  onToggleEnabled: (enabled: boolean) => void;
  onToggleFollow: (enabled: boolean) => void;
  onReset: () => void;
}) {
  return (
    <div className="glass-panel rounded-lg p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Hotkeys</div>
          <div className="text-sm font-semibold text-slate-100">Sandbox keyboard control</div>
        </div>
        <Keyboard size={18} className="text-radar-blue" />
      </div>

      <label className="flex items-center justify-between rounded-md border border-white/10 bg-white/5 p-3 text-sm">
        <span className="font-semibold text-slate-100">Enable shortcuts</span>
        <input type="checkbox" checked={settings.enabled} onChange={(event) => onToggleEnabled(event.target.checked)} className="h-5 w-5 accent-radar-green" />
      </label>
      <label className="mt-3 flex items-center justify-between rounded-md border border-radar-blue/20 bg-radar-blue/10 p-3 text-sm">
        <span className="font-semibold text-slate-100">Chart auto-follow</span>
        <input type="checkbox" checked={settings.chartAutoFollow} onChange={(event) => onToggleFollow(event.target.checked)} className="h-5 w-5 accent-radar-blue" />
      </label>

      <div className="mt-4 space-y-2">
        {HOTKEY_ACTIONS.map((action) => {
          const recording = recordingAction === action;
          return (
            <div key={action} className="grid grid-cols-[1fr_112px] gap-3 rounded-md border border-white/10 bg-black/20 p-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-100">{HOTKEY_ACTION_LABELS[action]}</div>
                <div className="mt-1 truncate text-xs text-slate-500">{HOTKEY_ACTION_COPY[action]}</div>
              </div>
              <button
                onClick={() => onRecord(recording ? undefined : action)}
                className={`h-9 rounded-md border px-2 font-mono text-xs font-semibold transition ${
                  recording
                    ? 'border-radar-yellow/40 bg-radar-yellow/10 text-radar-yellow'
                    : 'border-radar-green/25 bg-radar-green/10 text-radar-green hover:bg-radar-green/15'
                }`}
              >
                {recording ? 'press key' : settings.bindings[action].label}
              </button>
            </div>
          );
        })}
      </div>

      <button onClick={onReset} className="mt-4 inline-flex h-9 w-full items-center justify-center gap-2 rounded-md border border-white/10 bg-white/5 text-sm font-semibold text-slate-300 transition hover:border-radar-blue/30 hover:text-radar-blue">
        <RotateCcw size={14} />
        Reset hotkeys
      </button>
    </div>
  );
}

function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (value: number) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input
        type="number"
        value={value}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50"
      />
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange
}: {
  label: string;
  value: ScannerSettings['minVolatility'];
  onChange: (value: ScannerSettings['minVolatility']) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as ScannerSettings['minVolatility'])} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50">
        <option value="LOW">LOW</option>
        <option value="MEDIUM">MEDIUM</option>
        <option value="HIGH">HIGH</option>
        <option value="EXTREME">EXTREME</option>
      </select>
    </label>
  );
}
