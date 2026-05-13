import { useEffect, useRef } from 'react';
import { selectAutoFlipOpportunities } from '../../engine/autoFlipCandidateEngine';
import { hasExecutableAutoFlipTrade } from '../../engine/autoFlipRuntimeEngine';
import { useMarketStore } from '../../store/marketStore';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { useSettingsStore } from '../../store/settingsStore';

export default function AutoFlipRuntime() {
  const refreshMarket = useMarketStore((state) => state.refresh);
  const hydrateSandbox = useSandboxTradingStore((state) => state.hydrate);
  const settings = useSandboxTradingStore((state) => state.settings);
  const runAutoFlip = useSandboxTradingStore((state) => state.runAutoFlip);
  const scannerSettings = useSettingsStore((state) => state.settings);
  const loadScannerSettings = useSettingsStore((state) => state.load);
  const runningRef = useRef(false);
  const warmupForceRef = useRef(false);

  useEffect(() => {
    void hydrateSandbox();
  }, [hydrateSandbox]);

  useEffect(() => {
    void loadScannerSettings();
  }, [loadScannerSettings]);

  useEffect(() => {
    if (!settings.autoFlipEnabled) {
      warmupForceRef.current = false;
      return undefined;
    }

    warmupForceRef.current = true;
    let cancelled = false;

    const tick = async () => {
      if (runningRef.current || cancelled) return;
      runningRef.current = true;
      try {
        await refreshMarket();
        const snapshot = useMarketStore.getState().snapshot;
        const sourceMode = snapshot.status.mockMode ? 'MOCK' : 'LIVE';
        const candidates = selectAutoFlipOpportunities(snapshot, settings);
        const forceWarmup = warmupForceRef.current && candidates.length > 0;
        const createdTrades = await runAutoFlip(candidates, sourceMode, forceWarmup, {
          snapshot,
          scannerSettings
        });
        if (forceWarmup && hasExecutableAutoFlipTrade(createdTrades)) warmupForceRef.current = false;
      } finally {
        runningRef.current = false;
      }
    };

    void tick();
    const intervalMs = Math.max(750, Math.min(1500, settings.autoFlipCooldownMs / 3));
    const timer = setInterval(() => void tick(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refreshMarket, runAutoFlip, scannerSettings, settings]);

  return null;
}
