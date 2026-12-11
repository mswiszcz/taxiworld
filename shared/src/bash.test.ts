import { describe, expect, it } from "vitest";
import { BASH } from "./constants.ts";
import { CARS } from "./roster.ts";
import { createCarState } from "./physics.ts";
import {
  applyBashImpulse,
  bashLockRange,
  bashLungeDirection,
  canStartBash,
  selectBashTarget,
  type BashCandidate,
} from "./bash.ts";

function cand(overrides: Partial<BashCandidate> = {}): BashCandidate {
  return {
    net: 2,
    x: 6,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vip: false,
    crown: false,
    revenge: false,
    immune: false,
    canPoach: false,
    canShove: true,
    ...overrides,
  };
}

describe("bash targeting and physics", () => {
  const self = { x: 0, y: 0, z: 0, heading: 0 };

  it("picks rivals ahead or alongside (left/right) and ignores strictly behind or immune rivals", () => {
    const sideRight = cand({ net: 2, x: 1, y: -5 });
    const strictlyBehind = cand({ net: 3, x: -6, y: 0, vip: true, canPoach: true });
    const immuneVip = cand({ net: 4, x: 4, y: 0, vip: true, canPoach: false, immune: true });

    const picked = selectBashTarget(self, [strictlyBehind, immuneVip, sideRight], BASH.lockRange);
    expect(picked?.net).toBe(2);
  });

  it("prioritizes poachable VIP/Crown and revenge rivals over closer regular rivals", () => {
    const closeRegular = cand({ net: 2, x: 3, y: 0, canPoach: false, canShove: true });
    const fartherVip = cand({ net: 3, x: 10, y: 2, vip: true, canPoach: true });
    expect(selectBashTarget(self, [closeRegular, fartherVip], BASH.lockRange)?.net).toBe(3);
  });

  it("requires > 20 mph and grounded cab to start Bash", () => {
    const car = createCarState([0, 0]);
    expect(canStartBash(car)).toBe(false);
    car.vx = BASH.minSpeed - 0.5;
    expect(canStartBash(car)).toBe(false);
    car.vx = BASH.minSpeed;
    expect(canStartBash(car)).toBe(true);
    car.airborne = true;
    expect(canStartBash(car)).toBe(false);
  });

  it("rejects targets occluded by walls and honors batteringRam range bonus", () => {
    const farVip = cand({ net: 5, x: BASH.lockRange + 1.5, y: 0, vip: true, canPoach: true });
    expect(selectBashTarget(self, [farVip], bashLockRange(CARS.cabbie))).toBeNull();
    expect(selectBashTarget(self, [farVip], bashLockRange(CARS.pickup))?.net).toBe(5);
    expect(selectBashTarget(self, [farVip], bashLockRange(CARS.pickup), () => true)).toBeNull();
  });

  it("leads moving locked targets and falls back to steer direction without a target", () => {
    const [dx, dy] = bashLungeDirection(self, cand({ x: 0, y: 6, vx: 20, vy: 0 }));
    expect(dx).toBeGreaterThan(0.4);
    expect(dy).toBeGreaterThan(0.7);

    const [steerDx, steerDy] = bashLungeDirection({ ...self, steer: 1 }, null);
    expect(steerDx).toBeCloseTo(Math.cos(Math.PI / 3), 5);
    expect(steerDy).toBeCloseTo(Math.sin(Math.PI / 3), 5);
  });

  it("accelerates the car in the lunge direction up to the max lunge speed cap", () => {
    const spec = CARS.cabbie;
    const car = createCarState([0, 0]);
    applyBashImpulse(car, spec, 0, 1);
    expect(car.vy).toBeGreaterThanOrEqual(BASH.minLungeSpeed);
    expect(Math.hypot(car.vx, car.vy)).toBeLessThanOrEqual(
      spec.maxSpeed * BASH.maxLungeSpeedFactor + 1e-6,
    );
  });
});
