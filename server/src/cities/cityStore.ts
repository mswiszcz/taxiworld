import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  applyDistrict,
  cityPackFilename,
  isDistrict,
  levelDataId,
  packLevelId,
  passportPage,
  type CityData,
  type CityEvent,
  type CityEventsResponse,
  type CityId,
  type CityPackQuality,
  type DataLevelId,
  type LevelId,
  type PackLevelId,
} from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import { createCityRuntime, type CityRuntime } from "../game/simulation.ts";
import { pickInHelper } from "./eventsHelper.ts";

const DAYS_PER_CITY = 2;

export interface LoadedCity {
  json: string;
  etag: string;
}

export interface LoadedCityPack {
  br?: Buffer;
  gz?: Buffer;
  etag: string;
  hash: string;
}

export type PickEvents = (id: CityId, day: string, signal: AbortSignal) => Promise<CityEvent[]>;

class DayCache<T> {
  private readonly cities = new Map<CityId, Map<string, Promise<T | null>>>();

  get(id: CityId, day: string, build: () => Promise<T | null>): Promise<T | null> {
    let days = this.cities.get(id);
    if (!days) {
      days = new Map();
      this.cities.set(id, days);
    }
    const value = memoised(days, day, build);
    while (days.size > DAYS_PER_CITY) {
      const oldest = [...days.keys()].filter((key) => key !== day).sort()[0]!;
      days.delete(oldest);
    }
    return value;
  }
}

export class CityStore {
  private readonly loaded = new Map<DataLevelId, Promise<LoadedCity | null>>();
  private readonly packs = new Map<string, Promise<LoadedCityPack | null>>();
  private readonly picks = new DayCache<CityEvent[]>();
  private readonly runtimes = new DayCache<CityRuntime>();
  private readonly closing = new AbortController();

  constructor(
    private readonly directory: string,
    private readonly log: Pick<FastifyBaseLogger, "warn">,
    private readonly pick: PickEvents = (id, day, signal) =>
      pickInHelper({ directory, id, day }, { signal }),
  ) {}

  load(id: LevelId): Promise<LoadedCity | null> {
    const dataId = levelDataId(id);
    return memoised(this.loaded, dataId, () => this.read(dataId));
  }

  pack(id: LevelId, quality: CityPackQuality): Promise<LoadedCityPack | null> {
    const packId = packLevelId(id);
    return memoised(this.packs, `${packId}:${quality}`, () => this.readPack(packId, quality));
  }

  async events(id: CityId, day: string): Promise<CityEventsResponse | null> {
    const events = await this.dayEvents(id, day);
    return events && { day, events };
  }

  runtime(id: CityId, day: string, given?: CityEvent[]): Promise<CityRuntime | null> {
    return this.runtimes.get(id, day, async () => {
      const [city, events] = await Promise.all([this.load(id), given ?? this.dayEvents(id, day)]);
      return city && events && this.build(id, city, events);
    });
  }

  async page(id: CityId, day: string): Promise<string[] | null> {
    const runtime = await this.runtime(id, day);
    return runtime && passportPage(runtime.data.landmarks, runtime.dropoffs);
  }

  close(): void {
    this.closing.abort();
  }

  private dayEvents(id: CityId, day: string): Promise<CityEvent[] | null> {
    return this.picks.get(id, day, async () => {
      const city = await this.load(id);
      if (!city) return null;
      if (isDistrict(id)) return [];
      try {
        return await this.pick(id, day, this.closing.signal);
      } catch (error) {
        this.log.warn({ err: error, city: id, day }, "city events unavailable");
        return null;
      }
    });
  }

  private build(id: CityId, city: LoadedCity, events: CityEvent[]): CityRuntime | null {
    try {
      const base = JSON.parse(city.json) as CityData;
      const data = applyDistrict(base, id);
      return createCityRuntime(id, data, events);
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
      const hash = createHash("sha256").update(json).digest("base64url").slice(0, 22);
      return {
        json,
        etag: `"${hash}"`,
      };
    } catch (error) {
      this.log.warn({ err: error, path }, "city data unavailable");
      return null;
    }
  }

  private async readPack(
    id: PackLevelId,
    quality: CityPackQuality,
  ): Promise<LoadedCityPack | null> {
    const city = await this.load(levelDataId(id));
    if (!city) return null;
    const hash = city.etag.replaceAll('"', "");
    const base = join(this.directory, ".baked", cityPackFilename(id, hash, quality));
    const [br, gz] = await Promise.all([
      readFile(`${base}.br`).catch(() => undefined),
      readFile(`${base}.gz`).catch(() => undefined),
    ]);
    if (!br && !gz) {
      this.log.warn({ city: id, quality, base }, "baked city pack missing; run npm run citybake");
      return null;
    }
    return {
      ...(br && { br }),
      ...(gz && { gz }),
      hash,
      etag: `"${hash}-${quality}"`,
    };
  }
}

function memoised<K, T>(
  cache: Map<K, Promise<T | null>>,
  key: K,
  build: () => Promise<T | null>,
): Promise<T | null> {
  const cached = cache.get(key);
  if (cached) return cached;
  const loading = build();
  cache.set(key, loading);
  void loading.then((value) => {
    if (!value && cache.get(key) === loading) cache.delete(key);
  });
  return loading;
}
