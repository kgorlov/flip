import { ScannerLoop } from './scannerLoop';
import { registerRuntimeHandler, type RuntimeResponse } from './messageBus';

const scanner = new ScannerLoop();

scanner.init().catch((error) => console.error('FLIP RADAR failed to initialize', error));

registerRuntimeHandler(async (request): Promise<RuntimeResponse> => {
  if (request.type === 'GET_SNAPSHOT') {
    return { ok: true, snapshot: scanner.getSnapshot() };
  }

  if (request.type === 'GET_SETTINGS') {
    return { ok: true, settings: scanner.getSettings() };
  }

  if (request.type === 'UPDATE_SETTINGS') {
    const settings = await scanner.updateSettings(request.settings);
    return { ok: true, settings };
  }

  if (request.type === 'SET_MOCK_MODE') {
    const settings = await scanner.updateSettings({ mockMode: request.mockMode });
    return { ok: true, settings };
  }

  if (request.type === 'START_SCANNER') {
    await scanner.start();
    return { ok: true };
  }

  if (request.type === 'STOP_SCANNER') {
    scanner.stop();
    return { ok: true };
  }

  return { ok: false, error: 'Unknown runtime request' };
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('flip-radar-keepalive', { periodInMinutes: 0.5 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'flip-radar-keepalive') {
    scanner.getSnapshot();
  }
});
