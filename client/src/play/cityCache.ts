import type { CityData, LevelId } from "@taxiworld/shared";
import { fetchCity } from "../app/api.ts";

const KEPT_CITIES = 2;

export class CityCache {
  private readonly requests = new Map<LevelId, Promise<CityData>>();

  constructor(
    private readonly fetch: (level: LevelId) => Promise<CityData>,
    private readonly limit: number,
  ) {}

  load(city: LevelId): Promise<CityData> {
    const cached = this.requests.get(city);
    if (cached) {
      this.requests.delete(city);
      this.requests.set(city, cached);
      return cached;
    }
    const request = this.fetch(city).catch((error: unknown) => {
      if (this.requests.get(city) === request) this.requests.delete(city);
      throw error;
    });
    this.requests.set(city, request);
    for (const oldest of this.requests.keys()) {
      if (this.requests.size <= this.limit) break;
      this.requests.delete(oldest);
    }
    return request;
  }
}

export const cities = new CityCache(fetchCity, KEPT_CITIES);
