import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { secureStorage } from '../core/storage/secureStorage';
import { extractDatasetRecord } from './featureExtractor';
import type { MarketDatasetRecord } from './modelTypes';

const DATASET_KEY = 'flipRadar.ml.dataset.v1';
const MAX_RECORDS = 25_000;

const columns: Array<keyof MarketDatasetRecord> = [
  'timestamp',
  'symbol',
  'binancePrice',
  'mexcPrice',
  'spreadPercent',
  'spreadVelocity',
  'spreadAcceleration',
  'spreadPersistenceMs',
  'binanceBidAskSpread',
  'mexcBidAskSpread',
  'binanceOrderbookImbalance',
  'mexcOrderbookImbalance',
  'binanceDepthUsd',
  'mexcDepthUsd',
  'binanceTradesPerSecond',
  'mexcTradesPerSecond',
  'binanceVolumeAcceleration',
  'mexcVolumeAcceleration',
  'priceVelocity1s',
  'priceVelocity5s',
  'volatility1m',
  'volatility5m',
  'volatility15m',
  'liquidityScore',
  'activityScore',
  'momentumStrength',
  'riskScore',
  'latencyBinanceMs',
  'latencyMexcMs',
  'finalRuleScore',
  'leadLagSignal',
  'binanceReturn1',
  'binanceReturn3',
  'binanceReturn5',
  'mexcReturn1',
  'mexcReturn3',
  'mexcReturn5',
  'lagSpreadSigned',
  'lagSpreadAbs',
  'lagSpreadVelocity',
  'lagSpreadAcceleration',
  'leadStrength',
  'mexcCatchupVelocity',
  'volumeRatio',
  'tradeCountRatio',
  'volatilityDiff',
  'catchupTargetPercent',
  'stopMovePercent'
];

const csvCell = (value: string | number): string => {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  return `"${value.replaceAll('"', '""')}"`;
};

export const datasetRecorder = {
  async load(): Promise<MarketDatasetRecord[]> {
    return secureStorage.get<MarketDatasetRecord[]>(DATASET_KEY, []);
  },

  async size(): Promise<number> {
    return (await this.load()).length;
  },

  async append(records: MarketDatasetRecord[]): Promise<number> {
    if (records.length === 0) return this.size();
    const existing = await this.load();
    const next = [...existing, ...records].slice(-MAX_RECORDS);
    await secureStorage.set(DATASET_KEY, next);
    return next.length;
  },

  async recordSnapshot(snapshot: ScannerSnapshot, opportunities: Opportunity[] = snapshot.opportunities): Promise<number> {
    const timestamp = Date.now();
    const records = opportunities.map((opportunity) => extractDatasetRecord(opportunity, snapshot, timestamp));
    return this.append(records);
  },

  async clear(): Promise<void> {
    await secureStorage.remove(DATASET_KEY);
  },

  async exportJsonl(): Promise<string> {
    const records = await this.load();
    return records.map((record) => JSON.stringify(record)).join('\n');
  },

  async exportCsv(): Promise<string> {
    const records = await this.load();
    const header = columns.join(',');
    const rows = records.map((record) => columns.map((column) => csvCell(record[column])).join(','));
    return [header, ...rows].join('\n');
  },

  parquetReadyRows(records: MarketDatasetRecord[]): Array<Record<string, string | number>> {
    return records.map((record) => ({ ...record }));
  }
};

export const downloadDatasetText = (filename: string, content: string, mimeType: string): void => {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
};
