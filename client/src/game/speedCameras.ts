import { pointInPolygon, type CityData, type CollisionWorld, type Vec2 } from "@taxiworld/shared";
import { podiumKeepouts } from "./podiumLayout.ts";

export type SpeedCameraMount = "wall" | "parapet";

export interface SpeedCameraSite {
  id: number;
  mount: SpeedCameraMount;
  /** World [x, y] where the camera bracket/stanchion is mounted (wall face or outboard parapet). */
  anchor: Vec2;
  /** World [x, y] centerline point on the road where calibration stripes and trigger sit. */
  roadPoint: Vec2;
  /** World heading (radians) that model +X faces (pointing toward the road). */
  mountHeading: number;
  /** Road segment direction (radians). */
  roadHeading: number;
  roadHalfWidth: number;
  groundZ: number;
  /** Vertical offset above `groundZ` (5.0 m for wall-mounted, 0 m for grounded parapet post). */
  mountHeight: number;
  label: string;
}

export interface SpeedCameraFlash {
  site: SpeedCameraSite;
  mph: number;
  label: string;
}

export const SPEED_CAMERA_THRESHOLD_MPH = 65;
export const SPEED_CAMERA_COOLDOWN_S = 15;
export const SPEED_CAMERA_GLOBAL_COOLDOWN_S = 3;
export const SPEED_CAMERA_TRIGGER_RADIUS_PAD = 2.0;
export const SPEED_CAMERA_HEIGHT_TOLERANCE = 4.5;
export const SPEED_CAMERA_WALL_HEIGHT = 5.0;
export const SPEED_CAMERA_PARAPET_OFFSET = 0.65;
export const MAX_SPEED_CAMERAS = 10;

const MIN_WALL_SEGMENT_LENGTH = 32;
const MIN_PARAPET_SEGMENT_LENGTH = 45;
const MIN_CAMERA_SPACING = 180;
const RAMP_KEEPOUT_RADIUS = 20;
const PODIUM_KEEPOUT_RADIUS = 45;
const MIN_BUILDING_HEIGHT = 7.5;
const MIN_WALL_EDGE_LENGTH = 4.0;
const MIN_WALL_CLEARANCE = 1.5;
const MAX_WALL_CLEARANCE = 9.5;
const MIN_FACING_DOT = 0.65;
const LANDMARK_BONUS_RADIUS = 220;
const LANDMARK_LABEL_RADIUS = 160;
const MAX_CROSSING_STEP = 18;
const CORE_TRIGGER_HALF_ALONG = 4.5;

export type SpeedCameraCity = Pick<CityData, "roads" | "buildings" | "landmarks" | "props">;

export type SpeedCameraWorld = Pick<CollisionWorld, "groundHeight" | "insideBuilding">;

interface Candidate extends Omit<SpeedCameraSite, "id"> {
  score: number;
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; t: number; dist: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) {
    return { x: ax, y: ay, t: 0, dist: Math.hypot(px - ax, py - ay) };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const x = ax + dx * t;
  const y = ay + dy * t;
  return { x, y, t, dist: Math.hypot(px - x, py - y) };
}

function nearestLandmark(
  x: number,
  y: number,
  landmarks: readonly CityData["landmarks"][number][],
): { name: string; distance: number } | undefined {
  let best: { name: string; distance: number } | undefined;
  for (const landmark of landmarks) {
    const distance = Math.hypot(landmark.position[0] - x, landmark.position[1] - y);
    if (!best || distance < best.distance) {
      best = { name: landmark.name, distance };
    }
  }
  return best;
}

function cameraLabel(
  roadName: string | undefined,
  x: number,
  y: number,
  landmarks: readonly CityData["landmarks"][number][],
): string {
  const trimmed = roadName?.trim();
  if (trimmed) return trimmed.toUpperCase();
  const nearby = nearestLandmark(x, y, landmarks);
  if (nearby && nearby.distance <= LANDMARK_LABEL_RADIUS) {
    return nearby.name.toUpperCase();
  }
  return "LONDON SPEED TRAP";
}

function isNearKeepout(
  x: number,
  y: number,
  ramps: readonly Vec2[],
  podiumSpots: readonly { position: Vec2 }[],
): boolean {
  for (const ramp of ramps) {
    if (Math.hypot(x - ramp[0], y - ramp[1]) < RAMP_KEEPOUT_RADIUS) return true;
  }
  for (const spot of podiumSpots) {
    if (Math.hypot(x - spot.position[0], y - spot.position[1]) < PODIUM_KEEPOUT_RADIUS) {
      return true;
    }
  }
  return false;
}

