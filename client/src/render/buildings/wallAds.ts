import { AD_FACES, type AdSlot, type Vec2 } from "@taxiworld/shared";
import { SpatialGrid } from "../cityMath.ts";
import type { KeepOut } from "./decor/ledges.ts";
import type { SliceEnvelope } from "./envelope.ts";
import { insideStretches } from "./solids.ts";

export interface WallAdMount {
  position: Vec2;
  heading: number;
  bottom: number;
}

export interface WallAdPlacement extends WallAdMount {
  slice: number;
  edge: number;
}

export const WALL_AD_OFFSET = 0.06;

const EDGE_PADDING = 0.2;
const FRONT_CLEARANCE = 1.5;
const SLOT_TOLERANCE = 0.15;
const KEEP_CLEAR = 0.1;

export function mountWallAds(
  slots: readonly AdSlot[],
  slices: readonly SliceEnvelope[],
): ReadonlyMap<number, WallAdPlacement> {
  const mounts = new Map<number, WallAdPlacement>();
  if (!slots.some(({ kind }) => kind === "wall")) return mounts;
  const walls = new SpatialGrid<SliceEnvelope>(16);
  const face = AD_FACES.wall;
  for (const slice of slices) {
    const xs = slice.ring.map(([x]) => x);
    const ys = slice.ring.map(([, y]) => y);
    walls.insertBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), slice);
  }
  for (const slot of slots) {
    if (slot.kind !== "wall") continue;
    const [x, y] = slot.position;
    let nearest = SLOT_TOLERANCE;
    const neighbors = walls.near(x, y, face.width / 2 + FRONT_CLEARANCE);
    for (const slice of neighbors) {
      if (slice.owner !== "city" || slice.undercroft) continue;
      for (let i = 0; i < slice.ring.length; i++) {
        const edge = slice.edges[i]!;
        if (edge.kind !== "open") continue;
        const [ax, ay] = slice.ring[i]!;
        const [bx, by] = slice.ring[(i + 1) % slice.ring.length]!;
        const length = Math.hypot(bx - ax, by - ay);
        const half = face.width / 2 + EDGE_PADDING;
        if (length < 2 * half) continue;
        const tx = (bx - ax) / length;
        const ty = (by - ay) / length;
        if (ty * Math.cos(slot.heading) - tx * Math.sin(slot.heading) < 0.98) continue;
        const along = (x - ax) * tx + (y - ay) * ty;
        const gap = Math.abs((x - ax) * ty - (y - ay) * tx);
        if (gap > nearest || along < half || along > length - half) continue;
        const low = Math.max(slice.start, edge.high) + EDGE_PADDING;
        const high = slice.wallTop - slice.attic - EDGE_PADDING - face.height;
        if (high < low) continue;
        const position: Vec2 = [ax + tx * along, ay + ty * along];
        const bottom = Math.min(high, Math.max(low, edge.high + face.elevation));
        const panelHalf = face.width / 2;
        const front = (
          [
            [-panelHalf, WALL_AD_OFFSET],
            [-panelHalf, FRONT_CLEARANCE],
            [panelHalf, FRONT_CLEARANCE],
            [panelHalf, WALL_AD_OFFSET],
          ] as const
        ).map(([along, reach]): Vec2 => [
          position[0] + tx * along + ty * reach,
          position[1] + ty * along - tx * reach,
        ]);
        const obscured = [...neighbors].some((other) => {
          if (other === slice || other.roof.crest < bottom || other.foot >= bottom + face.height) {
            return false;
          }
          return (
            other.ring.some(([ox, oy]) => {
              const dx = ox - position[0];
              const dy = oy - position[1];
              const reach = dx * ty - dy * tx;
              return (
                reach > WALL_AD_OFFSET &&
                reach < FRONT_CLEARANCE &&
                Math.abs(dx * tx + dy * ty) < panelHalf
              );
            }) ||
            front.some(
              (p, index) =>
                insideStretches(p, front[(index + 1) % front.length]!, other.ring).length > 0,
            )
          );
        });
        if (obscured) continue;
        nearest = gap;
        mounts.set(slot.id, {
          position,
          heading: Math.atan2(-tx, ty),
          bottom,
          slice: slice.id,
          edge: i,
        });
      }
    }
  }
  return mounts;
}

export function wallAdKeepOuts(
  mounts: ReadonlyMap<number, WallAdPlacement>,
  slices: readonly SliceEnvelope[],
): Map<number, KeepOut[]> {
  const { width, height } = AD_FACES.wall;
  const keepOuts = new Map<number, KeepOut[]>();
  for (const { position, bottom, slice, edge } of mounts.values()) {
    const { ring } = slices[slice]!;
    const a = ring[edge]!;
    const b = ring[(edge + 1) % ring.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const along = Math.hypot(position[0] - a[0], position[1] - a[1]);
    const half = width / 2 + KEEP_CLEAR;
    const list = keepOuts.get(slice) ?? [];
    list.push({
      edge,
      from: (along - half) / length,
      to: (along + half) / length,
      low: bottom - KEEP_CLEAR,
      high: bottom + height + KEEP_CLEAR,
    });
    keepOuts.set(slice, list);
  }
  return keepOuts;
}
