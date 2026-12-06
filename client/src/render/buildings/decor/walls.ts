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
import { PLAIN, planUv, type Quad } from "../quads.ts";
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
): Quad[] {
  const { ring, start, wallTop, grid } = slice;
  const color = new Color(style.wall);
  const surface = KIND_SURFACE[style.kind];
  const at = ([x, y]: Vec2, h: number): [number, number, number] => [x, h, -y];
  const walls = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const { length, stretches } = exposure[i]!;
    if (length < DEGENERATE) return [];
    const span = wallSpan(length);
    const point = (t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return wallRuns(length, stretches, facades[i]!, grid).map(({ from, to, facade }): Quad => ({
      corners: [
        at(point(from), start),
        at(point(to), start),
        at(point(to), wallTop),
        at(point(from), wallTop),
      ],
      uv: [
        [from * span, gridUv(grid, start)],
        [to * span, gridUv(grid, start)],
        [to * span, gridUv(grid, wallTop)],
        [from * span, gridUv(grid, wallTop)],
      ],
      color,
      facade,
      surface,
    }));
  });
  return slice.roof.inner ? walls : [...walls, ...cap(ring, wallTop, feltColor(style.roof))];
}

function wallRuns(
  length: number,
  stretches: readonly Stretch[],
  facade: [number, number],
  grid: StoreyGrid,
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
    const bay = facade[0] < 0 ? facade : blanked(facade, covered(from, to), grid);
    const last = runs.at(-1);
    if (last && last.facade[0] === bay[0] && last.facade[1] === bay[1]) last.to = to;
    else runs.push({ from, to, facade: bay });
    return runs;
  }, []);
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