function findWallAnchor(
  roadPoint: Vec2,
  roadHalfWidth: number,
  groundZ: number,
  city: Pick<CityData, "buildings">,
  world: SpeedCameraWorld,
): { anchor: Vec2; mountHeading: number; clearance: number } | undefined {
  const minClearance = roadHalfWidth + MIN_WALL_CLEARANCE;
  const maxClearance = roadHalfWidth + MAX_WALL_CLEARANCE;
  let best: { anchor: Vec2; mountHeading: number; clearance: number } | undefined;

  for (const building of city.buildings) {
    if (building.height < MIN_BUILDING_HEIGHT) continue;
    if (building.base + building.height < groundZ + MIN_BUILDING_HEIGHT) continue;
    const fp = building.footprint;
    if (fp.length < 3) continue;

    for (let i = 0; i < fp.length; i++) {
      const p = fp[i]!;
      const q = fp[(i + 1) % fp.length]!;
      const edgeLen = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (edgeLen < MIN_WALL_EDGE_LENGTH) continue;

      const hit = closestPointOnSegment(roadPoint[0], roadPoint[1], p[0], p[1], q[0], q[1]);
      if (hit.t < 0.2 || hit.t > 0.8) continue;
      if (hit.dist < minClearance || hit.dist > maxClearance) continue;

      // Unit edge tangent and two candidate normals; pick the outward one toward roadPoint.
      const tx = (q[0] - p[0]) / edgeLen;
      const ty = (q[1] - p[1]) / edgeLen;
      let nx = -ty;
      let ny = tx;
      const toRoadX = roadPoint[0] - hit.x;
      const toRoadY = roadPoint[1] - hit.y;
      if (nx * toRoadX + ny * toRoadY < 0) {
        nx = -nx;
        ny = -ny;
      }

      const dot = (nx * toRoadX + ny * toRoadY) / (hit.dist || 1);
      if (dot < MIN_FACING_DOT) continue;

      // Ensure the chosen side is strictly outside this building and outside all buildings.
      if (pointInPolygon(hit.x + nx * 0.5, hit.y + ny * 0.5, fp)) continue;
      if (world.insideBuilding(hit.x + nx * 1.2, hit.y + ny * 1.2)) continue;

      if (!best || hit.dist < best.clearance) {
        best = {
          anchor: [hit.x, hit.y],
          mountHeading: Math.atan2(ny, nx),
          clearance: hit.dist,
        };
      }
    }
  }

  return best;
}

/**
 * Plans non-destructible, non-blocking UK GATSO speed camera placements along major straightaways
 * and bridge parapets. Wall cameras attach flush to tall building walls at z = +5.0 m; bridge
 * parapet cameras mount strictly outboard of solid parapet rails with high overhead arms.
 */
