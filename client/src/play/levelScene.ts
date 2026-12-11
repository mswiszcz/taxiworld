import { Group, Vector3, type Object3D, type Texture } from "three";
import {
  CollisionWorld,
  DEFAULT_CITY_MOOD,
  PUBLIC_MOOD_ROTATION,
  applyCityEvents,
  applyDistrict,
  coinSites,
  districtVisualCity,
  isDistrict,
  levelDataId,
  packLevelId,
  withFlatBridgesDemoted,
  type CityData,
  type CityEvent,
  type CityEventsResponse,
  SCHOOL_LEVEL_ID,
  type CarId,
  type CityMood,
  type DistrictId,
  type LevelId,
} from "@taxiworld/shared";
import { cityHashOf } from "../app/api.ts";
import { loadView } from "../game/cameraView.ts";
import { CameraDirector } from "../render/cameraDirector.ts";
import type { BakedCityPack } from "../render/cityPack.ts";
import { CityView, loadCityAssets, type CityAssets } from "../render/cityView.ts";
import { loadFacadeTiles } from "../render/facadeAtlas.ts";
import { faunaBudget } from "../render/fauna/budget.ts";
import { scheduleKtx2Release } from "../render/ktx2.ts";
import { loadLibrary } from "../render/models/library.ts";
import { PassTimer } from "../render/passTimer.ts";
import { deviceTraits, selectQuality, type QualityProfile } from "../render/quality.ts";
import { blendMoodVisual } from "../render/moods.ts";
import type { PersonaKit } from "../render/persona/kit.ts";
import { Stage } from "../render/stage.ts";
import { loadPackAtlas } from "../render/packAtlas.ts";
import { loadVehicleAtlas } from "../render/vehicleAtlas.ts";
import { CabEffects } from "../render/vfx/cabEffects.ts";
import { StreetParticles } from "../render/vfx/streetParticles.ts";
import { ComicWords } from "../render/vfx/comicWords.ts";
import { waterSurface } from "../render/waterSurface.ts";
import { WorldView } from "../render/worldView.ts";
import type { DevCabPose } from "../dev/positionInfo.ts";
import type {
  DevDirectorController,
  DevFrameHistoryInfo,
  DevPowerController,
  DevSceneHandle,
} from "../dev/devBridge.ts";
import type { LoadingScreen } from "../ui/loadingScreen.ts";
import { cities } from "./cityCache.ts";
import { loadBakedCityPack } from "./packCache.ts";

const LOAD_START = 0.06;
const LOAD_BUILD = 0.9;
const WORLD_CACHE_LIMIT = 2;

let probedMaxTextureSize: number | undefined;
let maxTextureSizeProbed = false;
const cityAssetCache = new Map<string, Promise<CityAssets>>();
const vehicleAtlasCache = new Map<string, Promise<Texture>>();
const collisionWorldCache: {
  base: CityData;
  eventsKey: string;
  city: CityData;
  world: CollisionWorld;
}[] = [];
const coinSitesCache: {
  city: CityData;
  world: CollisionWorld;
  sites: ReturnType<typeof coinSites>;
}[] = [];
let latestLoadTimings: Record<string, number | boolean> | undefined;

function eventsSignature(events: readonly CityEvent[]): string {
  return events.map((event) => `${event.kind}:${event.street}:${event.path.length}`).join("|");
}

export function cachedCoinSites(
  city: CityData,
  world: CollisionWorld,
): ReturnType<typeof coinSites> {
  const hitIndex = coinSitesCache.findIndex(
    (entry) => entry.city === city && entry.world === world,
  );
  if (hitIndex >= 0) {
    const [hit] = coinSitesCache.splice(hitIndex, 1);
    coinSitesCache.push(hit!);
    return hit!.sites;
  }
  const sites = coinSites(city, world);
  coinSitesCache.push({ city, world, sites });
  while (coinSitesCache.length > WORLD_CACHE_LIMIT) coinSitesCache.shift();
  return sites;
}

