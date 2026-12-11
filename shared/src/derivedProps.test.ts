import { describe, expect, it } from "vitest";
import type { BlockadeProp, CityData, Prop } from "./city.ts";
import { applyCityEvents } from "./cityEvents.ts";
import { BLOCKADE_CONE_SETBACK, blockadeConeProps, derivedSmashableProps } from "./derivedProps.ts";

function city(
  props: Prop[],
  footprints: CityData["buildings"] = [],
  roads: CityData["roads"] = [],
): CityData {
  return {
    id: "test",
    name: "Test",
    attribution: "",
    origin: { lat: 0, lon: 0 },
    bounds: { minX: -500, minY: -500, maxX: 500, maxY: 500 },
    roads,
    buildings: footprints,
    areas: [],
    landmarks: [],
    spawnPoints: [],
    terrain: { cellSize: 4, cols: 1, rows: 1, minX: 0, minY: 0, waterLevel: 0, heights: "" },
    props,
    perimeter: [],
    adSlots: [],
  };
}

const BLOCKADE: BlockadeProp = {
  kind: "blockade",
  position: [100, 0],
  heading: Math.PI,
  width: 15,
};
const BUMP: Prop = {
  kind: "ramp",
  style: "bump",
  position: [0, 0],
  heading: 0,
  length: 8,
  width: 7,
  height: 1.4,
};

describe("blockadeConeProps", () => {
  it("puts at least two cones on the city side of the blockade", () => {
    const cones = blockadeConeProps(BLOCKADE);
    expect(cones.length).toBeGreaterThanOrEqual(2);
    for (const cone of cones) {
      expect(cone.kind).toBe("cone");
      expect(cone.position[0]).toBeLessThanOrEqual(100 - BLOCKADE_CONE_SETBACK);
      expect(cone.heading).toBe(Math.PI);
    }
  });
});

describe("derivedSmashableProps", () => {
  it("puts a warning sign on each kerb of a speed bump", () => {
    const signs = derivedSmashableProps(city([BUMP]));
    expect(signs).toHaveLength(2);
    expect(signs[0]).toMatchObject({ kind: "bump_sign", heading: Math.PI });
    expect(signs[0]!.position[0]).toBeCloseTo(-5.2);
    expect(signs[0]!.position[1]).toBeCloseTo(4.15);
    expect(signs[1]).toMatchObject({ kind: "bump_sign", heading: 0 });
    expect(signs[1]!.position[0]).toBeCloseTo(5.2);
    expect(signs[1]!.position[1]).toBeCloseTo(-4.15);
  });

  it("drops a warning sign whose kerb spots are inside a building", () => {
    const blocker = {
      height: 10,
      base: 0,
      footprint: [
        [-7, 3],
        [-4, 3],
        [-4, 5],
        [-7, 5],
      ] as CityData["buildings"][number]["footprint"],
    };
    const signs = derivedSmashableProps(city([BUMP], [blocker]));
    expect(signs).toHaveLength(1);
    expect(signs[0]!.position[0]).toBeCloseTo(5.2);
  });

  it("ignores ramps that are not speed bumps", () => {
    const park: Prop = { ...BUMP, style: "park" };
    expect(derivedSmashableProps(city([park]))).toEqual([]);
  });

  it("places one sign on each kerb before the bump on a one-way road aligned with the bump", () => {
    const road: CityData["roads"][number] = {
      kind: "major",
      width: 7,
      bridge: false,
      oneway: true,
      points: [
        [-40, 0],
        [40, 0],
      ],
    };
    const signs = derivedSmashableProps(city([BUMP], [], [road]));
    expect(signs).toHaveLength(2);
    expect(signs[0]).toMatchObject({ kind: "bump_sign", heading: Math.PI });
    expect(signs[0]!.position[0]).toBeCloseTo(-5.2);
    expect(signs[0]!.position[1]).toBeCloseTo(4.15);
    expect(signs[1]).toMatchObject({ kind: "bump_sign", heading: Math.PI });
    expect(signs[1]!.position[0]).toBeCloseTo(-5.2);
    expect(signs[1]!.position[1]).toBeCloseTo(-4.15);
  });

  it("places both signs before the bump in the travel direction when a one-way road opposes ramp heading", () => {
    const road: CityData["roads"][number] = {
      kind: "major",
      width: 7,
      bridge: false,
      oneway: true,
      points: [
        [40, 0],
        [-40, 0],
      ],
    };
    const signs = derivedSmashableProps(city([BUMP], [], [road]));
    expect(signs).toHaveLength(2);
    expect(signs[0]).toMatchObject({ kind: "bump_sign", heading: 0 });
    expect(signs[0]!.position[0]).toBeCloseTo(5.2);
    expect(signs[0]!.position[1]).toBeCloseTo(4.15);
    expect(signs[1]).toMatchObject({ kind: "bump_sign", heading: 0 });
    expect(signs[1]!.position[0]).toBeCloseTo(5.2);
    expect(signs[1]!.position[1]).toBeCloseTo(-4.15);
  });

  it("keeps opposite left-kerb signs on a two-way road", () => {
    const road: CityData["roads"][number] = {
      kind: "major",
      width: 7,
      bridge: false,
      points: [
        [-40, 0],
        [40, 0],
      ],
    };
    const signs = derivedSmashableProps(city([BUMP], [], [road]));
    expect(signs).toHaveLength(2);
    expect(signs[0]).toMatchObject({ kind: "bump_sign", heading: Math.PI });
    expect(signs[0]!.position[0]).toBeCloseTo(-5.2);
    expect(signs[0]!.position[1]).toBeCloseTo(4.15);
    expect(signs[1]).toMatchObject({ kind: "bump_sign", heading: 0 });
    expect(signs[1]!.position[0]).toBeCloseTo(5.2);
    expect(signs[1]!.position[1]).toBeCloseTo(-4.15);
  });
});

