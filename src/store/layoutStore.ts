import { create } from 'zustand';
import { DEFAULT_WIDGET_LAYOUT_STATE, layoutStorage } from '../core/storage/layoutStorage';
import type { WidgetLayoutPage, WidgetLayoutState } from '../core/types/layout';

interface LayoutStore extends WidgetLayoutState {
  initialized: boolean;
  hydrate: () => Promise<void>;
  setWidgetOrder: (pageId: string, order: string[]) => Promise<void>;
  hideWidget: (pageId: string, widgetId: string) => Promise<void>;
  showWidget: (pageId: string, widgetId: string) => Promise<void>;
  resetPage: (pageId: string) => Promise<void>;
}

const pageFor = (pages: Record<string, WidgetLayoutPage>, pageId: string): WidgetLayoutPage =>
  pages[pageId] ?? { order: [], hidden: [] };

const persistPages = async (pages: Record<string, WidgetLayoutPage>): Promise<void> => {
  await layoutStorage.save({ pages });
};

export const useLayoutStore = create<LayoutStore>((set, get) => ({
  initialized: false,
  pages: DEFAULT_WIDGET_LAYOUT_STATE.pages,

  hydrate: async () => {
    if (get().initialized) return;
    const state = await layoutStorage.load();
    set({ initialized: true, pages: state.pages });
  },

  setWidgetOrder: async (pageId, order) => {
    const current = pageFor(get().pages, pageId);
    const pages = {
      ...get().pages,
      [pageId]: { ...current, order }
    };
    await persistPages(pages);
    set({ pages });
  },

  hideWidget: async (pageId, widgetId) => {
    const current = pageFor(get().pages, pageId);
    const pages = {
      ...get().pages,
      [pageId]: {
        ...current,
        hidden: current.hidden.includes(widgetId) ? current.hidden : [...current.hidden, widgetId]
      }
    };
    await persistPages(pages);
    set({ pages });
  },

  showWidget: async (pageId, widgetId) => {
    const current = pageFor(get().pages, pageId);
    const pages = {
      ...get().pages,
      [pageId]: {
        ...current,
        hidden: current.hidden.filter((id) => id !== widgetId)
      }
    };
    await persistPages(pages);
    set({ pages });
  },

  resetPage: async (pageId) => {
    const pages = { ...get().pages };
    delete pages[pageId];
    await persistPages(pages);
    set({ pages });
  }
}));
