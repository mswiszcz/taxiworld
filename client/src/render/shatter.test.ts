import type { ColorRepresentation } from "three";
import { describe, expect, it } from "vitest";
import { AD_FACES } from "@taxiworld/shared";
import { MOMENTUM_GAIN } from "./particles.ts";
import { SMASHABLE_MODELS } from "./smashables.ts";
import { PROP_BODIES, PropGrid } from "./propHits.ts";
import type { ScatterItem } from "./scatter.ts";
import {
  BREAK_RECIPES,
  GROW_SECONDS,
  SMASHABLE_DEBRIS,
  MIN_CHUNKS,
  REGROW_SECONDS,
  ShatterClock,
  chunkCount,
  debrisColors,
  growScale,
  shatterAdChunks,
  shatterChunks,
} from "./shatter.ts";

function item(kind: ScatterItem["kind"], x: number, y: number): ScatterItem {
  return { kind, position: [x, y], heading: 0 };
}

function seeded(seed = 7): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const IMPACT = { x: 0, y: 0, base: 10, vx: 20, vy: 0 };

const meanVx = (chunks: readonly { vx: number }[]): number =>
  chunks.reduce((sum, chunk) => sum + chunk.vx, 0) / chunks.length;

describe("PropGrid", () => {
  const props = [item("lamp_post", 0, 0), item("tree_round", 30, 0), item("bench", 0, 50)];
  const grid = new PropGrid(
    props,
    () => 0,
    () => 1,
  );

  it("hits props the cab body touches", () => {
    expect(grid.hits({ x: 1.5, y: 0, z: 0, radius: 2 })).toEqual([0]);
  });

  it("misses props just out of reach", () => {
    const reach = 2 * 0.75 + PROP_BODIES.lamp_post.hitRadius;
    expect(grid.hits({ x: reach + 0.05, y: 0, z: 0, radius: 2 })).toEqual([]);
  });

  it("finds props across grid cells", () => {
    expect(grid.hits({ x: 30, y: -1.9, z: 0, radius: 2 })).toEqual([1]);
  });

  it("skips props already broken", () => {
    expect(grid.hits({ x: 0, y: 0, z: 0, radius: 2 }, (index) => index === 0)).toEqual([]);
  });

  describe("when airborne", () => {
    it("clears a bench far below", () => {
      expect(grid.hits({ x: 0, y: 50, z: 1.5, radius: 2 })).toEqual([]);
    });

    it("still clips a tall tree", () => {
      expect(grid.hits({ x: 30, y: 0, z: 5, radius: 2 })).toEqual([1]);
    });
  });

  describe("with someone on foot", () => {
    it("blocks the prop's body plus their radius", () => {
      expect(grid.blocks(0, 51.2, 0.4)).toBe(true);
      expect(grid.blocks(0, 51.4, 0.4)).toBe(false);
    });

    it("finds a prop across grid cells", () => {
      expect(grid.blocks(32.5, 0, 2)).toBe(true);
    });
  });

  it("measures height from the prop base", () => {
    const hilly = new PropGrid(
      [item("bench", 0, 0)],
      () => 20,
      () => 1,
    );
    expect(hilly.hits({ x: 0, y: 0, z: 20.5, radius: 2 })).toEqual([0]);
  });
});

