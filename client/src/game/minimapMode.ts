import type { CityData, Vec2 } from "@taxiworld/shared";

export const MINIMAP_MODES = ["mini", "standard", "overlay"] as const;
export type MinimapStyle = (typeof MINIMAP_MODES)[number];
export type MinimapMode = MinimapStyle | "full";

export const DEFAULT_MINIMAP_MODE: MinimapStyle = "standard";
const MINIMAP_KEY = "taxiworld.minimap";

export const MINIMAP_LABELS: Record<MinimapMode, string> = {
  mini: "mini",
  standard: "standard",
  overlay: "see-through",
  full: "full",
};

export function nextMinimapMode(mode: MinimapStyle): MinimapStyle {
  const index = MINIMAP_MODES.indexOf(mode);
  return MINIMAP_MODES[(index + 1) % MINIMAP_MODES.length]!;
}

export function loadMinimapMode(): MinimapStyle {
  try {
    const stored = localStorage.getItem(MINIMAP_KEY);
    return MINIMAP_MODES.find((mode) => mode === stored) ?? DEFAULT_MINIMAP_MODE;
  } catch {
    return DEFAULT_MINIMAP_MODE;
  }
}

export function saveMinimapMode(mode: MinimapStyle): void {
  try {
    localStorage.setItem(MINIMAP_KEY, mode);
  } catch {
    return;
  }
}

export interface MapFrame {
  centre: Vec2;
  facing: Vec2;
  tilt: number;
  depth: number;
  metresPerPixel: number;
  width: number;
  height: number;
}

export interface GroundRow {
  forward: number;
  stretch: number;
}

export const NORTH_UP: Vec2 = [0, 1];
const DISC_TILT = (50 * Math.PI) / 180;
const DISC_DEPTH = 2;
const NEAR_SHARE = 0.5;
const DEPTH_SCALE: [number, number] = [0.5, 1.2];

export function followFrame(
  position: Vec2,
  heading: number,
  viewMetres: number,
  size: number,
): MapFrame {
  return {
    centre: position,
    facing: [Math.cos(heading), Math.sin(heading)],
    tilt: DISC_TILT,
    depth: (DISC_DEPTH * viewMetres) / 2,
    metresPerPixel: viewMetres / size,
    width: size,
    height: size,
  };
}

export function cityFrame(
  bounds: CityData["bounds"],
  width: number,
  height: number,
  padding: number,
): MapFrame {
  const usableWidth = Math.max(1, width - 2 * padding);
  const usableHeight = Math.max(1, height - 2 * padding);
  const metresPerPixel =
    Math.max(
      (bounds.maxX - bounds.minX) / usableWidth,
      (bounds.maxY - bounds.minY) / usableHeight,
    ) || 1;
  return {
    centre: [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2],
    facing: NORTH_UP,
    tilt: 0,
    depth: Infinity,
    metresPerPixel,
    width,
    height,
  };
}

export function toFrameGround(frame: MapFrame, [x, y]: Vec2): Vec2 {
  const dx = x - frame.centre[0];
  const dy = y - frame.centre[1];
  const [cos, sin] = frame.facing;
  return [dx * sin - dy * cos, dx * cos + dy * sin];
}

export function toFramePoint(frame: MapFrame, point: Vec2): Vec2 {
  const [right, forward] = toFrameGround(frame, point);
  const scale = frame.metresPerPixel * stretchAt(frame, forward);
  return [
    frame.width / 2 + right / scale,
    frame.height / 2 - (forward * Math.cos(frame.tilt)) / scale,
  ];
}

export function groundRow(frame: MapFrame, row: number): GroundRow {
  const up = (frame.height / 2 - row) * frame.metresPerPixel;
  const forward = up / (Math.cos(frame.tilt) - (up * Math.sin(frame.tilt)) / frame.depth);
  return { forward, stretch: stretchAt(frame, forward) };
}

export function boundsOnFrame(frame: MapFrame, bounds: CityData["bounds"]): Vec2[] {
  const corners: Vec2[] = [
    [bounds.minX, bounds.minY],
    [bounds.maxX, bounds.minY],
    [bounds.maxX, bounds.maxY],
    [bounds.minX, bounds.maxY],
  ];
  const limit = Number.isFinite(frame.depth) ? nearestForward(frame) : -Infinity;
  const ahead = (point: Vec2) => toFrameGround(frame, point)[1] - limit;
  const kept: Vec2[] = [];
  corners.forEach((point, i) => {
    const next = corners[(i + 1) % corners.length]!;
    const [here, there] = [ahead(point), ahead(next)];
    if (here >= 0) kept.push(point);
    if (here >= 0 !== there >= 0) {
      const t = here / (here - there);
      kept.push([point[0] + (next[0] - point[0]) * t, point[1] + (next[1] - point[1]) * t]);
    }
  });
  return kept.map((point) => toFramePoint(frame, point));
}

export function nearestForward(frame: MapFrame): number {
  return (-NEAR_SHARE * frame.depth) / Math.sin(frame.tilt);
}

export function northAngle(frame: MapFrame): number {
  const [cos, sin] = frame.facing;
  return Math.atan2(-cos, sin * Math.cos(frame.tilt));
}

export function depthScale(frame: MapFrame, point: Vec2): number {
  const stretch = stretchAt(frame, toFrameGround(frame, point)[1]);
  const scale = stretch > 0 ? 1 / stretch : Infinity;
  return Math.min(DEPTH_SCALE[1], Math.max(DEPTH_SCALE[0], scale));
}

function stretchAt(frame: MapFrame, forward: number): number {
  return 1 + (forward * Math.sin(frame.tilt)) / frame.depth;
}
