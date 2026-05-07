import { DEFAULT_SCAN_SYMBOLS, DEFAULT_SETTINGS, type ScannerSettings } from '../core/config/defaultSettings';
import type {
  ConnectionStatus,
  CrossMarketState,
  ExchangeId,
  MarketEvent,
  MarketRow,
  MarketTicker,
  OrderbookSnapshot
} from '../core/types/market';
import type { FeeRateProfile } from '../core/types/feeLeverage';
import type { Opportunity, OpportunityDetails } from '../core/types/opportunity';
import type { OrderbookHealth, OrderbookPressure } from '../core/types/orderbook';
import type { ScannerSnapshot, ScannerStats } from '../core/types/scanner';
import { settingsStorage } from '../core/storage/settingsStorage';
import { calculateSpreadPercent, SpreadEngine } from '../engine/spreadEngine';
import { VolatilityEngine } from '../engine/volatilityEngine';
import { ActivityEngine } from '../engine/activityEngine';
import { evaluateLiquidity } from '../engine/liquidityEngine';
import { analyzeOrderbookPressure } from '../engine/orderbookEngine';
import { MomentumEngine } from '../engine/momentumEngine';
import { buildOpportunity } from '../engine/opportunityEngine';
import { fetchBinance24hTickers, fetchBinanceDepth } from '../exchanges/binance/binanceRest';
import { fetchMexc24hTickers, fetchMexcDepth, fetchMexcSpotFeeProfiles } from '../exchanges/mexc/mexcRest';
import { fetchMexcContractLeverageCaps } from '../exchanges/mexc/mexcContractRest';
import { markEnd, markStart } from '../core/utils/performance';
import { average } from '../core/utils/math';
import { detectConnectionStatus } from './staleConnectionDetector';
import { WebsocketManager } from './websocketManager';
import { Heartbeat } from './heartbeat';
import { ReconnectManager } from './reconnectManager';
import { broadcastSnapshot } from './messageBus';

const emptyExchangeState = () => ({ lastEventAt: 0 });

const healthRank: Record<OrderbookHealth, number> = { BAD: 0, NORMAL: 1, GOOD: 2 };

export class ScannerLoop {
  private settings: ScannerSettings = DEFAULT_SETTINGS;
  private readonly markets = new Map<string, CrossMarketState>();
  private readonly opportunities = new Map<string, Opportunity>();
  private readonly marketRows = new Map<string, MarketRow>();
  private readonly details = new Map<string, OpportunityDetails>();
  private readonly contractLeverageCaps = new Map<string, number>();
  private readonly mexcSpotFeeProfiles = new Map<string, FeeRateProfile>();
  private readonly spreadEngine = new SpreadEngine();
  private readonly volatilityEngine = new VolatilityEngine();
  private readonly activityEngine = new ActivityEngine();
  private readonly momentumEngine = new MomentumEngine();
  private readonly reconnectManager = new ReconnectManager();
  private websocketManager?: WebsocketManager;
  private snapshotTimer?: number;
  private mockTimer?: number;
  private restFallbackTimer?: number;
  private staleTimer?: number;
  private heartbeat = new Heartbeat(() => this.websocketManager?.heartbeat());
  private running = false;
  private reconnects = 0;
  private lastEventAt: Record<ExchangeId, number> = { binance: 0, mexc: 0 };
  private status: Record<ExchangeId, ConnectionStatus> = { binance: 'idle', mexc: 'idle' };
  private internalLatencyMs = 0;
  private mockPrices = new Map<string, number>();

  async init(): Promise<void> {
    this.settings = await settingsStorage.load();
    await this.start();
  }

  async start(): Promise<void> {
    this.running = true;
    this.stopTimers();
    this.startSnapshotPump();
    this.startStaleDetector();

    if (this.settings.mockMode) {
      this.startMockMode();
      return;
    }

    this.startLiveWebsockets();
    this.heartbeat.start();
    this.startRestFallback();
    const startedSymbols = this.settings.symbols.join('|');
    void this.bootstrapLiveState().then(() => {
      if (!this.running || this.settings.mockMode) return;
      if (this.settings.symbols.join('|') !== startedSymbols) this.startLiveWebsockets();
      this.publish();
    });
  }

  stop(): void {
    this.running = false;
    this.stopTimers();
    this.websocketManager?.stop();
    this.websocketManager = undefined;
    this.status = { binance: 'idle', mexc: 'idle' };
    this.reconnectManager.clear();
    this.publish();
  }

