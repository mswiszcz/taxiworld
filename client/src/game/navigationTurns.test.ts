import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  routeTurns,
  signsAhead,
  turnSignSpot,
  turnSignSpots,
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

function trace(lead: number, bends: readonly number[], leg: number, tail: number): Vec2[] {
  const points: Vec2[] = [[0, 0]];
  let heading = 0;
  const step = (length: number): void => {
    const [x, y] = points.at(-1)!;
    points.push([x + Math.cos(heading) * length, y + Math.sin(heading) * length]);
  };
  step(lead);
  for (const bend of bends) {
    heading += degrees(bend);
    step(leg);
  }
  step(tail);
  return points;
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

  it("does not sum a long gentle arc into a turn", () => {
    expect(routeTurns(trace(20, Array<number>(20).fill(2), 5, 20))).toEqual([]);
  });

  it("reports a smooth corner of small segments once", () => {
    const turns = routeTurns(trace(30, Array<number>(10).fill(9), 2, 30));
    expect(turns).toHaveLength(1);
    expect(turns[0]?.angle).toBeCloseTo(degrees(90), 1);
    expect(turns[0]?.direction).toBe("left");
  });

  it("keeps a corner whole around a small counter bend", () => {
    const turns = routeTurns(trace(30, [45, -2, 47], 3, 30));
    expect(turns).toHaveLength(1);
    expect(turns[0]?.angle).toBeCloseTo(degrees(90), 1);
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

describe("turnSignSpots", () => {
  const corner = bend(90);

  it("places a sign for each turn with a clear spot", () => {
    expect(turnSignSpots(corner, () => true)).toHaveLength(1);
  });

  it("places none when every spot is blocked", () => {
    expect(turnSignSpots(corner, () => false)).toEqual([]);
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
    const spots = [spot(5), spot(25), spot(70)];
    expect(signsAhead(spots, 10).map((s) => s.along)).toEqual([25]);
  });

  it("skips a turn the cab is already in", () => {
    expect(signsAhead([spot(12), spot(25)], 10).map((s) => s.along)).toEqual([25]);
  });

  it("shows at most three", () => {
    const spots = [spot(10), spot(15), spot(20), spot(25)];
    expect(signsAhead(spots, 0)).toHaveLength(3);
  });

  describe("when given an array to fill", () => {
    it("replaces what it held", () => {
      const into = [spot(1), spot(2)];
      const result = signsAhead([spot(25)], 10, undefined, into);
      expect(result).toBe(into);
      expect(into.map((s) => s.along)).toEqual([25]);
    });
  });
});
