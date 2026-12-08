import { BoxGeometry, BufferGeometry, Color, Float32BufferAttribute } from "three";
import { describe, expect, it } from "vitest";
import type { Vec2 } from "@taxiworld/shared";
import type { PieceKind } from "../cityGeometry.ts";
import { bayEdge, bayLayout, wallU } from "../facadeAtlas.ts";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE } from "../facades.ts";
import { checkPieces, type Invariant, type Piece } from "./check.ts";
import { CORNICE, profileQuads } from "./decor/ledges.ts";
import { PLAIN, quadGeometry, type Quad } from "./quads.ts";

type Rect = [minX: number, minY: number, maxX: number, maxY: number];

function box([minX, minY, maxX, maxY]: Rect, low: number, high: number): BufferGeometry {
  return new BoxGeometry(maxX - minX, high - low, maxY - minY).translate(
    (minX + maxX) / 2,
    (low + high) / 2,
    -(minY + maxY) / 2,
  );
}

function slab(outer: Rect, inner: Rect, low: number, high: number): BufferGeometry {
  const at = ([x, y]: Vec2, h: number) => [x, h, -y];
  const corners = ([minX, minY, maxX, maxY]: Rect): Vec2[] => [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const [o, i] = [corners(outer), corners(inner)];
  const quads = o.flatMap((oa, k) => {
    const [ob, ia, ib] = [o[(k + 1) % 4]!, i[k]!, i[(k + 1) % 4]!];
    return [
      [at(oa, low), at(ob, low), at(ob, high), at(oa, high)],
      [at(oa, high), at(ob, high), at(ib, high), at(ia, high)],
    ];
  });
  const positions = quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!].flat());
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
}

const ring = ([minX, minY, maxX, maxY]: Rect): Vec2[] => [
  [minX, minY],
  [maxX, minY],
  [maxX, maxY],
  [minX, maxY],
];

const HOUSE: Rect = [0, 0, 10, 10];
const NEIGHBOUR: Rect = [10.2, 0, 20, 10];
const CHIMNEY: Rect = [4, 4, 5, 5];

const piece = (building: number, kind: PieceKind, geometry: BufferGeometry): Piece => ({
  building,
  kind,
  geometry,
});

const SUPPORT: Invariant[] = ["I3", "I4", "I5"];

function check(pieces: Piece[], footprints: Rect[] = [HOUSE], only: Invariant[] = SUPPORT) {
  return checkPieces({ pieces, footprints: footprints.map(ring), terrainAt: () => 0 })
    .filter(({ invariant }) => only.includes(invariant))
    .map(({ invariant, kind, detail }) => ({ invariant, kind, detail }));
}

interface Walls {
  row?: number;
  bays?: boolean;
  scale?: number;
  shift?: number;
  deck?: boolean;
}

const WALL = new Color("#b0a080");
const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];

function walls(rect: Rect, low: number, top: number, options: Walls = {}): BufferGeometry {
  const { row = ATLAS_ROWS.sash, bays = true, scale, shift = 0, deck = true } = options;
  const corners = ring(rect);
  const sides = corners.flatMap((a, i): Quad[] => {
    const b = corners[(i + 1) % 4]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const layout = bayLayout(length);
    const lift = i === 0 ? shift : 0;
    const [first, last] = [bayEdge(layout, 0), bayEdge(layout, layout.bays)];
    const pieces: [number, number, [number, number]][] =
      bays && scale === undefined
        ? [
            [0, first, PLAIN],
            [first, last, [row, NO_ATLAS]],
            [last, 1, PLAIN],
          ]
        : [[0, 1, [row, NO_ATLAS]]];
    const u = (t: number) =>
      bays && scale === undefined ? wallU(layout, t) : t * length * (scale ?? 1);
    const point = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return pieces
      .filter(([from, to]) => (to - from) * length > 1e-6)
      .map(([from, to, facade]) => ({
        corners: [
          at(point(from), low),
          at(point(to), low),
          at(point(to), top),
          at(point(from), top),
        ],
        uv: [
          [u(from), low + lift],
          [u(to), low + lift],
          [u(to), top + lift],
          [u(from), top + lift],
        ],
        color: WALL,
        facade,
        surface: WALL_SURFACE.brick,
      }));
  });
  const cap: Quad = {
    corners: corners.map((p) => at(p, top)),
    uv: corners.map(([x, y]) => [x, -y]),
    color: WALL,
    facade: PLAIN,
    surface: WALL_SURFACE.felt,
  };
  return quadGeometry(deck ? [...sides, cap] : sides)!;
}

