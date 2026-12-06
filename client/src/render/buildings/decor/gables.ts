import type { BufferGeometry, Color } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { lerp } from "../../cityMath.ts";
import { WALL_SURFACE } from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import { STEP, type EdgeExposure, type Stretch } from "../exposure.ts";
import { PLAIN, quadGeometry, type Quad, type Span } from "../quads.ts";
import type { HeightOnRoof, RoofPoint } from "../roofShape.ts";

export const GABLE_COPING = { overhang: 0.05, depth: 0.08 };
const SEAT_STEP = 0.1;
const SEAT_SLACK = 1e-3;
const OPEN_END = 1e-3;

export interface Gable {
  edge: number;
  rake: RoofPoint[];
  outward: Vec2;
  stone: Color;
}

type Profile = [t: number, height: number][];

export function gableCopings(
  { roof }: SliceEnvelope,
  gables: readonly Gable[],
  edges: readonly EdgeExposure[],
  slices: readonly SliceEnvelope[],
): BufferGeometry[] {
  return gables.flatMap((gable) => {
    const { length, stretches } = edges[gable.edge]!;
    const profile = rakeProfile(gable.rake);
    return copedSpans(profile, stretches, slices)
      .flatMap((span) => seatedSpans(gable, profile, roof.heightAt, span, length))
      .filter(([from, to]) => (to - from) * length >= STEP)
      .flatMap((span) => copingGeometry(gable, profile, span) ?? []);
  });
}

function seatedSpans(
  { rake, outward: [nx, ny] }: Gable,
  profile: Profile,
  roofAt: HeightOnRoof,
  [from, to]: Span,
  length: number,
): Span[] {
  const [a] = rake[0]!;
  const [b] = rake.at(-1)!;
  const { overhang, depth } = GABLE_COPING;
  const steps = Math.max(1, Math.ceil(((to - from) * length) / SEAT_STEP));
  const seated = Array.from({ length: steps + 1 }, (_, k) => {
    const t = lerp(from, to, k / steps);
    const roof = roofAt(lerp(a[0], b[0], t) - nx * overhang, lerp(a[1], b[1], t) - ny * overhang);
    return [t, roof === undefined || roof <= heightOn(profile, t) + depth + SEAT_SLACK] as const;
  });
  const spans: [number, number][] = [];
  seated.forEach(([t, ok], k) => {
    if (!ok) return;
    const last = spans.at(-1);
    if (last && k > 0 && seated[k - 1]![1]) last[1] = t;
    else spans.push([t, t]);
  });
  return spans;
}

function rakeProfile(rake: readonly RoofPoint[]): Profile {
  const [a] = rake[0]!;
  const [b] = rake.at(-1)!;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const squared = dx * dx + dy * dy;
  return rake.map(([[x, y], h]) => [
    Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / squared)),
    h,
  ]);
}

function heightOn(profile: Profile, t: number): number {
  const k = profile.findIndex(([at], i) => i > 0 && at >= t);
  const [t0, h0] = profile[Math.max(0, k - 1)]!;
  const [t1, h1] = profile[Math.max(0, k)]!;
  return t1 - t0 < 1e-9 ? Math.max(h0, h1) : lerp(h0, h1, (t - t0) / (t1 - t0));
}

function coverTop({ contact, hiddenTo }: Stretch, slices: readonly SliceEnvelope[]): number {
  if (contact.kind === "street" || contact.kind === "nothing" || contact.slice === undefined)
    return hiddenTo;
  const { roof, wallTop } = slices[contact.slice]!;
  return roof.inner ? hiddenTo : hiddenTo + roof.eaves - wallTop;
}

function copedSpans(
  profile: Profile,
  stretches: readonly Stretch[],
  slices: readonly SliceEnvelope[],
): Span[] {
  const spans: [number, number][] = [];
  const keep = (from: number, to: number) => {
    const last = spans.at(-1);
    if (last && from - last[1] < 1e-9) last[1] = to;
    else spans.push([from, to]);
  };
  for (const stretch of stretches) {
    const limit = coverTop(stretch, slices) + GABLE_COPING.depth;
    const cuts = [
      stretch.from,
      ...profile.map(([t]) => t).filter((t) => t > stretch.from && t < stretch.to),
      stretch.to,
    ];
    cuts.slice(1).forEach((t1, k) => {
      const t0 = cuts[k]!;
      const [h0, h1] = [heightOn(profile, t0), heightOn(profile, t1)];
      if (h0 > limit && h1 > limit) keep(t0, t1);
      else if (h0 > limit) keep(t0, lerp(t0, t1, (limit - h0) / (h1 - h0)));
      else if (h1 > limit) keep(lerp(t0, t1, (limit - h0) / (h1 - h0)), t1);
    });
  }
  return spans;
}

function copingGeometry(
  { rake, outward: [nx, ny], stone }: Gable,
  profile: Profile,
  [from, to]: Span,
): BufferGeometry | undefined {
  const { overhang, depth } = GABLE_COPING;
  const [a] = rake[0]!;
  const [b] = rake.at(-1)!;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const at = (t: number, side: number, h: number): [number, number, number] => [
    lerp(a[0], b[0], t) + nx * overhang * side,
    h,
    -(lerp(a[1], b[1], t) + ny * overhang * side),
  ];
  const ts = [from, ...profile.map(([t]) => t).filter((t) => t > from && t < to), to];
  const quads = ts.slice(1).flatMap((t1, k): Quad[] => {
    const t0 = ts[k]!;
    if ((t1 - t0) * length < 1e-3) return [];
    const [low, high] = [heightOn(profile, t0), heightOn(profile, t1)];
    const [u0, u1] = [t0 * length, t1 * length];
    const uv: [number, number][] = [
      [u0, low],
      [u1, high],
      [u1, high + depth],
      [u0, low + depth],
    ];
    const stoneFace = { color: stone, facade: PLAIN, surface: WALL_SURFACE.stone };
    return [
      {
        corners: [at(t0, 1, low), at(t1, 1, high), at(t1, 1, high + depth), at(t0, 1, low + depth)],
        uv,
        ...stoneFace,
      },
      {
        corners: [
          at(t0, 1, low + depth),
          at(t1, 1, high + depth),
          at(t1, -1, high + depth),
          at(t0, -1, low + depth),
        ],
        uv: [uv[3]!, uv[2]!, uv[2]!, uv[3]!],
        ...stoneFace,
      },
    ];
  });
  const cap = (t: number, side: number): Quad => {
    const h = heightOn(profile, t);
    return {
      corners: [at(t, -side, h), at(t, side, h), at(t, side, h + depth), at(t, -side, h + depth)],
      uv: [
        [0, h],
        [2 * overhang, h],
        [2 * overhang, h + depth],
        [0, h + depth],
      ],
      color: stone,
      facade: PLAIN,
      surface: WALL_SURFACE.stone,
    };
  };
  if (from * length > OPEN_END) quads.push(cap(from, 1));
  if ((1 - to) * length > OPEN_END) quads.push(cap(to, -1));
  return quadGeometry(quads);
}
