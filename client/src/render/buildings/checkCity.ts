import { readFileSync } from "node:fs";
import {
  CollisionWorld,
  decodeHeights,
  type CityData,
  type CityId,
  type Vec2,
} from "@taxiworld/shared";
import { buildCityGeometry, type BuildingDecor, type CitySurface } from "../cityGeometry.ts";
import { CITY_QUALITY } from "../cityQuality.ts";
import { LONDON_LANDMARKS, planLandmarks } from "../landmarks.ts";
import type { QualityProfile } from "../quality.ts";
import { mainRiver, waterExits } from "../river.ts";
import { blocksGeometry, exitRects, outskirtBlocks } from "../skyline.ts";
import { meshHeight } from "../terrainGeometry.ts";
import { ringCentroid } from "../cityMath.ts";
import { checkPieces, type CheckInput, type Defect, type Piece, type Point3 } from "./check.ts";

export type ProfileName = QualityProfile["name"];
export const PROFILES: readonly ProfileName[] = ["desktop", "phone", "low"];

export interface CityScene {
  city: CityData;
  surface: CitySurface;
}

export type StreetDrawing = CheckInput & { pieces: Piece[] };

export function loadScene(id: CityId): CityScene {
  const city = JSON.parse(
    readFileSync(new URL(`../../../../shared/data/${id}.json`, import.meta.url), "utf8"),
  ) as CityData;
  const world = new CollisionWorld(city);
  const heights = decodeHeights(city.terrain.heights);
  return {
    city,
    surface: {
      surfaceHeight: (x, y) => meshHeight(city.terrain, heights, x, y),
      terrainHeight: (x, y) => world.terrainHeight(x, y),
      deckHeight: (x, y) => world.deckHeight(x, y),
      waterLevel: () => city.terrain.waterLevel,
    },
  };
}

export function drawCity(
  city: Pick<CityData, "buildings" | "roads">,
  surface: CitySurface,
  decor: BuildingDecor = {},
): StreetDrawing {
  const pieces: Piece[] = [];
  const slices: (readonly Vec2[])[] = [];
  buildCityGeometry({ buildings: city.buildings, roads: city.roads, areas: [] }, surface, {
    ...decor,
    record: (building, { kind, geometry, slice }) => {
      pieces.push({ building, kind, geometry, slice: slice?.id });
      if (slice) slices[slice.id] = slice.ring;
    },
  });
  const footprints = city.buildings.map(({ footprint }, index) =>
    decor.hidden?.has(index) ? [] : footprint,
  );
  return {
    pieces,
    footprints,
    slices: Array.from(slices, (ring) => ring ?? []),
    terrainAt: surface.surfaceHeight,
  };
}

export function drawStreets({ city, surface }: CityScene, profile: ProfileName): StreetDrawing {
  const plan = planLandmarks(city, LONDON_LANDMARKS, surface.surfaceHeight);
  return drawCity(city, surface, {
    hidden: plan.hidden,
    restyled: plan.restyled,
    detail: CITY_QUALITY[profile].detail,
  });
}

export function drawProfile(
  scene: CityScene,
  profile: ProfileName,
  streets: StreetDrawing = drawStreets(scene, profile),
): CheckInput {
  const { city, surface } = scene;
  const settings = CITY_QUALITY[profile];
  const { footprints, slices } = streets;
  const pieces = [...streets.pieces];
  const river = mainRiver(city.areas);
  const exits = river
    ? exitRects(waterExits(river.polygon, city.bounds), city.bounds, settings.outskirts)
    : [];
  const blocks = outskirtBlocks(city.bounds, settings.outskirts, exits);
  const offset = city.buildings.length;
  blocksGeometry(blocks, surface.surfaceHeight, settings.outskirtRoofs, (block, piece) =>
    pieces.push({ building: offset + block, kind: piece.kind, geometry: piece.geometry }),
  );
  const rings = [
    ...footprints,
    ...blocks.map(({ rect: { minX, minY, maxX, maxY } }): Vec2[] => [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
    ]),
  ];
  return { pieces, footprints: rings, slices, terrainAt: surface.surfaceHeight };
}

export function checkProfile(
  scene: CityScene,
  profile: ProfileName,
  streets?: StreetDrawing,
): Defect[] {
  return checkPieces(drawProfile(scene, profile, streets));
}

const VIEW_DISTANCE = 14;
const VIEW_RISE = 8;

export function cameraUrl(
  surface: CitySurface,
  id: CityId,
  profile: ProfileName,
  ring: readonly Vec2[],
  [x, y, h]: Point3,
): string {
  const [cx, cy] = ring.length > 0 ? ringCentroid(ring) : [x - 1, y - 1];
  const length = Math.hypot(x - cx, y - cy) || 1;
  const ex = x + ((x - cx) / length) * VIEW_DISTANCE;
  const ey = y + ((y - cy) / length) * VIEW_DISTANCE;
  const eye = h + VIEW_RISE;
  const degrees = (radians: number) => ((radians * 180) / Math.PI).toFixed(0);
  const params = new URLSearchParams({
    city: id,
    profile,
    x: ex.toFixed(1),
    y: ey.toFixed(1),
    h: Math.max(0.5, eye - surface.surfaceHeight(ex, ey)).toFixed(1),
    yaw: degrees(Math.atan2(y - ey, x - ex)),
    pitch: degrees(Math.atan2(-VIEW_RISE, VIEW_DISTANCE)),
  });
  return `/dev/city-editor.html?${params}`;
}