describe("shatterChunks", () => {
  it("scales the count with the quality budget", () => {
    expect(shatterChunks("tree_round", IMPACT, 1, seeded(), 1)).toHaveLength(26);
    expect(shatterChunks("tree_round", IMPACT, 0.35, seeded(), 1)).toHaveLength(9);
  });

  it("never drops below the minimum", () => {
    expect(chunkCount("post_box", 0.01)).toBe(MIN_CHUNKS);
  });

  it("uses only the prop's colours", () => {
    const colours = new Set<ColorRepresentation>(
      BREAK_RECIPES.phone_box.parts.map((part) => part.color),
    );
    const chunks = shatterChunks("phone_box", IMPACT, 1, seeded(), 1);
    expect(chunks.every((chunk) => colours.has(chunk.color))).toBe(true);
  });

  it("puts leaves high and trunk low", () => {
    const chunks = shatterChunks("tree_tall", IMPACT, 1, seeded(), 1);
    const height = (color: string) =>
      Math.max(...chunks.filter((c) => c.color === color).map((c) => c.z - IMPACT.base));
    const lowest = (color: string) =>
      Math.min(...chunks.filter((c) => c.color === color).map((c) => c.z - IMPACT.base));
    expect(height("#7A5233")).toBeLessThanOrEqual(PROP_BODIES.tree_tall.height * 0.55);
    expect(lowest("#4CBB4A")).toBeGreaterThanOrEqual(PROP_BODIES.tree_tall.height * 0.55);
  });

  it("throws debris up and along the impact", () => {
    const chunks = shatterChunks("bench", IMPACT, 1, seeded(), 1);
    expect(meanVx(chunks)).toBeGreaterThan(IMPACT.vx);
    expect(chunks.every((chunk) => chunk.vz > 0)).toBe(true);
  });

  it("pushes debris at twice the cab's speed", () => {
    const chunks = shatterChunks("tree_round", IMPACT, 1, seeded(), 1);
    expect(meanVx(chunks) / IMPACT.vx).toBeCloseTo(MOMENTUM_GAIN, 0);
  });

  describe("with a cab past the push cap", () => {
    it("pushes at twice the cap", () => {
      const fast = { ...IMPACT, vx: 200 };
      const chunks = shatterChunks("tree_round", fast, 1, seeded(), 1);
      expect(meanVx(chunks)).toBeGreaterThan(80);
      expect(meanVx(chunks)).toBeLessThan(120);
    });
  });

  describe("with a grown prop", () => {
    it("throws chunks higher and larger than the base size", () => {
      const top = (size: number) =>
        Math.max(...shatterChunks("tree_round", IMPACT, 1, seeded(), size).map((c) => c.z));
      const biggest = (size: number) =>
        Math.max(...shatterChunks("tree_round", IMPACT, 1, seeded(), size).map((c) => c.size));
      expect(top(1.2)).toBeGreaterThan(top(1));
      expect(biggest(1.2)).toBeGreaterThan(biggest(1));
    });
  });

  describe("without impact speed", () => {
    it("bursts evenly", () => {
      const still = { ...IMPACT, vx: 0, vy: 0 };
      const chunks = shatterChunks("tree_round", still, 1, seeded(), 1);
      expect(Math.abs(meanVx(chunks))).toBeLessThan(2);
    });
  });
});

describe("shatterAdChunks", () => {
  const impact = { ...IMPACT, heading: 0 };

  it("spreads along the billboard's width", () => {
    const chunks = shatterAdChunks("billboard", impact, 1, seeded());
    const ys = chunks.map((chunk) => chunk.y);
    const half = AD_FACES.billboard.width / 2 + 0.5;
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(half);
    expect(ys.every((y) => Math.abs(y) <= half)).toBe(true);
  });

  it("throws the poster from panel height", () => {
    const chunks = shatterAdChunks("billboard", impact, 1, seeded());
    const paper = chunks.filter((chunk) => chunk.color === "#F2E8CF");
    const { elevation } = AD_FACES.billboard;
    expect(paper.length).toBeGreaterThan(0);
    expect(paper.every((chunk) => chunk.z - IMPACT.base >= elevation - 0.1)).toBe(true);
  });

  it("cuts the poster into flat shards", () => {
    const chunks = shatterAdChunks("billboard", impact, 1, seeded());
    const poster = chunks.filter((chunk) => chunk.color !== "#2B2F3A");
    for (const { size, dims } of poster) {
      const [width, height, depth] = dims!.map((d) => d * size);
      expect(depth).toBeLessThan(0.1);
      expect(Math.min(width!, height!)).toBeGreaterThan(depth! * 8);
    }
  });

  it("snaps the frame into long bars", () => {
    const chunks = shatterAdChunks("billboard", impact, 1, seeded());
    const frame = chunks.filter((chunk) => chunk.color === "#2B2F3A");
    expect(frame.length).toBeGreaterThan(0);
    for (const { dims } of frame) {
      const [length, ...thickness] = dims!;
      expect(Math.max(...thickness)).toBeLessThan(length! / 5);
    }
  });

  it("breaks a post into fewer chunks", () => {
    const post = shatterAdChunks("post", impact, 1, seeded()).length;
    expect(post).toBeLessThan(shatterAdChunks("billboard", impact, 1, seeded()).length);
  });

  it("scales the count with the budget", () => {
    const full = shatterAdChunks("billboard", impact, 1, seeded()).length;
    expect(shatterAdChunks("billboard", impact, 0.5, seeded())).toHaveLength(full / 2);
  });
});

