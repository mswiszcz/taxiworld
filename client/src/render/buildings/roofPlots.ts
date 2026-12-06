import type { Vec2 } from "@taxiworld/shared";
import { direction, lerp, signedArea } from "../cityMath.ts";
import { nearestPlot, type Joint, type PlotLook, type SlicePlots } from "./plots.ts";
import type { RoofFace, RoofPoint } from "./roofShape.ts";

const EDGE_CLEAR = 0.01;
const CONVEX_SLACK = 1e-6;
const EAVE_SLACK = 0.5;
const SLIVER = 1e-6;
const SAME_POINT = 1e-6;
const EAVE = 0;
const TOP = 2;

interface CutLine {
  through: Vec2;
  normal: Vec2;
  inward: Vec2;
  reach: number;
}

type Crossing = "miss" | "clean" | "dirty";

export interface RoofPiece {
  edge: number;
  points: RoofPoint[];
  look?: PlotLook;
  cut: boolean;
}

export function plotRoof(
  ring: readonly Vec2[],
  faces: readonly RoofFace[],
  plan: SlicePlots,
): RoofPiece[] {
  if (plan.plots.length === 0) return faces.map((face) => ({ ...face, cut: false }));
  const sloped = faces.filter(({ edge }) => edge >= 0);
  const lines = plan.joints
    .map((joint) => cutLine(ring, joint))
    .filter((line) => sloped.every((face) => crossing(ring, face, line) !== "dirty"));
  return faces.flatMap(({ edge, points }): RoofPiece[] => {
    if (edge < 0) return [{ edge, points, cut: false }];
    const crossed = lines.filter((line) => crossing(ring, { edge, points }, line) === "clean");
    const pieces = cutFace(points, crossed);
    return pieces.map((piece) => ({
      edge,
      points: piece,
      look: nearestPlot(plan, ring, centre(piece))?.look,
      cut: pieces.length > 1,
    }));
  });
}

function cutFace(points: readonly RoofPoint[], lines: readonly CutLine[]): RoofPoint[][] {
  return lines.reduce<RoofPoint[][]>(
    (pieces, line) =>
      pieces.flatMap((piece) =>
        [
          keepSide(piece, (point) => side(line, point)),
          keepSide(piece, (point) => -side(line, point)),
        ]
          .map(distinct)
          .filter((part) => Math.abs(planArea(part)) > SLIVER),
      ),
    [[...points]],
  );
}

function side({ through, normal }: CutLine, [[x, y]]: RoofPoint): number {
  return (x - through[0]) * normal[0] + (y - through[1]) * normal[1];
}

function cutLine(ring: readonly Vec2[], { edge, at }: Joint): CutLine {
  const n = ring.length;
  const [a, b] = [ring[edge]!, ring[(edge + 1) % n]!];
  const normal = direction(a, b);
  const turn = Math.sign(signedArea(ring));
  const inward: Vec2 = [-normal[1] * turn, normal[0] * turn];
  const through: Vec2 = [lerp(a[0], b[0], at), lerp(a[1], b[1], at)];
  const reach = Math.min(
    ...ring.map((p, i) => {
      const q = ring[(i + 1) % n]!;
      const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
      const across = inward[0] * ey - inward[1] * ex;
      if (Math.abs(across) < 1e-9) return Infinity;
      const [fx, fy] = [p[0] - through[0], p[1] - through[1]];
      const t = (fx * ey - fy * ex) / across;
      const u = (fx * inward[1] - fy * inward[0]) / across;
      return t > EDGE_CLEAR && u >= 0 && u <= 1 ? t : Infinity;
    }),
  );
  return { through, normal, inward, reach };
}

function crossing(ring: readonly Vec2[], { edge, points }: RoofFace, line: CutLine): Crossing {
  const sides = points.map((point) => side(line, point) >= 0);
  const changes = points.flatMap((_, k) =>
    sides[k] !== sides[(k + 1) % points.length] ? [k] : [],
  );
  if (changes.length === 0) return "miss";
  const depths = changes.map((k) => {
    const [p, q] = [points[k]!, points[(k + 1) % points.length]!];
    const [sp, sq] = [side(line, p), side(line, q)];
    const t = sp / (sp - sq);
    const [x, y] = [lerp(p[0][0], q[0][0], t), lerp(p[0][1], q[0][1], t)];
    return (x - line.through[0]) * line.inward[0] + (y - line.through[1]) * line.inward[1];
  });
  const inside = depths.map((depth) => depth > -EDGE_CLEAR && depth < line.reach + EDGE_CLEAR);
  if (inside.every((hit) => !hit)) return "miss";
  const clean =
    inside.every(Boolean) &&
    points.length === 4 &&
    changes.join() === `${EAVE},${TOP}` &&
    overEave(ring, edge, points) &&
    convex(points);
  return clean ? "clean" : "dirty";
}

function overEave(ring: readonly Vec2[], edge: number, points: readonly RoofPoint[]): boolean {
  const [a, b] = [ring[edge]!, ring[(edge + 1) % ring.length]!];
  const [dx, dy] = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return points.every(([[x, y]]) => {
    const along = (x - a[0]) * dx + (y - a[1]) * dy;
    return along > -EAVE_SLACK && along < length + EAVE_SLACK;
  });
}

function convex(points: readonly RoofPoint[]): boolean {
  const turns = points.map(([p], k) => {
    const [q] = points[(k + 1) % points.length]!;
    const [r] = points[(k + 2) % points.length]!;
    return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
  });
  return (
    turns.every((turn) => turn >= -CONVEX_SLACK) || turns.every((turn) => turn <= CONVEX_SLACK)
  );
}

function keepSide(points: readonly RoofPoint[], side: (point: RoofPoint) => number): RoofPoint[] {
  return points.flatMap((p, k) => {
    const q = points[(k + 1) % points.length]!;
    const [sp, sq] = [side(p), side(q)];
    const kept: RoofPoint[] = sp >= 0 ? [p] : [];
    if (sp >= 0 !== sq >= 0) {
      const t = sp / (sp - sq);
      kept.push([[lerp(p[0][0], q[0][0], t), lerp(p[0][1], q[0][1], t)], lerp(p[1], q[1], t)]);
    }
    return kept;
  });
}

function distinct(points: readonly RoofPoint[]): RoofPoint[] {
  return points.filter(([[x, y], h], k) => {
    const [[nx, ny], nh] = points[(k + 1) % points.length]!;
    return Math.hypot(nx - x, ny - y, nh - h) > SAME_POINT;
  });
}

function planArea(points: readonly RoofPoint[]): number {
  return (
    points.reduce((sum, [[x, y]], k) => {
      const [[nx, ny]] = points[(k + 1) % points.length]!;
      return sum + x * ny - nx * y;
    }, 0) / 2
  );
}

function centre(points: readonly RoofPoint[]): Vec2 {
  const [sx, sy] = points.reduce(([x, y], [[px, py]]) => [x + px, y + py], [0, 0]);
  return [sx / points.length, sy / points.length];
}
