import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';

type HelperPhase = 'idle' | 'training' | 'serving' | 'success' | 'error';

interface HelperStatus {
  ok: boolean;
  phase: HelperPhase;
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

const rootDir = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const backendDir = join(rootDir, 'mlBackend');
const leadLagDataset = join(rootDir, 'data', 'external_lead_lag_dataset.jsonl');
const defaultDataset = join(rootDir, 'data', 'external_rest_dataset.jsonl');
const fallbackDataset = join(rootDir, 'data', 'dataset.jsonl');
const leadLagConfig = join(backendDir, 'config_lead_lag.yaml');
const defaultConfig = join(backendDir, 'config_external.yaml');
const fallbackConfig = join(backendDir, 'config.yaml');
const modelPath = join(backendDir, 'models', 'flip_model.joblib');
const windowsPython = join(backendDir, '.venv', 'Scripts', 'python.exe');
const posixPython = join(backendDir, '.venv', 'bin', 'python');
const pythonCommand = existsSync(windowsPython) ? windowsPython : existsSync(posixPython) ? posixPython : 'python';
const port = Number(process.env.FLIP_RADAR_ML_HELPER_PORT ?? 8787);
const maxLogLines = 500;

let trainProcess: ChildProcessWithoutNullStreams | undefined;
let serveProcess: ChildProcessWithoutNullStreams | undefined;
let logs: string[] = [];
let status: HelperStatus = {
  ok: true,
  phase: 'idle',
  trainingRunning: false,
  serverRunning: false,
  trained: existsSync(modelPath),
  datasetPath: existsSync(leadLagDataset) ? leadLagDataset : existsSync(defaultDataset) ? defaultDataset : fallbackDataset,
  modelPath,
  updatedAt: Date.now(),
  metrics: {}
};

const pushLog = (line: string): void => {
  const clean = line.trimEnd();
  if (!clean) return;
  logs = [...logs, `[${new Date().toISOString()}] ${clean}`].slice(-maxLogLines);
};

const writeJson = (response: ServerResponse, code: number, payload: unknown): void => {
  response.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  response.end(JSON.stringify(payload));
};

const updateStatus = (patch: Partial<HelperStatus>): void => {
  status = {
    ...status,
    ...patch,
    updatedAt: Date.now()
  };
};

const parseTrainingLine = (line: string): void => {
  if (line.startsWith('saved=')) updateStatus({ savedModel: line.slice('saved='.length), trained: true });
  if (line.startsWith('best_model=')) updateStatus({ bestModel: line.slice('best_model='.length) });
  const metricMatch = line.match(/^(logistic_regression|random_forest|lightgbm|xgboost)\s+(\{.*\})$/);
  if (!metricMatch) return;
  try {
    updateStatus({
      metrics: {
        ...status.metrics,
        [metricMatch[1]]: JSON.parse(metricMatch[2].replaceAll("'", '"'))
      }
    });
  } catch {
    updateStatus({
      metrics: {
        ...status.metrics,
        [metricMatch[1]]: metricMatch[2]
      }
    });
  }
};

const selectedDataset = (): string =>
  existsSync(leadLagDataset) ? leadLagDataset : existsSync(defaultDataset) ? defaultDataset : fallbackDataset;
const selectedConfig = (): string =>
  existsSync(leadLagDataset) && existsSync(leadLagConfig)
    ? leadLagConfig
    : existsSync(defaultConfig)
      ? defaultConfig
      : fallbackConfig;

const modelServerHealth = async (): Promise<{ ok: boolean; modelVersion?: string }> => {
  try {
    const response = await fetch('http://127.0.0.1:8765/health');
    if (!response.ok) return { ok: false };
    const payload = await response.json() as { ok?: boolean; modelVersion?: string; loaded?: boolean };
    return { ok: Boolean(payload.ok), modelVersion: payload.modelVersion };
  } catch {
    return { ok: false };
  }
};

const reconcileModelServerStatus = async (): Promise<void> => {
  const health = await modelServerHealth();
  if (!health.ok) return;
  updateStatus({
    phase: status.trainingRunning ? status.phase : 'serving',
    serverRunning: true,
    modelVersion: health.modelVersion,
    lastError: undefined
  });
};

const startTraining = (): HelperStatus => {
  if (trainProcess) return status;
  const dataset = selectedDataset();
  if (!existsSync(dataset)) {
    updateStatus({
      phase: 'error',
      lastError: `Dataset not found: ${dataset}`,
      datasetPath: dataset
    });
    pushLog(status.lastError ?? 'Dataset not found');
    return status;
  }

  updateStatus({
    phase: 'training',
    trainingRunning: true,
    trained: false,
    datasetPath: dataset,
    bestModel: undefined,
    savedModel: undefined,
    lastError: undefined,
    startedAt: Date.now(),
    metrics: {}
  });
  pushLog(`Starting training: ${pythonCommand} train.py --dataset ${dataset} --config ${selectedConfig()}`);
  trainProcess = spawn(pythonCommand, ['train.py', '--dataset', dataset, '--config', selectedConfig()], {
    cwd: backendDir,
    env: process.env
  });

  trainProcess.stdout.on('data', (chunk: Buffer) => {
    String(chunk).split(/\r?\n/).forEach((line) => {
      pushLog(line);
      parseTrainingLine(line);
    });
  });
  trainProcess.stderr.on('data', (chunk: Buffer) => {
    String(chunk).split(/\r?\n/).forEach((line) => pushLog(`ERR ${line}`));
  });
  trainProcess.on('exit', (code) => {
    trainProcess = undefined;
    updateStatus({
      phase: code === 0 ? 'success' : 'error',
      trainingRunning: false,
      trained: code === 0 && existsSync(modelPath),
      lastError: code === 0 ? undefined : `Training exited with code ${code}`
    });
    pushLog(code === 0 ? 'Training completed' : `Training failed with code ${code}`);
  });

  return status;
};

const startModelServer = (): HelperStatus => {
  if (serveProcess) return status;
  updateStatus({ phase: 'serving', serverRunning: true, lastError: undefined });
  pushLog(`Starting model server: ${pythonCommand} model_server.py`);
  serveProcess = spawn(pythonCommand, ['model_server.py'], {
    cwd: backendDir,
    env: process.env
  });
  serveProcess.stdout.on('data', (chunk: Buffer) => {
    String(chunk).split(/\r?\n/).forEach((line) => pushLog(line));
  });
  serveProcess.stderr.on('data', (chunk: Buffer) => {
    String(chunk).split(/\r?\n/).forEach((line) => pushLog(line));
  });
  serveProcess.on('exit', (code) => {
    serveProcess = undefined;
    void modelServerHealth().then((health) => {
      if (health.ok) {
        updateStatus({
          phase: 'serving',
          serverRunning: true,
          modelVersion: health.modelVersion,
          lastError: undefined
        });
        pushLog(`Model server already online on 127.0.0.1:8765 (${health.modelVersion ?? 'unknown'})`);
        return;
      }
      updateStatus({
        phase: code === 0 ? 'idle' : 'error',
        serverRunning: false,
        lastError: code === 0 ? undefined : `Model server exited with code ${code}`
      });
      pushLog(`Model server stopped with code ${code}`);
    });
  });
  return status;
};

const stopProcesses = (): HelperStatus => {
  if (trainProcess) {
    trainProcess.kill();
    trainProcess = undefined;
  }
  if (serveProcess) {
    serveProcess.kill();
    serveProcess = undefined;
  }
  updateStatus({ phase: 'idle', trainingRunning: false, serverRunning: false });
  pushLog('Stopped helper-managed processes');
  return status;
};

const handle = (request: IncomingMessage, response: ServerResponse): void => {
  if (request.method === 'OPTIONS') {
    writeJson(response, 200, { ok: true });
    return;
  }

  const path = request.url?.split('?')[0] ?? '/';
  if (request.method === 'GET' && path === '/health') {
    void reconcileModelServerStatus().then(() => writeJson(response, 200, { ok: true, status }));
    return;
  }
  if (request.method === 'GET' && path === '/status') {
    void reconcileModelServerStatus().then(() => writeJson(response, 200, status));
    return;
  }
  if (request.method === 'GET' && path === '/logs') {
    writeJson(response, 200, { ok: true, logs });
    return;
  }
  if (request.method === 'POST' && path === '/train') {
    writeJson(response, 200, startTraining());
    return;
  }
  if (request.method === 'POST' && path === '/serve') {
    writeJson(response, 200, startModelServer());
    return;
  }
  if (request.method === 'POST' && path === '/stop') {
    writeJson(response, 200, stopProcesses());
    return;
  }
  writeJson(response, 404, { ok: false, error: 'Not found' });
};

createServer(handle).listen(port, '127.0.0.1', () => {
  pushLog(`FLIP RADAR ML helper listening on http://127.0.0.1:${port}`);
  console.log(`FLIP RADAR ML helper listening on http://127.0.0.1:${port}`);
});
