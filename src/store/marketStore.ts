import { create } from 'zustand';
import type { ScannerSettings } from '../core/config/defaultSettings';
import type { ScannerSnapshot } from '../core/types/scanner';
import type { RuntimePushMessage, RuntimeRequest, RuntimeResponse } from '../background/messageBus';
import type { ScannerLoop } from '../background/scannerLoop';
import { createWarmingLiveSnapshot } from './mockData';

interface MarketStore {
  snapshot: ScannerSnapshot;
  initialized: boolean;
  initialize: () => void;
  refresh: () => Promise<void>;
  setMockMode: (mockMode: boolean) => Promise<void>;
  updateSettings: (settings: Partial<ScannerSettings>) => Promise<void>;
  startScanner: () => Promise<void>;
  stopScanner: () => Promise<void>;
}

const hasRuntime = (): boolean => typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);
const browserScannerState: {
  scanner?: ScannerLoop;
  initPromise?: Promise<ScannerLoop>;
  refreshTimer?: number;
} = {};

const sendRequest = async (request: RuntimeRequest): Promise<RuntimeResponse> => {
  if (!hasRuntime()) return { ok: false, error: 'Chrome runtime unavailable' };
  return chrome.runtime.sendMessage(request) as Promise<RuntimeResponse>;
};

const getBrowserScanner = async (): Promise<ScannerLoop> => {
  if (browserScannerState.scanner) return browserScannerState.scanner;
  if (!browserScannerState.initPromise) {
    browserScannerState.initPromise = import('../background/scannerLoop').then(async ({ ScannerLoop: BrowserScannerLoop }) => {
      const scanner = new BrowserScannerLoop();
      await scanner.init();
      browserScannerState.scanner = scanner;
      return scanner;
    });
  }
  return browserScannerState.initPromise;
};

export const useMarketStore = create<MarketStore>((set, get) => ({
  snapshot: createWarmingLiveSnapshot(),
  initialized: false,

  initialize: () => {
    if (get().initialized) return;
    set({ initialized: true });
    if (hasRuntime()) {
      chrome.runtime.onMessage.addListener((message: RuntimePushMessage) => {
        if (message.type === 'SCANNER_SNAPSHOT') set({ snapshot: message.snapshot });
      });
      void get().refresh();
      setInterval(() => void get().refresh(), 1000);
      return;
    }
    void getBrowserScanner().then((scanner) => {
      set({ snapshot: scanner.getSnapshot() });
      browserScannerState.refreshTimer = setInterval(() => {
        set({ snapshot: scanner.getSnapshot() });
      }, 250) as unknown as number;
    });
  },

  refresh: async () => {
    if (!hasRuntime()) {
      const scanner = await getBrowserScanner();
      set({ snapshot: scanner.getSnapshot() });
      return;
    }
    const response = await sendRequest({ type: 'GET_SNAPSHOT' });
    if (response.ok && 'snapshot' in response) set({ snapshot: response.snapshot });
  },

  setMockMode: async (mockMode) => {
    if (!hasRuntime()) {
      const scanner = await getBrowserScanner();
      await scanner.updateSettings({ mockMode });
      set({ snapshot: scanner.getSnapshot() });
      return;
    }
    const response = await sendRequest({ type: 'SET_MOCK_MODE', mockMode });
    if (response.ok) await get().refresh();
  },

  updateSettings: async (settings) => {
    if (!hasRuntime()) {
      const scanner = await getBrowserScanner();
      await scanner.updateSettings(settings);
      set({ snapshot: scanner.getSnapshot() });
      return;
    }
    const response = await sendRequest({ type: 'UPDATE_SETTINGS', settings });
    if (response.ok) await get().refresh();
  },

  startScanner: async () => {
    if (!hasRuntime()) {
      const scanner = await getBrowserScanner();
      await scanner.start();
      set({ snapshot: scanner.getSnapshot() });
      return;
    }
    await sendRequest({ type: 'START_SCANNER' });
    await get().refresh();
  },

  stopScanner: async () => {
    if (!hasRuntime()) {
      const scanner = await getBrowserScanner();
      scanner.stop();
      set({ snapshot: scanner.getSnapshot() });
      return;
    }
    await sendRequest({ type: 'STOP_SCANNER' });
    await get().refresh();
  }
}));
