import { mulberry32 } from "@taxiworld/shared";
import {
  BoxGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Vector3,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Particles } from "../particles.ts";
import { selectQuality } from "../quality.ts";
import { shatterChunks } from "../shatter.ts";
import { CabEffects, landingChunkCount } from "./cabEffects.ts";
import type { CabFx } from "./cabFx.ts";
import { liveCost } from "./fxCost.ts";
import type { PoolReport } from "./fxDirector.ts";
import type { RemoteSource } from "./remoteTrails.ts";

const STEP = 1 / 60;
const FLAME_CALLS = 2;

const drifting: CabFx = {
  smokeRate: 34,
  dustRate: 30,
  sparkRate: 120,
  driftTier: 0,
  skidding: true,
  marking: true,
  markStrength: 0.85,
  ignited: false,
  onset: false,
  landedAfter: 0,
  boost: false,
  trailReach: 0,
  airborne: false,
  speedLines: 0,
};

const landing: CabFx = {
  ...drifting,
  smokeRate: 0,
  dustRate: 0,
  sparkRate: 0,
  skidding: false,
  marking: false,
  landedAfter: 1,
};

const pose = { x: 0, y: 0, z: 0, heading: 0 };
const LEFT_WALL = { x: 0, y: -1 };

const DESKTOP = { coarsePointer: false, memoryGb: 16, cores: 8 };
const PHONE = { coarsePointer: true, memoryGb: 8, cores: 8 };
const LOW = { coarsePointer: true, memoryGb: 2, cores: 2 };
const PROFILES = [
  ["desktop", DESKTOP],
  ["phone", PHONE],
  ["low", LOW],
] as const;

function effectsFor(reducedMotion: boolean, device = DESKTOP): CabEffects {
  return new CabEffects(
    selectQuality(device),
    new Particles(undefined, mulberry32(1)),
    mulberry32(1),
    reducedMotion,
  );
}

