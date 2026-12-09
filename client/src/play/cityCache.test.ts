import { describe, expect, it, vi } from "vitest";
import type { CityData, LevelId } from "@taxiworld/shared";
import { CityCache } from "./cityCache.ts";

vi.mock("../app/api.ts", () => ({ fetchCity: vi.fn() }));

function loader() {
  return vi.fn((city: LevelId) => Promise.resolve({ id: city } as unknown as CityData));
}

describe("CityCache", () => {
  it("fetches a city once", async () => {
    const fetch = loader();
    const cache = new CityCache(fetch, 2);
    await cache.load("london");
    await cache.load("london");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("london");
  });

  it("shares the london entry across districts", async () => {
    const fetch = loader();
    const cache = new CityCache(fetch, 2);
    const london = await cache.load("london");
    expect(await cache.load("london-soho")).toBe(london);
    expect(await cache.load("london-westminster")).toBe(london);
    expect(await cache.load("london-covent-garden")).toBe(london);
    expect(fetch.mock.calls.map(([city]) => city)).toEqual(["london"]);
  });

  it("drops the least recently used city", async () => {
    const fetch = loader();
    const cache = new CityCache(fetch, 2);
    await cache.load("london");
    await cache.load("school");
    await cache.load("london-soho");
    await cache.load("school");
    // Only london/school are distinct data ids, so a limit-1 cache evicts.
    const single = new CityCache(fetch, 1);
    await single.load("london");
    await single.load("london-westminster");
    await single.load("school");
    await single.load("london-soho");
    expect(fetch.mock.calls.map(([city]) => city)).toEqual([
      "london",
      "school",
      "london",
      "school",
      "london",
    ]);
  });

  describe("when a fetch fails", () => {
    it("retries on the next load", async () => {
      const fetch = vi
        .fn<(city: LevelId) => Promise<CityData>>()
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValueOnce({} as CityData);
      const cache = new CityCache(fetch, 2);
      await expect(cache.load("london")).rejects.toThrow("offline");
      await expect(cache.load("london")).resolves.toEqual({});
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });
});
