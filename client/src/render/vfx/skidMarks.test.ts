import type { BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import { SkidMarks } from "./skidMarks.ts";

describe("SkidMarks.clear", () => {
  it("wipes every laid mark", () => {
    const skids = new SkidMarks(4);
    skids.mark(0, 0, 0, 0);
    skids.mark(0, 2, 0, 0);
    skids.clear();
    const position = skids.mesh.geometry.getAttribute("position").array;
    expect([...position].every((value) => value === 0)).toBe(true);
  });

  it("starts a fresh track after", () => {
    const skids = new SkidMarks(4);
    skids.mark(0, 0, 0, 0);
    skids.clear();
    skids.mark(0, 2, 0, 0);
    const position = skids.mesh.geometry.getAttribute("position").array;
    expect([...position].every((value) => value === 0)).toBe(true);
  });
});

describe("SkidMarks submission", () => {
  const INDICES_PER_MARK = 6;

  describe("when nothing is laid", () => {
    it("stays out of the draw", () => {
      expect(new SkidMarks(4).mesh.visible).toBe(false);
    });
  });

  describe("with laid marks", () => {
    it("draws only the laid segments", () => {
      const skids = new SkidMarks(4);
      skids.mark(0, 0, 0, 0);
      skids.mark(0, 2, 0, 0);
      skids.mark(0, 4, 0, 0);
      expect(skids.mesh.visible).toBe(true);
      expect(skids.mesh.geometry.drawRange.count).toBe(2 * INDICES_PER_MARK);
    });

    it("draws the whole ring once it wraps", () => {
      const skids = new SkidMarks(2);
      for (let step = 0; step < 6; step++) skids.mark(0, step * 2, 0, 0);
      expect(skids.mesh.geometry.drawRange.count).toBe(2 * INDICES_PER_MARK);
    });
  });

  describe("when cleared", () => {
    it("leaves the draw again", () => {
      const skids = new SkidMarks(4);
      skids.mark(0, 0, 0, 0);
      skids.mark(0, 2, 0, 0);
      skids.clear();
      expect(skids.mesh.visible).toBe(false);
    });
  });

  describe("facing", () => {
    it("faces up whatever the travel direction", () => {
      const skids = new SkidMarks(4);
      skids.mark(0, 0, 0, 0);
      skids.mark(0, 2, 0, 0);
      skids.mark(0, 2, 0, 2);
      const position = skids.mesh.geometry.getAttribute("position").array;
      const index = skids.mesh.geometry.getIndex()!.array;
      const vert = (i: number): readonly [number, number, number] => [
        position[i * 3]!,
        position[i * 3 + 1]!,
        position[i * 3 + 2]!,
      ];
      const drawn = skids.mesh.geometry.drawRange.count;
      for (let t = 0; t < drawn; t += 3) {
        const a = vert(index[t]!);
        const b = vert(index[t + 1]!);
        const c = vert(index[t + 2]!);
        const e1: readonly [number, number, number] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const e2: readonly [number, number, number] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        expect(e1[2] * e2[0] - e1[0] * e2[2]).toBeGreaterThan(0);
      }
    });
  });

  describe("upload ranges", () => {
    it("records a bounded update range for the newly written skid segment", () => {
      const skids = new SkidMarks(100);
      skids.mark(0, 0, 0, 0);
      skids.mark(0, 2, 0, 0);
      const pos = skids.mesh.geometry.getAttribute("position") as BufferAttribute;
      expect(pos.updateRanges).toEqual([{ start: 0, count: 12 }]);
    });
  });
});
