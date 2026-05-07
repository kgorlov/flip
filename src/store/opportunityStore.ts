import { create } from 'zustand';

interface OpportunityStore {
  sortBy: 'spread' | 'volatility' | 'activity' | 'finalScore';
  setSortBy: (sortBy: OpportunityStore['sortBy']) => void;
}

export const useOpportunityStore = create<OpportunityStore>((set) => ({
  sortBy: 'finalScore',
  setSortBy: (sortBy) => set({ sortBy })
}));