export function cachedCollisionWorld(
  base: CityData,
  events: readonly CityEvent[],
): { city: CityData; world: CollisionWorld } {
  const key = eventsSignature(events);
  const hitIndex = collisionWorldCache.findIndex(
    (entry) => entry.base === base && entry.eventsKey === key,
  );
  if (hitIndex >= 0) {
    const [hit] = collisionWorldCache.splice(hitIndex, 1);
    hit!.world.resetBroken();
    collisionWorldCache.push(hit!);
    return { city: hit!.city, world: hit!.world };
  }
  const city = applyCityEvents(withFlatBridgesDemoted(base), events);
  const world = new CollisionWorld(city);
  world.insideBuilding(0, 0);
  cachedCoinSites(city, world);
  collisionWorldCache.push({ base, eventsKey: key, city, world });
  while (collisionWorldCache.length > WORLD_CACHE_LIMIT) collisionWorldCache.shift();
  return { city, world };
}

export function recordLoadTimings(timings: Record<string, number | boolean>): void {
  latestLoadTimings = timings;
  if (import.meta.env.DEV) console.info("[taxiworld:load]", timings);
}

export interface LoadedLevel {
  city: CityData;
  visualCity?: CityData;
  world: CollisionWorld;
  events: readonly CityEvent[];
  assets: CityAssets;
  vehicleAtlas: Texture;
  packVehicleAtlas: Texture;
  quality: QualityProfile;
  dressed: boolean;
  pack: BakedCityPack | undefined;
  timings: Record<string, number | boolean>;
}

export function cachedCityAssets(
  quality: QualityProfile,
  maxTextureSize: number,
  dressed: boolean,
  district?: DistrictId,
): Promise<CityAssets> {
  const fullKey = `${quality.name}:${maxTextureSize}:full`;
  const existingFull = cityAssetCache.get(fullKey);
  if (existingFull) return existingFull;

  const key = `${quality.name}:${maxTextureSize}:${dressed ? (district ?? "full") : "school"}`;
  let pending = cityAssetCache.get(key);
  if (!pending) {
    pending = loadCityAssets(quality, maxTextureSize, { dressed, district }).catch(
      (error: unknown) => {
        if (cityAssetCache.get(key) === pending) cityAssetCache.delete(key);
        throw error;
      },
    );
    cityAssetCache.set(key, pending);
  }
  return pending;
}

export function cachedVehicleAtlas(quality: QualityProfile): Promise<Texture> {
  const key = `${quality.vehicleAtlas}:${quality.anisotropy}`;
  let pending = vehicleAtlasCache.get(key);
  if (!pending) {
    pending = loadVehicleAtlas(quality).catch((error: unknown) => {
      if (vehicleAtlasCache.get(key) === pending) vehicleAtlasCache.delete(key);
      throw error;
    });
    vehicleAtlasCache.set(key, pending);
  }
  return pending;
}