function poolOf(effects: CabEffects, label: string): PoolReport {
  return effects.director.report().find((entry) => entry.label === label)!;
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

    it("sprays ground dust at the rear tyres on its own", () => {
      const dusty = { ...drifting, smokeRate: 0, sparkRate: 0 };
      expect(smokeAfter(false, dusty, 0.5)).toBeGreaterThan(0);
      expect(smokeAfter(false, { ...dusty, dustRate: 0 }, 0.5)).toBe(0);
      expect(smokeAfter(true, dusty, 0.5)).toBeLessThan(smokeAfter(false, dusty, 0.5));
    });

    it("throws ground dust outward opposite the turn and arcs it back down", () => {
      const dustMesh = (effects: CabEffects): InstancedMesh => {
        let mesh: InstancedMesh | undefined;
        effects.root.traverse((child) => {
          if (child instanceof InstancedMesh && child.material instanceof MeshLambertMaterial) {
            mesh = child;
          }
        });
        return mesh!;
      };
      const meanPos = (mesh: InstancedMesh): { y: number; z: number } => {
        let sumY = 0;
        let sumZ = 0;
        for (let i = 0; i < mesh.count; i++) {
          sumY += mesh.instanceMatrix.array[i * 16 + 13]!;
          sumZ += mesh.instanceMatrix.array[i * 16 + 14]!;
        }
        return { y: sumY / mesh.count, z: sumZ / mesh.count };
      };
      const burstAfter = (lateralSpeed: number, holdSeconds: number) => {
        const effects = effectsFor(false);
        const camera = new PerspectiveCamera();
        camera.position.set(0, 20, 20);
        const dusty = { ...drifting, smokeRate: 0, sparkRate: 0, dustRate: 90, lateralSpeed };
        for (let t = 0; t < 0.05; t += STEP) effects.update(pose, dusty, STEP, camera, 900);
        const mesh = dustMesh(effects);
        const start = meanPos(mesh);
        for (let t = 0; t < holdSeconds; t += STEP) effects.update(pose, quiet, STEP, camera, 900);
        return { start, end: meanPos(mesh) };
      };

      expect(burstAfter(-10, 0.15).end.z).toBeGreaterThan(0.4);
      expect(burstAfter(10, 0.15).end.z).toBeLessThan(-0.4);

      const peak = burstAfter(-10, 0.1);
      const settled = burstAfter(-10, 0.28);
      expect(peak.end.y).toBeGreaterThan(peak.start.y);
      expect(settled.end.y).toBeLessThan(peak.end.y);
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

const quiet: CabFx = {
  ...drifting,
  smokeRate: 0,
  dustRate: 0,
  sparkRate: 0,
  skidding: false,
  marking: false,
};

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
      effects.scrape({ ...pose, vx: 0, vy: 0 }, 20, LEFT_WALL);
      expect(play(effects, quiet, STEP)).toBeGreaterThan(0);
    });

    it("sprays a cone of varied streaks", () => {
      const effects = effectsFor(false);
      effects.scrape({ ...pose, vx: 0, vy: 0 }, 25, LEFT_WALL);
      play(effects, quiet, STEP);
      let streaks: InstancedMesh | undefined;
      effects.root.traverse((child) => {
        if (child instanceof InstancedMesh && child.geometry.type === "BoxGeometry")
          streaks = child;
      });
      const directions: Vector3[] = [];
      const lengths: number[] = [];
      for (let i = 0; i < streaks!.count; i++) {
        const e = streaks!.instanceMatrix.array.slice(i * 16, i * 16 + 16);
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

  describe("when the cab scrapes a wall at speed", () => {
    const sparksAfter = (
      seconds: number,
      velocity: { vx: number; vy: number },
      wall = LEFT_WALL,
    ): Vector3[] => {
      const effects = effectsFor(false);
      effects.scrape({ ...pose, ...velocity }, 30, wall);
      play(effects, quiet, seconds);
      const found: Vector3[] = [];
      effects.root.traverse((child) => {
        if (!(child instanceof InstancedMesh) || child.geometry.type !== "BoxGeometry") return;
        for (let i = 0; i < child.count; i++) {
          const e = child.instanceMatrix.array;
          found.push(new Vector3(e[i * 16 + 12], e[i * 16 + 13], e[i * 16 + 14]));
        }
      });
      return found;
    };
    const mean = (points: Vector3[], axis: "x" | "z"): number =>
      points.reduce((sum, point) => sum + point[axis], 0) / points.length;
    const along = { vx: 30, vy: 0 };

    it("draws thicker streaks than a car clash", () => {
      const thickest = (effects: CabEffects): number => {
        play(effects, quiet, STEP);
        let widest = 0;
        effects.root.traverse((child) => {
          if (!(child instanceof InstancedMesh) || child.geometry.type !== "BoxGeometry") return;
          const matrix = new Matrix4();
          for (let i = 0; i < child.count; i++) {
            child.getMatrixAt(i, matrix);
            widest = Math.max(widest, new Vector3().setFromMatrixScale(matrix).x);
          }
        });
        return widest;
      };
      const scraped = effectsFor(false);
      scraped.scrape({ ...pose, ...along }, 30, LEFT_WALL);
      const clashed = effectsFor(false);
      clashed.clash({ x: 3, y: 1, z: 0, vx: 0, vy: 0 }, 30);
      expect(thickest(scraped)).toBeGreaterThan(thickest(clashed) * 2);
    });

    it("sparks from the wall-side corner", () => {
      expect(mean(sparksAfter(STEP, along), "z")).toBeLessThan(-0.5);
      expect(mean(sparksAfter(STEP, along, { x: 0, y: 1 }), "z")).toBeGreaterThan(0.5);
    });

    it("carries the cab's pace along the wall", () => {
      const still = mean(sparksAfter(0.1, { vx: 0, vy: 0 }), "x");
      expect(mean(sparksAfter(0.1, along), "x") - still).toBeCloseTo(30 * 0.1, 0);
    });

    it("drops the pace into the wall", () => {
      const glancing = sparksAfter(0.1, { vx: 30, vy: 12 });
      const straight = sparksAfter(0.1, along);
      expect(mean(glancing, "z")).toBeCloseTo(mean(straight, "z"), 6);
    });

    it("throws no spark into the wall", () => {
      const corner = Math.max(...sparksAfter(STEP, along).map((at) => -at.z));
      for (const at of sparksAfter(0.1, along)) expect(-at.z).toBeLessThanOrEqual(corner + 1e-6);
    });

    it("keeps most sparks in the air for 0.55 s", () => {
      expect(sparksAfter(0.55, along).length).toBeGreaterThan(sparksAfter(STEP, along).length / 2);
    });
  });

  describe("with a debris puff from a moving smasher", () => {
    it("carries the dust along with it", () => {
      const meanNorth = (vy: number): number => {
        const effects = effectsFor(false);
        effects.debrisPuff(0, 0, 0, { vx: 0, vy });
        play(effects, quiet, 0.2);
        const north: number[] = [];
        effects.root.traverse((child) => {
          if (!(child instanceof InstancedMesh) || child.geometry.type === "BoxGeometry") return;
          for (let i = 0; i < child.count; i++)
            north.push(-child.instanceMatrix.array[i * 16 + 14]!);
        });
        return north.reduce((sum, y) => sum + y, 0) / north.length;
      };
      expect(meanNorth(30) - meanNorth(0)).toBeGreaterThan(2);
    });
  });

  describe("when another car clashes with the cab", () => {
    const contact = { x: 3, y: 1, z: 0, vx: 0, vy: 0 };

    it("sprays sparks once", () => {
      const effects = effectsFor(false);
      effects.clash(contact, 12);
      expect(play(effects, quiet, STEP)).toBeGreaterThan(0);
    });

    it("sprays fewer sparks than a wall scrape", () => {
      const clashed = effectsFor(false);
      clashed.clash(contact, 25);
      const scraped = effectsFor(false);
      scraped.scrape({ ...pose, vx: 0, vy: 0 }, 25, LEFT_WALL);
      expect(play(clashed, quiet, STEP)).toBeLessThan(play(scraped, quiet, STEP));
    });

    it("sprays every way round the contact", () => {
      const effects = effectsFor(false);
      effects.clash(contact, 12);
      play(effects, quiet, STEP);
      const sides = new Set<string>();
      effects.root.traverse((child) => {
        if (!(child instanceof InstancedMesh) || child.geometry.type !== "BoxGeometry") return;
        for (let i = 0; i < child.count; i++) {
          const e = child.instanceMatrix.array.slice(i * 16, i * 16 + 16);
          if (e[8] === 0 && e[10] === 0) continue;
          sides.add(`${Math.sign(e[8]!)}:${Math.sign(e[10]!)}`);
        }
      });
      expect(sides.size).toBe(4);
    });

    it("carries the crash's speed", () => {
      const meanAlong = (vx: number): number => {
        const effects = effectsFor(false);
        effects.clash({ ...contact, vx }, 12);
        play(effects, quiet, 0.1);
        const along: number[] = [];
        effects.root.traverse((child) => {
          if (!(child instanceof InstancedMesh) || child.geometry.type !== "BoxGeometry") return;
          for (let i = 0; i < child.count; i++)
            along.push(child.instanceMatrix.array[i * 16 + 12]!);
        });
        return along.reduce((sum, x) => sum + x, 0) / along.length;
      };
      expect(meanAlong(30) - meanAlong(0)).toBeCloseTo(30 * 0.1, 0);
    });

    it("still sparks at a gentle closing speed", () => {
      const effects = effectsFor(false);
      effects.clash(contact, 0);
      expect(play(effects, quiet, STEP)).toBeGreaterThan(0);
    });
  });
});

describe("CabEffects trails", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  const camera = new PerspectiveCamera();
  camera.position.set(0, 5, 0);

  const remote = (net: number, over: Partial<RemoteSource> = {}): RemoteSource => ({
    net,
    x: -20,
    y: 0,
    z: 0,
    heading: 0,
    vx: 30,
    vy: 0,
    car: "cabbie",
    effects: ["overdrive"],
    look: { trail: undefined },
    ...over,
  });

  function visibleMeshes(effects: CabEffects): number {
    let meshes = 0;
    effects.root.traverseVisible((object) => {
      if (object instanceof Mesh && object.geometry.getAttribute("color")) meshes++;
    });
    return meshes;
  }

  function trailsOf(effects: CabEffects, fx: CabFx, remotes: RemoteSource[]): void {
    for (let t = 0; t < 0.5; t += STEP) {
      const moved = remotes.map((cab) => ({ ...cab, x: cab.x + t * 30 }));
      effects.watchRemotes(moved, () => 0);
      effects.update({ ...pose, x: t * 30 }, fx, STEP, camera, 900);
    }
  }

  describe("when nothing is earned", () => {
    it("draws no trail", () => {
      const effects = effectsFor(false);
      trailsOf(effects, quiet, [remote(1, { effects: [], vx: 10 })]);
      expect(visibleMeshes(effects)).toBe(0);
    });
  });

  describe("when a remote cab boosts nearby", () => {
    it("draws a ribbon without a local trail", () => {
      const effects = effectsFor(false);
      trailsOf(effects, quiet, [remote(1)]);
      expect(visibleMeshes(effects)).toBeGreaterThan(0);
    });

    it("shares the local cab's single mesh", () => {
      const own = effectsFor(false);
      trailsOf(own, { ...quiet, trailReach: 10 }, []);
      const both = effectsFor(false);
      trailsOf(both, { ...quiet, trailReach: 10 }, [remote(1), remote(2, { y: 4 })]);
      expect(visibleMeshes(both)).toBe(visibleMeshes(own));
    });
  });

  describe("when the local cab is teleported", () => {
    it("draws no streak from the old position", () => {
      const effects = effectsFor(false);
      const boosting = { ...quiet, trailReach: 10 };
      for (let t = 0; t < 0.5; t += STEP) {
        effects.update({ ...pose, x: t * 30 }, boosting, STEP, camera, 900);
      }
      effects.teleported();
      effects.update({ ...pose, x: 500 }, boosting, STEP, camera, 900);
      expect(visibleMeshes(effects)).toBe(0);
    });
  });

  describe("when a remote cab boosts out of range", () => {
    it("draws no ribbon", () => {
      const effects = effectsFor(false);
      trailsOf(effects, quiet, [remote(1, { x: -90 })]);
      expect(visibleMeshes(effects)).toBe(0);
    });
  });
});

describe("CabEffects secondary beats", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => context }),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  describe("with a landing impact", () => {
    it("gives six to ten chunks on desktop", () => {
      expect(landingChunkCount(0, 1)).toBeGreaterThanOrEqual(6);
      expect(landingChunkCount(1, 1)).toBeLessThanOrEqual(10);
    });

    it("grows with the impact", () => {
      expect(landingChunkCount(0.8, 1)).toBeGreaterThan(landingChunkCount(0.2, 1));
    });

    it("shrinks with the quality profile", () => {
      expect(landingChunkCount(1, selectQuality(LOW).vfx)).toBeLessThan(landingChunkCount(1, 1));
      expect(landingChunkCount(0, selectQuality(LOW).vfx)).toBeGreaterThan(0);
    });
  });

  describe("when the cab lands", () => {
    it("rings the ground and throws chunks", () => {
      const effects = effectsFor(false);
      play(effects, landing, STEP);
      expect(effects.rings.count).toBe(1);
      expect(effects.debris.count).toBe(landingChunkCount(1 / 1.5, 1));
    });

    it("scales the chunks to the low profile", () => {
      const effects = effectsFor(false, LOW);
      play(effects, landing, STEP);
      expect(effects.debris.count).toBe(landingChunkCount(1 / 1.5, selectQuality(LOW).vfx));
    });

    it("draws them only while they live", () => {
      const effects = effectsFor(false);
      expect(effects.debris.mesh.visible).toBe(false);
      play(effects, landing, STEP);
      expect(effects.debris.mesh.visible).toBe(true);
      expect(effects.rings.mesh.visible).toBe(true);
      play(effects, quiet, 2);
      expect(effects.debris.mesh.visible).toBe(false);
      expect(effects.rings.mesh.visible).toBe(false);
    });
  });

  describe("when the cab is put back on the road", () => {
    it("drops a ring still on show", () => {
      const effects = effectsFor(false);
      play(effects, landing, STEP);
      effects.expire();
      expect(effects.rings.count).toBe(0);
      expect(effects.rings.mesh.visible).toBe(false);
    });
  });

  describe("when the cab lands on a slope", () => {
    it("tilts the ring along the ground", () => {
      const slope = 0.4;
      const effects = new CabEffects(
        selectQuality(DESKTOP),
        new Particles(undefined, mulberry32(1)),
        mulberry32(1),
        false,
        (_x, _y, _z, out) => Object.assign(out, { gx: slope, gy: 0 }),
      );
      play(effects, landing, STEP);
      const matrix = new Matrix4();
      effects.rings.mesh.getMatrixAt(0, matrix);
      const uphill = new Vector3(1, 0, 0).applyMatrix4(matrix);
      const downhill = new Vector3(-1, 0, 0).applyMatrix4(matrix);
      expect(uphill.y).toBeGreaterThan(downhill.y);
    });
  });

  describe("when the cab lands with reduced motion", () => {
    it("leaves a static ring, no chunks", () => {
      const effects = effectsFor(true);
      play(effects, landing, STEP);
      expect(effects.rings.count).toBe(1);
      expect(effects.debris.count).toBe(0);
    });
  });

  describe("when the cab splashes into water", () => {
    it("rings the surface and lifts puffs", () => {
      const effects = effectsFor(false);
      effects.splash(pose);
      expect(effects.rings.count).toBe(1);
      expect(play(effects, quiet, STEP)).toBeGreaterThanOrEqual(6);
    });

    it("keeps a static ring", () => {
      const effects = effectsFor(true);
      effects.splash(pose);
      expect(effects.rings.count).toBe(1);
    });
  });

  describe("when a pedestrian cheers", () => {
    it("pops a star over them within range only", () => {
      const effects = effectsFor(false);
      expect(effects.pops.offer(1, 3, 0, 0, 10)).toBe(true);
      expect(effects.pops.offer(2, 30, 0, 0, 30)).toBe(false);
      expect(play(effects, quiet, STEP)).toBe(1);
    });
  });
});

