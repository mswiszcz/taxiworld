import { afterEach, describe, expect, it, vi } from "vitest";
import type { Platform } from "./platform.ts";
import type { PokiSDK } from "./pokiSdk.d.ts";
import { pokiPortalPlatform } from "./poki.ts";

const sdk = {
  getURLParam: () => "",
  getDeviceInfo: () => ({ category: "desktop" }),
} as unknown as PokiSDK;

async function expectOffline(platform: Platform): Promise<void> {
  expect(platform).toMatchObject({
    id: "web",
    allowsOwnAccounts: false,
    accountsAvailable: false,
    adsAvailable: false,
    billboards: "parody",
  });
  await expect(platform.inviteLink("K7QX")).resolves.toBeNull();
}

describe("pokiPortalPlatform", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("wraps a ready SDK", async () => {
    const platform = await pokiPortalPlatform(() => Promise.resolve(sdk));
    expect(platform).toMatchObject({ id: "poki", billboards: "parody" });
  });

  describe("when the SDK fails to load", () => {
    it("runs offline with parody billboards", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      await expectOffline(await pokiPortalPlatform(() => Promise.reject(new Error("blocked"))));
    });
  });

  describe("when the SDK never initialises", () => {
    it("runs offline with parody billboards", async () => {
      vi.useFakeTimers();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const platform = pokiPortalPlatform(() => new Promise<never>(() => undefined));
      await vi.advanceTimersByTimeAsync(5_000);
      await expectOffline(await platform);
    });
  });
});
