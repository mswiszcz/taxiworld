import { pointInPolygon, type CityData, type Road, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid, distanceToSegment } from "../cityMath.ts";
import type { QualityProfile } from "../quality.ts";
import type { ScatterItem } from "../scatter.ts";

export interface StreetParticleBudget {
  litter: number;
  dust: number;
  rain: number;
  radius: number;
  wakeRange: number;
}

export type LeafTone = "autumn" | "green";

export function streetParticleBudget(
  profile: QualityProfile["name"],
  reducedMotion: boolean,
): StreetParticleBudget {
  if (reducedMotion || profile === "low") {
    return { litter: 0, dust: 0, rain: 0, radius: 0, wakeRange: 0 };
  }
  if (profile === "phone") {
    return { litter: 28, dust: 0, rain: 180, radius: 38, wakeRange: 44 };
  }
  return { litter: 64, dust: 110, rain: 360, radius: 46, wakeRange: 52 };
}

interface PolygonBox {
  polygon: Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface TreeSpot {
  x: number;
  y: number;
  autumn: boolean;
}

interface RoadSegment {
  a: Vec2;
  b: Vec2;
  reach: number;
}

interface PointSpot {
  x: number;
  y: number;
}

const PARK_CELL = 48;
const PLAZA_CELL = 48;
const TREE_CELL = 24;
const ROAD_CELL = 32;
const PROP_CELL = 24;

const TREE_LEAF_RADIUS = 10;
const TREE_LEAF_RADIUS_SQ = TREE_LEAF_RADIUS * TREE_LEAF_RADIUS;
const MAJOR_PAVEMENT_REACH = 6;
const COMMERCIAL_PROP_RADIUS = 14;
const COMMERCIAL_PROP_RADIUS_SQ = COMMERCIAL_PROP_RADIUS * COMMERCIAL_PROP_RADIUS;
const QUIET_STREET_WEIGHT = 0.38;

const TREE_KINDS = new Set<ScatterItem["kind"]>([
  "tree_round",
  "tree_tall",
  "tree_small",
  "tree_autumn",
]);

const COMMERCIAL_PROPS = new Set<ScatterItem["kind"]>([
  "cafe_set",
  "a_board",
  "flower_cart",
  "bus_stop",
  "phone_box",
  "parasol",
  "post_box",
  "banner_pole",
]);

function polygonBox(polygon: Vec2[]): PolygonBox | undefined {
  if (polygon.length < 3) return undefined;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < polygon.length; i++) {
    const [x, y] = polygon[i]!;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { polygon, minX, minY, maxX, maxY };
}

function insideAnyPolygon(grid: SpatialGrid<PolygonBox>, x: number, y: number): boolean {
  let hit = false;
  grid.forEachNear(x, y, 0, (entry) => {
    if (hit) return;
    if (x < entry.minX || x > entry.maxX || y < entry.minY || y > entry.maxY) return;
    if (pointInPolygon(x, y, entry.polygon)) hit = true;
  });
  return hit;
}

/** Spatial context for ambient street particles: parks, trees, plazas, and commercial streets. */
export class StreetEnvironment {
  private readonly parks = new SpatialGrid<PolygonBox>(PARK_CELL);
  private readonly plazas = new SpatialGrid<PolygonBox>(PLAZA_CELL);
  private readonly trees = new SpatialGrid<TreeSpot>(TREE_CELL);
  private readonly majorRoads = new SpatialGrid<RoadSegment>(ROAD_CELL);
  private readonly commercialProps = new SpatialGrid<PointSpot>(PROP_CELL);

  constructor(
    city: Pick<CityData, "roads" | "areas">,
    items: readonly Pick<ScatterItem, "kind" | "position">[],
  ) {
    for (const area of city.areas) {
      if (area.kind !== "park" && area.kind !== "plaza") continue;
      const box = polygonBox(area.polygon);
      if (!box) continue;
      const target = area.kind === "park" ? this.parks : this.plazas;
      target.insertBox(box.minX, box.minY, box.maxX, box.maxY, box);
    }

    for (const road of city.roads) {
      if (road.kind !== "major") continue;
      this.indexRoad(road);
    }

    for (const item of items) {
      const [x, y] = item.position;
      if (TREE_KINDS.has(item.kind)) {
        this.trees.insertBox(x, y, x, y, {
          x,
          y,
          autumn: item.kind === "tree_autumn",
        });
      } else if (COMMERCIAL_PROPS.has(item.kind)) {
        this.commercialProps.insertBox(x, y, x, y, { x, y });
      }
    }
  }

  private indexRoad(road: Road): void {
    const reach = road.width / 2 + MAJOR_PAVEMENT_REACH;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      this.majorRoads.insertBox(
        Math.min(a[0], b[0]) - reach,
        Math.min(a[1], b[1]) - reach,
        Math.max(a[0], b[0]) + reach,
        Math.max(a[1], b[1]) + reach,
        { a, b, reach },
      );
    }
  }

  /** Returns `"autumn"` or `"green"` only inside parks or within 10 m of a tree. */
  leafContext(x: number, y: number): LeafTone | undefined {
    let nearTree = false;
    let nearAutumn = false;
    this.trees.forEachNear(x, y, TREE_LEAF_RADIUS, (tree) => {
      if (nearAutumn) return;
      const dx = x - tree.x;
      const dy = y - tree.y;
      if (dx * dx + dy * dy <= TREE_LEAF_RADIUS_SQ) {
        nearTree = true;
        if (tree.autumn) nearAutumn = true;
      }
    });
    if (nearAutumn) return "autumn";
    if (nearTree) return "green";
    return insideAnyPolygon(this.parks, x, y) ? "green" : undefined;
  }

  /** Returns 1.0 on major streets, plazas, and near commercial furniture; lower on quiet streets. */
  commercialWeight(x: number, y: number): number {
    let busy = false;
    this.majorRoads.forEachNear(x, y, 0, (seg) => {
      if (busy) return;
      if (distanceToSegment(x, y, seg.a, seg.b) <= seg.reach) busy = true;
    });
    if (busy) return 1;
    if (insideAnyPolygon(this.plazas, x, y)) return 1;
    this.commercialProps.forEachNear(x, y, COMMERCIAL_PROP_RADIUS, (prop) => {
      if (busy) return;
      const dx = x - prop.x;
      const dy = y - prop.y;
      if (dx * dx + dy * dy <= COMMERCIAL_PROP_RADIUS_SQ) busy = true;
    });
    return busy ? 1 : QUIET_STREET_WEIGHT;
  }
}