function deck(rect: Rect, h: number): BufferGeometry {
  return quadGeometry([
    {
      corners: ring(rect).map((p) => at(p, h)),
      uv: ring(rect).map(([x, y]) => [x, -y]),
      color: WALL,
      facade: PLAIN,
      surface: WALL_SURFACE.felt,
    },
  ])!;
}

function painted(geometry: BufferGeometry): BufferGeometry {
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute(
    "facade",
    new Float32BufferAttribute(new Float32Array(count * 2).fill(NO_ATLAS), 2),
  );
  geometry.setAttribute("wallSurface", new Float32BufferAttribute(new Float32Array(count), 1));
  return geometry;
}

const house = piece(0, "body", box(HOUSE, 0, 10));

describe("checkPieces", () => {
  describe("with a chimney seated on the roof", () => {
    it("finds nothing", () => {
      expect(check([house, piece(0, "chimney", box(CHIMNEY, 10, 11.5))])).toEqual([]);
    });
  });

  describe("with a floating box", () => {
    it("reports it unsupported", () => {
      expect(check([house, piece(0, "chimney", box(CHIMNEY, 10.5, 12))])).toEqual([
        { invariant: "I3", kind: "chimney", detail: "floats 0.50 m" },
      ]);
    });
  });

  describe("with a buried box", () => {
    it("reports it sunk in the roof", () => {
      expect(check([house, piece(0, "roofBox", box(CHIMNEY, 9.5, 11))])).toEqual([
        { invariant: "I3", kind: "roofBox", detail: "buried 0.50 m under its body" },
      ]);
    });
  });

  describe("with a box on another building", () => {
    it("does not count the other roof as support", () => {
      const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 10));
      const stray = piece(0, "chimney", box([14, 4, 15, 5], 10, 11.5));
      expect(check([house, neighbour, stray], [HOUSE, NEIGHBOUR])).toContainEqual({
        invariant: "I3",
        kind: "chimney",
        detail: "floats 10.00 m",
      });
    });
  });

  describe("with a cornice slab", () => {
    const cornice = piece(0, "parapet", slab([-0.35, -0.35, 10.35, 10.35], HOUSE, 9.4, 10.45));

    it("lets it hang off its own wall", () => {
      expect(check([house, cornice])).toEqual([]);
    });

    describe("when it floats above the wall", () => {
      it("reports it hanging free", () => {
        const high = piece(0, "parapet", slab([-0.35, -0.35, 10.35, 10.35], HOUSE, 10.8, 11.5));
        expect(check([house, high])).toEqual([
          {
            invariant: "I3",
            kind: "parapet",
            detail: "hangs free, 10.80 m above the nearest surface",
          },
        ]);
      });
    });

    describe("over a taller neighbour", () => {
      it("reports it inside the neighbour", () => {
        const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 12));
        expect(check([house, cornice, neighbour], [HOUSE, NEIGHBOUR])).toEqual([
          { invariant: "I4", kind: "parapet", detail: "inside building 1, 2.60 m below its top" },
        ]);
      });
    });

    describe("over a taller slice of its own building", () => {
      it("reports it inside the slice", () => {
        const own = { ...house, slice: 0 };
        const taller = { ...piece(0, "body", box(NEIGHBOUR, 0, 12)), slice: 1 };
        const defects = checkPieces({
          pieces: [own, { ...cornice, slice: 0 }, taller],
          footprints: [ring([0, 0, 20, 10])],
          slices: [ring(HOUSE), ring(NEIGHBOUR)],
          terrainAt: () => 0,
        }).filter(({ invariant }) => invariant === "I4");
        expect(defects.map(({ kind, detail }) => ({ kind, detail }))).toEqual([
          { kind: "parapet", detail: "inside slice 1 of its own building, 2.60 m below its top" },
        ]);
      });
    });

    describe("over a lower neighbour", () => {
      it("finds nothing", () => {
        const neighbour = piece(1, "body", box(NEIGHBOUR, 0, 8));
        expect(check([house, cornice, neighbour], [HOUSE, NEIGHBOUR])).toEqual([]);
      });
    });

    describe("past the corner", () => {
      it("reports the overhang", () => {
        const wide = piece(0, "parapet", slab([-1, -1, 10.35, 10.35], HOUSE, 9.4, 10.45));
        expect(check([house, wide])).toEqual([
          { invariant: "I5", kind: "parapet", detail: "1.41 m outside its footprint" },
        ]);
      });
    });
  });

  describe("with a course round a bay", () => {
    const house = piece(0, "body", box(HOUSE, 0, 10));
    const bay = piece(0, "bayWindow", box([3, -0.45, 6, 0], 3, 6));
    const course = (out: number) => piece(0, "ledge", box([2.9, -out, 6.1, 0], 4.5, 4.68));

    it("allows the wrapped reach", () => {
      expect(check([house, bay, course(0.57)])).toEqual([]);
    });

    it("reports a course past its own reach", () => {
      expect(check([house, bay, course(0.65)])).toEqual([
        { invariant: "I5", kind: "ledge", detail: "0.65 m outside its footprint" },
      ]);
    });

    describe("without the bay", () => {
      it("reports the overhang", () => {
        expect(check([house, course(0.57)])).toEqual([
          { invariant: "I5", kind: "ledge", detail: "0.57 m outside its footprint" },
        ]);
      });
    });
  });

  describe("with an awning over the street", () => {
    it("allows it past the footprint", () => {
      const awning = piece(0, "awning", box([-1.4, 2, 0, 6], 2.7, 3.3));
      expect(check([house, awning])).toEqual([]);
    });
  });
});

