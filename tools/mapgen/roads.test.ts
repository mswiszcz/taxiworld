import { describe, expect, it } from "vitest";
import type { Road, Vec2 } from "@taxiworld/shared";
import {
  createRunCheck,
  cutAtFootprints,
  dropStubs,
  mergeContinuations,
  sharedNodes,
  simplifyKeeping,
  snapDanglingEnds,
} from "./roads.ts";

const road = (points: Vec2[], extra: Partial<Road> = {}): { item: Road } => ({
  item: { kind: "minor", width: 8, bridge: false, points, ...extra },
});
const points = (roads: { item: Road }[]) => roads.map((r) => r.item.points);

describe("sharedNodes", () => {
  it("lists points used by two lines", () => {
    const shared = sharedNodes([
      [
        [0, 0],
        [10, 0],
      ],
      [
        [10, 0],
        [10, 10],
      ],
    ]);
    expect([...shared]).toEqual(["10,0"]);
  });
});

describe("simplifyKeeping", () => {
  const line: Vec2[] = [
    [0, 0],
    [10, 0.1],
    [20, 0],
  ];

  it("drops straight-line vertices", () => {
    expect(simplifyKeeping(line, 0.4, new Set())).toEqual([
      [0, 0],
      [20, 0],
    ]);
  });

  describe("with a junction on the line", () => {
    it("keeps the junction vertex", () => {
      expect(simplifyKeeping(line, 0.4, new Set(["10,0.1"]))).toEqual(line);
    });
  });
});

describe("mergeContinuations", () => {
  const a: Vec2[] = [
    [0, 0],
    [10, 0],
  ];
  const b: Vec2[] = [
    [10, 0],
    [20, 5],
  ];

  it("joins ways that continue each other", () => {
    expect(points(mergeContinuations([road(a), road(b)]))).toEqual([[...a, b[1]!]]);
  });

  it("joins ways drawn head to head", () => {
    const merged = mergeContinuations([road(a), road([...b].reverse())]);
    expect(points(merged)).toEqual([[...a, b[1]!]]);
  });

  describe("with different names", () => {
    it("keeps both ways", () => {
      const merged = mergeContinuations([road(a, { name: "A" }), road(b, { name: "B" })]);
      expect(merged).toHaveLength(2);
    });
  });

  describe("when a third road meets there", () => {
    it("keeps the junction", () => {
      const side = road([
        [10, 0],
        [10, -20],
      ]);
      expect(mergeContinuations([road(a), road(b), side])).toHaveLength(3);
    });
  });

  describe("with opposing one-way ways", () => {
    it("keeps both ways", () => {
      const merged = mergeContinuations([
        road(a, { oneway: true }),
        road([...b].reverse(), { oneway: true }),
      ]);
      expect(merged).toHaveLength(2);
    });
  });
});

describe("snapDanglingEnds", () => {
  const main = road([
    [0, 0],
    [40, 0],
  ]);

  it("joins an end inside another road", () => {
    const side = road([
      [20, 30],
      [20, 2],
    ]);
    expect(points(snapDanglingEnds([main, side]))).toEqual([
      [
        [0, 0],
        [20, 0],
        [40, 0],
      ],
      [
        [20, 30],
        [20, 0],
      ],
    ]);
  });

  it("reuses a vertex close by", () => {
    const bent = road([
      [0, 0],
      [20, 0],
      [40, 5],
    ]);
    const side = road([
      [19.8, 30],
      [19.8, 2],
    ]);
    expect(points(snapDanglingEnds([bent, side]))).toEqual([
      bent.item.points,
      [
        [19.8, 30],
        [20, 0],
      ],
    ]);
  });

  describe("with the end off the asphalt", () => {
    it("leaves it", () => {
      const side = road([
        [20, 30],
        [20, 6],
      ]);
      expect(points(snapDanglingEnds([main, side]))).toEqual(points([main, side]));
    });
  });

  describe("with the other road on a bridge", () => {
    it("leaves it", () => {
      const side = road([
        [20, 30],
        [20, 2],
      ]);
      const deck = road(main.item.points, { bridge: true });
      expect(points(snapDanglingEnds([deck, side]))).toEqual(points([deck, side]));
    });
  });
});

describe("cutAtFootprints", () => {
  const inBlock = ([x, y]: Vec2) => x > 40 && x < 60 && y > -10 && y < 10;
  const through: Vec2[] = [
    [0, 0],
    [100, 0],
  ];

  it("cuts a passage at the walls", () => {
    expect(points(cutAtFootprints([road(through)], inBlock, 6))).toEqual([
      [
        [0, 0],
        [40.5, 0],
      ],
      [
        [59.5, 0],
        [100, 0],
      ],
    ]);
  });

  describe("when the road clips a corner", () => {
    const corner = ([x, y]: Vec2) => x > 48 && x < 52 && y < 10;

    it("keeps the road whole", () => {
      expect(points(cutAtFootprints([road(through)], corner, 6))).toEqual([through]);
    });
  });

  describe("with a major road", () => {
    it("keeps it whole", () => {
      const major = road(through, { kind: "major" });
      expect(points(cutAtFootprints([major], inBlock, 6))).toEqual([through]);
    });
  });
});

describe("dropStubs", () => {
  const main = road([
    [0, 0],
    [100, 0],
    [300, 0],
  ]);
  const branch = road([
    [100, 0],
    [100, 50],
  ]);
  const court = road([
    [100, 60],
    [100, 90],
  ]);

  it("drops a short piece off the network", () => {
    expect(dropStubs([main, branch, court], 100)).toEqual([main, branch]);
  });

  describe("when the piece is long", () => {
    it("keeps it", () => {
      expect(dropStubs([main, court], 20)).toEqual([main, court]);
    });
  });

  describe("with a major road in the piece", () => {
    it("keeps it", () => {
      const major = road(court.item.points, { kind: "major" });
      expect(dropStubs([main, major], 100)).toEqual([main, major]);
    });
  });
});

describe("createRunCheck", () => {
  const street = road([
    [0, 0],
    [200, 0],
  ]).item;
  const court = road([
    [100, 0],
    [100, 30],
  ]).item;
  const hasRun = createRunCheck([street, court], () => true, 40);

  it("accepts an open street", () => {
    expect(hasRun([60, 0])).toBe(true);
  });

  it("rejects a dead-end court", () => {
    expect(hasRun([100, 15])).toBe(false);
  });

  it("rejects a point off the road", () => {
    expect(hasRun([60, 5])).toBe(false);
  });

  describe("when a wall blocks the way", () => {
    const split = road([
      [0, 0],
      [60, 0],
      [200, 0],
    ]).item;
    const walled = createRunCheck([split], (a, b) => Math.max(a[0], b[0]) <= 60, 40);

    it("rejects the point", () => {
      expect(walled([50, 0])).toBe(false);
    });
  });
});
