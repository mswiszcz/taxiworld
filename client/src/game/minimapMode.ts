import type { CityData, Vec2 } from "@taxiworld/shared";

export const MINIMAP_MODES = ["small", "medium", "full", "overlay"] as const;
export type MinimapMode = (typeof MINIMAP_MODES)[number];

export const MINIMAP_LABELS: Record<MinimapMode, string> = {
  small: "small",
  medium: "medium",
  full: "full",
  overlay: "see-through",
};

export function nextMinimapMode(mode: MinimapMode): MinimapMode {
  const index = MINIMAP_MODES.indexOf(mode);
  return MINIMAP_MODES[(index + 1) % MINIMAP_MODES.length]!;
}

export interface MapFrame {
  centre: Vec2;
  metresPerPixel: number;
  width: number;
  height: number;
}

export const LOOK_AHEAD = 0.3;

export function followFrame(
  position: Vec2,
  heading: number,
  viewMetres: number,
  size: number,
): MapFrame {
  const ahead = (viewMetres / 2) * LOOK_AHEAD;
  const centre: Vec2 = [
    position[0] + Math.cos(heading) * ahead,
    position[1] + Math.sin(heading) * ahead,
  ];
  return { centre, metresPerPixel: viewMetres / size, width: size, height: size };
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
    metresPerPixel,
    width,
    height,
  };
}

export function toFramePoint(frame: MapFrame, [x, y]: Vec2): Vec2 {
  return [
    frame.width / 2 + (x - frame.centre[0]) / frame.metresPerPixel,
    frame.height / 2 - (y - frame.centre[1]) / frame.metresPerPixel,
  ];
}
