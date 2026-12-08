import { describe, expect, it, vi } from "vitest";
import { Texture, Vector3 } from "three";
import { adSlotProp, mulberry32, isTrafficBus, type AdSlot } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import { ChunkPool } from "../render/chunks.ts";
import { Particles } from "../render/particles.ts";
import { SCATTER_KINDS, type ScatterItem } from "../render/scatter.ts";
import { AD_BREAK_RECIPES, BREAK_RECIPES } from "../render/shatter.ts";
import { isSolid } from "../render/vegetation.ts";
import { PropGrid } from "../render/propHits.ts";
import type { StreetLife } from "../render/streetLife.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import type { ParapetRun } from "../render/waterfrontGeometry.ts";
import { waterfrontProps } from "../render/waterfrontProps.ts";
import { BumpWatch, type ComicWords } from "../render/vfx/comicWords.ts";
import {
  StreetSmash,
  crashCarry,
  debrisBurst,
  smashersFrom,
  type MovingCab,
  type SmashingCab,
} from "./streetSmash.ts";

vi.mock("../render/textures.ts", () => ({ radialTexture: () => new Texture() }));

const billboard: AdSlot = { id: 7, kind: "billboard", position: [0, 0], heading: 0 };
const wall: AdSlot = { id: 8, kind: "wall", position: [0, 0], heading: 0 };
const listener = new Vector3(0, 0, 0);

function cabAt(x: number, own = true): SmashingCab {
  return {
    source: 3,
    x,
    y: 4.5,
    z: 0,
    vx: 20,
    vy: 0,
    heading: 0,
    radius: 1,
    body: { radius: 1 },
    own,
    traffic: false,
  };
}

function burstColors(burst: ReturnType<typeof vi.fn>): Set<unknown> {
  return new Set(burst.mock.calls.flatMap((call) => call[4] as unknown[]));
}

function smashRig(groundAt: (x: number, y: number) => number = () => 0, items: ScatterItem[] = []) {
  const setBroken = vi.fn();
  const setGrowth = vi.fn();
  const hit = vi.fn();
  const burst = vi.fn();
  const crunch = vi.fn();
  const shake = vi.fn();
  const debrisPuff = vi.fn();
  const chunks = new ChunkPool(1, () => 0.5);
  const smash = new StreetSmash({
    streetLife: {
      items,
      grid: new PropGrid(items, groundAt, () => 1),
      setBroken,
      setGrowth,
      sizeOf: () => 1,
    } as unknown as StreetLife,
    groundAt,
    sound: { crunch } as unknown as Sound,
    words: { hit } as unknown as ComicWords,
    effects: () => ({ debrisPuff }) as unknown as CabEffects,
    particles: { burst } as unknown as Particles,
    shake,
    chunks,
    vfx: 1,
  });
  return { smash, chunks, hit, burst, crunch, shake, debrisPuff, setBroken, setGrowth };
}

