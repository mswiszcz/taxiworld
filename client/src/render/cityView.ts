import {
  CustomBlending,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BatchedMesh,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import {
  decodeHeights,
  isBlockade,
  propAdSlot,
  type CityData,
  type CollisionWorld,
  type SmashableKind,
  type SmashableProp,
  type Vec2,
} from "@taxiworld/shared";
import { platform } from "../platform/index.ts";
import { AdView } from "./adView.ts";
import { loadModel } from "./assets.ts";
import { Ambience } from "./ambience.ts";
import { CameraObstacles, buildingWalls } from "./cameraObstacles.ts";
import {
  CLOSURE_MODELS,
  blockadeLayout,
  closureChunks,
  hoardingLayout,
  type ClosureModel,
} from "./closures.ts";
import { WATER_LIFT, buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { CITY_QUALITY } from "./cityQuality.ts";
import { facadeAtlas, facadeMaterial, loadFacadeMaps, shopfrontAtlas } from "./facadeAtlas.ts";
import { applyGroundDetail, loadSurfacePack } from "./groundDetail.ts";
import { batchByChunk } from "./groundChunks.ts";
import { GROUND_LAYERS, groundOcclusionGeometry } from "./groundOcclusion.ts";
import { LONDON_LANDMARKS, fountainSpots, landmarkModelNames, planLandmarks } from "./landmarks.ts";
import { LandmarkView } from "./landmarkView.ts";
import { bakeModel, bakeSingle, type BakedModel } from "./modelBake.ts";
import { withVertexAo } from "./vertexAo.ts";
import { reflectSky } from "./models/parts.ts";
import { loadDecalAtlas } from "./decalAtlas.ts";
import { loadPropAtlas } from "./propAtlas.ts";
import type { QualityProfile } from "./quality.ts";
import { mainRiver, riverPath, riverTerrainMask, waterExits } from "./river.ts";
import { sinkRoadBed } from "./roadBed.ts";
import { loadSky } from "./sky.ts";
import { FAR_LOD_KINDS, SCATTER_KINDS, farModelName, scatterStreetLife } from "./scatter.ts";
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
import { StreetLife } from "./streetLife.ts";
import { buildTerrainGeometry, meshHeight, waterSurfaceLevel } from "./terrainGeometry.ts";
import { hazardTexture, waterTexture } from "./textures.ts";

const TERRAIN_MARGIN = 900;
const SMASHABLE_KINDS: readonly SmashableKind[] = ["stall", "bin", "bollard"];
const AMBIENT_MODELS = ["boat_tour", "boat_small", "gull"];
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);
const BIG_LANDMARK_KEEPOUT = 16;
const WATER_REFLECTION = 1;

export const CITY_MODELS: readonly string[] = [
  ...landmarkModelNames(LONDON_LANDMARKS),
  "fountain",
  "palace_pinnacle",
  ...SCATTER_KINDS,
  ...FAR_LOD_KINDS.map(farModelName),
  ...Object.values(SIGNAL_LAMPS),
  ...SMASHABLE_KINDS,
  ...CLOSURE_MODELS,
  ...AMBIENT_MODELS,
];

export interface CityAssets {
  models: ReadonlyMap<string, Object3D>;
  propAtlas: Texture;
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
): Promise<CityAssets> {
  const [
    entries,
    propAtlas,
    decalAtlas,
    facadeMaps,
    wallSurfaces,
    wallRelief,
    wallDetail,
    roofSurfaces,
    groundSurfaces,
    sky,
  ] = await Promise.all([
    Promise.all(CITY_MODELS.map(async (name) => [name, await loadModel(name)] as const)),
    loadPropAtlas(quality),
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

export function setInstanceMatrix(mesh: InstancedMesh, slot: number, matrix: Matrix4): void {
  mesh.setMatrixAt(slot, matrix);
  mesh.instanceMatrix.addUpdateRange(slot * 16, 16);
  mesh.instanceMatrix.needsUpdate = true;
}

interface PropSlot {
  mesh: InstancedMesh;
  slot: number;
  matrix: Matrix4;
}

export class CityView {
  readonly root = new Group();
  readonly surface: CitySurface;
  readonly cameraObstacles: CameraObstacles;
  readonly propPositions = new Map<number, Vector3>();
  readonly trees: Vec2[];
  readonly ads: AdView;
  private readonly water: Texture;
  private readonly owned: (BatchedMesh | BufferGeometry | Material | Texture)[] = [];
  private readonly props = new Map<number, PropSlot>();
  private readonly landmarks: LandmarkView;
  readonly streetLife: StreetLife;
  private readonly ambience: Ambience;

  constructor(
    city: CityData,
    world: CollisionWorld,
    {
      models,
      propAtlas,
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
  ) {
    const settings = CITY_QUALITY[quality.name];
    const shadows = quality.shadowMapSize > 0;
    const heights = decodeHeights(city.terrain.heights);
    const grid = city.terrain;
    this.surface = {
      waterfront: world.waterfront,
      surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.groundHeight(x, y),
      waterLevel: (polygon) => waterSurfaceLevel(grid, heights, polygon, grid.waterLevel),
    };
    const plan = planLandmarks(city, LONDON_LANDMARKS, this.surface.surfaceHeight);
    const geometry = buildCityGeometry(city, this.surface, {
      hidden: plan.hidden,
      restyled: plan.restyled,
      cutouts: plan.cutouts,
      detail: settings.detail,
    });
    this.cameraObstacles = new CameraObstacles(buildingWalls(city.buildings, geometry.drawnTops));
    const atlas = facadeAtlas(quality.facadeTile, quality.anisotropy, maxTextureSize);
    const shops = shopfrontAtlas(quality.facadeTile, quality.anisotropy);
    this.water = waterTexture();
    this.owned.push(
      atlas,
      shops,
      facadeMaps,
      this.water,
      propAtlas,
      wallSurfaces,
      roofSurfaces,
      groundSurfaces,
      sky,
    );

    const terrainMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    const river = mainRiver(city.areas);
    const riverEdges = river ? waterExits(river.polygon, city.bounds) : [];
    const terrainMask =
      river && geometry.banks ? riverTerrainMask(river.polygon, city.bounds, true) : undefined;
    if (terrainMask) this.owned.push(terrainMask.texture);
    applyGroundDetail(terrainMaterial, groundSurfaces, { riverMask: terrainMask });
    const terrain = buildTerrainGeometry(
      grid,
      sinkRoadBed(grid, heights, city.roads),
      city.areas.filter((area) => area.kind === "water"),
      [...hazeRings(settings.outskirts), TERRAIN_MARGIN],
      heights,
    );
    setHaze(terrain, city.bounds, settings.outskirts);
    this.addChunked(terrain, hazed(terrainMaterial), { cast: false, receive: true });
    const occlusion = groundOcclusionGeometry(
      city.buildings.filter((_, index) => !plan.hidden.has(index)),
      this.surface.surfaceHeight,
    );
    if (occlusion) {
      this.addChunked(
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
      );
    }

    const facadeTextures = {
      atlas,
      shops,
      maps: facadeMaps,
      walls: wallSurfaces,
      wallRelief,
      wallDetail,
      roofs: roofSurfaces,
    };
    const buildingMaterial = facadeMaterial(facadeTextures);
    for (const chunk of geometry.buildingChunks) {
      this.add(chunk, buildingMaterial, { cast: shadows, receive: true });
    }

    if (geometry.areas) {
      const areaMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      applyGroundDetail(areaMaterial, groundSurfaces);
      this.addChunked(
        geometry.areas,
        areaMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.areas,
      );
    }

    if (geometry.grass) {
      this.addChunked(
        geometry.grass,
        new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
        { cast: false, receive: false },
      );
    }
    if (geometry.bankPaving) {
      const paving = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      applyGroundDetail(paving, groundSurfaces);
      this.addChunked(geometry.bankPaving, paving, { cast: false, receive: true });
    }
    if (geometry.banks) {
      const bankMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        side: DoubleSide,
      });
      applyGroundDetail(bankMaterial, groundSurfaces, { triplanar: true, stoneCourses: true });
      this.addChunked(geometry.banks, bankMaterial, { cast: false, receive: true });
    }

    if (geometry.roads) {
      const roadMaterial = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      });
      applyGroundDetail(roadMaterial, groundSurfaces);
      this.addChunked(
        geometry.roads,
        roadMaterial,
        { cast: false, receive: true },
        GROUND_LAYERS.roads,
      );
    }
    if (geometry.markings) {
      this.addChunked(
        geometry.markings,
        new MeshStandardMaterial({
          map: decalAtlas,
          alphaTest: 0.5,
          vertexColors: true,
          roughness: 0.7,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
          polygonOffsetUnits: -8,
        }),
        { cast: false, receive: true },
        GROUND_LAYERS.markings,
      );
    }
    if (geometry.bridges) {
      const bridgeMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
      applyGroundDetail(bridgeMaterial, groundSurfaces, { triplanar: true });
      this.addChunked(geometry.bridges, bridgeMaterial, { cast: shadows, receive: true });
    }

    const waterMaterial = reflectSky(
      new MeshStandardMaterial({
        map: this.water,
        roughness: 0.38,
        metalness: 0.05,
        color: "#ffffff",
      }),
      WATER_REFLECTION,
    );
    if (geometry.water) this.add(geometry.water, waterMaterial, { cast: false, receive: false });

    const exits = exitRects(riverEdges, city.bounds, settings.outskirts);
    const outerWater = rectsGeometry(exits, grid.waterLevel + WATER_LIFT);
    if (outerWater) this.add(outerWater, waterMaterial, { cast: false, receive: false });
    const outskirts = blocksGeometry(
      outskirtBlocks(city.bounds, settings.outskirts, exits),
      this.surface.surfaceHeight,
      settings.outskirtRoofs,
    );
    if (outskirts) {
      setHaze(outskirts, city.bounds, settings.outskirts);
      const hazeMaterial = hazed(facadeMaterial(facadeTextures));
      this.add(outskirts, hazeMaterial, { cast: false, receive: false });
    }

    if (geometry.ramps) {
      const hazard = hazardTexture();
      this.owned.push(hazard);
      this.add(
        geometry.ramps,
        [
          new MeshStandardMaterial({ map: hazard, roughness: 0.6, side: DoubleSide }),
          new MeshStandardMaterial({ color: "#E2231A", roughness: 0.7, side: DoubleSide }),
        ],
        { cast: shadows, receive: true },
      );
    }

    this.landmarks = new LandmarkView(
      city,
      plan,
      models,
      this.surface,
      shadows,
      settings.detail.roofDetail,
    );
    this.root.add(this.landmarks.root);

    const keepouts = [
      ...plan.models.map((model) => ({ position: model.position, radius: BIG_LANDMARK_KEEPOUT })),
      ...fountainSpots(city.areas).map((spot) => ({ position: spot.position, radius: 9 })),
    ];
    const items = scatterStreetLife(
      city,
      { isFree: (x, y, r) => !world.isBlocked(x, y, r) && !world.isInWater(x, y) },
      settings.density,
      keepouts,
      geometry.crossings,
    );
    this.trees = items.filter((item) => item.kind.startsWith("tree")).map((item) => item.position);
    const scatterModels = new Map<string, BakedModel>();
    for (const name of [
      ...SCATTER_KINDS,
      ...FAR_LOD_KINDS.map(farModelName),
      ...Object.values(SIGNAL_LAMPS),
    ]) {
      const model = models.get(name);
      if (model) scatterModels.set(name, bakeModel(model));
    }
    const streetGround = { height: 0, gx: 0, gy: 0 };
    const streetHeight = (x: number, y: number) =>
      world.waterfront?.sample(x, y, streetGround)
        ? streetGround.height
        : this.surface.surfaceHeight(x, y);
    this.streetLife = new StreetLife(items, scatterModels, propAtlas, streetHeight, {
      radius: settings.scatterRadius,
      shadows,
      lodDistance: settings.treeLodDistance,
    });
    for (const { solid, glow } of scatterModels.values()) {
      solid?.dispose();
      glow?.dispose();
    }
    this.root.add(this.streetLife.root);

    const ambientGeometries = new Map<string, BufferGeometry>();
    for (const name of AMBIENT_MODELS) {
      const model = models.get(name);
      if (model) ambientGeometries.set(name, bakeSingle(model));
    }
    this.ambience = new Ambience(
      city,
      ambientGeometries,
      river ? riverPath(river.polygon, city.bounds) : { points: [], halfWidths: [] },
      this.surface.surfaceHeight,
      { ...settings.ambience, horizon: quality.fogFar },
    );
    for (const ambient of ambientGeometries.values()) ambient.dispose();
    this.root.add(this.ambience.root);

    this.addSmashables(city.props, world, models, propAtlas, shadows);
    this.addClosures(city, world, models, shadows);
    this.ads = new AdView(city.adSlots, (x, y) => world.groundHeight(x, y), {
      wallMounts: geometry.wallAdMounts,
      billboards: platform.billboards,
    });
    this.root.add(this.ads.group);
  }

  setPropBroken(index: number, broken: boolean): void {
    const slotId = propAdSlot(index);
    if (slotId !== undefined) {
      this.ads.setBroken(slotId, broken);
      return;
    }
    const prop = this.props.get(index);
    if (!prop) return;
    setInstanceMatrix(prop.mesh, prop.slot, broken ? HIDDEN : prop.matrix);
  }

  animate(time: number, camera: Vector3): void {
    this.water.offset.set(time * 0.022, time * 0.008);
    this.landmarks.animate(time);
    this.streetLife.update(camera);
    this.streetLife.cycleSignals(time);
    this.ambience.update(time);
  }

  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.landmarks.dispose();
    this.streetLife.dispose();
    this.ambience.dispose();
    this.ads.dispose();
    this.root.clear();
  }

  private addSmashables(
    props: CityData["props"],
    world: CollisionWorld,
    models: ReadonlyMap<string, Object3D>,
    atlas: Texture,
    shadows: boolean,
  ): void {
    const byKind = new Map<SmashableKind, [number, SmashableProp][]>();
    props.forEach((prop, index) => {
      if (prop.kind === "ramp" || prop.kind === "blockade") return;
      if (!world.hasSmashable(index)) return;
      const list = byKind.get(prop.kind) ?? [];
      list.push([index, prop]);
      byKind.set(prop.kind, list);
    });
    const rotation = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    const material = withVertexAo(
      new MeshStandardMaterial({ map: atlas, roughness: 0.7, flatShading: true }),
    );
    this.owned.push(material);
    for (const kind of SMASHABLE_KINDS) {
      const entries = byKind.get(kind);
      const model = models.get(kind);
      if (!entries || !model) continue;
      const geometry = bakeSingle(model);
      this.owned.push(geometry);
      const mesh = new InstancedMesh(geometry, material, entries.length);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      entries.forEach(([index, prop], slot) => {
        const [x, y] = prop.position;
        const position = new Vector3(x, world.groundHeight(x, y), -y);
        const matrix = new Matrix4().compose(
          position,
          rotation.setFromAxisAngle(UP, prop.heading),
          scale,
        );
        mesh.setMatrixAt(slot, matrix);
        this.props.set(index, { mesh, slot, matrix });
        this.propPositions.set(index, position);
      });
      mesh.computeBoundingSphere();
      this.root.add(mesh);
    }
  }

  private addClosures(
    city: CityData,
    world: CollisionWorld,
    models: ReadonlyMap<string, Object3D>,
    shadows: boolean,
  ): void {
    const baked = new Map<ClosureModel, BufferGeometry>();
    for (const name of CLOSURE_MODELS) {
      const model = models.get(name);
      if (model) baked.set(name, bakeSingle(model));
    }
    const placements = [
      ...city.props.filter(isBlockade).flatMap(blockadeLayout),
      ...hoardingLayout(city.perimeter),
    ];
    const material = withVertexAo(
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.7,
        flatShading: true,
      }),
    );
    for (const chunk of closureChunks(placements, baked, (x, y) => world.groundHeight(x, y))) {
      this.add(chunk, material, { cast: shadows, receive: true });
    }
    for (const geometry of baked.values()) geometry.dispose();
  }

  private add(
    geometry: BufferGeometry,
    material: Material | Material[],
    shadows: { cast: boolean; receive: boolean },
    renderOrder = 0,
  ): void {
    this.place(new Mesh(geometry, material), shadows, renderOrder);
    this.owned.push(geometry, ...(Array.isArray(material) ? material : [material]));
  }

  private addChunked(
    geometry: BufferGeometry,
    material: Material,
    shadows: { cast: boolean; receive: boolean },
    renderOrder = 0,
  ): void {
    const batch = batchByChunk(geometry, material);
    geometry.dispose();
    this.place(batch, shadows, renderOrder);
    this.owned.push(batch, material);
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
