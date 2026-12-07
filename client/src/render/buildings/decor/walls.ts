import { Color, ShapeUtils, Vector2 } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { BAY_METRES, wallSpan } from "../../facadeAtlas.ts";
import {
  KIND_SURFACE,
  WALL_SURFACE,
  encodeBlankLine,
  feltColor,
  type FacadeStyle,
} from "../../facades.ts";
import type { SliceEnvelope } from "../envelope.ts";
import type { EdgeExposure, Stretch } from "../exposure.ts";
import { plotAt, storeyBands, type PlotLook, type SlicePlots } from "../plots.ts";
import { PLAIN, planUv, type Quad } from "../quads.ts";
import { gridTop, gridUv, lineAbove, type StoreyGrid } from "../storeys.ts";

const OVERLAP = 1e-3;
const DEGENERATE = 1e-3;

interface Run {
  from: number;
  to: number;
  facade: [number, number];
  look?: PlotLook;
}

export function bodyQuads(
  slice: SliceEnvelope,
  exposure: readonly EdgeExposure[],
  facades: readonly [number, number][],
  style: FacadeStyle,
  plots: SlicePlots,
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
    const span = wallSpan(length);
    const point = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const lookAt = (t: number) => plotAt(plots, i, t)?.look;
    const fronted = slice.edges[i]!.kind === "open" && slice.edges[i]!.street;
    return wallRuns(length, stretches, facades[i]!, grid, lookAt).flatMap(
      ({ from, to, facade, look }) =>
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
              [from * span, gridUv(grid, low)],
              [to * span, gridUv(grid, low)],
              [to * span, gridUv(grid, high)],
              [from * span, gridUv(grid, high)],
            ],
            color: new Color(look?.wall ?? style.wall).multiplyScalar(band?.shade ?? 1),
            facade:
              band?.windows !== undefined && facade[0] >= 0 ? [band.windows, facade[1]] : facade,
            surface,
          };
        }),
    );
  });
  return slice.roof.inner ? walls : [...walls, ...cap(ring, wallTop, feltColor(style.roof))];
}

function wallRuns(
  length: number,
  stretches: readonly Stretch[],
  facade: [number, number],
  grid: StoreyGrid,
  lookAt: (t: number) => PlotLook | undefined,
): Run[] {
  const bays = wallSpan(length) / BAY_METRES;
  const covered = (from: number, to: number) =>
    Math.max(
      -Infinity,
      ...stretches
        .filter(
          (stretch) => (Math.min(to, stretch.to) - Math.max(from, stretch.from)) * length > OVERLAP,
        )
        .map((stretch) => blankLine(stretch, grid)),
    );
  return Array.from({ length: bays }, (_, k) => k).reduce<Run[]>((runs, k) => {
    const [from, to] = [k / bays, (k + 1) / bays];
    const look = lookAt((from + to) / 2);
    const bay = facade[0] < 0 ? facade : blanked(windowed(facade, look), covered(from, to), grid);
    const last = runs.at(-1);
    if (last && last.look === look && last.facade[0] === bay[0] && last.facade[1] === bay[1])
      last.to = to;
    else runs.push({ from, to, facade: bay, look });
    return runs;
  }, []);
}

export function windowed(facade: [number, number], look?: PlotLook): [number, number] {
  if (!look) return facade;
  return [look.windows, facade[1] >= 0 ? look.windows : facade[1]];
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
