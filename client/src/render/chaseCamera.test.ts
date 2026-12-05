import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChaseCamera, chaseRollTarget, type ChasePose, type RollInput } from "./chaseCamera.ts";

const FRAME = 1 / 60;
const MAX_ROLL = MathUtils.degToRad(3);
const CRUISE: RollInput = { forward: 15, yawRate: 0.4, airborne: false, calm: false };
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
    expect(chaseRollTarget({ ...CRUISE, yawRate: -0.4 })).toBeLessThan(0);
  });

  it("caps the lean at 3 degrees", () => {
    expect(chaseRollTarget({ ...CRUISE, yawRate: 5 })).toBeCloseTo(MAX_ROLL);
    expect(chaseRollTarget({ ...CRUISE, yawRate: -5 })).toBeCloseTo(-MAX_ROLL);
  });

  it("grows with lateral acceleration", () => {
    expect(chaseRollTarget({ ...CRUISE, yawRate: 0.1 })).toBeLessThan(
      chaseRollTarget({ ...CRUISE, yawRate: 0.2 }),
    );
  });

  it("stays level when driving straight", () => {
    expect(chaseRollTarget({ ...CRUISE, yawRate: 0 })).toBe(0);
  });

  it("stays level at walking pace", () => {
    expect(chaseRollTarget({ ...CRUISE, forward: 2, yawRate: 1 })).toBe(0);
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

describe("ChaseCamera roll", () => {
  function turnFor(
    seconds: number,
    pose: (t: number) => ChasePose,
    forward = 15,
    airborne = false,
  ) {
    const camera = new PerspectiveCamera(50, 1, 1, 1000);
    const chase = new ChaseCamera(camera);
    for (let t = 0; t < seconds; t += FRAME) chase.update(pose(t), forward, FRAME, airborne);
    const horizon = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion.clone().invert());
    return horizon.x;
  }

  const turning = (t: number): ChasePose => ({ x: 0, y: 0, z: 0, heading: 1.2 * t });
  const straight: (t: number) => ChasePose = () => ({ x: 0, y: 0, z: 0, heading: 0 });

  it("when cornering tilts the horizon against the turn", () => {
    expect(turnFor(2, turning)).toBeLessThan(-0.01);
  });

  it("when driving straight keeps the horizon level", () => {
    expect(Math.abs(turnFor(2, straight))).toBeLessThan(1e-6);
  });

  it("when airborne in a turn keeps the horizon level", () => {
    expect(Math.abs(turnFor(2, turning, 15, true))).toBeLessThan(1e-6);
  });

  it("with reduced motion keeps the horizon level in a turn", () => {
    calm = true;
    expect(Math.abs(turnFor(2, turning))).toBeLessThan(1e-6);
  });
});
