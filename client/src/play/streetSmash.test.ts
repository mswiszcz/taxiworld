import { describe, expect, it, vi } from "vitest";
import { Texture, Vector3 } from "three";
import { adSlotProp, isTrafficBus, type AdSlot } from "@taxiworld/shared";
import type { Sound } from "../audio/sound.ts";
import { ChunkPool } from "../render/chunks.ts";
import { SCATTER_KINDS, type ScatterItem } from "../render/scatter.ts";
import { BREAK_RECIPES, DEBRIS_LEAD, SMASHABLE_BREAKS, type Chunk } from "../render/shatter.ts";
import { SMASHABLE_MODELS } from "../render/smashables.ts";
import { isSolid } from "../render/vegetation.ts";
import { PropGrid } from "../render/propHits.ts";
import type { StreetLife } from "../render/streetLife.ts";
import type { CabEffects } from "../render/vfx/cabEffects.ts";
import type { ParapetRun } from "../render/waterfrontGeometry.ts";
import { waterfrontProps } from "../render/waterfrontProps.ts";
import { BumpWatch, type ComicWords } from "../render/vfx/comicWords.ts";
import { StreetSmash, smashersFrom, type MovingCab, type SmashingCab } from "./streetSmash.ts";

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

function thrownBy(chunks: ChunkPool, act: () => void): Chunk[] {
  const emit = vi.spyOn(chunks, "emit");
  act();
  return emit.mock.calls.flatMap(([batch]) => batch);
}

function seededRandom(seed = 1): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function smashRig(groundAt: (x: number, y: number) => number = () => 0, items: ScatterItem[] = []) {
  const setBroken = vi.fn();
  const setGrowth = vi.fn();
  const hit = vi.fn();
  const crunch = vi.fn();
  const shake = vi.fn();
  const debrisPuff = vi.fn();
  const moneyBurst = vi.fn();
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
    effects: () => ({ debrisPuff, moneyBurst }) as unknown as CabEffects,
    shake,
    chunks,
    vfx: 1,
    random: seededRandom(),
  });
  return { smash, chunks, hit, crunch, shake, debrisPuff, moneyBurst, setBroken, setGrowth };
}