const LOW_NEIGHBOUR = piece(1, "body", walls(NEIGHBOUR, 0, 8));
const cornice = (building: number, rect: Rect, top: number) =>
  piece(building, "parapet", painted(slab(grown(rect, 0.35), rect, top - 0.6, top + 0.45)));

function grown([minX, minY, maxX, maxY]: Rect, by: number): Rect {
  return [minX - by, minY - by, maxX + by, maxY + by];
}

describe("checkPieces on wall tops", () => {
  const body = (top: number, options?: Walls) => piece(0, "body", walls(HOUSE, 0, top, options));

  describe("with a bare top", () => {
    it("reports it open", () => {
      expect(check([body(10.5)], [HOUSE], ["I1"])).toEqual([
        { invariant: "I1", kind: "body", detail: "open top, 10.50 m of wall without a crown" },
      ]);
    });
  });

  describe("with a cornice", () => {
    it("finds the top closed", () => {
      expect(check([body(10.5), cornice(0, HOUSE, 10.5)], [HOUSE], ["I1", "I10"])).toEqual([]);
    });
  });

  describe("with an equal neighbour", () => {
    const pair = [HOUSE, NEIGHBOUR];

    it("needs no crown on the shared wall", () => {
      const twin = piece(1, "body", walls(NEIGHBOUR, 0, 10.5));
      const crowned = [cornice(0, HOUSE, 10.5), cornice(1, NEIGHBOUR, 10.5)];
      expect(check([body(10.5), twin, ...crowned], pair, ["I1"])).toEqual([]);
    });

    it("reports a crown on the shared wall", () => {
      const twin = piece(1, "body", walls(NEIGHBOUR, 0, 10.5));
      expect(check([body(10.5), twin, cornice(0, HOUSE, 10.5)], pair, ["I10"])).toEqual([
        {
          invariant: "I10",
          kind: "parapet",
          detail: "crown on a hidden wall, neighbour top 0.00 m off this top",
        },
      ]);
    });

    it("lets a lower neighbour show the crown", () => {
      expect(check([body(10.5), LOW_NEIGHBOUR, cornice(0, HOUSE, 10.5)], pair, ["I10"])).toEqual(
        [],
      );
    });
  });

  describe("with windows", () => {
    it("ends the rows on a storey line", () => {
      expect(check([body(10.5)], [HOUSE], ["I2"])).toEqual([]);
    });

    it("reports a row cut by the top", () => {
      expect(check([body(10)], [HOUSE], ["I2"])).toEqual([
        { invariant: "I2", kind: "body", detail: "window row cut 0.50 m off a storey line" },
      ]);
    });

    it("reports a row cut by a lower neighbour", () => {
      const pair = [HOUSE, NEIGHBOUR];
      expect(check([body(10.5), LOW_NEIGHBOUR], pair, ["I2"])).toContainEqual({
        invariant: "I2",
        kind: "body",
        detail: "window row cut 1.00 m off a storey line",
      });
    });

    it("ends the rows under a stepped cornice", () => {
      const spans = [0, 1, 2, 3].map(() => [[0, 1] as const]);
      const quads = profileQuads(ring(HOUSE), spans, 10.5, CORNICE, { color: WALL });
      const stepped = piece(0, "parapet", painted(quadGeometry(quads)!));
      expect(check([body(11.1), stepped], [HOUSE], ["I2"])).toEqual([]);
    });

    it("reports a stretch ending in a window", () => {
      const long: Rect = [0, 0, 11, 10];
      const walled = piece(0, "body", walls(long, 0, 10.5, { bays: false }));
      expect(check([walled], [long], ["I2"])).toEqual([
        { invariant: "I2", kind: "body", detail: "stretch ends 1.00 m off a bay edge" },
      ]);
    });

    it("keeps whole bays at full width", () => {
      expect(check([body(10.5)], [HOUSE], ["I12"])).toEqual([]);
    });

    describe("with squeezed windows", () => {
      const squeezed = (row: number) => piece(0, "body", walls(HOUSE, 0, 10.5, { row, scale: 2 }));

      it("reports them", () => {
        expect(check([squeezed(ATLAS_ROWS.sash)], [HOUSE], ["I12"])).toEqual([
          { invariant: "I12", kind: "body", detail: "windows squeezed to 0.50 of their width" },
        ]);
      });

      it("accepts a plain wall", () => {
        expect(check([squeezed(NO_ATLAS)], [HOUSE], ["I12"])).toEqual([]);
      });
    });

    describe("with stretched windows", () => {
      it("reports them", () => {
        const stretched = piece(0, "body", walls(HOUSE, 0, 10.5, { scale: 0.8 }));
        expect(check([stretched], [HOUSE], ["I13"])).toEqual([
          { invariant: "I13", kind: "body", detail: "windows stretched to 1.25 of their width" },
        ]);
      });

      it("keeps whole bays within 15 %", () => {
        expect(check([body(10.5)], [HOUSE], ["I13"])).toEqual([]);
      });
    });

    describe("with a cropped bay", () => {
      const SLIM: Rect = [0, 0, 2.2, 2.2];
      const cropped = (start: number) => {
        const corners = ring(SLIM);
        const sides = corners.map((a, i): Quad => {
          const b = corners[(i + 1) % 4]!;
          return {
            corners: [at(a, 0), at(b, 0), at(b, 10.5), at(a, 10.5)],
            uv: [
              [start, 0],
              [start + 2.2, 0],
              [start + 2.2, 10.5],
              [start, 10.5],
            ],
            color: WALL,
            facade: [ATLAS_ROWS.sash, NO_ATLAS],
            surface: WALL_SURFACE.brick,
          };
        });
        return piece(0, "body", quadGeometry(sides)!);
      };

      it("accepts a crop beside the window", () => {
        expect(check([cropped(-0.1)], [SLIM], ["I2", "I12", "I13"])).toEqual([]);
      });

      it("reports a crop through the window", () => {
        expect(check([cropped(1.5)], [SLIM], ["I2"])).toEqual([
          { invariant: "I2", kind: "body", detail: "stretch ends 1.50 m off a bay edge" },
        ]);
      });
    });
  });
});

