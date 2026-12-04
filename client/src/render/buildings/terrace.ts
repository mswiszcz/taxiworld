import type { Vec2 } from "@taxiworld/shared";
import { direction, ringArea } from "../cityMath.ts";

const GROUND_STEP = 1;

const STEEP_DROP = 1.5;

const SLICE_DROP = 1;

const MAX_SLICES = 8;

const MIN_SLICE_WIDTH = 4;

const SPLIT_DEPTH = 2;

export const CUT = -1;

export interface TerraceSlice {
  ring: Vec2[];
  edges: number[];
}

export function wallSamples(a: Vec2, b: Vec2): Vec2[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / GROUND_STEP));
  return Array.from({ length: steps + 1 }, (_, s) => [
    a[0] + ((b[0] - a[0]) * s) / steps,
    a[1] + ((b[1] - a[1]) * s) / steps,
  ]);
}

export function terraceSlices(
  ring: readonly Vec2[],
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
): TerraceSlice[] {
  return splitTerrace({ ring: [...ring], edges: ring.map((_, i) => i) }, street, heightAt, 0);
}

export function splitTerrace(
  slice: TerraceSlice,
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
  depth: number,
): TerraceSlice[] {
  const { ring, edges } = slice;
  const fronts = ring.flatMap((a, i) =>
    edges[i] !== CUT && street[edges[i]!] ? [[a, ring[(i + 1) % ring.length]!] as const] : [],
  );
  if (fronts.length === 0 || depth >= SPLIT_DEPTH) return [slice];
  const heights = fronts.flatMap(([a, b]) => wallSamples(a, b).map(([x, y]) => heightAt(x, y)));
  const drop = Math.max(...heights) - Math.min(...heights);
  if (drop <= STEEP_DROP) return [slice];
  const fall = ([a, b]: readonly [Vec2, Vec2]) => heightAt(...b) - heightAt(...a);
  const steepest = fronts.reduce((best, front) =>
    Math.abs(fall(front)) > Math.abs(fall(best)) ? front : best,
  );
  const [ux, uy] = direction(...steepest);
  const sign = Math.sign(fall(steepest)) || 1;
  const [dx, dy] = [ux * sign, uy * sign];
  const along = ring.map(([x, y]) => x * dx + y * dy);
  const from = Math.min(...along);
  const extent = Math.max(...along) - from;
  const count = Math.min(
    MAX_SLICES,
    Math.ceil(drop / SLICE_DROP),
    Math.floor(extent / MIN_SLICE_WIDTH),
  );
  if (count < 2) return [slice];
  const slices: TerraceSlice[] = [];
  for (let k = 0; k < count; k++) {
    let pieces = [slice];
    if (k > 0)
      pieces = pieces.flatMap((piece) => clipSlice(piece, [dx, dy], from + (extent * k) / count));
    if (k < count - 1)
      pieces = pieces.flatMap((piece) =>
        clipSlice(piece, [-dx, -dy], -(from + (extent * (k + 1)) / count)),
      );
    for (const piece of pieces) {
      if (piece.ring.length >= 3 && ringArea(piece.ring) >= 1)
        slices.push(...splitTerrace(piece, street, heightAt, depth + 1));
    }
  }
  return slices;
}

interface CutNode {
  point: Vec2;
  edge: number;
  crossing: "enter" | "exit" | undefined;
}

export function clipSlice(slice: TerraceSlice, [dx, dy]: Vec2, limit: number): TerraceSlice[] {
  const { ring, edges } = slice;
  const n = ring.length;
  const side = ring.map(([x, y]) => x * dx + y * dy - limit);
  if (side.every((value) => value >= 0)) return [slice];
  if (side.every((value) => value < 0)) return [];
  const nodes: CutNode[] = [];
  ring.forEach((a, i) => {
    const j = (i + 1) % n;
    const b = ring[j]!;
    if (side[i]! >= 0) nodes.push({ point: a, edge: edges[i]!, crossing: undefined });
    if (side[i]! >= 0 === side[j]! >= 0) return;
    const t = side[i]! / (side[i]! - side[j]!);
    const point: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    nodes.push(
      side[i]! >= 0
        ? { point, edge: CUT, crossing: "exit" }
        : { point, edge: edges[i]!, crossing: "enter" },
    );
  });
  const crossings = nodes
    .filter((node) => node.crossing)
    .sort((p, q) => p.point[1] * dx - p.point[0] * dy - (q.point[1] * dx - q.point[0] * dy));
  const partner = new Map<CutNode, CutNode>();
  for (let k = 0; k + 1 < crossings.length; k += 2) {
    const [p, q] = [crossings[k]!, crossings[k + 1]!];
    if (p.crossing === q.crossing) return [slice];
    partner.set(p.crossing === "exit" ? p : q, p.crossing === "exit" ? q : p);
  }
  const visited = new Set<CutNode>();
  const pieces: TerraceSlice[] = [];
  for (const first of nodes) {
    if (first.crossing !== "enter" || visited.has(first)) continue;
    const piece: TerraceSlice = { ring: [], edges: [] };
    let k = nodes.indexOf(first);
    for (let guard = 0; guard <= nodes.length && !visited.has(nodes[k]!); guard++) {
      const node = nodes[k]!;
      visited.add(node);
      piece.ring.push(node.point);
      piece.edges.push(node.edge);
      const next = node.crossing === "exit" ? partner.get(node) : undefined;
      k = next ? nodes.indexOf(next) : (k + 1) % nodes.length;
    }
    pieces.push(piece);
  }
  return pieces;
}
