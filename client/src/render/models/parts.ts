import {
  BufferAttribute,
  Color,
  BoxGeometry,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Object3D,
  type ColorRepresentation,
  type Material,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const materials = new Map<string, MeshStandardMaterial>();

export function paint(color: ColorRepresentation, roughness = 0.6, metalness = 0.1) {
  const key = `${String(color)}|${roughness}|${metalness}`;
  let material = materials.get(key);
  if (!material) {
    material = new MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
    materials.set(key, material);
  }
  return material;
}

export function mesh(
  geometry: BufferGeometry,
  material: Material,
  position: [number, number, number] = [0, 0, 0],
): Mesh {
  const result = new Mesh(geometry, material);
  result.position.set(...position);
  result.castShadow = true;
  return result;
}

export function box(
  size: [number, number, number],
  material: Material,
  position: [number, number, number] = [0, 0, 0],
): Mesh {
  return mesh(new BoxGeometry(...size), material, position);
}

export function ball(
  radius: number,
  material: Material,
  position: [number, number, number] = [0, 0, 0],
  segments = 10,
): Mesh {
  return mesh(new SphereGeometry(radius, segments, Math.max(6, segments - 2)), material, position);
}

export function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  material: Material,
  position: [number, number, number] = [0, 0, 0],
  segments = 12,
): Mesh {
  return mesh(new CylinderGeometry(radiusTop, radiusBottom, height, segments), material, position);
}

export const bakedMaterial = new MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.55,
  flatShading: true,
});

export function bakeGeometry(group: Object3D): BufferGeometry {
  group.updateMatrixWorld(true);
  const parts: BufferGeometry[] = [];
  const color = new Color();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    const source = object.geometry as BufferGeometry;
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    geometry.applyMatrix4(object.matrixWorld);
    geometry.deleteAttribute("uv");
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    color
      .copy(material.color)
      .add(material.emissive.clone().multiplyScalar(material.emissiveIntensity * 0.5));
    const colors = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    parts.push(geometry);
  });
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error("Nothing to bake");
  merged.computeBoundingSphere();
  return merged;
}
