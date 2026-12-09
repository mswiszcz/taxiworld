import { readFile } from "node:fs/promises";
import {
  CollisionWorld,
  BLOCKADE_KEEPOUT,
  DROPOFF_CLEARANCE,
  MAX_DROPOFF_MOVE,
  applyDistrict,
  insidePerimeter,
  nearBlockade,
  pointInPolygon,
  type CityData,
  type CityId,
  type Vec2,
} from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { createCityRuntime, type CityRuntime } from "../game/simulation.ts";

const CITIES: CityId[] = ["london", "london-covent-garden", "london-soho", "london-westminster"];

const runtimes = new Map<CityId, Promise<CityRuntime>>();

function load(id: CityId): Promise<CityRuntime> {
  let runtime = runtimes.get(id);
  if (!runtime) {
    const url = new URL("../../../shared/data/london.json", import.meta.url);
    runtime = readFile(url, "utf8").then((json) =>
      createCityRuntime(id, applyDistrict(JSON.parse(json) as CityData, id)),
    );
    runtimes.set(id, runtime);
  }
  return runtime;
}

function crossesDeepWater(world: CollisionWorld, from: Vec2, to: Vec2): boolean {
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const x = from[0] + (to[0] - from[0]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    if (world.isSubmerged(x, y, Infinity)) return true;
  }
  return false;
}

describe.each(CITIES)("drop-offs in %s", (id) => {
  it("keeps enough destinations", async () => {
    const { dropoffs } = await load(id);
    const minimum = id === "london" ? 30 : 10;
    expect(dropoffs.filter(Boolean).length).toBeGreaterThanOrEqual(minimum);
  });

  it("sit clear, near and routed", async () => {
    const { data, graph, dropoffs } = await load(id);
    const world = new CollisionWorld(data);
    const stops = data.spawnPoints;
    for (const [i, point] of dropoffs.entries()) {
      if (!point) continue;
      const { name, position } = data.landmarks[i]!;
      const [x, y] = point;
      expect(Math.hypot(x - position[0], y - position[1]), name).toBeLessThanOrEqual(
        MAX_DROPOFF_MOVE,
      );
      expect(crossesDeepWater(world, position, point), name).toBe(false);
      expect(world.isBlocked(x, y, DROPOFF_CLEARANCE), name).toBe(false);
      expect(world.isInWater(x, y), name).toBe(false);
      expect(nearBlockade(data.props, x, y), name).toBe(false);
      expect(insidePerimeter(data.bounds, x, y, BLOCKADE_KEEPOUT), name).toBe(true);
      expect(
        data.buildings.some((b) => pointInPolygon(x, y, b.footprint)),
        name,
      ).toBe(false);
      expect(graph.snap(x, y)!.distance, name).toBeLessThanOrEqual(30);
      for (const stop of [stops[0]!, stops[stops.length >> 1]!, stops.at(-1)!]) {
        expect(graph.path(stop, point), name).not.toBeNull();
      }
    }
  }, 30_000);
});