describe("applyCityEvents", () => {
  it("appends bump signs without adding cones to permanent blockades", () => {
    const applied = applyCityEvents(city([BUMP, BLOCKADE]), []);
    expect(applied.props).toHaveLength(2 + 2);
    expect(applied.props.slice(2).map((prop) => prop.kind)).toEqual(["bump_sign", "bump_sign"]);
  });

  it("still adds cones for dynamic road-closure event blockades", () => {
    const shut = {
      kind: "protest" as const,
      street: null,
      path: [
        [-20, 0],
        [20, 0],
      ] as [number, number][],
      roadWidth: 8,
      ends: [
        {
          kind: "blockade" as const,
          position: [-20, 0] as [number, number],
          heading: Math.PI,
          width: 8,
        },
        { kind: "blockade" as const, position: [20, 0] as [number, number], heading: 0, width: 8 },
      ] as [BlockadeProp, BlockadeProp],
      obstacles: [],
    };
    const applied = applyCityEvents(city([BLOCKADE]), [shut]);
    const cones = applied.props.filter((prop) => prop.kind === "cone");
    expect(cones).toHaveLength(
      blockadeConeProps(shut.ends[0]).length + blockadeConeProps(shut.ends[1]).length,
    );
  });

  it("places dense cones and facing ROAD ENDS signs before a cantilevered bridge entrance, clear of cross streets", () => {
    const bridge: CityData["roads"][number] = {
      kind: "pedestrian",
      width: 5,
      bridge: true,
      cantilever: "end",
      points: [
        [0, 0],
        [40, 0],
      ],
    };
    const embankmentRoad: CityData["roads"][number] = {
      kind: "major",
      width: 12,
      bridge: false,
      points: [
        [-13, -50],
        [-13, 50],
      ],
    };
    const props = derivedSmashableProps(city([], [], [bridge, embankmentRoad]));
    const cones = props.filter((p) => p.kind === "cone");
    const signs = props.filter((p) => p.kind === "road_end_sign");
    expect(cones).toHaveLength(11);
    expect(signs).toHaveLength(2);
    for (const sign of signs) {
      expect(sign.heading).toBeCloseTo(Math.PI, 4);
      expect(sign.position[0]).toBeGreaterThan(-6.2);
    }
    for (const cone of cones) {
      expect(cone.position[0]).toBeLessThan(0);
      expect(cone.position[0]).toBeGreaterThan(-6.2);
    }
  });
});
