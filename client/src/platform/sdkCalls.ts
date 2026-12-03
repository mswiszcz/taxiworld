export function attempt<T>(call: () => T): T | undefined {
  try {
    return call();
  } catch (error) {
    console.warn("Portal SDK call failed", error);
    return undefined;
  }
}

export async function attemptAsync<T>(call: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await call();
  } catch {
    return fallback;
  }
}

export function toggle(start: () => void, stop: () => void): { start(): void; stop(): void } {
  let active = false;
  return {
    start() {
      if (active) return;
      active = true;
      attempt(start);
    },
    stop() {
      if (!active) return;
      active = false;
      attempt(stop);
    },
  };
}