describe("growScale", () => {
  it("grows from nothing to full size", () => {
    expect([growScale(-1), growScale(0), growScale(1), growScale(2)]).toEqual([0, 0, 1, 1]);
  });

  it("overshoots before settling", () => {
    expect(growScale(0.8)).toBeGreaterThan(1);
  });
});

describe("ShatterClock", () => {
  it("breaks each prop once", () => {
    const clock = new ShatterClock();
    expect(clock.break(4, 0)).toBe(true);
    expect(clock.break(4, 1)).toBe(false);
  });

  it("keeps a prop gone for 45 s", () => {
    const clock = new ShatterClock();
    clock.break(4, 0);
    expect(clock.tick(REGROW_SECONDS - 0.01)).toEqual({ growing: [], restored: [] });
  });

  it("scales the prop back in", () => {
    const clock = new ShatterClock();
    clock.break(4, 0);
    const { growing } = clock.tick(REGROW_SECONDS + GROW_SECONDS / 2);
    expect(growing.map((entry) => entry.index)).toEqual([4]);
    expect(growing[0]!.scale).toBeCloseTo(growScale(0.5));
  });

  it("restores the prop when grown", () => {
    const clock = new ShatterClock();
    clock.break(4, 0);
    expect(clock.tick(REGROW_SECONDS + GROW_SECONDS).restored).toEqual([4]);
    expect(clock.has(4)).toBe(false);
    expect(clock.break(4, 50)).toBe(true);
  });
});

describe("ShatterClock.clear", () => {
  it("returns and forgets every broken prop", () => {
    const clock = new ShatterClock();
    clock.break(4, 0);
    clock.break(9, 1);
    expect(clock.clear()).toEqual([4, 9]);
    expect(clock.count).toBe(0);
    expect(clock.break(4, 2)).toBe(true);
  });
});

describe("debrisColors", () => {
  it("weights colours by their share", () => {
    const colors = debrisColors([
      { color: "#111111", share: 0.7 },
      { color: "#eeeeee", share: 0.3 },
    ]);
    expect(colors.filter((color) => color === "#111111")).toHaveLength(7);
    expect(colors.filter((color) => color === "#eeeeee")).toHaveLength(3);
  });

  describe("with a sliver of a colour", () => {
    it("keeps one slot for it", () => {
      const colors = debrisColors([
        { color: "#111111", share: 0.99 },
        { color: "#eeeeee", share: 0.01 },
      ]);
      expect(colors).toContain("#eeeeee");
    });
  });
});

describe("SMASHABLE_DEBRIS", () => {
  it("colours every smashable model's burst", () => {
    for (const kind of Object.keys(SMASHABLE_MODELS) as (keyof typeof SMASHABLE_MODELS)[]) {
      expect(debrisColors(SMASHABLE_DEBRIS[kind] ?? []), kind).not.toHaveLength(0);
    }
  });
});
