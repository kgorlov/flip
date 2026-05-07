import { KeyRound, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ApiKeyProfile, ProfileState } from '../../core/types/profile';
import { profileManager } from '../../profiles/profileManager';

export default function ProfilesPage() {
  const [state, setState] = useState<ProfileState | undefined>();
  const active = state?.profiles.find((profile) => profile.id === state.activeProfileId);

  useEffect(() => {
    profileManager.load().then(setState).catch(() => undefined);
  }, []);

  const updateActive = (patch: Partial<ApiKeyProfile>) => {
    if (!state || !active) return;
    setState({
      ...state,
      profiles: state.profiles.map((profile) => (profile.id === active.id ? { ...profile, ...patch } : profile))
    });
  };

  const save = async () => {
    if (!state) return;
    await profileManager.save(state);
    setState(await profileManager.load());
  };

  if (!state || !active) return <div className="glass-panel rounded-lg p-8 text-center text-sm text-slate-400">Loading profiles.</div>;

  return (
    <div className="grid grid-cols-[0.7fr_1fr] gap-4">
      <div className="glass-panel rounded-lg p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="metric-label">Profiles</div>
            <div className="text-sm font-semibold text-slate-100">Scanner credentials only</div>
          </div>
          <KeyRound size={18} className="text-radar-blue" />
        </div>
        <div className="space-y-2">
          {state.profiles.map((profile) => (
            <button
              key={profile.id}
              onClick={() => profileManager.activate(profile.id).then(setState)}
              className={`w-full rounded-md border px-3 py-3 text-left text-sm ${profile.id === state.activeProfileId ? 'border-radar-green/35 bg-radar-green/10 text-radar-green' : 'border-white/10 bg-white/5 text-slate-300'}`}
            >
              {profile.name}
            </button>
          ))}
        </div>
      </div>

      <div className="glass-panel rounded-lg p-5">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <div className="metric-label">Active profile</div>
            <div className="text-sm font-semibold text-slate-100">{active.name}</div>
          </div>
          <button onClick={() => void save()} className="inline-flex h-9 items-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 px-3 text-sm font-semibold text-radar-green">
            <Save size={15} />
            Save
          </button>
        </div>
        <div className="space-y-4">
          <TextField label="Profile name" value={active.name} onChange={(value) => updateActive({ name: value })} />
          <TextField label="Binance API key" value={active.binanceApiKey ?? ''} onChange={(value) => updateActive({ binanceApiKey: value })} />
          <TextField label="MEXC API key" value={active.mexcApiKey ?? ''} onChange={(value) => updateActive({ mexcApiKey: value })} />
          <div className="rounded-md border border-radar-blue/20 bg-radar-blue/10 p-4 text-sm text-slate-300">
            API keys are stored for scanner profile separation only. FLIP RADAR v1 does not execute orders or access private trading endpoints.
          </div>
        </div>
      </div>
    </div>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50" />
    </label>
  );
}
