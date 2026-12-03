import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CGAdCallbacks,
  CGInviteParams,
  CGSettings,
  CGUser,
  CrazyGamesSDK,
} from "./crazygamesSdk.d.ts";
import type { Platform } from "./platform.ts";
import { AD_TIMEOUT_MS, BANNER_COOLDOWN_MS, sdkPlatform } from "./sdkPlatform.ts";

const fallback = { touchDevice: false } as Platform;

const user: CGUser = {
  __dangerousUserId: "u1",
  username: "RustyCake.ZU9H",
  profilePictureUrl: "",
};

function fakeSdk() {
  const ads: { type: string; callbacks: CGAdCallbacks }[] = [];
  const settingsListeners = new Set<(settings: CGSettings) => void>();
  const joinListeners = new Set<(params: CGInviteParams) => void>();
  const authListeners = new Set<(user: CGUser | null) => void>();
  const sdk = {
    environment: "local",
    game: {
      settings: { muteAudio: false, disableChat: false },
      addSettingsChangeListener: (listener: (settings: CGSettings) => void) =>
        settingsListeners.add(listener),
      removeSettingsChangeListener: (listener: (settings: CGSettings) => void) =>
        settingsListeners.delete(listener),
      gameplayStart: vi.fn(),
      gameplayStop: vi.fn(),
      loadingStart: vi.fn(),
      loadingStop: vi.fn(),
      isInstantMultiplayer: false,
      updateRoom: vi.fn(),
      leftRoom: vi.fn(),
      addJoinRoomListener: (listener: (params: CGInviteParams) => void) =>
        joinListeners.add(listener),
      removeJoinRoomListener: (listener: (params: CGInviteParams) => void) =>
        joinListeners.delete(listener),
      inviteLink: vi.fn((params: Record<string, string | number>) => `cg://${params.party}`),
      inviteParams: null as CGInviteParams | null,
    },
    ad: {
      requestAd: vi.fn((type: string, callbacks: CGAdCallbacks) => {
        ads.push({ type, callbacks });
      }),
      hasAdblock: vi.fn(() => Promise.resolve(false)),
    },
    banner: {
      requestResponsiveBanner: vi.fn(() => Promise.resolve()),
      clearBanner: vi.fn(),
    },
    user: {
      isUserAccountAvailable: true,
      systemInfo: { device: { type: "desktop" } },
      getUserToken: vi.fn(() => Promise.resolve("jwt")),
      showAuthPrompt: vi.fn(() => Promise.resolve(user)),
      addAuthListener: (listener: (user: CGUser | null) => void) => authListeners.add(listener),
      removeAuthListener: (listener: (user: CGUser | null) => void) =>
        authListeners.delete(listener),
    },
  };
  const emit = {
    settings: (settings: CGSettings) => settingsListeners.forEach((listener) => listener(settings)),
    join: (params: CGInviteParams) => joinListeners.forEach((listener) => listener(params)),
    auth: (next: CGUser | null) => authListeners.forEach((listener) => listener(next)),
  };
  return { sdk, ads, emit, platform: sdkPlatform(sdk as unknown as CrazyGamesSDK, fallback) };
}

function throwing(): never {
  throw new Error("disabled");
}

