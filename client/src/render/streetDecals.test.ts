import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, dedupe } from "./cityMath.ts";
import {
  boxHatch,
  dropBlockedManholes,
  kerbDecals,
  laneArrows,
  turnsFor,
  zebraDecals,
  type RoadLine,
} from "./streetDecals.ts";

function frame(points: Vec2[], width = 8, extra: Partial<Road> = {}): RoadLine {
  const road: Road = { kind: "minor", width, bridge: false, points, ...extra };
  const line = dedupe(points);
  return { road, line, lengths: cumulativeLengths(line) };
}

const east = (length = 200, width = 8, extra: Partial<Road> = {}) =>
  frame(
    [
      [0, 0],
      [length, 0],
    ],
    width,
    extra,
  );

const open = () => true;
const noTurns = { left: false, right: false };

describe("turnsFor", () => {
  it("sees an exit on the left of travel", () => {
    expect(turnsFor([1, 0], [[0, 1]])).toEqual({ left: true, right: false });
  });

  it("sees an exit on the right of travel", () => {
    expect(turnsFor([1, 0], [[0, -1]])).toEqual({ left: false, right: true });
  });

  it("ignores the way straight on and the way back", () => {
    expect(
      turnsFor(
        [1, 0],
        [
          [1, 0],
          [-1, 0],
        ],
      ),
    ).toEqual({ left: false, right: false });
  });

  it("ignores a shallow fork", () => {
    expect(turnsFor([1, 0], [[Math.cos(0.3), Math.sin(0.3)]])).toEqual({
      left: false,
      right: false,
    });
  });

  it("sees both sides at a crossroads", () => {
    expect(
      turnsFor(
        [1, 0],
        [
          [0, 1],
          [1, 0],
          [0, -1],
        ],
      ),
    ).toEqual({ left: true, right: true });
  });

  it("sees nothing without exits", () => {
    expect(turnsFor([1, 0], [])).toEqual({ left: false, right: false });
  });
});

describe("laneArrows", () => {
  describe("with a two-way road approaching a junction", () => {
    const arrows = laneArrows(east(), 100, 4, -1, noTurns, open);

    it("paints one arrow in the left lane of the travel direction", () => {
      expect(arrows).toHaveLength(1);
      expect(arrows[0]!.centre[1]).toBeGreaterThan(0);
    });

    it("points the arrow along travel", () => {
      expect(arrows[0]!.up).toEqual([1, 0]);
    });

    it("sits before the junction", () => {
      expect(arrows[0]!.centre[0]).toBeLessThan(100 - 4);
    });
  });

  describe("with traffic leaving on the far side", () => {
    it("points the other way and keeps left", () => {
      const [arrow] = laneArrows(east(), 100, 4, 1, noTurns, open);
      expect(arrow!.up).toEqual([-1, -0]);
      expect(arrow!.centre[1]).toBeLessThan(0);
      expect(arrow!.centre[0]).toBeGreaterThan(100 + 4);
    });
  });

  describe("with a one-way road leaving the junction", () => {
    it("paints no arrow on the outgoing stretch", () => {
      expect(laneArrows(east(200, 7, { oneway: true }), 100, 4, 1, noTurns, open)).toEqual([]);
    });
  });

  describe("with a wide one-way road", () => {
    const arrows = laneArrows(east(200, 7, { oneway: true }), 100, 4, -1, noTurns, open);

    it("paints an arrow in each lane", () => {
      expect(arrows.map((arrow) => arrow.centre[1]).sort((a, b) => a - b)).toEqual([-1.75, 1.75]);
    });
  });

  describe("with an arm turning left", () => {
    const arrows = laneArrows(
      east(200, 14, { oneway: true }),
      100,
      7,
      -1,
      {
        left: true,
        right: false,
      },
      open,
    );

    it("turns only the leftmost lane", () => {
      const turning = arrows.filter((arrow) => arrow.kind === "arrowTurn");
      expect(turning).toHaveLength(1);
      expect(turning[0]!.centre[1]).toBe(Math.max(...arrows.map((arrow) => arrow.centre[1])));
      expect(turning[0]!.mirror).toBeUndefined();
    });
  });

  describe("with an arm turning right", () => {
    const arrows = laneArrows(
      east(200, 14, { oneway: true }),
      100,
      7,
      -1,
      {
        left: false,
        right: true,
      },
      open,
    );

    it("mirrors the arrow in the rightmost lane", () => {
      const turning = arrows.filter((arrow) => arrow.kind === "arrowTurn");
      expect(turning).toHaveLength(1);
      expect(turning[0]!.mirror).toBe(true);
      expect(turning[0]!.centre[1]).toBe(Math.min(...arrows.map((arrow) => arrow.centre[1])));
    });
  });

  describe("with a single lane and a turn", () => {
    it("keeps the arrow straight", () => {
      const [arrow] = laneArrows(east(), 100, 4, -1, { left: true, right: true }, open);
      expect(arrow!.kind).toBe("arrow");
    });
  });

  describe("with a narrow road", () => {
    it("paints no arrow", () => {
      expect(laneArrows(east(200, 5), 100, 3, -1, noTurns, open)).toEqual([]);
    });
  });

  describe("with a road too short for the run-up", () => {
    it("paints no arrow", () => {
      expect(laneArrows(east(12), 12, 4, -1, noTurns, open)).toEqual([]);
    });
  });

  describe("when the spot lands on another road", () => {
    it("paints no arrow", () => {
      expect(laneArrows(east(), 100, 4, -1, noTurns, () => false)).toEqual([]);
    });
  });
});

