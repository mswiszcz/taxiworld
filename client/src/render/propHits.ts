import { SpatialGrid } from "./cityMath.ts";
import type { ScatterItem, ScatterKind } from "./scatter.ts";

export interface PropBody {
  hitRadius: number;
  height: number;
}

export const PROP_BODIES: Record<ScatterKind, PropBody> = {
  tree_round: { hitRadius: 0.6, height: 7 },
  tree_tall: { hitRadius: 0.55, height: 10.4 },
  tree_small: { hitRadius: 0.45, height: 5 },
  tree_autumn: { hitRadius: 0.6, height: 7 },
  bush: { hitRadius: 0.9, height: 1 },
  hedge: { hitRadius: 1, height: 1.2 },
  flower_planter: { hitRadius: 1, height: 1.1 },
  lamp_post: { hitRadius: 0.3, height: 4.5 },
  phone_box: { hitRadius: 0.65, height: 2.6 },
  post_box: { hitRadius: 0.35, height: 1.6 },
  bench: { hitRadius: 0.9, height: 1 },
  bus_stop: { hitRadius: 1.4, height: 2.7 },
  planter: { hitRadius: 1, height: 1.1 },
  traffic_light: { hitRadius: 0.3, height: 3.4 },
  guard_rail: { hitRadius: 0.35, height: 1.05 },
  street_sign: { hitRadius: 0.25, height: 2.55 },
  banner_pole: { hitRadius: 0.35, height: 4.3 },
  bike_rack: { hitRadius: 0.6, height: 0.8 },
  cafe_set: { hitRadius: 0.7, height: 0.95 },
  parasol: { hitRadius: 0.3, height: 2.7 },
  a_board: { hitRadius: 0.35, height: 0.9 },
  crate_stack: { hitRadius: 0.55, height: 0.65 },
  barrel: { hitRadius: 0.35, height: 0.85 },
  flower_cart: { hitRadius: 0.85, height: 2.1 },
};

export const BODY_FACTOR = 0.75;
const CELL = 8;

export interface Smasher {
  x: number;
  y: number;
  z: number;
  radius: number;
}

interface Placed {
  index: number;
  kind: ScatterKind;
  size: number;
  x: number;
  y: number;
  base: number;
}

export class PropGrid {
  private readonly grid = new SpatialGrid<Placed>(CELL);
  private reach = 0;

  constructor(
    items: readonly ScatterItem[],
    groundAt: (x: number, y: number) => number,
    sizeOf: (index: number) => number,
  ) {
    items.forEach((item, index) => {
      const [x, y] = item.position;
      const size = sizeOf(index);
      this.reach = Math.max(this.reach, PROP_BODIES[item.kind].hitRadius * size);
      this.grid.insertBox(x, y, x, y, {
        index,
        kind: item.kind,
        size,
        x,
        y,
        base: groundAt(x, y),
      });
    });
  }

  hits(smasher: Smasher, skip: (index: number) => boolean = () => false): number[] {
    const body = smasher.radius * BODY_FACTOR;
    const found: number[] = [];
    for (const prop of this.grid.near(smasher.x, smasher.y, body + CELL)) {
      if (skip(prop.index)) continue;
      const { hitRadius, height } = PROP_BODIES[prop.kind];
      if (smasher.z - prop.base > height * prop.size) continue;
      if (Math.hypot(prop.x - smasher.x, prop.y - smasher.y) >= body + hitRadius * prop.size) {
        continue;
      }
      found.push(prop.index);
    }
    return found.sort((a, b) => a - b);
  }

  blocks(x: number, y: number, radius: number): boolean {
    for (const prop of this.grid.near(x, y, radius + this.reach)) {
      const reach = radius + PROP_BODIES[prop.kind].hitRadius * prop.size;
      if (Math.hypot(prop.x - x, prop.y - y) < reach) return true;
    }
    return false;
  }
}