export async function loadLevel(
  level: LevelId,
  loading: LoadingScreen,
  place: string,
  dayEvents?: Promise<CityEventsResponse>,
  car?: CarId,
  options: { traffic?: boolean } = {},
): Promise<LoadedLevel> {
  const t0 = performance.now();
  const dressed = level !== SCHOOL_LEVEL_ID;
  const tasks = dayEvents ? 5 : 4;
  let ready = 0;
  const track = <T>(task: Promise<T>, status: string): Promise<T> =>
    task.then((value) => {
      ready += 1;
      loading.progress(LOAD_START + (LOAD_BUILD - LOAD_START) * (ready / tasks), status);
      return value;
    });
  const timeTask = <T>(task: Promise<T>): Promise<{ value: T; ms: number }> => {
    const start = performance.now();
    return task.then((value) => ({ value, ms: Math.round(performance.now() - start) }));
  };
  const quality = selectQuality(deviceTraits());
  const maxTextureSize = probeMaxTextureSize() ?? Infinity;
  const dataId = levelDataId(level);
  const packId = packLevelId(level);
  const district =
    level !== SCHOOL_LEVEL_ID && isDistrict(level) && packId === level ? level : undefined;
  const knownHash = cityHashOf(dataId);
  const initialPack = loadBakedCityPack(packId, quality.name, knownHash);
  loading.progress(LOAD_START, `Fetching the map of ${place}…`);
  try {
    const cityPromise = track(cities.load(dataId), `Map of ${place} unfolded`);
    const packPromise = track(
      cityPromise.then(async () => {
        const resolvedHash = cityHashOf(dataId);
        const early = await initialPack;
        if (early && (!resolvedHash || early.cityHash === resolvedHash)) return early;
        return loadBakedCityPack(packId, quality.name, resolvedHash);
      }),
      "Streets packed",
    );
    const [cityTimed, packTimed, dayTimed, assetsTimed, libraryTimed] = await Promise.all([
      timeTask(cityPromise),
      timeTask(packPromise),
      dayEvents
        ? timeTask(track(dayEvents, "Streets checked for the day"))
        : Promise.resolve(undefined),
      timeTask(
        track(cachedCityAssets(quality, maxTextureSize, dressed, district), "Landmarks polished"),
      ),
      timeTask(
        track(
          Promise.all([
            loadLibrary(quality, car ? [car] : undefined, { traffic: options.traffic ?? true }),
            loadFacadeTiles(quality.facadeTile),
            cachedVehicleAtlas(quality),
            loadPackAtlas("vehicles", quality),
          ]),
          "Cabs washed and waxed",
        ),
      ),
    ]);
    const rawBase = cityTimed.value;
    const base = level === SCHOOL_LEVEL_ID ? rawBase : applyDistrict(rawBase, level);
    const visualBase = district ? districtVisualCity(rawBase, district) : rawBase;
    const pack = packTimed.value;
    const day = dayTimed?.value;
    const assets = assetsTimed.value;
    const [, , vehicleAtlas, packVehicleAtlas] = libraryTimed.value;
    if (!pack) {
      if (import.meta.env.DEV) {
        console.warn(
          `[load] No baked city pack for "${level}/${quality.name}"; falling back to procedural build`,
        );
      }
      loading.progress(LOAD_BUILD, "Building the streets…");
      await nextPaint();
    }
    const events = day?.events ?? [];
    const cwStart = performance.now();
    const { city, world } = cachedCollisionWorld(base, events);
    const collisionWorldMs = Math.round(performance.now() - cwStart);
    const timings: Record<string, number | boolean> = {
      cityMs: cityTimed.ms,
      packMs: packTimed.ms,
      dayEventsMs: dayTimed?.ms ?? 0,
      assetsMs: assetsTimed.ms,
      libraryMs: libraryTimed.ms,
      collisionWorldMs,
      loadLevelMs: Math.round(performance.now() - t0),
      usedPack: Boolean(pack),
    };
    return {
      city,
      visualCity: visualBase,
      world,
      events,
      assets,
      vehicleAtlas,
      packVehicleAtlas,
      quality,
      dressed,
      pack,
      timings,
    };
  } finally {
    scheduleKtx2Release();
  }
}

export interface StandbyLevelScene {
  level: LoadedLevel;
  scene: LevelScene;
  warmed: Promise<{ compileMs: number; firstRenderMs: number }>;
}

let activeLevelScenes = 0;
let standby:
  | (StandbyLevelScene & {
      levelId: LevelId;
      day: string;
      qualityName: QualityProfile["name"];
    })
  | undefined;

export function clearStandbyLevelScene(): void {
  if (!standby) return;
  const stale = standby;
  standby = undefined;
  stale.scene.dispose();
}

export function hasStandbyLevelScene(levelId: LevelId): boolean {
  return standby?.levelId === levelId;
}

export function takeStandbyLevelScene(
  levelId: LevelId,
  day: string,
): StandbyLevelScene | undefined {
  if (!standby) return undefined;
  if (
    standby.levelId !== levelId ||
    standby.day !== day ||
    standby.qualityName !== selectQuality(deviceTraits()).name
  ) {
    return undefined;
  }
  const hit = standby;
  standby = undefined;
  hit.scene.activate();
  return { level: hit.level, scene: hit.scene, warmed: hit.warmed };
}

/**
 * Pre-builds and pre-warms a real standby LevelScene (including BatchedMesh/InstancedMesh
 * shaders and first offscreen render) while idle in the Garage, when no match is active.
 */
