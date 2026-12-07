import { CAR_IDS, mulberry32, type CarId } from "@taxiworld/shared";
import {
  BufferGeometry,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Vector3,
  type Object3D,
} from "three";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cabBox } from "../cabSize.ts";
import { carModel } from "../models/testModels.ts";
import { Particles } from "../particles.ts";
import { selectQuality } from "../quality.ts";
import { CabEffects } from "./cabEffects.ts";
import type { CabFx } from "./cabFx.ts";
import type { RemoteSource } from "./remoteTrails.ts";

const models = vi.hoisted(() => new Map<string, unknown>());

vi.mock("../models/library.ts", () => ({
  modelNode: (file: string) => models.get(file),
}));

const STEP = 1 / 60;
const DESKTOP = { coarsePointer: false, memoryGb: 16, cores: 8 };
const POSE = { x: 0, y: 0, z: 0, heading: 0 };
const REAR_TOLERANCE = 0.4;
const PACE = 30;

const drifting: CabFx = {
  smokeRate: 34,
  sparkRate: 0,
  skidding: true,
  dashed: false,
  onset: false,
  landedAfter: 0,
  boost: false,
  trailReach: 0,
  airborne: false,
  speedLines: 0,
};
const boosting: CabFx = { ...drifting, smokeRate: 0, skidding: false, boost: true };
const trailing: CabFx = { ...drifting, smokeRate: 0, skidding: false, trailReach: 10 };

const camera = new PerspectiveCamera();
camera.position.set(0, 20, 20);

function effectsFor(car: CarId): CabEffects {
  const effects = new CabEffects(
    selectQuality(DESKTOP),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    false,
  );
  effects.setCab(car);
  return effects;
}

function play(effects: CabEffects, fx: CabFx, seconds: number): void {
  for (let t = 0; t < seconds; t += STEP) effects.update(POSE, fx, STEP, camera, 900);
}

function instancesOf(effects: CabEffects, test: (mesh: Mesh) => boolean): Vector3[] {
  const found: Vector3[] = [];
  effects.root.traverse((child) => {
    if (!(child instanceof InstancedMesh) || !test(child)) return;
    for (let i = 0; i < child.count; i++) {
      const at = child.instanceMatrix.array;
      found.push(new Vector3(at[i * 16 + 12], at[i * 16 + 13], at[i * 16 + 14]));
    }
  });
  return found;
}

function ribbonVertices(effects: CabEffects): Vector3[] {
  const found: Vector3[] = [];
  effects.root.traverse((child) => {
    const colours =
      child instanceof Mesh && (child.geometry as BufferGeometry).getAttribute("color");
    if (!(child instanceof Mesh) || !colours || child instanceof InstancedMesh) return;
    const positions = child.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const at = new Vector3().fromBufferAttribute(positions, i);
      if (at.lengthSq() > 0) found.push(at);
    }
  });
  return found;
}

const worldOf = (model: Object3D, name: string): Vector3 =>
  model.getObjectByName(name)!.getWorldPosition(new Vector3());

describe("CabEffects anchors", () => {
  beforeAll(async () => {
    for (const id of CAR_IDS) models.set(id, await carModel(id));
  });

  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe.each(CAR_IDS)("with the %s", (car) => {
    const rear = () => cabBox(models.get(car) as Object3D).min.x;

    it("starts the flames at or behind the rear face", () => {
      const effects = effectsFor(car);
      play(effects, boosting, 0.2);
      const flames = instancesOf(effects, (mesh) => mesh.geometry.type === "ConeGeometry");
      expect(flames).toHaveLength(4);
      for (const at of flames) {
        expect(at.x).toBeLessThanOrEqual(rear() + 0.001);
        expect(at.x).toBeGreaterThan(rear() - 0.15);
      }
    });

    it("starts the smoke at the rear tyres", () => {
      const effects = effectsFor(car);
      play(effects, drifting, 0.1);
      const wheels = ["wheel_rl", "wheel_rr"].map((name) =>
        worldOf(models.get(car) as Object3D, name),
      );
      const puffs = instancesOf(effects, (mesh) => mesh.material instanceof MeshLambertMaterial);
      expect(puffs.length).toBeGreaterThan(0);
      for (const puff of puffs) {
        const nearest = Math.min(
          ...wheels.map((wheel) => Math.hypot(puff.x - wheel.x, puff.z - wheel.z)),
        );
        expect(nearest).toBeLessThan(0.9);
      }
    });

    it("starts the ribbons at the tail lights", () => {
      const effects = effectsFor(car);
      let x = 0;
      for (let t = 0; t < 0.3; t += STEP) {
        x = t * PACE;
        effects.update({ ...POSE, x }, trailing, STEP, camera, 900);
      }
      const vertices = ribbonVertices(effects);
      expect(vertices.length).toBeGreaterThan(0);
      const head = Math.max(...vertices.map((at) => at.x));
      expect(Math.abs(head - (x + rear()))).toBeLessThan(REAR_TOLERANCE);
      expect(Math.min(...vertices.map((at) => at.z))).toBeLessThan(-0.3);
      expect(Math.max(...vertices.map((at) => at.z))).toBeGreaterThan(0.3);
    });

    it("starts a remote cab's ribbon at its own tail", () => {
      const effects = effectsFor("cabbie");
      const rival = (x: number): RemoteSource => ({
        net: 1,
        x,
        y: 0,
        z: 0,
        heading: 0,
        vx: PACE,
        vy: 0,
        car,
        effects: ["turbo"],
        look: { trail: undefined },
      });
      let x = -20;
      for (let t = 0; t < 0.3; t += STEP) {
        x = -20 + t * PACE;
        effects.watchRemotes([rival(x)], () => 0);
        effects.update(POSE, { ...drifting, smokeRate: 0, skidding: false }, STEP, camera, 900);
      }
      const vertices = ribbonVertices(effects);
      expect(vertices.length).toBeGreaterThan(0);
      const head = Math.max(...vertices.map((at) => at.x));
      expect(Math.abs(head - (x + rear()))).toBeLessThan(REAR_TOLERANCE);
    });
  });
});
