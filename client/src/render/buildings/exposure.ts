import { pointInPolygon, type Vec2 } from "@taxiworld/shared";
import { direction, distanceToSegment, lerp } from "../cityMath.ts";
import type { CityEnvelope, SliceEnvelope } from "./envelope.ts";
import type { Span } from "./quads.ts";
import { insideStretches, type Solid, type SolidGrid } from "./solids.ts";

export const PROBE_OUT = 0.3;
export const STEP = 1;
export const EXPOSED = 0.05;
export const CONTACT_MIN = 1;
export const FLUSH = 0.08;
const SLIVER = 1e-3;
const PROBES = [PROBE_OUT / 2, PROBE_OUT];
const FACING = [CONTACT_MIN / 2, CONTACT_MIN];
const SCREEN_NEAR = 0.02;
const NUDGE = 0.05;

export type Contact =
  | { kind: "street" }
  | { kind: "nothing" }
  | { kind: "solid" | "corner"; slice?: number; sibling: boolean };

export interface Stretch {
  from: number;
  to: number;
  contact: Contact;
  hiddenTo: number;
  clearance: number;
}

export interface Screen {
  from: number;
  to: number;
  top: number;
}

export interface EdgeExposure {
  length: number;
  stretches: Stretch[];
  screens?: Screen[];
}

export type CityExposure = ReadonlyMap<number, EdgeExposure[]>;

interface Cover {
  solid: Solid;
  depth: number;
  from: number;
  to: number;
}

interface Piece {
  from: number;
  to: number;
  solid?: Solid;
  hiddenTo: number;
}

export function exposeCity(env: CityEnvelope, solids: SolidGrid): CityExposure {
  return new Map(
    env.slices.map((slice) => [
      slice.id,
      slice.ring.map((_, i) => exposeEdge(env, solids, slice, i)),
    ]),
  );
}

