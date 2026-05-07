import type { ScannerSettings } from '../core/config/defaultSettings';
import type { ScannerSnapshot } from '../core/types/scanner';

export type RuntimeRequest =
  | { type: 'GET_SNAPSHOT' }
  | { type: 'GET_SETTINGS' }
  | { type: 'UPDATE_SETTINGS'; settings: Partial<ScannerSettings> }
  | { type: 'SET_MOCK_MODE'; mockMode: boolean }
  | { type: 'START_SCANNER' }
  | { type: 'STOP_SCANNER' };

export type RuntimeResponse =
  | { ok: true; snapshot: ScannerSnapshot }
  | { ok: true; settings: ScannerSettings }
  | { ok: true }
  | { ok: false; error: string };

export type RuntimePushMessage = { type: 'SCANNER_SNAPSHOT'; snapshot: ScannerSnapshot };

export const broadcastSnapshot = (snapshot: ScannerSnapshot): void => {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  chrome.runtime.sendMessage({ type: 'SCANNER_SNAPSHOT', snapshot } satisfies RuntimePushMessage).catch(() => undefined);
};

export const registerRuntimeHandler = (
  handler: (request: RuntimeRequest) => Promise<RuntimeResponse>
): void => {
  if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
  chrome.runtime.onMessage.addListener((request: RuntimeRequest, _sender, sendResponse) => {
    handler(request)
      .then(sendResponse)
      .catch((error: Error) => sendResponse({ ok: false, error: error.message } satisfies RuntimeResponse));
    return true;
  });
};
