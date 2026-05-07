const marks = new Map<string, number>();

export const markStart = (name: string): void => {
  marks.set(name, performance.now());
};

export const markEnd = (name: string): number => {
  const startedAt = marks.get(name);
  if (startedAt === undefined) return 0;
  const elapsed = performance.now() - startedAt;
  marks.delete(name);
  return elapsed;
};

export const measure = <T>(name: string, fn: () => T): { value: T; latencyMs: number } => {
  markStart(name);
  const value = fn();
  return { value, latencyMs: markEnd(name) };
};
