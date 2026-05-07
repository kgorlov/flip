import {
  bindingToLabel,
  createHotkeyBinding,
  type HotkeyAction,
  type HotkeySettings
} from '../types/hotkeys';
import { secureStorage } from './secureStorage';

const HOTKEY_STORAGE_KEY = 'flipRadar.hotkeys';

export const DEFAULT_HOTKEY_SETTINGS: HotkeySettings = {
  enabled: true,
  chartAutoFollow: false,
  bindings: {
    OPEN_LONG: createHotkeyBinding('OPEN_LONG', 'l', 'KeyL', { altKey: true }),
    OPEN_SHORT: createHotkeyBinding('OPEN_SHORT', 's', 'KeyS', { altKey: true }),
    CLOSE_ALL_POSITIONS: createHotkeyBinding('CLOSE_ALL_POSITIONS', 'x', 'KeyX', { altKey: true }),
    TOGGLE_CHART_FOLLOW: createHotkeyBinding('TOGGLE_CHART_FOLLOW', 'f', 'KeyF', { altKey: true })
  }
};

const HOTKEY_ACTIONS: HotkeyAction[] = [
  'OPEN_LONG',
  'OPEN_SHORT',
  'CLOSE_ALL_POSITIONS',
  'TOGGLE_CHART_FOLLOW'
];

const normalizeSettings = (stored?: Partial<HotkeySettings>): HotkeySettings => {
  const bindings = HOTKEY_ACTIONS.reduce<HotkeySettings['bindings']>((next, action) => {
    const storedBinding = stored?.bindings?.[action];
    const binding = storedBinding
      ? {
          ...DEFAULT_HOTKEY_SETTINGS.bindings[action],
          ...storedBinding,
          action
        }
      : DEFAULT_HOTKEY_SETTINGS.bindings[action];
    next[action] = { ...binding, label: bindingToLabel(binding) };
    return next;
  }, {} as HotkeySettings['bindings']);

  return {
    enabled: stored?.enabled ?? DEFAULT_HOTKEY_SETTINGS.enabled,
    chartAutoFollow: stored?.chartAutoFollow ?? DEFAULT_HOTKEY_SETTINGS.chartAutoFollow,
    bindings
  };
};

export const hotkeyStorage = {
  async load(): Promise<HotkeySettings> {
    const stored = await secureStorage.get<Partial<HotkeySettings> | undefined>(HOTKEY_STORAGE_KEY, undefined);
    return normalizeSettings(stored);
  },

  async save(settings: HotkeySettings): Promise<void> {
    await secureStorage.set(HOTKEY_STORAGE_KEY, normalizeSettings(settings));
  },

  async reset(): Promise<HotkeySettings> {
    await secureStorage.set(HOTKEY_STORAGE_KEY, DEFAULT_HOTKEY_SETTINGS);
    return DEFAULT_HOTKEY_SETTINGS;
  }
};
