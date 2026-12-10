import {
  Box3,
  CustomBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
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
  propAdSlot,
  type CityData,
  type CityEvent,
  type CollisionWorld,
} from "@taxiworld/shared";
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
  type ClosureModel,
} from "./closures.ts";
import {
  buildBatchedLayer,
  riverMaskTexture,
  type BakedCityPack,
  type BatchLayerName,
} from "./cityPack.ts";
import { ROAD_LIFT, WATER_LIFT, buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { cachedFacadeAtlas, facadeAtlas, facadeMaterial, loadFacadeMaps } from "./facadeAtlas.ts";
import { applyGroundDetail, loadSurfacePack } from "./groundDetail.ts";
import { partitionByChunk } from "./groundChunks.ts";
import { OcclusionCuller } from "./occlusionCull.ts";
import { GROUND_LAYERS, groundOcclusionGeometry } from "./groundOcclusion.ts";
import { eventDressing, type EventFigure } from "./eventDressing.ts";
import { FIGURE_CAPS, ShutZones, protestCap, type FigureCaps } from "./eventLayout.ts";
import { motionRows, protestMotion } from "./crowdMotion.ts";
import { dressed, figureLayer } from "./figures.ts";
import { crowdRig } from "./models/crowdRig.ts";
import { InstanceLayer } from "./instanceLayer.ts";
import { LONDON_LANDMARKS, landmarkModelNames, planLandmarks } from "./landmarks.ts";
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
import { figureGeometry } from "./models/people.ts";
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
  speedBumpSignTexture,
  speedBumpTexture,
} from "./textures.ts";
import { setShoreUvs } from "./shoreField.ts";
import { shoreTexture, toonWaterMaterial, waterNoiseTexture, type ToonWater } from "./toonWater.ts";
import {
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

export async function loadCityAssets(
  quality: QualityProfile,
  maxTextureSize: number,
  options: { dressed?: boolean } = {},
): Promise<CityAssets> {
  const modelList = options.dressed === false ? SCHOOL_MODELS : CITY_MODELS;
  const [
    entries,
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
  ] = await Promise.all([
    Promise.all(modelList.map(async (name) => [name, await loadModel(name)] as const)),
    loadPropAtlas(quality),
    loadLandmarkAtlas(quality),
    loadPackAtlas("props", quality),
    loadDecalAtlas(quality),
    loadFacadeMaps(quality, maxTextureSize),
    loadSurfacePack("walls", quality),
    loadSurfacePack("wallrelief", quality),
    loadSurfacePack("walldetail", quality),
    loadSurfacePack("roofs", quality),
    loadSurfacePack("ground", quality),
    loadSky(quality),
  ]);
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

interface BuildingCullEntry extends CullBox {
  mesh: Mesh;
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

export class CityView {
  readonly root = new Group();
  readonly surface: CitySurface;
  readonly sink: RoadSink;
  readonly drawn: DrawnGround;
  readonly cameraObstacles: CameraObstacles;
  readonly propPositions: ReadonlyMap<number, Vector3>;
  readonly ads: AdView;
  private readonly water: ToonWater;
  private readonly owned: (BatchedMesh | BufferGeometry | Material | Texture | InstanceLayer)[] =
    [];
  private readonly smashables: Smashables;
  private readonly landmarks: LandmarkView;
  private readonly shortcuts: ShortcutMarkers;
  readonly streetLife: StreetLife;
  private readonly trims: StreetTrimView;
  private readonly ambience: Ambience;
  readonly staticShadow: StaticSunShadow;
  private readonly staticCasters = new Set<Object3D>();
  private readonly occluder: OcclusionCuller;
  private readonly buildingEntries: BuildingCullEntry[] = [];
  private readonly batchCullGroups: BatchCullGroup[] = [];
  private readonly lastCullPos = new Vector3(Infinity, Infinity, Infinity);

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
    const shadows = quality.shadowMapSize > 0;
    const minorShadows = quality.name === "desktop" && shadows;
    const cullDistance = {
      occlusion: { desktop: 240, phone: 160, low: 120 }[quality.name],
      markings: { desktop: 260, phone: 180, low: 140 }[quality.name],
      grass: { desktop: 180, phone: 130, low: 100 }[quality.name],
    };
    this.staticShadow = new StaticSunShadow(
      visual.bounds,
      STATIC_SHADOW_SIZE[quality.name],
      0,
      STATIC_SHADOW_EXTENT[quality.name],
      STATIC_SHADOW_REBAKE[quality.name],
    );
    const heights = decodeHeights(city.terrain.heights);
    const grid = city.terrain;
    const waterLevel = createWaterLevel(grid, heights, city.areas, grid.waterLevel);
    this.surface = {
      waterfront: world.waterfront,
      surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.groundHeight(x, y),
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
    this.water = toonWaterMaterial(waterNoise, shore);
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
    mountBatch("terrain", terrain, hazedTerrainMaterial, { cast: false, receive: true });

    const occlusion = pack
      ? undefined
      : groundOcclusionGeometry(
          visual.buildings.filter((_, index) => !geometry!.skippedBuildings.has(index)),
          this.surface.surfaceHeight,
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
    const buildingMaterial = facadeMaterial(facadeTextures, { detail: facadeDetail });
    this.staticShadow.apply(buildingMaterial);
    if (pack) {
      for (const { minX, minY, minZ, scale, geometry: chunk } of pack.buildingChunks) {
        const bounds = measureBox(chunk, scratchBox, Infinity, minX, minY, minZ, scale);
        const mesh = this.add(chunk, buildingMaterial, { cast: false, receive: true });
        mesh.position.set(minX, minY, minZ);
        mesh.scale.setScalar(scale);
        mesh.updateMatrix();
        this.staticCasters.add(mesh);
        this.buildingEntries.push({
          mesh,
          minX: bounds.minX,
          minY: bounds.minY,
          minZ: bounds.minZ,
          maxX: bounds.maxX,
          maxY: bounds.maxY,
          maxZ: bounds.maxZ,
        });
      }
    } else {
      for (const chunk of geometry!.buildingChunks) {
        const bounds = measureBox(chunk, scratchBox);
        const mesh = this.add(chunk, buildingMaterial, { cast: false, receive: true });
        this.staticCasters.add(mesh);
        this.buildingEntries.push({
          mesh,
          minX: bounds.minX,
          minY: bounds.minY,
          minZ: bounds.minZ,
          maxX: bounds.maxX,
          maxY: bounds.maxY,
          maxZ: bounds.maxZ,
        });
      }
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
        Infinity,
      );
    }

    if (pack?.batches.grass || geometry?.grass) {
      mountBatch(
        "grass",
        geometry?.grass,
        new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
        { cast: false, receive: false },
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
        Infinity,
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
        Infinity,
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
        Infinity,
      );
    }

    if (pack?.batches.roads || geometry?.roads) {
      const roadMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      });
      applyGroundDetail(roadMaterial, groundSurfaces, { roadMask, underRoad: "footways" });
      this.staticShadow.apply(roadMaterial);
      mountBatch(
        "roads",
        geometry?.roads,
        roadMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.roads,
        Infinity,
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
      const bridgeMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
      applyGroundDetail(bridgeMaterial, groundSurfaces, { triplanar: true });
      this.staticShadow.apply(bridgeMaterial);
      const bridges = mountBatch("bridges", geometry?.bridges, bridgeMaterial, {
        cast: false,
        receive: true,
      });
      if (bridges) this.staticCasters.add(bridges);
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
        const hazeMaterial = facadeMaterial(facadeTextures, { hazed: true, detail: facadeDetail });
        this.staticShadow.apply(hazeMaterial);
        for (const { minX, minY, minZ, scale, geometry: chunk } of pack.outskirtsChunks) {
          const mesh = this.add(chunk, hazeMaterial, { cast: false, receive: false });
          mesh.position.set(minX, minY, minZ);
          mesh.scale.setScalar(scale);
          mesh.updateMatrix();
        }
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
        const hazeMaterial = facadeMaterial(facadeTextures, { hazed: true, detail: facadeDetail });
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
      this.staticCasters.add(this.add(rampsMesh, rampMaterials, { cast: false, receive: true }));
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
      },
    );
    this.root.add(this.landmarks.root);
    this.staticCasters.add(this.landmarks.root);

    const shut = new ShutZones(events);
    const streetGround = { height: 0, gx: 0, gy: 0 };
    const streetHeight = (x: number, y: number) =>
      world.waterfront?.sample(x, y, streetGround)
        ? streetGround.height
        : this.surface.surfaceHeight(x, y) - this.sink.depth(x, y);
    const items = pack
      ? pack.streetItems.filter(
          (item) => !shut.contains(item.position[0], item.position[1], RADIUS[item.kind]),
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
      lamps = pack.waterfrontLamps;
      standing = pack.waterfrontStanding;
    } else {
      const roads = new RoadIndex(city.roads);
      ({ lamps, standing } = waterfrontProps(geometry!.parapetRuns, {
        lampSpacing: LAMP_SPACING,
        density: settings.density,
        piers: settings.piers,
        waterLevel: (river ? this.surface.waterLevel(river.polygon) : grid.waterLevel) + WATER_LIFT,
        seed: PIER_SEED,
        river: river?.polygon ?? [],
        groundAt: streetHeight,
        blocked: (x, y) => roads.near(x, y, standOff("lamp_post")) || world.insideBuilding(x, y),
        streetLamps: items
          .filter(({ kind }) => kind === "lamp_post")
          .map(({ position }) => position),
      }));
    }
    this.streetLife = new StreetLife(
      [...items, ...lamps],
      scatterModels,
      { props: propAtlas, pack: packAtlas },
      streetHeight,
      {
        radius: settings.scatterRadius,
        shadows,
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
    this.owned.push(painted, atlased, packed, plain, sign, signTexture);
    this.smashables = new Smashables(
      city.props,
      {
        hasSmashable: (index) => world.hasSmashable(index),
        groundHeight: (x, y) => this.drawn.height(x, y),
      },
      models,
      { atlas: atlased, pack: packed, plain, sign },
      minorShadows,
    );
    this.propPositions = this.smashables.positions;
    this.root.add(this.smashables.root);
    this.staticShadow.applyToTree(this.smashables.root);
    this.addClosures(city, events, models, { painted, packed }, minorShadows, ownsAssets);
    this.addEventDressing(events, painted, FIGURE_CAPS[quality.name], minorShadows);
    this.ads = new AdView(city.adSlots, (x, y) => world.groundHeight(x, y), {
      wallMounts: wallAdMounts,
      busStops: this.streetLife.busStopMounts(),
      billboards: platform.billboards,
      castShadow: minorShadows,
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

  cull(camera: Camera, force = false): void {
    const rebuilt = this.occluder.update(camera, force);
    const movedFar = camera.position.distanceToSquared(this.lastCullPos) >= 16;
    if (!rebuilt && !movedFar) return;
    this.lastCullPos.copy(camera.position);
    for (const b of this.buildingEntries) {
      b.mesh.visible = this.occluder.isBoxVisible(b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ);
    }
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
      child.visible = this.staticCasters.has(child);
    }
    try {
      this.staticShadow.bake(renderer, scene);
    } finally {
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

  animate(time: number, camera: Vector3): void {
    this.water.update(time);
    this.landmarks.animate(time);
    this.streetLife.update(camera);
    this.trims.update(camera);
    this.streetLife.cycleSignals(time);
    this.ambience.update(time);
  }

  dispose(): void {
    this.staticShadow.dispose();
    for (const resource of this.owned) resource.dispose();
    this.landmarks.dispose();
    this.streetLife.dispose();
    this.trims.dispose();
    this.ambience.dispose();
    this.ads.dispose();
    this.smashables.dispose();
    this.shortcuts.dispose();
    this.root.clear();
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
    this.addEventCrowd(crowd, shadows);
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

  private addEventCrowd(crowd: readonly EventFigure[], shadows: boolean): void {
    const layers = new Map<number, InstanceLayer>();
    const colours = { skin: 0, hair: 0, top: 0, bottom: 0 };
    const { table } = crowdRig();
    for (const { variant, look, at } of crowd) {
      let layer = layers.get(variant);
      if (!layer) {
        const geometry = figureGeometry(variant);
        layer = figureLayer(this.root, geometry, { cast: shadows, receive: true }, EVENT_DRESSING);
        layers.set(variant, layer);
        this.owned.push(layer, geometry);
      }
      layer.pushZoned(
        at,
        dressed(variant, look, undefined, colours),
        motionRows(table, protestMotion(look)),
      );
    }
    for (const layer of layers.values()) layer.end();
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
