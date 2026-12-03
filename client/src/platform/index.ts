import type { Platform } from "./platform.ts";
import { webPlatform } from "./web.ts";

export type { Platform, PlatformId, Room, Unsubscribe } from "./platform.ts";

export let platform: Platform = webPlatform;

export async function initPlatform(): Promise<void> {
  if (import.meta.env.VITE_PLATFORM !== "crazygames") return;
  const { loadCrazyGames } = await import("./crazygames.ts");
  platform = await loadCrazyGames();
}
