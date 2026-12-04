import { expect, it } from "vitest";
import { Vector3 } from "three";
import { decodeHeights } from "@taxiworld/shared";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry, WATER_LIFT } from "./cityGeometry.ts";
import { mainRiver, pointInsideRing } from "./river.ts";
import { sinkRoadBed } from "./roadBed.ts";
import { meshHeight } from "./terrainGeometry.ts";

it.each(["london", "london-westminster", "london-covent-garden"] as const)(
  "%s keeps the full riverbank attached",
  (id) => {
    const { city, surface } = loadScene(id);
    const river = mainRiver(city.areas)!;
    const bank = buildCityGeometry(city, surface).banks!;
    const index = bank.index!;
    const position = bank.getAttribute("position");
    const vertices = Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i),
    );
    const keys = vertices.map((vertex) =>
      vertex
        .toArray()
        .map((n) => Math.round(n * 1000))
        .join(","),
    );
    const edges = new Map<string, { first: number; last: number; faces: number }>();
    for (let i = 0; i < index.count; i += 3) {
      for (let corner = 0; corner < 3; corner++) {
        const first = index.getX(i + corner);
        const last = index.getX(i + ((corner + 1) % 3));
        if (keys[first] === keys[last]) continue;
        const key = [keys[first], keys[last]].sort().join("/");
        const edge = edges.get(key);
        if (edge) edge.faces++;
        else edges.set(key, { first, last, faces: 1 });
      }
    }

    const level = surface.waterLevel(river.polygon) + WATER_LIFT;
    const terrain = sinkRoadBed(city.terrain, decodeHeights(city.terrain.heights), city.roads);
    const { minX, maxX, minY, maxY } = city.bounds;
    const atCut = (x: number, y: number): boolean =>
      Math.min(x - minX, maxX - x, y - minY, maxY - y) < 2;
    const point = new Vector3();
    const gaps: number[][] = [];
    let checked = 0;
    for (const { first, last, faces } of edges.values()) {
      if (faces !== 1) continue;
      for (const t of [0.25, 0.5, 0.75]) {
        const { x, y: height, z } = point.lerpVectors(vertices[first]!, vertices[last]!, t);
        const y = -z;
        if (atCut(x, y)) continue;
        checked++;
        const water = pointInsideRing(river.polygon, x, y);
        const support = water ? level : meshHeight(city.terrain, terrain, x, y);
        if (height > support + 0.1) gaps.push([x, y, height - support].map((n) => +n.toFixed(2)));
      }
    }
    bank.dispose();
    expect(checked).toBeGreaterThan(500);
    expect(
      gaps.length,
      `floating bank edges [x, y, gap]: ${JSON.stringify(gaps.slice(0, 5))}`,
    ).toBe(0);
  },
  20_000,
);
