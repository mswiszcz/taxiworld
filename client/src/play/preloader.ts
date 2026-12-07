import {
  SCHOOL_LEVEL_ID,
  type CityEventsResponse,
  type CityId,
  type LevelId,
} from "@taxiworld/shared";
import { cityHashOf, fetchCityEvents } from "../app/api.ts";
import { loadFacadeTiles } from "../render/facadeAtlas.ts";
import { scheduleKtx2Release } from "../render/ktx2.ts";
import { loadLibrary } from "../render/models/library.ts";
import { deviceTraits, selectQuality } from "../render/quality.ts";
import { cities } from "./cityCache.ts";
import { cachedCityAssets, cachedVehicleAtlas, probeMaxTextureSize } from "./levelScene.ts";
import { loadBakedCityPack } from "./packCache.ts";

const EVENTS_TTL_MS = 60_000;
const eventsCache = new Map<string, { at: number; promise: Promise<CityEventsResponse> }>();

/**
 * Fetches daily city events with short-lived deduplication so garage preloading
 * feeds directly into Match.start() without an extra round-trip.
 */
export function loadDayEvents(city: CityId, day?: string): Promise<CityEventsResponse> {
  const key = `${city}:${day ?? ""}`;
  const now = Date.now();
  const cached = eventsCache.get(key);
  if (cached && now - cached.at < EVENTS_TTL_MS) return cached.promise;
  const promise = fetchCityEvents(city, day).catch((error: unknown) => {
    if (eventsCache.get(key)?.promise === promise) eventsCache.delete(key);
    throw error;
  });
  eventsCache.set(key, { at: now, promise });
  return promise;
}

/**
 * Silently warms city JSON, pre-baked binary pack, daily events, KTX2 textures,
 * models, and facade tiles in the background while the player is idle in the Garage or lobby.
 */
export function prefetchLevel(level: LevelId): void {
  const dressed = level !== SCHOOL_LEVEL_ID;
  const quality = selectQuality(deviceTraits());
  const maxTextureSize = probeMaxTextureSize() ?? Infinity;
  const knownHash = cityHashOf(level);
  if (knownHash) void loadBakedCityPack(level, quality.name, knownHash);

  void cities
    .load(level)
    .then(() => loadBakedCityPack(level, quality.name, cityHashOf(level)))
    .catch(() => undefined);

  if (level !== SCHOOL_LEVEL_ID) {
    void loadDayEvents(level).catch(() => undefined);
  }

  void Promise.all([
    cachedCityAssets(quality, maxTextureSize, dressed),
    loadLibrary(quality.propAtlas),
    loadFacadeTiles(quality.facadeTile),
    cachedVehicleAtlas(quality),
  ])
    .then(() => scheduleKtx2Release())
    .catch(() => undefined);
}
