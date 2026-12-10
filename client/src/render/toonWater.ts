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
import { SUN_DIRECTION } from "./shadowSnap.ts";
import type { ShoreAtlas } from "./shoreField.ts";
import {
  SHARED_UNIFORMS,
  STATIC_SHADOW_SAMPLE_GLSL,
  bindStaticShadowUniforms,
  type StaticShadowUniforms,
} from "./staticShadow.ts";

const NOISE_SIZE = 128;
const FOAM_LATTICE = 8;
const WARP_LATTICE = 4;

const COMMON = "#include <common>";
const PROJECT_VERTEX = "#include <project_vertex>";
const MAP_FRAGMENT = "#include <map_fragment>";

const WATER_LOOK = {
  deep: "#1564B8",
  shallow: "#28C4EB",
  skyHorizon: "#ADE2FF",
  skyZenith: "#2484F5",
  sun: "#FFF3D8",
  caustic: "#9AF0FF",
  foam: "#F4FBFF",
  swellScale: 42,
  waveScale: 15,
  rippleScale: 5.5,
  causticScale: 11,
  fadeMid: 320,
  fadeDetail: 130,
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
  float waterDist = distance(vWaterWorld, cameraPosition);
  float midFade = 1.0 - smoothstep(${glsl(WATER_LOOK.fadeDetail)}, ${glsl(WATER_LOOK.fadeMid)}, waterDist);
  float detailFade = 1.0 - smoothstep(${glsl(WATER_LOOK.fadeDetail * 0.45)}, ${glsl(WATER_LOOK.fadeDetail)}, waterDist);

  vec2 uvSwell = waterAt / ${glsl(WATER_LOOK.swellScale)} + waterTime * vec2(0.008, 0.004);
  vec4 texSwell = texture2D(waterNoise, uvSwell);
  vec2 nSwell = texSwell.gb - 0.5;
  vec2 uvWave = waterAt / ${glsl(WATER_LOOK.waveScale)} + nSwell * 0.14 + waterTime * vec2(-0.015, 0.011);
  vec2 uvRipple = waterAt / ${glsl(WATER_LOOK.rippleScale)} + waterTime * vec2(0.024, -0.019);

  vec4 texWave = texture2D(waterNoise, uvWave);
  vec4 texRipple = texture2D(waterNoise, uvRipple);

  vec2 nWave = (texWave.gb - 0.5) * mix(0.35, 1.0, midFade);
  vec2 nRipple = (texRipple.gb - 0.5) * detailFade;
  vec2 slope = nSwell * 0.45 + nWave * 0.52 + nRipple * 0.42;

  vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
  vec3 V = normalize(cameraPosition - vWaterWorld);
  vec3 L = normalize(waterSunDir);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  float waterShore = texture2D(waterShoreField, vWaterShore).r;
  float depthMix = smoothstep(0.0, 0.85, waterShore);

  // Base water column tint: clear turquoise in fountain basins & near shore -> deep river teal
  float swirlTint = smoothstep(0.25, 0.75, texSwell.g * 0.65 + texWave.b * 0.35);
  vec3 deepBody = mix(waterDeep, mix(waterDeep, waterShallow, 0.28), swirlTint);
  vec3 waterBody = mix(waterShallow, deepBody, depthMix);

  // Subtle dual-scrolling caustic shimmer in shallow pools & near banks
  float cA = texture2D(waterNoise, waterAt / ${glsl(WATER_LOOK.causticScale)} + nSwell * 0.08 + waterTime * vec2(0.021, 0.013)).r;
  float cB = texture2D(waterNoise, waterAt / ${glsl(WATER_LOOK.causticScale * 0.78)} - nWave * 0.06 - waterTime * vec2(0.017, -0.016)).r;
  float caustic = pow(clamp(1.0 - abs(cA - cB) * 3.2, 0.0, 1.0), 3.0);
  waterBody += waterCaustic * caustic * (1.0 - depthMix * 0.88) * 0.28 * midFade;

  // Schlick Fresnel sky reflection gradient + warm sun-side atmospheric bounce
  vec3 R = reflect(-V, N);
  float skyGrad = smoothstep(0.0, 0.72, clamp(R.y, 0.0, 1.0));
  vec3 skyRefl = mix(waterSkyHorizon, waterSkyZenith, skyGrad);
  float sunGlow = pow(max(dot(R, L), 0.0), 8.0);
  skyRefl = mix(skyRefl, waterSunColor, sunGlow * 0.32);

  float fresnel = mix(0.08, 0.78, pow(1.0 - NdotV, 3.8));
  vec3 waterCol = mix(waterBody, skyRefl, fresnel);

  // Dual-lobe sun specular glints along waves
  vec3 H = normalize(L + V);
  float NdotH = max(dot(N, H), 0.0);
  float specBroad = pow(NdotH, 42.0) * 0.28;
  float specSparkle = pow(NdotH, 280.0) * 1.45 * detailFade;
  float waterShadow = uStaticShadowActive > 0.5
    ? sampleStaticShadow(vWaterWorld, vec3(0.0, 1.0, 0.0))
    : 1.0;
  waterCol = mix(waterCol * vec3(0.58, 0.68, 0.86), waterCol, waterShadow);
  waterCol += waterSunColor * (specBroad + specSparkle) * waterShadow;

  // Delicate animated shoreline kiss + subtle wave crest sheen (replaces white blobs)
  float shoreWave = sin(waterShore * 28.0 - waterTime * 2.4 + (texWave.r - 0.5) * 4.5) * 0.5 + 0.5;
  float shoreKiss = 1.0 - smoothstep(0.01, 0.11, waterShore + (texWave.g - 0.5) * 0.045);
  float shoreRipple = (1.0 - smoothstep(0.06, 0.24, waterShore)) * smoothstep(0.76, 0.96, shoreWave) * 0.42;
  float crestMist = smoothstep(0.88, 0.99, texWave.r * 0.55 + texRipple.r * 0.45) * 0.12 * waterShore * detailFade;
  float foamMask = clamp(max(shoreKiss * 0.72, shoreRipple) * (1.0 - smoothstep(220.0, 480.0, waterDist)) + crestMist, 0.0, 1.0);

  vec3 shadedFoam = waterFoamColor * mix(vec3(0.72, 0.78, 0.9), vec3(1.0), waterShadow);
  diffuseColor.rgb = mix(waterCol, shadedFoam, foamMask);
`;

export interface ToonWater {
  material: MeshBasicMaterial;
  update(time: number): void;
}

export function toonWaterMaterial(
  noise: DataTexture,
  shore: DataTexture,
  shadowUniforms: StaticShadowUniforms = SHARED_UNIFORMS,
): ToonWater {
  const material = new MeshBasicMaterial();
  const time = { value: 0 };
  material.customProgramCacheKey = () => "realistic-water-v2";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    const anchors = [shader.vertexShader, shader.vertexShader, shader.fragmentShader];
    if (
      ![COMMON, PROJECT_VERTEX, MAP_FRAGMENT].every((anchor, i) => anchors[i]!.includes(anchor))
    ) {
      throw new Error("MeshBasicMaterial no longer matches the anchors the toon water patch uses");
    }
    bindStaticShadowUniforms(shader.uniforms, shadowUniforms);
    Object.assign(shader.uniforms, {
      waterTime: time,
      waterNoise: { value: noise },
      waterShoreField: { value: shore },
      waterSunDir: { value: SUN_DIRECTION.clone() },
      waterDeep: { value: new Color(WATER_LOOK.deep) },
      waterShallow: { value: new Color(WATER_LOOK.shallow) },
      waterSkyHorizon: { value: new Color(WATER_LOOK.skyHorizon) },
      waterSkyZenith: { value: new Color(WATER_LOOK.skyZenith) },
      waterSunColor: { value: new Color(WATER_LOOK.sun) },
      waterCaustic: { value: new Color(WATER_LOOK.caustic) },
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
        `${COMMON}\n${STATIC_SHADOW_SAMPLE_GLSL}\nvarying vec2 vWaterShore;\nvarying vec3 vWaterWorld;\nuniform float waterTime;\nuniform sampler2D waterNoise;\nuniform sampler2D waterShoreField;\nuniform vec3 waterSunDir;\nuniform vec3 waterDeep;\nuniform vec3 waterShallow;\nuniform vec3 waterSkyHorizon;\nuniform vec3 waterSkyZenith;\nuniform vec3 waterSunColor;\nuniform vec3 waterCaustic;\nuniform vec3 waterFoamColor;`,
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