  async updateSettings(partial: Partial<ScannerSettings>): Promise<ScannerSettings> {
    this.settings = { ...this.settings, ...partial };
    await settingsStorage.save(this.settings);
    if (this.running) await this.start();
    return this.settings;
  }

  getSettings(): ScannerSettings {
    return this.settings;
  }

  getSnapshot(): ScannerSnapshot {
    const opportunities = [...this.opportunities.values()]
      .sort((left, right) => {
        const zeroFeeDelta = Number(Boolean(right.feeLeverage?.zeroFeePriority)) - Number(Boolean(left.feeLeverage?.zeroFeePriority));
        if (zeroFeeDelta !== 0) return zeroFeeDelta;
        return right.finalScore - left.finalScore;
      })
      .slice(0, this.settings.maxDisplayedOpportunities);
    const markets = [...this.marketRows.values()].sort((left, right) => right.spreadPercent - left.spreadPercent);
    const details = opportunities.map((opportunity) => this.details.get(opportunity.id)).filter(Boolean) as OpportunityDetails[];
    return {
      status: {
        running: this.running,
        mockMode: this.settings.mockMode,
        lastUpdateAt: Math.max(this.lastEventAt.binance, this.lastEventAt.mexc, 0),
        binance: this.status.binance,
        mexc: this.status.mexc,
        symbols: this.settings.symbols,
        internalLatencyMs: this.internalLatencyMs,
        reconnects: this.reconnects
      },
      opportunities,
      markets,
      details,
      stats: this.calculateStats(opportunities, markets),
      updatedAt: Date.now()
    };
  }

  private startLiveWebsockets(): void {
    this.websocketManager = new WebsocketManager({
      onEvent: (event) => this.handleMarketEvent(event),
      onStatus: (exchange, status) => this.handleExchangeStatus(exchange, status)
    });
    this.websocketManager.start(this.settings);
  }

  private async bootstrapLiveState(): Promise<void> {
    try {
      const [binanceResult, mexcResult, mexcLeverageCaps] = await Promise.all([
        fetchBinance24hTickers().then((tickers) => ({ ok: true as const, tickers })).catch((error: Error) => ({ ok: false as const, error })),
        fetchMexc24hTickers().then((tickers) => ({ ok: true as const, tickers })).catch((error: Error) => ({ ok: false as const, error })),
        fetchMexcContractLeverageCaps().catch(() => new Map<string, number>())
      ]);
      const binanceTickers = binanceResult.ok ? binanceResult.tickers : [];
      const mexcTickers = mexcResult.ok ? mexcResult.tickers : [];
      if (!binanceResult.ok) console.warn('FLIP RADAR Binance REST bootstrap unavailable.', binanceResult.error);
      if (!mexcResult.ok) console.warn('FLIP RADAR MEXC REST bootstrap unavailable.', mexcResult.error);
      this.contractLeverageCaps.clear();
      mexcLeverageCaps.forEach((value, key) => this.contractLeverageCaps.set(key, value));
      const binanceBySymbol = new Map(binanceTickers.map((ticker) => [ticker.symbol, ticker]));
      const mexcBySymbol = new Map(mexcTickers.map((ticker) => [ticker.symbol, ticker]));
      const usingDefaultUniverse = this.settings.symbols.join('|') === DEFAULT_SCAN_SYMBOLS.join('|');
      if (usingDefaultUniverse && binanceBySymbol.size > 0 && mexcBySymbol.size > 0) {
        this.settings = {
          ...this.settings,
          symbols: [...binanceBySymbol.keys()]
            .filter((symbol) => mexcBySymbol.has(symbol) && symbol.endsWith('USDT'))
            .map((symbol) => ({
              symbol,
              volume: Math.min(binanceBySymbol.get(symbol)?.volume24h ?? 0, mexcBySymbol.get(symbol)?.volume24h ?? 0)
            }))
            .sort((left, right) => right.volume - left.volume)
            .slice(0, DEFAULT_SCAN_SYMBOLS.length)
            .map((entry) => entry.symbol)
        };
      }

      const mexcSpotFees = await fetchMexcSpotFeeProfiles(this.settings.symbols).catch(() => new Map<string, FeeRateProfile>());
      this.mexcSpotFeeProfiles.clear();
      mexcSpotFees.forEach((value, key) => this.mexcSpotFeeProfiles.set(key, value));

      for (const symbol of this.settings.symbols) {
        const state = this.ensureMarketState(symbol);
        const binanceTicker = binanceBySymbol.get(symbol);
        const mexcTicker = mexcBySymbol.get(symbol);
        if (binanceTicker) state.binance.ticker = binanceTicker;
        if (mexcTicker) state.mexc.ticker = mexcTicker;
      }

      await Promise.allSettled(
        this.settings.symbols.slice(0, 12).flatMap((symbol) => [
          fetchBinanceDepth(symbol, 20).then((depth) => this.handleMarketEvent({ type: 'orderbook', exchange: 'binance', payload: depth })),
          fetchMexcDepth(symbol, 20).then((depth) => this.handleMarketEvent({ type: 'orderbook', exchange: 'mexc', payload: depth }))
        ])
      );
      await this.refreshRestTickers();
    } catch (error) {
      console.warn('FLIP RADAR bootstrap failed, live WebSockets will still start.', error);
    }
  }