export function prepareStandbyLevelScene(
  levelId: LevelId,
  day: string,
  loaded: LoadedLevel,
  kit: PersonaKit,
): void {
  if (typeof document === "undefined" || activeLevelScenes > 0) return;
  if (
    standby &&
    standby.levelId === levelId &&
    standby.day === day &&
    standby.qualityName === loaded.quality.name
  ) {
    return;
  }
  clearStandbyLevelScene();
  try {
    const scene = new LevelScene(loaded, loaded.world, kit, { standby: true });
    const warmed = scene.warm().catch(() => ({ compileMs: 0, firstRenderMs: 0 }));
    standby = {
      levelId,
      day,
      qualityName: loaded.quality.name,
      level: loaded,
      scene,
      warmed,
    };
  } catch {
    clearStandbyLevelScene();
  }
}

export class LevelScene {
  readonly canvas: HTMLCanvasElement;
  readonly stage: Stage;
  readonly cityView: CityView;
  readonly camera: CameraDirector;
  readonly worldView: WorldView;
  readonly effects: CabEffects;
  readonly streetParticles: StreetParticles;
  readonly waterSurface: (x: number, y: number) => number;
  readonly words: ComicWords;
  readonly dynamic = new Group();
  readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  readonly timings: {
    stageMs: number;
    skyMs: number;
    cityViewMs: number;
    worldViewMs: number;
    effectsMs: number;
  };
  private readonly city: CityData;
  private readonly passTimer?: PassTimer;
  private devUnregister: (() => void) | undefined;
  private devRegistered = false;
  private countedActive = false;
  private disposed = false;
  private currentMood: CityMood = DEFAULT_CITY_MOOD;
  private currentRushBlend = 0;
  private currentWetness = 0;
  devCab?: () => DevCabPose | undefined;
  devPowers?: DevPowerController;
  onDevMoodChange?: (mood: CityMood, rushBlend: number) => void;
  devFrozen = false;
  devStepFrames = 0;
  devCameraDetached = false;
  devCameraOwnsInput = false;
  devNavHidden = false;
  devCameraUpdate?: (realDt: number) => void;
  onDevStartGame?: () => void;
  canDevStartShift?: () => boolean;
  onDevFreezeChange?: (frozen: boolean) => void;
  onDevStepFrame?: (delta: number) => boolean;
  onDevSeekFrame?: (index: number) => boolean;
  devFrameHistory?: () => DevFrameHistoryInfo | undefined;
  readonly devNavObjects: Object3D[] = [];
  private readonly devSavedNavVis = new Map<Object3D, boolean>();
  private devNotify: (() => void) | undefined;
  private readonly devShadowScratch = new Vector3();

