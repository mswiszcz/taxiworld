import { Color, ShapeUtils, Vector2 } from "three";
import type { Vec2 } from "@taxiworld/shared";
import {
  KIND_SURFACE,
  WALL_SURFACE,
  encodeBlankLine,
  feltColor,
  type FacadeStyle,
} from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Screen, Stretch } from "../exposure.ts";
import { edgePieces, edgeU, frontageBays, type EdgeBays } from "../frontage.ts";
import { storeyBands } from "../plots.ts";
import { BAY_METRES, BAY_WINDOWS } from "../../facadeAtlas.ts";
import { PLAIN, planUv, type Quad, type Span } from "../quads.ts";
import { gridTop, gridUv, lineAbove, type StoreyGrid } from "../storeys.ts";

const OVERLAP = 1e-3;
const DEGENERATE = 1e-3;

interface Run {
  from: number;
  to: number;
  facade: [number, number];
}

export function bodyQuads(
  slice: SliceEnvelope,
  exposure: readonly EdgeExposure[],
  facades: readonly [number, number][],
  style: FacadeStyle,
  frontage: readonly EdgeBays[] = frontageBays(slice.ring, slice.edges, style.windows, exposure),
): Quad[] {
  const { ring, start, wallTop, grid } = slice;
  const surface = KIND_SURFACE[style.kind];
  const bands = storeyBands(style, slice.owner, grid);
  const heights = [
    start,
    ...bands.flatMap(({ from, to }) => [from, to]).filter((h) => h > start && h < wallTop),
    wallTop,
  ].sort((p, q) => p - q);
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const walls = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const { length, stretches } = exposure[i]!;
    if (length < DEGENERATE) return [];
    const bays = frontage[i]!;
    const point = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const fronted = slice.edges[i]!.kind === "open" && slice.edges[i]!.street;
    return wallRuns(bays, stretches, exposure[i]!.screens ?? [], facades[i]!, grid).flatMap(
      ({ from, to, facade }) =>
        (fronted ? heights : [start, wallTop]).slice(1).map((high, k, tops): Quad => {
          const low = k > 0 ? tops[k - 1]! : start;
          const band = fronted
            ? bands.find((band) => band.from <= low && high <= band.to)
            : undefined;
          return {
            corners: [
              at(point(from), low),
              at(point(to), low),
              at(point(to), high),
              at(point(from), high),
            ],
            uv: [
              [edgeU(bays, from), gridUv(grid, low)],
              [edgeU(bays, to), gridUv(grid, low)],
              [edgeU(bays, to), gridUv(grid, high)],
              [edgeU(bays, from), gridUv(grid, high)],
            ],
            color: new Color(style.wall).multiplyScalar(band?.shade ?? 1),
            facade,
            surface,
          };
        }),
    );
  });
  return slice.roof.inner ? walls : [...walls, ...cap(ring, wallTop, feltColor(style.roof))];
}

function wallRuns(
  bays: EdgeBays,
  stretches: readonly Stretch[],
  screens: readonly Screen[],
  facade: [number, number],
  grid: StoreyGrid,
): Run[] {
  const { length } = bays;
  const over = (from: number, to: number) => (span: { from: number; to: number }) =>
    (Math.min(to, span.to) - Math.max(from, span.from)) * length > OVERLAP;
  const covered = (from: number, to: number) =>
    Math.max(
      -Infinity,
      ...stretches.filter(over(from, to)).map((stretch) => blankLine(stretch, grid)),
      ...screens
        .filter((screen) =>
          cuts(bays, facade[0], Math.max(from, screen.from), Math.min(to, screen.to), [from, to]),
        )
        .map(({ top }) => (top > grid.origin ? lineAbove(grid, top) : -Infinity)),
    );
  const pieces = edgePieces(bays).map(({ from, to, windowed }): Run => ({
    from,
    to,
    facade: !windowed ? PLAIN : facade[0] < 0 ? facade : blanked(facade, covered(from, to), grid),
  }));
  return pieces.reduce<Run[]>((runs, run) => {
    if ((run.to - run.from) * length < OVERLAP) return runs;
    const last = runs.at(-1);
    if (last && last.facade[0] === run.facade[0] && last.facade[1] === run.facade[1])
      last.to = run.to;
    else runs.push({ ...run });
    return runs;
  }, []);
}

function cuts(bays: EdgeBays, row: number, from: number, to: number, piece: Span): boolean {
  if ((to - from) * bays.length <= OVERLAP) return false;
  const [u0, u1] = [edgeU(bays, from), edgeU(bays, to)].sort((p, q) => p - q) as [number, number];
  const [p0, p1] = [edgeU(bays, piece[0]), edgeU(bays, piece[1])].sort((p, q) => p - q) as [
    number,
    number,
  ];
  const windows = BAY_WINDOWS[row];
  const openings: Span[] = windows
    ? Array.from(
        { length: Math.ceil(p1 / BAY_METRES) - Math.floor(p0 / BAY_METRES) },
        (_, k) => (Math.floor(p0 / BAY_METRES) + k) * BAY_METRES,
      ).flatMap((start) => windows.map(([c, half]): Span => [start + c - half, start + c + half]))
    : [[p0, p1]];
  return openings.some(
    ([o0, o1]) =>
      Math.min(u1, o1) - Math.max(u0, o0) > OVERLAP && (u0 > o0 + OVERLAP || u1 < o1 - OVERLAP),
  );
}

function blankLine({ contact, hiddenTo }: Stretch, grid: StoreyGrid): number {
  return contact.kind === "solid" && hiddenTo > grid.origin ? lineAbove(grid, hiddenTo) : -Infinity;
}

function blanked(facade: [number, number], line: number, grid: StoreyGrid): [number, number] {
  if (line === -Infinity) return facade;
  return line >= gridTop(grid) - 1e-6 ? PLAIN : [facade[0], encodeBlankLine(line)];
}

function cap(ring: readonly Vec2[], top: number, color: Color): Quad[] {
  const contour = ring.map(([x, y]) => new Vector2(x, y));
  return ShapeUtils.triangulateShape(contour, []).map((face) => {
    const points = face.map((k) => ring[k]!);
    return {
      corners: points.map(([x, y]): [number, number, number] => [x, top, -y]),
      uv: points.map(planUv),
      color,
      facade: PLAIN,
      surface: WALL_SURFACE.felt,
    };
  });
}