describe("checkPieces on a folded window", () => {
  const bent: Vec2 = [2 + 2 * Math.cos(Math.PI / 12), 2 * Math.sin(Math.PI / 12)];
  const front: [Vec2, Vec2, number][] = [
    [[0, 0], [2, 0], 0],
    [[2, 0], bent, 2],
  ];
  const folded = (second: number) =>
    piece(
      0,
      "body",
      quadGeometry(
        front.map(([a, b, u], k): Quad => {
          const start = k === 0 ? u : second;
          return {
            corners: [at(a, 0), at(b, 0), at(b, 10.5), at(a, 10.5)],
            uv: [
              [start, 0],
              [start + 2, 0],
              [start + 2, 10.5],
              [start, 10.5],
            ],
            color: WALL,
            facade: [ATLAS_ROWS.sash, NO_ATLAS],
            surface: WALL_SURFACE.brick,
          };
        }),
      )!,
    );
  const footprint: Vec2[] = [[0, 0], [2, 0], bent, [bent[0], 10], [0, 10]];
  const cuts = (second: number) =>
    checkPieces({ pieces: [folded(second)], footprints: [footprint], terrainAt: () => 0 })
      .filter(({ invariant }) => invariant === "I2")
      .map(({ detail }) => detail);

  it("accepts u running on over the joint", () => {
    expect(cuts(2)).toEqual([]);
  });

  it("reports a tear at the joint", () => {
    expect(cuts(5)).toContain("stretch ends 1.00 m off a bay edge");
  });
});

