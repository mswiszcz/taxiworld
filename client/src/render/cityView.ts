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
import { Ambience, type AmbienceOptions } from "./ambience.ts";
import { CameraObstacles, buildingWalls } from "./cameraObstacles.ts";
import {
  CLOSURE_MODELS,
  blockadeLayout,
  closureChunks,
  hoardingLayout,
  type ClosureModel,
} from "./closures.ts";
import { signedArea } from "./cityMath.ts";
import {
  FULL_DETAIL,
  WATER_LIFT,
  buildCityGeometry,
  type CityDetail,
  type CitySurface,
} from "./cityGeometry.ts";
import { facadeAtlas, facadeMaterial, loadFacadeMaps } from "./facadeAtlas.ts";
import { applyGroundDetail, loadSurfacePack } from "./groundDetail.ts";
import { GROUND_LAYERS, groundOcclusionGeometry } from "./groundOcclusion.ts";
import { LONDON_LANDMARKS, fountainSpots, landmarkModelNames, planLandmarks } from "./landmarks.ts";
import { LandmarkView } from "./landmarkView.ts";
import { bakeModel, bakeSingle, type BakedModel } from "./modelBake.ts";
import { loadPropAtlas } from "./propAtlas.ts";
import type { QualityProfile } from "./quality.ts";
import { riverPath, waterExits } from "./river.ts";
import { sinkRoadBed } from "./roadBed.ts";
import { loadSky } from "./sky.ts";
import { SCATTER_KINDS, scatterStreetLife, type ScatterKind } from "./scatter.ts";
import {
  blocksGeometry,
  exitRects,
  hazeRings,
  hazed,
  outskirtBlocks,
  rectsGeometry,
  setHaze,
  type OutskirtRoofs,
} from "./skyline.ts";
import { StreetLife } from "./streetLife.ts";
import { buildTerrainGeometry, meshHeight, waterSurfaceLevel } from "./terrainGeometry.ts";
import { hazardTexture, waterTexture } from "./textures.ts";

const TERRAIN_MARGIN = 900;
const SMASHABLE_KINDS: readonly SmashableKind[] = ["stall", "bin", "bollard"];
const AMBIENT_MODELS = ["boat_tour", "boat_small", "gull"];
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const UP = new Vector3(0, 1, 0);
const BIG_LANDMARK_KEEPOUT = 16;

export const CITY_MODELS: readonly string[] = [
  ...landmarkModelNames(LONDON_LANDMARKS),
  "fountain",
  "palace_pinnacle",
  ...SCATTER_KINDS,
  ...SMASHABLE_KINDS,
  ...CLOSURE_MODELS,
  ...AMBIENT_MODELS,
];

export interface CityAssets {
  models: ReadonlyMap<string, Object3D>;
  propAtlas: Texture;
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
    facadeMaps,
    wallSurfaces,
    wallRelief,
    wallDetail,
    roofSurfaces,
    groundSurfaces,
    sky,
  };
}

interface CityQuality {
  detail: CityDetail;
  density: number;
  scatterRadius: number;
  outskirts: number;
  outskirtRoofs: OutskirtRoofs;
  ambience: Omit<AmbienceOptions, "horizon">;
}

const SHAPED_ROOFS = { cornices: true, roofShapes: true, roofDetail: false };