describe("CabEffects draw calls", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  const callsOf = (effects: CabEffects): number =>
    liveCost(effects.root, { calls: 0, triangles: 0 }).calls;

  describe("with nothing alive", () => {
    it("submits nothing", () => {
      const effects = effectsFor(false);
      play(
        effects,
        { ...drifting, smokeRate: 0, dustRate: 0, sparkRate: 0, skidding: false, marking: false },
        0.2,
      );
      expect(callsOf(effects)).toBe(0);
    });
  });

  describe("when drifting", () => {
    it("submits the plume and the sparks", () => {
      const effects = effectsFor(false);
      play(effects, drifting, 0.5);
      expect(callsOf(effects)).toBe(2);
    });
  });
});

describe("CabEffects under a one-call budget", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  const tight = (calls = 1): CabEffects =>
    new CabEffects(
      { ...selectQuality(DESKTOP), fxBudget: { calls, triangles: 12_000 } },
      new Particles(undefined, mulberry32(1)),
      mulberry32(1),
      false,
    );

  const streaks = (effects: CabEffects): number => {
    let count = 0;
    effects.root.traverse((child) => {
      if (child instanceof InstancedMesh && child.geometry.type === "BoxGeometry") {
        count = child.visible ? child.count : 0;
      }
    });
    return count;
  };

  describe("with smoke and sparks both due", () => {
    it("gives the last call to the plume", () => {
      const effects = tight();
      const puffs = play(effects, drifting, 1.2) - streaks(effects);
      expect(puffs).toBeGreaterThan(0);
      expect(streaks(effects)).toBe(0);
    });
  });

  describe("with boost holding the calls", () => {
    const boosting = { ...drifting, boost: true, trailReach: 0 };

    it("refuses drift smoke", () => {
      const effects = tight(FLAME_CALLS);
      expect(play(effects, boosting, 0.5)).toBe(0);
    });

    it("still grants a drop-off burst", () => {
      const effects = tight(FLAME_CALLS);
      play(effects, boosting, 0.5);
      effects.dropoffBurst(0, 0, 0);
      expect(play(effects, boosting, STEP)).toBeGreaterThan(0);
    });

    it("still grants a pickup ring of puffs", () => {
      const effects = tight(FLAME_CALLS);
      play(effects, boosting, 0.5);
      effects.pickupBurst(0, 0, 0);
      expect(play(effects, boosting, STEP)).toBeGreaterThan(0);
    });

    it("refuses landing dust, which ranks last", () => {
      const effects = tight(FLAME_CALLS);
      play(effects, boosting, 0.5);
      const before = effects.count;
      play(effects, { ...boosting, landedAfter: 1 }, STEP);
      expect(effects.count).toBe(before);
    });
  });
});