describe("checkPieces on blank runs", () => {
  const plainWalls = (footprint: Vec2[]) =>
    piece(
      0,
      "body",
      quadGeometry(
        footprint.map((a, i): Quad => {
          const b = footprint[(i + 1) % footprint.length]!;
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          return {
            corners: [at(a, 0), at(b, 0), at(b, 10.5), at(a, 10.5)],
            uv: [
              [0, 0],
              [length, 0],
              [length, 10.5],
              [0, 10.5],
            ],
            color: WALL,
            facade: PLAIN,
            surface: WALL_SURFACE.brick,
          };
        }),
      )!,
    );
  const blank = (footprint: Vec2[]) =>
    checkPieces({ pieces: [plainWalls(footprint)], footprints: [footprint], terrainAt: () => 0 })
      .filter(({ invariant }) => invariant === "I14")
      .map(({ detail }) => detail);
  const polygon = (sides: number, side: number): Vec2[] => {
    const radius = side / (2 * Math.sin(Math.PI / sides));
    return Array.from({ length: sides }, (_, k): Vec2 => [
      radius * Math.cos((2 * Math.PI * k) / sides),
      radius * Math.sin((2 * Math.PI * k) / sides),
    ]);
  };

  describe("with plain facets that fit a window", () => {
    it("reports the run", () => {
      expect(blank(polygon(6, 3))).toEqual(["blank run of 18.0 m"]);
    });
  });

  describe("with short facets between sharp joints", () => {
    it("accepts the run", () => {
      const plus: Vec2[] = [
        [2, 0],
        [4, 0],
        [4, 2],
        [6, 2],
        [6, 4],
        [4, 4],
        [4, 6],
        [2, 6],
        [2, 4],
        [0, 4],
        [0, 2],
        [2, 2],
      ];
      expect(blank(plus.map(([x, y]): Vec2 => [x * 0.8, y * 0.8]))).toEqual([]);
    });
  });

  describe("with 1.6 m facets meeting at 150° spikes", () => {
    it("splits the arc at every spike", () => {
      const star = Array.from({ length: 12 }, (_, k): Vec2 => {
        const radius = 0.8 * (k % 2 === 0 ? 2 * Math.SQRT2 : 4 * Math.sin(Math.PI / 12));
        return [radius * Math.cos((k * Math.PI) / 6), radius * Math.sin((k * Math.PI) / 6)];
      });
      expect(blank(star)).toEqual([]);
    });
  });

  describe("with short facets on a gentle curve", () => {
    it("judges the run on its arc", () => {
      expect(blank(polygon(12, 2))).toEqual(["blank run of 24.0 m"]);
    });
  });

  describe("with a run of 8 m", () => {
    it("accepts it", () => {
      expect(blank(polygon(4, 2))).toEqual([]);
    });
  });
});

