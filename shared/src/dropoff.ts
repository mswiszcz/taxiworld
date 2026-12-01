import type { CityData, Vec2 } from "./city.ts";
import {
  BLOCKADE_KEEPOUT,
  distanceToSegment,
  insidePerimeter,
  isBlockade,
  nearBlockade,
} from "./perimeter.ts";
import type { CollisionWorld } from "./physics.ts";
import { BOT_ROAD_KINDS, type RoadGraph } from "./roadGraph.ts";

export const DROPOFF_CLEARANCE = 3;
export const MAX_DROPOFF_MOVE = 60;
const KERB_CAB_RADIUS = 2.5;
const SAMPLE_STEP = 1;
const WATER_STEP = 2;
const OPEN_SPOT_REACH = 30;
const SNAP_SLACK = 0.5;

export type DropoffCity = Pick<CityData, "landmarks" | "roads" | "bounds" | "props">;

interface Lane {
  a: Vec2;
  b: Vec2;
  halfWidth: number;
}

interface Candidate {
  point: Vec2;
  distance: number;
}

class DropoffSite {
  private readonly lanes: Lane[];
  private readonly blockades: DropoffCity["props"];

  constructor(
    private readonly city: DropoffCity,
    private readonly world: CollisionWorld,
    private readonly graph: RoadGraph,
  ) {
    this.blockades = city.props.filter(isBlockade);
    this.lanes = city.roads
      .filter((road) => BOT_ROAD_KINDS.has(road.kind))
      .flatMap((road) =>
        road.points.slice(1).map((b, i) => ({ a: road.points[i]!, b, halfWidth: road.width / 2 })),
      )
      .filter(({ a, b }) => a[0] !== b[0] || a[1] !== b[1]);
  }

  pointFor(landmark: Vec2): Vec2 | null {
    if (this.accepts(landmark, landmark, OPEN_SPOT_REACH)) return landmark;
    const lanes = this.lanes
      .map((lane) => ({
        lane,
        distance: distanceToSegment(landmark[0], landmark[1], lane.a, lane.b) - lane.halfWidth,
      }))
      .filter(({ distance }) => distance <= MAX_DROPOFF_MOVE)
      .sort((p, q) => p.distance - q.distance);
    let best: Candidate | undefined;
    for (const { lane, distance } of lanes) {
      if (best && distance >= best.distance) break;
      for (const candidate of laneCandidates(lane, landmark)) {
        if (best && candidate.distance >= best.distance) break;
        if (!this.accepts(candidate.point, landmark, lane.halfWidth + SNAP_SLACK)) continue;
        best = candidate;
        break;
      }
    }
    return best?.point ?? null;
  }

  private accepts(point: Vec2, landmark: Vec2, reach: number): boolean {
    return (
      this.fits(point, landmark) &&
      this.isRouted(point, reach) &&
      !this.crossesDeepWater(landmark, point)
    );
  }

  private fits(point: Vec2, landmark: Vec2): boolean {
    const [x, y] = point;
    return (
      Math.hypot(x - landmark[0], y - landmark[1]) <= MAX_DROPOFF_MOVE &&
      insidePerimeter(this.city.bounds, x, y, BLOCKADE_KEEPOUT) &&
      !nearBlockade(this.blockades, x, y) &&
      !this.world.isBlocked(x, y, DROPOFF_CLEARANCE) &&
      !this.world.isInWater(x, y)
    );
  }

  private crossesDeepWater(from: Vec2, to: Vec2): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / WATER_STEP));
    for (let i = 0; i <= steps; i++) {
      const x = from[0] + ((to[0] - from[0]) * i) / steps;
      const y = from[1] + ((to[1] - from[1]) * i) / steps;
      if (this.world.isSubmerged(x, y, Infinity)) return true;
    }
    return false;
  }

  private isRouted(point: Vec2, reach: number): boolean {
    const snap = this.graph.snap(point[0], point[1]);
    return snap !== undefined && snap.distance <= reach && this.graph.isClear(point, snap.point);
  }
}

function laneCandidates(lane: Lane, landmark: Vec2): Candidate[] {
  const { a, b, halfWidth } = lane;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / length;
  const uy = (b[1] - a[1]) / length;
  const kerb = Math.max(0, halfWidth - KERB_CAB_RADIUS);
  const offsets = kerb > 0 ? [-kerb, -kerb / 2, 0, kerb / 2, kerb] : [0];
  const steps = Math.max(1, Math.ceil(length / SAMPLE_STEP));
  const candidates: Candidate[] = [];
  for (let i = 0; i <= steps; i++) {
    const along = (length * i) / steps;
    for (const offset of offsets) {
      const point: Vec2 = [a[0] + ux * along - uy * offset, a[1] + uy * along + ux * offset];
      const distance = Math.hypot(point[0] - landmark[0], point[1] - landmark[1]);
      if (distance <= MAX_DROPOFF_MOVE) candidates.push({ point, distance });
    }
  }
  return candidates.sort((p, q) => p.distance - q.distance);
}

export function dropoffPoints(
  city: DropoffCity,
  world: CollisionWorld,
  graph: RoadGraph,
): (Vec2 | null)[] {
  const site = new DropoffSite(city, world, graph);
  return city.landmarks.map((landmark) => site.pointFor(landmark.position));
}
