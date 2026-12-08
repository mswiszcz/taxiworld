import { pointInPolygon, type Building, type Vec2 } from "@taxiworld/shared";
import { GROUND_FLOOR_METRES, MAX_BAY_METRES, bayEdge, edgeLayout } from "../../facadeAtlas.ts";
import { direction, hash2, lerp, type SpatialGrid } from "../../cityMath.ts";
import { SHOP_TINTS, SHOP_VARIANTS } from "../../facades.ts";
import type { EdgeBays } from "../frontage.ts";
import { insideStretches } from "../solids.ts";
import type { CityEnvelope, RoadIndex } from "../envelope.ts";

const SHOP_PLINTH = 1.2;
const RETAIL_COVERAGE = 0.9;
const TINT_NEIGHBOURS = MAX_BAY_METRES + 0.5;
const ALL_TINTS = SHOP_TINTS.map((_, i) => i);
export const SHOP_MAX_PROJECTION = 0.31;
export const SHELF_LIP = 0.05;
export const AWNING_REACHES = [1.4, 1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.7, 0.6] as const;

export interface ShopBay {
  variant: number;
  tint: number;
  form: number;
  awningReach: number;
}

export type ShopFrontage = (ShopBay | undefined)[];

export interface ShopSite {
  position: Vec2;
  normal: Vec2;
  width: number;
  variant: number;
}

export function shopSites(
  slices: readonly { id: number; ring: readonly Vec2[] }[],
  plan: ReadonlyMap<number, readonly ShopFrontage[]>,
): ShopSite[] {
  const sites: ShopSite[] = [];
  for (const { id, ring } of slices) {
    plan.get(id)?.forEach((bays, i) => {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const [dx, dy] = direction(a, b);
      const layout = edgeLayout(ring, i);
      const { width } = layout;
      bays.forEach((bay, k) => {
        if (!bay) return;
        const t = bayEdge(layout, k + 0.5);
        sites.push({
          position: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)],
          normal: [dy, -dx],
          width,
          variant: bay.variant,
        });
      });
    });
  }
  return sites;
}

export function planShopfronts(
  { slices, styles }: CityEnvelope,
  roads: RoadIndex,
  buildings: readonly Building[],
  footprints: SpatialGrid<Vec2[]>,
  frontageOf: ReadonlyMap<number, readonly EdgeBays[]>,
): Map<number, ShopFrontage[]> {
  const plan = new Map<number, ShopFrontage[]>();
  const streets = new Map<
    string,
    {
      frontage: ShopFrontage;
      bay: number;
      x: number;
      y: number;
      priority: number;
      awningReach: number;
    }[]
  >();
  for (const { id, building, ring, edges, start, wallTop } of slices) {
    if (!styles[building]?.shops || wallTop - start < GROUND_FLOOR_METRES) continue;
    const folded = frontageOf.get(id)!.map(({ run }) => run >= 0);
    const frontages = edges.map((edge, i): ShopFrontage => {
      if (edge.kind !== "open" || !edge.street || folded[i] || start - edge.low > SHOP_PLINTH)
        return [];
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const layout = edgeLayout(ring, i);
      const { bays, width } = layout;
      if (bays === 0) return [];
      const street = roads.frontage(a, b);
      if (!street) return [];
      const [dx, dy] = direction(a, b);
      const own = buildings[building]?.footprint;
      const frontage: ShopFrontage = Array.from({ length: bays });
      const candidates = streets.get(street) ?? [];
      for (let bay = 0; bay < bays; bay++) {
        const t = bayEdge(layout, bay + 0.5);
        const x = lerp(a[0], b[0], t);
        const y = lerp(a[1], b[1], t);
        const priority = hash2(x, y, 111);
        if (priority >= RETAIL_COVERAGE) continue;
        const neighbours = [...footprints.near(x, y, width / 2 + AWNING_REACHES[0])].filter(
          (ring) => ring !== own,
        );
        const clear = (depth: number) =>
          hasFrontageClearance(x, y, dx, dy, width, depth, neighbours);
        if (!clear(SHOP_MAX_PROJECTION + SHELF_LIP)) continue;
        const awningReach = AWNING_REACHES.find(clear) ?? 0;
        candidates.push({ frontage, bay, x, y, priority, awningReach });
      }
      streets.set(street, candidates);
      return frontage;
    });
    plan.set(id, frontages);
  }
  for (const candidates of streets.values()) {
    const variants = Array.from({ length: SHOP_VARIANTS }, (_, i) => i);
    const tints: number[] = [];
    const placed: { x: number; y: number; tint: number }[] = [];
    candidates.sort((a, b) => a.priority - b.priority || a.x - b.x || a.y - b.y);
    for (const { x, y, frontage, bay, awningReach } of candidates.slice(0, variants.length)) {
      const index = Math.floor(hash2(x, y, 593) * variants.length);
      const taken = new Set(
        placed.filter((p) => Math.hypot(p.x - x, p.y - y) < TINT_NEIGHBOURS).map((p) => p.tint),
      );
      if (tints.every((t) => taken.has(t))) tints.push(...ALL_TINTS);
      const free = tints.filter((t) => !taken.has(t));
      const tint = free[Math.floor(hash2(x, y, 619) * free.length)]!;
      tints.splice(tints.indexOf(tint), 1);
      placed.push({ x, y, tint });
      frontage[bay] = {
        variant: variants.splice(index, 1)[0]!,
        tint,
        form: Math.floor(hash2(x, y, 947) * 3),
        awningReach,
      };
    }
  }
  return plan;
}

function hasFrontageClearance(
  x: number,
  y: number,
  dx: number,
  dy: number,
  width: number,
  depth: number,
  neighbours: readonly Vec2[][],
): boolean {
  const at = (u: number, reach: number): Vec2 => [x + dx * u + dy * reach, y + dy * u - dx * reach];
  const half = width / 2 - 0.02;
  const corners = [at(-half, 0), at(half, 0), at(half, depth), at(-half, depth)];
  const minX = Math.min(...corners.map(([px]) => px));
  const maxX = Math.max(...corners.map(([px]) => px));
  const minY = Math.min(...corners.map(([, py]) => py));
  const maxY = Math.max(...corners.map(([, py]) => py));
  return !neighbours.some(
    (ring) =>
      ring.some(([px]) => px >= minX) &&
      ring.some(([px]) => px <= maxX) &&
      ring.some(([, py]) => py >= minY) &&
      ring.some(([, py]) => py <= maxY) &&
      (ring.some(([px, py]) => pointInPolygon(px, py, corners)) ||
        corners.some(
          (point, i) => insideStretches(point, corners[(i + 1) % corners.length]!, ring).length > 0,
        )),
  );
}