const CITY_QUALITY: Record<QualityProfile["name"], CityQuality> = {
  desktop: {
    detail: FULL_DETAIL,
    density: 1,
    scatterRadius: 300,
    outskirts: 650,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 250 },
    ambience: { boats: 6, flocks: 5 },
  },
  phone: {
    detail: { cornices: true, awnings: true, roofShapes: true, roofDetail: false, roadSpan: 3.5 },
    density: 0.6,
    scatterRadius: 240,
    outskirts: 450,
    outskirtRoofs: { detail: SHAPED_ROOFS, reach: 120 },
    ambience: { boats: 4, flocks: 3 },
  },
  low: {
    detail: {
      cornices: false,
      awnings: false,
      roofShapes: false,
      roofDetail: false,
      roadSpan: 5,
    },
    density: 0.35,
    scatterRadius: 170,
    outskirts: 300,
    outskirtRoofs: {
      detail: { cornices: true, roofShapes: false, roofDetail: false },
      reach: 120,
    },
    ambience: { boats: 3, flocks: 2 },
  },
};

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
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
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
      surfaceHeight: (x, y) => meshHeight(grid, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.groundHeight(x, y),
      waterLevel: (polygon) => waterSurfaceLevel(grid, heights, polygon, grid.waterLevel),
    };
    const plan = planLandmarks(city, LONDON_LANDMARKS, this.surface.surfaceHeight);
    const geometry = buildCityGeometry(city, this.surface, {
      hidden: plan.hidden,
      restyled: plan.restyled,
      detail: settings.detail,
    });
    this.cameraObstacles = new CameraObstacles(buildingWalls(city.buildings, geometry.drawnTops));
    const atlas = facadeAtlas(quality.facadeTile, quality.anisotropy, maxTextureSize);
    this.water = waterTexture();
    this.owned.push(
      atlas,
      facadeMaps,
      this.water,
      propAtlas,
      wallSurfaces,
      roofSurfaces,
      groundSurfaces,
      sky,
    );

    const terrainMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    applyGroundDetail(terrainMaterial, groundSurfaces);
    const terrain = buildTerrainGeometry(
      grid,
      sinkRoadBed(grid, heights, city.roads),
      city.areas.filter((area) => area.kind === "water"),
      [...hazeRings(settings.outskirts), TERRAIN_MARGIN],
      heights,
    );
    setHaze(terrain, city.bounds, settings.outskirts);
    this.add(terrain, hazed(terrainMaterial), { cast: false, receive: true });
    const occlusion = groundOcclusionGeometry(
      city.buildings.filter((_, index) => !plan.hidden.has(index)),
      this.surface.surfaceHeight,
    );
    if (occlusion) {
      this.add(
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
      this.add(geometry.areas, areaMaterial, { cast: false, receive: true }, GROUND_LAYERS.areas);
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
      this.add(geometry.roads, roadMaterial, { cast: false, receive: true }, GROUND_LAYERS.roads);
    }
    if (geometry.markings) {
      this.add(
        geometry.markings,
        new MeshStandardMaterial({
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
      this.add(geometry.bridges, bridgeMaterial, {
        cast: shadows,
        receive: true,
      });
    }

    const waterMaterial = new MeshStandardMaterial({
      map: this.water,
      roughness: 0.12,
      metalness: 0.05,
      color: "#ffffff",
    });
    if (geometry.water) this.add(geometry.water, waterMaterial, { cast: false, receive: false });

    const river = city.areas
      .filter((area) => area.kind === "water")
      .sort((a, b) => Math.abs(signedArea(b.polygon)) - Math.abs(signedArea(a.polygon)))[0];
    const exits = river
      ? exitRects(waterExits(river.polygon, city.bounds), city.bounds, settings.outskirts)
      : [];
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
    );
    this.trees = items.filter((item) => item.kind.startsWith("tree")).map((item) => item.position);
    const scatterModels = new Map<ScatterKind, BakedModel>();
    for (const kind of SCATTER_KINDS) {
      const model = models.get(kind);
      if (model) scatterModels.set(kind, bakeModel(model));
    }
    this.streetLife = new StreetLife(items, scatterModels, propAtlas, this.surface.surfaceHeight, {
      radius: settings.scatterRadius,
      shadows,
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
    this.water.offset.set(time * 0.012, time * 0.02);
    this.landmarks.animate(time);
    this.streetLife.update(camera);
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
      const list = byKind.get(prop.kind) ?? [];
      list.push([index, prop]);
      byKind.set(prop.kind, list);
    });
    const rotation = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    const material = new MeshStandardMaterial({ map: atlas, roughness: 0.7, flatShading: true });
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
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.7,
      flatShading: true,
    });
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
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = renderOrder;
    mesh.castShadow = shadows.cast;
    mesh.receiveShadow = shadows.receive;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    this.owned.push(geometry, ...(Array.isArray(material) ? material : [material]));
  }
}