describe("CabEffects inside the budget", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  const limited = (calls: number): CabEffects =>
    new CabEffects(
      { ...selectQuality(DESKTOP), fxBudget: { calls, triangles: 12_000 } },
      new Particles(undefined, mulberry32(1)),
      mulberry32(1),
      false,
    );

  const callsOf = (effects: CabEffects): number =>
    liveCost(effects.root, { calls: 0, triangles: 0 }).calls;

  const worstCalls = (effects: CabEffects, fx: CabFx, seconds: number): number => {
    const camera = new PerspectiveCamera();
    camera.position.set(0, 20, 20);
    const moving = { ...pose };
    let worst = 0;
    for (let t = 0; t < seconds; t += STEP) {
      moving.x += 0.5;
      effects.update(moving, fx, STEP, camera, 900);
      worst = Math.max(worst, callsOf(effects));
    }
    return worst;
  };

  describe("with one call free and a landing", () => {
    it("draws only one pool", () => {
      expect(worstCalls(limited(1), landing, STEP * 40)).toBe(1);
    });
  });

  describe("with room for a landing", () => {
    it("keeps the whole dust ring", () => {
      const effects = limited(14);
      play(effects, quiet, STEP);
      expect(play(effects, landing, STEP)).toBeGreaterThanOrEqual(40);
    });
  });

  describe("with one call free and a splash", () => {
    it("draws only one pool", () => {
      const effects = limited(1);
      effects.splash(pose);
      expect(
        worstCalls(
          effects,
          { ...drifting, smokeRate: 0, dustRate: 0, skidding: false, marking: false },
          0.3,
        ),
      ).toBe(1);
    });
  });

  describe("with one call free and a debris puff", () => {
    it("draws only one pool", () => {
      const effects = limited(1);
      effects.debrisPuff(0, 0, 0);
      effects.splash(pose);
      expect(
        worstCalls(
          effects,
          { ...drifting, smokeRate: 0, dustRate: 0, skidding: false, marking: false },
          0.3,
        ),
      ).toBe(1);
    });
  });

  describe("when a pickup takes the calls during a boost", () => {
    const boosting = { ...quiet, boost: true };

    it("lets the flame fade out", () => {
      const effects = limited(FLAME_CALLS);
      worstCalls(effects, boosting, 0.5);
      effects.pickupBurst(0, 0, 0);
      worstCalls(effects, boosting, 0.3);
      expect(poolOf(effects, "flame")).toMatchObject({ calls: 0, triangles: 0 });
    });
  });
});