describe("kerbDecals", () => {
  const frames = east(300, 8);
  const placed = kerbDecals(frames, 0, 300, open);
  const gullies = placed.filter((decal) => decal.kind === "gully");
  const manholes = placed.filter((decal) => decal.kind === "manhole");

  it("puts gullies at the kerb on both sides", () => {
    expect(gullies.some((gully) => gully.centre[1] > 3)).toBe(true);
    expect(gullies.some((gully) => gully.centre[1] < -3)).toBe(true);
    for (const gully of gullies) expect(Math.abs(gully.centre[1])).toBeLessThan(4);
  });

  it("spaces gullies about every 20 m", () => {
    const xs = gullies
      .filter((gully) => gully.centre[1] > 0)
      .map((gully) => gully.centre[0])
      .sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThanOrEqual(12);
    xs.slice(1).forEach((x, i) => {
      expect(x - xs[i]!).toBeGreaterThanOrEqual(20);
      expect(x - xs[i]!).toBeLessThanOrEqual(24);
    });
  });

  it("spaces manholes 30 to 60 m apart", () => {
    const xs = manholes.map((hole) => hole.centre[0]).sort((a, b) => a - b);
    expect(xs.length).toBeGreaterThanOrEqual(4);
    xs.slice(1).forEach((x, i) => {
      expect(x - xs[i]!).toBeGreaterThanOrEqual(30);
      expect(x - xs[i]!).toBeLessThanOrEqual(60);
    });
  });

  it("keeps manholes inside a lane, off the centre line", () => {
    for (const hole of manholes) expect(Math.abs(hole.centre[1])).toBeGreaterThan(2);
  });

  it("stays inside the span it is given", () => {
    for (const decal of kerbDecals(frames, 100, 160, open)) {
      expect(decal.centre[0]).toBeGreaterThan(100);
      expect(decal.centre[0]).toBeLessThan(160);
    }
  });

  it("is deterministic", () => {
    expect(kerbDecals(frames, 0, 300, open)).toEqual(placed);
  });

  describe("with a span shorter than the margins", () => {
    it("paints nothing", () => {
      expect(kerbDecals(frames, 50, 53, open)).toEqual([]);
    });
  });

  describe("with a zero-length span", () => {
    it("paints nothing", () => {
      expect(kerbDecals(frames, 50, 50, open)).toEqual([]);
    });
  });

  describe("on a bridge", () => {
    it("paints nothing", () => {
      expect(kerbDecals(east(300, 8, { bridge: true }), 0, 300, open)).toEqual([]);
    });
  });
});