  private startRestFallback(): void {
    void this.refreshRestTickers();
    this.restFallbackTimer = setInterval(() => {
      void this.refreshRestTickers();
    }, Math.max(3000, this.settings.scanIntervalMs * 12)) as unknown as number;
  }

  private async refreshRestTickers(): Promise<void> {
    if (!this.running || this.settings.mockMode) return;
    const [binanceResult, mexcResult] = await Promise.allSettled([
      fetchBinance24hTickers(),
      fetchMexc24hTickers()
    ]);
    const symbols = new Set(this.settings.symbols);
    if (binanceResult.status === 'fulfilled') {
      binanceResult.value
        .filter((ticker) => symbols.has(ticker.symbol))
        .forEach((ticker) => this.handleMarketEvent({ type: 'ticker', exchange: 'binance', payload: ticker }));
    }
    if (mexcResult.status === 'fulfilled') {
      mexcResult.value
        .filter((ticker) => symbols.has(ticker.symbol))
        .forEach((ticker) => this.handleMarketEvent({ type: 'ticker', exchange: 'mexc', payload: ticker }));
    }
  }

  private handleExchangeStatus(exchange: ExchangeId, status: ConnectionStatus): void {
    this.status[exchange] = status;
    if (status === 'connected') this.reconnectManager.markHealthy(exchange);
    if (this.running && !this.settings.mockMode && (status === 'error' || status === 'idle')) {
      this.reconnectManager.schedule(exchange, () => {
        this.reconnects += 1;
        this.status[exchange] = 'reconnecting';
        this.startLiveWebsockets();
      });
    }
    this.publish();
  }

  private handleMarketEvent(event: MarketEvent): void {
    markStart('market-event');
    const symbol = event.payload.symbol;
    const state = this.ensureMarketState(symbol);
    const exchangeState = state[event.exchange];

    if (event.type === 'ticker') {
      const previous = exchangeState.ticker;
      exchangeState.ticker = {
        ...event.payload,
        volume24h: event.payload.volume24h || previous?.volume24h || 0,
        quoteVolume24h: event.payload.quoteVolume24h || previous?.quoteVolume24h || 0,
        priceChangePercent: event.payload.priceChangePercent || previous?.priceChangePercent || 0
      };
      exchangeState.lastEventAt = event.payload.updatedAt;
    }

    if (event.type === 'trade') {
      exchangeState.lastTrade = event.payload;
      exchangeState.lastEventAt = event.payload.tradeTime;
      this.activityEngine.recordTrade(event.payload);
    }

    if (event.type === 'orderbook') {
      exchangeState.orderbook = this.mergeOrderbook(exchangeState.orderbook, event.payload);
      exchangeState.lastEventAt = event.payload.updatedAt;
      this.activityEngine.recordOrderbookUpdate(symbol, event.payload.updatedAt);
    }

    this.lastEventAt[event.exchange] = exchangeState.lastEventAt;
    this.recalculateSymbol(symbol, Date.now());
    this.internalLatencyMs = markEnd('market-event');
  }

