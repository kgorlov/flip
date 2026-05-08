import { BrainCircuit, Database, Download, Eraser, PlugZap, Radio, Save, Square, TestTube2 } from 'lucide-react';
import { useEffect } from 'react';
import type { ScannerSettings } from '../../core/config/defaultSettings';
import { formatClockTime } from '../../core/utils/formatters';
import { useMarketStore } from '../../store/marketStore';
import { useMlStore } from '../../store/mlStore';
import { useSettingsStore } from '../../store/settingsStore';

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
  const startRecording = useMlStore((state) => state.startRecording);
  const stopRecording = useMlStore((state) => state.stopRecording);
  const exportDataset = useMlStore((state) => state.exportDataset);
  const clearDataset = useMlStore((state) => state.clearDataset);
  const testModelServer = useMlStore((state) => state.testModelServer);
  const scoreOpportunity = useMlStore((state) => state.scoreOpportunity);

  useEffect(() => {
    void loadSettings();
    void hydrate();
  }, [hydrate, loadSettings]);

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
    const opportunity = snapshot.opportunities[0];
    if (opportunity) await scoreOpportunity(opportunity, snapshot, settings);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-4">
        <StatusCard title="ML scoring" value={settings.mlEnabled ? 'ENABLED' : 'DISABLED'} tone={settings.mlEnabled ? 'green' : 'yellow'} />
        <StatusCard title="Model server" value={modelHealth.status.toUpperCase()} tone={modelHealth.ok ? 'green' : 'red'} />
        <StatusCard title="Recording" value={recording ? 'ON' : 'OFF'} tone={recording ? 'blue' : 'yellow'} />
        <StatusCard title="Dataset rows" value={datasetSize.toString()} tone="blue" />
      </div>

      <div className="grid grid-cols-[1fr_0.78fr] gap-4">
        <div className="glass-panel rounded-lg p-5">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <div className="metric-label">ML scoring layer</div>
              <div className="text-sm font-semibold text-slate-100">Optional local model score, never an execution signal</div>
            </div>
            <BrainCircuit size={20} className="text-radar-blue" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <TextField label="Model server URL" value={settings.mlServerUrl} onChange={(value) => void patchSettings({ mlServerUrl: value })} />
            <SelectField label="Label horizon" value={settings.labelHorizonMs} onChange={(value) => void patchSettings({ labelHorizonMs: value })} />
            <NumberField label="Rule weight" value={settings.ruleWeight} step={0.05} onChange={(value) => void patchSettings({ ruleWeight: value })} />
            <NumberField label="ML weight" value={settings.mlWeight} step={0.05} onChange={(value) => void patchSettings({ mlWeight: value })} />
            <NumberField label="Min confidence" value={settings.minMlConfidence} step={0.05} onChange={(value) => void patchSettings({ minMlConfidence: value })} />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3">
            <button onClick={() => void patchSettings({ mlEnabled: true })} className="action-button border-radar-green/30 bg-radar-green/10 text-radar-green">
              <PlugZap size={15} />
              Enable ML
            </button>
            <button onClick={() => void patchSettings({ mlEnabled: false })} className="action-button border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow">
              <Square size={15} />
              Disable ML
            </button>
            <button onClick={() => void testModelServer(settings)} className="action-button border-radar-blue/30 bg-radar-blue/10 text-radar-blue">
              <TestTube2 size={15} />
              Test server
            </button>
          </div>

          <div className="mt-5 rounded-lg border border-white/10 bg-white/5 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="metric-label">Last prediction</div>
                <div className="text-sm font-semibold text-slate-100">{lastPrediction?.symbol ?? 'waiting for score'}</div>
              </div>
              <button onClick={() => void testPrediction()} className="action-button h-9 border-white/10 bg-white/5 px-3 text-slate-300">
                <Save size={14} />
                Score top
              </button>
            </div>
            <div className="grid grid-cols-4 gap-3 text-xs">
              <MiniStat label="Rule" value={lastPrediction ? lastPrediction.ruleBasedScore.toFixed(0) : '0'} />
              <MiniStat label="ML" value={lastPrediction ? lastPrediction.modelScore.toFixed(0) : '0'} />
              <MiniStat label="Combined" value={lastPrediction ? lastPrediction.combinedScore.toFixed(0) : '0'} />
              <MiniStat label="Confidence" value={lastPrediction ? `${(lastPrediction.modelConfidence * 100).toFixed(0)}%` : '0%'} />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
              <MiniStat label="Version" value={lastPrediction?.modelVersion ?? modelHealth.modelVersion ?? 'N/A'} />
              <MiniStat label="Avg model" value={averageModelScore.toFixed(0)} />
              <MiniStat label="Updated" value={lastPrediction ? formatClockTime(lastPrediction.updatedAt) : 'N/A'} />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Dataset recorder</div>
                <div className="text-sm font-semibold text-slate-100">Explicit local JSONL/CSV recording</div>
              </div>
              <Database size={18} className="text-radar-green" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={async () => {
                  await patchSettings({ recordDataset: true });
                  await startRecording();
                }}
                className="action-button border-radar-green/30 bg-radar-green/10 text-radar-green"
              >
                <Radio size={15} />
                Start Recording
              </button>
              <button
                onClick={() => {
                  stopRecording();
                  void patchSettings({ recordDataset: false });
                }}
                className="action-button border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow"
              >
                <Square size={15} />
                Stop Recording
              </button>
              <button onClick={() => void exportDataset('jsonl')} className="action-button border-radar-blue/30 bg-radar-blue/10 text-radar-blue">
                <Download size={15} />
                Export JSONL
              </button>
              <button onClick={() => void exportDataset('csv')} className="action-button border-radar-blue/30 bg-radar-blue/10 text-radar-blue">
                <Download size={15} />
                Export CSV
              </button>
              <button onClick={() => void clearDataset()} className="action-button col-span-2 border-radar-red/30 bg-radar-red/10 text-radar-red">
                <Eraser size={15} />
                Clear Dataset
              </button>
            </div>
          </div>

          <div className="glass-panel rounded-lg p-5">
            <div className="metric-label">Risk priority</div>
            <div className="mt-3 space-y-2 text-sm text-slate-300">
              <InfoRow label="Combined mode" value={`${settings.ruleWeight.toFixed(2)} rule / ${settings.mlWeight.toFixed(2)} ML`} />
              <InfoRow label="Backend fallback" value="Rule/mock score" />
              <InfoRow label="Risk override" value="Risk always wins" />
              <InfoRow label="Cloud upload" value="Off by default" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusCard({ title, value, tone }: { title: string; value: string; tone: 'green' | 'yellow' | 'blue' | 'red' }) {
  const tones = {
    green: 'text-radar-green',
    yellow: 'text-radar-yellow',
    blue: 'text-radar-blue',
    red: 'text-radar-red'
  };
  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="metric-label">{title}</div>
      <div className={`mt-2 text-lg font-black ${tones[tone]}`}>{value}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/20 p-3">
      <div className="text-slate-500">{label}</div>
      <div className="mt-1 truncate font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-md bg-white/5 px-3 py-2">
      <span className="text-slate-400">{label}</span>
      <span className="font-semibold text-slate-100">{value}</span>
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