describe("zebraDecals", () => {
  const centreS = 100;
  const placed = zebraDecals(east(), centreS, 1, -4, 4, open);
  const kinds = (kind: string) => placed.filter((decal) => decal.kind === kind);

  it("puts a tactile pad at each end of the crossing", () => {
    const pads = kinds("tactile");
    expect(pads.map((pad) => Math.sign(pad.centre[1])).sort()).toEqual([-1, 1]);
    for (const pad of pads) expect(pad.centre[0]).toBeCloseTo(centreS);
  });

  it("runs zig-zags away from the junction along both kerbs", () => {
    const zigzags = kinds("zigzag");
    expect(zigzags.length).toBeGreaterThanOrEqual(4);
    for (const zigzag of zigzags) {
      expect(zigzag.centre[0]).toBeGreaterThan(centreS + 3);
      expect(Math.abs(zigzag.centre[1])).toBeGreaterThan(3);
    }
  });

  it("mirrors the approach on the other side of the junction", () => {
    const other = zebraDecals(east(), centreS, -1, -4, 4, open);
    for (const zigzag of other.filter((decal) => decal.kind === "zigzag")) {
      expect(zigzag.centre[0]).toBeLessThan(centreS - 3);
    }
  });

  it("writes LOOK RIGHT by each kerb facing the road", () => {
    const text = kinds("lookRight");
    expect(text).toHaveLength(2);
    for (const entry of text) {
      expect(Math.sign(entry.up[1])).toBe(-Math.sign(entry.centre[1]));
    }
  });

  describe("with a narrow road", () => {
    it("leaves the text off", () => {
      expect(
        zebraDecals(east(200, 6), centreS, 1, -3, 3, open).some((d) => d.kind === "lookRight"),
      ).toBe(false);
    });
  });

  describe("with a one-way road", () => {
    it("leaves the text off", () => {
      const oneway = east(200, 8, { oneway: true });
      expect(zebraDecals(oneway, centreS, 1, -4, 4, open).some((d) => d.kind === "lookRight")).toBe(
        false,
      );
    });
  });

  describe("near the end of the road", () => {
    it("drops the approach pieces that would run off it", () => {
      const short = zebraDecals(east(105), centreS, 1, -4, 4, open);
      expect(short.some((decal) => decal.kind === "zigzag")).toBe(false);
      expect(short.some((decal) => decal.kind === "tactile")).toBe(true);
    });
  });

  describe("when another road lies on the kerb", () => {
    it("keeps only the pads", () => {
      const blocked = zebraDecals(east(), centreS, 1, -4, 4, () => false);
      expect(blocked.every((decal) => decal.kind === "tactile")).toBe(true);
    });
  });
});

describe("dropBlockedManholes", () => {
  const road = { kind: "minor", width: 6, bridge: false } as const;
  const at = (kind: "manhole" | "gully" | "arrow", centre: Vec2) => ({
    kind,
    centre,
    up: [1, 0] as Vec2,
    tint: "none" as const,
    road,
  });
  const dash = {
    points: [
      [0, 0],
      [4.5, 0],
    ] as Vec2[],
    width: 0.4,
  };

  it("keeps a manhole in clear road", () => {
    expect(dropBlockedManholes([at("manhole", [2, 2])], [dash])).toHaveLength(1);
  });

  it("drops a manhole that touches a line", () => {
    expect(dropBlockedManholes([at("manhole", [2, 0.4])], [dash])).toEqual([]);
  });

  it("drops a manhole that lands on an arrow", () => {
    const arrow = at("arrow", [10, 2]);
    expect(dropBlockedManholes([arrow, at("manhole", [10.5, 2.3])], [])).toEqual([arrow]);
  });

  it("keeps a manhole beside an arrow lane", () => {
    expect(dropBlockedManholes([at("arrow", [10, 2]), at("manhole", [10, 3.4])], [])).toHaveLength(
      2,
    );
  });

  it("leaves gullies alone", () => {
    expect(dropBlockedManholes([at("gully", [2, 0])], [dash])).toHaveLength(1);
  });

  it("copes with no paint at all", () => {
    expect(dropBlockedManholes([], [])).toEqual([]);
  });
});