  private recalculateSymbol(symbol: string, timestamp: number): void {
    const state = this.ensureMarketState(symbol);
    const binanceTicker = state.binance.ticker;
    const mexcTicker = state.mexc.ticker;
    if (!binanceTicker || !mexcTicker) return;

    const spread = this.spreadEngine.update({
      symbol,
      binancePrice: binanceTicker.lastPrice,
      mexcPrice: mexcTicker.lastPrice,
      timestamp,
      minSpreadPercent: this.settings.minSpreadPercent
    });
    const midPrice = (binanceTicker.lastPrice + mexcTicker.lastPrice) / 2;
    const volatility = this.volatilityEngine.update(symbol, midPrice, timestamp);
    const activity = this.activityEngine.analyze(symbol, timestamp);
    const liquidity = this.combineLiquidity(symbol, state.binance.orderbook, state.mexc.orderbook, timestamp);
    const orderbook = this.combineOrderbookPressure(symbol, state.binance.orderbook, state.mexc.orderbook, timestamp);
    const momentum = this.momentumEngine.update(symbol, midPrice, timestamp, spread.velocity, activity.buyPressure);
    const mexcFeeProfile = this.mexcSpotFeeProfiles.get(symbol);

    const opportunity = buildOpportunity({
      symbol,
      binanceTicker,
      mexcTicker,
      spread,
      volatility,
      activity,
      liquidity,
      orderbook,
      momentum,
      settings: this.settings,
      now: timestamp,
      exchangeMaxLeverage: this.contractLeverageCaps.get(symbol),
      feeOverrides: mexcFeeProfile ? { mexc: mexcFeeProfile } : undefined
    });

    [...this.opportunities.values()].forEach((existing) => {
      if (existing.symbol === symbol) this.opportunities.delete(existing.id);
    });

    if (opportunity) {
      this.opportunities.set(opportunity.id, opportunity);
      this.details.set(opportunity.id, {
        ...opportunity,
        spreadHistory: this.spreadEngine.history(symbol).slice(-60).map((point) => ({
          time: point.timestamp,
          spread: point.spreadPercent,
          binancePrice: point.binancePrice,
          mexcPrice: point.mexcPrice,
          priceGap: point.mexcPrice - point.binancePrice
        })),
        volatilityHistory: this.volatilityEngine.history(symbol).slice(-60).map((point) => ({
          time: point.timestamp,
          score: calculateSpreadPercent(point.price, midPrice)
        })),
        orderbooks: {
          binance: state.binance.orderbook,
          mexc: state.mexc.orderbook
        },
        buyPressure: activity.buyPressure,
        sellPressure: activity.sellPressure,
        orderbookImbalance: orderbook.imbalance,
        recommendation:
          opportunity.estimatedExecutionRisk === 'HIGH'
            ? 'AVOID'
            : opportunity.finalScore >= 72 && opportunity.orderbookHealth !== 'BAD'
              ? 'MANUAL_REVIEW'
              : 'WATCH'
      });
    }

    this.marketRows.set(symbol, {
      symbol,
      binancePrice: binanceTicker.lastPrice,
      mexcPrice: mexcTicker.lastPrice,
      spreadPercent: spread.spreadPercent,
      volume24h: Math.min(binanceTicker.volume24h, mexcTicker.volume24h),
      tradesPerMinute: activity.tradesPerMinute,
      activityScore: activity.score,
      liquidityScore: liquidity.score,
      orderbooks: {
        binance: state.binance.orderbook,
        mexc: state.mexc.orderbook
      },
      history: this.spreadEngine.history(symbol).slice(-80).map((point) => ({
        time: point.timestamp,
        binancePrice: point.binancePrice,
        mexcPrice: point.mexcPrice,
        spreadPercent: point.spreadPercent,
        priceGap: point.mexcPrice - point.binancePrice
      })),
      updatedAt: timestamp
    });
  }

  private combineLiquidity(
    symbol: string,
    binance?: OrderbookSnapshot,
    mexc?: OrderbookSnapshot,
    timestamp = Date.now()
  ) {
    const empty = {
      symbol,
      score: 0,
      bidDepth: 0,
      askDepth: 0,
      totalDepth: 0,
      bidAskSpreadPercent: 100,
      estimatedSlippagePercent: 100,
      resilience: 0,
      health: 'BAD' as const,
      updatedAt: timestamp
    };
    if (!binance && !mexc) return empty;
    const snapshots = [binance, mexc].filter(Boolean).map((book) => evaluateLiquidity(book as OrderbookSnapshot, timestamp));
    const weakest = snapshots.sort((left, right) => left.score - right.score)[0];
    return {
      ...weakest,
      symbol,
      score: Math.min(...snapshots.map((snapshot) => snapshot.score)),
      bidDepth: Math.min(...snapshots.map((snapshot) => snapshot.bidDepth)),
      askDepth: Math.min(...snapshots.map((snapshot) => snapshot.askDepth)),
      totalDepth: Math.min(...snapshots.map((snapshot) => snapshot.totalDepth)),
      health: snapshots.some((snapshot) => snapshot.health === 'BAD') ? 'BAD' : snapshots.every((snapshot) => snapshot.health === 'GOOD') ? 'GOOD' : 'NORMAL',
      updatedAt: timestamp
    };
  }

