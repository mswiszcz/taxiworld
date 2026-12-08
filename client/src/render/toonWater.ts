import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  RGBAFormat,
  RedFormat,
  RepeatWrapping,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { hash2 } from "./cityMath.ts";
import type { ShoreAtlas } from "./shoreField.ts";

const NOISE_SIZE = 128;
const FOAM_LATTICE = 8;
const WARP_LATTICE = 4;

const COMMON = "#include <common>";
const PROJECT_VERTEX = "#include <project_vertex>";
const MAP_FRAGMENT = "#include <map_fragment>";

const WATER_LOOK = {
  dark: "#1D7FD8",
  light: "#3FA9F5",
  foam: "#EAF6FF",
  warpScale: 90,
  foamScaleA: 34,
  foamScaleB: 21,
  distort: 0.08,
  cutoff: 0.92,
  shoreCutoff: 0.7,
  shoreBand: 0.3,
  shoreWobble: 0.35,
  shallow: 0.55,
  fadeNear: 140,
  fadeFar: 420,
};

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const EQUALISE_BINS = 4096;

function gradientField(size: number, lattice: number, salt: number): Float64Array {
  const gx = new Float64Array(lattice * lattice);
  const gy = new Float64Array(lattice * lattice);
  for (let k = 0; k < gx.length; k++) {
    const angle = hash2(k % lattice, Math.floor(k / lattice), salt) * Math.PI * 2;
    gx[k] = Math.cos(angle);
    gy[k] = Math.sin(angle);
  }
  const dot = (i: number, j: number, dx: number, dy: number): number => {
    const k = (j % lattice) * lattice + (i % lattice);
    return gx[k]! * dx + gy[k]! * dy;
  };
  const out = new Float64Array(size * size);
  for (let py = 0; py < size; py++) {
    const y = ((py + 0.5) / size) * lattice;
    const y0 = Math.floor(y);
    const fy = y - y0;
    const sy = fade(fy);
    for (let px = 0; px < size; px++) {
      const x = ((px + 0.5) / size) * lattice;
      const x0 = Math.floor(x);
      const fx = x - x0;
      const sx = fade(fx);
      const a = dot(x0, y0, fx, fy);
      const b = dot(x0 + 1, y0, fx - 1, fy);
      const c = dot(x0, y0 + 1, fx, fy - 1);
      const d = dot(x0 + 1, y0 + 1, fx - 1, fy - 1);
      const top = a + (b - a) * sx;
      out[py * size + px] = top + (c + (d - c) * sx - top) * sy;
    }
  }
  return out;
}

function fbm(size: number, lattice: number, salt: number): Float64Array {
  const coarse = gradientField(size, lattice, salt);
  const fine = gradientField(size, lattice * 2, salt + 1);
  return coarse.map((value, i) =>
    Math.min(1, Math.max(0, 0.5 + (value * 0.7 + fine[i]! * 0.3) * 0.9)),
  );
}

function equalised(values: Float64Array): Uint8Array {
  const bins = new Uint32Array(EQUALISE_BINS + 1);
  const bin = (value: number) => Math.round(value * EQUALISE_BINS);
  for (const value of values) bins[bin(value)]!++;
  const below = new Float64Array(EQUALISE_BINS + 1);
  for (let k = 1; k <= EQUALISE_BINS; k++) below[k] = below[k - 1]! + bins[k - 1]!;
  return Uint8Array.from(values, (value) => {
    const k = bin(value);
    return Math.round(((below[k]! + bins[k]! / 2) / values.length) * 255);
  });
}

export function waterNoise(size = NOISE_SIZE): Uint8Array {
  const foam = equalised(fbm(size, FOAM_LATTICE, 11));
  const warpX = fbm(size, WARP_LATTICE, 21);
  const warpY = fbm(size, WARP_LATTICE, 31);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = foam[i]!;
    data[i * 4 + 1] = Math.round(warpX[i]! * 255);
    data[i * 4 + 2] = Math.round(warpY[i]! * 255);
    data[i * 4 + 3] = 255;
  }
  return data;
}

