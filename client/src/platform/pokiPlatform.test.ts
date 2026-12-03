import { afterEach, describe, expect, it, vi } from "vitest";
import type { Platform } from "./platform.ts";
import type { PokiDeviceInfo, PokiSDK } from "./pokiSdk.d.ts";
import { pokiPlatform } from "./pokiPlatform.ts";
import { AD_TIMEOUT_MS } from "./sdkPlatform.ts";

const fallback = { touchDevice: false } as Platform;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function fakeSdk(party = "") {
  const sdk = {
    init: vi.fn(() => Promise.resolve()),
    gameLoadingFinished: vi.fn(),
    gameplayStart: vi.fn(),
    gameplayStop: vi.fn(),
    commercialBreak: vi.fn(() => Promise.resolve()),
    rewardedBreak: vi.fn(() => Promise.resolve(true)),
    shareableURL: vi.fn((params: Record<string, string>) =>
      Promise.resolve(`https://poki.com/en/g/taxiworld?gdparty=${params.party}`),
    ),
    getURLParam: vi.fn((key: string) => (key === "party" ? party : "")),
    getDeviceInfo: vi.fn((): PokiDeviceInfo => ({ category: "desktop" })),
  };
  return { sdk, platform: pokiPlatform(sdk as PokiSDK, fallback) };
}

function playing(party = "") {
  const fake = fakeSdk(party);
  fake.platform.gameplayStart();
  return fake;
}

function throwing(): never {
  throw new Error("disabled");
}

function adStates(platform: Platform): boolean[] {
  const states: boolean[] = [];
  platform.onAdPlaying((playing) => states.push(playing));
  return states;
}

