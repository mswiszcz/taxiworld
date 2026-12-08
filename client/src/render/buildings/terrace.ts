import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp, ringArea } from "../cityMath.ts";
import { MIN_BAY_METRES, bayEdge, bayLayout } from "../facadeAtlas.ts";

const GROUND_STEP = 1;

const SPLIT_DEPTH = 2;

const FIT = 1e-6;

const CORNER_CLEAR = 0.02;
const SLIVER = 0.5;

const MIN_WIDTH = 2 * MIN_BAY_METRES;

export const CUT = -1;

export interface TerraceSlice {
  ring: Vec2[];
  edges: number[];
}

export interface StepRule {
  maxDrop: number;
  minStep: number;
}

interface Section {
  top: number | undefined;
  excess: number;
}

interface Plan {
  excess: number;
  sections: number;
  previous: number;
}

interface GroundSample {
  along: number;
  height: number;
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
  rule: StepRule,
): TerraceSlice[] {
  return splitTerrace({ ring: [...ring], edges: ring.map((_, i) => i) }, street, heightAt, rule);
}

export function splitTerrace(
  slice: TerraceSlice,
  street: readonly boolean[],
  heightAt: (x: number, y: number) => number,
  rule: StepRule,
  depth = 0,
): TerraceSlice[] {
  const { ring, edges } = slice;
  const fronts = ring.flatMap((a, i) =>
    edges[i] !== CUT && street[edges[i]!] ? [[a, ring[(i + 1) % ring.length]!] as const] : [],
  );
  if (fronts.length === 0 || depth >= SPLIT_DEPTH) return [slice];
  const fall = ([a, b]: readonly [Vec2, Vec2]) => heightAt(...b) - heightAt(...a);
  const steepest = fronts.reduce((best, front) =>
    Math.abs(fall(front)) > Math.abs(fall(best)) ? front : best,
  );
  const [dx, dy] = direction(...steepest);
  const along = ([x, y]: Vec2) => x * dx + y * dy;
  const ground = fronts.flatMap(([a, b]) =>
    wallSamples(a, b).map((p): GroundSample => ({ along: along(p), height: heightAt(...p) })),
  );
  const heights = ground.map(({ height }) => height);
  if (Math.max(...heights) - Math.min(...heights) <= rule.maxDrop) return [slice];
  const positions = ring.map(along);
  const candidates = stepCandidates(steepest, fronts, along).flatMap((at) => {
    const cut = positions.some((corner) => Math.abs(corner - at) < CORNER_CLEAR)
      ? at + CORNER_CLEAR
      : at;
    const gaps = positions.map((corner) => Math.abs(corner - cut));
    return gaps.some((gap) => gap < SLIVER && Math.abs(gap - CORNER_CLEAR) > FIT) ? [] : [cut];
  });
  const edgeGround = fronts.flatMap(([a, b]) =>
    candidates.flatMap((at): GroundSample[] => {
      const t = (at - along(a)) / (along(b) - along(a));
      if (!(t >= 0 && t <= 1)) return [];
      return [{ along: at, height: heightAt(lerp(a[0], b[0], t), lerp(a[1], b[1], t)) }];
    }),
  );
  const cuts = stepCuts(
    [...ground, ...edgeGround],
    candidates,
    [Math.min(...positions), Math.max(...positions)],
    rule,
  );
  if (cuts.length === 0) return [slice];
  const bounds = [-Infinity, ...cuts, Infinity];
  const sections = bounds.slice(1).flatMap((high, k) => {
    const low = bounds[k]!;
    let pieces = [slice];
    if (low > -Infinity) pieces = pieces.flatMap((piece) => clipSlice(piece, [dx, dy], low));
    if (high < Infinity) pieces = pieces.flatMap((piece) => clipSlice(piece, [-dx, -dy], -high));
    return pieces;
  });
  return sections
    .filter((piece) => piece.ring.length >= 3 && ringArea(piece.ring) >= 1)
    .flatMap((piece) => splitTerrace(piece, street, heightAt, rule, depth + 1));
}

function stepCandidates(
  [a, b]: readonly [Vec2, Vec2],
  fronts: readonly (readonly [Vec2, Vec2])[],
  along: (point: Vec2) => number,
): number[] {
  const layout = bayLayout(Math.hypot(b[0] - a[0], b[1] - a[1]));
  const bays = Array.from({ length: layout.bays + 1 }, (_, k) => {
    const t = bayEdge(layout, k);
    return along([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
  });
  const corners = fronts.flatMap((front) => front.map(along));
  return [...new Set([...bays, ...corners])].sort((p, q) => p - q);
}

function stepCuts(
  ground: readonly GroundSample[],
  candidates: readonly number[],
  [from, to]: [number, number],
  { maxDrop, minStep }: StepRule,
): number[] {
  const points = [from, ...candidates.filter((at) => at > from + FIT && at < to - FIT), to];
  const last = points.length - 1;
  const key = (i: number, j: number) => i * points.length + j;
  const sections = new Map<number, Section>();
  const section = (i: number, j: number): Section => {
    const known = sections.get(key(i, j));
    if (known) return known;
    const heights = ground
      .filter(({ along }) => along >= points[i]! - FIT && along <= points[j]! + FIT)
      .map(({ height }) => height);
    const top = heights.length > 0 ? Math.max(...heights) : undefined;
    const drop = top === undefined ? 0 : top - Math.min(...heights);
    const found = { top, excess: Math.max(0, drop - maxDrop) * (points[j]! - points[i]!) };
    sections.set(key(i, j), found);
    return found;
  };
  const stepped = (low?: number, high?: number) =>
    low === undefined || high === undefined || Math.abs(low - high) >= minStep - FIT;
  const best = new Map<number, Plan>();
  for (let j = 1; j <= last; j++) {
    for (let i = 0; i < j; i++) {
      if (points[j]! - points[i]! < MIN_WIDTH - FIT && !(i === 0 && j === last)) continue;
      const here = section(i, j);
      let chosen: Plan | undefined =
        i === 0 ? { excess: here.excess, sections: 1, previous: -1 } : undefined;
      for (let k = 0; k < i; k++) {
        const prior = best.get(key(k, i));
        if (!prior || !stepped(section(k, i).top, here.top)) continue;
        const plan = {
          excess: prior.excess + here.excess,
          sections: prior.sections + 1,
          previous: k,
        };
        if (better(plan, chosen)) chosen = plan;
      }
      if (chosen) best.set(key(i, j), chosen);
    }
  }
  let end = -1;
  for (let i = 0; i < last; i++) {
    const plan = best.get(key(i, last));
    if (plan && (end < 0 || better(plan, best.get(key(end, last))))) end = i;
  }
  const cuts: number[] = [];
  for (let [i, j] = [end, last]; i > 0; [i, j] = [best.get(key(i, j))!.previous, i])
    cuts.unshift(points[i]!);
  return cuts;
}

function better(plan: Plan, than: Plan | undefined): boolean {
  return (
    !than ||
    plan.excess < than.excess - FIT ||
    (plan.excess <= than.excess + FIT && plan.sections < than.sections)
  );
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
