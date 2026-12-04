import { describe, expect, it } from "vitest";
import { CollisionWorld } from "@taxiworld/shared";
import {
  CHEER_RADIUS,
  LEAP_MAX,
  LEAP_MIN,
  LEAP_SECONDS,
  RECOVER_SECONDS,
  Reactions,
  STRIDE_CYCLE,
  carsNear,
  customerCue,
  escapeCars,
  figurePose,
  impactSeconds,
  PERSON_WALL_RADIUS,
  moodFor,
  strideAngle,
  trackMover,
  type Mover,
} from "./crowdMood.ts";
import { TELEPORT_DISTANCE } from "../net/interpolation.ts";

const parked = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };
const speeding = { x: 0, y: 0, vx: 20, vy: 0, heading: 0 };
const TOP_SPEED = 46 * 1.25;
const CAB_HALF_LENGTH = 2.2;
const CAB_HALF_WIDTH = 1.05;
const PERSON_RADIUS = 0.3;

function react(threats: readonly Mover[], time = 0, reactions = new Reactions()) {
  return reactions.react(1, 10, 1, parked, threats, time, false);
}

describe("trackMover", () => {
  const FRAME = 1 / 30;

  describe("when a car drives on", () => {
    it("carries the speed it covered", () => {
      const mover = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };
      trackMover(mover, 0.5, 0, FRAME);
      expect(mover.vx).toBeCloseTo(15);
    });
  });

  describe("when a car teleports", () => {
    it("gives it no speed", () => {
      const mover = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };
      trackMover(mover, TELEPORT_DISTANCE + 10, 0, FRAME);
      expect(mover.vx).toBe(0);
      expect(mover.vy).toBe(0);
    });

    it("leaves no leap for people ahead of it", () => {
      const mover = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };
      trackMover(mover, TELEPORT_DISTANCE + 10, 0, FRAME);
      expect(impactSeconds(TELEPORT_DISTANCE + 15, 0, mover)).toBe(Infinity);
    });
  });
});

describe("moodFor", () => {
  describe("with a parked cab", () => {
    it("does not wave at the cab nearby", () => {
      expect(moodFor(3, 0, parked, false)).toBe("idle");
    });
  });

  describe("when the crowd is cheering", () => {
    it("cheers inside the cheer radius", () => {
      expect(moodFor(CHEER_RADIUS - 1, 0, parked, true)).toBe("cheer");
    });

    it("ignores cheering far away", () => {
      expect(moodFor(CHEER_RADIUS + 1, 0, parked, true)).toBe("idle");
    });
  });
});

describe("customerCue", () => {
  describe("without a fare aboard", () => {
    it("hails the cab", () => {
      expect(customerCue(false).mood).toBe("hail");
    });
  });
});

describe("strideAngle", () => {
  it("is zero when standing", () => {
    expect(strideAngle(0.3, 0)).toBe(0);
  });

  it("repeats every stride cycle", () => {
    expect(strideAngle(0.3 + STRIDE_CYCLE, 1)).toBeCloseTo(strideAngle(0.3, 1));
  });

  it("swings opposite half a cycle later", () => {
    const quarter = STRIDE_CYCLE / 4;
    expect(strideAngle(quarter, 1)).toBeCloseTo(-strideAngle(quarter + STRIDE_CYCLE / 2, 1));
  });
});

