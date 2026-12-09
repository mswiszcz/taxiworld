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
  Vector3,
  type BufferGeometry,
  type ColorRepresentation,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { REFLECTION, reflectSky } from "../models/parts.ts";
import { bakedAo, withVertexAo } from "../vertexAo.ts";

const PARTS = [
  "body",
  "leg_fl",
  "leg_fr",
  "leg_rl",
  "leg_rr",
  "tail",
  "head",
  "wing_l",
  "wing_r",
] as const;

const TINTED: Readonly<Record<string, number>> = { coat: 1, coat_dark: 1 };
const ZONE_NEUTRAL = new Color().setRGB(0.8, 0.8, 0.8, SRGBColorSpace).r;

const ANIMATE = /* glsl */ `
vec3 transformed = vec3(position);
{
  vec3 local = position - pivot;
  float c;
  float s;
  if (part > 0.5 && part < 4.5) {
    float offset = (part < 1.5 || part > 3.5) ? 0.0 : 3.14159;
    float angle = motion.y * sin(motion.x + offset);
    if (part > 2.5) angle += pose.w * 1.4;
    c = cos(angle);
    s = sin(angle);
    local = vec3(local.x * c - local.y * s, local.x * s + local.y * c, local.z);
  } else if (part > 4.5 && part < 5.5) {
    float angle = motion.w * sin(motion.z);
    c = cos(angle);
    s = sin(angle);
    local = vec3(local.x * c + local.z * s, local.y, -local.x * s + local.z * c);
  } else if (part > 5.5 && part < 6.5) {
    c = cos(pose.x);
    s = sin(pose.x);
    local = vec3(local.x * c - local.y * s, local.x * s + local.y * c, local.z);
  } else if (part > 6.5) {
    float side = part < 7.5 ? 1.0 : -1.0;
    float angle = side * mix(-1.25, 0.25 + 0.9 * sin(pose.y), pose.z);
    c = cos(angle);
    s = sin(angle);
    local = vec3(local.x, local.y * c - local.z * s, local.y * s + local.z * c);
  }
  transformed = pivot + local;
}
`;

export function animalMaterial(map: Texture | null = null): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.75,
    flatShading: true,
  });
  withVertexAo(material);
  reflectSky(material, REFLECTION.baked);
  material.customProgramCacheKey = () => (material.map ? "animal-map" : "animal");
  material.onBeforeCompile = (shader) => {
    const tintExpr = material.map
      ? `instanceColor.rgb / ${ZONE_NEUTRAL.toFixed(4)}`
      : "instanceColor.rgb";
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float tint;\nattribute float part;\nattribute vec3 pivot;\nattribute vec4 motion;\nattribute vec4 pose;",
      )
      .replace(
        "#include <color_vertex>",
        ShaderChunk.color_vertex.replace(
          "vColor.rgb *= instanceColor.rgb;",
          `vColor.rgb *= mix(vec3(1.0), ${tintExpr}, tint);`,
        ),
      )
      .replace("#include <begin_vertex>", ANIMATE);
  };
  return material;
}

function partOf(root: Object3D, object: Object3D): { node: Object3D; id: number } {
  let node = object;
  while (node.parent && node.parent !== root) node = node.parent;
  const suffix = node.name.slice(root.name.length + 1);
  return { node, id: Math.max(0, PARTS.indexOf(suffix as (typeof PARTS)[number])) };
}

export function bakeAnimal(root: Object3D): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const matrix = new Matrix4();
  const pivot = new Vector3();
  const color = new Color();
  const parts: BufferGeometry[] = [];
  root.traverse((object) => {
    if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial)) return;
    const { node, id } = partOf(root, object);
    pivot.setFromMatrixPosition(matrix.multiplyMatrices(toRoot, node.matrixWorld));
    const geometry = (object.geometry as BufferGeometry).clone();
    geometry.applyMatrix4(matrix.multiplyMatrices(toRoot, object.matrixWorld));
    const ao = bakedAo(geometry);
    const uv = geometry.getAttribute("uv");
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position") geometry.deleteAttribute(name);
    }
    const material = object.material;
    const tint = TINTED[material.name] ?? 0;
    color.set(material.name === "coat" || material.name === "animal" ? "#ffffff" : material.color);
    const count = geometry.getAttribute("position").count;
    const fill = (size: number, values: readonly number[]) => {
      const array = new Float32Array(count * size);
      for (let i = 0; i < array.length; i += size) array.set(values, i);
      return new BufferAttribute(array, size);
    };
    geometry.setAttribute(
      "uv",
      uv ? uv.clone() : new BufferAttribute(new Float32Array(count * 2), 2),
    );
    geometry.setAttribute("color", fill(3, color.toArray()));
    geometry.setAttribute("tint", fill(1, [tint]));
    geometry.setAttribute("part", fill(1, [id]));
    geometry.setAttribute("pivot", fill(3, pivot.toArray()));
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
  for (const [name, size] of [
    ["tint", 1],
    ["part", 1],
    ["pivot", 3],
  ] as const) {
    box.setAttribute(name, new BufferAttribute(new Float32Array(count * size), size));
  }
  box.setAttribute("ao", new BufferAttribute(new Float32Array(count).fill(1), 1));
  return box;
}

export interface Motion {
  legPhase: number;
  legSwing: number;
  tailPhase: number;
  tailSwing: number;
  head: number;
  wingPhase: number;
  wingSpread: number;
  sit: number;
}

export const STILL: Motion = {
  legPhase: 0,
  legSwing: 0,
  tailPhase: 0,
  tailSwing: 0,
  head: 0,
  wingPhase: 0,
  wingSpread: 0,
  sit: 0,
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
    this.motion.setXYZW(i, motion.legPhase, motion.legSwing, motion.tailPhase, motion.tailSwing);
    this.pose.setXYZW(i, motion.head, motion.wingPhase, motion.wingSpread, motion.sit);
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