describe("pokiPlatform", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("gameplay events", () => {
    it("fires each change once", () => {
      const { sdk, platform } = fakeSdk();
      platform.gameplayStart();
      platform.gameplayStart();
      platform.gameplayStop();
      platform.gameplayStop();
      platform.gameplayStart();
      expect(sdk.gameplayStart).toHaveBeenCalledTimes(2);
      expect(sdk.gameplayStop).toHaveBeenCalledTimes(1);
    });

    it("never stops before a start", () => {
      const { sdk, platform } = fakeSdk();
      platform.gameplayStop();
      expect(sdk.gameplayStop).not.toHaveBeenCalled();
    });

    it("finishes loading only once", () => {
      const { sdk, platform } = fakeSdk();
      platform.loadingStart();
      platform.loadingStop();
      platform.loadingStart();
      platform.loadingStop();
      expect(sdk.gameLoadingFinished).toHaveBeenCalledOnce();
    });

    describe("when the SDK throws", () => {
      it("keeps the game running", () => {
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { sdk, platform } = fakeSdk();
        sdk.gameplayStart.mockImplementation(throwing);
        expect(() => platform.gameplayStart()).not.toThrow();
      });
    });
  });

  describe("midgame", () => {
    it("runs a commercial break", async () => {
      const { sdk, platform } = playing();
      await platform.midgame();
      expect(sdk.commercialBreak).toHaveBeenCalledOnce();
    });

    it("skips a break before the first gameplay", async () => {
      const { sdk, platform } = fakeSdk();
      const states = adStates(platform);
      await platform.midgame();
      expect(sdk.commercialBreak).not.toHaveBeenCalled();
      expect(states).toEqual([]);
    });

    it("breaks after gameplay stopped", async () => {
      const { sdk, platform } = playing();
      platform.gameplayStop();
      await platform.midgame();
      expect(sdk.commercialBreak).toHaveBeenCalledOnce();
    });

    it("mutes from the request to the end", async () => {
      const { sdk, platform } = playing();
      const ad = deferred<void>();
      sdk.commercialBreak.mockReturnValue(ad.promise);
      const states = adStates(platform);
      const done = platform.midgame();
      expect(states).toEqual([true]);
      ad.resolve();
      await done;
      expect(states).toEqual([true, false]);
    });

    it("skips a break while one runs", async () => {
      const { sdk, platform } = playing();
      const ad = deferred<void>();
      sdk.commercialBreak.mockReturnValue(ad.promise);
      const first = platform.midgame();
      await platform.midgame();
      ad.resolve();
      await first;
      expect(sdk.commercialBreak).toHaveBeenCalledOnce();
    });

    describe("when the break fails", () => {
      it("resolves and unmutes", async () => {
        const { sdk, platform } = playing();
        sdk.commercialBreak.mockRejectedValue(new Error("blocked"));
        const states = adStates(platform);
        await platform.midgame();
        expect(states).toEqual([true, false]);
      });
    });

    describe("when the break never ends", () => {
      it("gives up after the ad timeout", async () => {
        vi.useFakeTimers();
        const { sdk, platform } = playing();
        sdk.commercialBreak.mockReturnValue(new Promise(() => undefined));
        const states = adStates(platform);
        const done = platform.midgame();
        await vi.advanceTimersByTimeAsync(AD_TIMEOUT_MS);
        await done;
        expect(states).toEqual([true, false]);
      });
    });
  });

  describe("rewarded", () => {
    it("grants a watched break", async () => {
      const { platform } = fakeSdk();
      await expect(platform.rewarded()).resolves.toBe(true);
    });

    it("refuses a skipped break", async () => {
      const { sdk, platform } = fakeSdk();
      sdk.rewardedBreak.mockResolvedValue(false);
      await expect(platform.rewarded()).resolves.toBe(false);
    });

    it("refuses while a break runs", async () => {
      const { sdk, platform } = playing();
      const ad = deferred<void>();
      sdk.commercialBreak.mockReturnValue(ad.promise);
      const midgame = platform.midgame();
      await expect(platform.rewarded()).resolves.toBe(false);
      ad.resolve();
      await midgame;
      expect(sdk.rewardedBreak).not.toHaveBeenCalled();
    });

    describe("when the break fails", () => {
      it("refuses the reward", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.rewardedBreak.mockRejectedValue(new Error("blocked"));
        await expect(platform.rewarded()).resolves.toBe(false);
      });
    });
  });

  describe("invites", () => {
    it("shares the party through Poki", async () => {
      const { sdk, platform } = fakeSdk();
      await expect(platform.inviteLink("K7QX")).resolves.toBe(
        "https://poki.com/en/g/taxiworld?gdparty=K7QX",
      );
      expect(sdk.shareableURL).toHaveBeenCalledWith({ party: "K7QX" });
    });

    describe("when sharing fails", () => {
      it("has no link", async () => {
        const { sdk, platform } = fakeSdk();
        sdk.shareableURL.mockRejectedValue(new Error("not on Poki"));
        await expect(platform.inviteLink("K7QX")).resolves.toBeNull();
      });
    });

    it("reads the invited party", () => {
      expect(fakeSdk("K7QX").platform.inviteParty).toBe("K7QX");
    });

    it("has no party without the param", () => {
      expect(fakeSdk().platform.inviteParty).toBeNull();
    });

    describe("when the param read throws", () => {
      it("has no party", () => {
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { sdk } = fakeSdk();
        sdk.getURLParam.mockImplementation(throwing);
        expect(pokiPlatform(sdk as PokiSDK, fallback).inviteParty).toBeNull();
      });
    });
  });

  describe("touch", () => {
    it.each([
      ["mobile", true],
      ["tablet", true],
      ["desktop", false],
    ] as const)("on %s is %s", (category, touch) => {
      const { sdk, platform } = fakeSdk();
      sdk.getDeviceInfo.mockReturnValue({ category });
      expect(platform.touchDevice).toBe(touch);
    });

    describe("when the device read throws", () => {
      it("uses the fallback", () => {
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const { sdk, platform } = fakeSdk();
        sdk.getDeviceInfo.mockImplementation(throwing);
        expect(platform.touchDevice).toBe(false);
      });
    });
  });

  describe("without Poki banners or accounts", () => {
    it("collapses every banner", async () => {
      await expect(fakeSdk().platform.showBanner("results-banner")).resolves.toBe(false);
    });

    it("plays as a guest", async () => {
      const { platform } = fakeSdk();
      expect(platform).toMatchObject({ accountsAvailable: false, allowsOwnAccounts: false });
      await expect(platform.accountToken()).resolves.toBeNull();
    });
  });
});
