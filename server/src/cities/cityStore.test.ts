import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { buildTestCity } from "../test/fixtures.ts";
import { CityStore } from "./cityStore.ts";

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
  return { log: { warn } as unknown as FastifyBaseLogger, warn };
}

describe("CityStore", () => {
  describe("when the city file has ad slots", () => {
    it("loads the city with a strong etag", async () => {
      const { log } = silentLogger();
      const city = await new CityStore(await directoryWithCity(buildTestCity()), log).load(
        "london",
      );
      expect(city?.etag).toMatch(/^"[0-9a-f]{40}"$/);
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

    it("logs the failed load", async () => {
      const { log, warn } = silentLogger();
      await new CityStore(await directoryWithCity(cityWithoutAdSlots()), log).load("london");
      expect(warn).toHaveBeenCalledWith(expect.anything(), "city data unavailable");
    });
  });
});
