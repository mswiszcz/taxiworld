import type {
  CGError,
  CGInviteParams,
  CGSettings,
  CGUser,
  CrazyGamesSDK,
} from "./crazygamesSdk.d.ts";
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
export const BANNER_COOLDOWN_MS = 20_000;
const ADS_OFF_CODES = new Set(["adsDisabled", "adblock"]);

interface BannerRequests {
  show(containerId: string): Promise<boolean>;
  cancel(containerId: string): void;
}

function bannerRequests(request: (containerId: string) => Promise<boolean>): BannerRequests {
  const requestedAt = new Map<string, number>();
  const waiting = new Map<
    string,
    { timer: ReturnType<typeof setTimeout>; resolve: (shown: boolean) => void }
  >();
  const send = (containerId: string) => {
    requestedAt.set(containerId, Date.now());
    return request(containerId);
  };
  const cancel = (containerId: string) => {
    const pending = waiting.get(containerId);
    if (!pending) return;
    waiting.delete(containerId);
    clearTimeout(pending.timer);
    pending.resolve(true);
  };
  return {
    show(containerId) {
      cancel(containerId);
      const last = requestedAt.get(containerId);
      const wait = last === undefined ? 0 : last + BANNER_COOLDOWN_MS - Date.now();
      if (wait <= 0) return send(containerId);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          waiting.delete(containerId);
          void send(containerId).then(resolve);
        }, wait);
        waiting.set(containerId, { timer, resolve });
      });
    },
    cancel,
  };
}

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
  let adsAvailable = true;
  void attemptAsync(() => sdk.ad.hasAdblock(), false).then((adblock) => {
    if (adblock) adsAvailable = false;
  });
  const banners = bannerRequests(async (containerId) => {
    try {
      await sdk.banner.requestResponsiveBanner(containerId);
      return true;
    } catch {
      return false;
    }
  });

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
            clearTimeout(timeout);
            playing(true);
          },
          adFinished: () => settle(true),
          adError: (error: CGError) => {
            if (ADS_OFF_CODES.has(error?.code)) adsAvailable = false;
            settle(false);
          },
        });
        return true;
      });
      if (!requested) settle(false);
      else if (!settled && !started) timeout = setTimeout(() => settle(false), AD_TIMEOUT_MS);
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

    get adsAvailable() {
      return adsAvailable;
    },

    showBanner: (containerId) => banners.show(containerId),
    clearBanner: (containerId) => {
      banners.cancel(containerId);
      attempt(() => sdk.banner.clearBanner(containerId));
    },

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

    inviteLink: (code) => attempt(() => sdk.game.inviteLink({ party: code })) ?? null,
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
