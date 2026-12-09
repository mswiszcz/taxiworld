import {
  BoxGeometry,
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  ShaderChunk,
  SRGBColorSpace,
  type BufferGeometry,
  type ColorRepresentation,
  type DataTexture,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { REFLECTION, reflectSky } from "../models/parts.ts";
import { bakedAo, withVertexAo } from "../vertexAo.ts";
import { assignAnimalSkin, SPECIES_RIGS } from "./animalRig.ts";
import type { Species } from "./budget.ts";

const TINTED: Readonly<Record<string, number>> = { coat: 1, coat_dark: 1 };
const ZONE_NEUTRAL = new Color().setRGB(0.8, 0.8, 0.8, SRGBColorSpace).r;

const SKIN_PARS = /* glsl */ `
uniform highp sampler2D animalBones;
attribute vec4 skin;
attribute vec4 motion;
attribute vec4 pose;
mat4 animalBone(float bone, float row) {
  int x = int(bone) * 3;
  int y = int(row);
  vec4 a = texelFetch(animalBones, ivec2(x, y), 0);
  vec4 b = texelFetch(animalBones, ivec2(x + 1, y), 0);
  vec4 c = texelFetch(animalBones, ivec2(x + 2, y), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
vec3 animalPosed(vec3 rest, float row) {
  vec4 point = vec4(rest, 1.0);
  vec3 posed = (animalBone(skin.x, row) * point).xyz * skin.z;
  if (skin.w > 0.0) posed += (animalBone(skin.y, row) * point).xyz * skin.w;
  return posed;
}
vec3 animalKeyed(vec3 rest, vec3 keys) {
  return mix(animalPosed(rest, keys.x), animalPosed(rest, keys.y), keys.z);
}
`;

const ANIMATE = /* glsl */ `
vec3 animalRest = transformed;
transformed = animalKeyed(animalRest, motion.xyz);
if (motion.w > 0.0) {
  transformed = mix(transformed, animalKeyed(animalRest, pose.xyz), motion.w);
}
`;

export function animalMaterial(
  map: Texture | null = null,
  bonesTexture: DataTexture | null = null,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.75,
    flatShading: true,
  });
  withVertexAo(material);
  reflectSky(material, REFLECTION.baked);
  material.customProgramCacheKey = () =>
    (material.map ? "animal-skinned-map:" : "animal-skinned:") + (bonesTexture ? "bones" : "flat");
  material.onBeforeCompile = (shader) => {
    const tintExpr = material.map
      ? `instanceColor.rgb / ${ZONE_NEUTRAL.toFixed(4)}`
      : "instanceColor.rgb";
    const pars = bonesTexture ? `attribute float tint;\n${SKIN_PARS}` : "attribute float tint;";
    if (bonesTexture) {
      shader.uniforms.animalBones = { value: bonesTexture };
    }
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${pars}`)
      .replace(
        "#include <color_vertex>",
        ShaderChunk.color_vertex.replace(
          "vColor.rgb *= instanceColor.rgb;",
          `vColor.rgb *= mix(vec3(1.0), ${tintExpr}, tint);`,
        ),
      );
    if (bonesTexture) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\n${ANIMATE}`,
      );
    }
  };
  return material;
}

function suffixOf(root: Object3D, object: Object3D): string {
  let node = object;
  while (node.parent && node.parent !== root) node = node.parent;
  const prefix = root.name ? `${root.name}_` : "";
  return node.name.startsWith(prefix) ? node.name.slice(prefix.length) : node.name;
}

