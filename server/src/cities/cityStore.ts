import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  passportPage,
  type CityData,
  type CityEvent,
  type CityEventsResponse,
  type CityId,
  type LevelId,
} from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import { createCityRuntime, type CityRuntime } from "../game/simulation.ts";
import { pickInHelper } from "./eventsHelper.ts";

const DAYS_PER_CITY = 2;

export interface LoadedCity {
  json: string;
  etag: string;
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
  private readonly loaded = new Map<LevelId, Promise<LoadedCity | null>>();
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
    return memoised(this.loaded, id, () => this.read(id));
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
      return createCityRuntime(id, JSON.parse(city.json) as CityData, events);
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
