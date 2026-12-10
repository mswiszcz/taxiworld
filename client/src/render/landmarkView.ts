import {
  ClampToEdgeWrapping,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RedFormat,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { throughRiver, type CityData } from "@taxiworld/shared";
import type { CitySurface } from "./cityGeometry.ts";
import { PARAPET_RISE } from "./buildings/envelope.ts";
import {
  createFountainSpray,
  type FountainPlacement,
  type FountainSpray,
} from "./fountainSpray.ts";
import { fountainWaterMaterial, type FountainWater } from "./fountainWater.ts";
import { fountainSpots, riverFront, roofline, type LandmarkPlan } from "./landmarks.ts";
import { dressLandmark, landmarkSurface } from "./landmarkSurface.ts";
import { bakeModel, type BakedModel } from "./modelBake.ts";
import { toonWaterMaterial, waterNoiseTexture, type ToonWater } from "./toonWater.ts";

const EYE = "london_eye";
const EYE_CAPSULES = 32;
const EYE_POD_RADIUS = 62.2;
const EYE_POD_DROP = 0;
const EYE_TURN_SECONDS = 240;
const PINNACLE_SPACING = { dense: 4, sparse: 9 };
const PINNACLE_SHAPE = new Vector3(1, 1.15, 1);
const TURRET_SPACING = 35;
const UP = new Vector3(0, 1, 0);
const UNIT = new Vector3(1, 1, 1);

type Models = ReadonlyMap<string, Object3D>;

function landmarkAtlasOf(material: string): "solid" | "glow" | undefined {
  if (material === "lm_atlas") return "solid";
  if (material === "lm_atlas_glow") return "glow";
  return undefined;
}

function landmarkGlassOf(material: string): boolean {
  return material === "lm_black_glass";
}

function landmarkWaterOf(material: string): boolean {
  return material === "lm_water";
}

function basinShoreTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size);
  for (let i = 0; i < size; i++) data[i] = Math.round((i / (size - 1)) * 255);
  const texture = new DataTexture(data, size, 1, RedFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

function dressed(model: Object3D): BakedModel {
  const baked = bakeModel(model, {
    surfaceOf: landmarkSurface,
    atlasOf: landmarkAtlasOf,
    glassOf: landmarkGlassOf,
    waterOf: landmarkWaterOf,
  });
  if (baked.solid) dressLandmark(baked.solid);
  return baked;
}

function placed(
  geometry: BufferGeometry,
  x: number,
  base: number,
  y: number,
  heading: number,
  scale = UNIT,
) {
  const result = geometry.clone();
  result.applyMatrix4(
    new Matrix4().compose(
      new Vector3(x, base, -y),
      new Quaternion().setFromAxisAngle(UP, heading),
      scale,
    ),
  );
  return result;
}

interface CachedEye {
  x: number;
  base: number;
  y: number;
  heading: number;
  wheelPosition: Vector3;
  wheelGeometry: BufferGeometry | undefined;
  podGeometry: BufferGeometry | undefined;
}

interface BuiltLandmarks {
  solid: BufferGeometry | undefined;
  glow: BufferGeometry | undefined;
  atlas: BufferGeometry | undefined;
  atlasGlow: BufferGeometry | undefined;
  glass: BufferGeometry | undefined;
  water: BufferGeometry | undefined;
  fountainWater: BufferGeometry | undefined;
  fountainPlacements: readonly FountainPlacement[];
  eye: CachedEye | undefined;
}

interface CachedLandmarkEntry extends BuiltLandmarks {
  buildings: Pick<CityData, "buildings">["buildings"];
  areas: Pick<CityData, "areas">["areas"];
  models: Models;
  densePinnacles: boolean;
  hiddenSize: number;
  restyledSize: number;
}

const LANDMARK_CACHE_LIMIT = 2;
const landmarkCache: CachedLandmarkEntry[] = [];

function findCachedLandmarks(
  city: Pick<CityData, "buildings" | "areas">,
  plan: LandmarkPlan,
  models: Models,
  densePinnacles: boolean,
): BuiltLandmarks | undefined {
  const index = landmarkCache.findIndex(
    (entry) =>
      entry.buildings === city.buildings &&
      entry.areas === city.areas &&
      entry.models === models &&
      entry.densePinnacles === densePinnacles &&
      entry.hiddenSize === plan.hidden.size &&
      entry.restyledSize === plan.restyled.size,
  );
  if (index < 0) return undefined;
  const [hit] = landmarkCache.splice(index, 1);
  landmarkCache.push(hit!);
  return hit!;
}

function buildLandmarks(
  city: Pick<CityData, "buildings" | "areas" | "bounds">,
  plan: LandmarkPlan,
  models: Models,
  surface: CitySurface,
  densePinnacles: boolean,
): BuiltLandmarks {
  const solid: BufferGeometry[] = [];
  const glow: BufferGeometry[] = [];
  const atlasParts: BufferGeometry[] = [];
  const atlasGlowParts: BufferGeometry[] = [];
  const glassParts: BufferGeometry[] = [];
  const waterParts: BufferGeometry[] = [];
  const fountainWaterParts: BufferGeometry[] = [];
  const fountainPlacements: FountainPlacement[] = [];
  const cache = new Map<string, BakedModel>();
  const collect = (
    name: string,
    x: number,
    base: number,
    y: number,
    heading: number,
    scale = UNIT,
    glowTarget: BufferGeometry[] = glow,
  ) => {
    const model = models.get(name);
    if (!model) return;
    let baked = cache.get(name);
    if (!baked) {
      baked = dressed(model);
      cache.set(name, baked);
    }
    if (baked.solid) solid.push(placed(baked.solid, x, base, y, heading, scale));
    if (baked.glow) glowTarget.push(placed(baked.glow, x, base, y, heading, scale));
    if (baked.atlas) atlasParts.push(placed(baked.atlas, x, base, y, heading, scale));
    if (baked.atlasGlow) atlasGlowParts.push(placed(baked.atlasGlow, x, base, y, heading, scale));
    if (baked.glass) glassParts.push(placed(baked.glass, x, base, y, heading, scale));
    if (baked.water) waterParts.push(placed(baked.water, x, base, y, heading, scale));
  };

  let eye: CachedEye | undefined;
  for (const placement of plan.models) {
    const [x, y] = placement.position;
    if (placement.model === EYE) {
      const model = models.get(EYE);
      const frame = model?.getObjectByName("eye_frame");
      const wheel = model?.getObjectByName("eye_wheel");
      const capsule = model?.getObjectByName("eye_capsule");
      if (frame && wheel && capsule) {
        const frameBaked = dressed(frame).solid;
        if (frameBaked) {
          solid.push(placed(frameBaked, x, placement.base, y, placement.heading));
          frameBaked.dispose();
        }
        eye = {
          x,
          base: placement.base,
          y,
          heading: placement.heading,
          wheelPosition: wheel.position.clone(),
          wheelGeometry: bakeModel(wheel, { local: true, glowSplit: false }).solid,
          podGeometry: bakeModel(capsule, { local: true, glowSplit: false }).solid,
        };
      }
    } else {
      collect(placement.model, x, placement.base, y, placement.heading);
    }
  }

  const river = throughRiver(city.areas, city.bounds)?.polygon ?? [];
  for (const [index, restyle] of plan.restyled) {
    if (plan.hidden.has(index)) continue;
    const building = city.buildings[index]!;
    const top = building.base + restyle.height + PARAPET_RISE;
    if (restyle.pinnacles) {
      for (const [x, y] of roofline(
        building.footprint,
        densePinnacles ? PINNACLE_SPACING.dense : PINNACLE_SPACING.sparse,
      )) {
        collect("palace_pinnacle", x, top, y, 0, PINNACLE_SHAPE);
      }
    }
    if (restyle.turrets) {
      for (const [x, y] of riverFront(building.footprint, river, TURRET_SPACING)) {
        collect("palace_turret", x, top, y, 0, UNIT);
      }
    }
  }

  for (const spot of fountainSpots(city.areas)) {
    const level = surface.waterLevel(spot.water.polygon);
    const scale = new Vector3().setScalar(spot.scale);
    collect("fountain", spot.position[0], level, spot.position[1], 0, scale, fountainWaterParts);
    if (models.has("fountain")) {
      fountainPlacements.push({
        x: spot.position[0],
        y: level,
        z: -spot.position[1],
        scale: spot.scale,
      });
    }
  }

  for (const baked of cache.values()) {
    baked.solid?.dispose();
    baked.glow?.dispose();
    baked.atlas?.dispose();
    baked.atlasGlow?.dispose();
    baked.glass?.dispose();
    baked.water?.dispose();
  }

  const mergeParts = (parts: BufferGeometry[]): BufferGeometry | undefined => {
    if (parts.length === 0) return undefined;
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return undefined;
    merged.computeBoundingSphere();
    return merged;
  };

  return {
    solid: mergeParts(solid),
    glow: mergeParts(glow),
    atlas: mergeParts(atlasParts),
    atlasGlow: mergeParts(atlasGlowParts),
    glass: mergeParts(glassParts),
    water: mergeParts(waterParts),
    fountainWater: mergeParts(fountainWaterParts),
    fountainPlacements,
    eye,
  };
}

export function warmLandmarkGeometries(
  city: Pick<CityData, "buildings" | "areas" | "bounds">,
  plan: LandmarkPlan,
  models: Models,
  surface: CitySurface,
  densePinnacles: boolean,
): void {
  if (findCachedLandmarks(city, plan, models, densePinnacles)) return;
  const built = buildLandmarks(city, plan, models, surface, densePinnacles);
  landmarkCache.push({
    ...built,
    buildings: city.buildings,
    areas: city.areas,
    models,
    densePinnacles,
    hiddenSize: plan.hidden.size,
    restyledSize: plan.restyled.size,
  });
  while (landmarkCache.length > LANDMARK_CACHE_LIMIT) landmarkCache.shift();
}

export class LandmarkView {
  readonly root = new Group();
  private readonly owned: (BufferGeometry | Material | { dispose(): void })[] = [];
  private wheel: Object3D | undefined;
  private pods: InstancedMesh | undefined;
  private basinWater: ToonWater | undefined;
  private fountainWater: FountainWater | undefined;
  private fountainSpray: FountainSpray | undefined;
  private readonly hub = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly offset = new Vector3();

  constructor(
    city: Pick<CityData, "buildings" | "areas" | "bounds">,
    plan: LandmarkPlan,
    models: Models,
    surface: CitySurface,
    wallMaterial: Material,
    shadows: boolean,
    densePinnacles: boolean,
    {
      ownsGeometries = true,
      atlas,
      onMaterial,
      fountainSpray = true,
    }: {
      ownsGeometries?: boolean;
      atlas?: Texture;
      onMaterial?: (material: MeshStandardMaterial) => void;
      fountainSpray?: boolean;
    } = {},
  ) {
    let built = ownsGeometries
      ? undefined
      : findCachedLandmarks(city, plan, models, densePinnacles);
    if (!built) {
      built = buildLandmarks(city, plan, models, surface, densePinnacles);
      if (!ownsGeometries) {
        landmarkCache.push({
          ...built,
          buildings: city.buildings,
          areas: city.areas,
          models,
          densePinnacles,
          hiddenSize: plan.hidden.size,
          restyledSize: plan.restyled.size,
        });
        while (landmarkCache.length > LANDMARK_CACHE_LIMIT) landmarkCache.shift();
      }
    }

    if (built.solid) {
      const mesh = new Mesh(built.solid, wallMaterial);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      if (ownsGeometries) this.owned.push(built.solid);
    }
    if (built.atlas && atlas) {
      const atlasMaterial = new MeshStandardMaterial({
        map: atlas,
        roughness: 0.78,
        metalness: 0.05,
      });
      onMaterial?.(atlasMaterial);
      const mesh = new Mesh(built.atlas, atlasMaterial);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(atlasMaterial);
      if (ownsGeometries) this.owned.push(built.atlas);
    } else if (ownsGeometries && built.atlas) {
      built.atlas.dispose();
    }
    if (built.atlasGlow && atlas) {
      const atlasGlowMaterial = new MeshBasicMaterial({ map: atlas });
      const mesh = new Mesh(built.atlasGlow, atlasGlowMaterial);
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(atlasGlowMaterial);
      if (ownsGeometries) this.owned.push(built.atlasGlow);
    } else if (ownsGeometries && built.atlasGlow) {
      built.atlasGlow.dispose();
    }
    if (built.glass) {
      const glassMaterial = new MeshStandardMaterial({
        color: "#05080E",
        roughness: 0.14,
        metalness: 0.35,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      });
      onMaterial?.(glassMaterial);
      const mesh = new Mesh(built.glass, glassMaterial);
      mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(glassMaterial);
      if (ownsGeometries) this.owned.push(built.glass);
    }
    if (built.water) {
      const noise = waterNoiseTexture();
      const ramp = basinShoreTexture();
      this.basinWater = toonWaterMaterial(noise, ramp);
      const mesh = new Mesh(built.water, this.basinWater.material);
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(noise, ramp, this.basinWater.material);
      if (ownsGeometries) this.owned.push(built.water);
    }
    if (built.glow) {
      const glowMaterial = new MeshBasicMaterial({ vertexColors: true });
      const mesh = new Mesh(built.glow, glowMaterial);
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(glowMaterial);
      if (ownsGeometries) this.owned.push(built.glow);
    }
    if (built.fountainWater) {
      const noise = waterNoiseTexture();
      this.fountainWater = fountainWaterMaterial(noise);
      const mesh = new Mesh(built.fountainWater, this.fountainWater.material);
      mesh.renderOrder = 2;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
      this.owned.push(noise, this.fountainWater.material);
      if (ownsGeometries) this.owned.push(built.fountainWater);
    }
    this.fountainSpray = fountainSpray ? createFountainSpray(built.fountainPlacements) : undefined;
    if (this.fountainSpray) {
      this.root.add(this.fountainSpray.points);
      this.owned.push(this.fountainSpray);
    }
    if (built.eye) {
      this.mountEye(built.eye, shadows, ownsGeometries);
    }
  }

  animate(time: number): void {
    this.basinWater?.update(time);
    this.fountainWater?.update(time);
    this.fountainSpray?.update(time);
    if (!this.wheel || !this.pods) return;
    const angle = (time / EYE_TURN_SECONDS) * Math.PI * 2;
    this.wheel.rotation.x = angle;
    for (let i = 0; i < EYE_CAPSULES; i++) {
      const a = angle + (i / EYE_CAPSULES) * Math.PI * 2;
      this.offset.set(0, Math.cos(a) * EYE_POD_RADIUS + EYE_POD_DROP, Math.sin(a) * EYE_POD_RADIUS);
      this.matrix.makeTranslation(this.offset.add(this.hub));
      this.pods.setMatrixAt(i, this.matrix);
    }
    this.pods.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.root.clear();
  }

  private mountEye(eye: CachedEye, shadows: boolean, ownsGeometries: boolean): void {
    const group = new Group();
    group.position.set(eye.x, eye.base, -eye.y);
    group.rotation.y = eye.heading;
    this.root.add(group);
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      flatShading: true,
    });
    this.owned.push(material);
    if (eye.wheelGeometry) {
      const mesh = new Mesh(eye.wheelGeometry, material);
      mesh.position.copy(eye.wheelPosition);
      mesh.castShadow = shadows;
      group.add(mesh);
      this.wheel = mesh;
      this.hub.copy(eye.wheelPosition);
      if (ownsGeometries) this.owned.push(eye.wheelGeometry);
    }
    if (eye.podGeometry) {
      this.pods = new InstancedMesh(eye.podGeometry, material, EYE_CAPSULES);
      this.pods.frustumCulled = false;
      group.add(this.pods);
      if (ownsGeometries) this.owned.push(eye.podGeometry);
      this.animate(0);
    }
  }
}