  private combineOrderbookPressure(
    symbol: string,
    binance?: OrderbookSnapshot,
    mexc?: OrderbookSnapshot,
    timestamp = Date.now()
  ): OrderbookPressure {
    const books = [binance, mexc].filter(Boolean) as OrderbookSnapshot[];
    if (books.length === 0) {
      return {
        symbol,
        bidPressure: 0,
        askPressure: 0,
        imbalance: 0,
        wallStrength: 0,
        spoofingRisk: 100,
        aggressiveOrderFlow: 0,
        health: 'BAD',
        updatedAt: timestamp
      };
    }
    const pressures = books.map(analyzeOrderbookPressure);
    const worst = pressures.reduce((left, right) => (healthRank[left.health] <= healthRank[right.health] ? left : right));
    return {
      symbol,
      bidPressure: average(pressures.map((pressure) => pressure.bidPressure)),
      askPressure: average(pressures.map((pressure) => pressure.askPressure)),
      imbalance: average(pressures.map((pressure) => pressure.imbalance)),
      wallStrength: Math.max(...pressures.map((pressure) => pressure.wallStrength)),
      spoofingRisk: Math.max(...pressures.map((pressure) => pressure.spoofingRisk)),
      aggressiveOrderFlow: average(pressures.map((pressure) => pressure.aggressiveOrderFlow)),
      health: worst.health,
      updatedAt: timestamp
    };
  }

  private mergeOrderbook(existing: OrderbookSnapshot | undefined, incoming: OrderbookSnapshot): OrderbookSnapshot {
    if (!existing || incoming.bids.length > 1 || incoming.asks.length > 1) return incoming;
    return {
      ...incoming,
      bids: incoming.bids.length === 1 ? [incoming.bids[0], ...existing.bids.slice(1)] : existing.bids,
      asks: incoming.asks.length === 1 ? [incoming.asks[0], ...existing.asks.slice(1)] : existing.asks
    };
  }

  private ensureMarketState(symbol: string): CrossMarketState {
    const existing = this.markets.get(symbol);
    if (existing) return existing;
    const state: CrossMarketState = {
      symbol,
      binance: emptyExchangeState(),
      mexc: emptyExchangeState()
    };
    this.markets.set(symbol, state);
    return state;
  }

  private startMockMode(): void {
    this.status = { binance: 'connected', mexc: 'connected' };
    this.lastEventAt = { binance: Date.now(), mexc: Date.now() };
    this.mexcSpotFeeProfiles.clear();
    this.settings.symbols.forEach((symbol) => {
      this.mexcSpotFeeProfiles.set(symbol, {
        makerFeeBps: 0,
        takerFeeBps: symbol === 'XRPUSDT' ? 0 : 5
      });
    });
    this.settings.symbols.forEach((symbol, index) => this.mockPrices.set(symbol, [65000, 3200, 180, 610, 0.55][index] ?? 20 + index * 3));
    this.mockTimer = setInterval(() => this.generateMockTick(), this.settings.scanIntervalMs) as unknown as number;
  }

  private generateMockTick(): void {
    const timestamp = Date.now();
    this.settings.symbols.slice(0, 18).forEach((symbol, index) => {
      const base = this.mockPrices.get(symbol) ?? 10 + index;
      const drift = Math.sin(timestamp / 9000 + index) * 0.0012 + (Math.random() - 0.5) * 0.001;
      const next = Math.max(0.000001, base * (1 + drift));
      this.mockPrices.set(symbol, next);
      const symbolPhase = index * 0.73;
      const symbolBias = (index % 7) * 0.00055;
      const activeSpread =
        index % 4 === 0
          ? 0.0115 + symbolBias + Math.sin(timestamp / 2500 + symbolPhase) * 0.0038 + Math.random() * 0.0008
          : 0.002 + symbolBias * 0.35 + Math.random() * 0.004;
      const binancePrice = next;
      const mexcPrice = next * (1 + activeSpread);
      const volume24h = 2_000_000 + index * 750_000;
      this.emitMockExchange(symbol, 'binance', binancePrice, volume24h, timestamp, index);
      this.emitMockExchange(symbol, 'mexc', mexcPrice, volume24h * 0.86, timestamp, index);
    });
  }

