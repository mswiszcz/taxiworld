import { expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { loadScene } from "./buildings/checkCity.ts";
import { buildCityGeometry } from "./cityGeometry.ts";
import { SpatialGrid } from "./cityMath.ts";
import { rasteriseRoadMask } from "./roadSink.ts";

const MAX_OPEN_EDGES = 5;
const EDGE = [0.3, 0.7] as const;
const PROBES = [0.06, 0.2, 0.4, 0.8];
const BOUND_MARGIN = 6;

function cover(geometry: BufferGeometry, slabOnly: boolean): (x: number, y: number) => boolean {
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("surface");
  const index = geometry.getIndex();
  const count = index ? index.count : position.count;
  const grid = new SpatialGrid<number[]>(4);
  for (let k = 0; k < count; k += 3) {
    const corners = [0, 1, 2].map((o) => (index ? index.getX(k + o) : k + o));
    if (slabOnly && !corners.every((v) => surface.getY(v) > 0.99)) continue;
    const t = corners.flatMap((v) => [position.getX(v), -position.getZ(v)]);
    grid.insertBox(
      Math.min(t[0]!, t[2]!, t[4]!),
      Math.min(t[1]!, t[3]!, t[5]!),
      Math.max(t[0]!, t[2]!, t[4]!),
      Math.max(t[1]!, t[3]!, t[5]!),
      t,
    );
  }
  const side = (t: number[], a: number, b: number, x: number, y: number) =>
    (t[b]! - t[a]!) * (y - t[a + 1]!) - (t[b + 1]! - t[a + 1]!) * (x - t[a]!);
  return (x, y) => {
    let inside = false;
    grid.forEachNear(x, y, 0, (t) => {
      const s = [side(t, 0, 2, x, y), side(t, 2, 4, x, y), side(t, 4, 0, x, y)];
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) inside = true;
    });
    return inside;
  };
}

it.each(["london", "school"])(
  "%s faces every sunk road edge",
  (id) => {
    const { city, surface } = loadScene(id as Parameters<typeof loadScene>[0]);
    const { roads, kerbs, bridges } = buildCityGeometry(city, surface);
    const asphalt = rasteriseRoadMask(roads)!;
    const covered = kerbs ? cover(kerbs, true) : () => false;
    const onDeck = bridges ? cover(bridges, false) : () => false;
    const value = (col: number, row: number) =>
      asphalt.data[
        Math.min(asphalt.rows - 1, Math.max(0, row)) * asphalt.cols +
          Math.min(asphalt.cols - 1, Math.max(0, col))
      ]! / 255;
    let open = 0;
    for (let row = 1; row < asphalt.rows - 1; row++) {
      for (let col = 1; col < asphalt.cols - 1; col++) {
        const here = value(col, row);
        if (here < EDGE[0] || here > EDGE[1]) continue;
        const gx = value(col + 1, row) - value(col - 1, row);
        const gy = value(col, row + 1) - value(col, row - 1);
        const len = Math.hypot(gx, gy);
        if (len < 0.2) continue;
        const x = asphalt.origin[0] + (col + 0.5) * asphalt.cell;
        const y = asphalt.origin[1] + (row + 0.5) * asphalt.cell;
        if (
          x <= city.bounds.minX + BOUND_MARGIN ||
          x >= city.bounds.maxX - BOUND_MARGIN ||
          y <= city.bounds.minY + BOUND_MARGIN ||
          y >= city.bounds.maxY - BOUND_MARGIN
        ) {
          continue;
        }
        const beyond = (reach: number) =>
          value(Math.round(col - (gx / len) * reach), Math.round(row - (gy / len) * reach));
        if (beyond(2) > EDGE[0]) continue;
        const faced = PROBES.some((reach) => {
          const px = x - (gx / len) * reach;
          const py = y - (gy / len) * reach;
          return covered(px, py) || onDeck(px, py);
        });
        if (!faced) open++;
      }
    }
    expect(open).toBeLessThanOrEqual(MAX_OPEN_EDGES);
  },
  300_000,
);
