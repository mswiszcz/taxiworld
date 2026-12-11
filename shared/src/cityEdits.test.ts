import { describe, expect, it } from "vitest";
import type { CityData, Prop, Road } from "./city.ts";
import {
  applyCityEdits,
  cityEditsSchema,
  emptyCityEdits,
  isStreetPropExcluded,
  resolveParcelSpots,
  type CityEdits,
} from "./cityEdits.ts";
import { applyDistrict, districtVisualCity } from "./districts.ts";

const BASE_RAMP: Prop = {
  kind: "ramp",
  style: "plaza",
  position: [10, 20],
  heading: 0,
  length: 10,
  width: 6,
  height: 2.4,
};

const BASE_BRIDGE: Road = {
  kind: "major",
  width: 10,
  bridge: true,
  name: "Old Bridge",
  points: [
    [-40, 0],
    [40, 0],
  ],
};

function makeCity(): CityData {
  return {
    id: "london",
    name: "London",
    attribution: "OSM",
    origin: { lat: 51.505, lon: -0.126 },
    bounds: { minX: -1000, minY: -1000, maxX: 1000, maxY: 1000 },
    roads: [
      {
        kind: "major",
        width: 10,
        bridge: false,
        name: "Main St",
        points: [
          [-200, 0],
          [200, 0],
        ],
      },
      BASE_BRIDGE,
    ],
    buildings: [],
    areas: [],
    landmarks: [{ id: "big-ben", name: "Big Ben", position: [0, -500] }],
    spawnPoints: [
      [0, 0],
      [50, 0],
      [600, 600],
    ],
    terrain: { cellSize: 10, cols: 2, rows: 2, minX: -10, minY: -10, waterLevel: 0, heights: "" },
    props: [BASE_RAMP],
    perimeter: [],
    adSlots: [],
  };
}

describe("cityEditsSchema", () => {
  it("accepts a valid edits payload", () => {
    const edits = emptyCityEdits();
    edits.addProps.push({
      editorId: "ramp-1",
      kind: "ramp",
      style: "park",
      position: [12, 24],
      heading: 1.57,
      length: 10,
      width: 6.8,
      height: 2.4,
    });
    edits.addBridges.push({
      editorId: "bridge-1",
      name: "New Span",
      kind: "minor",
      width: 6,
      points: [
        [0, 0],
        [50, 0],
      ],
    });
    expect(cityEditsSchema.safeParse(edits).success).toBe(true);
  });

  it("rejects bridges with fewer than 2 points and non-positive radii", () => {
    const shortBridge = emptyCityEdits();
    shortBridge.addBridges.push({
      editorId: "b1",
      kind: "minor",
      width: 6,
      points: [[0, 0]],
    });
    expect(cityEditsSchema.safeParse(shortBridge).success).toBe(false);

    const badRadius = emptyCityEdits();
    badRadius.streetProps.exclude.push({
      editorId: "ex1",
      position: [0, 0],
      radius: 0,
    });
    expect(cityEditsSchema.safeParse(badRadius).success).toBe(false);
  });
});

