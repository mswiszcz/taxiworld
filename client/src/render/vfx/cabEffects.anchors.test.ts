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
import { DOUBLE_DECKER_SCALE, cabBox } from "../cabSize.ts";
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
const HOVER = 0.15;
const FLAME_MESHES = 2;

const drifting: CabFx = {
  smokeRate: 34,
  sparkRate: 0,
  driftTier: 0,
  skidding: true,
  marking: true,
  ignited: false,
  onset: false,
  landedAfter: 0,
  boost: false,
  trailReach: 0,
  airborne: false,
  speedLines: 0,
};
const boosting: CabFx = { ...drifting, smokeRate: 0, skidding: false, marking: false, boost: true };
const trailing: CabFx = {
  ...drifting,
  smokeRate: 0,
  skidding: false,
  marking: false,
  trailReach: 10,
};
const quiet: CabFx = { ...drifting, smokeRate: 0, skidding: false, marking: false };

const camera = new PerspectiveCamera();
camera.position.set(0, 20, 20);

function effectsFor(car: CarId, exhaust = 0): CabEffects {
  const effects = new CabEffects(
    selectQuality(DESKTOP),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    false,
  );
  effects.setCab(car, exhaust);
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

const flamesOf = (effects: CabEffects): Vector3[] =>
  instancesOf(effects, (mesh) => mesh.geometry.type === "ConeGeometry");

const sparksOf = (effects: CabEffects): Vector3[] =>
  instancesOf(effects, (mesh) => mesh.geometry.type === "BoxGeometry");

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

const mean = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;

const nodeAt = (car: CarId, name: string): Vector3 =>
  (models.get(car) as Object3D).getObjectByName(name)!.getWorldPosition(new Vector3());

function rivalAt(car: CarId, x: number, over: Partial<RemoteSource> = {}): RemoteSource {
  return {
    net: 1,
    x,
    y: 0,
    z: 0,
    heading: 0,
    vx: PACE,
    vy: 0,
    car,
    effects: ["overdrive"],
    look: { trail: undefined },
    ...over,
  };
}

function ribbonHead(effects: CabEffects, car: CarId, over: Partial<RemoteSource> = {}): number {
  let x = 0;
  for (let t = 0; t < 0.3; t += STEP) {
    x = -20 + t * PACE;
    effects.watchRemotes([rivalAt(car, x, over)], () => 0);
    effects.update(POSE, quiet, STEP, camera, 900);
  }
  return Math.max(...ribbonVertices(effects).map((at) => at.x)) - x;
}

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

    it("starts the flames behind the rear face", () => {
      const effects = effectsFor(car);
      play(effects, boosting, 0.2);
      const flames = flamesOf(effects);
      expect(flames.length).toBeGreaterThan(0);
      for (const at of flames) {
        expect(at.x).toBeLessThanOrEqual(rear() + 0.001);
        expect(at.x).toBeGreaterThan(rear() - 0.15);
      }
    });

    it("starts the smoke at the rear tyres", () => {
      const effects = effectsFor(car);
      play(effects, drifting, 0.1);
      const wheels = ["wheel_rl", "wheel_rr"].map((name) => nodeAt(car, name));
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

    it("starts a remote ribbon at its own tail", () => {
      const head = ribbonHead(effectsFor("cabbie"), car);
      expect(Math.abs(head - rear())).toBeLessThan(REAR_TOLERANCE);
    });

    it("starts a remote double-decker wider", () => {
      const plain = ribbonHead(effectsFor("cabbie"), car);
      const decker = ribbonHead(effectsFor("cabbie"), car, {
        effects: ["overdrive", "juggernaut"],
      });
      expect(decker).toBeLessThan(plain);
      expect(decker / plain).toBeCloseTo(DOUBLE_DECKER_SCALE, 1);
    });
  });

  describe("with a ribbon on the ground", () => {
    it("lies on the road", () => {
      const effects = effectsFor("limo");
      for (let t = 0; t < 0.5; t += STEP) {
        effects.update({ ...POSE, x: t * PACE }, trailing, STEP, camera, 900);
      }
      expect(mean(ribbonVertices(effects).map((at) => at.y))).toBeCloseTo(HOVER, 1);
    });
  });

  describe("with a ribbon in the air", () => {
    it("rides at the tail light height", () => {
      const effects = effectsFor("limo");
      for (let t = 0; t < 1; t += STEP) {
        effects.update(
          { ...POSE, x: t * PACE },
          { ...trailing, airborne: true },
          STEP,
          camera,
          900,
        );
      }
      expect(mean(ribbonVertices(effects).map((at) => at.y))).toBeCloseTo(
        nodeAt("limo", "fx_tail_l").y,
        1,
      );
    });
  });

  describe("with the oval exhaust variant", () => {
    it("draws one flame on a single pipe", () => {
      const twin = effectsFor("cabbie", 0);
      const oval = effectsFor("cabbie", 1);
      play(twin, boosting, 0.2);
      play(oval, boosting, 0.2);
      expect(flamesOf(twin)).toHaveLength(2 * FLAME_MESHES);
      expect(flamesOf(oval)).toHaveLength(FLAME_MESHES);
    });
  });

  describe("with a cab swapped mid-life", () => {
    it("moves the flames to the new exhaust", () => {
      const effects = effectsFor("tuktuk");
      play(effects, boosting, 0.2);
      const before = flamesOf(effects)[0]!.x;
      effects.setCab("limo", 0);
      play(effects, boosting, STEP);
      expect(flamesOf(effects)[0]!.x).toBeLessThan(before - 1);
    });

    it("moves the smoke to the new tyres", () => {
      const effects = effectsFor("limo");
      effects.setCab("tuktuk", 0);
      play(effects, drifting, 0.1);
      const wheel = nodeAt("tuktuk", "wheel_rl");
      for (const puff of instancesOf(
        effects,
        (mesh) => mesh.material instanceof MeshLambertMaterial,
      )) {
        expect(Math.abs(puff.x - wheel.x)).toBeLessThan(0.9);
      }
    });
  });

  describe("with a long and a short body", () => {
    it("spreads landing dust to the body", () => {
      const reach = (car: CarId): number => {
        const effects = effectsFor(car);
        effects.update(POSE, { ...quiet, landedAfter: 1 }, 1e-6, camera, 900);
        const dust = instancesOf(effects, (mesh) => mesh.material instanceof MeshLambertMaterial);
        return Math.max(...dust.map((at) => Math.abs(at.x)));
      };
      const ratio = nodeAt("limo", "fx_tail_l").x / nodeAt("tuktuk", "fx_tail_l").x;
      expect(reach("limo") / reach("tuktuk")).toBeCloseTo(ratio, 1);
    });
  });

  describe("with a double-decker body", () => {
    it("scrapes from the scaled nose", () => {
      const nose = (scale: number): number => {
        const effects = effectsFor("limo");
        effects.bodyScale = scale;
        effects.scrape({ ...POSE, vx: 0, vy: 0 }, 20, { x: 0, y: -1 });
        effects.update(POSE, quiet, 1e-6, camera, 900);
        return mean(sparksOf(effects).map((at) => at.x));
      };
      expect(nose(DOUBLE_DECKER_SCALE) / nose(1)).toBeCloseTo(DOUBLE_DECKER_SCALE, 3);
    });

    it("scales the flame start with the body", () => {
      const plain = effectsFor("limo");
      const decker = effectsFor("limo");
      decker.bodyScale = DOUBLE_DECKER_SCALE;
      play(plain, boosting, 0.2);
      play(decker, boosting, 0.2);
      expect(flamesOf(decker)[0]!.x / flamesOf(plain)[0]!.x).toBeCloseTo(DOUBLE_DECKER_SCALE, 3);
    });
  });
});
