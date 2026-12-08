import { describe, expect, it } from "vitest";
import type { Building, Road, Vec2 } from "@taxiworld/shared";
import { GOTHIC_STOREY_METRES } from "../facadeAtlas.ts";
import { facadeStyle, type FacadeKind } from "../facades.ts";
import type { Restyle } from "../landmarks.ts";
import {
  MAX_PLINTH,
  MIN_BUILDING_HEIGHT,
  PARAPET_DROP,
  PARAPET_RISE,
  PLINTH_MIN,
  PLINTH_SINK,
  ROOF_EDGE_RISE,
  RoadIndex,
  STEP_RISE,
  buildEnvelope,
  type SliceEnvelope,
} from "./envelope.ts";
import { gridTop } from "./storeys.ts";

type HeightAt = (x: number, y: number) => number;

const flat: HeightAt = () => 0;
const slope: HeightAt = (x) => x * 0.1;

function square(x: number, y: number, size: number): Vec2[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

function street(y: number): Road {
  return {
    kind: "minor",
    width: 8,
    bridge: false,
    points: [
      [-30, y],
      [400, y],
    ],
  };
}

function envelope(
  buildings: Building[],
  heightAt: HeightAt,
  {
    roads = [],
    restyled,
    ceilings,
  }: {
    roads?: Road[];
    restyled?: ReadonlyMap<number, Restyle>;
    ceilings?: ReadonlyMap<number, number>;
  } = {},
) {
  return buildEnvelope({ buildings, roads: new RoadIndex(roads), heightAt, restyled, ceilings });
}

function slices(building: Building, heightAt: HeightAt, roads: Road[] = []): SliceEnvelope[] {
  return envelope([building], heightAt, { roads }).slices;
}

function styled(kind: FacadeKind, height: number, ring: (i: number) => Vec2[]): Vec2[] {
  for (let i = 0; i < 4000; i++) {
    const footprint = ring(i);
    if (facadeStyle({ height, base: 0, footprint }).kind === kind) return footprint;
  }
  throw new Error(`no ${kind} footprint`);
}

function wholeStoreys(slice: SliceEnvelope): boolean {
  return Math.abs(slice.start + gridTop(slice.grid) + slice.attic - slice.wallTop) < 1e-6;
}

describe("street frontage", () => {
  it("keeps the same side around a bend", () => {
    const roads = new RoadIndex([
      {
        kind: "minor",
        width: 8,
        bridge: false,
        points: [
          [-60, 0],
          [0, 0],
        ],
      },
      {
        kind: "service",
        width: 8,
        bridge: false,
        points: [
          [60, 60],
          [0, 0],
        ],
      },
    ]);
    const before = roads.frontage([-40, 5], [-30, 5]);
    const after = roads.frontage([29, 36], [39, 46]);
    const opposite = roads.frontage([40, 33], [30, 23]);
    expect(before).toBeDefined();
    expect(after).toBe(before);
    expect(opposite).toBeDefined();
    expect(opposite).not.toBe(before);
  });
});

describe("buildEnvelope", () => {
  describe("with a building on a slope", () => {
    const [slice] = slices({ height: 10, base: 0, footprint: square(0, 0, 20) }, slope);

    it("sinks its foot below the ground", () => {
      expect(slice!.foot).toBeCloseTo(-PLINTH_SINK);
    });

    it("starts the facade at the top ground", () => {
      expect(slice!.start).toBeCloseTo(2 + PLINTH_MIN);
      expect(slice!.grid.origin).toBe(slice!.start);
    });

    it("snaps its wall top to whole storeys", () => {
      expect(wholeStoreys(slice!)).toBe(true);
      expect(Math.abs(slice!.wallTop - slice!.attic - 10)).toBeLessThanOrEqual(
        slice!.grid.storey / 2,
      );
    });

    it("samples the ground under every edge", () => {
      expect(slice!.edges.map(({ low, high }) => [low, high])).toEqual([
        [0, 2],
        [2, 2],
        [0, 2],
        [0, 0],
      ]);
    });
  });

  describe("with a dip between the corners", () => {
    it("reaches its foot into the dip", () => {
      const dip: HeightAt = (x) => -2 * Math.sin((x / 20) * Math.PI);
      const [slice] = slices({ height: 10, base: 0, footprint: square(0, 0, 20) }, dip);
      expect(slice!.foot).toBeCloseTo(-2 - PLINTH_SINK);
    });
  });

  describe("with a floating base", () => {
    it("reaches its foot to the ground", () => {
      const [slice] = slices({ height: 10, base: 7.5, footprint: square(0, 0, 4) }, flat);
      expect(slice!.foot).toBeCloseTo(-PLINTH_SINK);
    });
  });

  describe("with the street on the low side", () => {
    it("starts the facade at the street", () => {
      const rising: HeightAt = (_x, y) => y * 0.2;
      const building = { height: 20, base: 0, footprint: square(0, 10, 20) };
      const [slice] = slices(building, rising, [street(5)]);
      expect(slice!.start).toBeCloseTo(2 + PLINTH_MIN);
      expect(slice!.edges.map((edge) => edge.street)).toEqual([true, false, false, false]);
    });
  });

  describe("with a long terrace on a hill", () => {
    const footprint: Vec2[] = [
      [0, 10],
      [40, 10],
      [40, 22],
      [0, 22],
    ];
    const terrace = slices({ height: 15, base: 0, footprint }, slope, [street(5)]);
    const downhill = terrace.find((slice) => slice.ring.some(([x]) => x < 1))!;
    const uphill = terrace.find((slice) => slice.ring.some(([x]) => x > 39))!;

    it("steps the facade down the hill", () => {
      expect(terrace.length).toBeGreaterThan(1);
      expect(downhill.start).toBeLessThan(uphill.start);
    });

    it("keeps the uphill facade in place", () => {
      expect(uphill.start).toBeCloseTo(4 + PLINTH_MIN);
    });

    it("steps by at least a rise", () => {
      const starts = terrace.map((slice) => slice.start).sort((p, q) => p - q);
      for (let k = 1; k < starts.length; k++)
        expect(starts[k]! - starts[k - 1]!).toBeGreaterThanOrEqual(STEP_RISE - 1e-6);
    });

    it("steps the wall top down with it", () => {
      expect(downhill.wallTop).toBeLessThan(uphill.wallTop);
    });

    it("gives every slice one body height", () => {
      const bodies = terrace.map((slice) => slice.wallTop - slice.start);
      for (const body of bodies) expect(body).toBeCloseTo(bodies[0]!);
    });

    it("ends every slice on a storey line", () => {
      for (const slice of terrace) expect(wholeStoreys(slice)).toBe(true);
    });

    it("marks the cuts between slices", () => {
      expect(downhill.edges.some((edge) => edge.kind === "cut" && edge.source === -1)).toBe(true);
    });

    describe("on a gentle hill", () => {
      it("keeps every street plinth low", () => {
        const gentle = slices({ height: 15, base: 0, footprint }, (x) => x * 0.05, [street(5)]);
        expect(gentle.length).toBeGreaterThan(1);
        for (const slice of gentle) {
          const front = slice.edges.find((edge) => edge.street)!;
          expect(slice.start - front.low).toBeLessThanOrEqual(MAX_PLINTH + 1e-6);
          expect(slice.start - front.high).toBeGreaterThanOrEqual(PLINTH_MIN - 1e-6);
        }
      });
    });

    describe("on flat ground", () => {
      it("keeps one slice", () => {
        expect(slices({ height: 15, base: 0, footprint }, flat, [street(5)])).toHaveLength(1);
      });
    });

    describe("with a civic style", () => {
      it("steps it too", () => {
        const civic = styled("civic", 15, (i) => footprint.map(([x, y]): Vec2 => [x, y + i * 13]));
        const road = street(civic[0]![1] - 5);
        expect(slices({ height: 15, base: 0, footprint: civic }, slope, [road]).length).toBe(
          terrace.length,
        );
      });
    });

    describe("with a landmark", () => {
      it("keeps one slice", () => {
        const restyled = new Map([
          [0, { facade: "civic" as const, height: 15, pinnacles: false, turrets: false }],
        ]);
        expect(
          envelope([{ height: 15, base: 0, footprint }], slope, { roads: [street(5)], restyled })
            .slices,
        ).toHaveLength(1);
      });
    });
  });

  describe("with ground above the roof", () => {
    it("keeps the minimum height", () => {
      const steep: HeightAt = (x) => x * 0.5;
      const [slice] = slices({ height: 3, base: 0, footprint: square(0, 0, 10) }, steep);
      expect(slice!.wallTop - slice!.start).toBeGreaterThanOrEqual(MIN_BUILDING_HEIGHT);
      expect(wholeStoreys(slice!)).toBe(true);
    });
  });

  describe("with degenerate buildings", () => {
    it("skips footprints under 3 points", () => {
      const env = envelope([{ height: 5, base: 0, footprint: square(0, 0, 4).slice(0, 2) }], flat);
      expect(env.slices).toEqual([]);
      expect(env.tops.size).toBe(0);
    });

    it("raises very low buildings", () => {
      const [slice] = slices({ height: 0, base: 0, footprint: square(0, 0, 4) }, flat);
      expect(slice!.wallTop - slice!.start).toBeGreaterThanOrEqual(MIN_BUILDING_HEIGHT);
      expect(wholeStoreys(slice!)).toBe(true);
    });
  });

  describe("with a corniced style", () => {
    const footprint = styled("brick", 12, (i) => square(i * 23, 0, 10));
    const [slice] = slices({ height: 12, base: 0, footprint }, flat);

    it("adds the attic above the top row", () => {
      expect(slice!.attic).toBe(PARAPET_DROP);
      expect(wholeStoreys(slice!)).toBe(true);
    });

    it("lifts the eaves over the parapet", () => {
      expect(slice!.roof.eaves).toBeCloseTo(slice!.wallTop + PARAPET_RISE);
    });
  });

  describe("with a glass tower", () => {
    const footprint = styled("glass", 50, (i) => square(i * 23, 0, 10));
    const [slice] = slices({ height: 50, base: 0, footprint }, flat);

    it("ends the wall on a storey line", () => {
      expect(slice!.attic).toBe(0);
      expect(slice!.roof.eaves).toBe(slice!.wallTop);
    });

    it("keeps a flat deck at the wall top", () => {
      const [x, y] = footprint[0]!;
      expect(slice!.roof.shape).toBe("flat");
      expect(slice!.roof.crest).toBe(slice!.wallTop);
      expect(slice!.roof.heightAt(x + 5, y + 5)).toBe(slice!.wallTop);
      expect(slice!.roof.heightAt(x - 5, y)).toBeUndefined();
    });
  });

  describe("with a pitched roof", () => {
    const footprint = Array.from({ length: 200 }, (_, i) => square(i * 23, 7, 8)).find(
      (ring) => facadeStyle({ height: 12, base: 0, footprint: ring }).roofShape === "pitched",
    )!;
    const [slice] = slices({ height: 12, base: 0, footprint }, flat);
    const [x, y] = footprint[0]!;

    it("rises from the eaves to the crest", () => {
      const { roof } = slice!;
      expect(roof.shape).toBe("pitched");
      expect(roof.crest).toBeCloseTo(roof.eaves + roof.rise);
      expect(roof.heightAt(x + 4, y + 4)).toBeCloseTo(roof.crest);
      expect(roof.heightAt(x + 1e-3, y + 4)).toBeCloseTo(roof.eaves, 2);
    });
  });

  describe("with landmark restyles", () => {
    const buildings = [
      { height: 12, base: 0, footprint: square(0, 0, 10) },
      { height: 12, base: 0, footprint: square(40, 0, 10) },
    ];

    it("drops hidden footprints", () => {
      const env = buildEnvelope({
        buildings,
        roads: new RoadIndex([]),
        heightAt: slope,
        hidden: new Set([0, 1]),
      });
      expect(env.slices).toEqual([]);
    });

    it("keeps a landmark's roof height", () => {
      const restyled = new Map([
        [0, { facade: "gothic" as const, height: 32, pinnacles: false, turrets: false }],
      ]);
      const env = envelope(buildings, slope, { restyled });
      const [slice] = env.slices;
      expect(slice!.owner).toBe("landmark");
      expect(slice!.wallTop).toBeCloseTo(32);
      expect(env.tops.get(0)).toBeCloseTo(32);
      expect(slice!.grid.storey).toBe(GOTHIC_STOREY_METRES);
      expect(wholeStoreys(slice!)).toBe(true);
    });
  });

  describe("under a bridge deck", () => {
    const footprint = styled("brick", 20, (i) => square(i * 23, 0, 10));
    const under = (ceiling: number) =>
      envelope([{ height: 20, base: 0, footprint }], flat, { ceilings: new Map([[0, ceiling]]) })
        .slices;

    it("drops a building with no room", () => {
      expect(under(PLINTH_MIN + 0.4)).toEqual([]);
    });

    describe("with a storey of room or more", () => {
      const [slice] = under(12);

      it("keeps the roof edge under the soffit", () => {
        expect(slice!.wallTop).toBeLessThanOrEqual(12 - ROOF_EDGE_RISE);
        expect(slice!.undercroft).toEqual({ low: false });
      });

      it("flattens the roof and drops the attic", () => {
        expect(slice!.roof.shape).toBe("flat");
        expect(slice!.attic).toBe(0);
        expect(wholeStoreys(slice!)).toBe(true);
      });
    });

    describe("with less than a storey of room", () => {
      it("fills up to the soffit", () => {
        const [slice] = under(3);
        expect(slice!.wallTop).toBeCloseTo(3);
        expect(slice!.undercroft).toEqual({ low: true });
      });
    });
  });
});
