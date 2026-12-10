import {
  BufferAttribute,
  Color,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type BufferGeometry,
  type Object3D,
  type ColorRepresentation,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakedAo, withVertexAo } from "../vertexAo.ts";

export const REFLECTION = { paint: 1.15, baked: 0.65, chrome: 1.55, glass: 1.45 } as const;

const materials = new Map<string, MeshStandardMaterial>();
const skyReflective = new Set<MeshStandardMaterial>();
let skyReflection: Texture | null = null;

export function paint(color: ColorRepresentation, roughness = 0.6, metalness = 0.1) {
  const key = `${String(color)}|${roughness}|${metalness}`;
  let material = materials.get(key);
  if (!material) {
    material = new MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
    materials.set(key, material);
  }
  return material;
}

export function reflectSky<T extends MeshStandardMaterial>(material: T, intensity: number): T {
  material.envMapIntensity = intensity;
  material.envMap = skyReflection;
  if (!skyReflective.has(material)) {
    skyReflective.add(material);
    material.addEventListener("dispose", () => skyReflective.delete(material));
  }
  return material;
}

const aoVariants = new WeakMap<MeshStandardMaterial, MeshStandardMaterial>();

export function withBakedAo<T extends MeshStandardMaterial>(material: T): T {
  if (material.defines?.USE_VERTEX_AO !== undefined) return material;
  let variant = aoVariants.get(material);
  if (!variant) {
    variant = withVertexAo(material.clone());
    if (skyReflective.has(material)) reflectSky(variant, material.envMapIntensity);
    aoVariants.set(material, variant);
  }
  return variant as T;
}

export function setSkyReflection(map: Texture | null): void {
  skyReflection = map;
  for (const material of skyReflective) material.envMap = map;
}

export function canvasTexture(
  size: number,
  draw: (context: CanvasRenderingContext2D) => void,
): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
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

export const bakedMaterial = reflectSky(
  new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    flatShading: true,
  }),
  REFLECTION.baked,
);

export function bakeGeometry(group: Object3D): BufferGeometry {
  const [part] = bakeParts(group, false);
  if (!part) throw new Error("Nothing to bake");
  return part.geometry;
}

interface CabPart {
  geometry: BufferGeometry;
  map: Texture | null;
}

export function bakeCabParts(group: Object3D): CabPart[] {
  return bakeParts(group, true);
}

function bakeParts(group: Object3D, retainMaps: boolean): CabPart[] {
  group.updateMatrixWorld(true);
  const batches = new Map<Texture | null, BufferGeometry[]>();
  const color = new Color();
  const tinted = new Color();
  group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    const source = object.geometry as BufferGeometry;
    const mapped = material.map ? source.getAttribute(material.map.channel ? "uv1" : "uv") : null;
    const map = retainMaps && material.name !== "plate" && mapped ? material.map : null;
    const geometry = source.index ? source.toNonIndexed() : source.clone();
    const ao = bakedAo(geometry);
    if (map?.channel) geometry.setAttribute("uv", geometry.getAttribute("uv1"));
    geometry.applyMatrix4(object.matrixWorld);
    const vertexTint = material.vertexColors ? geometry.getAttribute("color") : undefined;
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position" && name !== "normal" && !(name === "uv" && map)) {
        geometry.deleteAttribute(name);
      }
    }
    geometry.setAttribute("ao", ao);
    if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
    color
      .copy(material.color)
      .add(material.emissive.clone().multiplyScalar(material.emissiveIntensity * 0.5));
    const colors = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      if (vertexTint)
        tinted
          .fromBufferAttribute(vertexTint, i / 3)
          .multiply(color)
          .toArray(colors, i);
      else color.toArray(colors, i);
    }
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    const parts = batches.get(map) ?? [];
    parts.push(geometry);
    batches.set(map, parts);
  });
  return Array.from(batches, ([map, parts]) => {
    const geometry = mergeGeometries(parts, false);
    for (const part of parts) part.dispose();
    if (!geometry) throw new Error("Could not merge model geometry");
    geometry.computeBoundingSphere();
    return { geometry, map };
  });
}
