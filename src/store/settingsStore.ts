import { create } from 'zustand';
import { DEFAULT_SETTINGS, type ScannerSettings } from '../core/config/defaultSettings';
import { settingsStorage } from '../core/storage/settingsStorage';
import type { RuntimeRequest, RuntimeResponse } from '../background/messageBus';

interface SettingsStore {
  settings: ScannerSettings;
  load: () => Promise<void>;
  save: (settings: ScannerSettings) => Promise<void>;
}

const hasRuntime = (): boolean => typeof chrome !== 'undefined' && Boolean(chrome.runtime?.sendMessage);

const sendRequest = async (request: RuntimeRequest): Promise<RuntimeResponse> => {
  if (!hasRuntime()) return { ok: false, error: 'Chrome runtime unavailable' };
  return chrome.runtime.sendMessage(request) as Promise<RuntimeResponse>;
};

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: DEFAULT_SETTINGS,

  load: async () => {
    if (!hasRuntime()) {
      set({ settings: await settingsStorage.load() });
      return;
    }
    const response = await sendRequest({ type: 'GET_SETTINGS' });
    if (response.ok && 'settings' in response) set({ settings: response.settings });
  },

  save: async (settings) => {
    if (!hasRuntime()) {
      await settingsStorage.save(settings);
      set({ settings });
      return;
    }
    const response = await sendRequest({ type: 'UPDATE_SETTINGS', settings });
    if (response.ok && 'settings' in response) set({ settings: response.settings });
    if (!response.ok) set({ settings });
  }
}));
