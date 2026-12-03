import type { CrazyGamesSDK } from "./crazygamesSdk.d.ts";
import type { Platform } from "./platform.ts";
import { sdkPlatform } from "./sdkPlatform.ts";
import { offlinePortalPlatform } from "./web.ts";

const SDK_URL = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
const INIT_TIMEOUT_MS = 10_000;

function injectSdk(): Promise<CrazyGamesSDK> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.addEventListener("load", () => {
      const sdk = window.CrazyGames?.SDK;
      if (sdk) resolve(sdk);
      else reject(new Error("CrazyGames SDK missing after load"));
    });
    script.addEventListener("error", () => reject(new Error("CrazyGames SDK failed to load")));
    document.head.append(script);
  });
}

async function initSdk(): Promise<CrazyGamesSDK> {
  const sdk = await injectSdk();
  await sdk.init();
  return sdk;
}

export async function portalPlatform(
  init: () => Promise<CrazyGamesSDK> = initSdk,
): Promise<Platform> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("CrazyGames SDK init timed out")), INIT_TIMEOUT_MS);
  });
  try {
    const sdk = await Promise.race([init(), timeout]);
    if (sdk.environment === "disabled") return offlinePortalPlatform;
    return sdkPlatform(sdk, offlinePortalPlatform);
  } catch (error) {
    console.warn("Running without the CrazyGames SDK", error);
    return offlinePortalPlatform;
  } finally {
    clearTimeout(timer);
  }
}
