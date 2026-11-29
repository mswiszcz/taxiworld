import { readFile } from "node:fs/promises";
import { CUSTOMERS, insidePerimeter, type CityData } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { createCityRuntime } from "../game/simulation.ts";

const DISTRICTS = ["london-westminster", "london-covent-garden", "london-soho"] as const;

async function loadDistrict(id: (typeof DISTRICTS)[number]) {
  const url = new URL(`../../../shared/data/${id}.json`, import.meta.url);
  const data = JSON.parse(await readFile(url, "utf8")) as CityData;
  return createCityRuntime(id, data);
}

describe.each(DISTRICTS)("district %s", (id) => {
  it("spawns every cab inside the perimeter", async () => {
    const { data } = await loadDistrict(id);

    expect(data.spawnPoints.length).toBeGreaterThan(0);
    for (const [x, y] of data.spawnPoints) expect(insidePerimeter(data.bounds, x, y)).toBe(true);
  });

  it("routes a fare to a drop-off landmark", async () => {
    const { data, graph } = await loadDistrict(id);
    const start = data.spawnPoints[0]!;

    const dropOff = data.landmarks.find(
      ({ position }) =>
        Math.hypot(position[0] - start[0], position[1] - start[1]) >= CUSTOMERS.minFareDistance &&
        graph.route(start, position) !== null,
    );

    expect(dropOff).toBeDefined();
  });
});
