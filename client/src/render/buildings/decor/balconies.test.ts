import { describe, expect, it } from "vitest";
import type { Building, Road, Vec2 } from "@taxiworld/shared";
import { distanceToSegment } from "../../cityMath.ts";
import { buildCityGeometry } from "../../cityGeometry.ts";
import { CITY_QUALITY } from "../../cityQuality.ts";
import { ATLAS_ROWS, STUCCO_STACK, facadeStyle, type FacadeStyle } from "../../facades.ts";
import { BALCONY_PIECES, type TrimPlacement } from "./streetTrims.ts";
import { BUILDS, balconyPlacements, type Balcony, type BalconyType } from "./balconies.ts";

const WALL: Vec2[] = [
  [0, 0],
  [32, 0],
  [32, 10],
  [0, 10],
];
const STYLE = { trim: "#F6EBD2", wall: "#C8553D" };
const OUTWARD: Vec2 = [0, -1];

const balcony = (type: BalconyType, overrides: Partial<Balcony> = {}): Balcony => ({
  kind: "balcony",
  type,
  edge: 0,
  from: 4 / 32,
  to: 6.4 / 32,
  low: 3,
  high: 5.5,
  deck: 4.3,
  depth: type === "balconette" ? 0.6 : 1.2,
  corbels: BUILDS[type].corbel ? [4.15 / 32, 5.2 / 32, 6.25 / 32] : [],
  ...overrides,
});

const placed = (type: BalconyType, overrides?: Partial<Balcony>) =>
  balconyPlacements(WALL, STYLE, [balcony(type, overrides)]);

const of = (placements: readonly TrimPlacement[], piece: TrimPlacement["piece"]) =>
  placements.filter((placement) => placement.piece === piece);

const facing = ({ yaw }: TrimPlacement): Vec2 => [Math.cos(yaw), Math.sin(yaw)];

const TYPES: readonly BalconyType[] = ["balcony", "balconette", "slab"];

describe("balconyPlacements", () => {
  describe.each(TYPES)("with a %s", (type) => {
    const placements = placed(type);
    const { slab, rail, corbel } = BUILDS[type];
    const [laid] = of(placements, "balcony_slab");

    it("maps every instance to a piece", () => {
      const expected = ["balcony_slab", rail!.piece, ...(corbel ? ["balcony_corbel"] : [])];
      for (const { piece } of placements) expect(BALCONY_PIECES).toContain(piece);
      expect(new Set(placements.map(({ piece }) => piece))).toEqual(new Set(expected));
    });

    it("lays one slab on the wall", () => {
      expect(of(placements, "balcony_slab")).toHaveLength(1);
      expect(distanceToSegment(laid!.x, laid!.y, WALL[0]!, WALL[1]!)).toBeCloseTo(0);
      expect(laid!.x).toBeCloseTo(5.2);
    });

    it("tops the slab at the deck", () => {
      expect(laid!.h).toBe(4.3);
      expect(laid!.scale[1] * 0.18).toBeCloseTo(slab);
    });

    it("turns the slab out of the wall", () => {
      const [x, y] = facing(laid!);
      expect(x).toBeCloseTo(OUTWARD[0]);
      expect(y).toBeCloseTo(OUTWARD[1]);
      expect(laid!.scale[0]).toBeCloseTo(balcony(type).depth);
      expect(laid!.scale[2]).toBeCloseTo(2.4);
    });

    it("stands the rail on the deck", () => {
      for (const { h } of of(placements, rail!.piece)) expect(h).toBe(4.3);
    });

    it("keeps the rail on the slab", () => {
      const { depth } = balcony(type);
      for (const { x, y } of of(placements, rail!.piece)) {
        expect(-y).toBeGreaterThan(0);
        expect(-y).toBeLessThanOrEqual(depth);
        expect(x).toBeGreaterThan(4);
        expect(x).toBeLessThan(6.4);
      }
    });

    it("closes the front and both ends", () => {
      const sides = of(placements, rail!.piece).map((placement) => facing(placement));
      for (const [nx, ny] of [OUTWARD, [-1, 0], [1, 0]] as Vec2[])
        expect(sides.some(([x, y]) => Math.abs(x - nx) + Math.abs(y - ny) < 1e-6)).toBe(true);
    });

    it("repeats the rail at its own size", () => {
      for (const { scale } of of(placements, rail!.piece)) {
        expect(scale[0]).toBe(1);
        expect(scale[1]).toBe(1);
        expect(Math.abs(scale[2] - 1)).toBeLessThanOrEqual(0.34);
      }
    });
  });

  describe("with corbels", () => {
    it("hangs them under the slab", () => {
      const corbels = of(placed("balcony"), "balcony_corbel");
      expect(corbels).toHaveLength(3);
      for (const { h, x, y } of corbels) {
        expect(h).toBeCloseTo(4.3 - BUILDS.balcony.slab);
        expect(y).toBeCloseTo(0);
        expect(x).toBeGreaterThan(4);
        expect(x).toBeLessThan(6.4);
      }
    });

    it("shrinks them under a balconette", () => {
      for (const { scale } of of(placed("balconette"), "balcony_corbel"))
        expect(scale[1]).toBeLessThan(1);
    });
  });

  it("tints stone with the trim", () => {
    for (const { color } of of(placed("balcony"), "balcony_slab")) expect(color).toBe(0xf6ebd2);
    for (const { color } of of(placed("slab"), "balcony_parapet")) expect(color).toBe(0xc8553d);
  });

  it("leaves the iron its own colour", () => {
    for (const { color } of of(placed("balcony"), "balcony_rail")) expect(color).toBe(0xffffff);
  });
});

