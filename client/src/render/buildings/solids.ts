import { pointInPolygon, type Building, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid, cleanRing } from "../cityMath.ts";
import type { Block } from "../skyline.ts";
import { blockFrame } from "./outskirts.ts";
import { PARAPET_DROP, type CityEnvelope } from "./envelope.ts";
import type { Span } from "./quads.ts";
import type { HeightOnRoof } from "./roofShape.ts";
import { bodyHeight } from "./storeys.ts";

export interface Solid {
  slice?: number;
  ring: Vec2[];
  heightAt: HeightOnRoof;
}

export type SolidGrid = SpatialGrid<Solid>;

export function solidGrid(solids: readonly Solid[]): SolidGrid {
  const grid = new SpatialGrid<Solid>(32);
  for (const solid of solids) {
    const xs = solid.ring.map(([x]) => x);
    const ys = solid.ring.map(([, y]) => y);
    grid.insertBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), solid);
  }
  return grid;
}

export function sliceSolids(env: CityEnvelope): Solid[] {
  return env.slices.map(({ id, ring, roof }) => ({ slice: id, ring, heightAt: roof.heightAt }));
}

export function landmarkSolids(
  buildings: readonly Building[],
  models: ReadonlySet<number>,
): Solid[] {
  return [...models].flatMap((index) => {
    const building = buildings[index];
    if (!building) return [];
    const ring = cleanRing(building.footprint);
    return ring.length < 3 ? [] : [flatSolid(ring, building.base + building.height)];
  });
}

export function outskirtSolids(
  blocks: readonly Block[],
  groundAt: (x: number, y: number) => number,
): Solid[] {
  return blocks.map((block) => {
    const { ring, ground, style } = blockFrame(block, groundAt);
    const attic = style.cornice ? PARAPET_DROP : 0;
    const height = block.park ? block.height : bodyHeight(block.height, style, attic, Math.round);
    return flatSolid(ring, ground + height);
  });
}

function flatSolid(ring: Vec2[], top: number): Solid {
  return { ring, heightAt: (x, y) => (pointInPolygon(x, y, ring) ? top : undefined) };
}

export function insideStretches(from: Vec2, to: Vec2, polygon: Vec2[]): Span[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const cuts = [0, 1];
  polygon.forEach((p, k) => {
    const q = polygon[(k + 1) % polygon.length]!;
    const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
    const denominator = dx * ey - dy * ex;
    if (Math.abs(denominator) < 1e-12) return;
    const t = ((p[0] - from[0]) * ey - (p[1] - from[1]) * ex) / denominator;
    const u = ((p[0] - from[0]) * dy - (p[1] - from[1]) * dx) / denominator;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((m, n) => m - n);
  return cuts.slice(1).flatMap((t, k): Span[] => {
    const middle = (cuts[k]! + t) / 2;
    const inside = pointInPolygon(from[0] + dx * middle, from[1] + dy * middle, polygon);
    return inside && t - cuts[k]! > 1e-6 ? [[cuts[k]!, t]] : [];
  });
}
