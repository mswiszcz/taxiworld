import { describe, expect, it } from "vitest";
import { CollisionWorld, emptyCityEdits, type CityData } from "@taxiworld/shared";
import { EditorState, snapToNearestRoad } from "./state.ts";

function fixtureCity(): CityData {
  return {
    id: "london",
    name: "London",
    attribution: "OSM",
    origin: { lat: 51.505, lon: -0.126 },
    bounds: { minX: -300, minY: -300, maxX: 300, maxY: 300 },
    roads: [
      {
        kind: "major",
        width: 10,
        bridge: false,
        name: "Fleet Street",
        points: [
          [-100, 0],
          [100, 0],
        ],
      },
    ],
    buildings: [
      {
        height: 15,
        base: 0,
        footprint: [
          [20, 20],
          [40, 20],
          [40, 40],
          [20, 40],
        ],
      },
    ],
    areas: [],
    landmarks: [{ id: "st-pauls", name: "St Pauls", position: [-80, 0] }],
    spawnPoints: [[0, 0]],
    terrain: { cellSize: 1, cols: 0, rows: 0, minX: 0, minY: 0, waterLevel: 0, heights: "" },
    props: [
      {
        kind: "ramp",
        style: "plaza",
        position: [50, 0],
        heading: 0,
        length: 10,
        width: 6,
        height: 2.5,
      },
    ],
    perimeter: [],
    adSlots: [],
  };
}

describe("EditorState", () => {
  it("supports undo and redo across edits", () => {
    const state = new EditorState(fixtureCity(), emptyCityEdits());
    state.addRamp([10, 10], 0, "park");
    expect(state.edits.addProps).toHaveLength(1);
    expect(state.dirty).toBe(true);

    expect(state.undo()).toBe(true);
    expect(state.edits.addProps).toHaveLength(0);
    expect(state.selection).toBeNull();

    expect(state.redo()).toBe(true);
    expect(state.edits.addProps).toHaveLength(1);
  });

  it("promotes an auto prop to an editable copy with exclusion and restores on demand", () => {
    const state = new EditorState(fixtureCity(), emptyCityEdits());
    const promoted = state.promoteAutoPropToEdit(0);
    expect(promoted).not.toBeNull();
    expect(state.edits.excludeProps).toHaveLength(1);
    expect(state.edits.addProps).toHaveLength(1);
    expect(state.selection).toEqual({ kind: "addProp", editorId: promoted!.editorId });

    const exclId = state.edits.excludeProps[0]!.id;
    expect(state.restorePropExclusion(exclId)).toBe(true);
    expect(state.edits.excludeProps).toHaveLength(0);
  });

  it("snaps to nearest drivable road and reports building/landmark warnings", () => {
    const city = fixtureCity();
    const hit = snapToNearestRoad(city, [15, 4], 20);
    expect(hit).not.toBeNull();
    expect(hit!.position).toEqual([15, 0]);
    expect(hit!.heading).toBeCloseTo(0);
    expect(hit!.name).toBe("Fleet Street");

    const state = new EditorState(city, emptyCityEdits());
    const world = new CollisionWorld(city);
    state.addSmashableProp([30, 30], 0, "bin");
    expect(state.placementWarnings(city, world)).toContain("Inside building footprint");

    state.addSmashableProp([-78, 0], 0, "cone");
    expect(state.placementWarnings(city, world)).toContain("Within 10m of landmark");
  });
});