function exposeEdge(
  env: CityEnvelope,
  solids: SolidGrid,
  slice: SliceEnvelope,
  i: number,
): EdgeExposure {
  const a = slice.ring[i]!;
  const b = slice.ring[(i + 1) % slice.ring.length]!;
  const [dx, dy] = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = (t: number, reach: number): Vec2 => [
    lerp(a[0], b[0], t) + dy * reach,
    lerp(a[1], b[1], t) - dx * reach,
  ];
  const [mx, my] = along(0.5, PROBE_OUT);
  const covers = [...solids.near(mx, my, length / 2 + PROBE_OUT)]
    .filter((solid) => solid.slice !== slice.id)
    .flatMap((solid) =>
      PROBES.flatMap((depth) =>
        insideStretches(along(0, depth), along(1, depth), solid.ring).map(([from, to]): Cover => ({
          solid,
          depth,
          from,
          to,
        })),
      ),
    );
  let facing: Cover[] | undefined;
  const faced = (from: number, to: number) => {
    if (slice.edges[i]!.kind !== "open") return Infinity;
    facing ??= facingCovers(solids, slice.id, along, length);
    return Math.min(
      Infinity,
      ...facing
        .filter((cover) => cover.from < to - slack && cover.to > from + slack)
        .map(({ depth }) => depth),
    );
  };
  const steps = Math.max(1, Math.ceil(length / STEP));
  const cuts = [
    ...Array.from({ length: steps + 1 }, (_, k) => k / steps),
    ...covers.flatMap(({ from, to }) => [from, to]),
  ]
    .sort((m, n) => m - n)
    .reduce<number[]>((kept, t) => {
      if (kept.length === 0 || (t - kept.at(-1)!) * length >= SLIVER) kept.push(t);
      else if (t === 1) kept[kept.length - 1] = 1;
      return kept;
    }, []);
  const slack = SLIVER / length;
  const pieces = cuts.slice(1).map((to, k): Piece => {
    const from = cuts[k]!;
    let piece: Piece = { from, to, hiddenTo: -Infinity };
    for (const cover of covers) {
      if (cover.from > from + slack || cover.to < to - slack) continue;
      const height = Math.max(
        ...[from, (from + to) / 2, to].map(
          (t) => cover.solid.heightAt(...along(t, cover.depth)) ?? -Infinity,
        ),
      );
      if (!piece.solid || height > piece.hiddenTo)
        piece = { from, to, solid: cover.solid, hiddenTo: height };
    }
    return piece;
  });
  const runs = pieces.reduce<Piece[][]>((groups, piece) => {
    const last = groups.at(-1);
    if (last && last[0]!.solid === piece.solid) last.push(piece);
    else groups.push([piece]);
    return groups;
  }, []);
  closeWedge(runs, "first", a, length);
  closeWedge(runs, "last", b, length);
  const street = slice.edges[i]!.street;
  return {
    length,
    screens: screensOf(solids, slice.id, a, b),
    stretches: runs.flatMap((run) => {
      const { solid } = run[0]!;
      const level = run.reduce<Piece[]>((merged, piece) => {
        const last = merged.at(-1);
        if (
          last &&
          (last.hiddenTo === piece.hiddenTo || Math.abs(last.hiddenTo - piece.hiddenTo) < EXPOSED)
        )
          merged[merged.length - 1] = {
            ...last,
            to: piece.to,
            hiddenTo: Math.max(last.hiddenTo, piece.hiddenTo),
          };
        else merged.push(piece);
        return merged;
      }, []);
      if (!solid)
        return level.map(({ from, to, hiddenTo }): Stretch => ({
          from,
          to,
          contact: { kind: street ? "street" : "nothing" },
          hiddenTo,
          clearance: faced(from, to),
        }));
      const owner = solid.slice === undefined ? undefined : env.slices[solid.slice]!.building;
      const extent = (run.at(-1)!.to - run[0]!.from) * length;
      const contact: Contact = {
        kind: extent >= Math.min(CONTACT_MIN, length / 4) ? "solid" : "corner",
        slice: solid.slice,
        sibling: owner === slice.building,
      };
      return level.map(({ from, to, hiddenTo }): Stretch => ({
        from,
        to,
        contact,
        hiddenTo,
        clearance: Math.min(
          ...[from, (from + to) / 2, to].map((t) => gap(along(t, 0), solid.ring)),
        ),
      }));
    }),
  };
}

function screensOf(solids: SolidGrid, slice: number, a: Vec2, b: Vec2): Screen[] {
  const [dx, dy] = direction(a, b);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const local = ([x, y]: Vec2): Vec2 => [
    (x - a[0]) * dx + (y - a[1]) * dy,
    (x - a[0]) * dy - (y - a[1]) * dx,
  ];
  const world = ([s, d]: Vec2): Vec2 => [a[0] + dx * s + dy * d, a[1] + dy * s - dx * d];
  const [mx, my] = world([length / 2, CONTACT_MIN / 2]);
  return [...solids.near(mx, my, length / 2 + CONTACT_MIN)]
    .filter((solid) => solid.slice !== slice)
    .flatMap((solid) =>
      solid.ring.flatMap((p, k): Screen[] => {
        const q = solid.ring[(k + 1) % solid.ring.length]!;
        const ends = clip(local(p), local(q), length);
        if (!ends) return [];
        const [nx, ny] = direction(p, q);
        const heights = ends.flatMap((end) => {
          const [x, y] = world(end);
          return [NUDGE, -NUDGE].flatMap(
            (side) => solid.heightAt(x - ny * side, y + nx * side) ?? [],
          );
        });
        const top = heights.length > 0 ? Math.max(...heights) : Infinity;
        const [from, to] = [ends[0][0] / length, ends[1][0] / length].sort((u, v) => u - v);
        return [{ from: from!, to: to!, top }];
      }),
    );
}

