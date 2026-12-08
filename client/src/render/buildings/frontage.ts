import type { Vec2 } from "@taxiworld/shared";
import { direction } from "../cityMath.ts";
import {
  BAY_METRES,
  BAY_WINDOWS,
  bayEdge,
  wallLayout,
  wallU,
  type BayLayout,
} from "../facadeAtlas.ts";
import type { Edge } from "./envelope.ts";
import { CONTACT_MIN, type EdgeExposure } from "./exposure.ts";
import type { Span } from "./quads.ts";

export const MAX_FOLD_TURN = (46 * Math.PI) / 180;
const SHIFT_STEP = 0.05;
const EPSILON = 1e-6;
const DEGENERATE = 1e-3;
const SNAP = 0.05;
const SEEN: ReadonlySet<string> = new Set(["street", "nothing"]);

export interface EdgeBays {
  layout: BayLayout;
  offset: number;
  length: number;
  bays: Span[];
  run: number;
}

interface EdgePiece {
  from: number;
  to: number;
  windowed: boolean;
}

export function bend(ring: readonly Vec2[], i: number): number {
  const n = ring.length;
  const [ax, ay] = direction(ring[(i - 1 + n) % n]!, ring[i]!);
  const [bx, by] = direction(ring[i]!, ring[(i + 1) % n]!);
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

export function edgeU({ layout, offset, length }: EdgeBays, t: number): number {
  return wallU(layout, (offset + t * length) / layout.length);
}

export function edgePieces({ bays }: EdgeBays): EdgePiece[] {
  const pieces: EdgePiece[] = [];
  let at = 0;
  for (const [from, to] of bays) {
    if (from - at > EPSILON) pieces.push({ from: at, to: from, windowed: false });
    pieces.push({ from, to, windowed: true });
    at = to;
  }
  if (1 - at > EPSILON) pieces.push({ from: at, to: 1, windowed: false });
  return pieces;
}

export function frontageBays(
  ring: readonly Vec2[],
  edges: readonly Pick<Edge, "kind">[],
  row?: number,
  exposure?: readonly EdgeExposure[],
): EdgeBays[] {
  const n = ring.length;
  const lengths = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const result = lengths.map((length): EdgeBays => {
    const layout = wallLayout(length, row);
    const bays = Array.from({ length: layout.bays }, (_, k): Span => [
      bayEdge(layout, k),
      bayEdge(layout, k + 1),
    ]);
    return { layout, offset: 0, length, bays, run: -1 };
  });
  foldRuns(
    ring,
    edges.map(
      ({ kind }, i) =>
        kind === "open" &&
        (exposure?.[i]?.stretches.every(
          ({ contact, clearance }) => SEEN.has(contact.kind) && clearance > CONTACT_MIN,
        ) ??
          true),
    ),
    lengths,
  ).forEach((run, id) => layRun(run, id, lengths, row, result));
  return result;
}

function foldRuns(
  ring: readonly Vec2[],
  open: readonly boolean[],
  lengths: readonly number[],
): number[][] {
  const n = ring.length;
  const solid = (i: number) => open[i]! && lengths[i]! >= DEGENERATE;
  const joins = (i: number) =>
    solid(i) && solid((i + 1) % n) && bend(ring, (i + 1) % n) < MAX_FOLD_TURN;
  const start = Array.from({ length: n }, (_, i) => i).find(
    (i) => solid(i) && !joins((i - 1 + n) % n),
  );
  const runs: number[][] = [];
  for (let k = 0; k < n; k++) {
    const i = ((start ?? 0) + k) % n;
    if (!solid(i)) continue;
    const last = runs.at(-1);
    if (last && last.at(-1) === (i - 1 + n) % n && joins((i - 1 + n) % n)) last.push(i);
    else runs.push([i]);
  }
  return runs.filter(
    (run) => run.length > 1 && run.some((i) => lengths[i]! < BAY_METRES - EPSILON),
  );
}

function layRun(
  run: readonly number[],
  id: number,
  lengths: readonly number[],
  row: number | undefined,
  result: EdgeBays[],
): void {
  const offsets = run.map((_, k) => run.slice(0, k).reduce((sum, i) => sum + lengths[i]!, 0));
  const total = offsets.at(-1)! + lengths[run.at(-1)!]!;
  const joints = offsets.slice(1);
  const base = wallLayout(total, row);
  const windows = (row === undefined ? undefined : BAY_WINDOWS[row]) ?? [
    [BAY_METRES / 2, BAY_METRES / 2],
  ];
  const place = (shift: number) => {
    const layout = { ...base, margin: base.margin + shift };
    const { width, margin } = layout;
    const scale = width / BAY_METRES;
    const bays: Span[] = [];
    for (let k = Math.floor(-margin / width); k < Math.ceil((total - margin) / width); k++) {
      const start = margin + k * width;
      const spans = windows.map(([c, half]) => [
        start + (c - half) * scale,
        start + (c + half) * scale,
      ]);
      if (spans.some(([low, high]) => low! < -EPSILON || high! > total + EPSILON)) continue;
      const torn = spans.some(
        ([low, high]) =>
          joints.filter((joint) => joint > low! + EPSILON && joint < high! - EPSILON).length > 1,
      );
      if (torn) continue;
      const centre = start + width / 2;
      bays.push([Math.max(0, centre - width / 2), Math.min(total, centre + width / 2)]);
    }
    return { layout, bays };
  };
  const shifts = Array.from({ length: Math.floor(base.width / 2 / SHIFT_STEP) }, (_, k) => [
    (k + 1) * SHIFT_STEP,
    -(k + 1) * SHIFT_STEP,
  ]).flat();
  const best = shifts.reduce((chosen, shift) => {
    const next = place(shift);
    return next.bays.length > chosen.bays.length ? next : chosen;
  }, place(0));
  run.forEach((i, k) => {
    const [offset, length] = [offsets[k]!, lengths[i]!];
    const bays =
      length < EPSILON
        ? []
        : best.bays.flatMap(([from, to]): Span[] => {
            const low = Math.max(from, offset);
            const high = Math.min(to, offset + length);
            if (high - low < SNAP) return [];
            const start = low - offset < SNAP ? 0 : (low - offset) / length;
            const end = offset + length - high < SNAP ? 1 : (high - offset) / length;
            return [[start, end]];
          });
    result[i] = { layout: best.layout, offset, length, bays, run: id };
  });
}
