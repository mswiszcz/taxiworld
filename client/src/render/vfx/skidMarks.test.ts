import { describe, expect, it } from "vitest";
import { SKID_RETIRE_SECONDS, SkidMarks } from "./skidMarks.ts";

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
});

describe("SkidMarks.retire", () => {
  const INDICES_PER_MARK = 6;
  const laid = (count: number, capacity = 8): SkidMarks => {
    const skids = new SkidMarks(capacity);
    for (let step = 0; step <= count; step++) skids.mark(0, step * 2, 0, 0);
    return skids;
  };
  const drawn = (skids: SkidMarks): number =>
    skids.mesh.visible ? skids.mesh.geometry.drawRange.count / INDICES_PER_MARK : 0;

  describe("when marks are laid", () => {
    it("draws fewer as time passes", () => {
      const skids = laid(6);
      skids.retire(SKID_RETIRE_SECONDS / 2);
      expect(drawn(skids)).toBeLessThan(6);
      expect(drawn(skids)).toBeGreaterThan(0);
    });

    it("leaves the draw once the time is up", () => {
      const skids = laid(6);
      skids.retire(SKID_RETIRE_SECONDS);
      expect(skids.mesh.visible).toBe(false);
    });

    it("drops the oldest marks first", () => {
      const skids = laid(4);
      skids.retire(SKID_RETIRE_SECONDS / 2);
      const { start, count } = skids.mesh.geometry.drawRange;
      expect(start).toBeGreaterThan(0);
      expect(start + count).toBe(4 * INDICES_PER_MARK);
    });
  });

  describe("when the ring has wrapped", () => {
    it("still ends with nothing drawn", () => {
      const skids = laid(20, 4);
      skids.retire(SKID_RETIRE_SECONDS / 2);
      expect(drawn(skids)).toBeLessThan(4);
      skids.retire(SKID_RETIRE_SECONDS);
      expect(skids.mesh.visible).toBe(false);
    });
  });

  describe("when marks are laid again afterwards", () => {
    it("starts a fresh history", () => {
      const skids = laid(6);
      skids.retire(SKID_RETIRE_SECONDS / 2);
      skids.lift(0);
      skids.mark(0, 50, 0, 0);
      skids.mark(0, 52, 0, 0);
      expect(drawn(skids)).toBe(1);
    });
  });

  describe("without marks", () => {
    it("does nothing", () => {
      const skids = new SkidMarks(4);
      skids.retire(1);
      expect(skids.mesh.visible).toBe(false);
    });
  });
});
