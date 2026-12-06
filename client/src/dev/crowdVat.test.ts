import { describe, expect, it } from "vitest";
import {
  bakeVat,
  blendMorph,
  CLIP_FRAMES,
  clipWeights,
  MORPH_KEYS,
  vatInstance,
  vatLayout,
} from "./crowdVat.ts";

describe("vatLayout", () => {
  it("stacks clips as consecutive rows", () => {
    const layout = vatLayout(1409, [24, 32], 4096);
    expect([layout.width, layout.height]).toEqual([1409, 56]);
    expect(layout.clipStart).toEqual([0, 24]);
  });

  it("rejects too many vertices for the GPU", () => {
    expect(() => vatLayout(5000, [24], 4096)).toThrow(/exceeds the GPU limit/);
  });

  it("rejects too many rows for the GPU", () => {
    expect(() => vatLayout(100, [24, 32], 40)).toThrow(/exceeds the GPU limit/);
  });

  it("rejects a clip too short to loop", () => {
    expect(() => vatLayout(100, [24, 1], 4096)).toThrow(/at least 2 whole frames/);
  });

  it("rejects an empty clip list", () => {
    expect(() => vatLayout(100, [], 4096)).toThrow(/at least 2 whole frames/);
  });
});

describe("blendMorph", () => {
  const base = new Float32Array([1, 1, 1, 2, 2, 2]);
  const lift = new Float32Array([0, 1, 0, 0, 1, 0]);
  const push = new Float32Array([1, 0, 0, 0, 0, 0]);

  it("adds weighted relative targets", () => {
    expect([...blendMorph(base, [lift, push], [0.5, 2])]).toEqual([3, 1.5, 1, 2, 2.5, 2]);
  });

  it("returns the base for zero weights", () => {
    expect([...blendMorph(base, [lift, push], [0, 0])]).toEqual([...base]);
  });

  it("leaves the base untouched", () => {
    blendMorph(base, [lift], [1]);
    expect([...base]).toEqual([1, 1, 1, 2, 2, 2]);
  });

  it("rejects mismatched weight count", () => {
    expect(() => blendMorph(base, [lift], [1, 1])).toThrow(/1 morph targets but 2 weights/);
  });
});

describe("clipWeights", () => {
  it("gives one 0..1 weight per key", () => {
    for (const clip of [0, 1]) {
      for (let step = 0; step < 20; step += 1) {
        const weights = clipWeights(clip, step / 20);
        expect(weights).toHaveLength(MORPH_KEYS.length);
        for (const weight of weights) expect(weight).toBeGreaterThanOrEqual(0);
        for (const weight of weights) expect(weight).toBeLessThanOrEqual(1);
      }
    }
  });

  it("loops: cycle 1 equals cycle 0", () => {
    for (const clip of [0, 1]) {
      clipWeights(clip, 1).forEach((weight, key) =>
        expect(weight).toBeCloseTo(clipWeights(clip, 0)[key]!, 10),
      );
    }
  });

  it("rejects an unknown clip", () => {
    expect(() => clipWeights(2, 0)).toThrow(/Unknown crowd clip/);
  });
});

describe("bakeVat", () => {
  const targets = [new Float32Array([0, 1, 0, 0, 2, 0]), new Float32Array([1, 0, 0, 3, 0, 0])];
  const layout = vatLayout(2, [4, 8], 64);
  const weightsAt = (clip: number, cycle: number): number[] => [clip + 1, cycle];
  const texel = (data: Float32Array, row: number, vertex: number): number[] => {
    const at = (row * layout.width + vertex) * 4;
    return [...data.subarray(at, at + 4)];
  };

  it("sizes the texture as width × rows × 4", () => {
    expect(bakeVat(layout, targets, weightsAt)).toHaveLength(2 * 12 * 4);
  });

  it("stores vertex displacement per frame", () => {
    const data = bakeVat(layout, targets, weightsAt);
    expect(texel(data, 2, 0)).toEqual([0.5, 1, 0, 0]);
    expect(texel(data, 2, 1)).toEqual([1.5, 2, 0, 0]);
  });

  it("starts the second clip at its own row", () => {
    const data = bakeVat(layout, targets, weightsAt);
    expect(texel(data, 4 + 4, 0)).toEqual([0.5, 2, 0, 0]);
  });

  it("samples each frame, not the loop point", () => {
    const seen: number[] = [];
    bakeVat(layout, targets, (clip, cycle) => {
      if (clip === 0) seen.push(cycle);
      return [0, 0];
    });
    expect(seen).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it("bakes the production clips", () => {
    const production = vatLayout(2, CLIP_FRAMES, 4096);
    const keyed = MORPH_KEYS.map(() => new Float32Array(6));
    expect(bakeVat(production, keyed, clipWeights)).toHaveLength(
      production.width * production.height * 4,
    );
  });
});

describe("vatInstance", () => {
  const layout = vatLayout(10, [24, 32], 64);

  it("points an instance at its clip rows", () => {
    expect(vatInstance(layout, 1, 0.25)).toEqual([24, 32, 0.25]);
  });

  it("wraps the phase into 0..1", () => {
    expect(vatInstance(layout, 0, 1.25)[2]).toBeCloseTo(0.25, 10);
    expect(vatInstance(layout, 0, -0.25)[2]).toBeCloseTo(0.75, 10);
  });

  it("rejects an unknown clip", () => {
    expect(() => vatInstance(layout, 2, 0)).toThrow(/Unknown crowd clip/);
  });
});
