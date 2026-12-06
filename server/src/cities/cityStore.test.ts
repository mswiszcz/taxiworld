import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCityRuntime } from "../game/simulation.ts";
import { buildTestCity } from "../test/fixtures.ts";
import { CityStore } from "./cityStore.ts";

vi.mock(import("../game/simulation.ts"), async (original) => {
  const module = await original();
  return { ...module, createCityRuntime: vi.fn(module.createCityRuntime) };
});

afterEach(() => vi.mocked(createCityRuntime).mockClear());

async function directoryWithCity(city: object): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "taxiworld-city-store-"));
  await writeFile(join(directory, "london.json"), JSON.stringify(city));
  return directory;
}

function cityWithoutAdSlots(): object {
  const city = buildTestCity();
  Reflect.deleteProperty(city, "adSlots");
  return city;
}

function silentLogger() {
  const warn = vi.fn();
  return { log: { warn }, warn };
}

describe("CityStore", () => {
  describe("when the city file has ad slots", () => {
    it("loads the city with an etag", async () => {
      const { log } = silentLogger();
      const city = await new CityStore(await directoryWithCity(buildTestCity()), log).load(
        "london",
      );
      expect(city?.etag).toMatch(/^"[\w-]{22}"$/);
    });

    it("does not build the runtime on load", async () => {
      const { log } = silentLogger();
      await new CityStore(await directoryWithCity(buildTestCity()), log).load("london");
      expect(createCityRuntime).not.toHaveBeenCalled();
    });

    it("builds the runtime once and caches it", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log);
      const [first, second] = await Promise.all([store.runtime("london"), store.runtime("london")]);
      expect(await store.runtime("london")).toBe(first);
      expect(second).toBe(first);
      expect(first?.id).toBe("london");
      expect(createCityRuntime).toHaveBeenCalledOnce();
    });

    it("lists the landmarks with drop-offs", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log);
      expect(await store.page("london")).toEqual(["tower", "kiosk"]);
    });
  });

  describe("when the city file has no ad slots array", () => {
    it("reports the city as unavailable", async () => {
      const { log } = silentLogger();
      const city = await new CityStore(await directoryWithCity(cityWithoutAdSlots()), log).load(
        "london",
      );
      expect(city).toBeNull();
    });

    it("has no runtime", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(cityWithoutAdSlots()), log);
      expect(await store.runtime("london")).toBeNull();
    });

    it("has no passport page", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(cityWithoutAdSlots()), log);
      expect(await store.page("london")).toBeNull();
    });

    it("logs the failed load", async () => {
      const { log, warn } = silentLogger();
      await new CityStore(await directoryWithCity(cityWithoutAdSlots()), log).load("london");
      expect(warn).toHaveBeenCalledWith(expect.anything(), "city data unavailable");
    });
  });
  describe("when the runtime cannot be built", () => {
    async function brokenRuntime() {
      vi.mocked(createCityRuntime).mockImplementationOnce(() => {
        throw new Error("broken roads");
      });
      const { log, warn } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log);
      return { store, warn };
    }

    it("resolves null with a warning", async () => {
      const { store, warn } = await brokenRuntime();
      expect(await store.runtime("london")).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        { err: expect.objectContaining({ message: "broken roads" }), city: "london" },
        "city runtime unavailable",
      );
    });

    it("builds it again on the next request", async () => {
      const { store } = await brokenRuntime();
      await store.runtime("london");
      expect((await store.runtime("london"))?.id).toBe("london");
    });
  });
});