describe("StreetSmash.shatterSlot", () => {
  describe("with the culprit's own cab", () => {
    it("throws chunks", () => {
      const { smash } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 0, listener);
      expect(smash.shards.count).toBeGreaterThan(20);
    });

    it("pops a smash word at the slot", () => {
      const { smash, hit } = smashRig();
      smash.shatterSlot(billboard, [cabAt(-1)], 2, listener);
      expect(hit).toHaveBeenCalledWith(
        expect.objectContaining({ kind: "smash", seed: adSlotProp(7), source: 3, own: true }),
        2,
      );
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
      const { smash, hit } = smashRig();
      smash.shatterSlot(wall, [cabAt(-1)], 0, listener);
      expect(smash.shards.count).toBe(0);
      expect(hit).not.toHaveBeenCalled();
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
    const thrown = thrownBy(rig.chunks, () => rig.smash.update(0, 0.016, [cabAt(0)], listener));
    return { ...rig, thrown };
  };

  describe.each(SCATTER_KINDS.filter(isSolid))("with a %s hit", (kind) => {
    it("throws chunks in its colours", () => {
      const { thrown } = smashed(kind);
      const recipe = new Set(BREAK_RECIPES[kind].parts.map((part) => part.color));
      expect(thrown.length).toBeGreaterThan(0);
      expect(thrown.every((chunk) => recipe.has(chunk.color as string))).toBe(true);
    });
  });

  describe("with a cab at 20 m/s", () => {
    it("throws the debris at 25 m/s", () => {
      const { thrown } = smashed("tree_tall");
      const meanVx = thrown.reduce((sum, chunk) => sum + chunk.vx, 0) / thrown.length;
      expect(Math.abs(meanVx - (20 + DEBRIS_LEAD))).toBeLessThan(1);
    });
  });
});

describe("StreetSmash.shatterSmashable", () => {
  const kinds = Object.keys(SMASHABLE_MODELS) as (keyof typeof SMASHABLE_MODELS)[];

  describe.each(kinds)("with a %s hit", (kind) => {
    it("throws chunks in its colours", () => {
      const { smash, chunks } = smashRig();
      const thrown = thrownBy(chunks, () =>
        smash.shatterSmashable(kind, new Vector3(0, 2, -4.5), cabAt(-1)),
      );
      const recipe = new Set(SMASHABLE_BREAKS[kind].parts.map((part) => part.color));
      expect(thrown.length).toBeGreaterThan(0);
      expect(thrown.every((chunk) => recipe.has(chunk.color as string))).toBe(true);
    });
  });

  it("lands the chunks on the prop's ground", () => {
    const { smash, chunks } = smashRig();
    const emit = vi.spyOn(chunks, "emit");
    smash.shatterSmashable("bin", new Vector3(0, 2, -4.5), undefined);
    expect(emit).toHaveBeenCalledWith(expect.any(Array), 2);
  });

  it("plays crunch audio when a listener is given", () => {
    const { smash, crunch } = smashRig();
    smash.shatterSmashable("bin", new Vector3(0, 2, -4.5), cabAt(-1), listener, 1);
    expect(crunch).toHaveBeenCalledWith("metal", 1);
  });

  it("throttles back-to-back crunches of the same material", () => {
    const { smash, crunch } = smashRig();
    smash.shatterSmashable("bin", new Vector3(0, 2, -4.5), cabAt(-1), listener, 1);
    smash.shatterSmashable("bollard", new Vector3(2, 2, -4.5), cabAt(-1), listener, 1.02);
    expect(crunch).toHaveBeenCalledTimes(1);
    smash.shatterSmashable("bollard", new Vector3(2, 2, -4.5), cabAt(-1), listener, 1.1);
    expect(crunch).toHaveBeenCalledTimes(2);
  });

  it("attenuates distant crunches smoothly with distance", () => {
    const { smash, crunch } = smashRig();
    const distant = cabAt(-1, false);
    smash.shatterSmashable("bin", new Vector3(29, 2, 0), distant, listener, 1);
    expect(crunch).toHaveBeenCalledWith(
      "metal",
      expect.any(Number),
      expect.objectContaining({ gain: 0.25 }),
    );
    smash.shatterSmashable("bin", new Vector3(55, 2, 0), distant, listener, 2);
    expect(crunch).toHaveBeenCalledTimes(1);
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

describe("StreetSmash own persistent debris pool", () => {
  it("creates, updates, and retains shattered prop debris well past 5 s when chunks is omitted", () => {
    const bench: ScatterItem = { kind: "bench", position: [0, 4.5], heading: 0 };
    const smash = new StreetSmash({
      streetLife: {
        items: [bench],
        grid: new PropGrid(
          [bench],
          () => 0,
          () => 1,
        ),
        setBroken: vi.fn(),
        setGrowth: vi.fn(),
        sizeOf: () => 1,
      } as unknown as StreetLife,
      groundAt: () => 0,
      sound: { crunch: vi.fn() } as unknown as Sound,
      words: { hit: vi.fn() } as unknown as ComicWords,
      effects: () => undefined,
      shake: vi.fn(),
      vfx: 1,
    });

    smash.update(0, 0.016, [cabAt(0)], listener);
    expect(smash.chunks.count).toBeGreaterThan(0);

    // Step 8 seconds forward (past old 1.6-2.4 s life) -> debris stays on the street
    for (let t = 0; t < 8; t += 0.05) {
      smash.update(t, 0.05, [], listener);
    }
    expect(smash.chunks.count).toBeGreaterThan(0);

    smash.dispose();
  });

  it("throws moneyBurst instead of debris when culprit has midas", () => {
    const bench: ScatterItem = { kind: "bench", position: [0, 4.5], heading: 0 };
    const { smash, chunks, debrisPuff, moneyBurst } = smashRig(() => 0, [bench]);
    smash.update(0, 0.016, [{ ...cabAt(0), midas: true }], listener);
    expect(moneyBurst).toHaveBeenCalledTimes(1);
    expect(debrisPuff).not.toHaveBeenCalled();
    expect(chunks.count).toBe(0);
    expect(smash.shards.count).toBe(0);

    smash.shatterSlot(billboard, [{ ...cabAt(-1), midas: true }], 1, listener);
    expect(moneyBurst).toHaveBeenCalledTimes(2);
    expect(smash.shards.count).toBe(0);
    smash.dispose();
  });
});
