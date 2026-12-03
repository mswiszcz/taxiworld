import { BufferGeometry, Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import type { BuildingContext } from "../../cityGeometry.ts";
import { direction, facesStreet, hash2, STREET_REACH } from "../../cityMath.ts";
import { ATLAS_ROWS, NO_ATLAS, type FacadeStyle } from "../../facades.ts";
import { PLAIN, quadGeometry, type Quad } from "../quads.ts";

export const AWNING_TOP = 3.3;

const AWNING_DEPTH = 1.4;
const AWNING_MIN_DEPTH = 0.6;
const AWNING_DEPTH_STEP = 0.1;
const AWNING_KERB_GAP = 0.2;
const AWNING_DROP = 0.6;
const AWNING_VALANCE = 0.35;
const AWNING_MIN_WALL = 4.5;
const AWNING_UNIT = 5;
const AWNING_KEEP = 0.6;

export function streetFacingEdges(
  ring: readonly Vec2[],
  isStreet: (x: number, y: number) => boolean,
  party: ReadonlySet<number> = new Set(),
): [Vec2, Vec2][] {
  const edges: [Vec2, Vec2][] = [];
  for (let i = 0; i < ring.length; i++) {
    if (party.has(i)) continue;
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length >= AWNING_MIN_WALL && facesStreet(a, b, isStreet)) edges.push([a, b]);
  }
  return edges;
}

export function shopAwnings(
  ring: Vec2[],
  style: FacadeStyle,
  { roads }: BuildingContext,
  party: ReadonlySet<number>,
  ground: number,
): BufferGeometry | undefined {
  const color = new Color(style.awning);
  const under = color.clone().multiplyScalar(0.55);
  const quads: Quad[] = [];
  for (const [a, b] of streetFacingEdges(ring, (x, y) => roads.near(x, y, STREET_REACH), party)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [dx, dy] = direction(a, b);
    const units = Math.min(3, Math.max(1, Math.floor(length / AWNING_UNIT)));
    const pitch = length / units;
    const width = Math.min(4.4, pitch - 0.7);
    for (let unit = 0; unit < units; unit++) {
      const s = (unit + 0.5) * pitch;
      const cx = a[0] + dx * s;
      const cy = a[1] + dy * s;
      if (hash2(cx, cy, 17) > AWNING_KEEP) continue;
      const at = (along: number, out: number, height: number): [number, number, number] => [
        cx + dx * along + dy * out,
        ground + height,
        -(cy + dy * along - dx * out),
      ];
      const h0 = -width / 2;
      const h1 = width / 2;
      const overRoad = (out: number) =>
        [h0, 0, h1].some((along) =>
          roads.near(cx + dx * along + dy * out, cy + dy * along - dx * out, AWNING_KERB_GAP),
        );
      let depth = AWNING_DEPTH;
      while (depth >= AWNING_MIN_DEPTH && overRoad(depth)) depth -= AWNING_DEPTH_STEP;
      if (depth < AWNING_MIN_DEPTH) continue;
      const low = AWNING_TOP - (AWNING_DROP * depth) / AWNING_DEPTH;
      const slope = [
        at(h0, 0.05, AWNING_TOP),
        at(h0, depth, low),
        at(h1, depth, low),
        at(h1, 0.05, AWNING_TOP),
      ];
      const valance = [
        at(h0, depth, low),
        at(h0, depth, low - AWNING_VALANCE),
        at(h1, depth, low - AWNING_VALANCE),
        at(h1, depth, low),
      ];
      const stripeUv: [number, number][] = [
        [0, 0.2],
        [0, 0.2],
        [width, 0.2],
        [width, 0.2],
      ];
      quads.push({ corners: slope, uv: stripeUv, color, facade: [ATLAS_ROWS.awning, NO_ATLAS] });
      quads.push({ corners: valance, uv: stripeUv, color, facade: [ATLAS_ROWS.awning, NO_ATLAS] });
      quads.push({
        corners: [slope[0]!, slope[3]!, slope[2]!, slope[1]!],
        uv: stripeUv,
        color: under,
        facade: PLAIN,
      });
    }
  }
  return quadGeometry(quads);
}
