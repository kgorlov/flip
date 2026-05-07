import type { WidgetLayoutState } from '../types/layout';
import { secureStorage } from './secureStorage';

const LAYOUT_STORAGE_KEY = 'flipRadar.widgetLayout';

export const DEFAULT_WIDGET_LAYOUT_STATE: WidgetLayoutState = {
  pages: {}
};

export const layoutStorage = {
  async load(): Promise<WidgetLayoutState> {
    const stored = await secureStorage.get<Partial<WidgetLayoutState>>(LAYOUT_STORAGE_KEY, {});
    return {
      pages: stored.pages ?? {}
    };
  },

  async save(state: WidgetLayoutState): Promise<void> {
    await secureStorage.set(LAYOUT_STORAGE_KEY, state);
  }
};
