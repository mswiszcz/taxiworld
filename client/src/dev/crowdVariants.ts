import {
  BufferGeometry,
  DataTexture,
  DataUtils,
  Float32BufferAttribute,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NearestFilter,
  Object3D,
  Quaternion,
  RGBAFormat,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import type { Figure } from "./crowdFigure.ts";
import type { Placement } from "./crowdLayout.ts";
import type { CrowdVariant } from "./crowdParams.ts";
import {
  bakeVat,
  CLIP_FRAMES,
  clipWeights,
  blendMorph,
  LOOP_SECONDS,
  vatInstance,
  vatLayout,
} from "./crowdVat.ts";

const STATIC_POSES = [
  [0, 0.15],
  [0, 0.55],
  [1, 0.4],
] as const;
const VAT_ANCHOR = "#include <begin_vertex>";

export interface CrowdModel {
  root: Object3D;
  update(seconds: number): void;
  dispose(): void;
}

function figureMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.85,
    metalness: 0,
  });
}

function placeInstances(mesh: InstancedMesh, placements: readonly Placement[]): void {
  const matrix = new Matrix4();
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const scale = new Vector3(1, 1, 1);
  placements.forEach(({ x, z, yaw }, index) => {
    matrix.compose(new Vector3(x, 0, z), spin.setFromAxisAngle(up, yaw), scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
}

function cycleAt(seconds: number, phase: number): number {
  const cycle = seconds / LOOP_SECONDS + phase;
  return cycle - Math.floor(cycle);
}

function buildMorph(figure: Figure, placements: readonly Placement[]): CrowdModel {
  const material = figureMaterial();
  const mesh = new InstancedMesh(figure.geometry, material, placements.length);
  placeInstances(mesh, placements);
  const pose = new Mesh(figure.geometry);
  const influences = pose.morphTargetInfluences!;
  const update = (seconds: number): void => {
    placements.forEach(({ clip, phase }, index) => {
      clipWeights(clip, cycleAt(seconds, phase)).forEach((weight, key) => {
        influences[key] = weight;
      });
      mesh.setMorphAt(index, pose);
    });
    mesh.morphTexture!.needsUpdate = true;
  };
  update(0);
  return {
    root: mesh,
    update,
    dispose: () => {
      mesh.dispose();
      material.dispose();
    },
  };
}

function patchVat(
  shader: WebGLProgramParametersWithUniforms,
  texture: DataTexture,
  cycle: { value: number },
): void {
  if (!shader.vertexShader.includes(VAT_ANCHOR)) {
    throw new Error("Vertex shader no longer has the begin_vertex chunk the VAT patch expects");
  }
  shader.uniforms.vatTexture = { value: texture };
  shader.uniforms.vatCycle = cycle;
  shader.vertexShader = shader.vertexShader
    .replace(
      "void main() {",
      `uniform highp sampler2D vatTexture;
      uniform float vatCycle;
      attribute vec3 vatClip;
      void main() {`,
    )
    .replace(
      VAT_ANCHOR,
      `${VAT_ANCHOR}
      {
        float vatAt = fract(vatCycle + vatClip.z) * vatClip.y;
        float vatRow = floor(vatAt);
        float vatNext = mod(vatRow + 1.0, vatClip.y);
        vec3 vatA = texelFetch( vatTexture, ivec2( gl_VertexID, int( vatClip.x + vatRow ) ), 0 ).xyz;
        vec3 vatB = texelFetch( vatTexture, ivec2( gl_VertexID, int( vatClip.x + vatNext ) ), 0 ).xyz;
        transformed += mix( vatA, vatB, vatAt - vatRow );
      }`,
    );
}

function buildVat(
  figure: Figure,
  placements: readonly Placement[],
  maxTextureSize: number,
): CrowdModel {
  const layout = vatLayout(
    figure.geometry.getAttribute("position").count,
    CLIP_FRAMES,
    maxTextureSize,
  );
  const baked = bakeVat(layout, figure.targets, clipWeights);
  const texels = Uint16Array.from(baked, (value) => DataUtils.toHalfFloat(value));
  const texture = new DataTexture(texels, layout.width, layout.height, RGBAFormat, HalfFloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", figure.geometry.getAttribute("position"));
  geometry.setAttribute("color", figure.geometry.getAttribute("color"));
  geometry.setIndex(figure.geometry.getIndex());
  const clips = new Float32Array(placements.length * 3);
  placements.forEach(({ clip, phase }, index) =>
    clips.set(vatInstance(layout, clip, phase), index * 3),
  );
  geometry.setAttribute("vatClip", new InstancedBufferAttribute(clips, 3));

  const cycle = { value: 0 };
  const material = figureMaterial();
  material.onBeforeCompile = (shader) => patchVat(shader, texture, cycle);
  material.customProgramCacheKey = () => "crowd-vat";
  const depth = new MeshDepthMaterial();
  depth.onBeforeCompile = (shader) => patchVat(shader, texture, cycle);
  depth.customProgramCacheKey = () => "crowd-vat-depth";

  const mesh = new InstancedMesh(geometry, material, placements.length);
  mesh.customDepthMaterial = depth;
  placeInstances(mesh, placements);
  return {
    root: mesh,
    update: (seconds) => {
      cycle.value = cycleAt(seconds, 0);
    },
    dispose: () => {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
      depth.dispose();
      texture.dispose();
    },
  };
}

function buildStatic(figure: Figure, placements: readonly Placement[]): CrowdModel {
  const material = figureMaterial();
  const base = figure.geometry.getAttribute("position").array as Float32Array;
  const root = new Object3D();
  const geometries: BufferGeometry[] = [];
  const meshes: InstancedMesh[] = [];
  STATIC_POSES.forEach(([clip, cycle], pose) => {
    const members = placements.filter((_, index) => index % STATIC_POSES.length === pose);
    if (members.length === 0) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(blendMorph(base, figure.targets, clipWeights(clip, cycle)), 3),
    );
    geometry.setAttribute("color", figure.geometry.getAttribute("color"));
    geometry.setIndex(figure.geometry.getIndex());
    const mesh = new InstancedMesh(geometry, material, members.length);
    placeInstances(mesh, members);
    geometries.push(geometry);
    meshes.push(mesh);
    root.add(mesh);
  });
  return {
    root,
    update: () => undefined,
    dispose: () => {
      meshes.forEach((mesh) => mesh.dispose());
      geometries.forEach((geometry) => geometry.dispose());
      material.dispose();
    },
  };
}

export function buildCrowd(
  variant: CrowdVariant,
  figure: Figure,
  placements: readonly Placement[],
  maxTextureSize: number,
): CrowdModel {
  switch (variant) {
    case "morph":
      return buildMorph(figure, placements);
    case "vat":
      return buildVat(figure, placements, maxTextureSize);
    case "static":
      return buildStatic(figure, placements);
  }
}
