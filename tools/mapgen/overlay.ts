import type {
  LatLon,
  RampProp,
  RoadKind,
  Shortcut,
  ShortcutGate,
  SmashableProp,
  Vec2,
} from "@taxiworld/shared";
import { polylineLength, round1, roundPoints } from "./geometry.ts";

export type BridgeOverlay =
  | {
      osmWay: number;
      width: number;
      trim?: [start: number, end: number];
      cantilever?: "start" | "end";
      cantileverHeight?: number;
    }
  | {
      line: Vec2[];
      width: number;
      name?: string;
      cantilever?: "start" | "end";
      cantileverHeight?: number;
    };

export interface RoadOverlay {
  line: Vec2[];
  kind: RoadKind;
  width: number;
  name?: string;
}

export type PassageOverlay = { width: number } & ({ osmWay: number } | { line: Vec2[] });

export interface ShortcutOverlay {
  id: string;
  name: string;
  path: Vec2[];
  gateWidth: number;
  checkpoints: number[];
  noSmash?: true;
  oneWay?: true;
  jump?: true;
}

export interface LandmarkEstate {
  landmark: string;
  polygon: readonly LatLon[];
  minHeight?: number;
  suppressOsmIds?: readonly number[];
}

export interface DebugMarker {
  label: string;
  point: Vec2;
}

export interface RampExclusion {
  position: Vec2;
  radius: number;
}

export interface CityOverlay {
  bridges: BridgeOverlay[];
  roads?: RoadOverlay[];
  passages: PassageOverlay[];
  props: (RampProp | SmashableProp)[];
  excludeRamps?: readonly RampExclusion[];
  excludeAdSlots?: readonly RampExclusion[];
  shortcuts: ShortcutOverlay[];
  keepWays?: readonly number[];
  protectedDeadEnds?: readonly string[];
  landmarkEstates?: readonly LandmarkEstate[];
  debugMarkers?: readonly DebugMarker[];
}

export const NO_OVERLAY: CityOverlay = {
  bridges: [],
  roads: [],
  passages: [],
  props: [],
  excludeRamps: [],
  excludeAdSlots: [],
  shortcuts: [],
  keepWays: [],
  protectedDeadEnds: [],
  landmarkEstates: [],
  debugMarkers: [],
};

const PAR_SPEED = 10;

function unit(a: Vec2, b: Vec2): Vec2 {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
}

function gateAcross(at: Vec2, [ux, uy]: Vec2, width: number): ShortcutGate {
  const half = width / 2;
  return {
    left: [round1(at[0] - uy * half), round1(at[1] + ux * half)],
    right: [round1(at[0] + uy * half), round1(at[1] - ux * half)],
  };
}

export function buildShortcut(overlay: ShortcutOverlay): Shortcut {
  const { path, gateWidth } = overlay;
  const last = path.length - 1;
  const stray = overlay.checkpoints.find((k) => !Number.isInteger(k) || k <= 0 || k >= last);
  if (stray !== undefined) {
    throw new Error(
      `Shortcut "${overlay.id}" checkpoint ${stray} is not an inner path index (1 to ${last - 1})`,
    );
  }
  const gates = [
    gateAcross(path[0]!, unit(path[0]!, path[1]!), gateWidth),
    ...overlay.checkpoints.map((k) =>
      gateAcross(path[k]!, unit(path[k - 1]!, path[k + 1]!), gateWidth),
    ),
    gateAcross(path[last]!, unit(path[last - 1]!, path[last]!), gateWidth),
  ];
  return {
    id: overlay.id,
    name: overlay.name,
    path: roundPoints(path),
    gates,
    maxSeconds: Math.ceil(polylineLength(path) / PAR_SPEED),
    ...(overlay.noSmash ? { noSmash: true as const } : {}),
    ...(overlay.oneWay ? { oneWay: true as const } : {}),
    ...(overlay.jump ? { jump: true as const } : {}),
  };
}