  private emitMockExchange(symbol: string, exchange: ExchangeId, price: number, volume24h: number, timestamp: number, index: number): void {
    const spread = price * (0.00025 + index * 0.00001);
    const ticker: MarketTicker = {
      symbol,
      exchange,
      lastPrice: price,
      bidPrice: price - spread,
      askPrice: price + spread,
      bidQty: 80 + index * 8,
      askQty: 75 + index * 7,
      volume24h,
      quoteVolume24h: volume24h,
      priceChangePercent: Math.sin(timestamp / 60_000 + index) * 8,
      updatedAt: timestamp
    };
    this.handleMarketEvent({ type: 'ticker', exchange, payload: ticker });
    this.handleMarketEvent({
      type: 'orderbook',
      exchange,
      payload: {
        symbol,
        exchange,
        bids: Array.from({ length: 12 }, (_, level) => ({
          price: price * (1 - 0.0003 * (level + 1)),
          quantity: 55 + index * 5 + level * 4
        })),
        asks: Array.from({ length: 12 }, (_, level) => ({
          price: price * (1 + 0.0003 * (level + 1)),
          quantity: 52 + index * 5 + level * 3
        })),
        updatedAt: timestamp
      }
    });
    const trades = index % 4 === 0 ? 4 : 1;
    for (let count = 0; count < trades; count += 1) {
      this.handleMarketEvent({
        type: 'trade',
        exchange,
        payload: {
          symbol,
          exchange,
          price: price * (1 + (Math.random() - 0.5) * 0.0006),
          quantity: 0.25 + Math.random() * (index + 1),
          side: Math.random() > 0.44 ? 'buy' : 'sell',
          tradeTime: timestamp
        }
      });
    }
  }

  private startSnapshotPump(): void {
    this.snapshotTimer = setInterval(() => this.publish(), this.settings.scanIntervalMs) as unknown as number;
  }

  private startStaleDetector(): void {
    this.staleTimer = setInterval(() => {
      const now = Date.now();
      this.status.binance = detectConnectionStatus(this.status.binance, this.lastEventAt.binance, this.settings.reconnectTimeoutMs, now);
      this.status.mexc = detectConnectionStatus(this.status.mexc, this.lastEventAt.mexc, this.settings.reconnectTimeoutMs, now);
      if (this.running && !this.settings.mockMode) {
        (['binance', 'mexc'] as const).forEach((exchange) => {
          if (this.status[exchange] === 'stale') {
            this.reconnectManager.schedule(exchange, () => {
              this.reconnects += 1;
              this.status[exchange] = 'reconnecting';
              this.startLiveWebsockets();
            });
          }
        });
      }
      this.publish();
    }, 1000) as unknown as number;
  }

  private stopTimers(): void {
    if (this.snapshotTimer !== undefined) clearInterval(this.snapshotTimer);
    if (this.mockTimer !== undefined) clearInterval(this.mockTimer);
    if (this.restFallbackTimer !== undefined) clearInterval(this.restFallbackTimer);
    if (this.staleTimer !== undefined) clearInterval(this.staleTimer);
    this.snapshotTimer = undefined;
    this.mockTimer = undefined;
    this.restFallbackTimer = undefined;
    this.staleTimer = undefined;
    this.heartbeat.stop();
  }

  private publish(): void {
    broadcastSnapshot(this.getSnapshot());
  }

  private calculateStats(opportunities: Opportunity[], markets: MarketRow[]): ScannerStats {
    const topSpreadMarket = markets[0];
    const mostActiveMarket = [...markets].sort((left, right) => right.activityScore - left.activityScore)[0];
    const topVolatility = opportunities.find((opportunity) => opportunity.volatilityScore === 'EXTREME') ?? opportunities[0];
    return {
      totalOpportunities: opportunities.length,
      averageSpread: average(markets.map((market) => market.spreadPercent)),
      mostActivePair: mostActiveMarket?.symbol ?? 'N/A',
      topSpreadPair: topSpreadMarket?.symbol ?? 'N/A',
      topVolatilityPair: topVolatility?.symbol ?? 'N/A'
    };
  }
}