describe("boxHatch", () => {
  const arm = (heading: Vec2, width = 14, kind: "major" | "minor" = "major") => ({
    road: { kind, width, bridge: false },
    heading,
  });
  const cross = (width = 14) => [
    arm([1, 0], width),
    arm([0, 1], width),
    arm([-1, 0], width),
    arm([0, -1], width),
  ];

  it("fills the junction core with yellow tiles", () => {
    const tiles = boxHatch([50, 50], cross());
    expect(tiles.length).toBeGreaterThanOrEqual(9);
    for (const tile of tiles) {
      expect(tile.tint).toBe("yellow");
      expect(Math.abs(tile.centre[0] - 50)).toBeLessThan(7);
      expect(Math.abs(tile.centre[1] - 50)).toBeLessThan(7);
    }
  });

  it("stays inside the narrowest arm", () => {
    const arms = [arm([1, 0], 20), arm([0, 1], 12), arm([-1, 0], 20), arm([0, -1], 12)];
    for (const tile of boxHatch([0, 0], arms)) {
      expect(Math.abs(tile.centre[0])).toBeLessThan(6);
      expect(Math.abs(tile.centre[1])).toBeLessThan(6);
    }
  });

  it("is skipped when an arm is minor", () => {
    const arms = cross();
    arms[1] = arm([0, 1], 14, "minor");
    expect(boxHatch([0, 0], arms)).toEqual([]);
  });

  it("is skipped for narrow arms", () => {
    expect(boxHatch([0, 0], cross(5))).toEqual([]);
  });

  describe("with a junction a little off square", () => {
    const tilt = (degrees: number): Vec2 => [
      Math.cos((degrees * Math.PI) / 180),
      Math.sin((degrees * Math.PI) / 180),
    ];
    const skewed = (width: number) => [
      arm([1, 0], width),
      arm(tilt(70), width),
      arm([-1, 0], width),
      arm(tilt(-110), width),
    ];

    it.each([7, 12, 20])("keeps every tile corner on both roads at %i m", (width) => {
      const arms = skewed(width);
      const tiles = boxHatch([0, 0], arms);
      expect(tiles.length).toBeGreaterThan(0);
      for (const tile of tiles) {
        for (const [cx, cy] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ] as const) {
          const p: Vec2 = [tile.centre[0] + cx, tile.centre[1] + cy];
          for (const { heading } of arms) {
            expect(Math.abs(p[0] * heading[1] - p[1] * heading[0])).toBeLessThanOrEqual(width / 2);
          }
        }
      }
    });
  });

  it("is skipped for a skewed crossing", () => {
    const skew: Vec2 = [Math.SQRT1_2, Math.SQRT1_2];
    const arms = [arm([1, 0]), arm(skew), arm([-1, 0]), arm([-skew[0], -skew[1]])];
    expect(boxHatch([0, 0], arms)).toEqual([]);
  });

  it("is skipped for arms that are not paired", () => {
    const arms = [arm([1, 0]), arm([0, 1]), arm([0, 1]), arm([0, -1])];
    expect(boxHatch([0, 0], arms)).toEqual([]);
  });

  it("is skipped for a T or a star", () => {
    expect(boxHatch([0, 0], cross().slice(0, 3))).toEqual([]);
    expect(boxHatch([0, 0], [...cross(), arm([1, 1])])).toEqual([]);
  });

  it("is skipped without arms", () => {
    expect(boxHatch([0, 0], [])).toEqual([]);
  });
});
