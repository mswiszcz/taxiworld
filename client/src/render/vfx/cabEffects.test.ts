import { mulberry32 } from "@taxiworld/shared";
import { InstancedMesh, PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Particles } from "../particles.ts";
import { selectQuality } from "../quality.ts";
import { CabEffects } from "./cabEffects.ts";
import type { CabFx } from "./cabFx.ts";

const STEP = 1 / 60;

const drifting: CabFx = {
  smokeRate: 34,
  sparkRate: 120,
  skidding: true,
  dashed: false,
  landedAfter: 0,
  boost: false,
  streaks: 0,
  speedLines: 0,
};

const landing: CabFx = { ...drifting, smokeRate: 0, skidding: false, landedAfter: 1 };

const pose = { x: 0, y: 0, z: 0, heading: 0 };

const DESKTOP = { coarsePointer: false, memoryGb: 16, cores: 8 };
const LOW = { coarsePointer: true, memoryGb: 2, cores: 2 };

function effectsFor(reducedMotion: boolean, device = DESKTOP): CabEffects {
  return new CabEffects(
    selectQuality(device),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    reducedMotion,
  );
}

function play(effects: CabEffects, fx: CabFx, seconds: number): number {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 20, 20);
  for (let t = 0; t < seconds; t += STEP) effects.update(pose, fx, STEP, camera, 900);
  return effects.count;
}

function smokeAfter(reducedMotion: boolean, fx: CabFx, seconds: number): number {
  return play(effectsFor(reducedMotion), fx, seconds);
}

describe("CabEffects smoke", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when drifting", () => {
    it("trails clumps behind the cab", () => {
      expect(smokeAfter(false, drifting, 0.5)).toBeGreaterThan(0);
    });
  });

  describe("on a low profile under heavy smoke", () => {
    it("keeps the clumps it spawns", () => {
      const heavy = { ...drifting, sparkRate: 0, smokeRate: 600 };
      const lowSlots = Math.ceil(200 * selectQuality(LOW).vfx);
      expect(play(effectsFor(false, LOW), heavy, 1)).toBeGreaterThan(lowSlots);
    });
  });

  describe("with reduced motion", () => {
    it("makes fewer tyre clumps", () => {
      const calm = smokeAfter(true, drifting, 0.5);
      expect(calm).toBeGreaterThan(0);
      expect(calm).toBeLessThan(smokeAfter(false, drifting, 0.5));
    });

    it("makes a smaller landing ring", () => {
      const calm = smokeAfter(true, landing, STEP);
      expect(calm).toBeGreaterThan(0);
      expect(calm).toBeLessThan(smokeAfter(false, landing, STEP));
    });
  });
});

const quiet: CabFx = { ...drifting, smokeRate: 0, sparkRate: 0, skidding: false };

describe("CabEffects drift sparks", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when sparks are due", () => {
    it("emits streaks from the rear tyres", () => {
      const withSparks = smokeAfter(false, { ...drifting, smokeRate: 0 }, 0.2);
      expect(withSparks).toBeGreaterThan(0);
      expect(smokeAfter(false, quiet, 0.2)).toBe(0);
    });
  });

  describe("with reduced motion", () => {
    it("emits fewer sparks", () => {
      const fx = { ...drifting, smokeRate: 0 };
      const calm = smokeAfter(true, fx, 0.2);
      expect(calm).toBeGreaterThan(0);
      expect(calm).toBeLessThan(smokeAfter(false, fx, 0.2));
    });
  });

  describe("when the cab scrapes a wall", () => {
    it("sprays sparks once", () => {
      const effects = effectsFor(false);
      effects.scrape(pose, 20);
      expect(play(effects, quiet, STEP)).toBeGreaterThan(0);
    });

    it("sprays a cone of varied streaks", () => {
      const effects = effectsFor(false);
      effects.scrape(pose, 25);
      play(effects, quiet, STEP);
      const streaks = effects.root.children.find(
        (child): child is InstancedMesh =>
          child instanceof InstancedMesh &&
          child.geometry.type === "BoxGeometry" &&
          child.count > 0,
      )!;
      const directions: Vector3[] = [];
      const lengths: number[] = [];
      for (let i = 0; i < streaks.count; i++) {
        const e = streaks.instanceMatrix.array.slice(i * 16, i * 16 + 16);
        const axis = new Vector3(e[8], e[9], e[10]);
        if (axis.lengthSq() === 0) continue;
        lengths.push(axis.length());
        directions.push(axis.normalize());
      }
      const spread = Math.max(...directions.map((d) => d.angleTo(directions[0]!)));
      expect(spread).toBeGreaterThan(0.5);
      expect(Math.max(...lengths) / Math.min(...lengths)).toBeGreaterThan(1.5);
    });
  });
});

describe("CabEffects boost", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("when boost starts", () => {
    it("exposes the onset for one frame", () => {
      const effects = effectsFor(false);
      const boosting: CabFx = { ...quiet, boost: true, dashed: true };
      play(effects, boosting, STEP);
      expect(effects.boostOnset).toBe(true);
      play(effects, { ...boosting, dashed: false }, STEP);
      expect(effects.boostOnset).toBe(false);
    });
  });
});
