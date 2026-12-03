import type { CrazyGamesSDK } from "./crazygamesSdk.d.ts";
import type { Platform } from "./platform.ts";
import { bootPortal, injectScript } from "./portalBoot.ts";
import { sdkPlatform } from "./sdkPlatform.ts";
import { offlinePortalPlatform } from "./web.ts";

const SDK_URL = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
const INIT_TIMEOUT_MS = 10_000;

async function initSdk(): Promise<CrazyGamesSDK> {
  await injectScript(SDK_URL);
  const sdk = window.CrazyGames?.SDK;
  if (!sdk) throw new Error("CrazyGames SDK missing after load");
  await sdk.init();
  return sdk;
}

export function portalPlatform(init: () => Promise<CrazyGamesSDK> = initSdk): Promise<Platform> {
  return bootPortal({
    name: "CrazyGames",
    init,
    timeoutMs: INIT_TIMEOUT_MS,
    ready: (sdk) =>
      sdk.environment === "disabled"
        ? offlinePortalPlatform
        : sdkPlatform(sdk, offlinePortalPlatform),
    offline: offlinePortalPlatform,
  });
}
