import { SpatialGrid } from "./cityMath.ts";
import type { ScatterItem, ScatterKind } from "./scatter.ts";

export interface PropBody {
  hitRadius: number;
  height: number;
}

export const PROP_BODIES: Record<ScatterKind, PropBody> = {
  tree_round: { hitRadius: 0.6, height: 6.5 },
  tree_tall: { hitRadius: 0.55, height: 9 },
  tree_small: { hitRadius: 0.45, height: 4 },
  lamp_post: { hitRadius: 0.3, height: 4.5 },
  phone_box: { hitRadius: 0.65, height: 2.6 },
  post_box: { hitRadius: 0.35, height: 1.6 },
  bench: { hitRadius: 0.9, height: 1 },
  bus_stop: { hitRadius: 1.4, height: 2.7 },
  planter: { hitRadius: 1, height: 1.1 },
};

export const BODY_FACTOR = 0.75;
const MAX_HIT_RADIUS = Math.max(...Object.values(PROP_BODIES).map((body) => body.hitRadius));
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
  x: number;
  y: number;
  base: number;
}

export class PropGrid {
  private readonly grid = new SpatialGrid<Placed>(CELL);

  constructor(items: readonly ScatterItem[], groundAt: (x: number, y: number) => number) {
    items.forEach((item, index) => {
      const [x, y] = item.position;
      this.grid.insertBox(x, y, x, y, { index, kind: item.kind, x, y, base: groundAt(x, y) });
    });
  }

  hits(smasher: Smasher, skip: (index: number) => boolean = () => false): number[] {
    const body = smasher.radius * BODY_FACTOR;
    const found: number[] = [];
    for (const prop of this.grid.near(smasher.x, smasher.y, body + CELL)) {
      if (skip(prop.index)) continue;
      const { hitRadius, height } = PROP_BODIES[prop.kind];
      if (smasher.z - prop.base > height) continue;
      if (Math.hypot(prop.x - smasher.x, prop.y - smasher.y) >= body + hitRadius) continue;
      found.push(prop.index);
    }
    return found.sort((a, b) => a - b);
  }

  blocks(x: number, y: number, radius: number): boolean {
    for (const prop of this.grid.near(x, y, radius + MAX_HIT_RADIUS)) {
      const reach = radius + PROP_BODIES[prop.kind].hitRadius;
      if (Math.hypot(prop.x - x, prop.y - y) < reach) return true;
    }
    return false;
  }
}
