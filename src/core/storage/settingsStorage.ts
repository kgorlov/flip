import { DEFAULT_SETTINGS, type ScannerSettings } from '../config/defaultSettings';
import { secureStorage } from './secureStorage';

const SETTINGS_KEY = 'flipRadar.settings';

export const settingsStorage = {
  async load(): Promise<ScannerSettings> {
    const stored = await secureStorage.get<Partial<ScannerSettings>>(SETTINGS_KEY, {});
    return { ...DEFAULT_SETTINGS, ...stored };
  },

  async save(settings: ScannerSettings): Promise<void> {
    await secureStorage.set(SETTINGS_KEY, settings);
  }
};