export function bakeAnimal(root: Object3D, species?: Species): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const resolved: Species = species ?? (root.name in SPECIES_RIGS ? (root.name as Species) : "dog");
  const toRoot = root.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  const color = new Color();
  const parts: BufferGeometry[] = [];
  const skinScratch: [number, number, number, number] = [0, 0, 1, 0];

  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const partSuffix = suffixOf(root, object);
    const geometry = (object.geometry as BufferGeometry).clone();
    geometry.applyMatrix4(matrix.multiplyMatrices(toRoot, object.matrixWorld));
    const ao = bakedAo(geometry);
    const uv = geometry.getAttribute("uv");
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position") geometry.deleteAttribute(name);
    }
    const pos = geometry.getAttribute("position");
    const count = pos.count;
    const skinArray = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      assignAnimalSkin(resolved, partSuffix, pos.getX(i), pos.getY(i), pos.getZ(i), skinScratch);
      skinArray[i * 4] = skinScratch[0];
      skinArray[i * 4 + 1] = skinScratch[1];
      skinArray[i * 4 + 2] = skinScratch[2];
      skinArray[i * 4 + 3] = skinScratch[3];
    }

    const material = object.material;
    const tint = TINTED[material.name] ?? 0;
    color.set(material.name === "coat" || material.name === "animal" ? "#ffffff" : material.color);
    const fill = (size: number, values: readonly number[]) => {
      const array = new Float32Array(count * size);
      for (let i = 0; i < array.length; i += size) array.set(values, i);
      return new BufferAttribute(array, size);
    };
    geometry.setAttribute(
      "uv",
      uv ? uv.clone() : new BufferAttribute(new Float32Array(count * 2), 2),
    );
    geometry.setAttribute("skin", new BufferAttribute(skinArray, 4));
    geometry.setAttribute("color", fill(3, color.toArray()));
    geometry.setAttribute("tint", fill(1, [tint]));
    geometry.setAttribute("ao", ao);
    parts.push(geometry);
  });
  const merged = parts.length > 0 ? mergeGeometries(parts, false) : null;
  for (const part of parts) part.dispose();
  return merged ?? standIn();
}

function standIn(): BufferGeometry {
  const box = new BoxGeometry(0.4, 0.3, 0.2).translate(0, 0.15, 0);
  box.deleteAttribute("normal");
  const count = box.getAttribute("position").count;
  box.setAttribute("color", new BufferAttribute(new Float32Array(count * 3).fill(0.6), 3));
  const skin = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) skin[i * 4 + 2] = 1;
  box.setAttribute("skin", new BufferAttribute(skin, 4));
  box.setAttribute("tint", new BufferAttribute(new Float32Array(count), 1));
  box.setAttribute("ao", new BufferAttribute(new Float32Array(count).fill(1), 1));
  return box;
}

export interface Motion {
  rowA0: number;
  rowA1: number;
  fracA: number;
  blend: number;
  rowB0: number;
  rowB1: number;
  fracB: number;
}

export const STILL: Motion = {
  rowA0: 0,
  rowA1: 0,
  fracA: 0,
  blend: 0,
  rowB0: 0,
  rowB1: 0,
  fracB: 0,
};

export class AnimalLayer {
  readonly mesh: InstancedMesh;
  private readonly motion: InstancedBufferAttribute;
  private readonly pose: InstancedBufferAttribute;
  private readonly color = new Color();
  private count = 0;

  constructor(
    parent: Object3D,
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    private readonly capacity: number,
  ) {
    this.motion = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.pose = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.motion.setUsage(DynamicDrawUsage);
    this.pose.setUsage(DynamicDrawUsage);
    geometry.setAttribute("motion", this.motion);
    geometry.setAttribute("pose", this.pose);
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, this.color.set("#ffffff"));
    this.mesh.count = 0;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  get full(): boolean {
    return this.count >= this.capacity;
  }

  begin(): void {
    this.count = 0;
  }

  push(matrix: Matrix4, motion: Motion, tint: ColorRepresentation = "#ffffff"): void {
    if (this.full) return;
    const i = this.count++;
    this.mesh.setMatrixAt(i, matrix);
    this.mesh.setColorAt(i, this.color.set(tint));
    this.motion.setXYZW(i, motion.rowA0, motion.rowA1, motion.fracA, motion.blend);
    this.pose.setXYZW(i, motion.rowB0, motion.rowB1, motion.fracB, 0);
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.upload(this.mesh.instanceMatrix, 16);
    if (this.mesh.instanceColor) this.upload(this.mesh.instanceColor, 3);
    this.upload(this.motion, 4);
    this.upload(this.pose, 4);
  }

  private upload(attribute: BufferAttribute, itemSize: number): void {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.count * itemSize);
    attribute.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}
