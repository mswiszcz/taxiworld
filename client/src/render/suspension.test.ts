import { describe, expect, it } from "vitest";
import { BodyDynamics, Spring, type BodyInput, type BodyPose } from "./suspension.ts";

const TICK = 1 / 30;
const FRAME = 1 / 60;

function settle(spring: Spring, target: number, seconds: number, dt = FRAME): number {
  for (let t = 0; t < seconds; t += dt) spring.step(target, dt);
  return spring.value;
}

function drive(
  body: BodyDynamics,
  seconds: number,
  at: (time: number) => Partial<BodyInput>,
  start = 0,
): BodyPose[] {
  const poses: BodyPose[] = [];
  let tickTime = start;
  let input: BodyInput = {
    forward: 0,
    heading: 0,
    z: 0,
    airborne: false,
    drifting: false,
    ...at(start),
  };
  for (let t = start; t < start + seconds; t += FRAME) {
    if (t >= tickTime) {
      input = { ...input, ...at(t) };
      tickTime += TICK;
    }
    poses.push(body.update(input, FRAME));
  }
  return poses;
}

describe("Spring", () => {
  it("settles on its target", () => {
    expect(settle(new Spring({ stiffness: 100, damping: 20 }), 1, 3)).toBeCloseTo(1, 3);
  });

  it("stays put without a frame step", () => {
    const spring = new Spring({ stiffness: 100, damping: 20 });
    expect(spring.step(1, 0)).toBe(0);
  });

  describe("when underdamped", () => {
    it("overshoots the target", () => {
      const spring = new Spring({ stiffness: 100, damping: 2 });
      let peak = 0;
      for (let t = 0; t < 1; t += FRAME) peak = Math.max(peak, spring.step(1, FRAME));
      expect(peak).toBeGreaterThan(1.2);
    });
  });

  describe("with a long frame", () => {
    it("stays stable", () => {
      const spring = new Spring({ stiffness: 160, damping: 9 });
      expect(settle(spring, 0.2, 2, 0.5)).toBeCloseTo(0.2, 2);
    });
  });

  it("lets an impulse die away", () => {
    const spring = new Spring({ stiffness: 160, damping: 9 });
    spring.impulse(-2);
    expect(Math.abs(settle(spring, 0, 3))).toBeLessThan(0.001);
  });
});

