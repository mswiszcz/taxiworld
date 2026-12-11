import { describe, expect, it } from "vitest";
import { BASH, SLIPSTREAM, TICK_DT } from "./constants.ts";
import { applyBashImpulse, bashLockRange } from "./bash.ts";
import { VERTICAL_CLEARANCE, createCarState } from "./physics.ts";
import { CARS } from "./roster.ts";
import {
  applySlingshotImpulse,
  findDraftLeader,
  stepDraftCharge,
  type DraftCandidate,
} from "./slipstream.ts";

function cab(overrides: Partial<DraftCandidate> = {}): DraftCandidate {
  return {
    net: 2,
    x: 20,
    y: 0,
    z: 0,
    heading: 0,
    vx: 25,
    vy: 0,
    airborne: false,
    parked: false,
    onShift: true,
    ...overrides,
  };
}

describe("findDraftLeader", () => {
  const self = { x: 0, y: 0, z: 0, heading: 0, vx: 22, vy: 0, airborne: false };

  it("locks onto an aligned moving cab inside the wake cone and widens with distance", () => {
    const closeEdge = cab({ net: 10, x: 6, y: SLIPSTREAM.nearHalfWidth - 0.1 });
    expect(findDraftLeader(self, [closeEdge])?.net).toBe(10);

    const farEdge = cab({
      net: 11,
      x: SLIPSTREAM.maxDistance - 1,
      y: SLIPSTREAM.farHalfWidth - 0.2,
    });
    expect(findDraftLeader(self, [farEdge])?.net).toBe(11);

    const tooWideClose = cab({ net: 12, x: 5, y: SLIPSTREAM.nearHalfWidth + 0.6 });
    expect(findDraftLeader(self, [tooWideClose])).toBeNull();
  });

  it("rejects slow, airborne, parked, misaligned, deck-separated, out-of-range, or occluded cabs", () => {
    expect(findDraftLeader({ ...self, vx: SLIPSTREAM.minSpeed - 1 }, [cab()])).toBeNull();
    expect(findDraftLeader({ ...self, airborne: true }, [cab()])).toBeNull();

    const invalid = [
      cab({ net: 1, x: SLIPSTREAM.minDistance - 0.5 }),
      cab({ net: 2, x: SLIPSTREAM.maxDistance + 1 }),
      cab({ net: 3, vx: SLIPSTREAM.leaderMinSpeed - 1 }),
      cab({ net: 4, vx: 0, vy: 25 }),
      cab({ net: 5, z: VERTICAL_CLEARANCE + 0.5 }),
      cab({ net: 6, airborne: true }),
      cab({ net: 7, parked: true }),
      cab({ net: 8, onShift: false }),
    ];
    expect(findDraftLeader(self, invalid)).toBeNull();
    expect(findDraftLeader(self, [cab()], () => true)).toBeNull();
  });

  it("picks the closest leader along the wake when multiple qualify", () => {
    const far = cab({ net: 3, x: 28, y: 0 });
    const near = cab({ net: 7, x: 14, y: 0.5 });
    expect(findDraftLeader(self, [far, near])?.net).toBe(7);
  });
});

describe("stepDraftCharge", () => {
  it("charges over ~1s to trigger Slingshot, decays out of wake, and resets immediately", () => {
    let charge = 0;
    const steps = Math.ceil(SLIPSTREAM.chargeSeconds / TICK_DT);
    for (let i = 0; i < steps - 1; i++) {
      const next = stepDraftCharge(charge, true, TICK_DT);
      charge = next.charge;
      expect(next.triggered).toBe(false);
    }
    expect(charge).toBeGreaterThan(0.9);

    const decayed = stepDraftCharge(charge, false, 0.25);
    expect(decayed.charge).toBeLessThan(charge);
    expect(decayed.triggered).toBe(false);

    const final = stepDraftCharge(0.98, true, TICK_DT);
    expect(final.triggered).toBe(true);
    expect(final.charge).toBe(0);

    expect(stepDraftCharge(0.8, true, TICK_DT, true)).toEqual({ charge: 0, triggered: false });
  });
});

describe("Slingshot launch & Bash synergy", () => {
  it("boosts velocity up to +20% maxSpeed and refills Nitro without slowing faster cabs", () => {
    const spec = CARS.cabbie;
    const car = createCarState([0, 0], 0);
    car.vx = spec.maxSpeed;
    car.nitro = 0.2;

    applySlingshotImpulse(car, spec);
    expect(car.vx).toBeGreaterThan(spec.maxSpeed);
    expect(car.vx).toBeLessThanOrEqual(spec.maxSpeed * SLIPSTREAM.slingshotSpeedFactor + 1e-6);
    expect(car.nitro).toBeCloseTo(0.2 + SLIPSTREAM.slingshotNitroBonus);

    const alreadyFast = createCarState([0, 0], 0);
    alreadyFast.vx = spec.maxSpeed * 1.3;
    alreadyFast.nitro = 0.95;
    applySlingshotImpulse(alreadyFast, spec);
    expect(alreadyFast.vx).toBeCloseTo(spec.maxSpeed * 1.3);
    expect(alreadyFast.nitro).toBe(1);
  });

  it("extends Bash lock range and lunge impulse during Slingshot", () => {
    const spec = CARS.cabbie;
    expect(bashLockRange(spec, true)).toBe(BASH.lockRange + SLIPSTREAM.slingshotBashRangeBonus);

    const normal = createCarState([0, 0], 0);
    normal.vx = 20;
    applyBashImpulse(normal, spec, 1, 0, false);

    const slingshot = createCarState([0, 0], 0);
    slingshot.vx = 20;
    applyBashImpulse(slingshot, spec, 1, 0, true);

    expect(slingshot.vx).toBeGreaterThan(normal.vx);
  });
});
