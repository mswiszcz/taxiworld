import { levelDataId, type CityData, type DataLevelId, type LevelId } from "@taxiworld/shared";
import { fetchCity } from "../app/api.ts";

const KEPT_CITIES = 2;

export class CityCache {
  private readonly requests = new Map<DataLevelId, Promise<CityData>>();

  constructor(
    private readonly fetch: (level: LevelId) => Promise<CityData>,
    private readonly limit: number,
  ) {}

  load(city: LevelId): Promise<CityData> {
    const dataId = levelDataId(city);
    const cached = this.requests.get(dataId);
    if (cached) {
      this.requests.delete(dataId);
      this.requests.set(dataId, cached);
      return cached;
    }
    const request = this.fetch(dataId).catch((error: unknown) => {
      if (this.requests.get(dataId) === request) this.requests.delete(dataId);
      throw error;
    });
    this.requests.set(dataId, request);
    for (const oldest of this.requests.keys()) {
      if (this.requests.size <= this.limit) break;
      this.requests.delete(oldest);
    }
    return request;
  }
}

export const cities = new CityCache(fetchCity, KEPT_CITIES);
