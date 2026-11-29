import {
  DataTexture,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  type MeshStandardMaterial,
  type Texture,
} from "three";

export const GROUND_TILE_METRES = 4;
const PATCH_METRES = 37;
const SLAB_COLUMNS = 4;
const SLAB_ROWS = 6;
const SETT_COUNT = 16;
const FLAG_COUNT = 4;
const PLAZA_BORDER = 1 / 16;
const STRENGTH = { asphalt: 0.32, slab: 0.4, plaza: 0.36, grass: 0.42, patch: 0.3, paving: 0.28 };
const PAVING_WARMTH = 0.12;

export type Surface = "asphalt" | "slab" | "plaza" | "grass" | "none";

const WEIGHTS: Record<Surface, [number, number, number, number]> = {
  asphalt: [255, 0, 0, 0],
  slab: [0, 255, 0, 0],
  plaza: [0, 0, 255, 0],
  grass: [0, 0, 0, 255],
  none: [0, 0, 0, 0],
};

export function surfaceWeights(surface: Surface): readonly [number, number, number, number] {
  return WEIGHTS[surface];
}

function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function periodicNoise(u: number, v: number, period: number, salt: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const at = (cx: number, cy: number) =>
    hash(((cx % period) + period) % period, ((cy % period) + period) % period, salt);
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

function fbm(u: number, v: number, base: number, octaves: number, salt: number): number {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let octave = 0; octave < octaves; octave++) {
    sum += periodicNoise(u, v, base << octave, salt + octave) * weight;
    total += weight;
    weight *= 0.5;
  }
  return sum / total;
}

function asphalt(u: number, v: number, size: number): number {
  const grain = fbm(u, v, 32, 3, 11);
  const wear = fbm(u, v, 4, 2, 13);
  const speck = hash(Math.floor(u * size), Math.floor(v * size), 5);
  const dot = speck > 0.97 ? 0.3 : speck < 0.03 ? -0.25 : 0;
  return 0.5 + (grain - 0.5) * 0.8 + (wear - 0.5) * 0.7 + dot;
}

function joint(position: number, count: number, width: number): number {
  const cell = position * count;
  const edge = Math.min(cell - Math.floor(cell), Math.ceil(cell) - cell) / count;
  return edge < width ? 1 - edge / width : 0;
}

function slab(u: number, v: number): number {
  const row = Math.floor(v * SLAB_ROWS);
  const shifted = u + (row % 2) * (0.5 / SLAB_COLUMNS);
  const column = Math.floor(shifted * SLAB_COLUMNS);
  const tone = (hash(column % SLAB_COLUMNS, row, 21) - 0.5) * 0.26;
  const lines = Math.max(joint(shifted, SLAB_COLUMNS, 0.007), joint(v, SLAB_ROWS, 0.007));
  const grain = (fbm(u, v, 16, 2, 23) - 0.5) * 0.3;
  return 0.6 + tone + grain - lines * 0.75;
}

function plaza(u: number, v: number): number {
  const border = Math.min(u, 1 - u, v, 1 - v) < PLAZA_BORDER;
  const count = border ? SETT_COUNT : FLAG_COUNT;
  const column = Math.floor(u * count);
  const row = Math.floor(v * count);
  const tone = (hash(column, row, border ? 35 : 31) - 0.5) * 0.2 - (border ? 0.12 : 0);
  const width = border ? 0.003 : 0.006;
  const lines = Math.max(joint(u, count, width), joint(v, count, width));
  const grain = (fbm(u, v, 16, 2, 33) - 0.5) * 0.25;
  return 0.6 + tone + grain - lines * 0.6;
}

function grass(u: number, v: number): number {
  const clumps = fbm(u, v, 4, 3, 41);
  const blades = fbm(u, v, 64, 2, 43);
  return 0.5 + (clumps - 0.5) * 1.1 + (blades - 0.5) * 0.5;
}

export function groundDetailPixels(size: number): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const byte = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const i = (y * size + x) * 4;
      data[i] = byte(asphalt(u, v, size));
      data[i + 1] = byte(slab(u, v));
      data[i + 2] = byte(plaza(u, v));
      data[i + 3] = byte(grass(u, v));
    }
  }
  return data;
}

export function groundDetailTexture(size: number, anisotropy: number): Texture {
  const texture = new DataTexture(groundDetailPixels(size), size, size, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function applyGroundDetail(material: MeshStandardMaterial, detail: Texture): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.groundDetail = { value: detail };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec4 surface;\nvarying vec4 vSurface;\nvarying vec2 vGround;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSurface = surface;\nvGround = (modelMatrix * vec4(transformed, 1.0)).xz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D groundDetail;\nvarying vec4 vSurface;\nvarying vec2 vGround;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec4 fine = texture2D(groundDetail, vGround / ${GROUND_TILE_METRES.toFixed(1)}) - 0.5;
        float broad = texture2D(groundDetail, vGround / ${PATCH_METRES.toFixed(1)}).a - 0.5;
        vec4 strength = vec4(${STRENGTH.asphalt}, ${STRENGTH.slab}, ${STRENGTH.plaza}, ${STRENGTH.grass});
        float paving = (vSurface.y + vSurface.z) * broad;
        float detail = dot(fine * strength, vSurface) + broad * ${STRENGTH.patch} * vSurface.x + paving * ${STRENGTH.paving};
        vec3 warmth = vec3(1.0 + paving * ${PAVING_WARMTH}, 1.0, 1.0 - paving * ${PAVING_WARMTH});
        diffuseColor.rgb *= (1.0 + detail) * warmth;`,
      );
  };
}
