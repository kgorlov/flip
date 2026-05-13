import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Target, TrendingDown, TrendingUp, WalletCards, X, Zap } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useMarketStore } from '../../store/marketStore';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { formatClockTime, formatCompact, formatCurrency, formatPercent, formatPrice } from '../../core/utils/formatters';
import { matchesHotkey, type HotkeySettings } from '../../core/types/hotkeys';
import type { MarketRow, OrderbookLevel, OrderbookSnapshot } from '../../core/types/market';
import type {
  SandboxManualPosition,
  SandboxManualSide,
  SandboxTrade,
  SandboxTradingSettings
} from '../../core/types/sandboxTrading';
import { selectAutoFlipOpportunities } from '../../engine/autoFlipCandidateEngine';
import {
  autoFlipProfitGuardState,
  buildAutoFlipPlan,
  rankAutoFlipCandidates,
  type AutoFlipGuardState,
  type AutoFlipPlan
} from '../../engine/autoFlipEngine';
import { deriveProfitSeekingAutoFlipPatch } from '../../engine/autoFlipSettingsEngine';
import { deriveSandboxSettingsFromMarket } from '../../engine/sandboxAutoTuneEngine';
import { ModelScoreClient } from '../../ml/modelScoreClient';
import { useAppStore } from '../../store/appStore';
import { useHotkeyStore } from '../../store/hotkeyStore';
import { useSettingsStore } from '../../store/settingsStore';

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return target.isContentEditable || tagName === 'input' || tagName === 'textarea' || tagName === 'select';
};

const summarizeTrades = (items: SandboxTrade[]) => {
  const executable = items.filter((trade) => trade.status !== 'REJECTED');
  return {
    count: items.length,
    rejected: items.length - executable.length,
    netPnlUsdt: executable.reduce((sum, trade) => sum + trade.netPnlUsdt, 0)
  };
};

const formatLeverage = (value: number): string =>
  `${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(2)}x`;

const formatSignedCurrency = (value: number): string =>
  value > 0 ? `+${formatCurrency(value)}` : formatCurrency(value);

