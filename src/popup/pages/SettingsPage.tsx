import { GraduationCap, Keyboard, RotateCcw, Save, Settings2, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type ScannerSettings } from '../../core/config/defaultSettings';
import type { SandboxTradingSettings } from '../../core/types/sandboxTrading';
import { deriveSandboxSettingsFromMarket, type SandboxAutoTuneResult } from '../../engine/sandboxAutoTuneEngine';
import {
  trainAutoFlipFromPaperTrades,
  type AutoFlipSymbolTraining,
  type AutoFlipTrainingResult
} from '../../engine/autoFlipTrainingEngine';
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
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';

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
  const sandboxSettings = useSandboxTradingStore((state) => state.settings);
  const sandboxTrades = useSandboxTradingStore((state) => state.trades);
  const hydrateSandbox = useSandboxTradingStore((state) => state.hydrate);
  const updateSandboxSettings = useSandboxTradingStore((state) => state.updateSettings);
  const hotkeySettings = useHotkeyStore((state) => state.settings);
  const hydrateHotkeys = useHotkeyStore((state) => state.hydrate);
  const updateHotkeySettings = useHotkeyStore((state) => state.updateSettings);
  const updateHotkeyBinding = useHotkeyStore((state) => state.updateBinding);
  const resetHotkeys = useHotkeyStore((state) => state.reset);
  const [draft, setDraft] = useState<ScannerSettings>(settings);
  const [recordingAction, setRecordingAction] = useState<HotkeyAction>();
  const [autoTuneSummary, setAutoTuneSummary] = useState<SandboxAutoTuneResult['summary']>();
  const [trainingSummary, setTrainingSummary] = useState<AutoFlipTrainingResult['summary']>();
  const [trainedSymbols, setTrainedSymbols] = useState<AutoFlipSymbolTraining[]>([]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void hydrateHotkeys();
  }, [hydrateHotkeys]);

  useEffect(() => {
    void hydrateSandbox();
  }, [hydrateSandbox]);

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

  const autoTuneSandbox = async () => {
    await refresh();
    const snapshot = useMarketStore.getState().snapshot;
    const result = deriveSandboxSettingsFromMarket(snapshot, sandboxSettings, draft);
    const nextDraft = { ...draft, ...result.scannerPatch };
    setDraft(nextDraft);
    await applyScannerSettings(result.scannerPatch);
    await save(nextDraft);
    await updateSandboxSettings(result.patch);
    await refresh();
    setAutoTuneSummary(result.summary);
  };

  const trainAutoFlip = async () => {
    const result = trainAutoFlipFromPaperTrades(sandboxTrades, sandboxSettings);
    await updateSandboxSettings(result.patch);
    setTrainingSummary(result.summary);
    setTrainedSymbols(result.symbols.slice(0, 5));
  };

  return (
    <div className="grid grid-cols-[1fr_0.7fr] gap-4">
      <div className="space-y-4">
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

        <SandboxRulesPanel
          settings={sandboxSettings}
          autoTuneSummary={autoTuneSummary}
          trainingSummary={trainingSummary}
          trainedSymbols={trainedSymbols}
          onUpdate={(patch) => void updateSandboxSettings(patch)}
          onAutoTune={() => void autoTuneSandbox()}
          onTrain={() => void trainAutoFlip()}
        />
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

function SandboxRulesPanel({
  settings,
  autoTuneSummary,
  trainingSummary,
  trainedSymbols,
  onUpdate,
  onAutoTune,
  onTrain
}: {
  settings: SandboxTradingSettings;
  autoTuneSummary?: SandboxAutoTuneResult['summary'];
  trainingSummary?: AutoFlipTrainingResult['summary'];
  trainedSymbols: AutoFlipSymbolTraining[];
  onUpdate: (patch: Partial<SandboxTradingSettings>) => void;
  onAutoTune: () => void;
  onTrain: () => void;
}) {
  return (
    <div className="glass-panel rounded-lg p-5">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <div className="metric-label">Sandbox rules</div>
          <div className="text-sm font-semibold text-slate-100">Market auto-tune updates scanner filters and paper AutoFlip rules</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onAutoTune} className="inline-flex h-9 items-center gap-2 rounded-md border border-radar-blue/30 bg-radar-blue/10 px-3 text-sm font-semibold text-radar-blue">
            <Zap size={15} />
            Auto-tune market
          </button>
          <button onClick={onTrain} className="inline-flex h-9 items-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 px-3 text-sm font-semibold text-radar-green">
            <GraduationCap size={15} />
            Train AutoFlip
          </button>
          <Settings2 size={18} className="text-radar-yellow" />
        </div>
      </div>

      {autoTuneSummary && (
        <div className="mb-4 grid grid-cols-6 gap-2 text-xs">
          <MiniStat label="Mode" value={autoTuneSummary.mode} />
          <MiniStat label="Opps" value={autoTuneSummary.liveOpportunityCount.toString()} />
          <MiniStat label="Avg spread" value={`${autoTuneSummary.averageSpread.toFixed(2)}%`} />
          <MiniStat label="Liquidity" value={autoTuneSummary.averageLiquidity.toFixed(0)} />
          <MiniStat label="Trades/min" value={autoTuneSummary.averageTradesPerMinute.toFixed(0)} />
          <MiniStat label="Risk rate" value={`${(autoTuneSummary.highRiskRate * 100).toFixed(0)}%`} />
        </div>
      )}

      <div className="mb-4 rounded-md border border-radar-green/20 bg-radar-green/5 p-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase text-radar-green">Paper training</div>
            <div className="mt-1 text-xs text-slate-400">
              Learns from sandbox AutoFlip fills only: size, cooldown, filters and symbol priority.
            </div>
          </div>
          <div className={`rounded-md border px-2 py-1 text-xs font-semibold ${
            trainingSummary?.profile === 'GROWTH'
              ? 'border-radar-green/30 bg-radar-green/10 text-radar-green'
              : trainingSummary?.profile === 'RECOVERY' || trainingSummary?.profile === 'DEFENSIVE'
                ? 'border-radar-red/30 bg-radar-red/10 text-radar-red'
                : 'border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow'
          }`}>
            {trainingSummary?.profile ?? 'WAITING'}
          </div>
        </div>

        {trainingSummary && (
          <div className="mt-3 grid grid-cols-6 gap-2 text-xs">
            <MiniStat label="Samples" value={trainingSummary.sampleCount.toString()} />
            <MiniStat label="Win rate" value={`${trainingSummary.winRate.toFixed(1)}%`} />
            <MiniStat label="Net PnL" value={`$${trainingSummary.netPnlUsdt.toFixed(2)}`} />
            <MiniStat label="PF" value={trainingSummary.profitFactor.toFixed(2)} />
            <MiniStat label="DD" value={`$${trainingSummary.drawdownUsdt.toFixed(2)}`} />
            <MiniStat label="Losses" value={trainingSummary.lossStreak.toString()} />
          </div>
        )}

        {trainingSummary && <div className="mt-3 text-xs text-slate-400">{trainingSummary.reason}</div>}

        {trainedSymbols.length > 0 && (
          <div className="mt-3 grid grid-cols-5 gap-2 text-xs">
            {trainedSymbols.map((symbol) => (
              <div key={symbol.symbol} className="rounded-md border border-white/10 bg-black/20 p-2">
                <div className="truncate font-semibold text-slate-100">{symbol.symbol}</div>
                <div className={`mt-1 text-[10px] font-semibold ${
                  symbol.mode === 'HOT' ? 'text-radar-green' : symbol.mode === 'COLD' ? 'text-radar-red' : 'text-slate-400'
                }`}>
                  {symbol.mode} {symbol.score.toFixed(0)}
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  {symbol.trades} trades | {symbol.winRate.toFixed(0)}%
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <NumberField label="Start balance" value={settings.startingBalanceUsdt} step={100} onChange={(value) => onUpdate({ startingBalanceUsdt: value })} />
        <NumberField label="Notional" value={settings.defaultNotionalUsdt} step={50} onChange={(value) => onUpdate({ defaultNotionalUsdt: value })} />
        <NumberField label="Max notional" value={settings.maxNotionalUsdt} step={50} onChange={(value) => onUpdate({ maxNotionalUsdt: value })} />
        <NumberField label="Min score" value={settings.minFinalScore} step={1} onChange={(value) => onUpdate({ minFinalScore: value })} />
        <NumberField label="Fee bps" value={settings.feeBps} step={1} onChange={(value) => onUpdate({ feeBps: value })} />
        <NumberField label="Slippage bps" value={settings.slippageBps} step={1} onChange={(value) => onUpdate({ slippageBps: value })} />
        <NumberField label="Auto cooldown ms" value={settings.autoFlipCooldownMs} step={500} onChange={(value) => onUpdate({ autoFlipCooldownMs: value })} />
        <NumberField label="Auto trades/cycle" value={settings.autoFlipMaxTradesPerCycle} step={1} onChange={(value) => onUpdate({ autoFlipMaxTradesPerCycle: value })} />
        <NumberField label="Min net edge %" value={settings.autoFlipMinNetEdgePercent} step={0.05} onChange={(value) => onUpdate({ autoFlipMinNetEdgePercent: value })} />
        <NumberField label="Min confidence" value={settings.autoFlipMinConfidence} step={1} onChange={(value) => onUpdate({ autoFlipMinConfidence: value })} />
        <NumberField label="Min RR" value={settings.autoFlipMinRiskReward} step={0.05} onChange={(value) => onUpdate({ autoFlipMinRiskReward: value })} />
        <NumberField label="Min liquidity" value={settings.autoFlipMinLiquidityScore} step={1} onChange={(value) => onUpdate({ autoFlipMinLiquidityScore: value })} />
        <NumberField label="Min activity" value={settings.autoFlipMinActivityScore} step={1} onChange={(value) => onUpdate({ autoFlipMinActivityScore: value })} />
        <NumberField label="Min persist ms" value={settings.autoFlipMinPersistenceMs} step={250} onChange={(value) => onUpdate({ autoFlipMinPersistenceMs: value })} />
        <NumberField label="Max quote age" value={settings.autoFlipMaxQuoteAgeMs} step={500} onChange={(value) => onUpdate({ autoFlipMaxQuoteAgeMs: value })} />
        <NumberField label="Min expected $" value={settings.autoFlipMinExpectedProfitUsdt} step={0.25} onChange={(value) => onUpdate({ autoFlipMinExpectedProfitUsdt: value })} />
        <NumberField label="Max drawdown $" value={settings.autoFlipMaxDrawdownUsdt} step={5} onChange={(value) => onUpdate({ autoFlipMaxDrawdownUsdt: value })} />
        <NumberField label="Loss streak stop" value={settings.autoFlipStopAfterLossStreak} step={1} onChange={(value) => onUpdate({ autoFlipStopAfterLossStreak: value })} />
        <div className="col-span-2">
          <TextField label="AutoFlip ML server" value={settings.autoFlipMlServerUrl} onChange={(value) => onUpdate({ autoFlipMlServerUrl: value })} />
        </div>
        <NumberField label="ML weight" value={settings.autoFlipMlWeight} step={0.05} onChange={(value) => onUpdate({ autoFlipMlWeight: value })} />
        <NumberField label="Min ML score" value={settings.autoFlipMlMinScore} step={1} onChange={(value) => onUpdate({ autoFlipMlMinScore: value })} />
        <NumberField label="Min ML conf" value={settings.autoFlipMlMinConfidence} step={0.05} onChange={(value) => onUpdate({ autoFlipMlMinConfidence: value })} />
        <NumberField label="MEXC catch-up" value={settings.autoFlipMexcCatchupRatio} step={0.05} onChange={(value) => onUpdate({ autoFlipMexcCatchupRatio: value })} />
        <NumberField label="MEXC stop ratio" value={settings.autoFlipMexcStopRatio} step={0.05} onChange={(value) => onUpdate({ autoFlipMexcStopRatio: value })} />
      </div>

      <div className="mt-4 grid grid-cols-4 gap-3">
        <ToggleField label="Auto Flip sandbox" checked={settings.autoFlipEnabled} tone="green" onChange={(autoFlipEnabled) => onUpdate({ autoFlipEnabled })} />
        <ToggleField label="MEXC lead-lag" checked={settings.autoFlipExecutionMode === 'MEXC_LEAD_LAG'} tone="blue" onChange={(checked) => onUpdate({ autoFlipExecutionMode: checked ? 'MEXC_LEAD_LAG' : 'CROSS_EXCHANGE_SPREAD' })} />
        <ToggleField label="ML AutoFlip" checked={settings.autoFlipMlEnabled} tone="green" onChange={(autoFlipMlEnabled) => onUpdate({ autoFlipMlEnabled })} />
        <ToggleField label="ML server" checked={settings.autoFlipMlUseServer} tone="blue" onChange={(autoFlipMlUseServer) => onUpdate({ autoFlipMlUseServer })} />
        <ToggleField label="ML exploration" checked={settings.autoFlipMlExploration} tone="yellow" onChange={(autoFlipMlExploration) => onUpdate({ autoFlipMlExploration })} />
        <ToggleField label="Profit guard" checked={settings.autoFlipProfitGuardEnabled} tone="yellow" onChange={(autoFlipProfitGuardEnabled) => onUpdate({ autoFlipProfitGuardEnabled })} />
        <ToggleField label="Reject high risk" checked={settings.rejectHighRisk} tone="blue" onChange={(rejectHighRisk) => onUpdate({ rejectHighRisk })} />
        <ToggleField label="Manual fees" checked={settings.manualFeesEnabled} tone="red" onChange={(manualFeesEnabled) => onUpdate({ manualFeesEnabled })} />
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-2">
      <div className="truncate text-[10px] uppercase text-slate-500">{label}</div>
      <div className="mt-1 truncate font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function ToggleField({
  label,
  checked,
  tone,
  onChange
}: {
  label: string;
  checked: boolean;
  tone: 'green' | 'yellow' | 'blue' | 'red';
  onChange: (checked: boolean) => void;
}) {
  const tones = {
    green: 'border-radar-green/20 bg-radar-green/10',
    yellow: 'border-radar-yellow/20 bg-radar-yellow/10',
    blue: 'border-radar-blue/20 bg-radar-blue/10',
    red: 'border-radar-red/20 bg-radar-red/10'
  };
  return (
    <label className={`flex items-center justify-between rounded-md border p-3 text-sm ${tones[tone]}`}>
      <span className="font-semibold text-slate-100">{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-5 w-5 accent-radar-green" />
    </label>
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

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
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
