import { afterEach, describe, expect, it, vi } from "vitest";
import type { CrazyGamesSDK } from "./crazygamesSdk.d.ts";
import { portalPlatform } from "./crazygames.ts";

function sdk(environment: CrazyGamesSDK["environment"]): CrazyGamesSDK {
  return {
    environment,
    ad: { hasAdblock: () => Promise.resolve(false) },
  } as unknown as CrazyGamesSDK;
}

async function expectOffline(platform: Awaited<ReturnType<typeof portalPlatform>>): Promise<void> {
  expect(platform).toMatchObject({
    id: "web",
    allowsOwnAccounts: false,
    accountsAvailable: false,
    ownsFullscreen: true,
    billboards: "parody",
    adsAvailable: false,
  });
  await expect(platform.inviteLink("K7QX")).resolves.toBeNull();
}

describe("portalPlatform", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("wraps a ready SDK", async () => {
    const platform = await portalPlatform(() => Promise.resolve(sdk("crazygames")));
    expect(platform.id).toBe("crazygames");
  });

  describe("with a disabled SDK", () => {
    it("runs as an offline portal", async () => {
      await expectOffline(await portalPlatform(() => Promise.resolve(sdk("disabled"))));
    });
  });

  describe("when the SDK fails to load", () => {
    it("runs as an offline portal", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      await expectOffline(await portalPlatform(() => Promise.reject(new Error("blocked"))));
    });
  });

  describe("when the SDK never initialises", () => {
    it("runs as an offline portal", async () => {
      vi.useFakeTimers();
      vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const platform = portalPlatform(() => new Promise<never>(() => undefined));
      await vi.advanceTimersByTimeAsync(10_000);
      await expectOffline(await platform);
    });
  });
});