export function waterNoiseTexture(): DataTexture {
  const texture = new DataTexture(waterNoise(), NOISE_SIZE, NOISE_SIZE, RGBAFormat);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const glsl = (value: number): string => value.toFixed(4);

const FRAGMENT = `
  vec2 waterAt = vWaterWorld.xz;
  float waterFar = distance(vWaterWorld, cameraPosition);
  vec4 waterWarp = texture2D(waterNoise, waterAt / ${glsl(WATER_LOOK.warpScale)} + waterTime * vec2(0.006, 0.004));
  vec2 waterShift = (waterWarp.gb - 0.5) * ${glsl(WATER_LOOK.distort * 2)};
  vec4 waterA = texture2D(waterNoise, waterAt / ${glsl(WATER_LOOK.foamScaleA)} + waterTime * vec2(0.018, 0.005) + waterShift);
  float waterB = texture2D(waterNoise, waterAt / ${glsl(WATER_LOOK.foamScaleB)} + waterTime * vec2(0.026, -0.011) - waterShift).r;
  float waterShore = texture2D(waterShoreField, vWaterShore).r;
  float waterRidge = max(waterA.r, waterB);
  float waterCut = mix(${glsl(WATER_LOOK.shoreCutoff)}, ${glsl(WATER_LOOK.cutoff)}, smoothstep(0.0, 1.0, waterShore));
  float waterEdge = fwidth(waterRidge);
  float waterFoam = smoothstep(waterCut - waterEdge, waterCut + waterEdge, waterRidge);
  waterFoam *= 1.0 - smoothstep(${glsl(WATER_LOOK.fadeNear)}, ${glsl(WATER_LOOK.fadeFar)}, waterFar);
  float waterLine = waterShore + (waterA.g - 0.5) * ${glsl(WATER_LOOK.shoreWobble)};
  float waterLineEdge = fwidth(waterLine);
  float waterBand = 1.0 - smoothstep(${glsl(WATER_LOOK.shoreBand)} - waterLineEdge, ${glsl(WATER_LOOK.shoreBand)} + waterLineEdge, waterLine);
  waterFoam = max(waterFoam, waterBand * (1.0 - smoothstep(${glsl(WATER_LOOK.fadeFar)}, ${glsl(WATER_LOOK.fadeFar * 1.6)}, waterFar)));
  vec3 waterBase = mix(waterDark, waterLight, smoothstep(0.25, 0.75, waterWarp.g));
  waterBase = mix(waterBase, waterLight, ${glsl(WATER_LOOK.shallow)} * (1.0 - smoothstep(0.0, 1.0, waterShore)));
  diffuseColor.rgb = mix(waterBase, waterFoamColor, waterFoam);
`;

export interface ToonWater {
  material: MeshBasicMaterial;
  update(time: number): void;
}

export function toonWaterMaterial(noise: DataTexture, shore: DataTexture): ToonWater {
  const material = new MeshBasicMaterial();
  const time = { value: 0 };
  material.customProgramCacheKey = () => "toon-water";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    const anchors = [shader.vertexShader, shader.vertexShader, shader.fragmentShader];
    if (
      ![COMMON, PROJECT_VERTEX, MAP_FRAGMENT].every((anchor, i) => anchors[i]!.includes(anchor))
    ) {
      throw new Error("MeshBasicMaterial no longer matches the anchors the toon water patch uses");
    }
    Object.assign(shader.uniforms, {
      waterTime: time,
      waterNoise: { value: noise },
      waterShoreField: { value: shore },
      waterDark: { value: new Color(WATER_LOOK.dark) },
      waterLight: { value: new Color(WATER_LOOK.light) },
      waterFoamColor: { value: new Color(WATER_LOOK.foam) },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        COMMON,
        `${COMMON}\nattribute vec2 shore;\nvarying vec2 vWaterShore;\nvarying vec3 vWaterWorld;`,
      )
      .replace(
        PROJECT_VERTEX,
        `${PROJECT_VERTEX}\nvWaterWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWaterShore = shore;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        COMMON,
        `${COMMON}\nvarying vec2 vWaterShore;\nvarying vec3 vWaterWorld;\nuniform float waterTime;\nuniform sampler2D waterNoise;\nuniform sampler2D waterShoreField;\nuniform vec3 waterDark;\nuniform vec3 waterLight;\nuniform vec3 waterFoamColor;`,
      )
      .replace(MAP_FRAGMENT, FRAGMENT);
  };
  return {
    material,
    update: (seconds) => {
      time.value = seconds;
    },
  };
}

export function shoreTexture(atlas: ShoreAtlas): DataTexture {
  const texture = new DataTexture(atlas.data, atlas.cols, atlas.rows, RedFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}
