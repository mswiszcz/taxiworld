import type { Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import type { ScatterKind } from "./scatter.ts";
import { SIGNAL_CYCLE, type SignalPlan } from "./signals.ts";
import {
  ZEBRA_LENGTH,
  isContinuation,
  isTrueCrossing,
  outgoingArms,
  type Junction,
  type OutgoingArm,
  type ZebraCrossing,
} from "./streetMarkings.ts";

export interface FurnitureSite {
  place(kind: ScatterKind, position: Vec2, heading: number, signal?: SignalPlan): boolean;
  placeRun(kind: ScatterKind, positions: readonly Vec2[], heading: number): boolean;
  unobstructed(kind: ScatterKind, positions: readonly Vec2[], heading: number): Vec2[];
  buildingAlong(x: number, y: number, nx: number, ny: number, reach: number): number | undefined;
  standOff(kind: ScatterKind): number;
}

const APPROACH_ROADS = new Set(["major", "minor"]);
const STOP_REACH = 7;
const MIN_ARM_SLACK = 2;
const SIGNAL_PAVEMENT = 1.2;
const PLATE_PAVEMENT = 1.2;
const RAIL_PAVEMENT = 2.4;
const RAIL_GAP = 1.2;
export const RAIL_PITCH = 2.05;
const RAIL_MIN_PIECES = 3;
const RAIL_EXTRA_PIECES = 3;
const MAJOR_ARMS = 3;
const MAJOR_ARMS_AT_CROSSROADS = 2;
const CROSSROADS = 4;
const SLIDES = [0, 1.5, 3];
const SAME_AXIS = 0.7;
const SIGNAL_SALT = 61;
const PLATE_SALT = 62;
const RAIL_SALT = 63;

function approaches(junction: Junction, arms: readonly OutgoingArm[]): OutgoingArm[] {
  const reach = junction.clearance + STOP_REACH + MIN_ARM_SLACK;
  return arms.filter(
    (arm) =>
      arm.inbound &&
      !arm.road.bridge &&
      APPROACH_ROADS.has(arm.road.kind) &&
      cumulativeLengths(arm.path).at(-1)! >= reach,
  );
}

function signalised(arms: readonly OutgoingArm[]): boolean {
  const major = arms.filter((arm) => arm.road.kind === "major").length;
  return major >= MAJOR_ARMS || (arms.length >= CROSSROADS && major >= MAJOR_ARMS_AT_CROSSROADS);
}

function kerbSpot(
  site: FurnitureSite,
  kind: ScatterKind,
  junction: Junction,
  arm: OutgoingArm,
  side: 1 | -1,
  pavement: number,
  signal?: SignalPlan,
): void {
  const lengths = cumulativeLengths(arm.path);
  const lateral = arm.half + site.standOff(kind);
  for (const slide of SLIDES) {
    const reach = junction.clearance + STOP_REACH + slide;
    if (reach > lengths.at(-1)! - MIN_ARM_SLACK) return;
    const [px, py] = pointAlong(arm.path, lengths, reach);
    const [ux, uy] = tangentAt(arm.path, lengths, reach);
    const sx = uy * side;
    const sy = -ux * side;
    const x = px + sx * lateral;
    const y = py + sy * lateral;
    if (site.buildingAlong(x, y, sx, sy, pavement) !== undefined) return;
    if (site.place(kind, [x, y], Math.atan2(uy, ux), signal)) return;
  }
}

function placeSignals(site: FurnitureSite, junction: Junction, arms: readonly OutgoingArm[]): void {
  const [jx, jy] = junction.point;
  const offset = hash2(jx, jy, SIGNAL_SALT) * SIGNAL_CYCLE;
  const inbound = approaches(junction, arms);
  const reference = inbound[0];
  for (const arm of inbound) {
    const group = Math.abs(arm.ux * reference!.ux + arm.uy * reference!.uy) > SAME_AXIS ? 0 : 1;
    kerbSpot(site, "traffic_light", junction, arm, 1, SIGNAL_PAVEMENT, { offset, group });
  }
}

function placePlate(site: FurnitureSite, junction: Junction, arms: readonly OutgoingArm[]): void {
  const named = approaches(junction, arms).filter((arm) => arm.road.name);
  if (named.length === 0) return;
  const [jx, jy] = junction.point;
  const arm = named[Math.floor(hash2(jx, jy, PLATE_SALT) * named.length)]!;
  kerbSpot(site, "street_sign", junction, arm, -1, PLATE_PAVEMENT);
}

function placeRails(site: FurnitureSite, crossing: ZebraCrossing): void {
  const { centre, tangent, kerbs, bridge } = crossing;
  if (bridge) return;
  const [tx, ty] = tangent;
  const heading = Math.atan2(ty, tx);
  const stand = site.standOff("guard_rail");
  kerbs.forEach((kerb, index) => {
    const outward = index === 0 ? -1 : 1;
    const lateral = kerb + outward * stand;
    const pieces =
      RAIL_MIN_PIECES +
      Math.floor(hash2(centre[0], centre[1], RAIL_SALT + index) * RAIL_EXTRA_PIECES);
    for (const flank of [-1, 1]) {
      const run: Vec2[] = [];
      for (let i = 0; i < pieces; i++) {
        const along = flank * (ZEBRA_LENGTH / 2 + RAIL_GAP + RAIL_PITCH * (i + 0.5));
        run.push([centre[0] + tx * along - ty * lateral, centre[1] + ty * along + tx * lateral]);
      }
      const wall = run.findIndex(
        ([x, y]) =>
          site.buildingAlong(x, y, -ty * outward, tx * outward, RAIL_PAVEMENT) !== undefined,
      );
      const open = site.unobstructed("guard_rail", wall < 0 ? run : run.slice(0, wall), heading);
      site.placeRun("guard_rail", open, heading);
    }
  });
}

export function placeJunctionFurniture(site: FurnitureSite, junctions: Iterable<Junction>): void {
  for (const junction of junctions) {
    if (!isTrueCrossing(junction) || isContinuation(junction)) continue;
    const arms = outgoingArms(junction);
    if (signalised(arms)) placeSignals(site, junction, arms);
    placePlate(site, junction, arms);
  }
}

export function placeCrossingRails(site: FurnitureSite, crossings: readonly ZebraCrossing[]): void {
  for (const crossing of crossings) placeRails(site, crossing);
}