describe("CabEffects reservations", () => {
  beforeEach(() => {
    const context = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
  });

  afterEach(() => vi.unstubAllGlobals());

  const TOP_SPEED = 40;
  const topDrift: CabFx = { ...drifting, smokeRate: 34, sparkRate: 420 };
  const camera = new PerspectiveCamera();

  const effectsOn = (device: typeof DESKTOP, budget?: { calls: number; triangles: number }) => {
    const quality = selectQuality(device);
    return new CabEffects(
      budget ? { ...quality, fxBudget: budget } : quality,
      new Particles(undefined, mulberry32(1)),
      mulberry32(1),
      false,
    );
  };

  const meshWhere = (effects: CabEffects, test: (mesh: Mesh) => boolean): Mesh | undefined => {
    let found: Mesh | undefined;
    effects.root.traverse((child) => {
      if (child instanceof Mesh && test(child)) found = child;
    });
    return found;
  };

  const smokeOf = (effects: CabEffects): InstancedMesh =>
    meshWhere(effects, (mesh) => mesh.material instanceof MeshLambertMaterial) as InstancedMesh;

  const sparksOf = (effects: CabEffects): number => {
    const mesh = meshWhere(effects, (child) => child.geometry instanceof BoxGeometry);
    return mesh?.visible ? (mesh as InstancedMesh).count : 0;
  };

  const skidMarksOf = (effects: CabEffects): number => {
    const mesh = meshWhere(effects, (child) => child.name === "skids");
    return mesh?.visible ? mesh.geometry.drawRange.count / 18 : 0;
  };

  const frontPuff = (smoke: InstancedMesh): number => {
    let front = -Infinity;
    for (let i = 0; i < smoke.count; i++)
      front = Math.max(front, smoke.instanceMatrix.array[i * 16 + 12]!);
    return front;
  };

  const puffsNear = (smoke: InstancedMesh, x: number, z: number, reach: number): number => {
    let near = 0;
    for (let i = 0; i < smoke.count; i++) {
      const e = smoke.instanceMatrix.array;
      if (Math.hypot(e[i * 16 + 12]! - x, e[i * 16 + 14]! - z) <= reach) near++;
    }
    return near;
  };

  const cosmetic = (effects: CabEffects) => {
    const total = { calls: 0, triangles: 0, tail: false };
    for (const entry of effects.director.report()) {
      if (entry.measured) continue;
      total.calls += entry.calls;
      total.triangles += entry.triangles;
      if (entry.state === "revoked" && entry.calls > 0) total.tail = true;
    }
    return total;
  };

  describe.each(PROFILES)("with a 6 s top-speed drift on %s", (_name, device) => {
    const drive = () => {
      const effects = effectsOn(device);
      const moving = { ...pose };
      const trace = { lag: 0, sparks: Infinity, shrank: false, fullest: 0 };
      let marks = 0;
      for (let frame = 0; frame < 6 / STEP; frame++) {
        moving.x += TOP_SPEED * STEP;
        effects.update(moving, topDrift, STEP, camera, 900);
        if (frame * STEP < 0.5) continue;
        trace.lag = Math.max(trace.lag, moving.x - 1.25 - frontPuff(smokeOf(effects)));
        trace.sparks = Math.min(trace.sparks, sparksOf(effects));
        trace.fullest = Math.max(trace.fullest, smokeOf(effects).count);
        const now = skidMarksOf(effects);
        trace.shrank ||= now < marks;
        marks = now;
      }
      return trace;
    };

    it("keeps the plume at the tyres", () => {
      expect(drive().lag).toBeLessThan(2.5);
    });

    it("keeps sparks alive", () => {
      expect(drive().sparks).toBeGreaterThan(20);
    });

    it("never drops the skid history", () => {
      expect(drive().shrank).toBe(false);
    });

    it("leaves room for a whole spawn", () => {
      expect(drive().fullest + 5).toBeLessThanOrEqual(selectQuality(device).fxPools.smoke);
    });
  });

  describe("when marking without skidding", () => {
    it("lays marks with no smoke", () => {
      const effects = effectsOn(DESKTOP);
      const moving = { ...pose };
      const fx: CabFx = { ...quiet, marking: true };
      for (let frame = 0; frame < 60; frame++) {
        moving.x += 20 * STEP;
        effects.update(moving, fx, STEP, camera, 900);
      }
      expect(skidMarksOf(effects)).toBeGreaterThan(0);
      expect(effects.count).toBe(0);
    });
  });

  describe.each(PROFILES)("with a landing after a drift on %s", (_name, device) => {
    it("throws its road chunks", () => {
      const effects = effectsOn(device);
      const moving = { ...pose };
      const step = (fx: CabFx) => {
        moving.x += TOP_SPEED * STEP;
        effects.update(moving, fx, STEP, camera, 900);
      };
      for (let t = 0; t < 2; t += STEP) step(topDrift);
      for (let t = 0; t < 3; t += STEP) step(quiet);
      for (let t = 0; t < 0.7; t += STEP) step({ ...quiet, airborne: true, trailReach: 10 });
      step({ ...quiet, landedAfter: 0.7 });
      expect(effects.debris.count).toBeGreaterThan(0);
    });
  });

  describe.each(PROFILES)("with a boosted landing on %s", (_name, device) => {
    it("throws its road chunks", () => {
      const effects = effectsOn(device);
      const moving = { ...pose };
      const step = (fx: CabFx) => {
        moving.x += 30 * STEP;
        effects.update(moving, fx, STEP, camera, 900);
      };
      const flying = { ...quiet, boost: true, airborne: true, trailReach: 10 };
      for (let t = 0; t < 0.6; t += STEP) step(flying);
      step({ ...quiet, boost: true, trailReach: 10, landedAfter: 0.6 });
      expect(effects.debris.count).toBeGreaterThan(0);
    });
  });

  describe.each(PROFILES)("with the promised mixes on %s", (_name, device) => {
    const PROMISED: Record<string, string[]> = {
      landing: ["smoke", "trails", "rings", "debris"],
      "boosted air": ["flame", "trails", "air"],
      "boosted landing": ["flame", "trails", "smoke", "rings", "debris"],
      "boosted drift": ["flame", "trails", "smoke", "sparks"],
      "delivery in a boosted drift": [
        "coins",
        "confetti",
        "particles",
        "flame",
        "trails",
        "smoke",
        "sparks",
      ],
    };

    it.each(Object.entries(PROMISED))("fits a %s whole", (_mix, labels) => {
      const { fxBudget } = selectQuality(device);
      const fixed = labels.map((label) => poolOf(effectsOn(device), label).fixed);
      const calls = fixed.reduce((sum, cost) => sum + cost.calls, 0);
      const triangles = fixed.reduce((sum, cost) => sum + cost.triangles, 0);
      expect(calls).toBeLessThanOrEqual(fxBudget.calls);
      expect(triangles).toBeLessThanOrEqual(fxBudget.triangles);
    });
  });

  describe.each(PROFILES)("with a hop straight out of a drift on %s", (_name, device) => {
    it.each([0.4, 0.7])("throws chunks after %s s of air", (air) => {
      const effects = effectsOn(device);
      const moving = { ...pose };
      const step = (fx: CabFx) => {
        moving.x += TOP_SPEED * STEP;
        effects.update(moving, fx, STEP, camera, 900);
      };
      for (let t = 0; t < 2; t += STEP) step(topDrift);
      for (let t = 0; t < air; t += STEP) step({ ...quiet, airborne: true, trailReach: 10 });
      step({ ...quiet, landedAfter: air });
      expect(effects.debris.count).toBeGreaterThan(0);
    });
  });

  describe.each(PROFILES)("with a drift at any speed on %s", (_name, device) => {
    it.each([0.2, 0.5, 1])("lays whole clumps at %s of top", (share) => {
      const effects = effectsOn(device);
      play(effects, { ...topDrift, smokeRate: 12 + 22 * share, dustRate: 0, sparkRate: 0 }, 0.3);
      const puffs = smokeOf(effects).count;
      expect(puffs).toBeGreaterThan(0);
      expect(puffs % 5).toBe(0);
    });
  });

  describe.each(PROFILES)("with a boosted drift on %s", (_name, device) => {
    it("holds smoke, sparks, flame and trails", () => {
      const effects = effectsOn(device);
      play(effects, { ...topDrift, boost: true, trailReach: 10 }, 2);
      const held = ["smoke", "sparks", "flame", "trails"].map((label) => poolOf(effects, label));
      expect(held.map((entry) => entry.state)).toEqual(Array(4).fill("reserved"));
    });
  });

  describe.each(PROFILES)("with a break in a boosted drift on %s", (_name, device) => {
    const smash = () => {
      const effects = effectsOn(device);
      const boostedDrift = { ...topDrift, boost: true, trailReach: 10 };
      play(effects, boostedDrift, 1);
      const impact = { x: 0, y: 0, base: 0 };
      for (const kind of ["tree_tall", "tree_tall", "phone_box"] as const) {
        effects.debris.emit(shatterChunks(kind, impact, 1, mulberry32(2), 1), 0);
      }
      play(effects, boostedDrift, STEP);
      return effects;
    };

    it("fills the pool and no further", () => {
      const { debris } = smash();
      expect(debris.count).toBe(selectQuality(device).fxPools.debris);
    });

    it("keeps the drift sparks", () => {
      const effects = smash();
      expect(poolOf(effects, "sparks").state).toBe("reserved");
      expect(sparksOf(effects)).toBeGreaterThan(0);
    });
  });

  describe.each(PROFILES)("with every forced pool alive on %s", (_name, device) => {
    it("still pops the flame at the onset", () => {
      const effects = effectsOn(device);
      effects.dropoffBurst(0, 0, 0);
      effects.confetti(0, 0, 0, 1);
      effects.pickupBurst(0, 0, 0);
      play(effects, { ...quiet, boost: true, onset: true }, STEP);
      expect(effects.flamePop).toBe(1);
    });
  });

  describe("with a pickup after a 3 s drift on low", () => {
    it("emits the whole ring of puffs", () => {
      const effects = effectsOn(LOW);
      const moving = { ...pose };
      for (let t = 0; t < 3; t += STEP) {
        moving.x += TOP_SPEED * STEP;
        effects.update(moving, topDrift, STEP, camera, 900);
      }
      const at = moving.x + 200;
      effects.pickupBurst(at, 0, 0);
      effects.update(moving, topDrift, STEP, camera, 900);
      expect(puffsNear(smokeOf(effects), at, 0, 3)).toBe(6);
    });
  });

  describe("with a scrape just before a boost onset", () => {
    it("keeps the flame pop", () => {
      const effects = effectsOn(DESKTOP, { calls: 3, triangles: 12_000 });
      const boosting = { ...quiet, boost: true };
      play(effects, boosting, 0.3);
      play(effects, quiet, 1.5);
      effects.scrape({ ...pose, vx: 0, vy: 0 }, 25, LEFT_WALL);
      effects.debrisPuff(0, 0, 0);
      play(effects, { ...boosting, onset: true }, STEP);
      expect(effects.flamePop).toBe(1);
    });
  });

  describe.each(PROFILES)("with a delivery in a boosted drift on %s", (_name, device) => {
    const boostedDrift = { ...topDrift, boost: true, trailReach: 10 };
    const deliver = () => {
      const effects = effectsOn(device);
      const moving = { ...pose };
      const step = () => {
        moving.x += TOP_SPEED * STEP;
        effects.update(moving, boostedDrift, STEP, camera, 900);
      };
      for (let t = 0; t < 1; t += STEP) step();
      effects.dropoffBurst(moving.x, 0, 0);
      effects.confetti(moving.x, 0, 0, 1);
      step();
      return { effects, step };
    };

    it("keeps every boost and drift pool", () => {
      const { effects } = deliver();
      const states = Object.fromEntries(
        effects.director.report().map((entry) => [entry.label, entry.state]),
      );
      expect(states).toMatchObject({
        coins: "reserved",
        confetti: "reserved",
        particles: "reserved",
        flame: "reserved",
        trails: "reserved",
        smoke: "reserved",
        sparks: "reserved",
      });
    });

    it("stays inside the budget", () => {
      const { effects, step } = deliver();
      const { fxBudget } = selectQuality(device);
      for (let t = 0; t < 0.3; t += STEP) step();
      const { calls, triangles } = cosmetic(effects);
      expect(calls).toBeLessThanOrEqual(fxBudget.calls);
      expect(triangles).toBeLessThanOrEqual(fxBudget.triangles);
    });
  });

  describe.each(PROFILES)("with every effect at once on %s", (_name, device) => {
    const LONGEST_LIFE: Record<string, number> = {
      smoke: 0.9,
      sparks: 0.28,
      air: 0.34,
      flame: 0.25,
      trails: 0.4,
      rings: 0.3,
      debris: 1.1,
      pops: 0.7,
    };

    const run = () => {
      const effects = effectsOn(device);
      const { fxBudget } = selectQuality(device);
      const moving = { ...pose };
      const tails = new Map<string, number>();
      const seen = { overWithoutTail: 0, longest: new Map<string, number>() };
      for (let frame = 0; frame < 6 / STEP; frame++) {
        const t = frame * STEP;
        moving.x += 30 * STEP;
        const boost = t >= 1 && t < 2.2;
        const airborne = t >= 2.1 && t < 2.5;
        const fx: CabFx = {
          ...(t < 3 ? topDrift : quiet),
          boost,
          airborne,
          airTime: airborne ? t - 2.1 + STEP : 0,
          onset: frame === Math.round(1 / STEP),
          trailReach: boost ? 10 : 0,
          landedAfter: frame === Math.round(2.5 / STEP) ? 1.2 : 0,
        };
        if (frame === Math.round(0.5 / STEP))
          effects.scrape({ ...moving, vx: 0, vy: 0 }, 25, LEFT_WALL);
        if (frame === Math.round(1.5 / STEP)) effects.pickupBurst(moving.x, 0, 0);
        if (frame === Math.round(1.8 / STEP)) {
          effects.dropoffBurst(moving.x, 0, 0);
          effects.confetti(moving.x, 0, 0, 1);
        }
        if (frame === Math.round(2.8 / STEP)) effects.splash(moving);
        if (frame === Math.round(3.2 / STEP)) effects.pops.offer(1, moving.x, 0, 0, 5);
        if (frame === Math.round(4 / STEP)) effects.debrisPuff(moving.x, 0, 0);
        effects.update(moving, fx, STEP, camera, 900);
        const total = cosmetic(effects);
        const over = total.calls > fxBudget.calls || total.triangles > fxBudget.triangles;
        if (over && !total.tail) seen.overWithoutTail++;
        for (const entry of effects.director.report()) {
          const since = entry.state === "revoked" ? (tails.get(entry.label) ?? t) : undefined;
          if (since === undefined) tails.delete(entry.label);
          else tails.set(entry.label, since);
          const length = since === undefined ? 0 : t - since;
          seen.longest.set(entry.label, Math.max(seen.longest.get(entry.label) ?? 0, length));
        }
      }
      return seen;
    };

    it("stays in budget but for a revoked tail", () => {
      expect(run().overWithoutTail).toBe(0);
    });

    it("ends each tail within its longest life", () => {
      for (const [label, length] of run().longest) {
        expect(length, label).toBeLessThanOrEqual((LONGEST_LIFE[label] ?? 0) + STEP);
      }
    });
  });

  describe("with a lesson restart", () => {
    it("releases every reservation", () => {
      const effects = effectsOn(LOW);
      play(effects, { ...topDrift, boost: true, trailReach: 10 }, 0.5);
      effects.expire();
      expect(
        effects.director.report().every((entry) => entry.measured || entry.state === "idle"),
      ).toBe(true);
    });
  });

  describe("with a new scene", () => {
    it("starts with nothing reserved", () => {
      const states = effectsOn(LOW)
        .director.report()
        .filter((entry) => !entry.measured)
        .map((entry) => entry.state);
      expect(new Set(states)).toEqual(new Set(["idle"]));
    });
  });

  describe("with drift mini-turbo release", () => {
    it("emits more sparks for tier 2 than tier 1", () => {
      const tier1 = effectsFor(false);
      tier1.driftBurst(pose, 1);
      const tier2 = effectsFor(false);
      tier2.driftBurst(pose, 2);
      expect(tier1.count).toBeGreaterThan(0);
      expect(tier2.count).toBeGreaterThan(tier1.count);
    });
  });

  describe("when airborne then landing", () => {
    it("emits airtime stripes in the air, keeps landing debris, and returns to 0 calls", () => {
      const effects = effectsOn(LOW);
      const moving = { ...pose, z: 3 };
      for (let t = 0; t < 0.45; t += STEP) {
        moving.x += 25 * STEP;
        effects.update(moving, { ...quiet, airborne: true, airTime: t + STEP }, STEP, camera, 900);
      }
      expect(poolOf(effects, "air").state).toBe("reserved");
      expect(poolOf(effects, "air").calls).toBe(1);

      moving.z = 0;
      effects.update(moving, { ...quiet, landedAfter: 0.8 }, STEP, camera, 900);
      expect(effects.debris.count).toBeGreaterThan(0);

      for (let t = 0; t < 2; t += STEP) {
        moving.x += 25 * STEP;
        effects.update(moving, quiet, STEP, camera, 900);
      }
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBe(0);
    });
  });

  describe("with snappy action flashes and ground glow", () => {
    it("emits golden trail surge on closeShave and wheel starbursts without shock rings on driftTierUp", () => {
      const effects = effectsOn(DESKTOP);
      const moving = { ...pose };
      effects.closeShave(moving, { x: 2, y: 2, z: 0 });
      for (let i = 0; i < 4; i++) {
        moving.x += 1.5;
        effects.update(moving, quiet, STEP, camera, 900);
      }
      expect(poolOf(effects, "trails").state).toBe("reserved");
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBeGreaterThan(0);

      effects.impactFlash(moving.x, 0, 0, "#fff4cc", 1);
      effects.update(moving, { ...quiet, driftTierUp: 2, backfire: true }, STEP, camera, 900);
      expect(effects.rings.count).toBe(0);
      expect(effects.count).toBeGreaterThan(0);
      expect(poolOf(effects, "flashes").state).toBe("reserved");
      expect(poolOf(effects, "glow").state).toBe("reserved");

      effects.expire();
      effects.update(moving, quiet, STEP, camera, 900);
      expect(effects.count).toBe(0);
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBe(0);
      effects.dispose();
    });

    it("emits bash lunge, impact, and clash sparks, flashes, and shock rings", () => {
      const effects = effectsOn(DESKTOP);
      effects.bashLunge(pose, 1, 0);
      effects.update(pose, quiet, STEP, camera, 900);
      expect(effects.rings.count).toBeGreaterThan(0);

      effects.bashImpact({ x: 2, y: 0, z: 0 }, 28, true);
      effects.update(pose, quiet, STEP, camera, 900);
      expect(effects.count).toBeGreaterThan(0);
      expect(poolOf(effects, "flashes").state).toBe("reserved");

      effects.bashClash({ x: 3, y: 1, z: 0 });
      effects.update(pose, quiet, STEP, camera, 900);
      expect(effects.rings.count).toBeGreaterThanOrEqual(2);
      effects.dispose();
    });

    it("activates the slipstream wind-tunnel cone and slingshot burst, then returns to zero calls on expire", () => {
      const effects = effectsOn(DESKTOP);
      effects.update(pose, quiet, STEP, camera, 900);
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBe(0);

      effects.setSlipstream(0.75, { x: 18, y: 0, z: 0, heading: 0 }, 0);
      effects.update(pose, quiet, STEP, camera, 900);
      expect(poolOf(effects, "slipstream").state).toBe("reserved");
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBeGreaterThan(0);

      effects.slingshotBurst(pose);
      effects.setSlipstream(0, undefined, 2.0);
      effects.update(pose, { ...quiet, slingshot: true }, STEP, camera, 900);
      expect(effects.rings.count).toBeGreaterThan(0);
      expect(poolOf(effects, "slipstream").state).toBe("reserved");

      effects.expire();
      effects.update(pose, quiet, STEP, camera, 900);
      expect(liveCost(effects.root, { calls: 0, triangles: 0 }).calls).toBe(0);
      effects.dispose();
    });
  });
});
