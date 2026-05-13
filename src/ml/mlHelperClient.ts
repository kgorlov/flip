export type MlHelperPhase = 'idle' | 'training' | 'serving' | 'success' | 'error';

export interface MlHelperStatus {
  ok: boolean;
  phase: MlHelperPhase;
  trainingRunning: boolean;
  serverRunning: boolean;
  trained: boolean;
  datasetPath: string;
  modelPath: string;
  bestModel?: string;
  savedModel?: string;
  modelVersion?: string;
  lastError?: string;
  startedAt?: number;
  updatedAt: number;
  metrics: Record<string, unknown>;
}

export interface MlHelperHealth {
  ok: boolean;
  status?: MlHelperStatus;
  error?: string;
}

export interface MlHelperLogs {
  ok: boolean;
  logs: string[];
}

export const DEFAULT_ML_HELPER_URL = 'http://localhost:8787';

const fallbackStatus = (error?: string): MlHelperStatus => ({
  ok: false,
  phase: 'error',
  trainingRunning: false,
  serverRunning: false,
  trained: false,
  datasetPath: '../data/external_lead_lag_dataset.jsonl',
  modelPath: 'mlBackend/models/flip_model.joblib',
  lastError: error,
  updatedAt: Date.now(),
  metrics: {}
});

export class MlHelperClient {
  constructor(private readonly baseUrl = DEFAULT_ML_HELPER_URL) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/$/, '')}${path}`;
  }

  async health(): Promise<MlHelperHealth> {
    try {
      const response = await fetch(this.url('/health'));
      if (!response.ok) throw new Error(`Helper ${response.status}`);
      return await response.json() as MlHelperHealth;
    } catch (error) {
      return {
        ok: false,
        status: fallbackStatus(error instanceof Error ? error.message : 'ML helper unavailable'),
        error: error instanceof Error ? error.message : 'ML helper unavailable'
      };
    }
  }

  async status(): Promise<MlHelperStatus> {
    try {
      const response = await fetch(this.url('/status'));
      if (!response.ok) throw new Error(`Helper ${response.status}`);
      return await response.json() as MlHelperStatus;
    } catch (error) {
      return fallbackStatus(error instanceof Error ? error.message : 'ML helper unavailable');
    }
  }

  async logs(): Promise<MlHelperLogs> {
    try {
      const response = await fetch(this.url('/logs'));
      if (!response.ok) throw new Error(`Helper ${response.status}`);
      return await response.json() as MlHelperLogs;
    } catch (error) {
      return {
        ok: false,
        logs: [error instanceof Error ? error.message : 'ML helper unavailable']
      };
    }
  }

  async train(): Promise<MlHelperStatus> {
    return this.post('/train');
  }

  async serve(): Promise<MlHelperStatus> {
    return this.post('/serve');
  }

  async stop(): Promise<MlHelperStatus> {
    return this.post('/stop');
  }

  private async post(path: string): Promise<MlHelperStatus> {
    try {
      const response = await fetch(this.url(path), { method: 'POST' });
      if (!response.ok) throw new Error(`Helper ${response.status}`);
      return await response.json() as MlHelperStatus;
    } catch (error) {
      return fallbackStatus(error instanceof Error ? error.message : 'ML helper unavailable');
    }
  }
}