describe("BodyDynamics", () => {
  describe("when parked", () => {
    it("keeps the body level", () => {
      const pose = drive(new BodyDynamics(), 1, () => ({})).at(-1)!;
      expect(Object.values(pose).every((value) => value === 0)).toBe(true);
    });
  });

  describe("when turning left at speed", () => {
    it("rolls towards the right side", () => {
      const poses = drive(new BodyDynamics(), 0.8, (t) => ({ forward: 20, heading: t * 0.6 }));
      expect(poses.at(-1)!.roll).toBeGreaterThan(0.05);
    });
  });

  describe("when turning right", () => {
    it("rolls towards the left side", () => {
      const poses = drive(new BodyDynamics(), 0.8, (t) => ({ forward: 20, heading: -t * 0.6 }));
      expect(poses.at(-1)!.roll).toBeLessThan(-0.05);
    });
  });

  describe("when drifting", () => {
    it("leans further out", () => {
      const turn = (drifting: boolean) =>
        drive(new BodyDynamics(), 0.8, (t) => ({ forward: 8, heading: t * 0.6, drifting })).at(-1)!
          .roll;
      expect(turn(true)).toBeGreaterThan(turn(false) + 0.02);
    });
  });

  describe("when accelerating", () => {
    it("lifts the nose", () => {
      const poses = drive(new BodyDynamics(), 0.6, (t) => ({ forward: t * 10 }));
      expect(poses.at(-1)!.pitch).toBeGreaterThan(0.02);
    });
  });

  describe("when braking", () => {
    it("dives the nose", () => {
      const poses = drive(new BodyDynamics(), 0.6, (t) => ({ forward: 30 - t * 20 }));
      expect(poses.at(-1)!.pitch).toBeLessThan(-0.02);
    });

    it("levels out after stopping", () => {
      const body = new BodyDynamics();
      drive(body, 0.6, (t) => ({ forward: Math.max(0, 12 - t * 20) }));
      const rest = drive(body, 2, () => ({ forward: 0 }), 0.6).at(-1)!;
      expect(Math.abs(rest.pitch)).toBeLessThan(0.002);
    });
  });

  describe("when landing from a jump", () => {
    function jump(): BodyPose[] {
      return drive(new BodyDynamics(), 2, (t) => {
        if (t < 0.2) return { forward: 15, z: 0, airborne: false };
        if (t < 0.8) {
          const air = t - 0.2;
          return { forward: 15, z: 4 * air - 0.5 * 20 * air * air, airborne: true };
        }
        return { forward: 15, z: 0, airborne: false };
      });
    }

    it("squashes the body", () => {
      const squash = Math.max(...jump().map((pose) => pose.squash));
      expect(squash).toBeGreaterThan(0.04);
    });

    it("springs back to rest", () => {
      const rest = jump().at(-1)!;
      expect(Math.abs(rest.heave)).toBeLessThan(0.01);
    });
  });

  describe("with a teleport", () => {
    it("ignores the jump in position", () => {
      const poses = drive(new BodyDynamics(), 0.5, (t) => ({
        forward: 10,
        z: t > 0.2 ? 30 : 0,
        heading: t > 0.2 ? 2.5 : 0,
      }));
      const worst = Math.max(...poses.map((pose) => Math.abs(pose.heave) + Math.abs(pose.roll)));
      expect(worst).toBeLessThan(0.01);
    });
  });

  describe("with kinetic punches", () => {
    it("stretches longitudinally on boost, squashes on land, and settles back to rest", () => {
      const body = new BodyDynamics();
      body.punch("boost", 1);
      const boosted = body.update(
        { forward: 20, heading: 0, z: 0, airborne: false, drifting: false },
        FRAME,
      );
      expect(boosted.stretchX).toBeGreaterThan(0.01);
      expect(boosted.stretchY).toBeLessThan(-0.005);

      body.reset();
      body.punch("land", 1);
      const landed = body.update(
        { forward: 20, heading: 0, z: 0, airborne: false, drifting: false },
        FRAME,
      );
      expect(landed.stretchY).toBeLessThan(-0.01);
      expect(landed.stretchX).toBeGreaterThan(0.005);

      const settled = drive(body, 2, () => ({ forward: 20 })).at(-1)!;
      expect(Math.abs(settled.stretchX)).toBeLessThan(0.002);
      expect(Math.abs(settled.stretchY)).toBeLessThan(0.002);
    });

    it("lifts the nose and pops a front-wheel hop on boost, then bounces on touchdown", () => {
      const body = new BodyDynamics();
      body.punch("boost", 1);
      const poses = drive(body, 1.5, (t) => ({ forward: 25, boosting: t < 0.8 }));
      expect(poses[0]!.pitch).toBeGreaterThan(0);
      const peakWheelie = Math.max(...poses.map((pose) => pose.wheelie));
      expect(peakWheelie).toBeGreaterThan(0.08);

      const touchdownIndex = poses.findIndex((pose, i) => i > 3 && pose.wheelie === 0);
      expect(touchdownIndex).toBeGreaterThan(5);
      expect(touchdownIndex).toBeLessThan(35);
      const postTouch = poses.slice(touchdownIndex, touchdownIndex + 25);
      expect(Math.min(...postTouch.map((pose) => pose.heave))).toBeLessThan(-0.015);
      expect(Math.max(...postTouch.map((pose) => pose.squash))).toBeGreaterThan(0.015);
      expect(poses.at(-1)!.wheelie).toBe(0);
    });

    it("sustains rear-squat pitch while boosting on the ground", () => {
      const poses = drive(new BodyDynamics(), 1.0, () => ({ forward: 25, boosting: true }));
      expect(poses.at(-1)!.pitch).toBeGreaterThan(0.03);
    });

    it("decays wheelie cleanly when going airborne mid-hop", () => {
      const body = new BodyDynamics();
      body.punch("boost", 1);
      const poses = drive(body, 0.8, (t) => ({
        forward: 25,
        airborne: t >= 0.08,
        z: t >= 0.08 ? 1 : 0,
      }));
      expect(poses.at(-1)!.wheelie).toBeLessThan(0.005);
      expect(poses.at(-1)!.heave).toBeCloseTo(0, 2);
    });
  });
});
