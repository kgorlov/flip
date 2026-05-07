export interface ApiKeyProfile {
  id: string;
  name: string;
  binanceApiKey?: string;
  mexcApiKey?: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ProfileState {
  activeProfileId: string;
  profiles: ApiKeyProfile[];
}
