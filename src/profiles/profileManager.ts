import type { ApiKeyProfile, ProfileState } from '../core/types/profile';
import { secureStorage } from '../core/storage/secureStorage';

const PROFILES_KEY = 'flipRadar.profiles';

const createDefaultProfile = (): ApiKeyProfile => {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    name: 'Primary scanner profile',
    active: true,
    createdAt: now,
    updatedAt: now
  };
};

export const profileManager = {
  async load(): Promise<ProfileState> {
    const fallback = createDefaultProfile();
    const state = await secureStorage.get<ProfileState>(PROFILES_KEY, {
      activeProfileId: fallback.id,
      profiles: [fallback]
    });
    if (state.profiles.length === 0) {
      return {
        activeProfileId: fallback.id,
        profiles: [fallback]
      };
    }
    const activeProfile = state.profiles.find((profile) => profile.id === state.activeProfileId) ?? state.profiles[0];
    return {
      activeProfileId: activeProfile.id,
      profiles: state.profiles.map((profile) => ({ ...profile, active: profile.id === activeProfile.id }))
    };
  },

  async save(state: ProfileState): Promise<void> {
    await secureStorage.set(PROFILES_KEY, state);
  },

  async upsert(profile: ApiKeyProfile): Promise<ProfileState> {
    const state = await this.load();
    const profiles = state.profiles.some((item) => item.id === profile.id)
      ? state.profiles.map((item) => (item.id === profile.id ? { ...profile, updatedAt: Date.now() } : item))
      : [...state.profiles, { ...profile, createdAt: Date.now(), updatedAt: Date.now() }];
    const next = { ...state, profiles };
    await this.save(next);
    return next;
  },

  async activate(profileId: string): Promise<ProfileState> {
    const state = await this.load();
    const next = {
      activeProfileId: profileId,
      profiles: state.profiles.map((profile) => ({ ...profile, active: profile.id === profileId }))
    };
    await this.save(next);
    return next;
  }
};
