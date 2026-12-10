import {
  SCHOOL_LEVEL_ID,
  applyDistrict,
  decodeHeights,
  districtVisualCity,
  isDistrict,
  levelDataId,
  packLevelId,
  type CityEventsResponse,
  type CarId,
  type CityId,
  type LevelId,
} from "@taxiworld/shared";
import { cityHashOf, fetchCityEvents } from "../app/api.ts";
import { CITY_QUALITY } from "../render/cityQuality.ts";
import { cachedFacadeAtlas, loadFacadeTiles } from "../render/facadeAtlas.ts";
import { scheduleKtx2Release } from "../render/ktx2.ts";
import { loadPackAtlas } from "../render/packAtlas.ts";
import { LONDON_LANDMARKS, planLandmarks } from "../render/landmarks.ts";
import { warmLandmarkGeometries } from "../render/landmarkView.ts";
import { loadLibrary } from "../render/models/library.ts";
import { warmFigureGeometries } from "../render/models/people.ts";
import { warmTrafficGeometries } from "../render/models/traffic.ts";
import { deviceTraits, selectQuality } from "../render/quality.ts";
import { createWaterLevel, meshHeight } from "../render/terrainGeometry.ts";
import { cities } from "./cityCache.ts";
import {
  cachedCityAssets,
  cachedCoinSites,
  cachedCollisionWorld,
  cachedVehicleAtlas,
  prepareStandbyLevelScene,
  probeMaxTextureSize,
} from "./levelScene.ts";
import { loadBakedCityPack } from "./packCache.ts";
import type { PersonaKit } from "../render/persona/kit.ts";

const EVENTS_TTL_MS = 60_000;
const eventsCache = new Map<string, { at: number; promise: Promise<CityEventsResponse> }>();

function whenIdle(task: () => void, timeout = 500): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(task, { timeout });
  else setTimeout(task, 50);
}

/**
 * Fetches daily city events with short-lived deduplication so garage preloading
 * feeds directly into Match.start() without an extra round-trip.
 */
export function loadDayEvents(city: CityId, day?: string): Promise<CityEventsResponse> {
  if (isDistrict(city) && day) return Promise.resolve({ day, events: [] });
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
 * Silently warms city JSON, pre-baked binary pack, daily events, CollisionWorld,
 * KTX2 textures, models, baked geometries, and a standby LevelScene while idle in Garage/lobby.
 */
export function prefetchLevel(level: LevelId, kit?: PersonaKit, car?: CarId): void {
  const dressed = level !== SCHOOL_LEVEL_ID;
  const quality = selectQuality(deviceTraits());
  const maxTextureSize = probeMaxTextureSize() ?? Infinity;
  const dataId = levelDataId(level);
  const packId = packLevelId(level);
  const district =
    level !== SCHOOL_LEVEL_ID && isDistrict(level) && packId === level ? level : undefined;
  const knownHash = cityHashOf(dataId);
  const initialPack = loadBakedCityPack(packId, quality.name, knownHash);
  const eventsPromise =
    level === SCHOOL_LEVEL_ID
      ? Promise.resolve(undefined)
      : loadDayEvents(level).catch(() => undefined);

  const cityAndPack = Promise.all([cities.load(dataId), eventsPromise])
    .then(async ([base, day]) => {
      const districtBase = level === SCHOOL_LEVEL_ID ? base : applyDistrict(base, level);
      const visualBase = district ? districtVisualCity(base, district) : base;
      const { city, world } = cachedCollisionWorld(districtBase, day?.events ?? []);
      const resolvedHash = cityHashOf(dataId);
      const pack = await initialPack.then((early) =>
        early && (!resolvedHash || early.cityHash === resolvedHash)
          ? early
          : loadBakedCityPack(packId, quality.name, resolvedHash),
      );
      return { city, world, pack, day, visualBase };
    })
    .catch(() => undefined);

  const assetsPromise = cachedCityAssets(quality, maxTextureSize, dressed, district);
  const libraryPromise = loadLibrary(quality, car ? [car] : undefined, {
    traffic: level !== SCHOOL_LEVEL_ID,
  }).then(() => {
    warmFigureGeometries();
    warmTrafficGeometries();
  });
  const facadeTilesPromise = loadFacadeTiles(quality.facadeTile).then(() => {
    cachedFacadeAtlas(quality.facadeTile, quality.anisotropy, maxTextureSize);
  });
  const vehicleAtlasPromise = cachedVehicleAtlas(quality);
  const packVehicleAtlasPromise = loadPackAtlas("vehicles", quality);

  void Promise.all([
    cityAndPack,
    assetsPromise,
    libraryPromise,
    facadeTilesPromise,
    vehicleAtlasPromise,
    packVehicleAtlasPromise,
  ])
    .then(([cityInfo, assets, , , vehicleAtlas, packVehicleAtlas]) => {
      scheduleKtx2Release();
      if (!cityInfo) return;
      const { city, world, pack, day, visualBase } = cityInfo;
      if (kit && day && level !== SCHOOL_LEVEL_ID) {
        whenIdle(() => {
          cachedCoinSites(city, world);
          prepareStandbyLevelScene(
            level,
            day.day,
            {
              city,
              visualCity: visualBase,
              world,
              events: day.events,
              assets,
              vehicleAtlas,
              packVehicleAtlas,
              quality,
              dressed,
              pack,
              timings: {
                cityMs: 0,
                packMs: 0,
                dayEventsMs: 0,
                assetsMs: 0,
                libraryMs: 0,
                collisionWorldMs: 0,
                loadLevelMs: 0,
                usedPack: Boolean(pack),
              },
            },
            kit,
          );
        }, 300);
        return;
      }
      whenIdle(() => {
        const heights = decodeHeights(city.terrain.heights);
        const grid = city.terrain;
        const waterLevel = createWaterLevel(grid, heights, city.areas, grid.waterLevel);
        const surface = {
          waterfront: world.waterfront,
          surfaceHeight: (x: number, y: number) => meshHeight(grid, heights, x, y),
          terrainHeight: (x: number, y: number) => world.terrainHeight(x, y),
          deckHeight: (x: number, y: number) => world.groundHeight(x, y),
          waterLevel,
        };
        const plan = pack
          ? pack.plan
          : planLandmarks(visualBase, LONDON_LANDMARKS, surface.surfaceHeight);
        warmLandmarkGeometries(
          visualBase,
          plan,
          assets.models,
          surface,
          CITY_QUALITY[quality.name].detail.roofDetail,
        );
      });
    })
    .catch(() => undefined);
}
