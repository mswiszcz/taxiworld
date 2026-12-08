import { describe, expect, it } from "vitest";
import { waterNoise } from "./toonWater.ts";

const SIZE = 64;
const noise = waterNoise(SIZE);
const at = (x: number, y: number, channel: number) => noise[(y * SIZE + x) * 4 + channel]!;

function steps(channel: number, horizontal: boolean): { interior: number; seam: number } {
  let interior = 0;
  let seam = 0;
  for (let a = 0; a < SIZE; a++) {
    for (let b = 0; b < SIZE; b++) {
      const next = (b + 1) % SIZE;
      const step = horizontal
        ? Math.abs(at(b, a, channel) - at(next, a, channel))
        : Math.abs(at(a, b, channel) - at(a, next, channel));
      if (next === 0) seam = Math.max(seam, step);
      else interior = Math.max(interior, step);
    }
  }
  return { interior, seam };
}

describe("waterNoise", () => {
  for (const [channel, name] of [
    [0, "foam"],
    [1, "warp x"],
    [2, "warp y"],
  ] as const) {
    describe(`with the ${name} channel`, () => {
      it("tiles without a seam across columns", () => {
        const { interior, seam } = steps(channel, true);
        expect(seam).toBeLessThanOrEqual(interior);
      });

      it("tiles without a seam across rows", () => {
        const { interior, seam } = steps(channel, false);
        expect(seam).toBeLessThanOrEqual(interior);
      });
    });
  }

  it("spans a usable range in every channel", () => {
    for (const channel of [0, 1, 2]) {
      const values = Array.from({ length: SIZE * SIZE }, (_, i) => noise[i * 4 + channel]!);
      expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(150);
    }
  });

  it("spreads foam values evenly", () => {
    const foam = Array.from({ length: SIZE * SIZE }, (_, i) => noise[i * 4]!);
    for (const cut of [0.25, 0.5, 0.9]) {
      const above = foam.filter((value) => value > cut * 255).length / foam.length;
      expect(above).toBeCloseTo(1 - cut, 1);
    }
  });
});
