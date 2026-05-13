import {
  BrainCircuit,
  ChevronDown,
  Database,
  Download,
  Eraser,
  Play,
  PlugZap,
  Radio,
  Save,
  Server,
  Square,
  TestTube2,
  Zap
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ScannerSettings } from '../../core/config/defaultSettings';
import { formatClockTime } from '../../core/utils/formatters';
import { selectAutoFlipOpportunities } from '../../engine/autoFlipCandidateEngine';
import { useMarketStore } from '../../store/marketStore';
import { useMlStore } from '../../store/mlStore';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { useSettingsStore } from '../../store/settingsStore';

const fallbackCommands = [
  'npm run ml:helper',
  'npm run ml:train:leadlag',
  'npm run ml:server',
  'npm run dev:site'
];

export default function MLPage() {
  const settings = useSettingsStore((state) => state.settings);
  const loadSettings = useSettingsStore((state) => state.load);
  const saveSettings = useSettingsStore((state) => state.save);
  const snapshot = useMarketStore((state) => state.snapshot);
  const hydrate = useMlStore((state) => state.hydrate);
  const recording = useMlStore((state) => state.recording);
  const datasetSize = useMlStore((state) => state.datasetSize);
  const lastPrediction = useMlStore((state) => state.lastPrediction);
  const averageModelScore = useMlStore((state) => state.averageModelScore);
  const modelHealth = useMlStore((state) => state.modelHealth);
  const helperStatus = useMlStore((state) => state.helperStatus);
  const helperLogs = useMlStore((state) => state.helperLogs);
  const startRecording = useMlStore((state) => state.startRecording);
  const stopRecording = useMlStore((state) => state.stopRecording);
  const exportDataset = useMlStore((state) => state.exportDataset);
  const clearDataset = useMlStore((state) => state.clearDataset);
  const testModelServer = useMlStore((state) => state.testModelServer);
  const scoreOpportunity = useMlStore((state) => state.scoreOpportunity);
  const refreshHelper = useMlStore((state) => state.refreshHelper);
  const trainModel = useMlStore((state) => state.trainModel);
  const startModelServer = useMlStore((state) => state.startModelServer);
  const stopHelperProcesses = useMlStore((state) => state.stopHelperProcesses);
  const refreshHelperLogs = useMlStore((state) => state.refreshHelperLogs);
  const sandboxSettings = useSandboxTradingStore((state) => state.settings);
  const updateSandboxSettings = useSandboxTradingStore((state) => state.updateSettings);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    void loadSettings();
    void hydrate();
  }, [hydrate, loadSettings]);

  useEffect(() => {
    const tick = () => {
      void refreshHelper();
      void refreshHelperLogs();
      void testModelServer(settings);
    };
    tick();
    const timer = setInterval(tick, helperStatus.trainingRunning || helperStatus.serverRunning ? 1500 : 4000);
    return () => clearInterval(timer);
  }, [helperStatus.serverRunning, helperStatus.trainingRunning, refreshHelper, refreshHelperLogs, settings, testModelServer]);

  useEffect(() => {
    if (settings.recordDataset && !recording) {
      void startRecording();
      return;
    }
    if (!settings.recordDataset && recording) stopRecording();
  }, [recording, settings.recordDataset, startRecording, stopRecording]);

  const patchSettings = async (patch: Partial<ScannerSettings>) => {
    await saveSettings({ ...settings, ...patch });
  };

  const testPrediction = async () => {
    const opportunity = snapshot.opportunities[0] ?? selectAutoFlipOpportunities(snapshot, sandboxSettings)[0];
    if (opportunity) await scoreOpportunity(opportunity, snapshot, { ...settings, mlEnabled: true });
  };

  const enableMlAutoFlip = async () => {
    await patchSettings({ mlEnabled: true });
    await updateSandboxSettings({
      autoFlipMlEnabled: true,
      autoFlipMlUseServer: true,
      autoFlipMlExploration: true,
      autoFlipMlServerUrl: settings.mlServerUrl,
      autoFlipEnabled: true,
      autoFlipSessionStartedAt: Date.now()
    });
  };

  const helperOnline = helperStatus.ok;
  const trainButtonDisabled = helperStatus.trainingRunning || !helperOnline;
  const latestLogs = useMemo(() => helperLogs.slice(-18), [helperLogs]);
  const autoFlipMlStatus = sandboxSettings.autoFlipMlEnabled
    ? sandboxSettings.autoFlipEnabled
      ? 'ML AutoFlip ON'
      : 'ML ready, AutoFlip OFF'
    : 'ML AutoFlip OFF';
  const dataStatus = datasetSize > 0
    ? `${datasetSize} UI rows`
    : helperStatus.datasetPath
      ? 'Backend dataset ready'
      : '0 rows';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-3">
        <StepCard index="1" title="Collect data" value={recording ? 'Recording' : dataStatus} tone={recording || helperStatus.datasetPath ? 'blue' : 'yellow'} />
        <StepCard index="2" title="Train model" value={helperStatus.trainingRunning ? 'Running' : helperStatus.trained ? 'Trained' : helperStatus.phase} tone={helperStatus.trained ? 'green' : helperStatus.trainingRunning ? 'blue' : helperStatus.phase === 'error' ? 'red' : 'yellow'} />
        <StepCard index="3" title="Model server" value={modelHealth.ok || helperStatus.serverRunning ? 'Online' : 'Offline'} tone={modelHealth.ok || helperStatus.serverRunning ? 'green' : 'red'} />
        <StepCard index="4" title="Test score" value={lastPrediction ? lastPrediction.symbol : 'Waiting'} tone={lastPrediction ? 'green' : 'yellow'} />
        <StepCard index="5" title="AutoFlip" value={autoFlipMlStatus} tone={sandboxSettings.autoFlipMlEnabled && sandboxSettings.autoFlipEnabled ? 'green' : 'yellow'} />
      </div>

      <div className="glass-panel rounded-lg p-5">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <div className="metric-label">ML Training Center</div>
            <div className="text-sm font-semibold text-slate-100">One local flow: record, train, serve, test, enable sandbox AutoFlip</div>
          </div>
          <BrainCircuit size={22} className="text-radar-blue" />
        </div>

        <div className="grid grid-cols-6 gap-3">
          <ActionButton
            icon={Radio}
            label="Start Recording"
            tone="green"
            onClick={async () => {
              await patchSettings({ recordDataset: true });
              await startRecording();
            }}
          />
          <ActionButton
            icon={Square}
            label="Stop Recording"
            tone="yellow"
            onClick={() => {
              stopRecording();
              void patchSettings({ recordDataset: false });
            }}
          />
          <ActionButton icon={Play} label={helperStatus.trainingRunning ? 'Training...' : 'Train Model'} tone="blue" disabled={trainButtonDisabled} onClick={() => void trainModel()} />
          <ActionButton icon={Server} label={modelHealth.ok || helperStatus.serverRunning ? 'Server Online' : 'Start Server'} tone="green" disabled={!helperOnline || modelHealth.ok || helperStatus.serverRunning} onClick={() => void startModelServer()} />
          <ActionButton
            icon={TestTube2}
            label="Test Model"
            tone="blue"
            onClick={async () => {
              await testModelServer(settings);
              await testPrediction();
            }}
          />
          <ActionButton icon={Zap} label="Enable ML AutoFlip" tone="green" onClick={() => void enableMlAutoFlip()} />
        </div>

        {!helperOnline && (
          <div className="mt-4 rounded-lg border border-radar-yellow/25 bg-radar-yellow/10 p-4 text-sm">
            <div className="font-semibold text-radar-yellow">ML helper is offline</div>
            <div className="mt-1 text-slate-300">Start it once in PowerShell, then this page can train and serve models from buttons.</div>
            <pre className="mt-3 overflow-auto rounded-md border border-white/10 bg-black/30 p-3 text-xs text-slate-200">
              {fallbackCommands.join('\n')}
            </pre>
          </div>
        )}
      </div>

      <div className="grid grid-cols-[0.86fr_1fr] gap-4">
        <div className="space-y-4">
          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Current model</div>
                <div className="text-sm font-semibold text-slate-100">{helperStatus.bestModel ?? modelHealth.modelVersion ?? 'No trained model detected'}</div>
              </div>
              <PlugZap size={18} className={modelHealth.ok ? 'text-radar-green' : 'text-radar-yellow'} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <MiniStat label="Helper" value={helperOnline ? 'online' : 'offline'} />
              <MiniStat label="Training" value={helperStatus.trainingRunning ? 'running' : helperStatus.phase} />
              <MiniStat label="Dataset" value={`${datasetSize} UI rows`} />
              <MiniStat label="Backend dataset" value={shortPath(helperStatus.datasetPath)} />
              <MiniStat label="Model file" value={shortPath(helperStatus.savedModel ?? helperStatus.modelPath)} />
              <MiniStat label="Updated" value={helperStatus.updatedAt ? formatClockTime(helperStatus.updatedAt) : 'N/A'} />
            </div>
            {helperStatus.lastError && <div className="mt-3 rounded-md border border-radar-red/25 bg-radar-red/10 p-3 text-xs text-radar-red">{helperStatus.lastError}</div>}
          </div>

          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Last prediction</div>
                <div className="text-sm font-semibold text-slate-100">{lastPrediction?.symbol ?? 'Press Test Model'}</div>
              </div>
              <TestTube2 size={18} className="text-radar-blue" />
            </div>
            <div className="grid grid-cols-4 gap-3 text-xs">
              <MiniStat label="Rule" value={lastPrediction ? lastPrediction.ruleBasedScore.toFixed(0) : '0'} />
              <MiniStat label="ML" value={lastPrediction ? lastPrediction.modelScore.toFixed(0) : '0'} />
              <MiniStat label="Combined" value={lastPrediction ? lastPrediction.combinedScore.toFixed(0) : '0'} />
              <MiniStat label="Conf" value={lastPrediction ? `${(lastPrediction.modelConfidence * 100).toFixed(0)}%` : '0%'} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
              <MiniStat label="Version" value={lastPrediction?.modelVersion ?? modelHealth.modelVersion ?? 'N/A'} />
              <MiniStat label="Avg model" value={averageModelScore.toFixed(0)} />
              <MiniStat label="Source" value={lastPrediction?.source ?? 'N/A'} />
            </div>
          </div>

          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Dataset tools</div>
                <div className="text-sm font-semibold text-slate-100">Export or clear browser-recorded rows</div>
              </div>
              <Database size={18} className="text-radar-green" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <ActionButton icon={Download} label="JSONL" tone="blue" onClick={() => void exportDataset('jsonl')} />
              <ActionButton icon={Download} label="CSV" tone="blue" onClick={() => void exportDataset('csv')} />
              <ActionButton icon={Eraser} label="Clear" tone="red" onClick={() => void clearDataset()} />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Live training logs</div>
                <div className="text-sm font-semibold text-slate-100">Output from local helper and Python backend</div>
              </div>
              <button onClick={() => void stopHelperProcesses()} className="inline-flex h-8 items-center gap-2 rounded-md border border-radar-red/30 bg-radar-red/10 px-3 text-xs font-semibold text-radar-red">
                <Square size={13} />
                Stop
              </button>
            </div>
            <pre className="h-[330px] overflow-auto rounded-md border border-white/10 bg-black/30 p-3 text-xs leading-5 text-slate-300">
              {latestLogs.length > 0 ? latestLogs.join('\n') : 'Run npm run ml:helper, then press Train Model.'}
            </pre>
          </div>

          <div className="glass-panel rounded-lg p-5">
            <button onClick={() => setAdvancedOpen((current) => !current)} className="flex w-full items-center justify-between text-left">
              <div>
                <div className="metric-label">Advanced ML settings</div>
                <div className="text-sm font-semibold text-slate-100">Weights and label horizon</div>
              </div>
              <ChevronDown size={18} className={`text-slate-400 transition ${advancedOpen ? 'rotate-180' : ''}`} />
            </button>
            {advancedOpen && (
              <div className="mt-5 grid grid-cols-2 gap-4">
                <TextField label="Model server URL" value={settings.mlServerUrl} onChange={(value) => void patchSettings({ mlServerUrl: value })} />
                <SelectField label="Label horizon" value={settings.labelHorizonMs} onChange={(value) => void patchSettings({ labelHorizonMs: value })} />
                <NumberField label="Rule weight" value={settings.ruleWeight} step={0.05} onChange={(value) => void patchSettings({ ruleWeight: value })} />
                <NumberField label="ML weight" value={settings.mlWeight} step={0.05} onChange={(value) => void patchSettings({ mlWeight: value })} />
                <NumberField label="Min confidence" value={settings.minMlConfidence} step={0.05} onChange={(value) => void patchSettings({ minMlConfidence: value })} />
                <ActionButton icon={Save} label={settings.mlEnabled ? 'ML Enabled' : 'Enable ML'} tone="green" onClick={() => void patchSettings({ mlEnabled: true })} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function shortPath(path: string): string {
  return path.replaceAll('\\', '/').split('/').slice(-3).join('/');
}

function StepCard({ index, title, value, tone }: { index: string; title: string; value: string; tone: 'green' | 'yellow' | 'blue' | 'red' }) {
  const tones = {
    green: 'border-radar-green/25 bg-radar-green/10 text-radar-green',
    yellow: 'border-radar-yellow/25 bg-radar-yellow/10 text-radar-yellow',
    blue: 'border-radar-blue/25 bg-radar-blue/10 text-radar-blue',
    red: 'border-radar-red/25 bg-radar-red/10 text-radar-red'
  };
  return (
    <div className={`rounded-lg border p-4 ${tones[tone]}`}>
      <div className="text-xs font-semibold uppercase text-slate-400">{index}. {title}</div>
      <div className="mt-2 truncate text-base font-black">{value}</div>
    </div>
  );
}

function ActionButton({
  icon: Icon,
  label,
  tone,
  disabled,
  onClick
}: {
  icon: typeof BrainCircuit;
  label: string;
  tone: 'green' | 'yellow' | 'blue' | 'red';
  disabled?: boolean;
  onClick: () => void | Promise<void>;
}) {
  const tones = {
    green: 'border-radar-green/30 bg-radar-green/10 text-radar-green hover:bg-radar-green/15',
    yellow: 'border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow hover:bg-radar-yellow/15',
    blue: 'border-radar-blue/30 bg-radar-blue/10 text-radar-blue hover:bg-radar-blue/15',
    red: 'border-radar-red/30 bg-radar-red/10 text-radar-red hover:bg-radar-red/15'
  };
  return (
    <button
      disabled={disabled}
      onClick={() => void onClick()}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-md border px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      <Icon size={16} />
      {label}
    </button>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-3">
      <div className="truncate text-slate-500">{label}</div>
      <div className="mt-1 truncate font-semibold text-slate-100">{value}</div>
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

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input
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
  value: ScannerSettings['labelHorizonMs'];
  onChange: (value: ScannerSettings['labelHorizonMs']) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value) as ScannerSettings['labelHorizonMs'])}
        className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50"
      >
        <option value={1000}>1000 ms</option>
        <option value={2000}>2000 ms</option>
        <option value={3000}>3000 ms</option>
      </select>
    </label>
  );
}