  constructor(
    {
      city,
      visualCity,
      events,
      assets,
      vehicleAtlas,
      packVehicleAtlas,
      quality,
      dressed,
      pack,
    }: LoadedLevel,
    readonly world: CollisionWorld,
    kit: PersonaKit,
    options: { standby?: boolean } = {},
  ) {
    if (!options.standby) {
      clearStandbyLevelScene();
      this.countedActive = true;
      activeLevelScenes += 1;
    }
    const tStage = performance.now();
    this.city = city;
    this.stage = new Stage(undefined, quality);
    this.stage.setReducedMotion(this.reducedMotion);
    if (import.meta.env.DEV) {
      this.passTimer = PassTimer.create(this.stage.renderer);
      if (this.passTimer) this.stage.measurePasses(this.passTimer);
    }
    this.canvas = this.stage.canvas;
    const stageMs = Math.round(performance.now() - tStage);
    const tSky = performance.now();
    this.stage.setSky(assets.sky);
    const skyMs = Math.round(performance.now() - tSky);
    const tCity = performance.now();
    this.cityView = new CityView(
      city,
      world,
      assets,
      quality,
      this.stage.renderer.capabilities.maxTextureSize,
      events,
      dressed,
      { pack, ownsAssets: false, visualCity },
    );
    const cityViewMs = Math.round(performance.now() - tCity);
    this.camera = new CameraDirector(
      this.stage.camera,
      loadView(),
      this.cityView.surface.surfaceHeight,
      this.cityView.cameraObstacles,
    );
    this.waterSurface = waterSurface(city.areas, this.cityView.surface, city.terrain.waterLevel);
    const tWorld = performance.now();
    this.worldView = new WorldView(
      world,
      this.cityView.drawn,
      city.roads,
      faunaBudget(quality.name).leashRate,
      quality.fullCabBuilds,
      quality.trafficWheelRange,
      vehicleAtlas,
      packVehicleAtlas,
      kit,
      events,
      this.cityView.streetLife.grid,
      city.areas,
      this.cityView.streetLife.items,
      (index) => this.cityView.streetLife.isBroken(index),
      quality.crowd,
      this.reducedMotion,
    );
    const worldViewMs = Math.round(performance.now() - tWorld);
    const tEffects = performance.now();
    this.effects = new CabEffects(
      quality,
      this.worldView.particles,
      Math.random,
      this.reducedMotion,
      (x, y, z, out) => this.cityView.drawn.at(x, y, z, out),
    );
    this.streetParticles = new StreetParticles({
      city,
      items: this.cityView.streetLife.items,
      site: {
        insideBuilding: (x, y) => world.insideBuilding(x, y),
        isInWater: (x, y) => world.isInWater(x, y),
        groundHeight: (x, y) => this.cityView.drawn.height(x, y),
      },
      quality: quality.name,
      reducedMotion: this.reducedMotion,
    });
    this.worldView.onCheer = (id, x, y, z, distance) =>
      this.effects.pops.offer(id, x, y, z, distance);
    this.words = new ComicWords(this.reducedMotion);
    this.effects.director.measure(this.words.root, "words");
    this.stage.scene.add(
      this.cityView.root,
      this.worldView.root,
      this.streetParticles.root,
      this.dynamic,
    );
    this.stage.attachStaticShadow(
      this.cityView.staticShadow,
      () => this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene),
      (camera) => this.cityView.cull(camera),
    );
    this.cityView.staticShadow.applyToTree(this.worldView.root);
    const effectsMs = Math.round(performance.now() - tEffects);
    this.timings = { stageMs, skyMs, cityViewMs, worldViewMs, effectsMs };
    if (import.meta.env.DEV && !options.standby) {
      this.registerDevScene();
    }
    window.addEventListener("resize", this.onResize);
  }

  async warm(): Promise<{ compileMs: number; firstRenderMs: number }> {
    this.world.insideBuilding(0, 0);
    void this.words.prepare().then((textures) => {
      if (this.disposed) return;
      for (const texture of textures) this.stage.renderer.initTexture(texture);
    });
    if (this.disposed) return { compileMs: 0, firstRenderMs: 0 };
    const tCompile = performance.now();
    await this.stage.warm([]);
    const compileMs = Math.round(performance.now() - tCompile);
    if (this.disposed) return { compileMs, firstRenderMs: 0 };
    const tRender = performance.now();
    this.cityView.bakeStaticShadows(this.stage.renderer, this.stage.scene);
    this.stage.render();
    const firstRenderMs = Math.round(performance.now() - tRender);
    return { compileMs, firstRenderMs };
  }

  activate(): void {
    if (this.countedActive || this.disposed) return;
    this.countedActive = true;
    activeLevelScenes += 1;
    if (import.meta.env.DEV) this.registerDevScene();
  }

  expireEffects(): void {
    this.effects.expire();
    this.streetParticles.reset();
    this.worldView.particles.expire();
    this.words.expire();
  }

  get wetness(): number {
    return this.currentWetness;
  }

  setMood(mood: CityMood, rushBlend = 0): void {
    this.currentMood = mood;
    this.currentRushBlend = rushBlend;
    const visual = blendMoodVisual(mood, rushBlend);
    this.currentWetness = visual.wetness;
    this.stage.setMood(visual);
    this.cityView.setMood(visual);
    this.worldView.setMood(visual);
    this.effects.setMood(visual);
    this.streetParticles.setMood(visual);
  }

  applyDevCamera(realDt: number): boolean {
    if (!import.meta.env.DEV || !this.devCameraDetached) return false;
    this.camera.setDetached(true);
    this.devCameraUpdate?.(realDt);
    return true;
  }

  focusDevShadow(cabPosition?: Vector3): void {
    if (import.meta.env.DEV && this.devCameraDetached) {
      if (cabPosition && this.stage.camera.position.distanceToSquared(cabPosition) <= 65 * 65) {
        this.devShadowScratch.copy(cabPosition).lerp(this.stage.camera.position, 0.25);
        this.stage.focus(this.devShadowScratch, 12);
      } else {
        this.stage.focus(this.stage.camera.position, 28);
      }
      return;
    }
    if (cabPosition) this.stage.focus(cabPosition);
  }

  syncDevNavVisibility(): void {
    if (!import.meta.env.DEV) return;
    if (this.devNavHidden) {
      for (const obj of this.devNavObjects) {
        if (!this.devSavedNavVis.has(obj)) this.devSavedNavVis.set(obj, obj.visible);
        obj.visible = false;
      }
    } else if (this.devSavedNavVis.size > 0) {
      for (const [obj, visible] of this.devSavedNavVis) obj.visible = visible;
      this.devSavedNavVis.clear();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.countedActive) {
      this.countedActive = false;
      activeLevelScenes = Math.max(0, activeLevelScenes - 1);
    }
    window.removeEventListener("resize", this.onResize);
    this.devUnregister?.();
    this.devUnregister = undefined;
    this.devNotify = undefined;
    this.devCameraUpdate = undefined;
    this.stage.setTimeFrozen(false);
    this.stage.devLockQuality = false;
    this.stage.beforeRender = undefined;
    this.stage.afterRender = undefined;
    this.stage.onShadowBake = undefined;
    this.stage.onCull = undefined;
    this.stage.onDprChange = undefined;
    this.stage.onContextLost = undefined;
    this.stage.onContextRestored = undefined;
    this.worldView.onCabBatch = undefined;
    this.camera.dispose();
    this.effects.dispose();
    this.streetParticles.dispose();
    this.words.dispose();
    this.worldView.dispose();
    this.cityView.dispose();
    this.stage.dispose();
  }

  private readonly onResize = (): void => this.stage.resize();

  private registerDevScene(): void {
    if (!import.meta.env.DEV || this.disposed || this.devRegistered) return;
    this.devRegistered = true;
    exposeStats(this.stage, this.worldView, this.passTimer);
    if (import.meta.env.DEV) {
      void import("../dev/devBridge.ts").then(({ devBridge }) => {
        if (this.disposed) return;
        const owner = () => this;
        this.devNotify = () => devBridge.notifyStateChange();
        const director: DevDirectorController = {
          get frozen() {
            return owner().devFrozen;
          },
          get detached() {
            return owner().devCameraDetached;
          },
          get ownsInput() {
            return owner().devCameraOwnsInput;
          },
          get navHidden() {
            return owner().devNavHidden;
          },
          setFrozen: (on) => {
            if (this.devFrozen === on) return;
            this.devFrozen = on;
            this.devStepFrames = 0;
            this.stage.setTimeFrozen(on);
            this.onDevFreezeChange?.(on);
            this.devNotify?.();
          },
          stepFrame: (delta = 1) => {
            if (!this.devFrozen) {
              this.devFrozen = true;
              this.stage.setTimeFrozen(true);
              this.onDevFreezeChange?.(true);
            }
            const moved = this.onDevStepFrame
              ? this.onDevStepFrame(delta)
              : (() => {
                  if (delta <= 0) return false;
                  this.devStepFrames += Math.max(1, Math.round(delta));
                  return true;
                })();
            this.devNotify?.();
            return moved;
          },
          seekFrame: (index) => {
            if (!this.devFrozen) {
              this.devFrozen = true;
              this.stage.setTimeFrozen(true);
              this.onDevFreezeChange?.(true);
            }
            const moved = this.onDevSeekFrame?.(index) ?? false;
            this.devNotify?.();
            return moved;
          },
          frameHistory: () => this.devFrameHistory?.(),
          setDetached: (on) => {
            if (this.devCameraDetached === on) return;
            this.devCameraDetached = on;
            this.camera.setDetached(on);
            if (!on) this.devCameraOwnsInput = false;
            this.devNotify?.();
          },
          setOwnsInput: (on) => {
            const next = on && this.devCameraDetached;
            if (this.devCameraOwnsInput === next) return;
            this.devCameraOwnsInput = next;
            this.devNotify?.();
          },
          setNavHidden: (on) => {
            if (this.devNavHidden === on) return;
            this.devNavHidden = on;
            this.syncDevNavVisibility();
            this.devNotify?.();
          },
          setQualityLock: (on) => {
            this.stage.devLockQuality = on;
          },
          setCameraUpdater: (fn) => {
            this.devCameraUpdate = fn;
          },
          startGame: () => {
            this.devFrozen = false;
            this.devStepFrames = 0;
            this.stage.setTimeFrozen(false);
            this.onDevFreezeChange?.(false);
            this.onDevStartGame?.();
            this.devNotify?.();
          },
          canStartShift: () => this.canDevStartShift?.() ?? false,
        };
        const handle: DevSceneHandle = {
          kind: "level",
          canvas: this.canvas,
          renderer: this.stage.renderer,
          scene: this.stage.scene,
          camera: this.stage.camera,
          profile: this.stage.quality.name,
          city: this.city,
          surfaceHeight: (x, y) => this.cityView.surface.surfaceHeight(x, y),
          cab: () => this.devCab?.(),
          powers: () => this.devPowers,
          mood: () => ({
            get: () => ({ mood: this.currentMood, rushBlend: this.currentRushBlend }),
            set: (mood, rushBlend = this.currentRushBlend) => {
              this.setMood(mood, rushBlend);
              this.onDevMoodChange?.(mood, rushBlend);
            },
            next: () => {
              const index = PUBLIC_MOOD_ROTATION.indexOf(this.currentMood);
              const nextMood = PUBLIC_MOOD_ROTATION[(index + 1) % PUBLIC_MOOD_ROTATION.length]!;
              this.setMood(nextMood, this.currentRushBlend);
              this.onDevMoodChange?.(nextMood, this.currentRushBlend);
              return nextMood;
            },
          }),
          director: () => director,
          renderAtSize: (width, height, onFrame) => this.stage.renderAtSize(width, height, onFrame),
          passTimer: () => this.passTimer?.times,
          worldCounts: () => ({
            cabsDrawn: this.worldView.drawnCabs,
            peopleDrawn: this.worldView.drawnPeople,
            customerCues: this.worldView.drawnCustomerCues,
            particles: this.worldView.particles.count,
          }),
        };
        this.stage.beforeRender = () => {
          this.syncDevNavVisibility();
          devBridge.beforeRender(handle);
        };
        this.stage.afterRender = () => devBridge.afterRender(handle);
        this.stage.onShadowBake = (ms) => devBridge.recordBake(ms);
        this.stage.onCull = (ms) => devBridge.recordCull(ms);
        this.stage.onDprChange = (from, to, frameMs) =>
          devBridge.recordNote(`dpr:${from.toFixed(2)}->${to.toFixed(2)}`, frameMs);
        this.stage.onContextLost = () => devBridge.recordContextLost();
        this.stage.onContextRestored = () => devBridge.recordContextRestored();
        this.worldView.onCabBatch = (label, ms) => devBridge.recordNote(`cab:${label}`, ms);
        this.devUnregister = devBridge.register(handle);
      });
    }
  }
}

export function nextPaint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

export function probeMaxTextureSize(): number | undefined {
  if (maxTextureSizeProbed) return probedMaxTextureSize;
  maxTextureSizeProbed = true;
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return undefined;
  probedMaxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return probedMaxTextureSize;
}

function exposeStats(stage: Stage, worldView: WorldView, timer?: PassTimer): void {
  if (!import.meta.env.DEV) return;
  const host = ((window as unknown as Record<string, Record<string, unknown>>).__taxiworld ??= {});
  Object.assign(host, {
    stats: () => ({
      calls: stage.renderer.info.render.calls,
      triangles: stage.renderer.info.render.triangles,
      geometries: stage.renderer.info.memory.geometries,
      cabsDrawn: worldView.drawnCabs,
      peopleDrawn: worldView.drawnPeople,
      customerCues: worldView.drawnCustomerCues,
      particles: worldView.particles.count,
      multiDraw: stage.renderer.extensions.has("WEBGL_multi_draw"),
      gpu: timer?.times,
    }),
    get loadTimings() {
      return latestLoadTimings;
    },
  });
}