describe("checkPieces on surfaces", () => {
  describe("with a roof deck on its walls", () => {
    it("finds the edges closed", () => {
      const roof = piece(0, "roof", deck(HOUSE, 10));
      expect(
        check([piece(0, "body", walls(HOUSE, 0, 10, { deck: false })), roof], [HOUSE], ["I6"]),
      ).toEqual([]);
    });
  });

  describe("with a roof deck above its walls", () => {
    it("reports the open edge", () => {
      const roof = piece(0, "roof", deck(HOUSE, 10.5));
      expect(
        check([piece(0, "body", walls(HOUSE, 0, 10, { deck: false })), roof], [HOUSE], ["I6"]),
      ).toEqual([
        {
          invariant: "I6",
          kind: "roof",
          detail: "40.00 m of roof edge meets no wall, gable or crown",
        },
      ]);
    });
  });

  describe("with attributes", () => {
    it("finds a painted house complete", () => {
      expect(check([piece(0, "body", walls(HOUSE, 0, 10.5))], [HOUSE], ["I7"])).toEqual([]);
    });

    it("reports a missing colour", () => {
      const bare = walls(HOUSE, 0, 10.5);
      bare.deleteAttribute("color");
      expect(check([piece(0, "body", bare)], [HOUSE], ["I7"])).toEqual([
        { invariant: "I7", kind: "body", detail: "no color" },
      ]);
    });

    it("reports a shifted facade grid", () => {
      const shifted = walls(HOUSE, 0, 10.5, { shift: 1 });
      expect(check([piece(0, "body", shifted)], [HOUSE], ["I7"])).toEqual([
        { invariant: "I7", kind: "body", detail: "facade grid 1.00 m off the rest of the wall" },
      ]);
    });

    it("reports a texture smeared flat", () => {
      const smeared = walls(HOUSE, 0, 10.5, { row: NO_ATLAS });
      smeared.setAttribute(
        "uv",
        new Float32BufferAttribute(new Float32Array(smeared.getAttribute("uv").count * 2), 2),
      );
      expect(check([piece(0, "body", smeared)], [HOUSE], ["I7"])).toContainEqual({
        invariant: "I7",
        kind: "body",
        detail: expect.stringMatching(/^texture smeared across/),
      });
    });
  });

  describe("with slivers", () => {
    const strip = (corners: number[]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
      return painted(geometry);
    };

    it("reports a hairline triangle", () => {
      const hair = strip([0, 10, 0, 5, 10, 0, 5, 10, -0.0008]);
      expect(check([piece(0, "parapet", hair)], [HOUSE], ["I9"])).toEqual([
        { invariant: "I9", kind: "parapet", detail: "sliver 5.0 m long, 0.80 mm wide" },
      ]);
    });

    it("reports an edge longer than the footprint", () => {
      const reach = strip([0, 10, 0, 30, 10, 0, 0, 10, -2]);
      expect(check([piece(0, "coping", reach)], [HOUSE], ["I9"])).toEqual([
        { invariant: "I9", kind: "coping", detail: "edge 30.1 m across a 15.2 m footprint" },
      ]);
    });

    it("passes a thin but sound band", () => {
      const band = strip([0, 10, 0, 5, 10, 0, 5, 10, -0.05]);
      expect(check([piece(0, "coping", band)], [HOUSE], ["I9"])).toEqual([]);
    });
  });
});

describe("checkPieces on roof clutter", () => {
  const house10 = piece(0, "body", walls(HOUSE, 0, 10));
  const clutter = (kind: PieceKind, rect: Rect, high: number) =>
    piece(0, kind, painted(box(rect, 10, high)));

  describe("with boxes apart", () => {
    it("finds nothing", () => {
      const pieces = [
        house10,
        clutter("roofBox", [2, 2, 4, 4], 11),
        clutter("chimney", CHIMNEY, 11.5),
      ];
      expect(check(pieces, [HOUSE], ["I11"])).toEqual([]);
    });
  });

  describe("with a chimney on a box", () => {
    it("reports the overlap, not a burial", () => {
      const pieces = [
        house10,
        clutter("roofBox", [3, 3, 6, 6], 11),
        clutter("chimney", CHIMNEY, 11.5),
      ];
      expect(check(pieces, [HOUSE], ["I3", "I11"])).toEqual([
        { invariant: "I11", kind: "chimney", detail: "overlaps a roofBox by 1.00 m" },
      ]);
    });
  });

  describe("with a box past the roof edge", () => {
    it("reports the overhang", () => {
      const pieces = [house10, clutter("roofBox", [8, 4, 10.5, 6], 11)];
      expect(check(pieces, [HOUSE], ["I11"])).toEqual([
        { invariant: "I11", kind: "roofBox", detail: "0.50 m past the roof edge" },
      ]);
    });
  });

  describe("with a box against the parapet", () => {
    it("reports it running into the rim", () => {
      const rim = piece(0, "parapet", painted(slab(HOUSE, grown(HOUSE, -0.3), 10, 11)));
      const pieces = [house10, rim, clutter("roofBox", [9.5, 4, 9.9, 6], 12)];
      expect(check(pieces, [HOUSE], ["I11"])).toEqual([
        { invariant: "I11", kind: "roofBox", detail: "runs into its parapet" },
      ]);
    });
  });
});

