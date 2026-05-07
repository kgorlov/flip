import { create } from 'zustand';

export type AppPage =
  | 'dashboard'
  | 'opportunities'
  | 'markets'
  | 'details'
  | 'alerts'
  | 'sandbox'
  | 'settings'
  | 'profiles';

interface AppStore {
  page: AppPage;
  selectedOpportunityId?: string;
  setPage: (page: AppPage) => void;
  selectOpportunity: (id: string) => void;
}

export const useAppStore = create<AppStore>((set) => ({
  page: 'dashboard',
  selectedOpportunityId: undefined,
  setPage: (page) => set({ page }),
  selectOpportunity: (selectedOpportunityId) => set({ selectedOpportunityId, page: 'details' })
}));