describe("sdkPlatform", () => {
  describe("gameplay events", () => {
    it("drops a repeated start", () => {
      const { sdk, platform } = fakeSdk();
      platform.gameplayStart();
      platform.gameplayStart();
      expect(sdk.game.gameplayStart).toHaveBeenCalledTimes(1);
    });

    it("drops a stop before any start", () => {
      const { sdk, platform } = fakeSdk();
      platform.gameplayStop();
      expect(sdk.game.gameplayStop).not.toHaveBeenCalled();
    });

    it("forwards alternating start and stop", () => {
      const { sdk, platform } = fakeSdk();
      platform.gameplayStart();
      platform.gameplayStop();
      platform.gameplayStop();
      platform.gameplayStart();
      expect(sdk.game.gameplayStart).toHaveBeenCalledTimes(2);
      expect(sdk.game.gameplayStop).toHaveBeenCalledTimes(1);
    });

    it("drops a repeated loading start", () => {
      const { sdk, platform } = fakeSdk();
      platform.loadingStart();
      platform.loadingStart();
      platform.loadingStop();
      platform.loadingStop();
      expect(sdk.game.loadingStart).toHaveBeenCalledTimes(1);
      expect(sdk.game.loadingStop).toHaveBeenCalledTimes(1);
    });

    describe("when the SDK throws", () => {
      it("does not throw", () => {
        const { sdk, platform } = fakeSdk();
        sdk.game.gameplayStart.mockImplementation(throwing);
        expect(() => platform.gameplayStart()).not.toThrow();
      });
    });
  });

  describe("midgame", () => {
    it("resolves when the ad finishes", async () => {
      const { ads, platform } = fakeSdk();
      const done = platform.midgame();
      expect(ads[0]?.type).toBe("midgame");
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adFinished?.();
      await expect(done).resolves.toBeUndefined();
    });

    it("resolves on an ad error", async () => {
      const { ads, platform } = fakeSdk();
      const done = platform.midgame();
      ads[0]?.callbacks.adError?.({ code: "unfilled", message: "No ad available" });
      await expect(done).resolves.toBeUndefined();
    });

    describe("when requesting throws", () => {
      it("resolves", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.ad.requestAd.mockImplementation(throwing);
        await expect(platform.midgame()).resolves.toBeUndefined();
      });
    });
  });

  describe("ad playing", () => {
    it("starts only on adStarted", () => {
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      void platform.midgame();
      expect(playing).toEqual([]);
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adFinished?.();
      expect(playing).toEqual([true, false]);
    });

    it("ends on an error after the start", () => {
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      void platform.rewarded();
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adError?.({ code: "other", message: "" });
      expect(playing).toEqual([true, false]);
    });

    it("stays quiet on an error before the start", () => {
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      void platform.midgame();
      ads[0]?.callbacks.adError?.({ code: "adblock", message: "" });
      expect(playing).toEqual([]);
    });

    it("stops after unsubscribing", () => {
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value))();
      void platform.midgame();
      ads[0]?.callbacks.adStarted?.();
      expect(playing).toEqual([]);
    });
  });

  describe("when the SDK never answers", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("settles a midgame request that never starts", async () => {
      vi.useFakeTimers();
      const { platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      const done = platform.midgame();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
      await expect(done).resolves.toBeUndefined();
      expect(playing).toEqual([]);
    });

    it("lets a started ad run past the timeout", async () => {
      vi.useFakeTimers();
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      const reward = platform.rewarded();
      ads[0]?.callbacks.adStarted?.();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS * 2);
      expect(playing).toEqual([true]);
      ads[0]?.callbacks.adFinished?.();
      await expect(reward).resolves.toBe(true);
      expect(playing).toEqual([true, false]);
    });

    it("settles a rewarded request as false", async () => {
      vi.useFakeTimers();
      const { ads, platform } = fakeSdk();
      const reward = platform.rewarded();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
      await expect(reward).resolves.toBe(false);
      expect(ads).toHaveLength(1);
    });

    it("allows a new request afterwards", async () => {
      vi.useFakeTimers();
      const { ads, platform } = fakeSdk();
      void platform.rewarded();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
      void platform.rewarded();
      expect(ads).toHaveLength(2);
    });

    it("ignores callbacks arriving after the timeout", async () => {
      vi.useFakeTimers();
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      const reward = platform.rewarded();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adFinished?.();
      await expect(reward).resolves.toBe(false);
      expect(playing).toEqual([]);
    });

    it("does not time out a request that finished", async () => {
      vi.useFakeTimers();
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      const reward = platform.rewarded();
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adFinished?.();
      await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
      await expect(reward).resolves.toBe(true);
      expect(playing).toEqual([true, false]);
    });
  });

  describe("rewarded", () => {
    it("is true when the ad finishes", async () => {
      const { ads, platform } = fakeSdk();
      const reward = platform.rewarded();
      expect(ads[0]?.type).toBe("rewarded");
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adFinished?.();
      await expect(reward).resolves.toBe(true);
    });

    it("is false on an ad error", async () => {
      const { ads, platform } = fakeSdk();
      const reward = platform.rewarded();
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adError?.({ code: "other", message: "" });
      await expect(reward).resolves.toBe(false);
    });

    it("settles once on repeated callbacks", async () => {
      const { ads, platform } = fakeSdk();
      const playing: boolean[] = [];
      platform.onAdPlaying((value) => playing.push(value));
      const reward = platform.rewarded();
      ads[0]?.callbacks.adStarted?.();
      ads[0]?.callbacks.adError?.({ code: "other", message: "" });
      ads[0]?.callbacks.adFinished?.();
      await expect(reward).resolves.toBe(false);
      expect(playing).toEqual([true, false]);
    });

    describe("when another ad is in flight", () => {
      it("is false without a request", async () => {
        const { sdk, platform } = fakeSdk();
        void platform.midgame();
        await expect(platform.rewarded()).resolves.toBe(false);
        expect(sdk.ad.requestAd).toHaveBeenCalledTimes(1);
      });
    });

    it("requests again after the last ad settles", async () => {
      const { ads, platform } = fakeSdk();
      const first = platform.midgame();
      ads[0]?.callbacks.adFinished?.();
      await first;
      void platform.rewarded();
      expect(ads).toHaveLength(2);
    });
  });

  describe("ads available", () => {
    it("is available by default", () => {
      const { platform } = fakeSdk();
      expect(platform.adsAvailable).toBe(true);
    });

    describe("with an adblocker detected", () => {
      it("is unavailable", async () => {
        const { sdk } = fakeSdk();
        sdk.ad.hasAdblock.mockReturnValue(Promise.resolve(true));
        const platform = sdkPlatform(sdk as unknown as CrazyGamesSDK, fallback);
        await Promise.resolve();
        await Promise.resolve();
        expect(platform.adsAvailable).toBe(false);
      });
    });

    describe("when adblock detection fails", () => {
      it("stays available", async () => {
        const { sdk } = fakeSdk();
        sdk.ad.hasAdblock.mockReturnValue(Promise.reject(new Error("offline")));
        const platform = sdkPlatform(sdk as unknown as CrazyGamesSDK, fallback);
        await Promise.resolve();
        await Promise.resolve();
        expect(platform.adsAvailable).toBe(true);
      });
    });

    for (const code of ["adsDisabled", "adblock"]) {
      describe(`after an ${code} error`, () => {
        it("is unavailable", async () => {
          const { ads, platform } = fakeSdk();
          const reward = platform.rewarded();
          ads[0]?.callbacks.adError?.({ code, message: "" });
          await reward;
          expect(platform.adsAvailable).toBe(false);
        });
      });
    }

    describe("after an unfilled error", () => {
      it("stays available", async () => {
        const { ads, platform } = fakeSdk();
        const reward = platform.rewarded();
        ads[0]?.callbacks.adError?.({ code: "unfilled", message: "" });
        await reward;
        expect(platform.adsAvailable).toBe(true);
      });
    });
  });

  describe("muted", () => {
    it("reads muteAudio", () => {
      const { sdk, platform } = fakeSdk();
      sdk.game.settings.muteAudio = true;
      expect(platform.muted).toBe(true);
    });

    it("maps settings changes", () => {
      const { emit, platform } = fakeSdk();
      const muted: boolean[] = [];
      const unsubscribe = platform.onMutedChange((value) => muted.push(value));
      emit.settings({ muteAudio: true, disableChat: false });
      unsubscribe();
      emit.settings({ muteAudio: false, disableChat: false });
      expect(muted).toEqual([true]);
    });

    describe("when the settings throw", () => {
      it("is not muted", () => {
        const { sdk, platform } = fakeSdk();
        Object.defineProperty(sdk.game, "settings", { get: throwing });
        expect(platform.muted).toBe(false);
      });
    });
  });

  describe("banners", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("requests a responsive banner", async () => {
      const { sdk, platform } = fakeSdk();
      await expect(platform.showBanner("garage-banner")).resolves.toBe(true);
      expect(sdk.banner.requestResponsiveBanner).toHaveBeenCalledWith("garage-banner");
    });

    describe("when the banner request rejects", () => {
      it("reports no banner", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.banner.requestResponsiveBanner.mockReturnValue(
          Promise.reject({ code: "unfilled", message: "" }),
        );
        await expect(platform.showBanner("garage-banner")).resolves.toBe(false);
      });
    });

    describe("when requesting throws", () => {
      it("reports no banner", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.banner.requestResponsiveBanner.mockImplementation(throwing);
        await expect(platform.showBanner("garage-banner")).resolves.toBe(false);
      });
    });

    describe("within the cooldown of a container", () => {
      it("waits until the cooldown passes", async () => {
        vi.useFakeTimers();
        const { sdk, platform } = fakeSdk();
        await platform.showBanner("garage-banner");
        platform.clearBanner("garage-banner");
        await vi.advanceTimersByTimeAsync(5_000);
        const shown = platform.showBanner("garage-banner");
        await vi.advanceTimersByTimeAsync(BANNER_COOLDOWN_MS - 5_001);
        expect(sdk.banner.requestResponsiveBanner).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(sdk.banner.requestResponsiveBanner).toHaveBeenCalledTimes(2);
        await expect(shown).resolves.toBe(true);
      });

      it("skips a banner cleared while waiting", async () => {
        vi.useFakeTimers();
        const { sdk, platform } = fakeSdk();
        await platform.showBanner("garage-banner");
        platform.clearBanner("garage-banner");
        const shown = platform.showBanner("garage-banner");
        platform.clearBanner("garage-banner");
        await vi.advanceTimersByTimeAsync(BANNER_COOLDOWN_MS);
        expect(sdk.banner.requestResponsiveBanner).toHaveBeenCalledOnce();
        await expect(shown).resolves.toBe(true);
      });

      it("does not delay another container", async () => {
        vi.useFakeTimers();
        const { sdk, platform } = fakeSdk();
        await platform.showBanner("garage-banner");
        await platform.showBanner("results-banner");
        expect(sdk.banner.requestResponsiveBanner).toHaveBeenCalledTimes(2);
      });
    });

    it("clears a banner", () => {
      const { sdk, platform } = fakeSdk();
      platform.clearBanner("garage-banner");
      expect(sdk.banner.clearBanner).toHaveBeenCalledWith("garage-banner");
    });
  });

  describe("accounts", () => {
    it("asks for an in-game auth token", async () => {
      const { sdk, platform } = fakeSdk();
      await expect(platform.accountToken()).resolves.toBe("jwt");
      expect(sdk.user.getUserToken).toHaveBeenCalledWith({ signingKeyType: "IN_GAME_AUTH" });
    });

    describe("without a signed-in user", () => {
      it("has no token", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.user.getUserToken.mockReturnValue(
          Promise.reject({ code: "userNotAuthenticated", message: "" }),
        );
        await expect(platform.accountToken()).resolves.toBeNull();
      });
    });

    describe("without the account system", () => {
      it("has no token and is unavailable", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.user.isUserAccountAvailable = false;
        expect(platform.accountsAvailable).toBe(false);
        await expect(platform.accountToken()).resolves.toBeNull();
        expect(sdk.user.getUserToken).not.toHaveBeenCalled();
      });
    });

    describe("when the prompt is cancelled", () => {
      it("resolves", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.user.showAuthPrompt.mockReturnValue(
          Promise.reject({ code: "userCancelled", message: "" }),
        );
        await expect(platform.promptLogin()).resolves.toBeUndefined();
      });
    });

    it("notifies on login only", () => {
      const { emit, platform } = fakeSdk();
      const login = vi.fn();
      platform.onLogin(login);
      emit.auth(null);
      emit.auth(user);
      expect(login).toHaveBeenCalledTimes(1);
    });
  });

  describe("rooms", () => {
    it("builds the invite link from the party", async () => {
      const { sdk, platform } = fakeSdk();
      await expect(platform.inviteLink("K7QX")).resolves.toBe("cg://K7QX");
      expect(sdk.game.inviteLink).toHaveBeenCalledWith({ party: "K7QX" });
    });

    describe("when the invite link throws", () => {
      it("has no link", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.game.inviteLink.mockImplementation(throwing);
        await expect(platform.inviteLink("K7QX")).resolves.toBeNull();
      });
    });

    it("reads the invite party", () => {
      const { sdk, platform } = fakeSdk();
      expect(platform.inviteParty).toBeNull();
      sdk.game.inviteParams = { party: "K7QX" };
      expect(platform.inviteParty).toBe("K7QX");
    });

    it("forwards room joins with a party", () => {
      const { emit, platform } = fakeSdk();
      const joins: string[] = [];
      platform.onJoinRoom((party) => joins.push(party));
      emit.join({ roomName: "x" });
      emit.join({ party: "K7QX" });
      expect(joins).toEqual(["K7QX"]);
    });

    it("maps a room update", () => {
      const { sdk, platform } = fakeSdk();
      platform.updateRoom({ code: "K7QX", joinable: true });
      expect(sdk.game.updateRoom).toHaveBeenCalledWith({
        roomId: "K7QX",
        isJoinable: true,
        inviteParams: { party: "K7QX" },
      });
    });

    it("reads instant multiplayer", () => {
      const { sdk, platform } = fakeSdk();
      sdk.game.isInstantMultiplayer = true;
      expect(platform.instantMultiplayer).toBe(true);
    });
  });

  describe("device", () => {
    it("is touch on mobile and tablet", () => {
      const { sdk, platform } = fakeSdk();
      expect(platform.touchDevice).toBe(false);
      sdk.user.systemInfo.device.type = "tablet";
      expect(platform.touchDevice).toBe(true);
    });
  });
});