describe("StreetSmash.shatterSlot", () => {
  describe("with the culprit's own cab", () => {
    it("throws chunks and a burst", () => {
      const { smash, burst } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      expect(smash.shards.count).toBeGreaterThan(20);
      expect(burst).toHaveBeenCalledOnce();
    });

    it("pops a smash word at the slot", () => {
      const { smash, hit } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 2, listener);
      expect(hit).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "smash", seed: adSlotProp(7), source: 3, own: true }),
        2,
      );
    });

    it("bursts in the billboard's colours", () => {
      const { smash, burst } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      const recipe = AD_BREAK_RECIPES.billboard.parts.map((part) => part.color);
      expect(burstColors(burst)).toEqual(new Set(recipe));
    });

    it("crunches and shakes the camera", () => {
      const { smash, crunch, shake } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      expect(crunch).toHaveBeenCalledWith("metal", 1);
      expect(shake).toHaveBeenCalled();
    });
  });

  describe("with a street sloping east", () => {
    const slope = (x: number, y: number) => x * 0.5 + y * 0.1;

    it("puffs at each set-back leg", () => {
      const { smash, debrisPuff } = smashRig(slope);
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      const legs = [-4.5, 4.5].map((y) => [-0.4, slope(-0.4, y) + 0.4, -y]);
      for (const [x, height, z] of legs) {
        expect(debrisPuff).toHaveBeenCalledWith(
          expect.closeTo(x!, 6),
          expect.closeTo(height!, 6),
          expect.closeTo(z!, 6),
          expect.objectContaining({ vx: 20, vy: 0 }),
        );
      }
    });

    it("lands each shard on its own ground", () => {
      const { smash } = smashRig(slope);
      const emit = vi.spyOn(smash.shards, "emit");
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      const landings = emit.mock.calls.flatMap(([chunks, floor]) =>
        chunks.map((chunk) => floor - slope(chunk.x, chunk.y)),
      );
      expect(landings.length).toBeGreaterThan(20);
      for (const gap of landings) expect(gap).toBeCloseTo(0, 6);
    });
  });

  describe("without a cab nearby", () => {
    it("breaks with no word", () => {
      const { smash, hit } = smashRig();
      smash.shatterSlot(billboard, [cabAt(200)], 0, listener);
      expect(smash.shards.count).toBeGreaterThan(0);
      expect(hit).not.toHaveBeenCalled();
    });
  });

  describe("with a wall mural", () => {
    it("does nothing", () => {
      const { smash, hit, burst } = smashRig();
      smash.shatterSlot(wall, [cabAt(-1)], 0, listener);
      expect(smash.shards.count).toBe(0);
      expect([hit, burst].every((spy) => spy.mock.calls.length === 0)).toBe(true);
    });
  });
});

describe("StreetSmash.update", () => {
  describe("with a river lamp post", () => {
    const wall: ParapetRun = { a: [-45, 3.5], b: [45, 3.5], nx: 0, ny: 1, topA: 1.1, topB: 1.1 };
    const { lamps } = waterfrontProps([wall], {
      lampSpacing: 18,
      density: 1,
      piers: 0,
      waterLevel: -10,
      seed: 1,
      river: [],
      groundAt: () => 0,
      blocked: () => false,
      streetLamps: [],
    });
    const struck = lamps.findIndex(({ position: [x] }) => Math.abs(x) < 1e-9);

    it("smashes it like a street lamp", () => {
      const { smash, setBroken, hit } = smashRig(() => 0, lamps);
      smash.update(0, 0.016, [cabAt(0)], listener);
      expect(struck).toBeGreaterThanOrEqual(0);
      expect(smash.broken).toBe(1);
      expect(setBroken).toHaveBeenCalledWith(struck, true);
      expect(hit).toHaveBeenCalledOnce();
    });
  });

  describe("with flowers under the cab", () => {
    it("drives through without a smash", () => {
      const flowers: ScatterItem = { kind: "flowers_yellow", position: [0, 4.5], heading: 0 };
      const { smash, setBroken, hit, crunch } = smashRig(() => 0, [flowers]);
      smash.update(0, 0.016, [cabAt(0)], listener);
      expect(smash.broken).toBe(0);
      expect(setBroken).not.toHaveBeenCalled();
      expect(hit).not.toHaveBeenCalled();
      expect(crunch).not.toHaveBeenCalled();
    });
  });
});

describe("StreetSmash street props", () => {
  const smashed = (kind: ScatterItem["kind"]) => {
    const rig = smashRig(() => 0, [{ kind, position: [0, 4.5], heading: 0 }]);
    rig.chunks.admit = () => false;
    rig.smash.update(0, 0.016, [cabAt(0)], listener);
    return rig;
  };

  describe.each(SCATTER_KINDS.filter(isSolid))("with a %s hit", (kind) => {
    it("bursts in its recipe's colours", () => {
      const { burst } = smashed(kind);
      expect(burst).toHaveBeenCalledOnce();
      const recipe = BREAK_RECIPES[kind].parts.map((part) => part.color);
      expect(burstColors(burst)).toEqual(new Set(recipe));
    });
  });

  describe("with a tree hit", () => {
    it("throws leaves and bark", () => {
      expect(burstColors(smashed("tree_round").burst)).toEqual(
        new Set(["#4CBB4A", "#2E9E45", "#9BE04F", "#7A5233"]),
      );
    });
  });

  describe("with a bench hit", () => {
    it("throws wood splinters", () => {
      expect(burstColors(smashed("bench").burst)).toContain("#A8703F");
    });
  });
});

