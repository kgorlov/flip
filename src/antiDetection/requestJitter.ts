export const jitter = (baseMs: number, ratio = 0.22): number => {
  const spread = baseMs * ratio;
  return Math.max(0, Math.round(baseMs - spread + Math.random() * spread * 2));
};

export const sleepWithJitter = (baseMs: number, ratio = 0.22): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, jitter(baseMs, ratio)));
