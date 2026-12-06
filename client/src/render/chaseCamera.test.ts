import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHASE_FRAMINGS } from "../game/framings.ts";
import {
  ChaseCamera,
  chaseRollTarget,
  fitFraming,
  type CameraDrive,
  type ChasePose,
  type RollInput,
} from "./chaseCamera.ts";
import { BodyDynamics } from "./suspension.ts";

const MAX_ROLL = MathUtils.degToRad(3);
const CRUISE: RollInput = { forward: 15, lateral: 6, airborne: false, calm: false };
let calm = false;

beforeEach(() => {
  calm = false;
  vi.stubGlobal("window", {
    matchMedia: () => ({
      get matches() {
        return calm;
      },
    }),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("chaseRollTarget", () => {
  it("leans out of a left turn", () => {
    expect(chaseRollTarget(CRUISE)).toBeGreaterThan(0);
  });

  it("leans the other way out of a right turn", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: -6 })).toBeLessThan(0);
  });

  it("caps the lean at 3 degrees", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 50 })).toBeCloseTo(MAX_ROLL);
    expect(chaseRollTarget({ ...CRUISE, lateral: -50 })).toBeCloseTo(-MAX_ROLL);
  });

  it("grows with lateral acceleration", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 1.5 })).toBeLessThan(
      chaseRollTarget({ ...CRUISE, lateral: 3 }),
    );
  });

  it("stays level when driving straight", () => {
    expect(chaseRollTarget({ ...CRUISE, lateral: 0 })).toBe(0);
  });

  it("stays level at walking pace", () => {
    expect(chaseRollTarget({ ...CRUISE, forward: 2, lateral: 20 })).toBe(0);
  });

  it("fades in from low speed without jitter", () => {
    const slow = chaseRollTarget({ ...CRUISE, forward: 6 });
    const fast = chaseRollTarget({ ...CRUISE, forward: 12 });
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(fast);
  });

  it("stays level when airborne", () => {
    expect(chaseRollTarget({ ...CRUISE, airborne: true })).toBe(0);
  });

  it("stays level when reversing", () => {
    expect(chaseRollTarget({ ...CRUISE, forward: -15 })).toBe(0);
  });

  it("stays level with reduced motion", () => {
    expect(chaseRollTarget({ ...CRUISE, calm: true })).toBe(0);
  });
});

describe("fitFraming", () => {
  const close = CHASE_FRAMINGS.close;

  it("keeps the framing for stock heights", () => {
    for (const height of [2.05, 2.2, 2.4]) {
      expect(fitFraming(close, height)).toEqual({ framing: close, pivotHeight: 1.5 });
    }
  });

  describe("with a taller cab", () => {
    const fit = fitFraming(close, 3.6);

    it("backs off in proportion", () => {
      expect(fit.framing.distance).toBeCloseTo(close.distance * 1.5);
      expect(fit.pivotHeight).toBeCloseTo(2.25);
    });

    it("keeps the angle over the roof", () => {
      expect(fit.framing.height / fit.framing.distance).toBeCloseTo(close.height / close.distance);
    });
  });

  describe("with a smaller cab", () => {
    it("closes in", () => {
      const fit = fitFraming(close, 1.8);
      expect(fit.framing.distance).toBeLessThan(close.distance);
      expect(fit.framing.height).toBeLessThan(close.height);
    });
  });
});

describe("ChaseCamera roll", () => {
  const turning = (t: number): ChasePose => ({ x: 0, y: 0, z: 0, heading: 1.2 * t });
  const straight: (t: number) => ChasePose = () => ({ x: 0, y: 0, z: 0, heading: 0 });
  const TICK = 1 / 30;

  function horizonAfter(
    seconds: number,
    pose: (t: number) => ChasePose,
    { forward = 15, airborne = false, repeat = 1 } = {},
  ) {
    const camera = new PerspectiveCamera(50, 1, 1, 1000);
    const chase = new ChaseCamera(camera);
    const suspension = new BodyDynamics();
    const drive: CameraDrive = { speed: Math.abs(forward), forward, lateral: 0 };
    const dt = TICK / repeat;
    for (let t = 0; t < seconds; t += TICK) {
      const { heading } = pose(t);
      for (let frame = 0; frame < repeat; frame++) {
        suspension.update({ forward, heading, z: 0, airborne, drifting: false }, dt);
        drive.lateral = suspension.lateralAccel;
        chase.update(pose(t), drive, dt, airborne);
      }
    }
    const horizon = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion.clone().invert());
    return horizon.x;
  }

  it("when cornering tilts the horizon against the turn", () => {
    expect(horizonAfter(2, turning)).toBeLessThan(-0.01);
  });

  it("when driving straight keeps the horizon level", () => {
    expect(Math.abs(horizonAfter(2, straight))).toBeLessThan(1e-6);
  });

  it("when airborne in a turn keeps the horizon level", () => {
    expect(Math.abs(horizonAfter(2, turning, { airborne: true }))).toBeLessThan(1e-6);
  });

  it("with reduced motion keeps the horizon level in a turn", () => {
    calm = true;
    expect(Math.abs(horizonAfter(2, turning))).toBeLessThan(1e-6);
  });

  it("in a hard turn never leans past 3 degrees", () => {
    const hard = (t: number): ChasePose => ({ x: 0, y: 0, z: 0, heading: 2.2 * t });
    expect(Math.abs(horizonAfter(3, hard, { forward: 30 }))).toBeLessThanOrEqual(
      Math.sin(MAX_ROLL) + 1e-9,
    );
  });

  describe("when each pose repeats across frames", () => {
    const settled = (repeat: number) => horizonAfter(3, turning, { repeat });

    it("leans the same at 60 and 120 frames per second", () => {
      const reference = settled(1);
      expect(settled(2)).toBeCloseTo(reference, 3);
      expect(settled(4)).toBeCloseTo(reference, 3);
    });
  });
});