describe("applyCityEdits", () => {
  it("is strictly idempotent and adds/excludes props and bridges cleanly", () => {
    const edits: CityEdits = {
      ...emptyCityEdits(),
      addProps: [
        {
          editorId: "ramp-edit",
          kind: "ramp",
          style: "bump",
          position: [80, 0],
          heading: 0,
          length: 8,
          width: 6,
          height: 1.25,
        },
      ],
      excludeProps: [
        {
          id: "ex-p1",
          position: [10, 20],
          radius: 1,
          kind: "ramp",
          original: BASE_RAMP,
        },
      ],
      addBridges: [
        {
          editorId: "bridge-edit",
          name: "Editor Span",
          kind: "major",
          width: 8,
          points: [
            [-20, 100],
            [20, 100],
          ],
        },
      ],
      excludeBridges: [
        {
          id: "ex-b1",
          position: [0, 0],
          radius: 2,
          name: "Old Bridge",
          original: BASE_BRIDGE,
        },
      ],
      podium: { position: [25, -400], heading: 1.2 },
    };

    const once = applyCityEdits(makeCity(), edits);
    const twice = applyCityEdits(once, edits);
    expect(twice).toEqual(once);
    expect(once.props).toEqual([edits.addProps[0]]);
    expect(once.roads.some((r) => r.name === "Old Bridge")).toBe(false);
    expect(once.roads.some((r) => r.editorId === "bridge-edit" && r.bridge)).toBe(true);
    expect(once.podium).toEqual({ position: [25, -400], heading: 1.2 });
  });

  it("restores excluded original props and bridges when an exclusion is removed", () => {
    const prev: CityEdits = {
      ...emptyCityEdits(),
      excludeProps: [
        { id: "ex-p1", position: [10, 20], radius: 1, kind: "ramp", original: BASE_RAMP },
      ],
      excludeBridges: [
        { id: "ex-b1", position: [0, 0], radius: 2, name: "Old Bridge", original: BASE_BRIDGE },
      ],
    };
    const saved = applyCityEdits(makeCity(), prev);
    expect(saved.props).toHaveLength(0);
    expect(saved.roads.some((r) => r.name === "Old Bridge")).toBe(false);

    const restored = applyCityEdits(saved, emptyCityEdits(), prev);
    expect(restored.props).toEqual([BASE_RAMP]);
    expect(restored.roads.some((r) => r.name === "Old Bridge")).toBe(true);
    expect(restored.podium).toBeUndefined();
  });
});

describe("resolveParcelSpots", () => {
  it("supports merge exclusions and manual-only mode", () => {
    const city = makeCity();
    expect(resolveParcelSpots(city)).toEqual(city.spawnPoints);

    const merged = resolveParcelSpots({
      ...city,
      parcelSpawns: {
        mode: "merge",
        manual: [{ editorId: "g1", position: [123, 456] }],
        exclude: [{ position: [50, 0], radius: 3 }],
      },
    });
    expect(merged).toEqual([
      [0, 0],
      [600, 600],
      [123, 456],
    ]);

    const manualOnly = resolveParcelSpots({
      ...city,
      parcelSpawns: {
        mode: "manual",
        manual: [{ editorId: "g1", position: [123, 456] }],
      },
    });
    expect(manualOnly).toEqual([[123, 456]]);
  });
});

describe("district filtering of editor overrides", () => {
  it("filters overrides to district bounds in both applyDistrict and districtVisualCity", () => {
    const base = makeCity();
    // Westminster center in London local coords is around [-300..-200]..[+400..+150]
    // Use Big Ben at [0, -500] which is inside london-westminster bounds, and [600, 600] outside.
    const edited = applyCityEdits(base, {
      ...emptyCityEdits(),
      podium: { position: [0, -500] },
      orbSpawns: [
        { editorId: "o1", name: "Inside", position: [0, -500] },
        { editorId: "o2", name: "Outside", position: [800, 800] },
      ],
      parcelSpawns: {
        mode: "manual",
        manual: [{ editorId: "p1", position: [800, 800] }],
      },
    });

    const derived = applyDistrict(edited, "london-westminster");
    const visual = districtVisualCity(edited, "london-westminster");
    for (const d of [derived, visual]) {
      expect(d.podium).toEqual({ position: [0, -500] });
      expect(d.orbSpawns?.map((o) => o.name)).toEqual(["Inside"]);
      expect(d.parcelSpawns).toBeUndefined();
    }
  });
});

describe("isStreetPropExcluded", () => {
  it("matches exclusion radius and optional kinds filter", () => {
    const zones = [
      {
        editorId: "z1",
        position: [10, 20] as [number, number],
        radius: 1,
        kinds: ["bench" as const],
      },
      { editorId: "z2", position: [-5, 5] as [number, number], radius: 2 },
    ];
    expect(isStreetPropExcluded({ kind: "bench", position: [10.4, 20.3] }, zones)).toBe(true);
    expect(isStreetPropExcluded({ kind: "tree_round", position: [10.4, 20.3] }, zones)).toBe(false);
    expect(isStreetPropExcluded({ kind: "lamp_post", position: [-4, 5] }, zones)).toBe(true);
    expect(isStreetPropExcluded({ kind: "lamp_post", position: [-10, 5] }, zones)).toBe(false);
  });
});
