import { describe, expect, it } from "vitest";
import { CHASE_FRAMINGS } from "../render/chaseCamera.ts";
import { GO, ceremonyFrame, ceremonyPlan, goAt, punchEnvelope, swoopPose } from "./ceremony.ts";

describe("ceremonyFrame", () => {
  describe("with the first shift", () => {
    const plan = ceremonyPlan("first", false);

    it("counts down from three", () => {
      expect(ceremonyFrame(plan, 0).beat?.label).toBe("3");
      expect(ceremonyFrame(plan, 0.45).beat?.label).toBe("2");
      expect(ceremonyFrame(plan, 0.85).beat?.label).toBe("1");
    });

    it("says GO! within 1.5 seconds", () => {
      expect(goAt(plan)).toBeLessThanOrEqual(1.5);
      expect(ceremonyFrame(plan, goAt(plan)).beat).toMatchObject({ label: GO, go: true });
    });

    it("locks driving until GO!", () => {
      expect(ceremonyFrame(plan, goAt(plan) - 0.01).inputLocked).toBe(true);
      expect(ceremonyFrame(plan, goAt(plan)).inputLocked).toBe(false);
    });

    it("swoops the camera in", () => {
      expect(ceremonyFrame(plan, 0.5).swoop).toBeCloseTo(1 / 3);
    });

    it("hands the camera to the chase before GO!", () => {
      const swoop = ceremonyFrame(plan, goAt(plan)).swoop;
      expect(swoop).toBeDefined();
      expect(swoopPose(swoop!).blend).toBe(1);
    });

    it("finishes after GO! fades", () => {
      const frame = ceremonyFrame(plan, 2.5);
      expect(frame).toMatchObject({ beat: undefined, swoop: undefined, done: true });
    });
  });

  describe("with a following shift", () => {
    const plan = ceremonyPlan("next", false);

    it("only says GO!", () => {
      expect(ceremonyFrame(plan, 0).beat?.label).toBe(GO);
    });

    it("never locks driving", () => {
      expect(ceremonyFrame(plan, 0).inputLocked).toBe(false);
    });

    it("keeps a shorter swoop", () => {
      expect(plan.swoopSeconds).toBeLessThan(ceremonyPlan("first", false).swoopSeconds);
    });
  });

  describe("with reduced motion", () => {
    it("skips the camera swoop", () => {
      expect(ceremonyFrame(ceremonyPlan("first", true), 0.2).swoop).toBeUndefined();
    });
  });
});

describe("swoopPose", () => {
  it("starts high above the cab", () => {
    expect(swoopPose(0).height).toBeGreaterThan(swoopPose(0).distance * 2);
  });

  it("ends behind the cab", () => {
    expect(swoopPose(1)).toMatchObject({ angle: Math.PI, blend: 1 });
  });

  it("ends on the close chase pose", () => {
    const end = swoopPose(1);
    expect(end.distance).toBeCloseTo(CHASE_FRAMINGS.close.distance);
    expect(end.height).toBeCloseTo(CHASE_FRAMINGS.close.height);
  });

  it("hands over to the chase cam after the midpoint", () => {
    expect(swoopPose(0.5).blend).toBe(0);
    expect(swoopPose(0.7).blend).toBeGreaterThan(0);
  });
});

describe("punchEnvelope", () => {
  it("rests before the punch", () => {
    expect(punchEnvelope(-1)).toBe(0);
  });

  it("punches in fast", () => {
    expect(punchEnvelope(0.15)).toBe(1);
  });

  it("eases back out within a second", () => {
    expect(punchEnvelope(1)).toBe(0);
    expect(punchEnvelope(0.6)).toBeGreaterThan(0);
  });
});
