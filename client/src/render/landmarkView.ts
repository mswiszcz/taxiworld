import {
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
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { throughRiver, type CityData } from "@taxiworld/shared";
import type { CitySurface } from "./cityGeometry.ts";
import { PARAPET_RISE } from "./buildings/envelope.ts";
import { fountainSpots, riverFront, roofline, type LandmarkPlan } from "./landmarks.ts";
import { dressLandmark, landmarkSurface } from "./landmarkSurface.ts";
import { bakeModel, type BakedModel } from "./modelBake.ts";

const EYE = "london_eye";
const EYE_CAPSULES = 32;
const EYE_POD_RADIUS = 64;
const EYE_POD_DROP = 1.75;
const EYE_TURN_SECONDS = 240;
const PINNACLE_SPACING = { dense: 4, sparse: 9 };
const PINNACLE_SHAPE = new Vector3(1, 1.15, 1);
const TURRET_SHAPE = PINNACLE_SHAPE.clone().multiplyScalar(2.2);
const TURRET_SPACING = 35;
const UP = new Vector3(0, 1, 0);
const UNIT = new Vector3(1, 1, 1);

type Models = ReadonlyMap<string, Object3D>;

function dressed(model: Object3D): BakedModel {
  const baked = bakeModel(model, { surfaceOf: landmarkSurface });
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

export class LandmarkView {
  readonly root = new Group();
  private readonly owned: (BufferGeometry | Material)[] = [];
  private wheel: Object3D | undefined;
  private pods: InstancedMesh | undefined;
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
  ) {
    const solid: BufferGeometry[] = [];
    const glow: BufferGeometry[] = [];
    const cache = new Map<string, BakedModel>();
    const collect = (
      name: string,
      x: number,
      base: number,
      y: number,
      heading: number,
      scale = UNIT,
    ) => {
      const model = models.get(name);
      if (!model) return;
      let baked = cache.get(name);
      if (!baked) {
        baked = dressed(model);
        cache.set(name, baked);
      }
      if (baked.solid) solid.push(placed(baked.solid, x, base, y, heading, scale));
      if (baked.glow) glow.push(placed(baked.glow, x, base, y, heading, scale));
    };

    for (const placement of plan.models) {
      const [x, y] = placement.position;
      if (placement.model === EYE)
        this.addEye(models.get(EYE), x, placement.base, y, placement.heading, solid, shadows);
      else collect(placement.model, x, placement.base, y, placement.heading);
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
          collect("palace_pinnacle", x, top, y, 0, TURRET_SHAPE);
        }
      }
    }

    for (const spot of fountainSpots(city.areas)) {
      const level = surface.waterLevel(spot.water.polygon);
      const scale = new Vector3().setScalar(spot.scale);
      collect("fountain", spot.position[0], level, spot.position[1], 0, scale);
    }

    for (const baked of cache.values()) {
      baked.solid?.dispose();
      baked.glow?.dispose();
    }
    this.addMerged(solid, wallMaterial, shadows);
    const glowMaterial = new MeshBasicMaterial({ vertexColors: true });
    this.owned.push(glowMaterial);
    this.addMerged(glow, glowMaterial, false);
  }

  animate(time: number): void {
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

  private addMerged(parts: BufferGeometry[], material: Material, shadows: boolean): void {
    if (parts.length === 0) return;
    const merged = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!merged) return;
    merged.computeBoundingSphere();
    const mesh = new Mesh(merged, material);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.matrixAutoUpdate = false;
    this.root.add(mesh);
    this.owned.push(merged);
  }

  private addEye(
    model: Object3D | undefined,
    x: number,
    base: number,
    y: number,
    heading: number,
    solid: BufferGeometry[],
    shadows: boolean,
  ): void {
    const frame = model?.getObjectByName("eye_frame");
    const wheel = model?.getObjectByName("eye_wheel");
    const capsule = model?.getObjectByName("eye_capsule");
    if (!frame || !wheel || !capsule) return;
    const frameBaked = dressed(frame).solid;
    if (frameBaked) {
      solid.push(placed(frameBaked, x, base, y, heading));
      frameBaked.dispose();
    }
    const group = new Group();
    group.position.set(x, base, -y);
    group.rotation.y = heading;
    this.root.add(group);
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.5,
      flatShading: true,
    });
    this.owned.push(material);
    const wheelGeometry = bakeModel(wheel, { local: true, glowSplit: false }).solid;
    if (wheelGeometry) {
      const mesh = new Mesh(wheelGeometry, material);
      mesh.position.copy(wheel.position);
      mesh.castShadow = shadows;
      group.add(mesh);
      this.wheel = mesh;
      this.hub.copy(wheel.position);
      this.owned.push(wheelGeometry);
    }
    const podGeometry = bakeModel(capsule, { local: true, glowSplit: false }).solid;
    if (podGeometry) {
      this.pods = new InstancedMesh(podGeometry, material, EYE_CAPSULES);
      this.pods.frustumCulled = false;
      group.add(this.pods);
      this.owned.push(podGeometry);
      this.animate(0);
    }
  }
}