export default function SandboxPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const opportunities = snapshot.opportunities;
  const refreshMarket = useMarketStore((state) => state.refresh);
  const hydrate = useSandboxTradingStore((state) => state.hydrate);
  const settings = useSandboxTradingStore((state) => state.settings);
  const trades = useSandboxTradingStore((state) => state.trades);
  const positions = useSandboxTradingStore((state) => state.positions);
  const summary = useSandboxTradingStore((state) => state.summary);
  const openManualPosition = useSandboxTradingStore((state) => state.openManualPosition);
  const closeManualPosition = useSandboxTradingStore((state) => state.closeManualPosition);
  const closeAllManualPositions = useSandboxTradingStore((state) => state.closeAllManualPositions);
  const markManualPositions = useSandboxTradingStore((state) => state.markManualPositions);
  const runAutoFlip = useSandboxTradingStore((state) => state.runAutoFlip);
  const updateSettings = useSandboxTradingStore((state) => state.updateSettings);
  const clearPositions = useSandboxTradingStore((state) => state.clearPositions);
  const scannerSettings = useSettingsStore((state) => state.settings);
  const loadScannerSettings = useSettingsStore((state) => state.load);
  const saveScannerSettings = useSettingsStore((state) => state.save);
  const selectedOpportunityId = useAppStore((state) => state.selectedOpportunityId);
  const hotkeySettings = useHotkeyStore((state) => state.settings);
  const hydrateHotkeys = useHotkeyStore((state) => state.hydrate);
  const toggleChartAutoFollow = useHotkeyStore((state) => state.toggleChartAutoFollow);
  const [manualSymbol, setManualSymbol] = useState('');
  const [manualMargin, setManualMargin] = useState(settings.defaultNotionalUsdt);
  const [manualLeverage, setManualLeverage] = useState(1);
  const [manualTakeProfit, setManualTakeProfit] = useState(1.2);
  const [manualStopLoss, setManualStopLoss] = useState(0.7);
  const [modelServerOnline, setModelServerOnline] = useState(false);
  const markPricesRef = useRef<Record<string, number>>({});
  const openDirectionalPositionRef = useRef<(side: SandboxManualSide) => Promise<void>>();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    void hydrateHotkeys();
  }, [hydrateHotkeys]);

  useEffect(() => {
    void loadScannerSettings();
  }, [loadScannerSettings]);

  useEffect(() => {
    let cancelled = false;
    const checkModelServer = async () => {
      const health = await new ModelScoreClient(settings.autoFlipMlServerUrl, false).health();
      if (!cancelled) setModelServerOnline(health.ok);
    };
    void checkModelServer();
    const timer = setInterval(() => void checkModelServer(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [settings.autoFlipMlServerUrl]);

  const tradeSource = snapshot.status.mockMode ? 'MOCK' : 'LIVE';
  const availableSymbols = snapshot.markets.length > 0 ? snapshot.markets.map((market) => market.symbol) : snapshot.status.symbols;
  const selectedSymbol = manualSymbol || availableSymbols[0] || '';
  const selectedMarket = snapshot.markets.find((market) => market.symbol === selectedSymbol);
  const selectedMarkPrice = selectedMarket ? (selectedMarket.binancePrice + selectedMarket.mexcPrice) / 2 : 0;
  const autoFlipInput = useMemo(
    () => selectAutoFlipOpportunities(snapshot, settings),
    [settings, snapshot]
  );
  const autoFlipTrades = useMemo(() => trades.filter((trade) => trade.trigger === 'AUTO_FLIP'), [trades]);
  const autoFlipStats = useMemo(() => summarizeTrades(autoFlipTrades), [autoFlipTrades]);
  const sessionAutoFlipTrades = useMemo(
    () =>
      autoFlipTrades.filter(
        (trade) =>
          trade.status !== 'REJECTED' &&
          (settings.autoFlipSessionStartedAt <= 0 || trade.createdAt >= settings.autoFlipSessionStartedAt)
      ),
    [autoFlipTrades, settings.autoFlipSessionStartedAt]
  );
  const lastAutoFlipTrade = sessionAutoFlipTrades[0];
  const profitGuard = useMemo(() => autoFlipProfitGuardState(trades, settings), [settings, trades]);
  const autoFlipPlans = useMemo(
    () => rankAutoFlipCandidates(autoFlipInput, settings, trades, {}, false).slice(0, 5),
    [autoFlipInput, settings, trades]
  );
  const blockedAutoFlipPlans = useMemo(
    () =>
      autoFlipInput
        .map((opportunity) => buildAutoFlipPlan(opportunity, settings, {}, Date.now(), false))
        .filter((plan) => plan.blockers.length > 0)
        .sort((left, right) => left.blockers.length - right.blockers.length || right.priorityScore - left.priorityScore)
        .slice(0, 3),
    [autoFlipInput, settings]
  );
  const autoFlipFeedback = useMemo(() => {
    if (!settings.autoFlipEnabled) {
      return { mode: 'Paused', reason: 'AutoFlip is OFF' };
    }
    if (snapshot.markets.length === 0 && autoFlipInput.length === 0) {
      return { mode: 'Warmup', reason: 'no market rows' };
    }
    const stronglyStaleQuoteMs = Math.max(settings.autoFlipMaxQuoteAgeMs * 4, 45_000);
    const allQuotesStale =
      autoFlipInput.length > 0 &&
      autoFlipInput.every((opportunity) => Date.now() - opportunity.updatedAt > stronglyStaleQuoteMs);
    if (allQuotesStale) {
      return { mode: 'Warmup', reason: 'all quotes stale' };
    }
    if (sessionAutoFlipTrades.length === 0) {
      return { mode: 'Exploring', reason: 'waiting first executable paper trade' };
    }
    return { mode: 'Trading', reason: `${sessionAutoFlipTrades.length} paper fills this session` };
  }, [autoFlipInput, sessionAutoFlipTrades.length, settings.autoFlipEnabled, settings.autoFlipMaxQuoteAgeMs, snapshot.markets.length]);
  const selectedOpportunity = useMemo(
    () => opportunities.find((opportunity) => opportunity.id === selectedOpportunityId),
    [opportunities, selectedOpportunityId]
  );
  const markPrices = useMemo(
    () =>
      Object.fromEntries(
        snapshot.markets.map((market) => [market.symbol, (market.binancePrice + market.mexcPrice) / 2])
      ),
    [snapshot.markets]
  );
  const followSymbol = useMemo(() => {
    const opportunitySymbol = snapshot.opportunities[0]?.symbol;
    if (opportunitySymbol && availableSymbols.includes(opportunitySymbol)) return opportunitySymbol;
    const hottestMarket = [...snapshot.markets].sort((left, right) => {
      const leftScore = left.activityScore * 0.45 + left.spreadPercent * 18 + left.tradesPerMinute * 0.06;
      const rightScore = right.activityScore * 0.45 + right.spreadPercent * 18 + right.tradesPerMinute * 0.06;
      return rightScore - leftScore;
    })[0];
    return hottestMarket?.symbol ?? availableSymbols[0] ?? '';
  }, [availableSymbols, snapshot.markets, snapshot.opportunities]);

  useEffect(() => {
    markPricesRef.current = markPrices;
  }, [markPrices]);

  useEffect(() => {
    if (!manualSymbol && availableSymbols[0]) setManualSymbol(availableSymbols[0]);
  }, [availableSymbols, manualSymbol]);

  useEffect(() => {
    if (selectedOpportunity?.symbol && selectedOpportunity.symbol !== manualSymbol) {
      setManualSymbol(selectedOpportunity.symbol);
    }
  }, [manualSymbol, selectedOpportunity]);

  useEffect(() => {
    if (hotkeySettings.chartAutoFollow && followSymbol && followSymbol !== selectedSymbol) {
      setManualSymbol(followSymbol);
    }
  }, [followSymbol, hotkeySettings.chartAutoFollow, selectedSymbol]);

  useEffect(() => {
    setManualMargin(settings.defaultNotionalUsdt);
  }, [settings.defaultNotionalUsdt]);

  useEffect(() => {
    markManualPositions(markPrices);
  }, [markManualPositions, markPrices]);

  const openDirectionalPosition = useCallback(async (side: SandboxManualSide) => {
    await refreshMarket();
    const latestMarket = useMarketStore.getState().snapshot.markets.find((market) => market.symbol === selectedSymbol);
    const markPrice = latestMarket ? (latestMarket.binancePrice + latestMarket.mexcPrice) / 2 : selectedMarkPrice;
    if (!selectedSymbol || markPrice <= 0) return;
    await openManualPosition({
      symbol: selectedSymbol,
      side,
      markPrice,
      marginUsdt: manualMargin,
      leverage: manualLeverage,
      takeProfitPercent: manualTakeProfit,
      stopLossPercent: manualStopLoss,
      sourceMode: tradeSource
    });
  }, [
    manualLeverage,
    manualMargin,
    manualStopLoss,
    manualTakeProfit,
    openManualPosition,
    refreshMarket,
    selectedMarkPrice,
    selectedSymbol,
    tradeSource
  ]);

  const runAutoFlipWarmup = useCallback(async () => {
    await refreshMarket();
    const latestSnapshot = useMarketStore.getState().snapshot;
    const latestSettings = useSandboxTradingStore.getState().settings;
    const sourceMode = latestSnapshot.status.mockMode ? 'MOCK' : 'LIVE';
    await runAutoFlip(selectAutoFlipOpportunities(latestSnapshot, latestSettings), sourceMode, true, {
      snapshot: latestSnapshot,
      scannerSettings: useSettingsStore.getState().settings
    });
  }, [refreshMarket, runAutoFlip]);

  const setAutoFlipRuntime = useCallback(async (enabled: boolean) => {
    if (settings.autoFlipEnabled === enabled) {
      if (enabled) {
        await updateSettings(deriveProfitSeekingAutoFlipPatch(settings));
        await runAutoFlipWarmup();
      }
      return;
    }

    if (!enabled) {
      await updateSettings({ autoFlipEnabled: false });
      return;
    }

    await refreshMarket();
    const latestSnapshot = useMarketStore.getState().snapshot;
    const tuned = deriveSandboxSettingsFromMarket(latestSnapshot, settings, scannerSettings);
    const nextScannerSettings = { ...scannerSettings, ...tuned.scannerPatch };
    const tunedSandboxSettings = { ...settings, ...tuned.patch };
    const profitPatch = deriveProfitSeekingAutoFlipPatch(tunedSandboxSettings);
    await saveScannerSettings(nextScannerSettings);
    await useMarketStore.getState().updateSettings(tuned.scannerPatch);
    await updateSettings({
      ...tuned.patch,
      ...profitPatch
    });
    await refreshMarket();
    await runAutoFlipWarmup();
  }, [refreshMarket, runAutoFlipWarmup, saveScannerSettings, scannerSettings, settings, updateSettings]);

  useEffect(() => {
    openDirectionalPositionRef.current = openDirectionalPosition;
  }, [openDirectionalPosition]);

  useEffect(() => {
    if (!hotkeySettings.enabled) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || isEditableTarget(event.target)) return;
      const { bindings } = hotkeySettings;

      if (matchesHotkey(event, bindings.OPEN_LONG)) {
        event.preventDefault();
        void openDirectionalPositionRef.current?.('LONG');
        return;
      }

      if (matchesHotkey(event, bindings.OPEN_SHORT)) {
        event.preventDefault();
        void openDirectionalPositionRef.current?.('SHORT');
        return;
      }

      if (matchesHotkey(event, bindings.CLOSE_ALL_POSITIONS)) {
        event.preventDefault();
        void closeAllManualPositions(markPricesRef.current);
        return;
      }

      if (matchesHotkey(event, bindings.TOGGLE_CHART_FOLLOW)) {
        event.preventDefault();
        void toggleChartAutoFollow();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [closeAllManualPositions, hotkeySettings, toggleChartAutoFollow]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-4">
        <MetricCard title="Sandbox equity" value={formatCurrency(summary.equityUsdt)} hint={`Start ${formatCurrency(summary.startingBalanceUsdt)}`} tone={summary.totalNetPnlUsdt >= 0 ? 'green' : 'red'} />
        <MetricCard title="Net PnL" value={formatCurrency(summary.totalNetPnlUsdt)} hint={`Open ${formatCurrency(summary.openUnrealizedPnlUsdt)}`} tone={summary.totalNetPnlUsdt + summary.openUnrealizedPnlUsdt >= 0 ? 'green' : 'red'} />
        <MetricCard title="Win rate" value={formatPercent(summary.winRate, 0)} hint={`${summary.filledCount} filled · ${summary.partialCount} partial`} tone="blue" />
        <MetricCard title="Auto Flip PnL" value={formatCurrency(autoFlipStats.netPnlUsdt)} hint={`${autoFlipStats.count} auto | ${autoFlipStats.rejected} rejected`} tone={autoFlipStats.netPnlUsdt >= 0 ? 'green' : 'red'} />
        <MetricCard title="Trades" value={summary.tradeCount.toString()} hint={`${summary.openPositionCount} open positions`} tone="yellow" />
      </div>

      <ManualTradingSection
        availableSymbols={availableSymbols}
        selectedSymbol={selectedSymbol}
        selectedMarket={selectedMarket}
        selectedMarkPrice={selectedMarkPrice}
        positions={positions}
        markPrices={markPrices}
        manualMargin={manualMargin}
        manualLeverage={manualLeverage}
        manualTakeProfit={manualTakeProfit}
        manualStopLoss={manualStopLoss}
        setManualSymbol={setManualSymbol}
        setManualMargin={setManualMargin}
        setManualLeverage={setManualLeverage}
        setManualTakeProfit={setManualTakeProfit}
        setManualStopLoss={setManualStopLoss}
        openDirectionalPosition={openDirectionalPosition}
        closeManualPosition={closeManualPosition}
        closeAllManualPositions={closeAllManualPositions}
        clearPositions={clearPositions}
        settings={settings}
        autoFlipStats={autoFlipStats}
        autoFlipTrades={autoFlipTrades}
        autoFlipPlans={autoFlipPlans}
        blockedAutoFlipPlans={blockedAutoFlipPlans}
        profitGuard={profitGuard}
        modeLabel={autoFlipFeedback.mode}
        feedbackReason={autoFlipFeedback.reason}
        candidateCount={autoFlipInput.length}
        lastAutoFlipTrade={lastAutoFlipTrade}
        modelServerOnline={modelServerOnline}
        sourceMode={tradeSource}
        onSetAutoFlipEnabled={setAutoFlipRuntime}
        hotkeySettings={hotkeySettings}
        onToggleChartFollow={toggleChartAutoFollow}
      />

    </div>
  );
}

function ManualTradingSection({
  availableSymbols,
  selectedSymbol,
  selectedMarket,
  selectedMarkPrice,
  positions,
  markPrices,
  manualMargin,
  manualLeverage,
  manualTakeProfit,
  manualStopLoss,
  setManualSymbol,
  setManualMargin,
  setManualLeverage,
  setManualTakeProfit,
  setManualStopLoss,
  openDirectionalPosition,
  closeManualPosition,
  closeAllManualPositions,
  clearPositions,
  settings,
  autoFlipStats,
  autoFlipTrades,
  autoFlipPlans,
  blockedAutoFlipPlans,
  profitGuard,
  modeLabel,
  feedbackReason,
  candidateCount,
  lastAutoFlipTrade,
  modelServerOnline,
  sourceMode,
  onSetAutoFlipEnabled,
  hotkeySettings,
  onToggleChartFollow
}: {
  availableSymbols: string[];
  selectedSymbol: string;
  selectedMarket?: MarketRow;
  selectedMarkPrice: number;
  positions: SandboxManualPosition[];
  markPrices: Record<string, number>;
  manualMargin: number;
  manualLeverage: number;
  manualTakeProfit: number;
  manualStopLoss: number;
  setManualSymbol: (symbol: string) => void;
  setManualMargin: (value: number) => void;
  setManualLeverage: (value: number) => void;
  setManualTakeProfit: (value: number) => void;
  setManualStopLoss: (value: number) => void;
  openDirectionalPosition: (side: SandboxManualSide) => Promise<void>;
  closeManualPosition: (positionId: string, exitPrice: number) => Promise<void>;
  closeAllManualPositions: (markPrices: Record<string, number>) => Promise<void>;
  clearPositions: () => Promise<void>;
  settings: SandboxTradingSettings;
  autoFlipStats: ReturnType<typeof summarizeTrades>;
  autoFlipTrades: SandboxTrade[];
  autoFlipPlans: AutoFlipPlan[];
  blockedAutoFlipPlans: AutoFlipPlan[];
  profitGuard: AutoFlipGuardState;
  modeLabel: string;
  feedbackReason: string;
  candidateCount: number;
  lastAutoFlipTrade?: SandboxTrade;
  modelServerOnline: boolean;
  sourceMode: 'LIVE' | 'MOCK';
  onSetAutoFlipEnabled: (enabled: boolean) => Promise<void>;
  hotkeySettings: HotkeySettings;
  onToggleChartFollow: () => Promise<void>;
}) {
  const sortedPositions = [...positions].sort((left, right) => {
    if (left.status !== right.status) return left.status === 'OPEN' ? -1 : 1;
    const leftTime = left.status === 'OPEN' ? left.createdAt : left.closedAt ?? left.updatedAt;
    const rightTime = right.status === 'OPEN' ? right.createdAt : right.closedAt ?? right.updatedAt;
    return rightTime - leftTime;
  });
  const requestedNotionalUsdt = manualMargin * manualLeverage;
  const effectiveNotionalUsdt = Math.min(requestedNotionalUsdt, settings.maxNotionalUsdt);
  const effectiveLeverage = manualMargin > 0 ? effectiveNotionalUsdt / manualMargin : 0;
  const estimatedRoundTripFeesUsdt = settings.manualFeesEnabled
    ? effectiveNotionalUsdt * (settings.feeBps / 10_000) * 2
    : 0;
  const formatSignedCurrency = (value: number): string =>
    value > 0 ? `+${formatCurrency(value)}` : formatCurrency(value);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[0.78fr_1fr] gap-4">
      <div className="glass-panel rounded-lg p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="metric-label">Manual LONG / SHORT</div>
            <div className="text-sm font-semibold text-slate-100">Paper position from current live mark price</div>
          </div>
          <WalletCards size={18} className="text-radar-blue" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 block">
            <span className="text-xs text-slate-400">Coin</span>
            <select
              value={selectedSymbol}
              onChange={(event) => setManualSymbol(event.target.value)}
              className="mt-2 h-10 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50"
            >
              {availableSymbols.map((symbol) => (
                <option key={symbol} value={symbol}>{symbol}</option>
              ))}
            </select>
          </label>
          <NumberField label="Margin USDT" value={manualMargin} step={25} onChange={setManualMargin} />
          <NumberField label="Leverage x" value={manualLeverage} step={1} onChange={setManualLeverage} />
          <NumberField label="Take profit %" value={manualTakeProfit} step={0.1} onChange={setManualTakeProfit} />
          <NumberField label="Stop loss %" value={manualStopLoss} step={0.1} onChange={setManualStopLoss} />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
          <MiniStat label="Mark" value={selectedMarkPrice > 0 ? formatPrice(selectedMarkPrice) : 'warming'} />
          <MiniStat label="Notional" value={formatCurrency(effectiveNotionalUsdt)} />
          <MiniStat label="Manual fees" value={settings.manualFeesEnabled ? formatCurrency(estimatedRoundTripFeesUsdt) : 'OFF'} />
          <MiniStat label="Eff lev" value={formatLeverage(effectiveLeverage)} />
          <MiniStat label="Binance" value={selectedMarket ? formatPrice(selectedMarket.binancePrice) : 'N/A'} />
          <MiniStat label="MEXC" value={selectedMarket ? formatPrice(selectedMarket.mexcPrice) : 'N/A'} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            disabled={selectedMarkPrice <= 0}
            onClick={() => void openDirectionalPosition('LONG')}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 text-sm font-semibold text-radar-green disabled:cursor-not-allowed disabled:opacity-40"
          >
            <TrendingUp size={16} />
            LONG
          </button>
          <button
            disabled={selectedMarkPrice <= 0}
            onClick={() => void openDirectionalPosition('SHORT')}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-radar-red/30 bg-radar-red/10 text-sm font-semibold text-radar-red disabled:cursor-not-allowed disabled:opacity-40"
          >
            <TrendingDown size={16} />
            SHORT
          </button>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
          <HotkeyHint label="Long" value={hotkeySettings.bindings.OPEN_LONG.label} tone="green" />
          <HotkeyHint label="Short" value={hotkeySettings.bindings.OPEN_SHORT.label} tone="red" />
          <HotkeyHint label="Close" value={hotkeySettings.bindings.CLOSE_ALL_POSITIONS.label} tone="yellow" />
          <HotkeyHint label="Follow" value={hotkeySettings.bindings.TOGGLE_CHART_FOLLOW.label} tone="blue" />
        </div>
        <MarketChartOrderbookPanel
          market={selectedMarket}
          chartAutoFollow={hotkeySettings.chartAutoFollow}
          onToggleChartFollow={onToggleChartFollow}
        />
      </div>

      <div className="glass-panel rounded-lg p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="metric-label">Manual positions</div>
            <div className="text-sm font-semibold text-slate-100">Live paper PnL, close by hand</div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => void closeAllManualPositions(markPrices)} className="inline-flex h-9 items-center gap-2 rounded-md border border-radar-yellow/30 bg-radar-yellow/10 px-3 text-xs font-semibold text-radar-yellow">
              <X size={13} />
              Close all
            </button>
            <button onClick={() => void clearPositions()} title="Clear positions" className="grid h-9 w-9 place-items-center rounded-md border border-radar-red/30 bg-radar-red/10 text-radar-red">
              <Eraser size={15} />
            </button>
          </div>
        </div>
        <div className="max-h-[520px] space-y-1.5 overflow-auto pr-1">
          {sortedPositions.map((position) => {
            const markPrice = markPrices[position.symbol] ?? position.currentPrice;
            const pnlTone = position.netPnlUsdt >= 0 ? 'text-radar-green' : 'text-radar-red';
            if (position.status === 'CLOSED') {
              return (
                <div key={position.id} className="flex items-center justify-between gap-3 rounded-md border border-white/10 bg-black/20 px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-slate-100">{position.symbol}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${position.side === 'LONG' ? 'border-radar-green/25 text-radar-green' : 'border-radar-red/25 text-radar-red'}`}>
                        {position.side}
                      </span>
                      <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">CLOSED</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase text-slate-500">{position.netPnlUsdt >= 0 ? 'Profit' : 'Loss'}</div>
                    <div className={`text-base font-bold ${pnlTone}`}>{formatSignedCurrency(position.netPnlUsdt)}</div>
                  </div>
                </div>
              );
            }

            return (
              <div key={position.id} className="grid grid-cols-[1fr_90px] gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-50">{position.symbol}</span>
                    <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${position.side === 'LONG' ? 'border-radar-green/30 bg-radar-green/10 text-radar-green' : 'border-radar-red/30 bg-radar-red/10 text-radar-red'}`}>
                      {position.side} {formatLeverage(position.leverage)}
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs font-semibold text-slate-300">{position.status}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-6 gap-2 text-xs">
                    <MiniStat label="Entry" value={formatPrice(position.entryPrice)} />
                    <MiniStat label="Mark" value={formatPrice(markPrice)} />
                    <MiniStat label="Margin" value={formatCurrency(position.marginUsdt)} />
                    <MiniStat label="Notional" value={formatCurrency(position.positionNotionalUsdt)} />
                    <MiniStat label="Fees" value={settings.manualFeesEnabled ? formatCurrency(position.entryFeeUsdt + position.exitFeeUsdt) : 'OFF'} />
                    <MiniStat label="TP" value={formatPrice(position.takeProfitPrice)} />
                    <MiniStat label="SL" value={formatPrice(position.stopLossPrice)} />
                  </div>
                </div>
                <div className="flex flex-col items-end justify-between">
                  <div className="text-right">
                    <div className={`font-bold ${pnlTone}`}>{formatCurrency(position.netPnlUsdt)}</div>
                    <div className={`text-xs ${pnlTone}`}>{formatPercent(position.returnOnMarginPercent)}</div>
                  </div>
                  <button
                    disabled={position.status === 'CLOSED'}
                    onClick={() => void closeManualPosition(position.id, markPrice)}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 text-xs font-semibold text-slate-200 disabled:opacity-40"
                  >
                    <X size={12} />
                    Close
                  </button>
                </div>
              </div>
            );
          })}
          {positions.length === 0 && (
            <div className="rounded-lg border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">
              Choose a coin and open a LONG or SHORT paper position.
            </div>
          )}
        </div>
      </div>
      </div>
      <AutoFlipPanel
        settings={settings}
        autoFlipStats={autoFlipStats}
        autoFlipTrades={autoFlipTrades}
        autoFlipPlans={autoFlipPlans}
        blockedAutoFlipPlans={blockedAutoFlipPlans}
        profitGuard={profitGuard}
        modeLabel={modeLabel}
        feedbackReason={feedbackReason}
        candidateCount={candidateCount}
        lastAutoFlipTrade={lastAutoFlipTrade}
        modelServerOnline={modelServerOnline}
        sourceMode={sourceMode}
        onSetAutoFlipEnabled={onSetAutoFlipEnabled}
      />
    </div>
  );
}

function HotkeyHint({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: 'green' | 'blue' | 'yellow' | 'red';
}) {
  const tones = {
    green: 'border-radar-green/25 bg-radar-green/10 text-radar-green',
    blue: 'border-radar-blue/25 bg-radar-blue/10 text-radar-blue',
    yellow: 'border-radar-yellow/25 bg-radar-yellow/10 text-radar-yellow',
    red: 'border-radar-red/25 bg-radar-red/10 text-radar-red'
  };
  return (
    <div className={`rounded-md border p-2 ${tones[tone]}`}>
      <div className="truncate text-[10px] uppercase text-slate-400">{label}</div>
      <div className="mt-1 truncate font-mono font-semibold">{value}</div>
    </div>
  );
}

function MarketChartOrderbookPanel({
  market,
  chartAutoFollow,
  onToggleChartFollow
}: {
  market?: MarketRow;
  chartAutoFollow: boolean;
  onToggleChartFollow: () => Promise<void>;
}) {
  const chartData =
    market?.history && market.history.length > 0
      ? market.history
      : market
        ? [{
            time: market.updatedAt,
            binancePrice: market.binancePrice,
            mexcPrice: market.mexcPrice,
            spreadPercent: market.spreadPercent,
            priceGap: market.mexcPrice - market.binancePrice
          }]
        : [];

  return (
    <div className="mt-4 rounded-lg border border-radar-blue/20 bg-black/20 p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <div className="metric-label">Manual chart</div>
          <div className="text-xs font-semibold text-slate-100">
            {market ? `${market.symbol} Binance / MEXC live divergence` : 'Waiting for selected market'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void onToggleChartFollow()}
            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-semibold ${
              chartAutoFollow
                ? 'border-radar-blue/35 bg-radar-blue/10 text-radar-blue'
                : 'border-white/10 bg-white/5 text-slate-400'
            }`}
          >
            <Target size={13} />
            Follow {chartAutoFollow ? 'ON' : 'OFF'}
          </button>
          <span className="rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 text-xs font-semibold text-radar-green">
            {market ? formatPercent(market.spreadPercent) : 'warming'}
          </span>
        </div>
      </div>
      <div className="mb-3 flex items-center gap-3 text-xs">
        <ChartKey color="bg-radar-blue" label="Binance" />
        <ChartKey color="bg-radar-yellow" label="MEXC" />
        <ChartKey color="bg-radar-green" label="Gap" />
      </div>
      <div className="h-[190px]">
        {chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <XAxis dataKey="time" hide />
              <YAxis yAxisId="price" width={54} domain={['auto', 'auto']} tick={{ fill: '#94a3b8', fontSize: 10 }} tickFormatter={(value: number) => formatPrice(value)} />
              <YAxis yAxisId="gap" orientation="right" width={44} tick={{ fill: '#20f59a', fontSize: 10 }} tickFormatter={(value: number) => formatPrice(value)} />
              <Tooltip
                contentStyle={{ background: '#0c171d', border: '1px solid rgba(32,245,154,0.2)', borderRadius: 6 }}
                formatter={(value, name) => [name === 'Spread %' ? formatPercent(Number(value)) : formatPrice(Number(value)), name]}
                labelFormatter={(value) => formatClockTime(Number(value))}
              />
              <Line yAxisId="price" name="Binance" type="monotone" dataKey="binancePrice" stroke="#2ea8ff" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line yAxisId="price" name="MEXC" type="monotone" dataKey="mexcPrice" stroke="#f6d650" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line yAxisId="gap" name="Gap" type="monotone" dataKey="priceGap" stroke="#20f59a" strokeWidth={2} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="grid h-full place-items-center rounded-md border border-white/10 bg-white/5 text-xs text-slate-400">
            Waiting for live chart samples.
          </div>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <CompactOrderbook title="Binance book" book={market?.orderbooks?.binance} />
        <CompactOrderbook title="MEXC book" book={market?.orderbooks?.mexc} />
      </div>
    </div>
  );
}

function CompactOrderbook({ title, book }: { title: string; book?: OrderbookSnapshot }) {
  const asks = book?.asks.slice(0, 4).reverse() ?? [];
  const bids = book?.bids.slice(0, 4) ?? [];
  const bestBid = book?.bids[0]?.price ?? 0;
  const bestAsk = book?.asks[0]?.price ?? 0;
  const spread = bestBid > 0 && bestAsk > 0 ? ((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 100 : 0;
  const depthUsd = [...asks, ...bids].reduce((sum, level) => sum + level.price * level.quantity, 0);

  return (
    <div className="rounded-md border border-white/10 bg-white/[0.035] p-2">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{title}</div>
          <div className="text-[11px] font-semibold text-slate-200">
            {book ? `${formatPrice(bestBid)} / ${formatPrice(bestAsk)}` : 'warming'}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] text-slate-500">Spread</div>
          <div className="text-[11px] font-semibold text-radar-blue">{spread.toFixed(3)}%</div>
        </div>
      </div>
      <div className="mb-2 flex items-center justify-between rounded bg-black/20 px-2 py-1 text-[10px] text-slate-500">
        <span>Depth</span>
        <span>{formatCompact(depthUsd)} USDT</span>
      </div>
      <div className="space-y-1">
        {asks.map((level, index) => (
          <CompactBookRow key={`ask-${level.price}-${index}`} level={level} side="ask" />
        ))}
        <div className="rounded bg-black/30 px-2 py-1 text-center text-[10px] font-semibold text-slate-500">
          MID {bestBid > 0 && bestAsk > 0 ? formatPrice((bestBid + bestAsk) / 2) : 'warming'}
        </div>
        {bids.map((level, index) => (
          <CompactBookRow key={`bid-${level.price}-${index}`} level={level} side="bid" />
        ))}
      </div>
    </div>
  );
}

function CompactBookRow({ level, side }: { level: OrderbookLevel; side: 'bid' | 'ask' }) {
  const sideClass = side === 'bid' ? 'text-radar-green' : 'text-radar-red';
  const notional = level.price * level.quantity;

  return (
    <div className="grid grid-cols-[1fr_0.75fr] items-center rounded bg-black/20 px-2 py-1 text-[10px]">
      <span className={`font-semibold ${sideClass}`}>{formatPrice(level.price)}</span>
      <span className="text-right text-slate-400">{formatCompact(notional)}</span>
    </div>
  );
}

function AutoFlipPanel({
  settings,
  autoFlipStats,
  autoFlipTrades,
  autoFlipPlans,
  blockedAutoFlipPlans,
  profitGuard,
  modeLabel,
  feedbackReason,
  candidateCount,
  lastAutoFlipTrade,
  modelServerOnline,
  sourceMode,
  onSetAutoFlipEnabled
}: {
  settings: SandboxTradingSettings;
  autoFlipStats: ReturnType<typeof summarizeTrades>;
  autoFlipTrades: SandboxTrade[];
  autoFlipPlans: AutoFlipPlan[];
  blockedAutoFlipPlans: AutoFlipPlan[];
  profitGuard: AutoFlipGuardState;
  modeLabel: string;
  feedbackReason: string;
  candidateCount: number;
  lastAutoFlipTrade?: SandboxTrade;
  modelServerOnline: boolean;
  sourceMode: 'LIVE' | 'MOCK';
  onSetAutoFlipEnabled: (enabled: boolean) => Promise<void>;
}) {
  const recentAutoFlipTrades = autoFlipTrades.slice(0, 6);
  const mlStatus = !settings.autoFlipMlEnabled
    ? 'Rule Only'
    : lastAutoFlipTrade?.mlDecisionSource === 'server'
      ? 'ML Trading'
      : lastAutoFlipTrade?.mlDecisionSource === 'fallback'
        ? 'ML Fallback'
        : settings.autoFlipEnabled
          ? 'Waiting Data'
          : 'Rule Only';
  const mlStatusClass = mlStatus === 'ML Trading'
    ? 'border-radar-green/30 bg-radar-green/10 text-radar-green'
    : mlStatus === 'ML Fallback' || mlStatus === 'Waiting Data'
      ? 'border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow'
      : 'border-white/10 bg-white/5 text-slate-400';

  return (
    <div className="glass-panel rounded-lg p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <div className="metric-label">Auto Flip</div>
          <div className="text-sm font-semibold text-slate-100">
            {autoFlipStats.count} auto trades | PnL {formatCurrency(autoFlipStats.netPnlUsdt)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {sourceMode} forward test | {feedbackReason}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-md border px-3 py-2 text-xs font-semibold ${
            modeLabel === 'Trading'
              ? 'border-radar-green/30 bg-radar-green/10 text-radar-green'
              : modeLabel === 'Exploring'
                ? 'border-radar-yellow/30 bg-radar-yellow/10 text-radar-yellow'
                : settings.autoFlipEnabled
                  ? 'border-radar-blue/30 bg-radar-blue/10 text-radar-blue'
                  : 'border-white/10 bg-white/5 text-slate-400'
          }`}>
            {modeLabel}
          </span>
          <button
            onClick={() => void onSetAutoFlipEnabled(false)}
            className={`inline-flex h-9 items-center justify-center rounded-md border px-4 text-xs font-semibold ${
              settings.autoFlipEnabled
                ? 'border-white/10 bg-white/5 text-slate-400 hover:border-radar-red/30 hover:text-radar-red'
                : 'border-radar-red/30 bg-radar-red/10 text-radar-red'
            }`}
          >
            OFF
          </button>
          <button
            onClick={() => void onSetAutoFlipEnabled(true)}
            className={`inline-flex h-9 items-center justify-center gap-2 rounded-md border px-4 text-xs font-semibold ${
              settings.autoFlipEnabled
                ? 'border-radar-green/30 bg-radar-green/10 text-radar-green'
                : 'border-white/10 bg-white/5 text-slate-300 hover:border-radar-green/30 hover:text-radar-green'
            }`}
          >
            <Zap size={13} />
            ON
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[0.72fr_1fr] gap-4">
        <div className="rounded-md border border-white/10 bg-black/20 p-3">
          <div className="mb-3 flex items-center justify-between rounded-md bg-white/5 px-3 py-2 text-xs">
            <span className="font-semibold uppercase text-slate-400">Profit guard</span>
            <span className={profitGuard.allowed ? 'font-semibold text-radar-green' : 'font-semibold text-radar-red'}>
              {profitGuard.reason}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <MiniStat label="Guard PnL" value={formatCurrency(profitGuard.netPnlUsdt)} />
            <MiniStat label="Drawdown" value={formatCurrency(profitGuard.drawdownUsdt)} />
            <MiniStat label="Loss streak" value={profitGuard.lossStreak.toString()} />
            <MiniStat label="Candidates" value={candidateCount.toString()} />
            <MiniStat label="Attempts" value={autoFlipStats.count.toString()} />
            <MiniStat
              label="Last auto"
              value={lastAutoFlipTrade ? `${lastAutoFlipTrade.symbol} ${formatSignedCurrency(lastAutoFlipTrade.netPnlUsdt)}` : 'none'}
            />
            <MiniStat label="ML" value={mlStatus} />
            <MiniStat label="ML server" value={modelServerOnline ? 'online' : 'offline'} />
            <MiniStat label="ML score" value={lastAutoFlipTrade?.mlScore !== undefined ? lastAutoFlipTrade.mlScore.toFixed(0) : 'N/A'} />
            <MiniStat label="Combined" value={lastAutoFlipTrade?.mlCombinedScore !== undefined ? lastAutoFlipTrade.mlCombinedScore.toFixed(0) : 'N/A'} />
            <MiniStat label="Conf" value={lastAutoFlipTrade?.mlConfidence !== undefined ? formatPercent(lastAutoFlipTrade.mlConfidence * 100, 0) : 'N/A'} />
            <MiniStat label="Model" value={lastAutoFlipTrade?.mlModelVersion ?? 'waiting'} />
            <MiniStat label="Server" value={settings.autoFlipMlServerUrl.replace(/^https?:\/\//, '')} />
          </div>
        </div>

        <div className="rounded-md border border-white/10 bg-black/20 p-3">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-semibold uppercase text-slate-400">Algorithm queue</span>
            <span className={`rounded-md border px-2 py-1 font-semibold ${mlStatusClass}`}>{mlStatus}</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {autoFlipPlans.slice(0, 3).map((plan) => (
              <div key={plan.opportunity.id} className="rounded bg-white/5 px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-100">{plan.opportunity.symbol}</span>
                  <span className="font-semibold text-radar-green">{plan.priorityScore.toFixed(0)} score</span>
                </div>
                <div className="mt-1 flex items-center justify-between text-slate-500">
                  <span>{formatPercent(plan.edge.netEdgePercent)} edge</span>
                  <span>{formatCurrency(plan.expectedProfitUsdt)} exp</span>
                </div>
              </div>
            ))}
            {autoFlipPlans.length === 0 && (
              <div className="col-span-3 rounded bg-white/5 px-3 py-2 text-xs text-slate-500">
                <div>No executable AutoFlip candidate right now.</div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {blockedAutoFlipPlans.slice(0, 2).map((plan) => (
                    <div key={plan.opportunity.id} className="rounded border border-white/10 bg-black/20 p-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-300">{plan.opportunity.symbol}</span>
                        <span>{formatPercent(plan.edge.netEdgePercent)} edge</span>
                      </div>
                      <div className="mt-1 text-radar-yellow">{plan.blockers.slice(0, 2).join(' | ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="mt-4 rounded-md border border-white/10 bg-black/20 p-3">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-semibold uppercase text-slate-400">AutoFlip paper trades</span>
          <span className="font-semibold text-radar-blue">{recentAutoFlipTrades.length} latest</span>
        </div>
        <div className="space-y-2">
          {recentAutoFlipTrades.map((trade) => {
            const pnlTone = trade.netPnlUsdt >= 0 ? 'text-radar-green' : 'text-radar-red';
            return (
              <div key={trade.id} className="grid grid-cols-[1fr_1.4fr_0.8fr_0.8fr] items-center gap-3 rounded-md border border-white/10 bg-white/5 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-100">{trade.symbol}</div>
                  <div className="mt-1 text-[10px] text-slate-500">{formatClockTime(trade.createdAt)} | {trade.status}</div>
                </div>
                <div className="min-w-0">
                  {trade.executionMode === 'MEXC_LEAD_LAG' ? (
                    <>
                      <div className="truncate font-mono text-[11px] text-radar-green">{trade.leadLagSide === 'MEXC_LONG' ? 'BUY MEXC' : 'SELL MEXC'}</div>
                      <div className="truncate font-mono text-[11px] text-radar-blue">BINANCE LEAD</div>
                    </>
                  ) : (
                    <>
                      <div className="truncate font-mono text-[11px] text-radar-green">BUY {trade.buyExchange.toUpperCase()}</div>
                      <div className="truncate font-mono text-[11px] text-radar-red">SELL {trade.sellExchange.toUpperCase()}</div>
                    </>
                  )}
                </div>
                <div>
                  <div className="text-[10px] uppercase text-slate-500">{trade.executionMode === 'MEXC_LEAD_LAG' ? 'Catch-up / ML' : 'Spread / ML'}</div>
                  <div className="font-semibold text-slate-100">
                    {formatPercent(trade.expectedCatchupPercent ?? trade.entrySpreadPercent)} / {trade.mlCombinedScore !== undefined ? trade.mlCombinedScore.toFixed(0) : 'rule'}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-bold ${pnlTone}`}>{formatSignedCurrency(trade.netPnlUsdt)}</div>
                  <div className="text-[10px] text-slate-500">
                    Bal {formatCurrency(trade.balanceAfterUsdt ?? settings.startingBalanceUsdt + trade.netPnlUsdt)}
                  </div>
                </div>
              </div>
            );
          })}
          {recentAutoFlipTrades.length === 0 && (
            <div className="rounded-md border border-white/10 bg-white/5 p-4 text-center text-xs text-slate-400">
              AutoFlip is waiting for the first executable paper BUY/SELL.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ChartKey({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-slate-400">
      <span className={`h-2 w-5 rounded-full ${color}`} />
      {label}
    </span>
  );
}

function MetricCard({
  title,
  value,
  hint,
  tone
}: {
  title: string;
  value: string;
  hint: string;
  tone: 'green' | 'blue' | 'yellow' | 'red';
}) {
  const tones = {
    green: 'text-radar-green',
    blue: 'text-radar-blue',
    yellow: 'text-radar-yellow',
    red: 'text-radar-red'
  };
  return (
    <div className="glass-panel rounded-lg p-4">
      <div className="metric-label">{title}</div>
      <div className={`mt-4 text-2xl font-bold ${tones[tone]}`}>{value}</div>
      <div className="mt-1 text-xs text-slate-400">{hint}</div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-black/20 p-2">
      <div className="text-slate-500">{label}</div>
      <div className="mt-1 font-semibold text-slate-100">{value}</div>
    </div>
  );
}

function NumberField({
  label,
  value,
  step,
  onChange
}: {
  label: string;
  value: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input
        type="number"
        value={value}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 h-9 w-full rounded-md border border-white/10 bg-black/20 px-3 text-sm text-slate-100 outline-none focus:border-radar-blue/50"
      />
    </label>
  );
}
