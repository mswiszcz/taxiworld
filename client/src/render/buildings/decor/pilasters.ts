import type { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp } from "../../cityMath.ts";
import { WALL_SURFACE } from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import { PILASTER_WIDTH, type Joint } from "../plots.ts";
import { boxQuads, type Quad } from "../quads.ts";
import { CORNICE, ledgeLines } from "./ledges.ts";

const PILASTER_DEPTH = CORNICE[1]![0];

export function pilasterQuads(
  { ring, start, wallTop, attic, grid }: SliceEnvelope,
  joints: readonly Joint[],
  color: Color,
): Quad[] {
  const [shelf] = ledgeLines(grid, "shelf");
  const low = shelf ? shelf.height + Math.max(...shelf.profile.map(([, rise]) => rise)) : start;
  const high = wallTop - attic;
  if (high <= low) return [];
  const half = PILASTER_WIDTH / 2;
  return joints.flatMap(({ edge, at }) => {
    const a = ring[edge]!;
    const b = ring[(edge + 1) % ring.length]!;
    const [dx, dy] = direction(a, b);
    const [cx, cy] = [lerp(a[0], b[0], at), lerp(a[1], b[1], at)];
    const point = (u: number, out: number): Vec2 => [
      cx + dx * u + dy * out,
      cy + dy * u - dx * out,
    ];
    const footprint = [
      point(-half, 0),
      point(-half, PILASTER_DEPTH),
      point(half, PILASTER_DEPTH),
      point(half, 0),
    ];
    const { sides, top } = boxQuads(
      footprint,
      [low, low, low, low],
      high,
      start,
      color,
      WALL_SURFACE.plain,
    );
    return [...sides.slice(0, 3), top];
  });
}