export function planSpeedCameras(
  city: SpeedCameraCity,
  world: SpeedCameraWorld,
): SpeedCameraSite[] {
  const ramps = (city.props ?? [])
    .filter((prop) => prop.kind === "ramp")
    .map((prop) => prop.position);
  const podiumSpots = podiumKeepouts(city);
  const candidates: Candidate[] = [];

  for (const road of city.roads) {
    if (road.kind !== "major") continue;
    if (road.bridge && (road.parapets === false || road.cantilever !== undefined)) continue;

    const minLength = road.bridge ? MIN_PARAPET_SEGMENT_LENGTH : MIN_WALL_SEGMENT_LENGTH;
    const halfWidth = road.width / 2;

    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1]!;
      const b = road.points[i]!;
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < minLength) continue;

      const roadPoint: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (isNearKeepout(roadPoint[0], roadPoint[1], ramps, podiumSpots)) continue;

      const roadHeading = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const groundZ = world.groundHeight(roadPoint[0], roadPoint[1]);
      const landmark = nearestLandmark(roadPoint[0], roadPoint[1], city.landmarks);
      const landmarkBonus = landmark && landmark.distance <= LANDMARK_BONUS_RADIUS ? 120 : 0;
      const nameBonus = road.name?.trim() ? 25 : 0;
      const label = cameraLabel(road.name, roadPoint[0], roadPoint[1], city.landmarks);

      if (road.bridge) {
        // Pick one outboard side perpendicular to the bridge deck, strictly outside the parapet.
        const nx = -Math.sin(roadHeading);
        const ny = Math.cos(roadHeading);
        const offset = halfWidth + SPEED_CAMERA_PARAPET_OFFSET;
        const anchor: Vec2 = [roadPoint[0] + nx * offset, roadPoint[1] + ny * offset];
        if (world.insideBuilding(anchor[0], anchor[1])) continue;
        candidates.push({
          mount: "parapet",
          anchor,
          roadPoint,
          mountHeading: Math.atan2(-ny, -nx),
          roadHeading,
          roadHalfWidth: halfWidth,
          groundZ,
          mountHeight: 0,
          label,
          score: segLen + landmarkBonus + 90 + nameBonus,
        });
      } else {
        const wall = findWallAnchor(roadPoint, halfWidth, groundZ, city, world);
        if (!wall) continue;
        candidates.push({
          mount: "wall",
          anchor: wall.anchor,
          roadPoint,
          mountHeading: wall.mountHeading,
          roadHeading,
          roadHalfWidth: halfWidth,
          groundZ,
          mountHeight: SPEED_CAMERA_WALL_HEIGHT,
          label,
          score: segLen + landmarkBonus + nameBonus,
        });
      }
    }
  }

  candidates.sort((p, q) => q.score - p.score);
  const selected: SpeedCameraSite[] = [];

  for (const candidate of candidates) {
    if (selected.length >= MAX_SPEED_CAMERAS) break;
    const tooClose = selected.some(
      (existing) =>
        Math.hypot(
          existing.roadPoint[0] - candidate.roadPoint[0],
          existing.roadPoint[1] - candidate.roadPoint[1],
        ) < MIN_CAMERA_SPACING,
    );
    if (tooClose) continue;
    selected.push({
      id: selected.length,
      mount: candidate.mount,
      anchor: candidate.anchor,
      roadPoint: candidate.roadPoint,
      mountHeading: candidate.mountHeading,
      roadHeading: candidate.roadHeading,
      roadHalfWidth: candidate.roadHalfWidth,
      groundZ: candidate.groundZ,
      mountHeight: candidate.mountHeight,
      label: candidate.label,
    });
  }

  return selected;
}

/** Tracks high-speed passes over planned speed camera trip lines with per-camera & global cooldowns. */
export class SpeedCameraTracker {
  private prevX: number | undefined;
  private prevY: number | undefined;
  private lastGlobalAt = -Infinity;
  private readonly lastCameraAt = new Map<number, number>();

  constructor(private readonly sites: readonly SpeedCameraSite[]) {}

  reset(): void {
    this.prevX = undefined;
    this.prevY = undefined;
    this.lastGlobalAt = -Infinity;
    this.lastCameraAt.clear();
  }

  update(x: number, y: number, z: number, mph: number, now: number): SpeedCameraFlash | undefined {
    const prevX = this.prevX;
    const prevY = this.prevY;
    this.prevX = x;
    this.prevY = y;

    if (prevX === undefined || prevY === undefined) return undefined;
    if (mph < SPEED_CAMERA_THRESHOLD_MPH) return undefined;
    if (now - this.lastGlobalAt < SPEED_CAMERA_GLOBAL_COOLDOWN_S) return undefined;

    for (const site of this.sites) {
      const last = this.lastCameraAt.get(site.id) ?? -Infinity;
      if (now - last < SPEED_CAMERA_COOLDOWN_S) continue;
      if (Math.abs(z - site.groundZ) > SPEED_CAMERA_HEIGHT_TOLERANCE) continue;

      const cos = Math.cos(site.roadHeading);
      const sin = Math.sin(site.roadHeading);

      const dxCurr = x - site.roadPoint[0];
      const dyCurr = y - site.roadPoint[1];
      const currAlong = dxCurr * cos + dyCurr * sin;
      const currAcross = -dxCurr * sin + dyCurr * cos;

      if (Math.abs(currAcross) > site.roadHalfWidth + SPEED_CAMERA_TRIGGER_RADIUS_PAD) continue;

      const dxPrev = prevX - site.roadPoint[0];
      const dyPrev = prevY - site.roadPoint[1];
      const prevAlong = dxPrev * cos + dyPrev * sin;

      const crossedLine =
        prevAlong * currAlong <= 0 &&
        Math.max(Math.abs(prevAlong), Math.abs(currAlong)) <= MAX_CROSSING_STEP;
      const enteredZone =
        Math.abs(currAlong) <= CORE_TRIGGER_HALF_ALONG &&
        Math.abs(prevAlong) > CORE_TRIGGER_HALF_ALONG;

      if (!crossedLine && !enteredZone) continue;

      this.lastGlobalAt = now;
      this.lastCameraAt.set(site.id, now);
      return {
        site,
        mph: Math.round(mph),
        label: site.label,
      };
    }

    return undefined;
  }
}
