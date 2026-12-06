import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  routeTurns,
  signsAhead,
  turnSignSpot,
  type Turn,
  type TurnSignSpot,
} from "./navigation.ts";

const degrees = (value: number): number => (value * Math.PI) / 180;

function bend(angle: number, leg = 30): Vec2[] {
  const turned = degrees(angle);
  return [
    [0, 0],
    [leg, 0],
    [leg + Math.cos(turned) * leg, Math.sin(turned) * leg],
  ];
}

describe("routeTurns", () => {
  it("finds nothing on a straight route", () => {
    expect(
      routeTurns([
        [0, 0],
        [20, 0],
        [60, 0],
      ]),
    ).toEqual([]);
  });

  it("finds nothing on an empty route", () => {
    expect(routeTurns([])).toEqual([]);
  });

  it("finds nothing on a one point route", () => {
    expect(routeTurns([[0, 0]])).toEqual([]);
  });

  it("ignores a 34 degree bend", () => {
    expect(routeTurns(bend(34))).toEqual([]);
  });

  it("reports a 36 degree bend", () => {
    const [turn] = routeTurns(bend(36));
    expect(turn?.angle).toBeCloseTo(degrees(36));
    expect(turn?.at).toEqual([30, 0]);
    expect(turn?.along).toBeCloseTo(30);
  });

  it("tells left from right", () => {
    expect(routeTurns(bend(90))[0]?.direction).toBe("left");
    expect(routeTurns(bend(-90))[0]?.direction).toBe("right");
  });

  it("reports a U-turn as one turn", () => {
    const turns = routeTurns(bend(180));
    expect(turns).toHaveLength(1);
    expect(turns[0]?.angle).toBeCloseTo(Math.PI);
  });

  it("joins two close bends in one direction", () => {
    const turns = routeTurns([
      [0, 0],
      [30, 0],
      [36, 3],
      [36, 33],
    ]);
    expect(turns).toHaveLength(1);
    expect(turns[0]?.angle).toBeCloseTo(Math.PI / 2);
    expect(turns[0]?.heading).toBeCloseTo(0);
  });

  it("keeps the sharper of two close opposite bends", () => {
    const turns = routeTurns([
      [0, 0],
      [30, 0],
      [34, 4],
      [64, 4],
    ]);
    expect(turns).toHaveLength(1);
  });

  it("keeps far apart bends separate", () => {
    const turns = routeTurns([
      [0, 0],
      [30, 0],
      [30, 40],
      [60, 40],
    ]);
    expect(turns.map((turn) => turn.direction)).toEqual(["left", "right"]);
  });
});

describe("turnSignSpot", () => {
  const rightAngle: Turn = {
    at: [30, 0],
    along: 30,
    heading: 0,
    direction: "left",
    angle: Math.PI / 2,
  };

  it("sits on the outside of the turn, facing the cab", () => {
    const spot = turnSignSpot(rightAngle, () => true)!;
    expect(spot.x).toBeGreaterThan(30);
    expect(spot.y).toBeLessThan(0);
    expect(spot.facing).toBeCloseTo(Math.PI);
  });

  it("steps back when the first spot is blocked", () => {
    const near = turnSignSpot(rightAngle, () => true)!;
    const spot = turnSignSpot(rightAngle, (x, y) => Math.hypot(x - 30, y) > 7)!;
    expect(Math.hypot(spot.x - 30, spot.y)).toBeGreaterThan(Math.hypot(near.x - 30, near.y));
  });

  it("gives up when every spot is blocked", () => {
    expect(turnSignSpot(rightAngle, () => false)).toBeUndefined();
  });
});

describe("signsAhead", () => {
  const spot = (along: number): TurnSignSpot => ({
    x: 0,
    y: 0,
    along,
    facing: 0,
    direction: "left",
  });

  it("skips turns behind the cab and beyond range", () => {
    const spots = [spot(5), spot(20), spot(70)];
    expect(signsAhead(spots, 10).map((s) => s.along)).toEqual([20]);
  });

  it("shows at most three", () => {
    const spots = [spot(10), spot(15), spot(20), spot(25)];
    expect(signsAhead(spots, 0)).toHaveLength(3);
  });
});
