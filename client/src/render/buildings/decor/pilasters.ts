import { Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp } from "../../cityMath.ts";
import { edgeLayout } from "../../facadeAtlas.ts";
import { KIND_SURFACE, type FacadeStyle, type WallSurface } from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import { PILASTER_WIDTH, type Joint } from "../plots.ts";
import { PLAIN, boxQuads, planUv, type Quad } from "../quads.ts";
import { ledgeLines } from "./ledges.ts";
import type { ShopFrontage } from "./shopLayout.ts";

const PILASTER_DEPTH = 0.075;
const RELIEF_SHADE = 0.85;
const TOP_SHADE = 0.85;

export function pilasterQuads(
  { ring, start, wallTop, attic, grid }: SliceEnvelope,
  joints: readonly Joint[],
  shopfronts: readonly ShopFrontage[],
  style: FacadeStyle,
): Quad[] {
  const n = ring.length;
  const color = new Color(style.wall).multiplyScalar(RELIEF_SHADE);
  const surface = KIND_SURFACE[style.kind];
  const [shelf] = ledgeLines(grid, "shelf");
  const shelfTop = shelf
    ? shelf.height + Math.max(...shelf.profile.map(([, rise]) => rise))
    : start;
  const high = wallTop - attic;
  const half = PILASTER_WIDTH / 2;
  const shop = (edge: number, bay: number) => {
    const bays = shopfronts[(edge + n) % n] ?? [];
    return bays[bay < 0 ? bays.length + bay : bay] !== undefined;
  };
  return joints.flatMap(({ edge, at }) => {
    const [a, b] = [ring[edge]!, ring[(edge + 1) % n]!];
    const { length, width, margin } = edgeLayout(ring, edge);
    const k = Math.round((at * length - margin) / width);
    const corner = at <= 0 || at >= 1;
    const [before, after] = at <= 0 ? [edge - 1, edge] : at >= 1 ? [edge, edge + 1] : [edge, edge];
    const shopped = corner
      ? shop(before, -1) || shop(after, 0)
      : shop(edge, k - 1) || shop(edge, k);
    const low = shopped ? shelfTop : start;
    if (high <= low) return [];
    const centre: Vec2 = [lerp(a[0], b[0], at), lerp(a[1], b[1], at)];
    const incoming = direction(ring[(before + n) % n]!, ring[(before + 1) % n]!);
    const outgoing = direction(ring[(after + n) % n]!, ring[(after + 1) % n]!);
    const footprint = corner
      ? mitred(centre, incoming, outgoing, half)
      : straight(centre, incoming, half);
    const { sides } = boxQuads(
      footprint,
      footprint.map(() => low),
      high,
      start,
      color,
      surface,
    );
    return [...sides.slice(corner ? 1 : 0, -1), ...top(footprint, high, color, surface)];
  });
}

function straight([cx, cy]: Vec2, [dx, dy]: Vec2, half: number): Vec2[] {
  const point = (u: number, out: number): Vec2 => [cx + dx * u + dy * out, cy + dy * u - dx * out];
  return [
    point(-half, 0),
    point(-half, PILASTER_DEPTH),
    point(half, PILASTER_DEPTH),
    point(half, 0),
  ];
}

function mitred([cx, cy]: Vec2, incoming: Vec2, outgoing: Vec2, half: number): Vec2[] {
  const outward = ([dx, dy]: Vec2): Vec2 => [dy, -dx];
  const [n1, n2] = [outward(incoming), outward(outgoing)];
  const [mx, my] = [n1[0] + n2[0], n1[1] + n2[1]];
  const length = Math.hypot(mx, my);
  const reach = PILASTER_DEPTH / ((mx * n1[0] + my * n1[1]) / length);
  const from: Vec2 = [cx - incoming[0] * half, cy - incoming[1] * half];
  const to: Vec2 = [cx + outgoing[0] * half, cy + outgoing[1] * half];
  return [
    [cx, cy],
    from,
    [from[0] + n1[0] * PILASTER_DEPTH, from[1] + n1[1] * PILASTER_DEPTH],
    [cx + (mx / length) * reach, cy + (my / length) * reach],
    [to[0] + n2[0] * PILASTER_DEPTH, to[1] + n2[1] * PILASTER_DEPTH],
    to,
  ];
}

function top(
  footprint: readonly Vec2[],
  high: number,
  color: Color,
  surface: WallSurface,
): Quad[] {
  const shade = color.clone().multiplyScalar(TOP_SHADE);
  return footprint.slice(2).map((_, m) => {
    const corners = [footprint[0]!, footprint[m + 1]!, footprint[m + 2]!];
    return {
      corners: corners.map(([x, y]): [number, number, number] => [x, high, -y]),
      uv: corners.map(planUv),
      color: shade,
      facade: PLAIN,
      surface,
    };
  });
}
