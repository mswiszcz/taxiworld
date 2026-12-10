import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { blockadeConeProps, pickCityEvents, type CityData } from "@taxiworld/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCityRuntime } from "../game/simulation.ts";
import {
  SOUTH_ROAD_Y,
  TEST_DAY,
  TEST_YESTERDAY,
  buildTestCity,
  stretchEvent,
} from "../test/fixtures.ts";
import { CityStore, type PickEvents } from "./cityStore.ts";

const SHIPPED_CITIES = fileURLToPath(new URL("../../../shared/data", import.meta.url));
const HELPER = { timeout: 30_000 };

vi.mock(import("@taxiworld/shared"), async (original) => {
  const module = await original();
  return { ...module, pickCityEvents: vi.fn(module.pickCityEvents) };
});

vi.mock(import("../game/simulation.ts"), async (original) => {
  const module = await original();
  return { ...module, createCityRuntime: vi.fn(module.createCityRuntime) };
});

afterEach(() => {
  vi.mocked(createCityRuntime).mockClear();
  vi.mocked(pickCityEvents).mockClear();
});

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

    it("builds the runtime once per day", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log);
      const [first, second] = await Promise.all([
        store.runtime("london", TEST_DAY),
        store.runtime("london", TEST_DAY),
      ]);
      expect(await store.runtime("london", TEST_DAY)).toBe(first);
      expect(second).toBe(first);
      expect(first?.id).toBe("london");
      expect(createCityRuntime).toHaveBeenCalledOnce();
    });

    it("lists the landmarks with drop-offs", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log);
      expect(await store.page("london", TEST_DAY)).toEqual(["tower", "kiosk"]);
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
      expect(await store.runtime("london", TEST_DAY)).toBeNull();
    });

    it("has no passport page", async () => {
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(cityWithoutAdSlots()), log);
      expect(await store.page("london", TEST_DAY)).toBeNull();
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
      expect(await store.runtime("london", TEST_DAY)).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        { err: expect.objectContaining({ message: "broken roads" }), city: "london" },
        "city runtime unavailable",
      );
    });

    it("builds it again on the next request", async () => {
      const { store } = await brokenRuntime();
      await store.runtime("london", TEST_DAY);
      expect((await store.runtime("london", TEST_DAY))?.id).toBe("london");
    });
  });

  describe("with days", () => {
    const shut = stretchEvent("protest", [-14, SOUTH_ROAD_Y], [14, SOUTH_ROAD_Y]);

    async function storeWith(pick: PickEvents = async () => [shut]) {
      const picker = vi.fn(pick);
      const { log } = silentLogger();
      const store = new CityStore(await directoryWithCity(buildTestCity()), log, picker);
      return { store, picker };
    }

    it("builds another day separately", async () => {
      const { store } = await storeWith();
      const today = await store.runtime("london", TEST_DAY);
      const yesterday = await store.runtime("london", TEST_YESTERDAY);
      expect(yesterday).not.toBe(today);
      expect(createCityRuntime).toHaveBeenCalledTimes(2);
    });

    it("builds the day's city", async () => {
      const { store } = await storeWith();
      const runtime = await store.runtime("london", TEST_DAY);
      expect(runtime?.events).toEqual([shut]);
      expect(runtime?.data.props).toEqual([
        ...shut.ends,
        ...shut.ends.flatMap(blockadeConeProps),
      ]);
    });

    it("drops the oldest of three days", async () => {
      const { store } = await storeWith();
      const oldest = await store.runtime("london", "2026-12-04");
      await store.runtime("london", TEST_YESTERDAY);
      await store.runtime("london", TEST_DAY);
      expect(await store.runtime("london", TEST_YESTERDAY)).not.toBeNull();
      expect(createCityRuntime).toHaveBeenCalledTimes(3);
      expect(await store.runtime("london", "2026-12-04")).not.toBe(oldest);
      expect(createCityRuntime).toHaveBeenCalledTimes(4);
    });

    it("picks once for events and runtime", async () => {
      const { store, picker } = await storeWith();
      const [events, runtime] = await Promise.all([
        store.events("london", TEST_DAY),
        store.runtime("london", TEST_DAY),
      ]);
      await store.events("london", TEST_DAY);
      expect(picker).toHaveBeenCalledOnce();
      expect(events).toEqual({ day: TEST_DAY, events: [shut] });
      expect(runtime?.events).toBe(events?.events);
    });

    it("keeps the base city on load", async () => {
      const { store } = await storeWith();
      await store.runtime("london", TEST_DAY);
      const loaded = await store.load("london");
      expect(JSON.parse(loaded!.json)).toEqual(buildTestCity());
    });

    describe("when the picker fails", () => {
      it("has no events", async () => {
        const { store } = await storeWith(async () => {
          throw new Error("no roads");
        });
        expect(await store.events("london", TEST_DAY)).toBeNull();
        expect(await store.runtime("london", TEST_DAY)).toBeNull();
      });

      it("picks again on the next call", async () => {
        const { store, picker } = await storeWith();
        picker.mockRejectedValueOnce(new Error("helper died"));
        expect(await store.events("london", TEST_DAY)).toBeNull();
        expect(await store.events("london", TEST_DAY)).toEqual({ day: TEST_DAY, events: [shut] });
        expect(picker).toHaveBeenCalledTimes(2);
      });
    });

    describe("with given events", () => {
      it("builds from them without picking", async () => {
        const { store, picker } = await storeWith();
        const runtime = await store.runtime("london", TEST_DAY, []);
        expect(runtime?.events).toEqual([]);
        expect(picker).not.toHaveBeenCalled();
      });
    });

    describe("without the city file", () => {
      it("has no events for a district when london.json is missing", async () => {
        const picker = vi.fn(async () => [shut]);
        const { log } = silentLogger();
        const directory = await mkdtemp(join(tmpdir(), "taxiworld-city-store-"));
        const store = new CityStore(directory, log, picker);
        expect(await store.events("london-soho", TEST_DAY)).toBeNull();
        expect(picker).not.toHaveBeenCalled();
      });

      it("returns empty events for a district without picking when london.json is present", async () => {
        const { store, picker } = await storeWith();
        expect(await store.events("london-soho", TEST_DAY)).toEqual({
          day: TEST_DAY,
          events: [],
        });
        expect(picker).not.toHaveBeenCalled();
      });

      it("derives a district runtime from london.json with district bounds", async () => {
        const { store, picker } = await storeWith();
        const runtime = await store.runtime("london-westminster", TEST_DAY);
        expect(runtime?.id).toBe("london-westminster");
        expect(runtime?.data.bounds).not.toEqual(buildTestCity().bounds);
        expect(runtime!.data.bounds.minX).toBeGreaterThan(buildTestCity().bounds.minX);
        expect(runtime!.data.bounds.maxX).toBeLessThan(buildTestCity().bounds.maxX);
        expect(picker).not.toHaveBeenCalled();
      });
    });
  });

  describe("with the default picker", () => {
    it("picks in a helper thread", HELPER, async () => {
      const { log } = silentLogger();
      const store = new CityStore(SHIPPED_CITIES, log);
      const picked = await store.events("london", TEST_DAY);
      expect(pickCityEvents).not.toHaveBeenCalled();
      const city = JSON.parse((await store.load("london"))!.json) as CityData;
      const direct = vi.mocked(pickCityEvents)(city, TEST_DAY);
      expect(direct.length).toBeGreaterThan(0);
      expect(picked).toEqual({ day: TEST_DAY, events: direct });
    });

    describe("when closed during a pick", () => {
      it("has no events", HELPER, async () => {
        const { log } = silentLogger();
        const store = new CityStore(SHIPPED_CITIES, log);
        const picking = store.events("london", TEST_DAY);
        await store.load("london");
        store.close();
        expect(await picking).toBeNull();
      });
    });
  });
});
