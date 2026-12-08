import {
  decodeHeights,
  encodeHeights,
  pointInPolygon,
  type CityData,
  type LatLon,
  type Terrain,
  type Vec2,
} from "@taxiworld/shared";
import type { CityConfig } from "../cities.ts";
import type { Bounds, OsmMember, OsmNode, OsmRelation, OsmWay, Tags } from "../osm.ts";

export const METRES_PER_DEGREE = (6_371_008.8 * Math.PI) / 180;

export const toLatLon = ([x, y]: Vec2): LatLon => ({
  lat: y / METRES_PER_DEGREE,
  lon: x / METRES_PER_DEGREE,
});

function boundsOf(points: Vec2[]): Bounds {
  const coords = points.map(toLatLon);
  return {
    minlat: Math.min(...coords.map((c) => c.lat)),
    minlon: Math.min(...coords.map((c) => c.lon)),
    maxlat: Math.max(...coords.map((c) => c.lat)),
    maxlon: Math.max(...coords.map((c) => c.lon)),
  };
}

export function buildNode(id: number, tags: Tags, at: Vec2): OsmNode {
  return { type: "node", id, tags, ...toLatLon(at) };
}

export function buildWay(id: number, tags: Tags, points: Vec2[]): OsmWay {
  return { type: "way", id, tags, bounds: boundsOf(points), geometry: points.map(toLatLon) };
}

export function buildRelation(
  id: number,
  tags: Tags,
  members: { role: string; points: Vec2[] }[],
): OsmRelation {
  return {
    type: "relation",
    id,
    tags: { type: "multipolygon", ...tags },
    bounds: boundsOf(members.flatMap((m) => m.points)),
    members: members.map((m, i): OsmMember => ({
      type: "way",
      ref: id * 100 + i,
      role: m.role,
      geometry: m.points.map(toLatLon),
    })),
  };
}

export function square(cx: number, cy: number, half: number): Vec2[] {
  return [
    [cx - half, cy - half],
    [cx + half, cy - half],
    [cx + half, cy + half],
    [cx - half, cy + half],
    [cx - half, cy - half],
  ];
}

export function buildConfig(halfExtent: number, overrides: Partial<CityConfig> = {}): CityConfig {
  const half = halfExtent / METRES_PER_DEGREE;
  return {
    id: "testville",
    name: "Testville",
    bbox: { south: -half, west: -half, north: half, east: half },
    expectWater: false,
    verticalScale: 3,
    featuredLandmarks: [],
    ...overrides,
  };
}

export function flatTerrain(bounds: CityData["bounds"], cellSize = 8): Terrain {
  const cols = Math.ceil((bounds.maxX - bounds.minX) / cellSize) + 1;
  const rows = Math.ceil((bounds.maxY - bounds.minY) / cellSize) + 1;
  return {
    cellSize,
    cols,
    rows,
    minX: bounds.minX,
    minY: bounds.minY,
    waterLevel: 0,
    heights: encodeHeights(new Float32Array(cols * rows)),
  };
}

export function waterTerrain(bounds: CityData["bounds"], water: Vec2[], level: number): Terrain {
  const terrain = flatTerrain(bounds);
  const heights = decodeHeights(terrain.heights);
  heights.forEach((_, i) => {
    const x = terrain.minX + (i % terrain.cols) * terrain.cellSize;
    const y = terrain.minY + Math.floor(i / terrain.cols) * terrain.cellSize;
    if (pointInPolygon(x, y, water)) heights[i] = level;
  });
  return { ...terrain, waterLevel: level, heights: encodeHeights(heights) };
}
