import { create } from 'zustand';
import { DEFAULT_HOTKEY_SETTINGS, hotkeyStorage } from '../core/storage/hotkeyStorage';
import type { HotkeyAction, HotkeyBinding, HotkeySettings } from '../core/types/hotkeys';

interface HotkeyStore {
  initialized: boolean;
  settings: HotkeySettings;
  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<Omit<HotkeySettings, 'bindings'>>) => Promise<void>;
  updateBinding: (action: HotkeyAction, binding: HotkeyBinding) => Promise<void>;
  setChartAutoFollow: (enabled: boolean) => Promise<void>;
  toggleChartAutoFollow: () => Promise<void>;
  reset: () => Promise<void>;
}

export const useHotkeyStore = create<HotkeyStore>((set, get) => ({
  initialized: false,
  settings: DEFAULT_HOTKEY_SETTINGS,

  hydrate: async () => {
    if (get().initialized) return;
    const settings = await hotkeyStorage.load();
    set({ initialized: true, settings });
  },

  updateSettings: async (patch) => {
    const settings = { ...get().settings, ...patch };
    await hotkeyStorage.save(settings);
    set({ settings });
  },

  updateBinding: async (action, binding) => {
    const current = get().settings;
    const settings = {
      ...current,
      bindings: {
        ...current.bindings,
        [action]: { ...binding, action }
      }
    };
    await hotkeyStorage.save(settings);
    set({ settings });
  },

  setChartAutoFollow: async (enabled) => {
    const settings = { ...get().settings, chartAutoFollow: enabled };
    await hotkeyStorage.save(settings);
    set({ settings });
  },

  toggleChartAutoFollow: async () => {
    const settings = { ...get().settings, chartAutoFollow: !get().settings.chartAutoFollow };
    await hotkeyStorage.save(settings);
    set({ settings });
  },

  reset: async () => {
    const settings = await hotkeyStorage.reset();
    set({ settings });
  }
}));
