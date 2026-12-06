import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import {
  assembleRings,
  clipPolygon,
  clipPolyline,
  counterClockwise,
  createProjection,
  openRing,
  roundPoints,
  samplePolyline,
  signedArea,
  simplify,
  simplifyRing,
  trimPolyline,
} from "./geometry.ts";

const rect = { minX: 0, minY: 0, maxX: 100, maxY: 100 };

describe("createProjection", () => {
  it("maps the origin to 0,0", () => {
    const project = createProjection({ lat: 51.5, lon: -0.12 });
    expect(project({ lat: 51.5, lon: -0.12 })).toEqual([0, 0]);
  });

  describe("when at the equator", () => {
    it("maps a millidegree to ~111.2 m", () => {
      const project = createProjection({ lat: 0, lon: 0 });
      expect(roundPoints([project({ lat: 0.001, lon: 0.001 })])).toEqual([[111.2, 111.2]]);
    });
  });

  describe("when at 60° north", () => {
    it("halves east-west distances", () => {
      const project = createProjection({ lat: 60, lon: 10 });
      expect(roundPoints([project({ lat: 60.001, lon: 10.002 })])).toEqual([[111.2, 111.2]]);
    });
  });
});

describe("clipPolygon", () => {
  it("keeps a polygon fully inside", () => {
    const ring: Vec2[] = [
      [10, 10],
      [20, 10],
      [20, 20],
    ];
    expect(clipPolygon(ring, rect)).toEqual(ring);
  });

  it("cuts a polygon at the boundary", () => {
    const ring: Vec2[] = [
      [80, 10],
      [120, 10],
      [120, 30],
      [80, 30],
    ];
    expect(clipPolygon(ring, rect)).toEqual([
      [80, 10],
      [100, 10],
      [100, 30],
      [80, 30],
    ]);
  });

  it("drops a polygon fully outside", () => {
    expect(
      clipPolygon(
        [
          [200, 200],
          [210, 200],
          [210, 210],
        ],
        rect,
      ),
    ).toEqual([]);
  });

  describe("with a polygon covering the whole rect", () => {
    it("returns the rect corners", () => {
      const ring: Vec2[] = [
        [-50, -50],
        [150, -50],
        [150, 150],
        [-50, 150],
      ];
      expect(Math.abs(signedArea(clipPolygon(ring, rect)))).toBe(10_000);
    });
  });
});

describe("clipPolyline", () => {
  it("keeps a line fully inside", () => {
    const line: Vec2[] = [
      [10, 10],
      [50, 50],
    ];
    expect(clipPolyline(line, rect)).toEqual([line]);
  });

  it("splits a line that leaves and re-enters", () => {
    const line: Vec2[] = [
      [50, 50],
      [150, 50],
      [150, 80],
      [50, 80],
    ];
    expect(clipPolyline(line, rect)).toEqual([
      [
        [50, 50],
        [100, 50],
      ],
      [
        [100, 80],
        [50, 80],
      ],
    ]);
  });

  it("trims a line crossing the rect", () => {
    const line: Vec2[] = [
      [-50, 50],
      [150, 50],
    ];
    expect(clipPolyline(line, rect)).toEqual([
      [
        [0, 50],
        [100, 50],
      ],
    ]);
  });

  it("drops a line fully outside", () => {
    expect(
      clipPolyline(
        [
          [-10, -10],
          [-20, 50],
        ],
        rect,
      ),
    ).toEqual([]);
  });
});

describe("assembleRings", () => {
  describe("with unordered and reversed ways", () => {
    it("joins them into one closed ring", () => {
      const chains: Vec2[][] = [
        [
          [10, 0],
          [10, 10],
        ],
        [
          [0, 0],
          [0, 10],
        ],
        [
          [0, 0],
          [10, 0],
        ],
        [
          [0, 10],
          [10, 10],
        ],
      ];
      const { rings, unclosed } = assembleRings(chains);
      expect(unclosed).toBe(0);
      expect(rings).toHaveLength(1);
      expect(Math.abs(signedArea(rings[0]!))).toBe(100);
    });
  });

  describe("with a missing way", () => {
    it("reports the open chain", () => {
      const { rings, unclosed } = assembleRings([
        [
          [0, 0],
          [10, 0],
        ],
        [
          [10, 0],
          [10, 10],
        ],
      ]);
      expect(rings).toEqual([]);
      expect(unclosed).toBe(1);
    });
  });

  describe("with an already closed way", () => {
    it("returns it without the duplicate end", () => {
      const { rings } = assembleRings([
        [
          [0, 0],
          [5, 0],
          [5, 5],
          [0, 0],
        ],
      ]);
      expect(rings).toEqual([
        [
          [0, 0],
          [5, 0],
          [5, 5],
        ],
      ]);
    });
  });
});

describe("simplify", () => {
  it("drops points within tolerance", () => {
    expect(
      simplify(
        [
          [0, 0],
          [5, 0.3],
          [10, 0],
        ],
        0.4,
      ),
    ).toEqual([
      [0, 0],
      [10, 0],
    ]);
  });

  it("keeps points beyond tolerance", () => {
    const line: Vec2[] = [
      [0, 0],
      [5, 0.5],
      [10, 0],
    ];
    expect(simplify(line, 0.4)).toEqual(line);
  });

  describe("with a ring", () => {
    it("keeps corners and drops edge midpoints", () => {
      expect(
        simplifyRing(
          [
            [0, 0],
            [5, 0],
            [10, 0],
            [10, 10],
            [0, 10],
          ],
          0.4,
        ),
      ).toEqual([
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ]);
    });
  });
});

describe("counterClockwise", () => {
  it("reverses a clockwise ring", () => {
    const clockwise: Vec2[] = [
      [0, 0],
      [0, 10],
      [10, 10],
    ];
    expect(signedArea(counterClockwise(clockwise))).toBeGreaterThan(0);
  });
});

describe("openRing", () => {
  it("removes the repeated last point", () => {
    expect(
      openRing([
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
      ]),
    ).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
  });
});

describe("samplePolyline", () => {
  it("samples at even arc-length intervals", () => {
    const line: Vec2[] = [
      [0, 0],
      [50, 0],
      [50, 50],
    ];
    expect(samplePolyline(line, 30)).toEqual([
      [15, 0],
      [45, 0],
      [50, 25],
    ]);
  });

  describe("with a line shorter than half the spacing", () => {
    it("returns no samples", () => {
      expect(
        samplePolyline(
          [
            [0, 0],
            [10, 0],
          ],
          30,
        ),
      ).toEqual([]);
    });
  });
});

describe("trimPolyline", () => {
  const bend: Vec2[] = [
    [0, 0],
    [10, 0],
    [10, 10],
  ];

  it("cuts back past a corner", () => {
    expect(trimPolyline(bend, 4, 12)).toEqual([
      [4, 0],
      [8, 0],
    ]);
  });

  it("keeps inner vertices", () => {
    expect(trimPolyline(bend, 2, 3)).toEqual([
      [2, 0],
      [10, 0],
      [10, 7],
    ]);
  });

  describe("without trim", () => {
    it("returns the line", () => {
      expect(trimPolyline(bend, 0, 0)).toEqual(bend);
    });
  });
});
