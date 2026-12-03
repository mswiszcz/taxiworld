import type { Platform } from "./platform.ts";
import type { PokiSDK } from "./pokiSdk.d.ts";
import { pokiPlatform } from "./pokiPlatform.ts";
import { bootPortal, injectScript } from "./portalBoot.ts";
import { offlinePortal } from "./web.ts";

const SDK_URL = "https://game-cdn.poki.com/scripts/v2/poki-sdk.js";
const INIT_TIMEOUT_MS = 5_000;

const offlinePokiPlatform = offlinePortal("parody");

async function initSdk(): Promise<PokiSDK> {
  await injectScript(SDK_URL);
  const sdk = window.PokiSDK;
  if (!sdk) throw new Error("Poki SDK missing after load");
  await sdk.init();
  return sdk;
}

export function pokiPortalPlatform(init: () => Promise<PokiSDK> = initSdk): Promise<Platform> {
  return bootPortal({
    name: "Poki",
    init,
    timeoutMs: INIT_TIMEOUT_MS,
    ready: (sdk) => pokiPlatform(sdk, offlinePokiPlatform),
    offline: offlinePokiPlatform,
  });
}
