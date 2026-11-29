import { describe, expect, it } from "vitest";
import { groundDetailPixels } from "./groundDetail.ts";

const SIZE = 128;
const pixels = groundDetailPixels(SIZE);
const at = (x: number, y: number, channel: number) => pixels[(y * SIZE + x) * 4 + channel]!;

function meanStep(channel: number, from: (i: number) => [number, number, number, number]) {
  let total = 0;
  for (let i = 0; i < SIZE; i++) {
    const [ax, ay, bx, by] = from(i);
    total += Math.abs(at(ax, ay, channel) - at(bx, by, channel));
  }
  return total / SIZE;
}

describe("groundDetailPixels", () => {
  describe.each([
    ["asphalt", 0],
    ["slabs", 1],
    ["plaza", 2],
    ["grass", 3],
  ])("with the %s channel", (_name, channel) => {
    it("averages near mid-grey", () => {
      let sum = 0;
      for (let i = channel; i < pixels.length; i += 4) sum += pixels[i]!;
      expect(sum / (SIZE * SIZE)).toBeGreaterThan(110);
      expect(sum / (SIZE * SIZE)).toBeLessThan(150);
    });

    it("tiles without a visible seam", () => {
      let roughest = 0;
      for (let x = 0; x < SIZE - 1; x++) {
        roughest = Math.max(
          roughest,
          meanStep(channel, (i) => [x, i, x + 1, i]),
        );
      }
      expect(meanStep(channel, (i) => [SIZE - 1, i, 0, i])).toBeLessThanOrEqual(roughest);
    });

    it("carries visible detail", () => {
      let min = 255;
      let max = 0;
      for (let i = channel; i < pixels.length; i += 4) {
        min = Math.min(min, pixels[i]!);
        max = Math.max(max, pixels[i]!);
      }
      expect(max - min).toBeGreaterThan(40);
    });
  });

  describe("with the slabs channel", () => {
    it("darkens the joints between slabs", () => {
      const rowMean = (y: number) => {
        let sum = 0;
        for (let x = 0; x < SIZE; x++) sum += at(x, y, 1);
        return sum / SIZE;
      };
      const joint = SIZE / 6;
      expect(rowMean(Math.round(joint))).toBeLessThan(rowMean(Math.round(joint * 1.5)) - 20);
    });
  });

  describe("with the plaza channel", () => {
    it("frames the flags with a darker band", () => {
      const band = SIZE / 16;
      let edge = 0;
      let inner = 0;
      let edges = 0;
      let inners = 0;
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const border = Math.min(x, SIZE - 1 - x, y, SIZE - 1 - y) < band;
          if (border) {
            edge += at(x, y, 2);
            edges++;
          } else {
            inner += at(x, y, 2);
            inners++;
          }
        }
      }
      expect(edge / edges).toBeLessThan(inner / inners - 10);
    });
  });
});
