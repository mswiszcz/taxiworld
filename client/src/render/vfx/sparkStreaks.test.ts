import { Color, Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SparkStreaks, streakLength } from "./sparkStreaks.ts";

const STEP = 1 / 60;

function lengthOf(streaks: SparkStreaks, index: number): number {
  const matrix = new Matrix4();
  streaks.mesh.getMatrixAt(index, matrix);
  const scale = new Vector3();
  matrix.decompose(new Vector3(), new Quaternion(), scale);
  return scale.z;
}

function isHidden(streaks: SparkStreaks, index: number): boolean {
  const m = streaks.mesh.instanceMatrix.array;
  return [0, 5, 10].every((diagonal) => m[index * 16 + diagonal] === 0);
}

describe("streakLength", () => {
  it("grows with speed", () => {
    expect(streakLength(12)).toBeGreaterThan(streakLength(6));
  });

  it("never exceeds the length cap", () => {
    expect(streakLength(500)).toBeLessThanOrEqual(0.5);
  });
});

describe("SparkStreaks", () => {
  describe("with a stretch", () => {
    it("draws a longer streak at the same speed", () => {
      const streaks = new SparkStreaks(2);
      streaks.emit(0, 5, 0, 5, 0, 0, 1, 0, 1, 1);
      streaks.emit(0, 5, 0, 5, 0, 0, 1, 0, 1, 1.5);
      streaks.update(STEP);
      expect(lengthOf(streaks, 1) / lengthOf(streaks, 0)).toBeCloseTo(1.5, 5);
    });
  });

  describe("when thrown fast", () => {
    it("slows down under drag", () => {
      const streaks = new SparkStreaks(1);
      streaks.emit(0, 100, 0, 40, 0, 0, 1, 0);
      const x = (): number =>
        new Vector3().setFromMatrixPosition(streaks.mesh.getMatrixAt(0, new Matrix4())).x;
      const run = (frames: number): void => {
        for (let n = 0; n < frames; n++) streaks.update(STEP);
      };
      run(6);
      const early = x();
      run(6);
      expect(x() - early).toBeLessThan(early * 0.95);
    });
  });

  describe("without sparks", () => {
    it("draws nothing", () => {
      expect(new SparkStreaks(10).mesh.visible).toBe(false);
    });
  });

  describe("when emitted before the frame's update", () => {
    it("is already drawn", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 1, 0, 5, 2, 0, 0.3, 0);
      expect(streaks.mesh.visible).toBe(true);
    });
  });

  describe("when a spark hangs motionless", () => {
    it("keeps a finite matrix", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 5, 0, 0, 0, 0, 1, 0);
      streaks.update(0);
      expect(streaks.mesh.instanceMatrix.array.every(Number.isFinite)).toBe(true);
    });
  });

  describe("when a spark is emitted", () => {
    it("shows until its life runs out", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 1, 0, 5, 2, 0, 0.3, 0);
      streaks.update(STEP);
      expect(streaks.count).toBe(1);
      expect(streaks.mesh.visible).toBe(true);
      for (let t = 0; t < 0.4; t += STEP) streaks.update(STEP);
      expect(streaks.count).toBe(0);
      expect(streaks.mesh.visible).toBe(false);
    });

    it("stretches along its velocity", () => {
      const slow = new SparkStreaks(10);
      const fast = new SparkStreaks(10);
      slow.emit(0, 1, 0, 3, 0, 0, 0.5, 0);
      fast.emit(0, 1, 0, 12, 0, 0, 0.5, 0);
      slow.update(STEP);
      fast.update(STEP);
      expect(lengthOf(fast, 0)).toBeGreaterThan(lengthOf(slow, 0));
    });

    it("shrinks to nothing before it vanishes", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 5, 0, 8, 0, 0, 0.4, 0);
      streaks.update(STEP);
      const fresh = lengthOf(streaks, 0);
      for (let t = 0; t < 0.36; t += STEP) streaks.update(STEP);
      expect(lengthOf(streaks, 0)).toBeLessThan(fresh / 2);
    });

    it("falls under gravity, dies on the ground", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 0.3, 0, 0, 0, 0, 5, 0);
      for (let t = 0; t < 1; t += STEP) streaks.update(STEP);
      expect(streaks.count).toBe(0);
    });
  });

  describe("when emitted above raised ground", () => {
    it("dies at its own floor, not at zero", () => {
      const streaks = new SparkStreaks(10);
      streaks.emit(0, 20.3, 0, 0, 0, 0, 5, 20);
      for (let t = 0; t < 1; t += STEP) streaks.update(STEP);
      expect(streaks.count).toBe(0);
    });
  });

  describe("when the pool is full", () => {
    it("stays at its size", () => {
      const streaks = new SparkStreaks(3);
      for (let i = 0; i < 10; i++) streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.update(STEP);
      expect(streaks.count).toBe(3);
    });
  });

  describe("when expired", () => {
    it("clears every spark", () => {
      const streaks = new SparkStreaks(5);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.expire();
      streaks.update(STEP);
      expect(streaks.count).toBe(0);
    });

    it("does not revive them on the next emit", () => {
      const streaks = new SparkStreaks(5);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.update(STEP);
      streaks.expire();
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.update(STEP);
      expect(streaks.count).toBe(1);
      expect(streaks.mesh.count).toBe(1);
    });
  });

  describe("when few sparks live in a big pool", () => {
    it("draws only up to the last live slot", () => {
      const streaks = new SparkStreaks(100);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.update(STEP);
      expect(streaks.mesh.count).toBe(2);
    });

    it("shrinks again as the last spark dies", () => {
      const streaks = new SparkStreaks(100);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 0.05, 0);
      streaks.update(STEP);
      expect(streaks.mesh.count).toBe(2);
      streaks.update(0.1);
      expect(streaks.mesh.count).toBe(1);
    });
  });

  describe("when a spark in the middle dies", () => {
    it("closes the gap instead of drawing it", () => {
      const streaks = new SparkStreaks(100);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 0.05, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0);
      streaks.update(STEP);
      streaks.update(0.1);
      expect(streaks.mesh.count).toBe(2);
      expect(isHidden(streaks, 0)).toBe(false);
      expect(isHidden(streaks, 1)).toBe(false);
    });
  });

  describe("when full of longer-lived sparks", () => {
    it("replaces the one with least life left", () => {
      const streaks = new SparkStreaks(3);
      streaks.emit(0, 5, 0, 1, 0, 0, 5, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 0.1, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 5, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 5, 0);
      for (let t = 0; t < 0.3; t += STEP) streaks.update(STEP);
      expect(streaks.count).toBe(3);
    });
  });

  describe("with drift tier tones", () => {
    it("colors tier 1 cyan and tier 2 gold/orange", () => {
      const streaks = new SparkStreaks(3);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0, 1, 1, 0);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0, 1, 1, 1);
      streaks.emit(0, 5, 0, 1, 0, 0, 1, 0, 1, 1, 2);
      streaks.update(STEP);
      const cyan = new Color();
      const gold = new Color();
      streaks.mesh.getColorAt(1, cyan);
      streaks.mesh.getColorAt(2, gold);
      expect(cyan.b).toBeGreaterThan(cyan.r);
      expect(gold.r).toBeGreaterThan(gold.b);
    });
  });
});
