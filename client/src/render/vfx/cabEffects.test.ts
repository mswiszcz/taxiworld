import { mulberry32 } from "@taxiworld/shared";
import { InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Particles } from "../particles.ts";
import { selectQuality } from "../quality.ts";
import { CabEffects, landingChunkCount } from "./cabEffects.ts";
import type { CabFx } from "./cabFx.ts";
import { liveCost } from "./fxCost.ts";
import type { RemoteSource } from "./remoteTrails.ts";

const STEP = 1 / 60;
const LOW_PUFF_TRIANGLES = 32;
const FLAME_CALLS = 2;

const drifting: CabFx = {
  smokeRate: 34,
  sparkRate: 120,
  skidding: true,
  dashed: false,
  onset: false,
  landedAfter: 0,
  boost: false,
  trailReach: 0,
  airborne: false,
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

  describe("with heavy smoke on a low profile", () => {
    it("fills the triangle budget and no more", () => {
      const heavy = { ...drifting, sparkRate: 0, smokeRate: 600 };
      const { triangles } = selectQuality(LOW).fxBudget;
      const puffs = play(effectsFor(false, LOW), heavy, 1);
      expect(puffs).toBeLessThanOrEqual(Math.floor(triangles / LOW_PUFF_TRIANGLES));
      expect(puffs).toBeGreaterThan(triangles / LOW_PUFF_TRIANGLES / 2);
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
    effects: ["turbo"],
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
      play(effects, { ...drifting, smokeRate: 0, sparkRate: 0, skidding: false }, 0.2);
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
      expect(worstCalls(effects, { ...drifting, smokeRate: 0, skidding: false }, 0.3)).toBe(1);
    });
  });

  describe("with one call free and a debris puff", () => {
    it("draws only one pool", () => {
      const effects = limited(1);
      effects.debrisPuff(0, 0, 0);
      effects.splash(pose);
      expect(worstCalls(effects, { ...drifting, smokeRate: 0, skidding: false }, 0.3)).toBe(1);
    });
  });

  describe("when a pickup takes the call during a boost", () => {
    const boosting = { ...drifting, smokeRate: 0, sparkRate: 0, skidding: false, boost: true };

    it("lets the flame fade out", () => {
      const effects = limited(1);
      worstCalls(effects, boosting, 0.5);
      effects.pickupBurst(0, 0, 0);
      worstCalls(effects, boosting, 0.8);
      expect(effects.flamePop).toBe(0);
      expect(worstCalls(effects, boosting, 0.4)).toBeLessThanOrEqual(1);
    });
  });

  describe("when the history of skids meets a refusal", () => {
    const drift = { ...drifting, smokeRate: 0, sparkRate: 0 };
    const boosting = { ...drift, skidding: false, boost: true };
    const skidsOf = (effects: CabEffects): Mesh =>
      effects.root.children.find(
        (child): child is Mesh =>
          child instanceof Mesh &&
          (child.material as { color?: { getHex(): number } }).color?.getHex() === 0x1b1b1f,
      )!;

    it("shrinks to nothing", () => {
      const effects = limited(3);
      worstCalls(effects, drift, 0.5);
      expect(skidsOf(effects).visible).toBe(true);
      effects.pickupBurst(0, 0, 0);
      worstCalls(effects, boosting, 2);
      expect(skidsOf(effects).visible).toBe(false);
    });

    it("stays in budget while it does", () => {
      const effects = limited(3);
      worstCalls(effects, drift, 0.5);
      effects.pickupBurst(0, 0, 0);
      worstCalls(effects, boosting, 1);
      expect(worstCalls(effects, boosting, 0.5)).toBeLessThanOrEqual(3);
    });
  });
});
