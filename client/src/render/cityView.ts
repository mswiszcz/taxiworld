import {
  Box3,
  CustomBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  Vector4,
  type BatchedMesh,
  type BufferGeometry,
  type Camera,
  type Material,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import {
  decodeHeights,
  isStreetPropExcluded,
  pointInPolygon,
  propAdSlot,
  type Area,
  type CityData,
  type CityEvent,
  type CollisionWorld,
  type DistrictId,
  type Vec2,
} from "@taxiworld/shared";
import { inPodiumKeepout, podiumKeepouts } from "../game/podiumLayout.ts";
import { platform } from "../platform/index.ts";
import { AdView } from "./adView.ts";
import { loadModel } from "./assets.ts";
import { Ambience } from "./ambience.ts";
import { RoadIndex } from "./buildings/envelope.ts";
import { CameraObstacles, buildingWalls } from "./cameraObstacles.ts";
import {
  CLOSURE_MODELS,
  cityClosures,
  closureChunks,
  atlasMaterial,
  closureMaterial,
  permanentBlockades,
  type ClosureModel,
} from "./closures.ts";
import { DeadEndStrips, visiblePerimeterLines } from "./deadEndStrips.ts";
import {
  buildBatchedLayer,
  buildTransformedBatchedLayer,
  riverMaskTexture,
  type BakedCityPack,
  type BatchLayerName,
  type TransformedChunk,
} from "./cityPack.ts";
import { ROAD_LIFT, WATER_LIFT, buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { cachedFacadeAtlas, facadeAtlas, facadeMaterial, loadFacadeMaps } from "./facadeAtlas.ts";
import { applyGroundDetail, loadSurfacePack } from "./groundDetail.ts";
import type { MoodVisual } from "./moods.ts";
import { partitionByChunk } from "./groundChunks.ts";
import { OcclusionCuller } from "./occlusionCull.ts";
import { GROUND_LAYERS, groundOcclusionGeometry } from "./groundOcclusion.ts";
import { eventDressing } from "./eventDressing.ts";
import { EventCrowd } from "./eventCrowd.ts";
import { FIGURE_CAPS, ShutZones, protestCap, type FigureCaps } from "./eventLayout.ts";
import { crowdRig } from "./models/crowdRig.ts";
import {
  LONDON_LANDMARKS,
  districtLandmarkModelNames,
  landmarkModelNames,
  planLandmarks,
} from "./landmarks.ts";
import { LandmarkView } from "./landmarkView.ts";
import {
  bakeModel,
  bakeSingle,
  cachedBakeModel,
  cachedBakeSingle,
  type BakedModel,
} from "./modelBake.ts";
import { loadDecalAtlas } from "./decalAtlas.ts";
import { loadLandmarkAtlas } from "./landmarkAtlas.ts";
import { reflectSky } from "./models/parts.ts";
import { loadPackAtlas } from "./packAtlas.ts";
import { PACK_PROP_MODELS, loadPropAtlas } from "./propAtlas.ts";
import type { QualityProfile } from "./quality.ts";
import { mainRiver, riverPath, riverTerrainMask, waterExits } from "./river.ts";
import { DrawnGround, RoadSink } from "./roadSink.ts";
import { ShortcutMarkers } from "./shortcutMarkers.ts";
import { loadSky } from "./sky.ts";
import { FAR_LOD_KINDS, RADIUS, SCATTER_KINDS, farModelName, standOff } from "./scatter.ts";
import { placeStreetLife } from "./streetPlacement.ts";
import {
  blocksGeometry,
  exitRects,
  hazeRings,
  hazed,
  outskirtBlocks,
  rectsGeometry,
  setHaze,
} from "./skyline.ts";
import { SIGNAL_LAMPS } from "./signals.ts";
import { Smashables, SMASHABLE_MODELS } from "./smashables.ts";
import { StreetLife } from "./streetLife.ts";
import { StreetTrimView } from "./buildings/streetTrimView.ts";
import { TRIM_PIECES } from "./buildings/decor/streetTrims.ts";
import { waterfrontProps, type WaterfrontProp } from "./waterfrontProps.ts";
import { buildTerrainGeometry, createWaterLevel, meshHeight } from "./terrainGeometry.ts";
import {
  hazardTexture,
  parkRampDeckTexture,
  parkRampWallTexture,
  plazaRampDeckTexture,
  plazaRampWallTexture,
  roadEndSignTexture,
  speedBumpSignTexture,
  speedBumpTexture,
} from "./textures.ts";
import { setShoreUvs } from "./shoreField.ts";
import { shoreTexture, toonWaterMaterial, waterNoiseTexture, type ToonWater } from "./toonWater.ts";
import { withStylizedWrap } from "./stylizedLighting.ts";
import {
  STATIC_FAR_SHADOW_SIZE,
  STATIC_SHADOW_EXTENT,
  STATIC_SHADOW_REBAKE,
  STATIC_SHADOW_SIZE,
  StaticSunShadow,
} from "./staticShadow.ts";

const TERRAIN_MARGIN = 900;
export const EVENT_DRESSING = "event-dressing";
const AMBIENT_MODELS = ["boat_tour", "boat_small", "gull"];
const WATERFRONT_MODELS: readonly WaterfrontProp["kind"][] = ["pier", "boat_sail"];
const LAMP_SPACING = 18;
const PIER_SEED = 6;

const SCHOOL_MODELS: readonly string[] = [
  ...SCATTER_KINDS,
  ...FAR_LOD_KINDS.map(farModelName),
  ...Object.values(SIGNAL_LAMPS),
  ...new Set(Object.values(SMASHABLE_MODELS).map(({ model }) => model)),
  ...CLOSURE_MODELS,
  ...AMBIENT_MODELS,
];

export const CITY_MODELS: readonly string[] = [
  ...landmarkModelNames(LONDON_LANDMARKS),
  "fountain",
  "palace_pinnacle",
  "palace_turret",
  ...WATERFRONT_MODELS,
  ...TRIM_PIECES,
  ...SCHOOL_MODELS,
];

export interface CityViewOptions {
  pack?: BakedCityPack;
  visualCity?: CityData;
  ownsAssets?: boolean;
}

export interface CityAssets {
  models: ReadonlyMap<string, Object3D>;
  propAtlas: Texture;
  landmarkAtlas: Texture;
  packAtlas: Texture;
  decalAtlas: Texture;
  facadeMaps: Texture;
  wallSurfaces: Texture;
  wallRelief: Texture;
  wallDetail: Texture;
  roofSurfaces: Texture;
  groundSurfaces: Texture;
  sky: Texture;
}

function cityModelsFor(options: { dressed?: boolean; district?: DistrictId }): readonly string[] {
  if (options.dressed === false) return SCHOOL_MODELS;
  if (!options.district) return CITY_MODELS;
  const districtLandmarks = districtLandmarkModelNames(LONDON_LANDMARKS, options.district);
  return [
    ...districtLandmarks,
    "fountain",
    ...(options.district === "london-westminster" ? ["palace_pinnacle", "palace_turret"] : []),
    ...WATERFRONT_MODELS,
    ...TRIM_PIECES,
    ...SCHOOL_MODELS,
  ];
}

export async function loadCityAssets(
  quality: QualityProfile,
  maxTextureSize: number,
  options: { dressed?: boolean; district?: DistrictId } = {},
): Promise<CityAssets> {
  const modelList = cityModelsFor(options);
  const wallReliefPromise = quality.name === "low" ? null : loadSurfacePack("wallrelief", quality);
  const [
    entries,
    propAtlas,
    landmarkAtlas,
    packAtlas,
    decalAtlas,
    facadeMaps,
    wallSurfaces,
    wallDetail,
    roofSurfaces,
    groundSurfaces,
    sky,
  ] = await Promise.all([
    Promise.all(modelList.map(async (name) => [name, await loadModel(name)] as const)),
    loadPropAtlas(quality),
    loadLandmarkAtlas(quality),
    loadPackAtlas("props", quality),
    loadDecalAtlas(quality),
    loadFacadeMaps(quality, maxTextureSize),
    loadSurfacePack("walls", quality),
    loadSurfacePack("walldetail", quality),
    loadSurfacePack("roofs", quality),
    loadSurfacePack("ground", quality),
    loadSky(quality),
  ]);
  const wallRelief = (await wallReliefPromise) ?? wallSurfaces;
  return {
    models: new Map(entries),
    propAtlas,
    landmarkAtlas,
    packAtlas,
    decalAtlas,
    facadeMaps,
    wallSurfaces,
    wallRelief,
    wallDetail,
    roofSurfaces,
    groundSurfaces,
    sky,
  };
}

interface CullBox {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

interface BatchCullInstance extends CullBox {
  index: number;
  cx: number;
  cy: number;
  cz: number;
  maxDistSq: number;
}

interface BatchCullGroup {
  batch: BatchedMesh;
  instances: BatchCullInstance[];
}

function measureBox(
  geometry: BufferGeometry,
  box: Box3,
  maxDistance = Infinity,
  tx = 0,
  ty = 0,
  tz = 0,
  scale = 1,
): CullBox & { cx: number; cy: number; cz: number; maxDistSq: number } {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  box.copy(geometry.boundingBox!);
  const minX = box.min.x * scale + tx;
  const minY = box.min.y * scale + ty;
  const minZ = box.min.z * scale + tz;
  const maxX = box.max.x * scale + tx;
  const maxY = box.max.y * scale + ty;
  const maxZ = box.max.z * scale + tz;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz);
  const limit = maxDistance === Infinity ? Infinity : maxDistance + radius;
  return { minX, minY, minZ, maxX, maxY, maxZ, cx, cy, cz, maxDistSq: limit * limit };
}

export function isOpenGround(
  areas: readonly Area[],
  onAsphalt: (x: number, y: number) => boolean,
  x: number,
  y: number,
): boolean {
  if (onAsphalt(x, y)) return false;
  let park = false;
  for (const area of areas) {
    if (!pointInPolygon(x, y, area.polygon as Vec2[])) continue;
    if (area.kind !== "park") return false;
    park = true;
  }
  return park;
}

export class CityView {
  readonly root = new Group();
  readonly surface: CitySurface;
  readonly sink: RoadSink;
  readonly drawn: DrawnGround;
  readonly cameraObstacles: CameraObstacles;
  readonly propPositions: ReadonlyMap<number, Vector3>;
  readonly ads: AdView;
  private readonly areas: readonly Area[];
  private readonly water: ToonWater;
  private readonly owned: (BatchedMesh | BufferGeometry | Material | Texture)[] = [];
  private readonly smashables: Smashables;
  private readonly landmarks: LandmarkView;
  private readonly shortcuts: ShortcutMarkers;
  readonly streetLife: StreetLife;
  private readonly trims: StreetTrimView;
  private readonly ambience: Ambience;
  private readonly bloomEnabled: boolean;
  private deadEndStrips: DeadEndStrips | undefined;
  private eventCrowd: EventCrowd | undefined;
  readonly staticShadow: StaticSunShadow;
  private readonly staticCasters = new Set<Object3D>();
  private readonly farStaticCasters = new Set<Object3D>();
  private readonly occluder: OcclusionCuller;
  private buildingBatch: BatchedMesh | undefined;
  private buildingCount = 0;
  private readonly batchCullGroups: BatchCullGroup[] = [];
  private readonly lastCullPos = new Vector3(Infinity, Infinity, Infinity);
  private readonly soapUniform = { value: new Vector2(0, 0) };
  private readonly quakeUniform = { value: new Vector2(0, 0) };
  private readonly facadeMoodUniform = { value: new Vector4(0, 1, 1, 0) };
  private readonly wetnessUniform = { value: 0 };
  private readonly wetSheenUniform = { value: new Vector4(0.92, 0.91, 0.88, 0) };
  private readonly grassTime = { value: 0 };

  constructor(
    city: CityData,
    world: CollisionWorld,
    {
      models,
      propAtlas,
      landmarkAtlas,
      packAtlas,
      decalAtlas,
      facadeMaps,
      wallSurfaces,
      wallRelief,
      wallDetail,
      roofSurfaces,
      groundSurfaces,
      sky,
    }: CityAssets,
    quality: QualityProfile,
    maxTextureSize: number,
    events: readonly CityEvent[],
    dressed = true,
    options: CityViewOptions = {},
  ) {
    const { pack, ownsAssets = true } = options;
    const visual = options.visualCity ?? city;
    const settings = CITY_QUALITY[quality.name];
    this.bloomEnabled = quality.post === "full";
    const shadows = quality.shadowMapSize > 0;
    const minorShadows = quality.name === "desktop" && shadows;
    const cullDistance = {
      occlusion: { desktop: 240, phone: 110, low: 75 }[quality.name],
      markings: { desktop: 260, phone: 130, low: 95 }[quality.name],
      grass: { desktop: 180, phone: 95, low: 65 }[quality.name],
      kerbs: { desktop: 450, phone: 180, low: 120 }[quality.name],
    };
    this.staticShadow = new StaticSunShadow(
      visual.bounds,
      STATIC_SHADOW_SIZE[quality.name],
      0,
      STATIC_SHADOW_EXTENT[quality.name],
      STATIC_SHADOW_REBAKE[quality.name],
      STATIC_FAR_SHADOW_SIZE[quality.name],
    );
    const heights = decodeHeights(city.terrain.heights);
    const grid = city.terrain;
    const waterLevel = createWaterLevel(grid, heights, city.areas, grid.waterLevel);
    this.surface = {
      waterfront: world.waterfront,
      surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.deckHeight(x, y),
      waterLevel,
    };
    const plan = pack
      ? pack.plan
      : planLandmarks(visual, LONDON_LANDMARKS, this.surface.surfaceHeight);
    const geometry = pack
      ? undefined
      : buildCityGeometry(visual, this.surface, {
          hidden: plan.hidden,
          restyled: plan.restyled,
          cutouts: plan.cutouts,
          detail: settings.detail,
        });
    this.areas = city.areas;
    this.sink = new RoadSink(pack ? pack.roadMask : geometry!.roadMask);
    this.drawn = new DrawnGround(world, this.sink);
    const drawnTops = pack ? pack.drawnTops : geometry!.drawnTops;
    const wallAdMounts = pack ? pack.wallAdMounts : geometry!.wallAdMounts;
    const walls = buildingWalls(visual.buildings, drawnTops);
    this.cameraObstacles = new CameraObstacles(walls);
    this.occluder = new OcclusionCuller(walls);
    const atlas = ownsAssets
      ? facadeAtlas(quality.facadeTile, quality.anisotropy, maxTextureSize)
      : cachedFacadeAtlas(quality.facadeTile, quality.anisotropy, maxTextureSize);
    const waterNoise = waterNoiseTexture();
    const shore = shoreTexture(pack ? pack.shore : geometry!.shore);
    this.water = toonWaterMaterial(waterNoise, shore, this.staticShadow.uniforms);
    this.owned.push(waterNoise, shore);
    if (ownsAssets) {
      this.owned.push(
        atlas,
        facadeMaps,
        propAtlas,
        landmarkAtlas,
        wallSurfaces,
        roofSurfaces,
        groundSurfaces,
        sky,
      );
    }

    const scratchBox = new Box3();
    const mountBatch = (
      name: BatchLayerName,
      procedural: BufferGeometry | undefined,
      material: Material,
      shadowOpts: { cast: boolean; receive: boolean },
      renderOrder = 0,
      cullMaxDistance?: number,
    ) => {
      const prebuilt = pack?.batches[name];
      const chunks =
        prebuilt ??
        (procedural
          ? Array.from(partitionByChunk(procedural).chunks(), ({ geometry }) => geometry)
          : undefined);
      if (procedural) procedural.dispose();
      if (!chunks) return undefined;
      const instances =
        cullMaxDistance !== undefined
          ? chunks.map((chunk, index) => ({
              index,
              ...measureBox(chunk, scratchBox, cullMaxDistance),
            }))
          : undefined;
      const batch = this.addPreBatched(chunks, material, shadowOpts, renderOrder);
      if (instances) this.batchCullGroups.push({ batch, instances });
      return batch;
    };

    const mountTransformedBatch = (
      chunks: readonly TransformedChunk[],
      material: Material,
      shadowOpts: { cast: boolean; receive: boolean },
      maxDistance: number,
    ): BatchedMesh | undefined => {
      if (chunks.length === 0) return undefined;
      const instances = chunks.map(
        ({ geometry, minX = 0, minY = 0, minZ = 0, scale = 1 }, index) => ({
          index,
          ...measureBox(geometry, scratchBox, maxDistance, minX, minY, minZ, scale),
        }),
      );
      const batch = buildTransformedBatchedLayer(chunks, material);
      this.place(batch, shadowOpts, 0);
      this.owned.push(batch, material);
      this.batchCullGroups.push({ batch, instances });
      return batch;
    };

    const terrainMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const river = pack ? undefined : mainRiver(visual.areas);
    const riverEdges = river ? waterExits(river.polygon, visual.bounds) : [];
    const terrainMask = pack
      ? pack.riverMask
        ? riverMaskTexture(pack.riverMask)
        : undefined
      : river && geometry?.banks
        ? riverTerrainMask(river.polygon, visual.bounds, true)
        : undefined;
    if (terrainMask) this.owned.push(terrainMask.texture);
    const roadMask = this.sink.texture();
    if (roadMask) this.owned.push(roadMask.texture);
    applyGroundDetail(terrainMaterial, groundSurfaces, {
      riverMask: terrainMask,
      roadMask,
      underRoad: "sink",
    });
    const terrain = pack
      ? undefined
      : (() => {
          const built = buildTerrainGeometry(
            grid,
            heights,
            visual.areas.filter((area) => area.kind === "water"),
            [...hazeRings(settings.outskirts), TERRAIN_MARGIN],
          );
          setHaze(built, visual.bounds, settings.outskirts);
          return built;
        })();
    const hazedTerrainMaterial = hazed(terrainMaterial);
    this.staticShadow.apply(hazedTerrainMaterial);
    mountBatch(
      "terrain",
      terrain,
      hazedTerrainMaterial,
      { cast: false, receive: true },
      0,
      quality.fogFar,
    );

    const occlusion = pack
      ? undefined
      : groundOcclusionGeometry(
          visual.buildings.filter((_, index) => !geometry!.skippedBuildings.has(index)),
          this.surface.surfaceHeight,
          quality.name === "desktop" ? "full" : "simple",
        );
    if (pack?.batches.occlusion || occlusion) {
      mountBatch(
        "occlusion",
        occlusion,
        new MeshBasicMaterial({
          vertexColors: true,
          blending: CustomBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -2,
        }),
        { cast: false, receive: false },
        GROUND_LAYERS.occlusion,
        cullDistance.occlusion,
      );
    }

    const facadeTextures = {
      atlas,
      maps: facadeMaps,
      walls: wallSurfaces,
      wallRelief,
      wallDetail,
      roofs: roofSurfaces,
    };
    const facadeDetail =
      quality.name === "desktop" ? "full" : quality.name === "phone" ? "medium" : "low";
    const buildingMaterial = facadeMaterial(facadeTextures, {
      detail: facadeDetail,
      quake: this.quakeUniform,
      mood: this.facadeMoodUniform,
    });
    this.staticShadow.apply(buildingMaterial);
    const buildingChunks: TransformedChunk[] = pack
      ? pack.buildingChunks
      : geometry!.buildingChunks.map((chunk) => ({ geometry: chunk }));
    this.buildingBatch = mountTransformedBatch(
      buildingChunks,
      buildingMaterial,
      { cast: false, receive: true },
      quality.fogFar,
    );
    if (this.buildingBatch) {
      this.buildingCount = buildingChunks.length;
      this.staticCasters.add(this.buildingBatch);
      this.farStaticCasters.add(this.buildingBatch);
    }

    if (pack?.batches.areas || geometry?.areas) {
      const areaMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      applyGroundDetail(areaMaterial, groundSurfaces, { roadMask });
      this.staticShadow.apply(areaMaterial);
      mountBatch(
        "areas",
        geometry?.areas,
        areaMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.areas,
        quality.fogFar,
      );
    }

    if (pack?.batches.grass || geometry?.grass) {
      const grassMaterial = withStylizedWrap(
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide }),
      );
      grassMaterial.customProgramCacheKey = () => "grass-sway";
      grassMaterial.onBeforeCompile = (shader) => {
        shader.uniforms.grassTime = this.grassTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            "#include <common>\nattribute float sway;\nuniform float grassTime;",
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            float grassWave = sin(grassTime * 2.3 + transformed.x * 0.55 + transformed.z * 0.45) * 0.055 * sway;
            transformed.x += grassWave;
            transformed.z += grassWave * 0.6;`,
          );
      };
      this.staticShadow.apply(grassMaterial);
      this.owned.push(grassMaterial);
      mountBatch(
        "grass",
        geometry?.grass,
        grassMaterial,
        { cast: false, receive: true },
        0,
        cullDistance.grass,
      );
    }
    if (pack?.batches.bankPaving || geometry?.bankPaving) {
      const paving = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      applyGroundDetail(paving, groundSurfaces);
      this.staticShadow.apply(paving);
      mountBatch(
        "bankPaving",
        geometry?.bankPaving,
        paving,
        { cast: false, receive: true },
        0,
        quality.fogFar,
      );
    }
    if (pack?.batches.banks || geometry?.banks) {
      const bankMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        side: DoubleSide,
      });
      applyGroundDetail(bankMaterial, groundSurfaces, { triplanar: true, stoneCourses: true });
      this.staticShadow.apply(bankMaterial);
      mountBatch(
        "banks",
        geometry?.banks,
        bankMaterial,
        { cast: false, receive: true },
        0,
        quality.fogFar,
      );
    }

    if (pack?.batches.kerbs || geometry?.kerbs) {
      const kerbMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      applyGroundDetail(kerbMaterial, groundSurfaces);
      this.staticShadow.apply(kerbMaterial);
      mountBatch(
        "kerbs",
        geometry?.kerbs,
        kerbMaterial,
        { cast: false, receive: true },
        0,
        cullDistance.kerbs,
      );
    }

    if (pack?.batches.roads || geometry?.roads) {
      const roadMaterial = reflectSky(
        new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.8,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -4,
        }),
        0.3,
      );
      applyGroundDetail(roadMaterial, groundSurfaces, {
        roadMask,
        underRoad: "footways",
        wetRoads: true,
        soap: this.soapUniform,
        wetness: this.wetnessUniform,
        wetSheen: this.wetSheenUniform,
      });
      this.staticShadow.apply(roadMaterial);
      mountBatch(
        "roads",
        geometry?.roads,
        roadMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.roads,
        quality.fogFar,
      );
    }
    if (pack?.batches.markings || geometry?.markings) {
      const markingsMaterial = new MeshStandardMaterial({
        map: decalAtlas,
        alphaTest: 0.5,
        vertexColors: true,
        roughness: 0.7,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -8,
      });
      this.staticShadow.apply(markingsMaterial);
      mountBatch(
        "markings",
        geometry?.markings,
        markingsMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.markings,
        cullDistance.markings,
      );
    }
    if (pack?.batches.bridges || geometry?.bridges) {
      const bridgeMaterial = reflectSky(
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.84 }),
        0.3,
      );
      applyGroundDetail(bridgeMaterial, groundSurfaces, {
        triplanar: true,
        wetRoads: true,
        soap: this.soapUniform,
        wetness: this.wetnessUniform,
        wetSheen: this.wetSheenUniform,
      });
      this.staticShadow.apply(bridgeMaterial);
      const bridges = mountBatch("bridges", geometry?.bridges, bridgeMaterial, {
        cast: false,
        receive: true,
      });
      if (bridges) {
        this.staticCasters.add(bridges);
        this.farStaticCasters.add(bridges);
      }
    }

    const waterMaterial = this.water.material;
    const waterMesh = pack ? pack.singles.water : geometry?.water;
    if (waterMesh) this.add(waterMesh, waterMaterial, { cast: false, receive: false });

    const outerWater = pack
      ? pack.singles.outerWater
      : rectsGeometry(
          exitRects(riverEdges, visual.bounds, settings.outskirts),
          grid.waterLevel + WATER_LIFT,
        );
    if (outerWater && !pack) setShoreUvs(outerWater, geometry!.shore);
    if (outerWater) this.add(outerWater, waterMaterial, { cast: false, receive: false });
    if (pack) {
      if (pack.outskirtsChunks.length > 0) {
        const hazeMaterial = facadeMaterial(facadeTextures, {
          hazed: true,
          detail: facadeDetail,
          quake: this.quakeUniform,
          mood: this.facadeMoodUniform,
        });
        this.staticShadow.apply(hazeMaterial);
        mountTransformedBatch(
          pack.outskirtsChunks,
          hazeMaterial,
          { cast: false, receive: false },
          quality.fogFar,
        );
      }
    } else {
      const exits = exitRects(riverEdges, visual.bounds, settings.outskirts);
      const outskirts = blocksGeometry(
        outskirtBlocks(visual.bounds, settings.outskirts, exits),
        this.surface.surfaceHeight,
        settings.outskirtRoofs,
      );
      if (outskirts) {
        setHaze(outskirts, visual.bounds, settings.outskirts);
        const hazeMaterial = facadeMaterial(facadeTextures, {
          hazed: true,
          detail: facadeDetail,
          quake: this.quakeUniform,
          mood: this.facadeMoodUniform,
        });
        this.staticShadow.apply(hazeMaterial);
        this.add(outskirts, hazeMaterial, { cast: false, receive: false });
      }
    }

    const rampsMesh = pack ? pack.singles.ramps : geometry?.ramps;
    if (rampsMesh) {
      const hazard = hazardTexture();
      const parkDeckTex = parkRampDeckTexture();
      const parkWallTex = parkRampWallTexture();
      const plazaDeckTex = plazaRampDeckTexture();
      const plazaWallTex = plazaRampWallTexture();
      const bumpDeckTex = speedBumpTexture();
      const bumpSignTex = speedBumpSignTexture();
      this.owned.push(
        hazard,
        parkDeckTex,
        parkWallTex,
        plazaDeckTex,
        plazaWallTex,
        bumpDeckTex,
        bumpSignTex,
      );
      const stuntDeck = new MeshStandardMaterial({ map: hazard, roughness: 0.6, side: DoubleSide });
      const darkMetal = new MeshStandardMaterial({
        color: "#2E333E",
        roughness: 0.68,
        side: DoubleSide,
      });
      const parkDeck = new MeshStandardMaterial({
        map: parkDeckTex,
        roughness: 0.85,
        side: DoubleSide,
      });
      const parkWall = new MeshStandardMaterial({
        map: parkWallTex,
        roughness: 0.88,
        side: DoubleSide,
      });
      const plazaDeck = new MeshStandardMaterial({
        map: plazaDeckTex,
        roughness: 0.8,
        side: DoubleSide,
      });
      const plazaWall = new MeshStandardMaterial({
        map: plazaWallTex,
        roughness: 0.85,
        side: DoubleSide,
      });
      const bumpDeck = new MeshStandardMaterial({
        map: bumpDeckTex,
        roughness: 0.72,
        side: DoubleSide,
      });
      const bumpSign = new MeshStandardMaterial({
        map: bumpSignTex,
        roughness: 0.45,
        side: DoubleSide,
      });
      const rampMaterials = [
        stuntDeck,
        darkMetal,
        parkDeck,
        parkWall,
        plazaDeck,
        plazaWall,
        bumpDeck,
        bumpSign,
      ];
      for (const material of rampMaterials) this.staticShadow.apply(material);
      const ramps = this.add(rampsMesh, rampMaterials, { cast: false, receive: true });
      this.staticCasters.add(ramps);
      this.farStaticCasters.add(ramps);
    }

    this.landmarks = new LandmarkView(
      visual,
      plan,
      models,
      this.surface,
      buildingMaterial,
      false,
      settings.detail.roofDetail,
      {
        ownsGeometries: ownsAssets,
        atlas: landmarkAtlas,
        onMaterial: (material) => this.staticShadow.apply(material),
        fountainSpray: quality.name !== "low",
      },
    );
    this.root.add(this.landmarks.root);
    this.staticCasters.add(this.landmarks.root);
    this.farStaticCasters.add(this.landmarks.root);

    const shut = new ShutZones(events);
    const podiumZones = podiumKeepouts(visual);
    const streetGround = { height: 0, gx: 0, gy: 0 };
    const streetHeight = (x: number, y: number) =>
      world.waterfront?.sample(x, y, streetGround)
        ? streetGround.height
        : this.surface.surfaceHeight(x, y) - this.sink.depth(x, y);
    const streetExcludes = city.streetProps?.exclude ?? [];
    const items = pack
      ? pack.streetItems.filter(
          (item) =>
            !shut.contains(item.position[0], item.position[1], RADIUS[item.kind]) &&
            !inPodiumKeepout(item.position[0], item.position[1], RADIUS[item.kind], podiumZones) &&
            !isStreetPropExcluded(item, streetExcludes),
        )
      : placeStreetLife(visual, plan, world, shut, geometry!, settings.density, dressed);
    const scatterModels = new Map<string, BakedModel>();
    const bakeScatter = ownsAssets ? bakeModel : cachedBakeModel;
    for (const name of [
      ...SCATTER_KINDS,
      ...FAR_LOD_KINDS.map(farModelName),
      ...Object.values(SIGNAL_LAMPS),
      ...WATERFRONT_MODELS,
    ]) {
      const model = models.get(name);
      if (model) scatterModels.set(name, bakeScatter(model));
    }
    let lamps;
    let standing;
    if (pack) {
      lamps = pack.waterfrontLamps.filter(
        (lamp) =>
          !inPodiumKeepout(lamp.position[0], lamp.position[1], RADIUS[lamp.kind], podiumZones) &&
          !isStreetPropExcluded(lamp, streetExcludes),
      );
      standing = pack.waterfrontStanding;
    } else {
      const roads = new RoadIndex(city.roads);
      const rawWaterfront = waterfrontProps(geometry!.parapetRuns, {
        lampSpacing: LAMP_SPACING,
        density: settings.density,
        piers: settings.piers,
        waterLevel: (river ? this.surface.waterLevel(river.polygon) : grid.waterLevel) + WATER_LIFT,
        seed: PIER_SEED,
        river: river?.polygon ?? [],
        groundAt: streetHeight,
        blocked: (x, y) =>
          roads.near(x, y, standOff("lamp_post")) ||
          world.insideBuilding(x, y) ||
          inPodiumKeepout(x, y, RADIUS.lamp_post, podiumZones),
        streetLamps: items
          .filter(({ kind }) => kind === "lamp_post")
          .map(({ position }) => position),
      });
      lamps =
        streetExcludes.length === 0
          ? rawWaterfront.lamps
          : rawWaterfront.lamps.filter((lamp) => !isStreetPropExcluded(lamp, streetExcludes));
      standing = rawWaterfront.standing;
    }
    this.streetLife = new StreetLife(
      [...items, ...lamps],
      scatterModels,
      { props: propAtlas, pack: packAtlas },
      streetHeight,
      {
        radius: settings.scatterRadius,
        shadows: minorShadows,
        lodDistance: settings.treeLodDistance,
        standing,
        onBroken: (id, broken) => this.ads?.setBusStopBroken(id, broken),
      },
    );
    if (ownsAssets) {
      for (const { solid, glow } of scatterModels.values()) {
        solid?.dispose();
        glow?.dispose();
      }
    }
    this.root.add(this.streetLife.root);
    this.staticCasters.add(this.streetLife.root);
    this.staticShadow.applyToTree(this.streetLife.root);

    const bakeOne = ownsAssets ? bakeSingle : cachedBakeSingle;
    const trimGeometries = new Map(
      TRIM_PIECES.flatMap((piece) => {
        const model = models.get(piece);
        return model ? [[piece, bakeOne(model)] as const] : [];
      }),
    );
    if (ownsAssets) this.owned.push(...trimGeometries.values());
    this.trims = new StreetTrimView(
      trimGeometries,
      pack?.trims ?? geometry!.trims,
      settings.trimReach,
      minorShadows,
    );
    this.root.add(this.trims.root);
    this.staticShadow.applyToTree(this.trims.root);
    const ambientGeometries = new Map<string, BufferGeometry>();
    for (const name of AMBIENT_MODELS) {
      const model = models.get(name);
      if (model) ambientGeometries.set(name, bakeOne(model));
    }
    this.ambience = new Ambience(
      visual,
      ambientGeometries,
      pack
        ? pack.riverPath
        : river
          ? riverPath(river.polygon, visual.bounds)
          : { points: [], halfWidths: [] },
      this.surface.surfaceHeight,
      { ...settings.ambience, horizon: quality.fogFar },
    );
    if (ownsAssets) {
      for (const ambient of ambientGeometries.values()) ambient.dispose();
    }
    this.root.add(this.ambience.root);

    const painted = closureMaterial();
    const atlased = atlasMaterial(propAtlas);
    const packed = atlasMaterial(packAtlas);
    const signTexture = speedBumpSignTexture();
    const roadEndSignTex = roadEndSignTexture();
    const plain = new MeshStandardMaterial({
      color: "#2E333E",
      roughness: 0.68,
      side: DoubleSide,
    });
    const sign = new MeshStandardMaterial({
      map: signTexture,
      roughness: 0.45,
      side: DoubleSide,
    });
    const roadEndSign = new MeshStandardMaterial({
      map: roadEndSignTex,
      roughness: 0.45,
      side: DoubleSide,
    });
    this.owned.push(
      painted,
      atlased,
      packed,
      plain,
      sign,
      roadEndSign,
      signTexture,
      roadEndSignTex,
    );
    this.smashables = new Smashables(
      city.props,
      {
        hasSmashable: (index) => world.hasSmashable(index),
        groundHeight: (x, y) => this.drawn.height(x, y),
      },
      models,
      { atlas: atlased, pack: packed, plain, sign, roadEndSign },
      minorShadows,
    );
    this.propPositions = this.smashables.positions;
    this.root.add(this.smashables.root);
    this.staticShadow.applyToTree(this.smashables.root);
    this.addClosures(city, events, models, { painted, packed }, minorShadows, ownsAssets);
    this.addEventDressing(events, painted, FIGURE_CAPS[quality.name], minorShadows);
    const visibleAdSlots = city.adSlots.filter(
      (slot) =>
        slot.kind === "wall" ||
        !inPodiumKeepout(slot.position[0], slot.position[1], 1.5, podiumZones),
    );
    this.ads = new AdView(visibleAdSlots, (x, y) => world.groundHeight(x, y), {
      wallMounts: wallAdMounts,
      busStops: this.streetLife.busStopMounts(),
      billboards: platform.billboards,
      castShadow: minorShadows,
      lowQuality: quality.name === "low",
    });
    this.root.add(this.ads.group);
    this.staticShadow.applyToTree(this.ads.group);
    this.shortcuts = new ShortcutMarkers(
      city.shortcuts ?? [],
      (x, y) => this.drawn.height(x, y),
      models,
      packAtlas,
      minorShadows,
    );
    this.root.add(this.shortcuts.root);
    this.staticShadow.applyToTree(this.shortcuts.root);
  }

  onOpenGround(x: number, y: number): boolean {
    return isOpenGround(this.areas, (ax, ay) => this.sink.onAsphalt(ax, ay), x, y);
  }

  cull(camera: Camera, force = false): void {
    const rebuilt = this.occluder.update(camera, force);
    const movedFar = camera.position.distanceToSquared(this.lastCullPos) >= 16;
    if (!rebuilt && !movedFar) return;
    this.lastCullPos.copy(camera.position);
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (const group of this.batchCullGroups) {
      for (const inst of group.instances) {
        let visible = true;
        if (inst.maxDistSq < Infinity) {
          const dx = inst.cx - cx;
          const dy = inst.cy - cy;
          const dz = inst.cz - cz;
          if (dx * dx + dy * dy + dz * dz > inst.maxDistSq) visible = false;
        }
        if (visible) {
          visible = this.occluder.isBoxVisible(
            inst.minX,
            inst.minY,
            inst.minZ,
            inst.maxX,
            inst.maxY,
            inst.maxZ,
          );
        }
        group.batch.setVisibleAt(inst.index, visible);
      }
    }
  }

  bakeStaticShadows(renderer: WebGLRenderer, scene: Scene): void {
    if (renderer.getContext().isContextLost()) return;
    const savedSceneVisible = new Map<Object3D, boolean>();
    for (const child of scene.children) {
      savedSceneVisible.set(child, child.visible);
      child.visible = child === this.root;
    }
    const savedRootVisible = new Map<Object3D, boolean>();
    for (const child of this.root.children) {
      savedRootVisible.set(child, child.visible);
    }
    let savedBuildingVisible: boolean[] | undefined;
    if (this.buildingBatch && this.buildingCount > 0) {
      savedBuildingVisible = new Array<boolean>(this.buildingCount);
      for (let i = 0; i < this.buildingCount; i++) {
        savedBuildingVisible[i] = this.buildingBatch.getVisibleAt(i);
        if (!savedBuildingVisible[i]) this.buildingBatch.setVisibleAt(i, true);
      }
    }
    try {
      if (this.staticShadow.needsFarBake) {
        for (const child of this.root.children) {
          child.visible = this.farStaticCasters.has(child);
        }
        this.staticShadow.bakeFar(renderer, scene);
      }
      for (const child of this.root.children) {
        child.visible = this.staticCasters.has(child);
      }
      this.staticShadow.bake(renderer, scene);
    } finally {
      if (this.buildingBatch && savedBuildingVisible) {
        for (let i = 0; i < savedBuildingVisible.length; i++) {
          if (!savedBuildingVisible[i]) this.buildingBatch.setVisibleAt(i, false);
        }
      }
      for (const [child, visible] of savedSceneVisible) child.visible = visible;
      for (const [child, visible] of savedRootVisible) child.visible = visible;
    }
  }

  setPropBroken(index: number, broken: boolean): void {
    const slotId = propAdSlot(index);
    if (slotId !== undefined) {
      this.ads.setBroken(slotId, broken);
      return;
    }
    this.smashables.setBroken(index, broken);
  }

  setSoapRoads(intensity: number, time: number): void {
    this.soapUniform.value.set(Math.min(1, Math.max(0, intensity)), time);
  }

  setEarthquake(intensity: number, time: number): void {
    this.quakeUniform.value.set(time, Math.max(0, intensity));
  }

  setMood(
    visual: Pick<
      MoodVisual,
      | "windowLitBoost"
      | "windowGlowScale"
      | "glassSkyScale"
      | "windowNeonAccent"
      | "signGlow"
      | "adGlow"
      | "streetGlow"
      | "wetness"
      | "wetSheenColor"
      | "wetNeonMix"
    >,
  ): void {
    this.facadeMoodUniform.value.set(
      visual.windowLitBoost,
      visual.windowGlowScale,
      visual.glassSkyScale,
      visual.windowNeonAccent,
    );
    this.wetnessUniform.value = visual.wetness;
    this.wetSheenUniform.value.set(
      visual.wetSheenColor[0],
      visual.wetSheenColor[1],
      visual.wetSheenColor[2],
      visual.wetNeonMix,
    );
    this.trims.setMoodGlow(visual.signGlow);
    this.ads?.setMoodGlow(visual.adGlow);
    this.streetLife.setMoodGlow(visual.streetGlow);
  }

  animate(time: number, camera: Vector3): void {
    this.water.update(time);
    this.grassTime.value = time;
    this.landmarks.animate(time);
    this.streetLife.update(camera);
    this.streetLife.animate(time);
    this.trims.update(camera);
    this.streetLife.cycleSignals(time);
    this.ambience.update(time);
    this.deadEndStrips?.animate(time);
    this.eventCrowd?.animate(time, camera);
  }

  dispose(): void {
    this.staticShadow.dispose();
    for (const resource of this.owned) resource.dispose();
    this.landmarks.dispose();
    this.streetLife.dispose();
    this.trims.dispose();
    this.ambience.dispose();
    this.deadEndStrips?.dispose();
    this.eventCrowd?.dispose();
    this.ads.dispose();
    this.smashables.dispose();
    this.shortcuts.dispose();
    this.root.clear();
  }

  rebuildDeadEndStrips(
    city: Pick<CityData, "bounds" | "perimeter" | "closureRibbons" | "roads" | "props"> &
      Partial<Pick<CityData, "buildings" | "areas">>,
    events: readonly CityEvent[] = [],
  ): void {
    if (this.deadEndStrips) {
      this.root.remove(this.deadEndStrips.root);
      this.deadEndStrips.dispose();
    }
    const permanent = permanentBlockades(city.props, events);
    const ribbons = [...(city.closureRibbons ?? []), ...visiblePerimeterLines(city, permanent)];
    this.deadEndStrips = new DeadEndStrips(
      permanent,
      ribbons,
      (x, y) => this.drawn.height(x, y),
      this.bloomEnabled,
    );
    this.root.add(this.deadEndStrips.root);
  }

  private addClosures(
    city: CityData,
    events: readonly CityEvent[],
    models: ReadonlyMap<string, Object3D>,
    materials: { painted: Material; packed: Material },
    shadows: boolean,
    ownsAssets: boolean,
  ): void {
    const baked = new Map<ClosureModel, BufferGeometry>();
    const bakeOne = ownsAssets ? bakeSingle : cachedBakeSingle;
    for (const name of CLOSURE_MODELS) {
      const model = models.get(name);
      if (model) baked.set(name, bakeOne(model));
    }
    const placements = cityClosures(city.props, events, city.perimeter);
    for (const pack of [false, true]) {
      const share = placements.filter(({ model }) => PACK_PROP_MODELS.has(model) === pack);
      const material = pack ? materials.packed : materials.painted;
      for (const chunk of closureChunks(share, baked, (x, y) => this.drawn.height(x, y))) {
        this.add(chunk, material, { cast: shadows, receive: true });
      }
    }
    this.rebuildDeadEndStrips(city, events);
    if (ownsAssets) {
      for (const geometry of baked.values()) geometry.dispose();
    }
  }

  private addEventDressing(
    events: readonly CityEvent[],
    material: Material,
    caps: FigureCaps,
    shadows: boolean,
  ): void {
    const { solid, ground, crowd } = eventDressing(
      events,
      protestCap(events, caps),
      (x, y) => this.surface.surfaceHeight(x, y) + ROAD_LIFT.major,
    );
    if (solid) this.add(solid, material, { cast: shadows, receive: true }).name = EVENT_DRESSING;
    if (crowd.length > 0) {
      this.eventCrowd = new EventCrowd(
        this.root,
        crowd,
        material,
        shadows,
        EVENT_DRESSING,
        crowdRig().table,
      );
    }
    if (ground) {
      this.add(
        ground,
        new MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.95,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -5,
          polygonOffsetUnits: -10,
        }),
        { cast: false, receive: true },
        GROUND_LAYERS.markings + 0.5,
      ).name = EVENT_DRESSING;
    }
  }

  private add(
    geometry: BufferGeometry,
    material: Material | Material[],
    shadows: { cast: boolean; receive: boolean },
    renderOrder = 0,
  ): Mesh {
    const mesh = new Mesh(geometry, material);
    this.place(mesh, shadows, renderOrder);
    this.owned.push(geometry, ...(Array.isArray(material) ? material : [material]));
    return mesh;
  }

  private addPreBatched(
    chunks: readonly BufferGeometry[],
    material: Material,
    shadows: { cast: boolean; receive: boolean },
    renderOrder = 0,
  ): BatchedMesh {
    const batch = buildBatchedLayer(chunks, material);
    this.place(batch, shadows, renderOrder);
    this.owned.push(batch, material);
    return batch;
  }

  private place(
    mesh: Mesh | BatchedMesh,
    shadows: { cast: boolean; receive: boolean },
    renderOrder: number,
  ): void {
    mesh.renderOrder = renderOrder;
    mesh.castShadow = shadows.cast;
    mesh.receiveShadow = shadows.receive;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
  }
}
