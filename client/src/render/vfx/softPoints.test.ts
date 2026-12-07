import { Texture, type BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import { SoftPoints } from "./softPoints.ts";

const at = { x: 10, y: 2, z: -5 };

function puffAlphaAfterStep(eye?: { x: number; y: number; z: number }): number {
  const puffs = new SoftPoints({ map: new Texture(), capacity: 4 });
  puffs.emit({ ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 1, size: 1, grow: 0 });
  puffs.update(0.1, eye);
  return puffs.points.geometry.getAttribute("alpha").getX(0);
}

describe("SoftPoints near the camera", () => {
  describe("when the camera sits in a puff", () => {
    it("hides it", () => {
      expect(puffAlphaAfterStep({ ...at, y: at.y + 0.3 })).toBe(0);
    });
  });

  describe("when the camera is a few metres away", () => {
    it("keeps the puff", () => {
      expect(puffAlphaAfterStep({ ...at, z: at.z - 4 })).toBeCloseTo(puffAlphaAfterStep());
    });
  });
});

describe("SoftPoints uploads", () => {
  const STEP = 1 / 60;
  const puff = { ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 1, size: 1, grow: 0 };
  const attribute = (puffs: SoftPoints, name: string) =>
    puffs.points.geometry.getAttribute(name) as BufferAttribute;
  const versions = (puffs: SoftPoints): number[] =>
    ["position", "color", "size", "alpha"].map((name) => attribute(puffs, name).version);

  describe("when nothing is alive", () => {
    it("uploads nothing", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 8 });
      puffs.update(STEP);
      expect(versions(puffs)).toEqual([0, 0, 0, 0]);
    });
  });

  describe("with live puffs", () => {
    it("uploads only the live range", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 8 });
      puffs.emit(puff);
      puffs.emit(puff);
      puffs.update(STEP);
      expect(versions(puffs)).toEqual([1, 1, 1, 1]);
      expect(attribute(puffs, "position").updateRanges).toEqual([{ start: 0, count: 6 }]);
      expect(attribute(puffs, "alpha").updateRanges).toEqual([{ start: 0, count: 2 }]);
    });
  });

  describe("when the last puff dies", () => {
    it("clears it once, then idles", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 8 });
      puffs.emit({ ...puff, life: STEP / 2 });
      puffs.update(STEP);
      puffs.update(STEP);
      expect(attribute(puffs, "alpha").getX(0)).toBe(0);
      expect(versions(puffs)).toEqual([1, 1, 1, 1]);
    });
  });

  describe("when a puff is emitted with no life", () => {
    it("uploads no negative range", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 8 });
      puffs.emit({ ...puff, life: 0 });
      puffs.update(STEP);
      expect(versions(puffs)).toEqual([0, 0, 0, 0]);
      expect(attribute(puffs, "position").updateRanges).toEqual([]);
    });
  });

  describe("when updates run before a render", () => {
    it("keeps one range per upload", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 8 });
      puffs.emit(puff);
      puffs.update(STEP);
      puffs.update(STEP);
      expect(attribute(puffs, "position").updateRanges).toEqual([{ start: 0, count: 3 }]);
    });
  });
});

describe("SoftPoints.expire", () => {
  it("hides every puff next update", () => {
    const puffs = new SoftPoints({ map: new Texture(), capacity: 4 });
    puffs.emit({ ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 5, size: 1, grow: 0 });
    puffs.update(0.1);
    puffs.expire();
    puffs.update(0.1);
    expect(puffs.count).toBe(0);
    expect(puffs.points.geometry.getAttribute("alpha").getX(0)).toBe(0);
  });
});

describe("SoftPoints submission", () => {
  const puff = { ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 0.1, size: 1, grow: 0 };

  describe("when nothing is alive", () => {
    it("stays out of the draw", () => {
      expect(new SoftPoints({ map: new Texture(), capacity: 4 }).points.visible).toBe(false);
    });
  });

  describe("with a live puff", () => {
    it("draws from the emit on", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 4 });
      puffs.emit(puff);
      expect(puffs.points.visible).toBe(true);
    });
  });

  describe("when every puff has died", () => {
    it("leaves the draw", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 4 });
      puffs.emit(puff);
      puffs.update(0.05);
      puffs.update(0.1);
      expect(puffs.points.visible).toBe(false);
    });
  });
});

describe("SoftPoints draw range", () => {
  const puff = { ...at, vx: 0, vy: 0, vz: 0, color: "#ffffff", life: 1, size: 1, grow: 0 };

  describe("when few puffs live in a big pool", () => {
    it("draws only the live span", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 100 });
      puffs.emit(puff);
      puffs.emit(puff);
      puffs.update(0.01);
      expect(puffs.points.geometry.drawRange).toEqual({ start: 0, count: 2 });
    });
  });

  describe("when emitted before the update", () => {
    it("is already inside the range", () => {
      const puffs = new SoftPoints({ map: new Texture(), capacity: 100 });
      puffs.emit(puff);
      expect(puffs.points.geometry.drawRange.count).toBeGreaterThanOrEqual(1);
    });
  });
});
