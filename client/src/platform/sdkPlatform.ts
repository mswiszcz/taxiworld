import type { CGInviteParams, CGSettings, CGUser, CrazyGamesSDK } from "./crazygamesSdk.d.ts";
import type { Platform, Room, Unsubscribe } from "./platform.ts";

function attempt<T>(call: () => T): T | undefined {
  try {
    return call();
  } catch (error) {
    console.warn("CrazyGames SDK call failed", error);
    return undefined;
  }
}

async function attemptAsync<T>(call: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await call();
  } catch {
    return fallback;
  }
}

function toggle(start: () => void, stop: () => void): { start(): void; stop(): void } {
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

export const AD_TIMEOUT_MS = 60_000;

export function sdkPlatform(sdk: CrazyGamesSDK, fallback: Platform): Platform {
  const gameplay = toggle(
    () => sdk.game.gameplayStart(),
    () => sdk.game.gameplayStop(),
  );
  const loading = toggle(
    () => sdk.game.loadingStart(),
    () => sdk.game.loadingStop(),
  );
  const adListeners = new Set<(playing: boolean) => void>();
  let adInFlight = false;

  function accountsAvailable(): boolean {
    return attempt(() => sdk.user.isUserAccountAvailable) === true;
  }

  function playing(value: boolean): void {
    for (const listener of adListeners) listener(value);
  }

  function requestAd(type: "midgame" | "rewarded"): Promise<boolean> {
    if (adInFlight) return Promise.resolve(false);
    adInFlight = true;
    return new Promise((resolve) => {
      let started = false;
      let settled = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const settle = (rewarded: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        adInFlight = false;
        if (started) playing(false);
        resolve(rewarded);
      };
      const requested = attempt(() => {
        sdk.ad.requestAd(type, {
          adStarted: () => {
            if (settled || started) return;
            started = true;
            playing(true);
          },
          adFinished: () => settle(true),
          adError: () => settle(false),
        });
        return true;
      });
      if (!requested) settle(false);
      else if (!settled) timeout = setTimeout(() => settle(false), AD_TIMEOUT_MS);
    });
  }

  function subscribe<T>(
    add: (listener: (value: T) => void) => void,
    remove: (listener: (value: T) => void) => void,
    listener: (value: T) => void,
  ): Unsubscribe {
    attempt(() => add(listener));
    return () => attempt(() => remove(listener));
  }

  return {
    id: "crazygames",
    loadingStart: () => loading.start(),
    loadingStop: () => loading.stop(),
    gameplayStart: () => gameplay.start(),
    gameplayStop: () => gameplay.stop(),

    get muted() {
      return attempt(() => sdk.game.settings.muteAudio) === true;
    },
    onMutedChange: (listener) =>
      subscribe<CGSettings>(
        (wrapped) => sdk.game.addSettingsChangeListener(wrapped),
        (wrapped) => sdk.game.removeSettingsChangeListener(wrapped),
        (settings) => listener(settings.muteAudio === true),
      ),

    midgame: async () => {
      await requestAd("midgame");
    },
    rewarded: () => requestAd("rewarded"),
    onAdPlaying: (listener) => {
      adListeners.add(listener);
      return () => adListeners.delete(listener);
    },

    showBanner: (containerId) =>
      attempt(() => {
        sdk.banner.requestResponsiveBanner(containerId).catch(() => undefined);
      }),
    clearBanner: (containerId) => attempt(() => sdk.banner.clearBanner(containerId)),

    get accountsAvailable() {
      return accountsAvailable();
    },
    allowsOwnAccounts: false,
    accountToken: async () => {
      if (!accountsAvailable()) return null;
      return attemptAsync(() => sdk.user.getUserToken({ signingKeyType: "IN_GAME_AUTH" }), null);
    },
    promptLogin: async () => {
      await attemptAsync(() => sdk.user.showAuthPrompt(), undefined);
    },
    onLogin: (listener) =>
      subscribe<CGUser | null>(
        (wrapped) => sdk.user.addAuthListener(wrapped),
        (wrapped) => sdk.user.removeAuthListener(wrapped),
        (user) => {
          if (user) listener();
        },
      ),

    inviteLink: (code) =>
      attempt(() => sdk.game.inviteLink({ party: code })) ?? fallback.inviteLink(code),
    get inviteParty() {
      return attempt(() => sdk.game.inviteParams?.party) ?? null;
    },
    onJoinRoom: (listener) =>
      subscribe<CGInviteParams>(
        (wrapped) => sdk.game.addJoinRoomListener(wrapped),
        (wrapped) => sdk.game.removeJoinRoomListener(wrapped),
        (params) => {
          if (typeof params?.party === "string") listener(params.party);
        },
      ),
    get instantMultiplayer() {
      return attempt(() => sdk.game.isInstantMultiplayer) === true;
    },
    updateRoom: ({ code, joinable }: Room) =>
      attempt(() =>
        sdk.game.updateRoom({ roomId: code, isJoinable: joinable, inviteParams: { party: code } }),
      ),
    leftRoom: () => attempt(() => sdk.game.leftRoom()),

    get touchDevice() {
      const type = attempt(() => sdk.user.systemInfo.device.type);
      return type === undefined ? fallback.touchDevice : type !== "desktop";
    },
    ownsFullscreen: true,
    houseAdsOnly: true,
  };
}
