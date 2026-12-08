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