function clip(p: Vec2, q: Vec2, length: number): [Vec2, Vec2] | undefined {
  const delta: Vec2 = [q[0] - p[0], q[1] - p[1]];
  let [enter, leave] = [0, 1];
  const bounds: Vec2[] = [
    [-delta[0], p[0]],
    [delta[0], length - p[0]],
    [-delta[1], p[1] - SCREEN_NEAR],
    [delta[1], CONTACT_MIN - p[1]],
  ];
  for (const [rate, room] of bounds) {
    if (Math.abs(rate) < 1e-12) {
      if (room < 0) return undefined;
      continue;
    }
    if (rate < 0) enter = Math.max(enter, room / rate);
    else leave = Math.min(leave, room / rate);
    if (enter > leave) return undefined;
  }
  const at = (t: number): Vec2 => [p[0] + delta[0] * t, p[1] + delta[1] * t];
  return [at(enter), at(leave)];
}

function facingCovers(
  solids: SolidGrid,
  slice: number,
  along: (t: number, reach: number) => Vec2,
  length: number,
): Cover[] {
  const [x, y] = along(0.5, CONTACT_MIN);
  return [...solids.near(x, y, length / 2 + CONTACT_MIN)]
    .filter((solid) => solid.slice !== slice)
    .flatMap((solid) =>
      FACING.flatMap((depth) =>
        insideStretches(along(0, depth), along(1, depth), solid.ring).map(([from, to]): Cover => ({
          solid,
          depth,
          from,
          to,
        })),
      ),
    );
}

export function visibleAt(
  exposure: readonly EdgeExposure[],
  slices: readonly SliceEnvelope[],
  height: number,
): Span[][] {
  return exposure.map(({ stretches }) =>
    stretches
      .filter((stretch) => coverTop(stretch, slices) < height - EXPOSED)
      .reduce<Span[]>((merged, { from, to }) => {
        const last = merged.at(-1);
        if (last && from - last[1] < 1e-6) merged[merged.length - 1] = [last[0], to];
        else merged.push([from, to]);
        return merged;
      }, []),
  );
}

export function clearOf(
  spans: readonly Span[][],
  exposure: readonly EdgeExposure[],
  slices: readonly SliceEnvelope[],
  height: number,
): Span[][] {
  return spans.map((open, i) =>
    exposure[i]!.stretches.filter(
      (stretch) => stretch.contact.kind === "solid" && coverTop(stretch, slices) >= height,
    ).reduce<Span[]>(
      (kept, { from, to }) =>
        kept.flatMap(([low, high]) => {
          const pieces: Span[] = [
            [low, Math.min(high, from)],
            [Math.max(low, to), high],
          ];
          return pieces.filter(([start, end]) => end - start > 1e-6);
        }),
      [...open],
    ),
  );
}

export function coverTop({ contact, hiddenTo }: Stretch, slices: readonly SliceEnvelope[]): number {
  if (contact.kind === "street" || contact.kind === "nothing" || contact.slice === undefined)
    return hiddenTo;
  const { roof, wallTop } = slices[contact.slice]!;
  return roof.inner ? hiddenTo : hiddenTo + roof.eaves - wallTop;
}

function closeWedge(runs: Piece[][], end: "first" | "last", corner: Vec2, length: number): void {
  const [at, beside] = end === "first" ? [0, 1] : [runs.length - 1, runs.length - 2];
  const open = runs[at];
  const covered = runs[beside];
  const solid = covered?.[0]!.solid;
  if (!open || !covered || !solid || open[0]!.solid) return;
  if ((open.at(-1)!.to - open[0]!.from) * length > CONTACT_MIN) return;
  if (gap(corner, solid.ring) > PROBE_OUT) return;
  const { hiddenTo } = end === "first" ? covered[0]! : covered.at(-1)!;
  const closed = open.map((piece) => ({ ...piece, solid, hiddenTo }));
  runs.splice(
    Math.min(at, beside),
    2,
    end === "first" ? [...closed, ...covered] : [...covered, ...closed],
  );
}

function gap([x, y]: Vec2, ring: Vec2[]): number {
  if (pointInPolygon(x, y, ring)) return 0;
  return Math.min(...ring.map((p, k) => distanceToSegment(x, y, p, ring[(k + 1) % ring.length]!)));
}
