import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, FlaskConical, Minus, Play, Plus, Settings2, Target, TrendingDown, TrendingUp, WalletCards, X, Zap } from 'lucide-react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useMarketStore } from '../../store/marketStore';
import { useSandboxTradingStore } from '../../store/sandboxTradingStore';
import { formatClockTime, formatCurrency, formatPercent, formatPrice } from '../../core/utils/formatters';
import { matchesHotkey, type HotkeySettings } from '../../core/types/hotkeys';
import type { MarketRow } from '../../core/types/market';
import type { SandboxManualPosition, SandboxManualSide, SandboxTradingSettings } from '../../core/types/sandboxTrading';
import { analyzeExitStrategy } from '../../engine/exitStrategyEngine';
import { useHotkeyStore } from '../../store/hotkeyStore';
import OrderbookLadder from '../components/OrderbookLadder';
import RiskBadge from '../components/RiskBadge';

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName.toLowerCase();
  return target.isContentEditable || tagName === 'input' || tagName === 'textarea' || tagName === 'select';
};

export default function SandboxPage() {
  const snapshot = useMarketStore((state) => state.snapshot);
  const opportunities = snapshot.opportunities;
  const refreshMarket = useMarketStore((state) => state.refresh);
  const hydrate = useSandboxTradingStore((state) => state.hydrate);
  const settings = useSandboxTradingStore((state) => state.settings);
  const trades = useSandboxTradingStore((state) => state.trades);
  const positions = useSandboxTradingStore((state) => state.positions);
  const summary = useSandboxTradingStore((state) => state.summary);
  const executeOpportunity = useSandboxTradingStore((state) => state.executeOpportunity);
  const openManualPosition = useSandboxTradingStore((state) => state.openManualPosition);
  const closeManualPosition = useSandboxTradingStore((state) => state.closeManualPosition);
  const closeAllManualPositions = useSandboxTradingStore((state) => state.closeAllManualPositions);
  const markManualPositions = useSandboxTradingStore((state) => state.markManualPositions);
  const runAutoFlip = useSandboxTradingStore((state) => state.runAutoFlip);
  const updateSettings = useSandboxTradingStore((state) => state.updateSettings);
  const clearTrades = useSandboxTradingStore((state) => state.clearTrades);
  const clearPositions = useSandboxTradingStore((state) => state.clearPositions);
  const hotkeySettings = useHotkeyStore((state) => state.settings);
  const hydrateHotkeys = useHotkeyStore((state) => state.hydrate);
  const toggleChartAutoFollow = useHotkeyStore((state) => state.toggleChartAutoFollow);
  const [manualSymbol, setManualSymbol] = useState('');
  const [manualMargin, setManualMargin] = useState(settings.defaultNotionalUsdt);
  const [manualLeverage, setManualLeverage] = useState(1);
  const [manualTakeProfit, setManualTakeProfit] = useState(1.2);
  const [manualStopLoss, setManualStopLoss] = useState(0.7);
  const markPricesRef = useRef<Record<string, number>>({});
  const openDirectionalPositionRef = useRef<(side: SandboxManualSide) => Promise<void>>();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    void hydrateHotkeys();
  }, [hydrateHotkeys]);

  const tradeSource = snapshot.status.mockMode ? 'MOCK' : 'LIVE';
  const availableSymbols = snapshot.markets.length > 0 ? snapshot.markets.map((market) => market.symbol) : snapshot.status.symbols;
  const selectedSymbol = manualSymbol || availableSymbols[0] || '';
  const selectedMarket = snapshot.markets.find((market) => market.symbol === selectedSymbol);
  const selectedMarkPrice = selectedMarket ? (selectedMarket.binancePrice + selectedMarket.mexcPrice) / 2 : 0;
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

  useEffect(() => {
    if (!settings.autoFlipEnabled) return undefined;
    const timer = setInterval(() => {
      void refreshMarket().then(() => runAutoFlip(useMarketStore.getState().snapshot.opportunities, tradeSource));
    }, 1000);
    return () => clearInterval(timer);
  }, [refreshMarket, runAutoFlip, settings.autoFlipEnabled, tradeSource]);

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
      <div className="grid grid-cols-4 gap-4">
        <MetricCard title="Sandbox equity" value={formatCurrency(summary.equityUsdt)} hint={`Start ${formatCurrency(summary.startingBalanceUsdt)}`} tone={summary.totalNetPnlUsdt >= 0 ? 'green' : 'red'} />
        <MetricCard title="Net PnL" value={formatCurrency(summary.totalNetPnlUsdt)} hint={`Open ${formatCurrency(summary.openUnrealizedPnlUsdt)}`} tone={summary.totalNetPnlUsdt + summary.openUnrealizedPnlUsdt >= 0 ? 'green' : 'red'} />
        <MetricCard title="Win rate" value={formatPercent(summary.winRate, 0)} hint={`${summary.filledCount} filled · ${summary.partialCount} partial`} tone="blue" />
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
        hotkeySettings={hotkeySettings}
        onToggleChartFollow={toggleChartAutoFollow}
      />

      <div className="grid grid-cols-[1fr_0.72fr] gap-4">
        <div className="glass-panel rounded-lg p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="metric-label">Paper execution queue</div>
              <div className="text-sm font-semibold text-slate-100">
                Simulated two-leg flips from {tradeSource === 'LIVE' ? 'current live market data' : 'mock market data'}
              </div>
            </div>
            <FlaskConical size={18} className="text-radar-green" />
          </div>

          <div className="space-y-3">
            {opportunities.slice(0, 8).map((opportunity) => {
              const exitPlan = analyzeExitStrategy(opportunity, settings);
              return (
                <div key={opportunity.id} className="grid grid-cols-[1fr_110px] gap-3 rounded-lg border border-white/10 bg-white/5 p-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="text-lg font-bold text-slate-50">{opportunity.symbol}</div>
                      <span className="rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 text-xs font-semibold text-radar-green">
                        {formatPercent(opportunity.spreadPercent)}
                      </span>
                      <RiskBadge value={opportunity.estimatedExecutionRisk} />
                      {opportunity.feeLeverage?.zeroFeePriority && (
                        <span className="rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 text-xs font-semibold text-radar-green">0FEE</span>
                      )}
                    </div>
                    <div className="mt-2 truncate text-xs text-slate-400">{opportunity.direction.replaceAll('_', ' ')}</div>
                    <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
                      <MiniStat label="Score" value={opportunity.finalScore.toFixed(0)} />
                      <MiniStat label="Liquidity" value={opportunity.liquidityScore.toFixed(0)} />
                      <MiniStat label="Buy" value={formatPrice(Math.min(opportunity.binancePrice, opportunity.mexcPrice))} />
                      <MiniStat label="Sell" value={formatPrice(Math.max(opportunity.binancePrice, opportunity.mexcPrice))} />
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <ExitStat tone="green" label="TP +" value={formatPercent(exitPlan.takeProfitSpreadPercent)} hint={formatCurrency(exitPlan.takeProfitNetUsdt)} />
                      <ExitStat tone="red" label="SL -" value={formatPercent(exitPlan.stopLossSpreadPercent)} hint={formatCurrency(exitPlan.stopLossNetUsdt)} />
                      <ExitStat tone={exitPlan.expectedNetEdgePercent >= 0 ? 'blue' : 'red'} label="Net edge" value={formatPercent(exitPlan.expectedNetEdgePercent)} hint={`RR ${exitPlan.riskReward.toFixed(2)}`} />
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      await refreshMarket();
                      const latestOpportunity = useMarketStore
                        .getState()
                        .snapshot.opportunities.find((item) => item.id === opportunity.id) ?? opportunity;
                      await executeOpportunity(latestOpportunity, tradeSource);
                    }}
                    className="inline-flex h-full min-h-[132px] items-center justify-center gap-2 rounded-md border border-radar-green/30 bg-radar-green/10 px-3 text-sm font-semibold text-radar-green transition hover:bg-radar-green/15"
                    title="Simulate sandbox trade from current scanner data"
                  >
                    <Play size={15} />
                    Manual
                  </button>
                </div>
              );
            })}
            {opportunities.length === 0 && <div className="rounded-lg border border-white/10 bg-white/5 p-8 text-center text-sm text-slate-400">No opportunities are passing scanner filters right now.</div>}
          </div>
        </div>

        <div className="space-y-4">
          <SandboxSettingsPanel settings={settings} onUpdate={(patch) => void updateSettings(patch)} />
          <div className="glass-panel rounded-lg p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="metric-label">Controls</div>
                <div className="text-sm font-semibold text-slate-100">Auto flip and ledger tools</div>
              </div>
              <WalletCards size={18} className="text-radar-blue" />
            </div>
            <button
              onClick={() => void updateSettings({ autoFlipEnabled: !settings.autoFlipEnabled })}
              className={`mb-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border text-sm font-semibold ${
                settings.autoFlipEnabled
                  ? 'border-radar-green/30 bg-radar-green/10 text-radar-green'
                  : 'border-white/10 bg-white/5 text-slate-300'
              }`}
            >
              <Zap size={15} />
              {settings.autoFlipEnabled ? 'Auto Flip ON' : 'Auto Flip OFF'}
            </button>
            <button onClick={() => void clearTrades()} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-radar-red/30 bg-radar-red/10 text-sm font-semibold text-radar-red">
              <Eraser size={15} />
              Clear paper trades
            </button>
          </div>
        </div>
      </div>

      <div className="glass-panel overflow-hidden rounded-lg">
        <div className="border-b border-white/10 p-4">
          <div className="metric-label">Paper trade ledger</div>
          <div className="text-sm font-semibold text-slate-100">No real exchange orders are sent</div>
        </div>
        <div className="max-h-[320px] overflow-auto">
          <table className="w-full table-fixed text-left text-sm">
            <thead className="sticky top-0 bg-radar-panel/95 text-xs text-slate-400 backdrop-blur">
              <tr>
                <th className="w-[110px] px-4 py-3">Pair</th>
                <th className="w-[90px] px-4 py-3">Status</th>
                <th className="w-[120px] px-4 py-3">Notional</th>
                <th className="w-[110px] px-4 py-3">Spread</th>
                <th className="w-[100px] px-4 py-3">Fill</th>
                <th className="w-[120px] px-4 py-3">Fees</th>
                <th className="w-[150px] px-4 py-3">TP / SL</th>
                <th className="w-[120px] px-4 py-3">Net PnL</th>
                <th className="px-4 py-3">Direction</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => (
                <tr key={trade.id} className="border-t border-white/10">
                  <td className="px-4 py-4 font-semibold text-slate-50">{trade.symbol}</td>
                  <td className="px-4 py-4">
                    <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${trade.status === 'REJECTED' ? 'border-radar-red/35 bg-radar-red/10 text-radar-red' : trade.status === 'PARTIAL' ? 'border-radar-yellow/35 bg-radar-yellow/10 text-radar-yellow' : 'border-radar-green/35 bg-radar-green/10 text-radar-green'}`}>
                      {trade.status}
                    </span>
                  </td>
                  <td className="px-4 py-4 text-slate-300">{formatCurrency(trade.filledNotionalUsdt || trade.requestedNotionalUsdt)}</td>
                  <td className="px-4 py-4 text-radar-green">{formatPercent(trade.entrySpreadPercent)}</td>
                  <td className="px-4 py-4 text-slate-300">{formatPercent(trade.fillRatio * 100, 0)}</td>
                  <td className="px-4 py-4 text-slate-300">{formatCurrency(trade.feesUsdt)}</td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-1 text-xs">
                      <span className="inline-flex items-center gap-1 rounded-md border border-radar-green/30 bg-radar-green/10 px-2 py-1 font-semibold text-radar-green">
                        <Plus size={11} />
                        {formatPercent(trade.takeProfitSpreadPercent ?? 0)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-radar-red/30 bg-radar-red/10 px-2 py-1 font-semibold text-radar-red">
                        <Minus size={11} />
                        {formatPercent(trade.stopLossSpreadPercent ?? 0)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">{trade.trigger ?? 'MANUAL'}</div>
                  </td>
                  <td className={trade.netPnlUsdt >= 0 ? 'px-4 py-4 font-semibold text-radar-green' : 'px-4 py-4 font-semibold text-radar-red'}>
                    {formatCurrency(trade.netPnlUsdt)}
                  </td>
                  <td className="truncate px-4 py-4 text-xs text-slate-400">{trade.rejectReason ?? trade.direction.replaceAll('_', ' ')}</td>
                </tr>
              ))}
              {trades.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-400">
                    Execute a paper trade from the queue to populate the sandbox ledger.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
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
  hotkeySettings: HotkeySettings;
  onToggleChartFollow: () => Promise<void>;
}) {
  const sortedPositions = [...positions].sort((left, right) => {
    if (left.status !== right.status) return left.status === 'OPEN' ? -1 : 1;
    const leftTime = left.status === 'OPEN' ? left.createdAt : left.closedAt ?? left.updatedAt;
    const rightTime = right.status === 'OPEN' ? right.createdAt : right.closedAt ?? right.updatedAt;
    return rightTime - leftTime;
  });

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
        <div className="max-h-[280px] space-y-2 overflow-auto pr-1">
          {sortedPositions.map((position) => {
            const markPrice = markPrices[position.symbol] ?? position.currentPrice;
            const pnlTone = position.netPnlUsdt >= 0 ? 'text-radar-green' : 'text-radar-red';
            return (
              <div key={position.id} className="grid grid-cols-[1fr_90px] gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-50">{position.symbol}</span>
                    <span className={`rounded-md border px-2 py-1 text-xs font-semibold ${position.side === 'LONG' ? 'border-radar-green/30 bg-radar-green/10 text-radar-green' : 'border-radar-red/30 bg-radar-red/10 text-radar-red'}`}>
                      {position.side} {position.leverage}x
                    </span>
                    <span className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs font-semibold text-slate-300">{position.status}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-5 gap-2 text-xs">
                    <MiniStat label="Entry" value={formatPrice(position.entryPrice)} />
                    <MiniStat label="Mark" value={formatPrice(markPrice)} />
                    <MiniStat label="Margin" value={formatCurrency(position.marginUsdt)} />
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
      <SandboxMarketPanels market={selectedMarket} chartAutoFollow={hotkeySettings.chartAutoFollow} onToggleChartFollow={onToggleChartFollow} />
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

function SandboxMarketPanels({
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
    <div className="grid grid-cols-[1fr_0.9fr] gap-4">
      <div className="glass-panel rounded-lg p-4">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="metric-label">Manual chart</div>
            <div className="text-sm font-semibold text-slate-100">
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
        <div className="h-[250px]">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <XAxis dataKey="time" hide />
                <YAxis yAxisId="price" width={62} domain={['auto', 'auto']} tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(value: number) => formatPrice(value)} />
                <YAxis yAxisId="gap" orientation="right" width={52} tick={{ fill: '#20f59a', fontSize: 11 }} tickFormatter={(value: number) => formatPrice(value)} />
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
            <div className="grid h-full place-items-center rounded-lg border border-white/10 bg-white/5 text-sm text-slate-400">
              Waiting for live chart samples.
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <OrderbookLadder title="Binance" book={market?.orderbooks?.binance} />
        <OrderbookLadder title="MEXC" book={market?.orderbooks?.mexc} />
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

function ExitStat({
  label,
  value,
  hint,
  tone
}: {
  label: string;
  value: string;
  hint: string;
  tone: 'green' | 'blue' | 'red';
}) {
  const tones = {
    green: 'border-radar-green/25 bg-radar-green/10 text-radar-green',
    blue: 'border-radar-blue/25 bg-radar-blue/10 text-radar-blue',
    red: 'border-radar-red/25 bg-radar-red/10 text-radar-red'
  };
  const Icon = tone === 'red' ? Minus : Plus;
  return (
    <div className={`rounded-md border p-2 ${tones[tone]}`}>
      <div className="flex items-center gap-1 text-xs font-semibold">
        <Icon size={12} />
        {label}
      </div>
      <div className="mt-1 text-sm font-bold">{value}</div>
      <div className="mt-1 truncate text-xs opacity-75">{hint}</div>
    </div>
  );
}

function SandboxSettingsPanel({
  settings,
  onUpdate
}: {
  settings: SandboxTradingSettings;
  onUpdate: (patch: Partial<SandboxTradingSettings>) => void;
}) {
  return (
    <div className="glass-panel rounded-lg p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <div className="metric-label">Sandbox rules</div>
          <div className="text-sm font-semibold text-slate-100">Fees, slippage, limits</div>
        </div>
        <Settings2 size={18} className="text-radar-yellow" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Start balance" value={settings.startingBalanceUsdt} step={100} onChange={(value) => onUpdate({ startingBalanceUsdt: value })} />
        <NumberField label="Notional" value={settings.defaultNotionalUsdt} step={50} onChange={(value) => onUpdate({ defaultNotionalUsdt: value })} />
        <NumberField label="Max notional" value={settings.maxNotionalUsdt} step={50} onChange={(value) => onUpdate({ maxNotionalUsdt: value })} />
        <NumberField label="Min score" value={settings.minFinalScore} step={1} onChange={(value) => onUpdate({ minFinalScore: value })} />
        <NumberField label="Fee bps" value={settings.feeBps} step={1} onChange={(value) => onUpdate({ feeBps: value })} />
        <NumberField label="Slippage bps" value={settings.slippageBps} step={1} onChange={(value) => onUpdate({ slippageBps: value })} />
        <NumberField label="Auto cooldown ms" value={settings.autoFlipCooldownMs} step={1000} onChange={(value) => onUpdate({ autoFlipCooldownMs: value })} />
        <NumberField label="Auto trades/cycle" value={settings.autoFlipMaxTradesPerCycle} step={1} onChange={(value) => onUpdate({ autoFlipMaxTradesPerCycle: value })} />
        <NumberField label="Min net edge %" value={settings.autoFlipMinNetEdgePercent} step={0.05} onChange={(value) => onUpdate({ autoFlipMinNetEdgePercent: value })} />
        <NumberField label="Min confidence" value={settings.autoFlipMinConfidence} step={1} onChange={(value) => onUpdate({ autoFlipMinConfidence: value })} />
        <NumberField label="Min RR" value={settings.autoFlipMinRiskReward} step={0.05} onChange={(value) => onUpdate({ autoFlipMinRiskReward: value })} />
      </div>
      <label className="mt-4 flex items-center justify-between rounded-md border border-radar-green/20 bg-radar-green/10 p-3 text-sm">
        <span className="font-semibold text-slate-100">Auto Flip sandbox</span>
        <input type="checkbox" checked={settings.autoFlipEnabled} onChange={(event) => onUpdate({ autoFlipEnabled: event.target.checked })} className="h-5 w-5 accent-radar-green" />
      </label>
      <label className="mt-4 flex items-center justify-between rounded-md border border-white/10 bg-white/5 p-3 text-sm">
        <span className="font-semibold text-slate-100">Reject high risk</span>
        <input type="checkbox" checked={settings.rejectHighRisk} onChange={(event) => onUpdate({ rejectHighRisk: event.target.checked })} className="h-5 w-5 accent-radar-green" />
      </label>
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
