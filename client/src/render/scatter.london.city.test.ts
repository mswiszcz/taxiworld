import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { CityData, Vec2 } from "@taxiworld/shared";
import { buildCityGeometry, type CitySurface } from "./cityGeometry.ts";
import { distanceToSegment, SpatialGrid } from "./cityMath.ts";
import { rail } from "./groundFootprint.ts";
import { findLaneGapStrips, insideFilledGap } from "./laneGaps.ts";
import { propVariation } from "./vegetation.ts";
import {
  CANOPY_HALF_WIDTH,
  CROWN_WALL_OVERLAP,
  scatterStreetLife,
  type ScatterItem,
  type ScatterKind,
} from "./scatter.ts";
import { openWorld } from "./scatterWorlds.ts";

const REMOVED_DRESSING_KINDS = ["a_board", "flower_cart"];

const isTree = (item: { kind: string }) => item.kind.startsWith("tree");

describe("london at city scale", () => {
  const WHOLE_CITY_TIMEOUT = 60_000;
  const FLAT: CitySurface = {
    surfaceHeight: () => 0,
    terrainHeight: () => 0,
    deckHeight: () => 0,
    waterLevel: () => 2,
  };
  const POLES: ScatterKind[] = ["lamp_post", "traffic_light", "street_sign", "banner_pole"];
  const london = JSON.parse(
    fs.readFileSync(new URL("../../../shared/data/london.json", import.meta.url), "utf8"),
  ) as CityData;
  let items: ScatterItem[] = [];
  let neighbours: SpatialGrid<ScatterItem>;

  beforeAll(() => {
    const { crossings } = buildCityGeometry(london, FLAT);
    items = scatterStreetLife(london, openWorld, 1, [], crossings);
    neighbours = new SpatialGrid<ScatterItem>(16);
    for (const item of items) {
      neighbours.insertBox(
        item.position[0],
        item.position[1],
        item.position[0],
        item.position[1],
        item,
      );
    }
  }, WHOLE_CITY_TIMEOUT);

  const near = ([x, y]: Vec2, reach: number) => neighbours.near(x, y, reach);

  it("sets out cafe sets, no shop dressing", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const kinds = new Set<string>(items.map((item) => item.kind));
    expect(kinds.has("cafe_set")).toBe(true);
    expect(kinds.has("parasol")).toBe(true);
    for (const kind of REMOVED_DRESSING_KINDS) expect(kinds.has(kind)).toBe(false);
  });

  it("keeps every prop clear of filled lane gaps", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const { gaps } = findLaneGapStrips(london.roads);
    expect(items.filter(({ position: [x, y] }) => insideFilledGap(x, y, gaps, 0.25))).toEqual([]);
  });

  it("keeps every prop off the carriageways", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const lanes = new SpatialGrid<[Vec2, Vec2, number]>(32);
    for (const road of london.roads) {
      if (road.bridge || road.kind === "pedestrian") continue;
      road.points.slice(1).forEach((b, i) => {
        const a = road.points[i]!;
        lanes.insertBox(
          Math.min(a[0], b[0]),
          Math.min(a[1], b[1]),
          Math.max(a[0], b[0]),
          Math.max(a[1], b[1]),
          [a, b, road.width / 2],
        );
      });
    }
    const onRoad = items.filter(({ position: [x, y] }) =>
      [...lanes.near(x, y, 0)].some(([a, b, half]) => distanceToSegment(x, y, a, b) < half),
    );
    expect(onRoad).toEqual([]);
  });

  it("keeps every prop off the shortcuts", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const paths = london.shortcuts!.flatMap(({ path }) =>
      path.slice(1).map((b, i): [Vec2, Vec2] => [path[i]!, b]),
    );
    expect(paths.length).toBeGreaterThan(10);
    const onPath = items.filter(({ position: [x, y] }) =>
      paths.some(([a, b]) => distanceToSegment(x, y, a, b) < 4),
    );
    expect(onPath).toEqual([]);
  });

  it("stands nothing within a guard rail", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const rails = items.filter((item) => item.kind === "guard_rail");
    expect(rails.length).toBeGreaterThan(100);
    const crowded = rails.flatMap((item) => {
      const { from, to } = rail(item.position, item.heading);
      return [...near(item.position, 4)].filter(
        (other) =>
          other !== item && distanceToSegment(other.position[0], other.position[1], from, to) < 0.2,
      );
    });
    expect(crowded).toEqual([]);
  });

  it("keeps crowns off facades and poles", { timeout: WHOLE_CITY_TIMEOUT }, () => {
    const trees = items.filter(isTree);
    const crown = ({ kind, position }: ScatterItem) =>
      CANOPY_HALF_WIDTH[kind]! * propVariation(kind, position[0], position[1]).size;
    const poked = trees.filter((tree) => {
      const reach = crown(tree) - CROWN_WALL_OVERLAP;
      return london.buildings.some(({ footprint }) =>
        footprint.some(
          (a, i) =>
            distanceToSegment(
              tree.position[0],
              tree.position[1],
              a,
              footprint[(i + 1) % footprint.length]!,
            ) < reach,
        ),
      );
    });
    const swallowed = trees.flatMap((tree) =>
      [...near(tree.position, 4)].filter(
        (other) =>
          POLES.includes(other.kind) &&
          Math.hypot(other.position[0] - tree.position[0], other.position[1] - tree.position[1]) <
            crown(tree),
      ),
    );
    expect(trees.length).toBeGreaterThan(1000);
    expect(poked).toEqual([]);
    expect(swallowed).toEqual([]);
  });
});
