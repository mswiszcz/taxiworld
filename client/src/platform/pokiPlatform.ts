import type { Platform } from "./platform.ts";
import type { PokiSDK } from "./pokiSdk.d.ts";
import { attempt, attemptAsync, toggle } from "./sdkCalls.ts";
import { withoutSdk } from "./web.ts";

export const AD_TIMEOUT_MS = 60_000;

function within<T>(request: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), AD_TIMEOUT_MS);
  });
  return Promise.race([request.catch(() => fallback), timeout]).finally(() => clearTimeout(timer));
}

export function pokiPlatform(sdk: PokiSDK, fallback: Platform): Platform {
  let played = false;
  const gameplay = toggle(
    () => {
      played = true;
      sdk.gameplayStart();
    },
    () => sdk.gameplayStop(),
  );
  let loaded = false;
  const adListeners = new Set<(playing: boolean) => void>();
  let adInFlight = false;
  const inviteParty = attempt(() => sdk.getURLParam("party")) || null;

  function playing(value: boolean): void {
    for (const listener of adListeners) listener(value);
  }

  async function adBreak<T>(request: () => Promise<T>, skipped: T): Promise<T> {
    if (adInFlight) return skipped;
    adInFlight = true;
    playing(true);
    try {
      return await within(attemptAsync(request, skipped), skipped);
    } finally {
      adInFlight = false;
      playing(false);
    }
  }

  return {
    ...withoutSdk,
    id: "poki",
    loadingStop: () => {
      if (loaded) return;
      loaded = true;
      attempt(() => sdk.gameLoadingFinished());
    },
    gameplayStart: () => gameplay.start(),
    gameplayStop: () => gameplay.stop(),

    adsAvailable: true,
    supportsIap: false,
    midgameAt: "nextShift",
    midgame: async () => {
      if (played) await adBreak(() => sdk.commercialBreak(), undefined);
    },
    rewarded: () => adBreak(() => sdk.rewardedBreak(), false),
    onAdPlaying: (listener) => {
      adListeners.add(listener);
      return () => adListeners.delete(listener);
    },

    allowsOwnAccounts: false,
    inviteLink: (code) => attemptAsync(() => sdk.shareableURL({ party: code }), null),
    inviteParty,

    get touchDevice() {
      const category = attempt(() => sdk.getDeviceInfo().category);
      return category === undefined ? fallback.touchDevice : category !== "desktop";
    },
    ownsFullscreen: true,
    billboards: "parody",
  };
}
