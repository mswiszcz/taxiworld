import { mulberry32 } from "@taxiworld/shared";
import { Matrix4, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BoostEnvelope, BoostFlame, flameLength } from "./boostFlame.ts";

const STEP = 1 / 60;

function run(envelope: BoostEnvelope, boost: boolean, seconds: number, reduced = false): void {
  for (let t = 0; t < seconds; t += STEP) envelope.update(boost, false, STEP, reduced);
}

describe("BoostEnvelope", () => {
  describe("when boost starts", () => {
    it("reports the onset on that frame only", () => {
      const envelope = new BoostEnvelope();
      envelope.update(true, false, STEP, false);
      expect(envelope.onset).toBe(true);
      envelope.update(true, false, STEP, false);
      expect(envelope.onset).toBe(false);
    });

    it("reports the onset of a dash during boost", () => {
      const envelope = new BoostEnvelope();
      run(envelope, true, 1);
      envelope.update(true, true, STEP, false);
      expect(envelope.onset).toBe(true);
    });

    it("reaches full strength within a tenth of a second", () => {
      const envelope = new BoostEnvelope();
      run(envelope, true, 0.1);
      expect(envelope.strength).toBeCloseTo(1, 1);
    });
  });

  describe("when boost ends", () => {
    it("shrinks to nothing, slower than it grew", () => {
      const envelope = new BoostEnvelope();
      run(envelope, true, 1);
      run(envelope, false, 0.1);
      expect(envelope.strength).toBeGreaterThan(0.1);
      run(envelope, false, 1);
      expect(envelope.strength).toBe(0);
    });
  });

  describe("with a dash", () => {
    it("pops, and the pop dies away", () => {
      const envelope = new BoostEnvelope();
      envelope.update(true, true, STEP, false);
      expect(envelope.pop).toBe(1);
      run(envelope, true, 0.5);
      expect(envelope.pop).toBe(0);
    });
  });

  describe("with reduced motion", () => {
    it("never pops, but still reports the onset", () => {
      const envelope = new BoostEnvelope();
      envelope.update(true, true, STEP, true);
      expect(envelope.pop).toBe(0);
      expect(envelope.onset).toBe(true);
    });
  });
});

describe("flameLength", () => {
  it("is zero without boost", () => {
    expect(flameLength(0, 0, 1, false)).toBe(0);
  });

  it("flickers between a short and a long flame", () => {
    const short = flameLength(1, 0, -1, false);
    const long = flameLength(1, 0, 1, false);
    expect(short).toBeGreaterThan(0);
    expect(long).toBeGreaterThan(short);
  });

  it("never passes the cap, even popping at the longest flicker", () => {
    expect(flameLength(1, 1, 1, false)).toBeLessThanOrEqual(2.8);
  });

  it("grows with the pop", () => {
    expect(flameLength(1, 1, 0, false)).toBeGreaterThan(flameLength(1, 0, 0, false));
  });

  describe("with reduced motion", () => {
    it("ignores flicker and pop", () => {
      expect(flameLength(1, 1, 1, true)).toBe(flameLength(1, 0, -1, true));
    });
  });
});

function flameAfter(boost: boolean, reduced: boolean, seed = 1) {
  const flame = new BoostFlame(mulberry32(seed), reduced);
  const exhausts = [new Vector3(-1, 0.5, 0), new Vector3(1, 0.5, 0)];
  for (let t = 0; t < 0.5; t += STEP) flame.update(exhausts, 0, STEP, boost, false);
  return flame;
}

function tip(flame: BoostFlame, index: number): number {
  const matrix = new Matrix4();
  flame.rim.getMatrixAt(index, matrix);
  const scale = new Vector3();
  matrix.decompose(new Vector3(), new Quaternion(), scale);
  return scale.y;
}

describe("BoostFlame", () => {
  describe("without boost", () => {
    it("draws nothing", () => {
      const flame = flameAfter(false, false);
      expect(flame.root.visible).toBe(false);
    });
  });

  describe("when boosting", () => {
    it("draws a cone at each exhaust, pointing backwards", () => {
      const flame = flameAfter(true, false);
      expect(flame.root.visible).toBe(true);
      expect(flame.rim.count).toBe(2);
      const matrix = new Matrix4();
      flame.rim.getMatrixAt(0, matrix);
      const rotation = new Quaternion();
      matrix.decompose(new Vector3(), rotation, new Vector3());
      const axis = new Vector3(0, 1, 0).applyQuaternion(rotation);
      expect(axis.x).toBeCloseTo(-1);
    });

    it("never mirrors a cone", () => {
      const flame = flameAfter(true, false);
      const matrix = new Matrix4();
      flame.core.getMatrixAt(1, matrix);
      expect(matrix.determinant()).toBeGreaterThan(0);
    });

    it("flickers with a seeded, repeatable pattern", () => {
      const a = flameAfter(true, false, 7);
      const b = flameAfter(true, false, 7);
      expect(tip(a, 0)).toBe(tip(b, 0));
    });
  });

  describe("with reduced motion", () => {
    it("holds a steady length", () => {
      const flame = new BoostFlame(mulberry32(1), true);
      const exhausts = [new Vector3(), new Vector3()];
      const lengths = new Set<number>();
      for (let t = 0; t < 1; t += STEP) {
        flame.update(exhausts, 0, STEP, true, false);
        if (t > 0.3) lengths.add(tip(flame, 0));
      }
      expect(lengths.size).toBe(1);
    });
  });
});
