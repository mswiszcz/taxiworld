import { Group, type Texture } from "three";
import {
  applyCityEvents,
  type CityData,
  type CityEvent,
  type CityEventsResponse,
  type CollisionWorld,
  SCHOOL_LEVEL_ID,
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
import type { PersonaKit } from "../render/persona/kit.ts";
import { Stage } from "../render/stage.ts";
import { loadVehicleAtlas } from "../render/vehicleAtlas.ts";
import { CabEffects } from "../render/vfx/cabEffects.ts";
import { Plates } from "../render/plates.ts";
import { ComicWords } from "../render/vfx/comicWords.ts";
import { waterSurface } from "../render/waterSurface.ts";
import { WorldView } from "../render/worldView.ts";
import { el } from "../ui/dom.ts";
import type { LoadingScreen } from "../ui/loadingScreen.ts";
import { cities } from "./cityCache.ts";
import { loadBakedCityPack } from "./packCache.ts";

const LOAD_START = 0.06;
const LOAD_BUILD = 0.9;

let probedMaxTextureSize: number | undefined;
let maxTextureSizeProbed = false;
const cityAssetCache = new Map<string, Promise<CityAssets>>();
const vehicleAtlasCache = new Map<string, Promise<Texture>>();

export interface LoadedLevel {
  city: CityData;
  events: readonly CityEvent[];
  assets: CityAssets;
  vehicleAtlas: Texture;
  quality: QualityProfile;
  dressed: boolean;
  pack: BakedCityPack | undefined;
}

export function cachedCityAssets(
  quality: QualityProfile,
  maxTextureSize: number,
  dressed: boolean,
): Promise<CityAssets> {
  const fullKey = `${quality.name}:${maxTextureSize}:full`;
  const existingFull = cityAssetCache.get(fullKey);
  if (existingFull) return existingFull;

  const key = `${quality.name}:${maxTextureSize}:${dressed ? "full" : "school"}`;
  let pending = cityAssetCache.get(key);
  if (!pending) {
    pending = loadCityAssets(quality, maxTextureSize, { dressed }).catch((error: unknown) => {
      if (cityAssetCache.get(key) === pending) cityAssetCache.delete(key);
      throw error;
    });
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
): Promise<LoadedLevel> {
  const dressed = level !== SCHOOL_LEVEL_ID;
  const tasks = dayEvents ? 5 : 4;
  let ready = 0;
  const track = <T>(task: Promise<T>, status: string): Promise<T> =>
    task.then((value) => {
      ready += 1;
      loading.progress(LOAD_START + (LOAD_BUILD - LOAD_START) * (ready / tasks), status);
      return value;
    });
  const quality = selectQuality(deviceTraits());
  const maxTextureSize = probeMaxTextureSize() ?? Infinity;
  const knownHash = cityHashOf(level);
  const speculativePack = knownHash ? loadBakedCityPack(level, quality.name, knownHash) : undefined;
  loading.progress(LOAD_START, `Fetching the map of ${place}…`);
  try {
    const cityTask = track(cities.load(level), `Map of ${place} unfolded`).then(async (base) => {
      const resolvedHash = cityHashOf(level);
      const pack =
        speculativePack && resolvedHash === knownHash
          ? await speculativePack
          : await loadBakedCityPack(level, quality.name, resolvedHash);
      return { base, pack };
    });
    const [{ base, pack }, day, assets, [, , vehicleAtlas]] = await Promise.all([
      cityTask,
      dayEvents && track(dayEvents, "Streets checked for the day"),
      track(cachedCityAssets(quality, maxTextureSize, dressed), "Landmarks polished"),
      track(
        Promise.all([
          loadLibrary(quality.propAtlas),
          loadFacadeTiles(quality.facadeTile),
          cachedVehicleAtlas(quality),
        ]),
        "Cabs washed and waxed",
      ),
      speculativePack
        ? track(speculativePack, "Streets packed")
        : track(Promise.resolve(undefined), "Streets checked"),
    ]);
    if (!pack) {
      loading.progress(LOAD_BUILD, "Building the streets…");
      await nextPaint();
    }
    const events = day?.events ?? [];
    return {
      city: applyCityEvents(base, events),
      events,
      assets,
      vehicleAtlas,
      quality,
      dressed,
      pack,
    };
  } finally {
    scheduleKtx2Release();
  }
}

export class LevelScene {
  readonly canvas = el("canvas", { class: "game-canvas", "aria-label": "Taxiworld game view" });
  readonly stage: Stage;
  readonly cityView: CityView;
  readonly camera: CameraDirector;
  readonly worldView: WorldView;
  readonly effects: CabEffects;
  readonly waterSurface: (x: number, y: number) => number;
  readonly words: ComicWords;
  readonly plates: Plates;
  readonly dynamic = new Group();
  readonly reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private disposed = false;

  constructor(
    { city, events, assets, vehicleAtlas, quality, dressed, pack }: LoadedLevel,
    readonly world: CollisionWorld,
    kit: PersonaKit,
  ) {
    this.stage = new Stage(this.canvas, quality);
    this.stage.setSky(assets.sky);
    this.cityView = new CityView(
      city,
      world,
      assets,
      quality,
      this.stage.renderer.capabilities.maxTextureSize,
      events,
      dressed,
      { pack, ownsAssets: false },
    );
    this.camera = new CameraDirector(
      this.stage.camera,
      loadView(),
      this.cityView.surface.surfaceHeight,
      this.cityView.cameraObstacles,
    );
    this.waterSurface = waterSurface(city.areas, this.cityView.surface, city.terrain.waterLevel);
    this.worldView = new WorldView(
      world,
      city.roads,
      faunaBudget(quality.name).leashRate,
      quality.fullCabBuilds,
      quality.trafficWheelRange,
      vehicleAtlas,
      kit,
      events,
      this.cityView.streetLife.grid,
    );
    this.effects = new CabEffects(
      quality,
      this.worldView.particles,
      Math.random,
      this.reducedMotion,
      (x, y, z, out) => world.groundAt(x, y, z, out),
    );
    this.worldView.onCheer = (id, x, y, z, distance) =>
      this.effects.pops.offer(id, x, y, z, distance);
    this.words = new ComicWords(this.reducedMotion);
    this.plates = new Plates(this.reducedMotion);
    this.effects.director.measure(this.plates.root, "world plates");
    this.effects.director.measure(this.words.root, "words");
    this.stage.scene.add(this.cityView.root, this.worldView.root, this.dynamic);
    exposeStats(this.stage, this.worldView);
    window.addEventListener("resize", this.onResize);
  }

  async warm(): Promise<void> {
    this.world.insideBuilding(0, 0);
    void Promise.all([this.words.prepare(), this.plates.prepare()]).then((lists) => {
      if (this.disposed) return;
      for (const texture of lists.flat()) this.stage.renderer.initTexture(texture);
    });
    if (this.disposed) return;
    await this.stage.warm([]);
    if (this.disposed) return;
    this.stage.render();
  }

  expireEffects(): void {
    this.effects.expire();
    this.worldView.particles.expire();
    this.words.expire();
    this.plates.expire();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener("resize", this.onResize);
    this.camera.dispose();
    this.effects.dispose();
    this.words.dispose();
    this.plates.dispose();
    this.worldView.dispose();
    this.cityView.dispose();
    this.stage.dispose();
  }

  private readonly onResize = (): void => this.stage.resize();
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

function exposeStats(stage: Stage, worldView: WorldView): void {
  if (!import.meta.env.DEV) return;
  const timer = PassTimer.create(stage.renderer);
  if (timer) stage.measurePasses(timer);
  Object.assign(window, {
    __taxiworld: {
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
    },
  });
}
