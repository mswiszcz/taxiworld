import {
  BufferAttribute,
  Color,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bakedAo, bakedTintMask } from "./vertexAo.ts";

export interface BakedModel {
  solid: BufferGeometry | undefined;
  glow: BufferGeometry | undefined;
  atlas?: BufferGeometry | undefined;
  atlasGlow?: BufferGeometry | undefined;
  glass?: BufferGeometry | undefined;
  water?: BufferGeometry | undefined;
}

const GLOW_THRESHOLD = 0.05;
const KEPT = new Set(["position", "normal", "uv"]);

function glowing(material: Material): material is MeshStandardMaterial {
  return (
    material instanceof MeshStandardMaterial &&
    material.emissiveIntensity *
      Math.max(material.emissive.r, material.emissive.g, material.emissive.b) >
      GLOW_THRESHOLD
  );
}

export interface BakeOptions {
  local?: boolean;
  glowSplit?: boolean;
  surfaceOf?: (material: string) => number;
  atlasOf?: (material: string) => "solid" | "glow" | undefined;
  glassOf?: (material: string) => boolean;
  waterOf?: (material: string) => boolean;
}

export function bakeModel(
  root: Object3D,
  { local = false, glowSplit = true, surfaceOf, atlasOf, glassOf, waterOf }: BakeOptions = {},
): BakedModel {
  const source = local ? root.clone() : root;
  if (local) {
    source.position.set(0, 0, 0);
    source.rotation.set(0, 0, 0);
    source.scale.set(1, 1, 1);
    source.removeFromParent();
  }
  source.updateMatrixWorld(true);
  const solid: BufferGeometry[] = [];
  const glow: BufferGeometry[] = [];
  const atlasParts: BufferGeometry[] = [];
  const atlasGlowParts: BufferGeometry[] = [];
  const glassParts: BufferGeometry[] = [];
  const waterParts: BufferGeometry[] = [];
  const color = new Color();
  source.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (!(material instanceof MeshStandardMaterial)) return;
    const input = object.geometry as BufferGeometry;
    const geometry = input.index ? input.toNonIndexed() : input.clone();
    const ao = bakedAo(geometry);
    const tintMask = bakedTintMask(geometry);
    for (const name of Object.keys(geometry.attributes)) {
      if (!KEPT.has(name)) geometry.deleteAttribute(name);
    }
    geometry.setAttribute("ao", ao);
    geometry.setAttribute("tintMask", tintMask);
    geometry.applyMatrix4(object.matrixWorld);
    const atlasKind = atlasOf?.(material.name);
    if (atlasKind) {
      if (!geometry.getAttribute("uv")) {
        const uv = new Float32Array(geometry.getAttribute("position").count * 2);
        geometry.setAttribute("uv", new BufferAttribute(uv, 2));
      }
      const colors = new Float32Array(geometry.getAttribute("position").count * 3).fill(1);
      geometry.setAttribute("color", new BufferAttribute(colors, 3));
      (atlasKind === "glow" ? atlasGlowParts : atlasParts).push(geometry);
      return;
    }
    if (glassOf?.(material.name)) {
      geometry.deleteAttribute("uv");
      const colors = new Float32Array(geometry.getAttribute("position").count * 3);
      color.copy(material.color);
      for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
      geometry.setAttribute("color", new BufferAttribute(colors, 3));
      glassParts.push(geometry);
      return;
    }
    if (waterOf?.(material.name)) {
      const count = geometry.getAttribute("position").count;
      const uv = geometry.getAttribute("uv");
      const shore = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        shore[i * 2] = uv ? uv.getX(i) : 0.15;
        shore[i * 2 + 1] = 0.5;
      }
      geometry.deleteAttribute("uv");
      geometry.setAttribute("shore", new BufferAttribute(shore, 2));
      waterParts.push(geometry);
      return;
    }
    const lit = glowSplit && glowing(material);
    if (surfaceOf && !lit) geometry.deleteAttribute("uv");
    color.copy(material.color);
    if (!glowSplit && glowing(material)) {
      color.lerp(material.emissive, 0.5).multiplyScalar(1 + material.emissiveIntensity * 0.25);
    }
    const colors = new Float32Array(geometry.getAttribute("position").count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    if (surfaceOf) {
      const surfaces = new Float32Array(colors.length / 3).fill(surfaceOf(material.name));
      geometry.setAttribute("wallSurface", new BufferAttribute(surfaces, 1));
    }
    (lit ? glow : solid).push(geometry);
  });
  const result: BakedModel = { solid: merge(solid), glow: merge(glow) };
  if (atlasOf) {
    result.atlas = merge(atlasParts);
    result.atlasGlow = merge(atlasGlowParts);
  }
  if (glassOf) {
    result.glass = merge(glassParts);
  }
  if (waterOf) {
    result.water = merge(waterParts);
  }
  return result;
}

function merge(parts: BufferGeometry[]): BufferGeometry | undefined {
  if (parts.length === 0) return undefined;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  merged?.computeBoundingSphere();
  return merged ?? undefined;
}

export function bakeSingle(root: Object3D): BufferGeometry {
  const { solid } = bakeModel(root, { glowSplit: false });
  if (!solid) throw new Error("Model has no meshes");
  return solid;
}

const cachedBakedModels = new WeakMap<Object3D, BakedModel>();
const cachedSingleGeometries = new WeakMap<Object3D, BufferGeometry>();

/** Returns cached merged geometries for default non-local baked models (do not dispose). */
export function cachedBakeModel(root: Object3D): BakedModel {
  let baked = cachedBakedModels.get(root);
  if (!baked) {
    baked = bakeModel(root);
    cachedBakedModels.set(root, baked);
  }
  return baked;
}

/** Returns cached merged single BufferGeometry for a loaded GLB root (do not dispose). */
export function cachedBakeSingle(root: Object3D): BufferGeometry {
  let geometry = cachedSingleGeometries.get(root);
  if (!geometry) {
    geometry = bakeSingle(root);
    cachedSingleGeometries.set(root, geometry);
  }
  return geometry;
}