describe("Reactions", () => {
  describe("when a car closes in fast", () => {
    it("leaps out of its path", () => {
      expect(react([speeding]).mood).toBe("scatter");
    });

    it("leaps away from the path side", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      expect(react([speeding], LEAP_SECONDS, reactions).dy).toBeGreaterThan(LEAP_MIN - 1e-6);
    });

    it("lands two to four metres off", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      const landed = react([parked], LEAP_SECONDS + 0.1, reactions);
      const reach = Math.hypot(landed.dx, landed.dy);
      expect(reach).toBeGreaterThanOrEqual(LEAP_MIN);
      expect(reach).toBeLessThanOrEqual(LEAP_MAX);
    });

    it("rises off the ground mid-leap", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      expect(react([speeding], LEAP_SECONDS / 2, reactions).lift).toBeGreaterThan(0.5);
    });

    it("walks back to the spot", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      const back = react([parked], LEAP_SECONDS + RECOVER_SECONDS + 0.2, reactions);
      expect(back.mood).toBe("walk");
      const home = react([parked], 10, reactions);
      expect([home.mood, home.dx, home.dy]).toEqual(["idle", 0, 0]);
    });
  });

  describe("with a car passing at distance", () => {
    it("clears a person at the kerb", () => {
      const car = { ...speeding, y: -0.4 };
      expect(react([car]).mood).toBe("idle");
    });

    it("stays put", () => {
      const beside = { ...speeding, y: -2.5 };
      expect(react([beside]).mood).toBe("idle");
    });
  });

  describe("with a car moving away", () => {
    it("stays put", () => {
      expect(react([{ ...speeding, x: 15, vx: 20 }]).mood).toBe("idle");
    });
  });

  describe("with a car creeping at 2 m/s", () => {
    it("leaps out of its path", () => {
      expect(react([{ ...parked, x: 5.8, vx: 2 }]).mood).toBe("scatter");
    });

    it("stays put while the car is far off", () => {
      expect(react([{ ...parked, x: -10, vx: 2 }]).mood).toBe("idle");
    });
  });

  describe("with a car stopped", () => {
    it("stays put", () => {
      expect(react([{ ...parked, x: 8, vx: 0.3 }]).mood).toBe("idle");
    });
  });

  describe("with a car sliding sideways", () => {
    const sliding = { x: 0, y: 0, vx: 10, vy: 4, heading: 0 };

    it("threatens someone beside its path", () => {
      const reactions = new Reactions();
      expect(reactions.react(1, 10, 2, parked, [sliding], 0, false).mood).toBe("scatter");
    });

    it("threatens nobody beside its path when pointed along it", () => {
      const reactions = new Reactions();
      const straight = { ...sliding, heading: Math.atan2(4, 10) };
      expect(reactions.react(1, 10, 2, parked, [straight], 0, false).mood).toBe("idle");
    });
  });

  describe("when a second car closes in during a leap", () => {
    it("leaps again from where it landed", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      const midLeap = LEAP_SECONDS * 0.4;
      const leaping = react([], midLeap, reactions);
      const closer = { x: 10 + leaping.dx - 1, y: 1 + leaping.dy, vx: 20, vy: 0, heading: 0 };
      expect(react([closer], midLeap, reactions).age).toBe(0);
    });
  });

  describe("when a second car is further than the one dodged", () => {
    it("keeps the leap it has", () => {
      const reactions = new Reactions();
      react([speeding], 0, reactions);
      const midLeap = LEAP_SECONDS * 0.4;
      const leaping = react([], midLeap, reactions);
      const farther = { x: 10 + leaping.dx - 14, y: 1 + leaping.dy, vx: 20, vy: 0, heading: 0 };
      expect(react([farther], midLeap, reactions).age).toBeCloseTo(midLeap);
    });
  });

  describe("with a figure inside a rotated footprint", () => {
    const cab = { x: 0, y: 0, vx: 0, vy: 0, heading: Math.PI / 6 };
    const FOOTPRINT_HALF_LENGTH = 2.6;
    const FOOTPRINT_HALF_WIDTH = 1.4;

    it("moves it outside the footprint", () => {
      const cos = Math.cos(cab.heading);
      const sin = Math.sin(cab.heading);
      const x = 1 * cos - 0.5 * sin;
      const y = 1 * sin + 0.5 * cos;
      const out = escapeCars(x, y, [cab], { x: 0, y: 0 });
      const along = out.x * cos + out.y * sin;
      const across = -out.x * sin + out.y * cos;
      expect(
        Math.abs(along) >= FOOTPRINT_HALF_LENGTH || Math.abs(across) >= FOOTPRINT_HALF_WIDTH,
      ).toBe(true);
    });
  });

  describe("with a car still far off", () => {
    it("waits before leaping", () => {
      expect(react([{ ...speeding, x: -40 }]).mood).toBe("idle");
    });
  });

  describe("with a walker against a wall", () => {
    const WALKER_Y = -1;
    const WALL_Y = -3;

    it("never jumps in front of the car", () => {
      const reactions = new Reactions((_x, y) => y > WALL_Y);
      reactions.react(1, 10, WALKER_Y, parked, [speeding], 0, false);
      const landed = reactions.react(1, 10, WALKER_Y, parked, [], LEAP_SECONDS + 0.1, false);
      expect(WALKER_Y + landed.dy).toBeLessThan(0);
    });
  });

  describe("with a hoarding across the leap", () => {
    const WALKER_Y = -1;
    const isFree = (_x: number, y: number) => !(y < -1.8 && y > -2.3);

    it("does not leap through it", () => {
      const reactions = new Reactions(isFree);
      reactions.react(1, 10, WALKER_Y, parked, [speeding], 0, false);
      const landed = reactions.react(1, 10, WALKER_Y, parked, [], LEAP_SECONDS + 0.1, false);
      expect(WALKER_Y + landed.dy).toBeGreaterThan(-2.3);
    });
  });

  describe("when a cab charges at top speed", () => {
    it("is never under the cab", () => {
      const reactions = new Reactions();
      const cab = { x: -45, y: 0, vx: TOP_SPEED, vy: 0, heading: 0 };
      const dt = 1 / 60;
      for (let time = 0; time < 1.6; time += dt) {
        cab.x += cab.vx * dt;
        const person = reactions.react(7, 0, 0, cab, [cab], time, false);
        const along = Math.abs(person.dx - cab.x);
        const across = Math.abs(person.dy - cab.y);
        const hit =
          along < CAB_HALF_LENGTH + PERSON_RADIUS && across < CAB_HALF_WIDTH + PERSON_RADIUS;
        expect(hit && person.lift < 1.4).toBe(false);
      }
    });
  });
});