describe.each([
  ["mansion block", 21, (s: FacadeStyle) => s.windows === ATLAS_ROWS.mansion, 0.85, 0.8],
  ["stucco stack", 15, (s: FacadeStyle) => s.windows === STUCCO_STACK, 0.75, 0.45],
  ["office tower", 45, (s: FacadeStyle) => s.kind === "office", 0.85, 0.8],
] as const)("balconies on a drawn %s", (_, height, wanted, sill, shallowest) => {
  const footprint = (offset: number): Vec2[] => [
    [offset, 10],
    [offset + 40, 10],
    [offset + 40, 22],
    [offset, 22],
  ];
  const flat = {
    surfaceHeight: () => 0,
    terrainHeight: () => 0,
    deckHeight: () => 0,
    waterLevel: () => 0,
  };
  const street = (offset: number, pavement: number): Road => ({
    kind: "minor",
    width: 8,
    bridge: false,
    points: [
      [offset - 20, 6 - pavement],
      [offset + 60, 6 - pavement],
    ],
  });
  const offset = Array.from({ length: 400 }, (_, k) => k * 61).find((x) =>
    wanted(facadeStyle({ height, base: 0, footprint: footprint(x) })),
  )!;
  const building: Building = { height, base: 0, footprint: footprint(offset) };
  const balconiesOf = (profile: keyof typeof CITY_QUALITY, pavement = 2) =>
    buildCityGeometry(
      { buildings: [building], roads: [street(offset, pavement)], areas: [] },
      flat,
      { detail: CITY_QUALITY[profile].detail },
    ).trims.filter(({ piece }) => (BALCONY_PIECES as readonly string[]).includes(piece));
  const desktop = balconiesOf("desktop");
  const slabs = of(desktop, "balcony_slab");

  it("draws balconies", () => {
    expect(slabs.length).toBeGreaterThan(0);
  });

  it("hangs every slab on its own wall", () => {
    const ring = building.footprint;
    for (const { x, y } of slabs) {
      const reach = Math.min(
        ...ring.map((a, i) => distanceToSegment(x, y, a, ring[(i + 1) % ring.length]!)),
      );
      expect(reach).toBeCloseTo(0);
    }
  });

  it("stacks slabs a storey apart", () => {
    const lowest = Math.min(...slabs.map(({ h }) => h));
    expect(lowest - sill).toBeGreaterThanOrEqual(3.5);
    for (const { h } of slabs) {
      const rest = (h - lowest) % 3.5;
      expect(Math.min(rest, 3.5 - rest)).toBeCloseTo(0);
    }
  });

  it("stays under the roof", () => {
    for (const { h } of desktop) expect(h).toBeLessThan(height);
  });

  it("leaves a metre to the carriageway", () => {
    for (const pavement of [1.5, 1.9, 2.2, 3]) {
      const kerb = 10 - pavement;
      for (const slab of of(balconiesOf("desktop", pavement), "balcony_slab"))
        expect(slab.y + facing(slab)[1] * slab.scale[0] - kerb).toBeGreaterThanOrEqual(1 - 1e-6);
    }
  });

  describe("with a pavement under a metre wider than any", () => {
    it("draws none", () => {
      const front = of(balconiesOf("desktop", shallowest + 0.95), "balcony_slab").filter(
        ({ y }) => Math.abs(y - 10) < 1e-6,
      );
      expect(front).toEqual([]);
    });
  });

  describe("with the low profile", () => {
    it("draws none", () => {
      expect(balconiesOf("low")).toEqual([]);
    });
  });
});