describe("StreetSmash.reset", () => {
  const bench: ScatterItem = { kind: "bench", position: [0, 4.5], heading: 0 };

  function brokenBench() {
    const rig = smashRig(() => 0, [bench]);
    rig.smash.update(0, 0.016, [cabAt(0)], listener);
    return rig;
  }

  it("puts a broken item back whole", () => {
    const { smash, setBroken, setGrowth } = brokenBench();
    smash.reset();
    expect(smash.broken).toBe(0);
    expect(setBroken).toHaveBeenLastCalledWith(0, false);
    expect(setGrowth).toHaveBeenLastCalledWith(0, 1);
  });

  it("shows a hidden debris pool on the first break", () => {
    const { smash, chunks } = smashRig(() => 0, [bench]);
    chunks.mesh.visible = false;
    smash.update(0, 0.016, [cabAt(0)], listener);
    expect(chunks.mesh.visible).toBe(true);
  });

  it("lets the same item break again", () => {
    const { smash, hit } = brokenBench();
    smash.reset();
    smash.update(1, 0.016, [cabAt(0)], listener);
    expect(smash.broken).toBe(1);
    expect(hit).toHaveBeenCalledTimes(2);
  });

  it("drops the flying debris", () => {
    const { smash, chunks } = brokenBench();
    smash.reset();
    chunks.update(0.016);
    expect(chunks.count).toBe(0);
  });
});

describe("smashersFrom", () => {
  const remote: MovingCab = {
    net: 2,
    x: 5.8,
    y: 0,
    z: 0,
    vx: -10,
    vy: 0,
    heading: Math.PI,
    car: "cabbie",
  };
  const bumpsWith = (id: number) => {
    const traffic = new Map([[id, { x: 0, y: 0, z: 0, heading: 0 }]]);
    return new BumpWatch().update(
      smashersFrom(undefined, [remote], traffic, () => 0),
      [],
    );
  };

  describe("with a cab at a bus's nose", () => {
    it("bumps the bus", () => {
      expect(isTrafficBus(4)).toBe(true);
      expect(bumpsWith(4)).toHaveLength(1);
    });

    it("misses a car with the same pose", () => {
      expect(isTrafficBus(5)).toBe(false);
      expect(bumpsWith(5)).toHaveLength(0);
    });
  });
});

describe("debrisBurst", () => {
  const COUNT = 30;
  const at = { x: 0, y: 1, z: 0 };
  const burst = { count: COUNT, spread: 7, life: 2, colors: ["#ffffff"] };
  const meanAfter = (body: { vx: number; vy: number } | undefined, seconds: number) => {
    const particles = new Particles(COUNT, mulberry32(5));
    debrisBurst(particles, at, burst, body);
    for (let t = 0; t < seconds; t += 1 / 60) particles.update(1 / 60);
    const position = particles.points.geometry.getAttribute("position");
    const mean = { x: 0, z: 0 };
    for (let i = 0; i < COUNT; i++) {
      mean.x += position.getX(i) / COUNT;
      mean.z += position.getZ(i) / COUNT;
    }
    return mean;
  };

  describe("with a culprit driving north", () => {
    it("flies the debris north with it", () => {
      expect(meanAfter({ vx: 0, vy: 40 }, 0.5).z).toBeLessThan(-12);
    });

    it("carries twice the culprit's speed", () => {
      expect(crashCarry({ vx: 10, vy: 40 })).toMatchObject({ vx: 20, vz: -80 });
    });

    it("keeps the spread of the culprit's pace", () => {
      const particles = new Particles(COUNT, mulberry32(5));
      const spy = vi.spyOn(particles, "burst");
      debrisBurst(particles, at, burst, { vx: 0, vy: 40 });
      expect(spy.mock.calls[0]![5]).toBe(12);
    });
  });

  describe("without a culprit", () => {
    it("bursts in place", () => {
      const mean = meanAfter(undefined, 0.5);
      expect(Math.hypot(mean.x, mean.z)).toBeLessThan(1);
    });
  });
});
