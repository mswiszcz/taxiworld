import type { Vec2 } from "./city.ts";

export interface LatLon {
  lat: number;
  lon: number;
}

const EARTH_RADIUS = 6_371_008.8;
const DEG = Math.PI / 180;

export function projectLatLon(origin: LatLon, point: LatLon): Vec2 {
  const metresPerDegLat = EARTH_RADIUS * DEG;
  const metresPerDegLon = metresPerDegLat * Math.cos(origin.lat * DEG);
  return [(point.lon - origin.lon) * metresPerDegLon, (point.lat - origin.lat) * metresPerDegLat];
}

export interface LandmarkSolid {
  landmark: string;
  model?: string;
  at: LatLon;
  heading: number;
  min: Vec2;
  max: Vec2;
  height: number;
}

const ST_MARTIN = { lat: 51.508827, lon: -0.127033 };

export const LANDMARK_SOLIDS: readonly LandmarkSolid[] = [
  {
    landmark: "westminster-abbey",
    model: "abbey_west_front",
    at: { lat: 51.499467, lon: -0.128552 },
    heading: 175.3,
    min: [-12, -16.95],
    max: [0.95, 16.95],
    height: 68,
  },
  {
    landmark: "st-martin-in-the-fields",
    model: "st_martin_steeple",
    at: ST_MARTIN,
    heading: 180,
    min: [-49.2, -12],
    max: [3, 12],
    height: 58,
  },
  {
    landmark: "piccadilly-circus",
    model: "eros_fountain",
    at: { lat: 51.50992, lon: -0.134082 },
    heading: -30,
    min: [-4.25, -4.25],
    max: [4.25, 4.25],
    height: 9.6,
  },
];

export function solidFootprint(solid: LandmarkSolid, project: (point: LatLon) => Vec2): Vec2[] {
  const [x, y] = project(solid.at);
  const angle = (solid.heading * Math.PI) / 180;
  const fx = Math.cos(angle);
  const fy = Math.sin(angle);
  const corner = (u: number, v: number): Vec2 => [x + u * fx - v * fy, y + u * fy + v * fx];
  const { min, max } = solid;
  return [
    corner(min[0], min[1]),
    corner(max[0], min[1]),
    corner(max[0], max[1]),
    corner(min[0], max[1]),
  ];
}
