const hasChromeStorage = (): boolean =>
  typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

const hasLocalStorage = (): boolean => typeof localStorage !== 'undefined';

export const secureStorage = {
  async get<T>(key: string, fallback: T): Promise<T> {
    if (!hasChromeStorage()) {
      if (!hasLocalStorage()) return fallback;
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    }
    const result = await chrome.storage.local.get(key);
    return (result[key] as T | undefined) ?? fallback;
  },

  async set<T>(key: string, value: T): Promise<void> {
    if (!hasChromeStorage()) {
      if (hasLocalStorage()) localStorage.setItem(key, JSON.stringify(value));
      return;
    }
    await chrome.storage.local.set({ [key]: value });
  },

  async remove(key: string): Promise<void> {
    if (!hasChromeStorage()) {
      if (hasLocalStorage()) localStorage.removeItem(key);
      return;
    }
    await chrome.storage.local.remove(key);
  }
};
