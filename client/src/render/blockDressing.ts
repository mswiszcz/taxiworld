import type { Road, Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, dedupe, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import type { ScatterKind } from "./scatter.ts";
import type { ZebraCrossing } from "./streetMarkings.ts";

export interface Placement {
  kind: ScatterKind;
  position: Vec2;
  heading: number;
}

export interface DressingSite {
  placeCluster(pieces: readonly Placement[]): boolean;
  pavementDepth(x: number, y: number, nx: number, ny: number): number;
  waterAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined;
  reserve(position: Vec2, radius: number): void;
  standOff(kind: ScatterKind): number;
}

export const LANDING_RADIUS = 2.4;
const LANDING_REACH = 1.5;

export const zebraLandings = (crossings: readonly ZebraCrossing[]): Vec2[] =>
  crossings.flatMap(({ centre, tangent, kerbs, bridge }) =>
    bridge
      ? []
      : kerbs.map((kerb, index): Vec2 => {
          const lateral = kerb + (index === 0 ? -1 : 1) * LANDING_REACH;
          return [centre[0] - tangent[1] * lateral, centre[1] + tangent[0] * lateral];
        }),
  );

export function reserveLandings(site: DressingSite, crossings: readonly ZebraCrossing[]): void {
  for (const landing of zebraLandings(crossings)) site.reserve(landing, LANDING_RADIUS);
}

const EMBANKMENT_ROADS: readonly Road["kind"][] = ["major", "minor"];
const EMBANKMENT_PITCH = 12;
const EMBANKMENT_STEP = 4;
const EMBANKMENT_START = 6;
const EMBANKMENT_REACH = 14;
const EMBANKMENT_MIN_WALK = 4.8;
const EMBANKMENT_BENCH_SETBACK = 0.7;
const EMBANKMENT_KEEP = 0.9;
const EMBANKMENT_SALT = 74;

export function dressEmbankment(site: DressingSite, road: Road, density: number): void {
  if (road.bridge || !EMBANKMENT_ROADS.includes(road.kind)) return;
  const line = dedupe(road.points);
  if (line.length < 2) return;
  const lengths = cumulativeLengths(line);
  const total = lengths.at(-1)!;
  const half = road.width / 2;
  const keep = EMBANKMENT_KEEP * Math.min(1, density * 1.6);
  const at = (s: number, side: number, lateral: number) => {
    const [px, py] = pointAlong(line, lengths, s);
    const [tx, ty] = tangentAt(line, lengths, s);
    return { x: px - ty * side * lateral, y: py + tx * side * lateral, tx, ty };
  };
  for (let s = EMBANKMENT_START; s + EMBANKMENT_STEP < total - 2; s += EMBANKMENT_PITCH) {
    for (const side of [1, -1]) {
      const edge = at(s, side, half);
      if (hash2(edge.x, edge.y, EMBANKMENT_SALT) >= keep) continue;
      const toWater = [-edge.ty * side, edge.tx * side] as const;
      const water = site.waterAlong(edge.x, edge.y, toWater[0], toWater[1], EMBANKMENT_REACH);
      if (water === undefined || water < EMBANKMENT_MIN_WALK) continue;
      const toRoad = (tx: number, ty: number) => Math.atan2(-tx * side, ty * side);
      const lamp = at(s, side, half + site.standOff("lamp_post"));
      const bench = at(s + EMBANKMENT_STEP, side, half + water - EMBANKMENT_BENCH_SETBACK);
      site.placeCluster([
        { kind: "lamp_post", position: [lamp.x, lamp.y], heading: toRoad(lamp.tx, lamp.ty) },
        {
          kind: "bench",
          position: [bench.x, bench.y],
          heading: toRoad(bench.tx, bench.ty),
        },
      ]);
    }
  }
}
