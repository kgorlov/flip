export const now = (): number => Date.now();

export const seconds = (value: number): number => value * 1000;

export const minutes = (value: number): number => value * 60 * 1000;

export const ageMs = (timestamp: number): number => now() - timestamp;
