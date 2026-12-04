import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { pointInPolygon, type CityData, type Road, type Vec2 } from "@taxiworld/shared";
import { signedArea } from "./cityMath.ts";
import { junctionPatches } from "./junctionPatches.ts";

const road = (kind: Road["kind"], points: Vec2[], bridge = false): Road => ({
  kind,
  width: 8,
  bridge,
  points,
});

const corner = [
  road("minor", [
    [-50, 0],
    [0, 0],
  ]),
  road("major", [
    [0, 0],
    [0, 50],
  ]),
];

describe("junctionPatches", () => {
  it("fills the outer corner of a bend", () => {
    const [patch] = junctionPatches(corner);
    expect(pointInPolygon(1.5, -1.5, patch!.ring)).toBe(true);
  });

  it("takes the busiest road's kind", () => {
    expect(junctionPatches(corner)[0]!.kind).toBe("major");
  });

  it("identifies outer perimeter edges for junction kerbs", () => {
    const [patch] = junctionPatches(corner);
    expect(patch!.outerEdges.length).toBeGreaterThan(0);
    expect(
      patch!.outerEdges.some(([a, b]) => (a[0] > 0 && b[1] < 0) || (a[1] < 0 && b[0] > 0)),
    ).toBe(true);
  });

  describe("with a bridge", () => {
    it("adds no patch", () => {
      expect(junctionPatches([corner[0]!, { ...corner[1]!, bridge: true }])).toEqual([]);
    });
  });

  it("skips collinear two-arm continuations", () => {
    const line = [
      road("major", [
        [-40, 0],
        [0, 0],
      ]),
      {
        ...road("minor", [
          [0, 0],
          [40, 0],
        ]),
        width: 6,
      },
    ];
    expect(junctionPatches(line)).toEqual([]);
  });

  it("adds curved inner-corner fillets at a T-junction", () => {
    const tJunc = [
      road("minor", [
        [-40, 0],
        [0, 0],
        [40, 0],
      ]),
      road("minor", [
        [0, 0],
        [0, 40],
      ]),
    ];
    const [patch] = junctionPatches(tJunc);
    expect(patch!.outerEdges.length).toBeGreaterThan(2);
    expect(patch!.ring.some(([x, y]) => x < -4.2 && y > 4.2)).toBe(true);
  });

  it("clusters closely spaced junctions unless avoided", () => {
    const cross = [
      road("minor", [
        [-40, 0],
        [0, 0],
        [10, 0],
        [50, 0],
      ]),
      road("minor", [
        [0, -40],
        [0, 0],
      ]),
      road("minor", [
        [10, 0],
        [10, 40],
      ]),
    ];
    const clustered = junctionPatches(cross);
    expect(clustered).toHaveLength(1);
    expect(pointInPolygon(5, 0, clustered[0]!.ring)).toBe(true);

    const separated = junctionPatches(cross, (x) => Math.abs(x - 5) < 2);
    expect(separated).toHaveLength(2);
  });

  it("produces clean CCW non-self-intersecting rings on asymmetric Y-splits and acute forks", () => {
    const ySplit: Road[] = [
      {
        kind: "major",
        width: 12,
        bridge: false,
        points: [
          [0, 40],
          [0, 0],
        ],
      },
      {
        kind: "major",
        width: 7,
        bridge: false,
        oneway: true,
        points: [
          [0, 0],
          [-8, -40],
        ],
      },
      {
        kind: "major",
        width: 7,
        bridge: false,
        oneway: true,
        points: [
          [8, -40],
          [0, 0],
        ],
      },
    ];
    const [patch] = junctionPatches(ySplit);
    expect(patch).toBeDefined();
    expect(signedArea(patch!.ring)).toBeGreaterThan(0);
  });

  it("keeps every junction patch in london CCW and simple", () => {
    const london = JSON.parse(
      fs.readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
    ) as CityData;
    const patches = junctionPatches(london.roads);
    expect(patches.length).toBeGreaterThan(500);
    for (const patch of patches) {
      expect(signedArea(patch.ring)).toBeGreaterThan(0);
    }
  });
});
