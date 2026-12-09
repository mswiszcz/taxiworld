import { BufferAttribute, Vector3, type BufferGeometry } from "three";
import { ATLAS_ROWS, NO_ATLAS, WALL_SURFACE, type WallSurface } from "./facades.ts";

const MATERIAL_SURFACE: Readonly<Record<string, WallSurface>> = {
  cream: WALL_SURFACE.stone,
  sand: WALL_SURFACE.stone,
  portland: WALL_SURFACE.stone,
  granite: WALL_SURFACE.stone,
  pale_granite: WALL_SURFACE.stone,
  pink_granite: WALL_SURFACE.stone,
  dark_granite: WALL_SURFACE.stone,
  marble: WALL_SURFACE.stone,
  concrete: WALL_SURFACE.stucco,
  deck: WALL_SURFACE.stucco,
  slate: WALL_SURFACE.slate,
  jade_tile: WALL_SURFACE.slate,
  lead: WALL_SURFACE.zinc,
  brushed_alu: WALL_SURFACE.zinc,
  steel_dark: WALL_SURFACE.zinc,
  roof_felt: WALL_SURFACE.felt,
};

interface WindowTile {
  material: string;
  row: number;
  across: readonly [number, number];
  up: readonly [number, number];
}

const BAY_METRES = 4;
const WINDOW_TILES: readonly WindowTile[] = [
  { material: "glass_lancet", row: ATLAS_ROWS.gothic, across: [1.155, 1.845], up: [0.455, 4.465] },
  { material: "glass_arched", row: ATLAS_ROWS.arched, across: [0.44, 1.56], up: [0.85, 2.81] },
  { material: "glass_sash", row: ATLAS_ROWS.sash, across: [0.48, 1.52], up: [0.8, 2.72] },
];
const UPRIGHT_BELOW = 0.5;
const PANE_MIN = 0.3;

export function landmarkSurface(material: string): number {
  const window = WINDOW_TILES.findIndex((tile) => tile.material === material);
  return window >= 0 ? -1 - window : (MATERIAL_SURFACE[material] ?? WALL_SURFACE.plain);
}

interface Pane {
  tile: WindowTile;
  vertices: number[];
}

function panesOf(planes: ReadonlyMap<string, number[]>, uv: Float32Array): Pane[] {
  const panes: Pane[] = [];
  for (const [key, triangles] of planes) {
    const tile = WINDOW_TILES[Number(key.slice(0, key.indexOf(":")))]!;
    const paneOfCorner = new Map<string, Pane>();
    for (const first of triangles) {
      const vertices = [first, first + 1, first + 2];
      const corners = vertices.map(
        (vertex) =>
          `${Math.round(uv[vertex * 2]! * 1000)}:${Math.round(uv[vertex * 2 + 1]! * 1000)}`,
      );
      const touching = new Set(corners.flatMap((corner) => paneOfCorner.get(corner) ?? []));
      const [pane = { tile, vertices: [] }, ...others] = touching;
      if (touching.size === 0) panes.push(pane);
      for (const other of others) {
        pane.vertices.push(...other.vertices);
        panes.splice(panes.indexOf(other), 1);
        for (const [corner, owner] of paneOfCorner)
          if (owner === other) paneOfCorner.set(corner, pane);
      }
      pane.vertices.push(...vertices);
      for (const corner of corners) paneOfCorner.set(corner, pane);
    }
  }
  return panes;
}

function glaze(panes: readonly Pane[], uv: Float32Array, facade: Float32Array): void {
  panes.forEach(({ tile, vertices }, index) => {
    const along = vertices.map((vertex) => uv[vertex * 2]!);
    const height = vertices.map((vertex) => uv[vertex * 2 + 1]!);
    const [left, right] = [Math.min(...along), Math.max(...along)];
    const [foot, head] = [Math.min(...height), Math.max(...height)];
    if (right - left < PANE_MIN || head - foot < PANE_MIN) return;
    const fit = (value: number, from: number, to: number, [low, high]: readonly [number, number]) =>
      low + ((value - from) / (to - from)) * (high - low);
    for (const vertex of vertices) {
      uv[vertex * 2] = index * BAY_METRES + fit(uv[vertex * 2]!, left, right, tile.across);
      uv[vertex * 2 + 1] = fit(uv[vertex * 2 + 1]!, foot, head, tile.up);
      facade[vertex * 2] = tile.row;
    }
  });
}

export function dressLandmark(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute("position");
  const surface = geometry.getAttribute("wallSurface") as BufferAttribute | undefined;
  const count = position.count;
  const uv = new Float32Array(count * 2);
  const normals = new Float32Array(count * 3);
  const facade = new Float32Array(count * 2).fill(NO_ATLAS);
  const planes = new Map<string, number[]>();
  const corners = [new Vector3(), new Vector3(), new Vector3()] as const;
  const normal = new Vector3();
  const edge = new Vector3();
  const across = new Vector3();
  for (let first = 0; first + 2 < count; first += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, first + k));
    normal
      .subVectors(corners[1], corners[0])
      .cross(edge.subVectors(corners[2], corners[0]))
      .normalize();
    if (normal.lengthSq() === 0) normal.set(0, 1, 0);
    const upright = Math.abs(normal.y) <= UPRIGHT_BELOW;
    if (upright) across.set(normal.z, 0, -normal.x).normalize();
    corners.forEach((corner, k) => {
      const vertex = first + k;
      uv[vertex * 2] = upright ? corner.dot(across) : corner.x;
      uv[vertex * 2 + 1] = upright ? corner.y : corner.z;
      normal.toArray(normals, vertex * 3);
    });
    const code = surface?.getX(first) ?? 0;
    if (code >= 0) continue;
    for (let k = 0; k < 3; k++) surface!.setX(first + k, WALL_SURFACE.plain);
    if (!upright) continue;
    const plane = [-1 - code, across.x, across.z, normal.dot(corners[0])]
      .map((value, k) => (k === 0 ? value : Math.round(value * 100)))
      .join(":");
    planes.set(plane, [...(planes.get(plane) ?? []), first]);
  }
  glaze(panesOf(planes, uv), uv, facade);
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute("facade", new BufferAttribute(facade, 2));
  return geometry;
}
