import { describe, expect, it } from "vitest";
import type { Building, Road, Vec2 } from "@taxiworld/shared";
import { facadeStyle } from "../facades.ts";
import { RoadIndex, buildEnvelope } from "./envelope.ts";
import { EXPOSED, FLUSH, clearOf, exposeCity, type Stretch } from "./exposure.ts";
import { landmarkSolids, outskirtSolids, sliceSolids, solidGrid } from "./solids.ts";

type HeightAt = (x: number, y: number) => number;

const flat: HeightAt = () => 0;

function square(x: number, y: number, size: number): Vec2[] {
  return [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
}

function expose(
  buildings: Building[],
  {
    heightAt = flat,
    roads = [],
    models = new Set<number>(),
  }: { heightAt?: HeightAt; roads?: Road[]; models?: ReadonlySet<number> } = {},
) {
  const env = buildEnvelope({
    buildings,
    roads: new RoadIndex(roads),
    heightAt,
    hidden: models,
  });
  const solids = solidGrid([...sliceSolids(env), ...landmarkSolids(buildings, models)]);
  const exposure = exposeCity(env, solids);
  const edge = (building: number, i: number): Stretch[] => {
    const slice = env.slices.find((candidate) => candidate.building === building)!;
    return exposure.get(slice.id)![i]!.stretches;
  };
  return { env, exposure, edge };
}

const top = (env: ReturnType<typeof expose>["env"], building: number) => env.tops.get(building)!;

describe("exposeCity", () => {
  describe("with a neighbour's face 0.6 m in front", () => {
    const screens = (x: number) => {
      const { env, exposure } = expose([
        { height: 20, base: 0, footprint: square(0, 0, 10) },
        { height: 7, base: 0, footprint: square(x, 2, 4) },
      ]);
      return exposure.get(env.slices.find(({ building }) => building === 0)!.id)![1]!.screens;
    };

    it("screens the span it fronts", () => {
      const face = screens(10.6)!.find(({ to, from }) => to - from > 0.1)!;
      expect(face.from).toBeCloseTo(0.2);
      expect(face.to).toBeCloseTo(0.6);
      expect(face.top).toBeGreaterThanOrEqual(7);
    });

    it("ignores one more than 1 m away", () => {
      expect(screens(11.2)).toEqual([]);
    });
  });

  describe("with a lower party neighbour across a 0.2 m gap", () => {
    const { env, edge } = expose([
      { height: 20, base: 0, footprint: square(0, 0, 10), party: [1] },
      { height: 7, base: 0, footprint: square(10.2, 0, 10), party: [3] },
    ]);
    const stretches = edge(0, 1);

    it("covers the whole wall with the neighbour", () => {
      expect(stretches[0]!.from).toBe(0);
      expect(stretches.at(-1)!.to).toBe(1);
      for (const { contact } of stretches)
        expect(contact).toEqual({ kind: "solid", slice: 1, sibling: false });
    });

    it("hides the wall up to the neighbour's roof", () => {
      const neighbour = env.slices[1]!;
      for (const { hiddenTo } of stretches) {
        expect(hiddenTo).toBeGreaterThanOrEqual(neighbour.wallTop);
        expect(hiddenTo).toBeLessThanOrEqual(neighbour.roof.crest);
        expect(hiddenTo).toBeLessThan(top(env, 0) - EXPOSED);
      }
    });

    it("measures the gap to its wall", () => {
      for (const { clearance } of stretches) expect(clearance).toBeCloseTo(0.2);
    });
  });

  describe("with a pitched neighbour's gable beside it", () => {
    const y = Array.from({ length: 400 }, (_, k) => k * 17).find(
      (y0) =>
        facadeStyle({ height: 7, base: 0, footprint: square(10.2, y0, 10) }).roofShape ===
        "pitched",
    )!;
    const { env, edge } = expose([
      { height: 20, base: 0, footprint: square(0, y, 10), party: [1] },
      { height: 7, base: 0, footprint: square(10.2, y, 10), party: [3] },
    ]);
    const stretches = edge(0, 1);
    const at = (t: number) => stretches.find(({ from, to }) => t >= from && t <= to)!.hiddenTo;

    it("follows the rake along the wall", () => {
      expect(stretches.length).toBeGreaterThan(2);
      expect(at(0.5)).toBeCloseTo(env.slices[1]!.roof.crest, 1);
      expect(at(0.02)).toBeLessThan(at(0.5) - 1);
    });
  });

  describe("with a party edge and nothing beside it", () => {
    it("leaves the wall open", () => {
      const { edge } = expose([{ height: 20, base: 0, footprint: square(0, 0, 10), party: [1] }]);
      expect(edge(0, 1)).toEqual([
        { from: 0, to: 1, contact: { kind: "nothing" }, hiddenTo: -Infinity, clearance: Infinity },
      ]);
    });
  });

  describe("with a wall 0.6 m in front", () => {
    it("measures the gap to it", () => {
      const { edge } = expose([
        { height: 20, base: 0, footprint: square(0, 0, 10) },
        { height: 20, base: 0, footprint: square(10.6, 0, 10) },
      ]);
      const [stretch] = edge(0, 1);
      expect(stretch!.contact).toEqual({ kind: "nothing" });
      expect(stretch!.clearance).toBeLessThanOrEqual(1);
    });
  });

  describe("with a street in front", () => {
    it("faces the street", () => {
      const road: Road = {
        kind: "minor",
        width: 8,
        bridge: false,
        points: [
          [-30, -5],
          [40, -5],
        ],
      };
      const { edge } = expose([{ height: 20, base: 0, footprint: square(0, 0, 10) }], {
        roads: [road],
      });
      expect(edge(0, 0).map((stretch) => stretch.contact)).toEqual([{ kind: "street" }]);
    });
  });

  describe("with a taller neighbour", () => {
    it("hides the whole wall", () => {
      const { env, edge } = expose([
        { height: 7, base: 0, footprint: square(0, 0, 10), party: [1] },
        { height: 30, base: 0, footprint: square(10.2, 0, 10), party: [3] },
      ]);
      expect(edge(0, 1)[0]!.hiddenTo).toBeGreaterThanOrEqual(top(env, 0));
    });
  });

  describe("with a neighbour along 70 % of the wall", () => {
    const { edge } = expose([
      {
        height: 20,
        base: 0,
        footprint: [
          [0, 0],
          [10, 0],
          [10, 20],
          [0, 20],
        ],
      },
      {
        height: 12,
        base: 0,
        footprint: [
          [10.2, 0],
          [20, 0],
          [20, 14],
          [10.2, 14],
        ],
      },
    ]);

    it("splits the wall where the neighbour ends", () => {
      const [covered, open] = edge(0, 1);
      expect(edge(0, 1)).toHaveLength(2);
      expect(covered!.contact.kind).toBe("solid");
      expect(covered!.to).toBeCloseTo(0.7);
      expect(open).toMatchObject({ to: 1, contact: { kind: "nothing" }, hiddenTo: -Infinity });
    });
  });

  describe("with a neighbour touching a corner", () => {
    it("marks a corner contact", () => {
      const { edge } = expose([
        { height: 20, base: 0, footprint: square(0, 0, 10) },
        { height: 12, base: 0, footprint: square(10.2, -9.6, 10) },
      ]);
      const [corner, open] = edge(0, 1);
      expect(corner!.contact.kind).toBe("corner");
      expect(corner!.to * 10).toBeLessThan(1);
      expect(open!.contact.kind).toBe("nothing");
    });
  });

  describe("with an unmarked neighbour flush against the wall", () => {
    it("finds it with no gap", () => {
      const { edge } = expose([
        { height: 20, base: 0, footprint: square(0, 0, 10) },
        { height: 6, base: 0, footprint: square(10, 0, 10) },
      ]);
      const [stretch] = edge(0, 1);
      expect(stretch!.contact.kind).toBe("solid");
      expect(stretch!.clearance).toBeLessThan(FLUSH);
    });
  });

  describe("with a landmark model beside it", () => {
    const { env, edge } = expose(
      [
        { height: 20, base: 0, footprint: square(0, 0, 10) },
        { height: 96, base: 0, footprint: square(10.2, 0, 10) },
      ],
      { models: new Set([1]) },
    );
    const [stretch] = edge(0, 1);

    it("treats the model as a neighbour", () => {
      expect(env.slices).toHaveLength(1);
      expect(stretch!.contact).toEqual({ kind: "solid", slice: undefined, sibling: false });
      expect(stretch!.hiddenTo).toBe(96);
    });
  });

  describe("with an equal flush neighbour", () => {
    it("hides the wall to its top", () => {
      const own = { height: 20, base: 0, footprint: square(0, 0, 10) };
      const first = expose([own]);
      const wallTop = top(first.env, 0);
      const { edge } = expose([own, { height: wallTop, base: 0, footprint: square(10, 0, 10) }], {
        models: new Set([1]),
      });
      const [stretch] = edge(0, 1);
      expect(stretch!.hiddenTo).toBe(wallTop);
      expect(stretch!.clearance).toBe(0);
    });
  });

  describe("with a terrace on a hill", () => {
    it("meets its sibling slice across the cut", () => {
      const footprint: Vec2[] = [
        [0, 10],
        [40, 10],
        [40, 22],
        [0, 22],
      ];
      const road: Road = {
        kind: "minor",
        width: 8,
        bridge: false,
        points: [
          [-30, 5],
          [70, 5],
        ],
      };
      const { env, exposure } = expose([{ height: 15, base: 0, footprint }], {
        heightAt: (x) => x * 0.1,
        roads: [road],
      });
      const downhill = env.slices.find((slice) => slice.ring.some(([x]) => x < 1))!;
      const cut = downhill.edges.findIndex((edge) => edge.kind === "cut");
      const [stretch] = exposure.get(downhill.id)![cut]!.stretches;
      expect(stretch!.contact).toMatchObject({ kind: "solid", sibling: true });
      expect(stretch!.clearance).toBe(0);
      expect(stretch!.hiddenTo).toBeGreaterThan(downhill.wallTop);
    });
  });

  describe("with an outskirt block beside it", () => {
    it("treats the block as a neighbour", () => {
      const buildings = [{ height: 20, base: 0, footprint: square(0, 0, 10) }];
      const env = buildEnvelope({ buildings, roads: new RoadIndex([]), heightAt: flat });
      const block = {
        rect: { minX: 10.2, minY: -5, maxX: 30, maxY: 15 },
        height: 40,
        park: false,
        outside: 0,
        party: [],
      };
      const solids = solidGrid([...sliceSolids(env), ...outskirtSolids([block], flat)]);
      const [stretch] = exposeCity(env, solids).get(0)![1]!.stretches;
      expect(stretch!.contact).toEqual({ kind: "solid", slice: undefined, sibling: false });
      expect(stretch!.hiddenTo).toBeGreaterThan(top(env, 0));
    });
  });
});

describe("clearOf", () => {
  const stretch = (
    from: number,
    to: number,
    kind: "solid" | "corner",
    hiddenTo: number,
  ): Stretch => ({
    from,
    to,
    contact: { kind, sibling: false },
    hiddenTo,
    clearance: 0.2,
  });
  const clear = (stretches: Stretch[]) => clearOf([[[0, 1]]], [{ length: 10, stretches }], [], 10);

  describe("with a neighbour reaching the line", () => {
    it("cuts its stretch out", () => {
      expect(clear([stretch(0.2, 0.5, "solid", 10.3)])).toEqual([
        [
          [0, 0.2],
          [0.5, 1],
        ],
      ]);
    });
  });

  describe("with a neighbour below the line", () => {
    it("keeps the whole span", () => {
      expect(clear([stretch(0.2, 0.5, "solid", 9.9)])).toEqual([[[0, 1]]]);
    });
  });

  describe("with a corner touch", () => {
    it("keeps the whole span", () => {
      expect(clear([stretch(0, 0.02, "corner", 30)])).toEqual([[[0, 1]]]);
    });
  });
});