describe("I15 coplanar roof pieces", () => {
  const deck = ([minX, minY, maxX, maxY]: Rect, top: number) =>
    quadGeometry([
      {
        corners: [
          at([minX, minY], top),
          at([maxX, minY], top),
          at([maxX, maxY], top),
          at([minX, maxY], top),
        ],
        uv: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        color: WALL,
        facade: PLAIN,
      },
    ])!;
  const sections = (pieces: Piece[]) =>
    checkPieces({
      pieces,
      footprints: [ring(HOUSE)],
      slices: [ring([0, 0, 5, 10]), ring([5, 0, 10, 10])],
      terrainAt: () => 0,
    }).filter(({ invariant }) => invariant === "I15");

  describe("with neighbours meeting at one height", () => {
    it("flags the shared plane", () => {
      const pieces = [
        piece(0, "parapet", deck([9, 0, 10.6, 10], 12)),
        piece(1, "parapet", deck([10, 0, 11, 10], 12)),
      ];
      expect(check(pieces, [HOUSE, NEIGHBOUR], ["I15"])).toEqual([
        expect.objectContaining({ invariant: "I15", kind: "parapet" }),
      ]);
    });
  });

  describe("with one rim 2 cm higher", () => {
    it("flags nothing", () => {
      const pieces = [
        piece(0, "parapet", deck([9, 0, 10.6, 10], 12)),
        piece(1, "parapet", deck([10, 0, 11, 10], 12.02)),
      ];
      expect(check(pieces, [HOUSE, NEIGHBOUR], ["I15"])).toEqual([]);
    });
  });

  describe("with rims side by side", () => {
    it("flags nothing", () => {
      const pieces = [
        piece(0, "parapet", deck([9, 0, 10, 10], 12)),
        piece(1, "parapet", deck([10.2, 0, 11, 10], 12)),
      ];
      expect(check(pieces, [HOUSE, NEIGHBOUR], ["I15"])).toEqual([]);
    });
  });

  describe("with sections of one building", () => {
    const sliced = (slice: number, rect: Rect): Piece => ({
      building: 0,
      slice,
      kind: "parapet",
      geometry: deck(rect, 12),
    });

    it("flags sibling slices", () => {
      expect(sections([sliced(0, [4, 0, 6, 10]), sliced(1, [5, 0, 7, 10])])).toHaveLength(1);
    });

    it("leaves one slice alone", () => {
      expect(sections([sliced(0, [4, 0, 6, 10]), sliced(0, [5, 0, 7, 10])])).toEqual([]);
    });
  });
});

describe("I16 cut windows", () => {
  const house: Piece = { ...piece(0, "body", walls(HOUSE, 0, 10)), slice: 0 };
  const front = (maxX: number): Piece =>
    piece(1, "body", painted(box([-2, -4, maxX, -0.5], 0, 12)));
  const cut = (pieces: Piece[]) =>
    check(pieces, [HOUSE, [-2, -4, 12, -0.5]], ["I16"]).map(({ detail }) => detail);

  describe("with a neighbour across part of a window", () => {
    it("flags the window", () => {
      expect(cut([house, front(1.8)])).toEqual([
        expect.stringMatching(/^window \d+ % behind a body$/),
      ]);
    });
  });

  describe("with a neighbour across the whole wall", () => {
    it("flags nothing", () => {
      expect(cut([house, front(12)])).toEqual([]);
    });
  });

  describe("without anything in front", () => {
    it("flags nothing", () => {
      expect(cut([house])).toEqual([]);
    });
  });
});
