import type { CityData, Vec2 } from "./city.ts";
import { CUSTOMERS } from "./constants.ts";
import type { LatLon } from "./landmarkSolids.ts";
import { distanceToSegment } from "./perimeter.ts";
import { wrapAngle } from "./physics.ts";
import type { RoadGraph } from "./roadGraph.ts";

export interface LandmarkViewpoint {
  landmark: string;
  at: LatLon;
  heading: number;
}

export interface ViewpointApproach {
  landmark: number;
  stop: number;
}

export const LANDMARK_VIEWPOINTS: Record<string, readonly LandmarkViewpoint[]> = {
  london: [
    { landmark: "big-ben", at: { lat: 51.503261, lon: -0.126023 }, heading: 276 },
    { landmark: "big-ben", at: { lat: 51.500847, lon: -0.121784 }, heading: 177 },
    { landmark: "london-eye", at: { lat: 51.504801, lon: -0.116512 }, heading: 241 },
  ],
};

export const VIEWPOINT_ROUTE = {
  minLead: 120,
  maxLead: 250,
  snap: 15,
  pass: 15,
  turn: 30,
} as const;

const EARTH_RADIUS = 6_371_008.8;
const DEG = Math.PI / 180;

export function projectLatLon(origin: LatLon, point: LatLon): Vec2 {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return [(point.lon - origin.lon) * metresPerDegLon, (point.lat - origin.lat) * metresPerDegLat];
}

function pathLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  }
  return total;
}

export function passesFacing(route: readonly Vec2[], at: Vec2, heading: number): boolean {
  const limit = VIEWPOINT_ROUTE.turn * DEG;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!;
    const b = route[i]!;
    if (a[0] === b[0] && a[1] === b[1]) continue;
    if (distanceToSegment(at[0], at[1], a, b) > VIEWPOINT_ROUTE.pass) continue;
    const travel = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (Math.abs(wrapAngle(travel - heading * DEG)) <= limit) return true;
  }
  return false;
}

export function viewpointApproaches(
  city: Pick<CityData, "origin" | "landmarks" | "spawnPoints">,
  graph: Pick<RoadGraph, "snap" | "path">,
  dropoffs: readonly (Vec2 | null)[],
  viewpoints: readonly LandmarkViewpoint[],
): ViewpointApproach[] {
  return viewpoints.flatMap((viewpoint) => {
    const landmark = city.landmarks.findIndex((candidate) => candidate.id === viewpoint.landmark);
    const dropoff = dropoffs[landmark];
    if (landmark === -1 || !dropoff) return [];
    const at = projectLatLon(city.origin, viewpoint.at);
    const snap = graph.snap(at[0], at[1]);
    if (!snap || snap.distance > VIEWPOINT_ROUTE.snap) return [];
    const nearby = city.spawnPoints
      .map((position, stop) => ({
        stop,
        position,
        gap: Math.hypot(position[0] - at[0], position[1] - at[1]),
      }))
      .filter(
        ({ position, gap }) =>
          gap <= VIEWPOINT_ROUTE.maxLead &&
          Math.hypot(position[0] - dropoff[0], position[1] - dropoff[1]) >=
            CUSTOMERS.minFareDistance,
      )
      .sort((p, q) => p.gap - q.gap);
    for (const { stop, position } of nearby) {
      const lead = graph.path(position, at);
      if (!lead) continue;
      const length = pathLength(lead);
      if (length < VIEWPOINT_ROUTE.minLead || length > VIEWPOINT_ROUTE.maxLead) continue;
      const route = graph.path(position, dropoff);
      if (route && passesFacing([...route, dropoff], at, viewpoint.heading)) {
        return [{ landmark, stop }];
      }
    }
    return [];
  });
}
