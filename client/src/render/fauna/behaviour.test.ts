import { describe, expect, it } from "vitest";
import {
  CLIMB_HEIGHT,
  FLEE_SECONDS,
  Startles,
  alongRoute,
  ballCycle,
  ballGame,
  fleeReach,
  leashPose,
  loopRoute,
  rearing,
  squirrelPose,
  squirrelStartled,
  startles,
  type BallGameSpec,
  type SquirrelSpec,
} from "./behaviour.ts";

const parked = { x: 0, y: 0, vx: 0, vy: 0, heading: 0 };
const speeding = { x: 0, y: 0, vx: 15, vy: 0, heading: 0 };

describe("startles", () => {
  it("startles at a fast cab close by", () => {
    expect(startles(3, 3, { ...speeding, vx: 5 })).toBe(true);
  });

  it("ignores a parked cab", () => {
    expect(startles(2, 0, parked)).toBe(false);
  });

  it("startles ahead of a speeding cab", () => {
    expect(startles(15, 1, speeding)).toBe(true);
  });

  it("ignores animals behind the cab", () => {
    expect(startles(-15, 1, speeding)).toBe(false);
  });

  it("ignores animals without a cab", () => {
    expect(startles(0, 0, undefined)).toBe(false);
  });
});

describe("fleeReach", () => {
  it("starts at home", () => {
    expect(fleeReach(0)).toBe(0);
  });

  it("holds the full reach", () => {
    expect(fleeReach(1.5)).toBe(1);
  });

  it("returns home at the end", () => {
    expect(fleeReach(FLEE_SECONDS)).toBeCloseTo(0);
  });
});

describe("Startles", () => {
  describe("when a cab charges", () => {
    it("runs away from the cab path", () => {
      const startled = new Startles();
      startled.flee(1, 10, 1, speeding, 0, 3);
      const flight = startled.flee(1, 10, 1, speeding, 1, 3);
      expect(flight.dy).toBeCloseTo(3);
      expect(flight.dx).toBeCloseTo(0);
    });

    it("runs first and walks back", () => {
      const startled = new Startles();
      expect(startled.flee(1, 10, 1, speeding, 0, 3).gait).toBe("run");
      expect(startled.flee(1, 10, 1, parked, 3, 3).gait).toBe("walk");
    });

    it("comes home after the scare", () => {
      const startled = new Startles();
      startled.flee(1, 10, 1, speeding, 0, 3);
      expect(startled.flee(1, 10, 1, parked, FLEE_SECONDS, 3)).toMatchObject({ dx: 0, dy: 0 });
    });
  });

  describe("without a threat", () => {
    it("stays put", () => {
      expect(new Startles().flee(1, 10, 1, parked, 0, 3)).toMatchObject({
        dx: 0,
        dy: 0,
        gait: "still",
      });
    });
  });
});

describe("loopRoute", () => {
  const route = loopRoute(
    [
      [0, 0],
      [100, 0],
    ],
    (line) => line.map(([x, y]) => [x, y + (line[0]![0] === 0 ? 5 : -5)]),
  );

  it("closes the loop", () => {
    expect(route.points[0]).toEqual(route.points.at(-1));
  });

  it("returns along the other side", () => {
    expect(alongRoute(route, 50)).toMatchObject({ x: 50, y: 5, heading: 0 });
    expect(alongRoute(route, 160).y).toBe(-5);
  });

  it("wraps distances around the loop", () => {
    const total = route.lengths.at(-1)!;
    expect(alongRoute(route, total + 20)).toEqual(alongRoute(route, 20));
  });
});

describe("squirrelPose", () => {
  const squirrel: SquirrelSpec = { id: 3, tree: [0, 0], angle: 0, period: 14 };

  it("forages on the ground around the tree", () => {
    const pose = squirrelPose(squirrel, 0, 2);
    expect(pose.lift).toBe(0);
    expect(Math.hypot(pose.x, pose.y)).toBeGreaterThan(1);
  });

  it("perches up the trunk later", () => {
    const pose = squirrelPose(squirrel, 0, 10);
    expect(pose.lift).toBeCloseTo(CLIMB_HEIGHT);
    expect(pose.pitch).toBeCloseTo(Math.PI / 2);
    expect(Math.hypot(pose.x, pose.y)).toBeLessThan(0.5);
  });

  it("comes down head first", () => {
    expect(squirrelPose(squirrel, 0, 12).pitch).toBeCloseTo(-Math.PI / 2);
  });

  describe("when startled while foraging", () => {
    it("darts for the trunk at once", () => {
      const offset = squirrelStartled(squirrel, 0, 2);
      const before = squirrelPose(squirrel, 0, 2);
      const now = squirrelPose(squirrel, offset, 2);
      expect(now.gait).toBe("run");
      expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan(0.05);
      expect(squirrelPose(squirrel, offset, 4).lift).toBeCloseTo(CLIMB_HEIGHT);
    });
  });

  describe("when startled up the tree", () => {
    it("keeps its timing", () => {
      expect(squirrelStartled(squirrel, 0, 10)).toBe(0);
    });
  });
});

describe("ballGame", () => {
  const game: BallGameSpec = { id: 0, from: [0, 0], to: [12, 0] };
  const cycle = ballCycle(game);

  it("throws the ball high", () => {
    expect(ballGame(game, 0.65).ball.lift).toBeGreaterThan(2);
  });

  it("lands the ball at the far end", () => {
    expect(ballGame(game, 1.35).ball.x).toBeCloseTo(12);
  });

  it("sends the dog sprinting after it", () => {
    const { dog } = ballGame(game, 1);
    expect(dog.gait).toBe("run");
    expect(dog.heading).toBeCloseTo(0);
  });

  it("brings the ball back in its mouth", () => {
    const pose = ballGame(game, cycle - 3);
    expect(pose.carrying).toBe(true);
    expect(Math.cos(pose.dog.heading)).toBeCloseTo(-1);
    expect(Math.hypot(pose.ball.x - pose.dog.x, pose.ball.y - pose.dog.y)).toBeLessThan(0.6);
  });

  it("waits at the thrower to go again", () => {
    const pose = ballGame(game, cycle - 0.5);
    expect(pose.dog).toMatchObject({ x: 0, y: 0, gait: "still" });
  });
});

describe("leashPose", () => {
  it("sits beside the owner part of the time", () => {
    expect(leashPose("idle", 0, 1)).toMatchObject({ sit: 1, left: 1.1 });
  });

  it("sniffs around later", () => {
    expect(leashPose("idle", 0, 5)).toMatchObject({ sit: 0, sniff: 1, gait: "walk" });
  });

  it("stands and wags when the owner cheers", () => {
    expect(leashPose("cheer", 0, 1)).toMatchObject({ sit: 0, wag: 1 });
  });

  it("runs along when the owner dodges", () => {
    expect(leashPose("scatter", 0, 1).gait).toBe("run");
  });
});

describe("rearing", () => {
  it("peaks halfway", () => {
    expect(rearing(0.7)).toBeCloseTo(1);
  });

  it("settles afterwards", () => {
    expect(rearing(2)).toBe(0);
  });
});
