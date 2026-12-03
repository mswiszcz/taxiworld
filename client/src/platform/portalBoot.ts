import type { Platform } from "./platform.ts";

export interface PortalBoot<T> {
  name: string;
  init: () => Promise<T>;
  timeoutMs: number;
  ready: (sdk: T) => Platform;
  offline: Platform;
}

export function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error(`${src} failed to load`)));
    document.head.append(script);
  });
}

export async function bootPortal<T>({
  name,
  init,
  timeoutMs,
  ready,
  offline,
}: PortalBoot<T>): Promise<Platform> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${name} SDK init timed out`)), timeoutMs);
  });
  try {
    return ready(await Promise.race([init(), timeout]));
  } catch (error) {
    console.warn(`Running without the ${name} SDK`, error);
    return offline;
  } finally {
    clearTimeout(timer);
  }
}