describe("figurePose", () => {
  describe("when hailing", () => {
    it("raises an arm overhead", () => {
      expect(figurePose("hail", 0, 0).armRight).toBeGreaterThan(Math.PI / 2);
    });
  });

  describe("when idle", () => {
    it("keeps the legs together", () => {
      expect(figurePose("idle", 1, 0).stride).toBe(0);
    });
  });

  describe("when walking", () => {
    it("swings the legs with the stride", () => {
      expect(figurePose("walk", 0, 0, 0, undefined, 0.3).stride).toBe(0.3);
    });
  });
});

describe("carsNear", () => {
  describe("with cars inside and outside the radius", () => {
    it("keeps only the cars within reach", () => {
      const near = { x: 3, y: 4, vx: 0, vy: 0, heading: 0 };
      const far = { x: 30, y: 0, vx: 0, vy: 0, heading: 0 };
      expect(carsNear(0, 0, 5, [near, far], [])).toEqual([near]);
    });
  });
});

describe("Dogs and traffic", () => {
  it("flees traffic too", () => {
    const traffic = { x: 0, y: 0, vx: 20, vy: 0, heading: 0 };
    expect(react([traffic]).mood).toBe("scatter");
  });
});

describe("Reactions beside buildings", () => {
  it("leaps the full distance to the open side", () => {
    const reactions = new Reactions((_x, y) => y < 1.5);
    react([speeding], 0, reactions);
    expect(react([parked], LEAP_SECONDS, reactions).dy).toBeCloseTo(-LEAP_MAX, 6);
  });

  it("shortens the leap when both sides are tight", () => {
    const reactions = new Reactions((_x, y) => Math.abs(y - 1) < 1.5);
    react([speeding], 0, reactions);
    expect(react([parked], LEAP_SECONDS, reactions).dy).toBeCloseTo(1, 6);
  });

  it("never leaps into the car's lane", () => {
    const sliding = { x: 0, y: 0, vx: 20, vy: 0, heading: Math.PI / 2 };
    const reactions = new Reactions((_x, y) => y <= 2.8);
    expect(reactions.react(1, 10, 2.8, parked, [sliding], 0, false).mood).toBe("idle");
  });

  it("does not leap when boxed in", () => {
    expect(react([speeding], 0, new Reactions(() => false)).mood).toBe("idle");
  });
});

describe("a customer pushed by a car toward a building", () => {
  it("ends outside the building", () => {
    const world = new CollisionWorld({
      bounds: { minX: -50, minY: -50, maxX: 50, maxY: 50 },
      buildings: [
        {
          height: 20,
          base: 0,
          footprint: [
            [-5, 1.4],
            [5, 1.4],
            [5, 10],
            [-5, 10],
          ],
        },
      ],
      areas: [],
      roads: [],
    });
    const out = escapeCars(0, 1.2, [parked], { x: 0, y: 0 });
    world.keepOutside(out.x, out.y, PERSON_WALL_RADIUS, out);
    expect(world.insideBuilding(out.x, out.y)).toBe(false);
  });
});
