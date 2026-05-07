import { DEFAULT_FILTER_THRESHOLDS } from './thresholds';

export interface ScannerSettings {
  minSpreadPercent: number;
  minVolatility: 'LOW' | 'MEDIUM' | 'HIGH' | 'EXTREME';
  minActivityScore: number;
  minLiquidityScore: number;
  minTradesPerMinute: number;
  minVolume24h: number;
  scanIntervalMs: number;
  reconnectTimeoutMs: number;
  maxDisplayedOpportunities: number;
  persistenceThresholdMs: number;
  mockMode: boolean;
  symbols: string[];
}

export const DEFAULT_SCAN_SYMBOLS = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'ADAUSDT',
  'TRXUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'SUIUSDT',
  'TONUSDT',
  'NEARUSDT',
  'APTUSDT',
  'ARBUSDT',
  'OPUSDT',
  'INJUSDT',
  'SEIUSDT',
  'ORDIUSDT',
  'WIFUSDT',
  'PEPEUSDT',
  'FETUSDT',
  'TIAUSDT',
  'JUPUSDT'
];

export const DEFAULT_SETTINGS: ScannerSettings = {
  minSpreadPercent: DEFAULT_FILTER_THRESHOLDS.minSpreadPercent,
  minVolatility: 'LOW',
  minActivityScore: DEFAULT_FILTER_THRESHOLDS.minActivityScore,
  minLiquidityScore: DEFAULT_FILTER_THRESHOLDS.minLiquidityScore,
  minTradesPerMinute: DEFAULT_FILTER_THRESHOLDS.minTradesPerMinute,
  minVolume24h: DEFAULT_FILTER_THRESHOLDS.minVolume24h,
  scanIntervalMs: 250,
  reconnectTimeoutMs: 15_000,
  maxDisplayedOpportunities: 50,
  persistenceThresholdMs: DEFAULT_FILTER_THRESHOLDS.persistenceThresholdMs,
  mockMode: false,
  symbols: DEFAULT_SCAN_SYMBOLS
};
