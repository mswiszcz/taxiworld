import type { Platform } from "./platform.ts";
import { webPlatform } from "./web.ts";

export type { Platform, PlatformId, Unsubscribe } from "./platform.ts";

export let platform: Platform = webPlatform;

export async function initPlatform(): Promise<void> {
  if (import.meta.env.VITE_PLATFORM === "poki") {
    const { pokiPortalPlatform } = await import("./poki.ts");
    platform = await pokiPortalPlatform();
  }
}
