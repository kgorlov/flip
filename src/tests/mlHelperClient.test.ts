import { afterEach, describe, expect, it, vi } from 'vitest';
import { MlHelperClient } from '../ml/mlHelperClient';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MlHelperClient', () => {
  it('reads helper health when the local helper is online', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        status: {
          ok: true,
          phase: 'idle',
          trainingRunning: false,
          serverRunning: false,
          trained: true,
          datasetPath: '../data/external_rest_dataset.jsonl',
          modelPath: 'models/flip_model.joblib',
          updatedAt: 10,
          metrics: {}
        }
      })
    })));

    const health = await new MlHelperClient('http://localhost:8787').health();

    expect(health.ok).toBe(true);
    expect(health.status?.trained).toBe(true);
  });

  it('falls back cleanly when the helper is offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));

    const status = await new MlHelperClient('http://localhost:8787').status();

    expect(status.ok).toBe(false);
    expect(status.phase).toBe('error');
    expect(status.lastError).toContain('offline');
  });

  it('starts train and returns running status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ok: true,
        phase: 'training',
        trainingRunning: true,
        serverRunning: false,
        trained: false,
        datasetPath: '../data/external_rest_dataset.jsonl',
        modelPath: 'models/flip_model.joblib',
        updatedAt: 20,
        metrics: {}
      })
    })));

    const status = await new MlHelperClient('http://localhost:8787').train();

    expect(status.phase).toBe('training');
    expect(status.trainingRunning).toBe(true);
  });

  it('returns logs without throwing when helper is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));

    const logs = await new MlHelperClient('http://localhost:8787').logs();

    expect(logs.ok).toBe(false);
    expect(logs.logs[0]).toContain('offline');
  });
});
