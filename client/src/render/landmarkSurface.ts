import { BufferAttribute, Vector3, type BufferGeometry } from "three";
import { NO_ATLAS, WALL_SURFACE, type WallSurface } from "./facades.ts";

const MATERIAL_SURFACE: Readonly<Record<string, WallSurface>> = {
  cream: WALL_SURFACE.stone,
  sand: WALL_SURFACE.stone,
  portland: WALL_SURFACE.stone,
  granite: WALL_SURFACE.stone,
  pale_granite: WALL_SURFACE.stone,
  pink_granite: WALL_SURFACE.stone,
  slate: WALL_SURFACE.slate,
  lead: WALL_SURFACE.zinc,
};
const UPRIGHT_BELOW = 0.5;

export function landmarkSurface(material: string): WallSurface {
  return MATERIAL_SURFACE[material] ?? WALL_SURFACE.plain;
}

export function dressLandmark(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute("position");
  const count = position.count;
  const uv = new Float32Array(count * 2);
  const normals = new Float32Array(count * 3);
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
  }
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.setAttribute(
    "facade",
    new BufferAttribute(new Float32Array(count * 2).fill(NO_ATLAS), 2),
  );
  return geometry;
}
