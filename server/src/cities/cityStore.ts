import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { passportPage, type CityData, type CityId, type LevelId } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import { createCityRuntime, type CityRuntime } from "../game/simulation.ts";

export interface LoadedCity {
  json: string;
  etag: string;
}

export class CityStore {
  private readonly loaded = new Map<LevelId, Promise<LoadedCity | null>>();
  private readonly runtimes = new Map<CityId, Promise<CityRuntime | null>>();

  constructor(
    private readonly directory: string,
    private readonly log: Pick<FastifyBaseLogger, "warn">,
  ) {}

  load(id: LevelId): Promise<LoadedCity | null> {
    return memoised(this.loaded, id, () => this.read(id));
  }

  runtime(id: CityId): Promise<CityRuntime | null> {
    return memoised(this.runtimes, id, async () => {
      const city = await this.load(id);
      return city && this.build(id, city);
    });
  }

  async page(id: CityId): Promise<string[] | null> {
    const runtime = await this.runtime(id);
    return runtime && passportPage(runtime.data.landmarks, runtime.dropoffs);
  }

  private build(id: CityId, city: LoadedCity): CityRuntime | null {
    try {
      return createCityRuntime(id, JSON.parse(city.json) as CityData);
    } catch (error) {
      this.log.warn({ err: error, city: id }, "city runtime unavailable");
      return null;
    }
  }

  private async read(id: LevelId): Promise<LoadedCity | null> {
    const path = join(this.directory, `${id}.json`);
    try {
      const json = await readFile(path, "utf8");
      const data = JSON.parse(json) as CityData;
      if (!Array.isArray(data.adSlots)) throw new Error(`${id} has no adSlots array`);
      return {
        json,
        etag: `"${createHash("sha256").update(json).digest("base64url").slice(0, 22)}"`,
      };
    } catch (error) {
      this.log.warn({ err: error, path }, "city data unavailable");
      return null;
    }
  }
}

function memoised<K, T>(
  cache: Map<K, Promise<T | null>>,
  id: K,
  build: () => Promise<T | null>,
): Promise<T | null> {
  const cached = cache.get(id);
  if (cached) return cached;
  const loading = build();
  cache.set(id, loading);
  void loading.then((value) => {
    if (!value) cache.delete(id);
  });
  return loading;
}
