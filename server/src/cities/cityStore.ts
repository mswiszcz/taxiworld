import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { CityData, CityId } from "@taxiworld/shared";
import type { FastifyBaseLogger } from "fastify";
import { createCityRuntime, type CityRuntime } from "../game/simulation.ts";

export interface LoadedCity {
  json: string;
  etag: string;
  runtime: CityRuntime;
}

export class CityStore {
  private readonly loaded = new Map<CityId, Promise<LoadedCity | null>>();

  constructor(
    private readonly directory: string,
    private readonly log: FastifyBaseLogger,
  ) {}

  load(id: CityId): Promise<LoadedCity | null> {
    const cached = this.loaded.get(id);
    if (cached) return cached;
    const loading = this.read(id);
    this.loaded.set(id, loading);
    void loading.then((city) => {
      if (!city) this.loaded.delete(id);
    });
    return loading;
  }

  private async read(id: CityId): Promise<LoadedCity | null> {
    const path = join(this.directory, `${id}.json`);
    try {
      const json = await readFile(path, "utf8");
      return {
        json,
        etag: `"${createHash("sha256").update(json).digest("base64url").slice(0, 22)}"`,
        runtime: createCityRuntime(id, JSON.parse(json) as CityData),
      };
    } catch (error) {
      this.log.warn({ err: error, path }, "city data unavailable");
      return null;
    }
  }
}
