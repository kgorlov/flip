import { create } from 'zustand';
import type { ScannerSettings } from '../core/config/defaultSettings';
import type { Opportunity } from '../core/types/opportunity';
import type { ScannerSnapshot } from '../core/types/scanner';
import { datasetRecorder, downloadDatasetText } from '../ml/datasetRecorder';
import {
  DEFAULT_ML_HELPER_URL,
  MlHelperClient,
  type MlHelperLogs,
  type MlHelperStatus
} from '../ml/mlHelperClient';
import { ModelScoreClient } from '../ml/modelScoreClient';
import type { MlOpportunityScore, ModelServerHealth } from '../ml/modelTypes';
import { scoreOpportunityWithMl } from '../ml/mlScoringEngine';
import { useMarketStore } from './marketStore';

interface MlStore {
  initialized: boolean;
  recording: boolean;
  datasetSize: number;
  lastPrediction?: MlOpportunityScore;
  averageModelScore: number;
  modelHealth: ModelServerHealth;
  helperStatus: MlHelperStatus;
  helperLogs: string[];
  hydrate: () => Promise<void>;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  recordCurrentSnapshot: () => Promise<void>;
  exportDataset: (format: 'jsonl' | 'csv') => Promise<void>;
  clearDataset: () => Promise<void>;
  testModelServer: (settings: ScannerSettings) => Promise<ModelServerHealth>;
  refreshHelper: () => Promise<MlHelperStatus>;
  trainModel: () => Promise<MlHelperStatus>;
  startModelServer: () => Promise<MlHelperStatus>;
  stopHelperProcesses: () => Promise<MlHelperStatus>;
  refreshHelperLogs: () => Promise<MlHelperLogs>;
  scoreOpportunity: (
    opportunity: Opportunity,
    snapshot: ScannerSnapshot,
    settings: ScannerSettings
  ) => Promise<MlOpportunityScore>;
}

let recordingTimer: number | undefined;
let predictionCount = 0;
let predictionScoreSum = 0;
const helperClient = new MlHelperClient(DEFAULT_ML_HELPER_URL);
const helperFallbackStatus: MlHelperStatus = {
  ok: false,
  phase: 'error',
  trainingRunning: false,
  serverRunning: false,
  trained: false,
  datasetPath: '../data/external_lead_lag_dataset.jsonl',
  modelPath: 'mlBackend/models/flip_model.joblib',
  lastError: 'ML helper not checked yet',
  updatedAt: Date.now(),
  metrics: {}
};

export const useMlStore = create<MlStore>((set, get) => ({
  initialized: false,
  recording: false,
  datasetSize: 0,
  averageModelScore: 0,
  modelHealth: { ok: false, status: 'offline' },
  helperStatus: helperFallbackStatus,
  helperLogs: [],

  hydrate: async () => {
    const datasetSize = await datasetRecorder.size();
    const health = await helperClient.health();
    set({
      initialized: true,
      datasetSize,
      helperStatus: health.status ?? helperFallbackStatus
    });
  },

  startRecording: async () => {
    if (recordingTimer) return;
    set({ recording: true });
    await get().recordCurrentSnapshot();
    recordingTimer = setInterval(() => {
      void get().recordCurrentSnapshot();
    }, 1000) as unknown as number;
  },

  stopRecording: () => {
    if (recordingTimer) clearInterval(recordingTimer);
    recordingTimer = undefined;
    set({ recording: false });
  },

  recordCurrentSnapshot: async () => {
    const snapshot = useMarketStore.getState().snapshot;
    const datasetSize = await datasetRecorder.recordSnapshot(snapshot);
    set({ datasetSize });
  },

  exportDataset: async (format) => {
    const timestamp = new Date().toISOString().replaceAll(':', '-');
    if (format === 'csv') {
      const csv = await datasetRecorder.exportCsv();
      downloadDatasetText(`flip-radar-dataset-${timestamp}.csv`, csv, 'text/csv');
      return;
    }
    const jsonl = await datasetRecorder.exportJsonl();
    downloadDatasetText(`flip-radar-dataset-${timestamp}.jsonl`, jsonl, 'application/x-ndjson');
  },

  clearDataset: async () => {
    await datasetRecorder.clear();
    set({ datasetSize: 0 });
  },

  testModelServer: async (settings) => {
    const health = await new ModelScoreClient(settings.mlServerUrl, false).health();
    set({ modelHealth: health });
    return health;
  },

  refreshHelper: async () => {
    const helperStatus = await helperClient.status();
    set({ helperStatus });
    return helperStatus;
  },

  trainModel: async () => {
    const helperStatus = await helperClient.train();
    set({ helperStatus });
    return helperStatus;
  },

  startModelServer: async () => {
    const helperStatus = await helperClient.serve();
    set({ helperStatus });
    return helperStatus;
  },

  stopHelperProcesses: async () => {
    const helperStatus = await helperClient.stop();
    set({ helperStatus });
    return helperStatus;
  },

  refreshHelperLogs: async () => {
    const result = await helperClient.logs();
    set({ helperLogs: result.logs });
    return result;
  },

  scoreOpportunity: async (opportunity, snapshot, settings) => {
    const prediction = await scoreOpportunityWithMl(opportunity, snapshot, settings);
    predictionCount += 1;
    predictionScoreSum += prediction.modelScore;
    set({
      lastPrediction: prediction,
      averageModelScore: predictionScoreSum / predictionCount,
      modelHealth:
        prediction.source === 'server'
          ? { ok: true, status: 'online', modelVersion: prediction.modelVersion }
          : prediction.source === 'mock'
            ? { ok: true, status: 'mock', modelVersion: prediction.modelVersion }
            : get().modelHealth
    });
    return prediction;
  }
}));
