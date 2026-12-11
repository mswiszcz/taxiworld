import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  Vector2,
  Vector4,
  type Texture,
} from "three";
import type { Vec2 } from "@taxiworld/shared";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { WALL_OCCLUSION } from "./occlusion.ts";
import type { QualityProfile } from "./quality.ts";
import {
  ATLAS_ROW_COUNT,
  ATLAS_ROWS,
  STUCCO_STACK,
  WALL_SURFACE,
  blankLineGlsl,
} from "./facades.ts";

const TILE = 128;
interface SurfaceTexture {
  channel: number;
  metres: number;
  strength: number;
  relief: number;
}
const SURFACE_TEXTURE: Record<Exclude<keyof typeof WALL_SURFACE, "plain">, SurfaceTexture> = {
  brick: { channel: 0, metres: 1.8, strength: 0.36, relief: 1.1 },
  stucco: { channel: 1, metres: 3.0, strength: 0.22, relief: 0.65 },
  stone: { channel: 2, metres: 3.0, strength: 0.32, relief: 0.95 },
  slate: { channel: 0, metres: 2.0, strength: 0.55, relief: 0.8 },
  clay: { channel: 1, metres: 2.0, strength: 0.5, relief: 0.8 },
  zinc: { channel: 2, metres: 2.0, strength: 0.6, relief: 0.5 },
  felt: { channel: 3, metres: 3.0, strength: 0.65, relief: 0.5 },
};
const SURFACES = Object.entries(SURFACE_TEXTURE)
  .map(([name, texture]) => ({
    id: WALL_SURFACE[name as keyof typeof SURFACE_TEXTURE],
    ...texture,
  }))
  .sort((a, b) => a.id - b.id);
const TONE = { metres: 16, hue: 0.06, value: 0.06 };
const GRADIENT = { metres: 24, lift: 0.14 };
const WALL_RELIEF = { texels: [1, 4], range: [20, 45] } as const;
const ATLAS_MIP_BIAS = 0.85;
const ROOF_RELIEF_FADE = [10, 40] as const;
const DISTANT_CONTRAST = { fromMip: 1, perMip: 0.45, max: 2.2 };
const KIT = {
  recess: 0.15,
  proud: 0.3,
  maxShift: 0.15,
  grazing: 0.3,
  parallaxFade: [30, 70],
  directOcclusion: 0.6,
  distantOcclusion: { from: 10, to: 40, power: 2 },
} as const;
const WALL_LEVEL = KIT.recess / (KIT.recess + KIT.proud);
export const BAY_METRES = 4;
export const MIN_BAY_METRES = BAY_METRES * 0.85;
export const MAX_BAY_METRES = BAY_METRES * 1.15;
const FACET_MARGIN = 0.25;
const CROP_SNAP = 0.05;
export const WALL_END = 0.3;
type Window = readonly [centre: number, half: number];
const pair = (half: number): readonly Window[] => [
  [BAY_METRES / 4, half],
  [(BAY_METRES * 3) / 4, half],
];
export const BAY_WINDOWS: Readonly<Partial<Record<number, readonly Window[]>>> = {
  [ATLAS_ROWS.sash]: pair(0.66),
  [ATLAS_ROWS.classical]: pair(0.78),
  [ATLAS_ROWS.arched]: pair(0.84),
  [STUCCO_STACK]: pair(0.83),
  [ATLAS_ROWS.mansion]: [[BAY_METRES / 2, 0.97]],
};
export const WINDOW_OPENINGS: Readonly<Partial<Record<number, number>>> = Object.fromEntries(
  Object.entries(BAY_WINDOWS).map(([row, windows]) => [
    row,
    Math.max(...windows!.map(([c, h]) => c + h)) - Math.min(...windows!.map(([c, h]) => c - h)),
  ]),
);

export interface BayLayout {
  length: number;
  bays: number;
  width: number;
  margin: number;
}
export const FLOOR_METRES = 3.5;
export const GOTHIC_STOREY_METRES = 5.25;
export const ROOFTOP_STOREY_METRES = 2.8;
const STOREYS: Partial<Record<keyof typeof ATLAS_ROWS, number>> = {
  gothic: GOTHIC_STOREY_METRES,
  dormer: ROOFTOP_STOREY_METRES,
};

type Draw = (context: CanvasRenderingContext2D) => void;

const BAKED_TILES = [
  "sash",
  "classical",
  "glass",
  "gothic",
  "office",
  "arched",
  "dormer",
  "stucco_ground",
  "stucco_balcony",
  "mansion",
] as const;
type BakedTile = (typeof BAKED_TILES)[number];

const bakedTiles = new Map<BakedTile, ImageBitmap>();
const facadeAtlasCache = new Map<string, Texture>();
let loadingTiles: Promise<void> | undefined;

async function decodeTile(name: BakedTile, tile: number): Promise<ImageBitmap> {
  const response = await fetch(`${import.meta.env.BASE_URL}textures/facade/${name}.webp`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return createImageBitmap(await response.blob(), {
    resizeWidth: tile,
    resizeHeight: tile,
    resizeQuality: "high",
  });
}

export function loadFacadeTiles(tile: number): Promise<void> {
  loadingTiles ??= Promise.all([
    ...BAKED_TILES.map((name) =>
      decodeTile(name, tile).then(
        (image) => void bakedTiles.set(name, image),
        (error: unknown) =>
          console.warn(`Facade tile "${name}" failed to load; drawing a plain tile`, error),
      ),
    ),
  ]).then(() => undefined);
  return loadingTiles;
}

function bakedTile(name: BakedTile): Draw {
  return (c) => {
    const image = bakedTiles.get(name);
    if (image) c.drawImage(image, 0, 0, TILE, TILE);
  };
}

const ROWS: Record<number, Draw> = {
  ...Object.fromEntries(BAKED_TILES.map((name) => [ATLAS_ROWS[name], bakedTile(name)])),
};

export function minFacet(row: number): number | undefined {
  const windows = BAY_WINDOWS[row];
  return windows && Math.min(...windows.map(([, half]) => 2 * half)) + 2 * FACET_MARGIN;
}

export function inWindow(row: number, u: number, inset = 0): boolean | undefined {
  const local = ((u % BAY_METRES) + BAY_METRES) % BAY_METRES;
  return BAY_WINDOWS[row]?.some(([c, half]) => Math.abs(local - c) < half - inset);
}

function cropCentre(length: number, row: number): number | undefined {
  const windows = BAY_WINDOWS[row] ?? [];
  const repeated = [-BAY_METRES, 0, BAY_METRES].flatMap((shift) =>
    windows.map(([c, half]): Window => [c + shift, half]),
  );
  return windows
    .map(([c]) => c)
    .find((c) => {
      const [low, high] = [c - length / 2, c + length / 2];
      return repeated.every(
        ([w, half]) =>
          w + half <= low ||
          w - half >= high ||
          (w - half >= low + FACET_MARGIN && w + half <= high - FACET_MARGIN),
      );
    });
}

export function edgeLayout(ring: readonly Vec2[], i: number): BayLayout {
  const a = ring[i]!;
  const b = ring[(i + 1) % ring.length]!;
  return wallLayout(Math.hypot(b[0] - a[0], b[1] - a[1]));
}

export function wallLayout(length: number, row?: number): BayLayout {
  const layout = bayLayout(length, row);
  const inset = Math.min(WALL_END, Math.max(0, (length - layout.bays * MIN_BAY_METRES) / 2));
  if (layout.margin !== 0 || inset < CROP_SNAP) return layout;
  return { ...layout, width: (length - 2 * inset) / layout.bays, margin: inset };
}

export function bayLayout(length: number, row?: number): BayLayout {
  const fits = [Math.floor(length / BAY_METRES), Math.ceil(length / BAY_METRES)]
    .filter((n) => n > 0 && length / n >= MIN_BAY_METRES && length / n <= MAX_BAY_METRES)
    .sort((p, q) => Math.abs(length / p - BAY_METRES) - Math.abs(length / q - BAY_METRES));
  const bays = fits[0] ?? Math.floor(length / BAY_METRES);
  const centre =
    bays === 0 && row !== undefined && length >= (minFacet(row) ?? Infinity) - 1e-9
      ? (cropCentre(length, row) ?? BAY_METRES / 2)
      : undefined;
  if (centre !== undefined) {
    const margin = length / 2 - centre;
    return {
      length,
      bays: 1,
      width: BAY_METRES,
      margin: Math.abs(margin) < CROP_SNAP ? 0 : margin,
    };
  }
  const width = fits[0] === undefined ? BAY_METRES : length / bays;
  return { length, bays, width, margin: fits[0] === undefined ? (length - bays * width) / 2 : 0 };
}

export function bayEdge({ length, width, margin }: BayLayout, k: number): number {
  return length > 0 ? Math.min(1, Math.max(0, (margin + k * width) / length)) : 0;
}

export function wallU({ length, width, margin }: BayLayout, t: number): number {
  return ((t * length - margin) * BAY_METRES) / width;
}

export function atlasTile(tile: number, maxTextureSize: number): number {
  let fitted = tile;
  while (fitted > TILE && fitted * ATLAS_ROW_COUNT > maxTextureSize) fitted /= 2;
  return fitted;
}

export function facadeAtlas(wanted: number, anisotropy: number, maxTextureSize: number): Texture {
  const tile = atlasTile(wanted, maxTextureSize);
  const element = document.createElement("canvas");
  element.width = tile;
  element.height = tile * ATLAS_ROW_COUNT;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  context.scale(tile / TILE, tile / TILE);
  context.imageSmoothingQuality = "high";
  for (let row = 0; row < ATLAS_ROW_COUNT; row++) {
    context.save();
    context.translate(0, (ATLAS_ROW_COUNT - 1 - row) * TILE);
    context.beginPath();
    context.rect(0, 0, TILE, TILE);
    context.clip();
    ROWS[row]?.(context);
    context.restore();
  }
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  return texture;
}

export function cachedFacadeAtlas(
  wanted: number,
  anisotropy: number,
  maxTextureSize: number,
): Texture {
  const key = `${atlasTile(wanted, maxTextureSize)}:${anisotropy}`;
  let cached = facadeAtlasCache.get(key);
  if (!cached) {
    cached = facadeAtlas(wanted, anisotropy, maxTextureSize);
    facadeAtlasCache.set(key, cached);
  }
  return cached;
}

export async function loadFacadeMaps(
  { facadeTile, anisotropy }: Pick<QualityProfile, "facadeTile" | "anisotropy">,
  maxTextureSize: number,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const tile = atlasTile(facadeTile, maxTextureSize);
  const texture = await load(`${import.meta.env.BASE_URL}textures/facade/maps-${tile}.ktx2`);
  texture.anisotropy = anisotropy;
  return texture;
}

function surfaceTable(field: Exclude<keyof SurfaceTexture, "channel">): string {
  const values = SURFACES.map((surface) => surface[field].toFixed(3));
  return `const float ${field}OfSurface[${SURFACES.length}] = float[](${values.join(", ")});`;
}

function rowName(row: number): keyof typeof ATLAS_ROWS | undefined {
  return (Object.keys(ATLAS_ROWS) as (keyof typeof ATLAS_ROWS)[]).find(
    (key) => ATLAS_ROWS[key] === row,
  );
}

export function storeyMetres(row: number): number {
  const name = rowName(row);
  return (name && STOREYS[name]) ?? FLOOR_METRES;
}

function storeyTable(): string {
  const values = Array.from({ length: ATLAS_ROW_COUNT }, (_, row) => storeyMetres(row).toFixed(2));
  return `const float storeyOfRow[${ATLAS_ROW_COUNT}] = float[](${values.join(", ")});`;
}

function channelMasks(): string {
  const masks = SURFACES.map(
    ({ channel }) => `vec4(${[0, 1, 2, 3].map((k) => (k === channel ? "1.0" : "0.0")).join(", ")})`,
  );
  return `const vec4 channelOfSurface[${SURFACES.length}] = vec4[](${masks.join(", ")});`;
}

export interface FacadeTextures {
  atlas: Texture;
  maps: Texture;
  walls: Texture;
  wallRelief: Texture;
  wallDetail: Texture;
  roofs: Texture;
}

export function facadeMaterial(
  { atlas, maps, walls, wallRelief, wallDetail, roofs }: FacadeTextures,
  {
    hazed = false,
    detail = "full",
    quake,
    mood,
  }: {
    hazed?: boolean;
    detail?: "full" | "medium" | "low";
    quake?: { value: Vector2 };
    mood?: { value: Vector4 };
  } = {},
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  material.customProgramCacheKey = () => `city-facade-${detail}`;
  material.onBeforeCompile = (shader) => {
    const wallReliefRange: readonly [number, number] =
      detail === "medium" ? [12, 26] : WALL_RELIEF.range;
    const parallaxFade: readonly [number, number] =
      detail === "medium" ? [14, 28] : KIT.parallaxFade;
    const reliefBlock =
      detail === "low"
        ? "reliefFade = 0.0;"
        : `if (viewDist < ${wallReliefRange[1].toFixed(1)}) {
              vec4 relief = surface == ${WALL_SURFACE.stucco}
                ? textureGrad(wallDetail, surfaceUv, surfaceDx, surfaceDy)
                : textureGrad(wallRelief, surfaceUv, surfaceDx, surfaceDy);
              reliefFade = (1.0 - smoothstep(${WALL_RELIEF.texels[0].toFixed(1)}, ${WALL_RELIEF.texels[1].toFixed(1)}, sqrt(longSq))) * (1.0 - smoothstep(${wallReliefRange[0].toFixed(1)}, ${wallReliefRange[1].toFixed(1)}, viewDist));
              wallTilt = ((surface == ${WALL_SURFACE.stone} ? relief.ba : relief.rg) * 2.0 - 1.0) * reliefOfSurface[surface - 1] * reliefFade;
            } else {
              reliefFade = 0.0;
            }`;
    const parallaxBlock =
      detail === "low"
        ? ""
        : `if (viewDist < ${parallaxFade[1].toFixed(1)}) {
            vec3 eye = normalize(vViewPosition) * wallTangents;
            float fade = 1.0 - smoothstep(${parallaxFade[0].toFixed(1)}, ${parallaxFade[1].toFixed(1)}, viewDist);
            float sink = (${WALL_LEVEL.toFixed(4)} - kit.a) * ${(KIT.recess + KIT.proud).toFixed(2)} * fade;
            vec2 shift = clamp(-eye.xy / max(eye.z, ${KIT.grazing.toFixed(2)}) * sink, -${KIT.maxShift.toFixed(2)}, ${KIT.maxShift.toFixed(2)});
            cell += shift / vec2(${BAY_METRES.toFixed(2)}, storey);
            atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          }`;
    const roofBlock =
      detail === "low"
        ? ""
        : `float roofRelief = 1.0 - smoothstep(${ROOF_RELIEF_FADE[0].toFixed(1)}, ${ROOF_RELIEF_FADE[1].toFixed(1)}, length(vViewPosition));
        vec2 heightSlope = vec2(dFdx(surfaceHeight), dFdy(surfaceHeight)) * roofRelief;
        `;
    const roofBumpBlock =
      detail === "low"
        ? ""
        : `if (roofRelief > 0.0) {
          normal = reliefNormal(normal, viewDx, viewDy, heightSlope, faceDirection);
        }`;
    shader.uniforms.facadeAtlas = { value: atlas };
    shader.uniforms.facadeMaps = { value: maps };
    shader.uniforms.wallSurfaces = { value: walls };
    shader.uniforms.wallRelief = { value: wallRelief };
    shader.uniforms.wallDetail = { value: wallDetail };
    shader.uniforms.roofSurfaces = { value: roofs };
    shader.uniforms.surfaceAnisotropy = { value: Math.max(1, walls.anisotropy) };
    shader.uniforms.uHazeEnabled = { value: hazed ? 1 : 0 };
    shader.uniforms.uQuake = quake ?? { value: new Vector2(0, 0) };
    shader.uniforms.uFacadeMood = mood ?? { value: new Vector4(0, 1, 1, 0) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec2 uQuake;\nattribute vec2 facade;\nattribute float pavement;\nattribute float wallSurface;\nattribute float haze;\nvarying vec2 vFacade;\nvarying vec2 vWall;\nvarying float vPavement;\nvarying float vWallSurface;\nvarying float vUpright;\nvarying float vHaze;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFacade = facade;
vWall = uv;
vPavement = pavement;
vWallSurface = wallSurface;
vUpright = step(abs(objectNormal.y), 0.5);
vHaze = haze;
if (uQuake.y > 0.001) {
#ifdef USE_BATCHING
  vec3 quakeWp = (batchingMatrix * vec4(transformed, 1.0)).xyz;
  float quakeInvScale = 1.0 / max(1e-4, length(batchingMatrix[0].xyz));
#else
  vec3 quakeWp = transformed;
  float quakeInvScale = 1.0;
#endif
  float quakeH = vUpright > 0.5 ? max(0.0, uv.y) : max(0.0, quakeWp.y - 2.0);
  float quakeAmp = min(1.0, quakeH / 18.0) * 0.42 * uQuake.y;
  float quakePhase = quakeWp.x * 0.07 + quakeWp.z * 0.09;
  transformed.x += sin(uQuake.x * 29.0 + quakePhase) * quakeAmp * quakeInvScale;
  transformed.z += cos(uQuake.x * 23.0 + quakePhase * 1.3) * quakeAmp * quakeInvScale;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D facadeAtlas;
        uniform sampler2D facadeMaps;
        uniform sampler2D wallSurfaces;
        uniform sampler2D wallRelief;
        uniform sampler2D wallDetail;
        uniform sampler2D roofSurfaces;
        uniform float surfaceAnisotropy;
        uniform float uHazeEnabled;
        uniform vec4 uFacadeMood;
        varying float vHaze;
        ${channelMasks()}
        ${surfaceTable("metres")}
        ${surfaceTable("strength")}
        ${surfaceTable("relief")}
        ${storeyTable()}
        varying vec2 vFacade;
        varying vec2 vWall;
        varying float vPavement;
        varying float vWallSurface;
        varying float vUpright;
        float glassMask = 0.0;
        float glassLit = 0.0;
        vec3 glassRoomColor = vec3(0.0);
        vec2 glassCellUv = vec2(0.0);
        float surfaceHeight = 0.0;
        vec2 wallTilt = vec2(0.0);
        mat3 wallTangents = mat3(0.0);
        float reliefMask = 1.0;
        float reliefFade = 1.0;
        vec3 hueShift(vec3 color, float angle) {
          vec3 axis = vec3(0.57735);
          float c = cos(angle);
          float s = sin(angle);
          return color * c + cross(axis, color) * s + axis * dot(axis, color) * (1.0 - c);
        }
        vec2 kitTilt = vec2(0.0);
        float kitOcclusion = 1.0;
        mat3 wallFrame(vec3 normal, vec3 dpdx, vec3 dpdy, float alongDx, float alongDy) {
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec3 across = cross(up, normal);
          vec3 rise = up - normal * dot(normal, up);
          if (dot(across, across) < 1e-6 || dot(rise, rise) < 1e-6) return mat3(0.0);
          across = normalize(across);
          float hand = dot(across, dpdx) * alongDx + dot(across, dpdy) * alongDy;
          return mat3(hand < 0.0 ? -across : across, normalize(rise), normal);
        }
        vec3 reliefNormal(vec3 normal, vec3 dpdx, vec3 dpdy, vec2 slope, float facing) {
          if (dot(slope, slope) == 0.0 || dot(dpdx, dpdx) < 1e-12 || dot(dpdy, dpdy) < 1e-12) return normal;
          vec3 sigmaX = normalize(dpdx);
          vec3 sigmaY = normalize(dpdy);
          vec3 r1 = cross(sigmaY, normal);
          vec3 r2 = cross(normal, sigmaX);
          float det = dot(sigmaX, r1) * facing;
          if (abs(det) < 1e-6) return normal;
          vec3 bumped = abs(det) * normal - sign(det) * (slope.x * r1 + slope.y * r2);
          return dot(bumped, bumped) < 1e-12 ? normal : normalize(bumped);
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        int surface = int(vWallSurface + 0.5);
        vec2 wallDx = dFdx(vWall);
        vec2 wallDy = dFdy(vWall);
        vec3 viewDx = dFdx(-vViewPosition);
        vec3 viewDy = dFdy(-vViewPosition);
        float buildingSeed = dot(floor(vColor.rgb * 255.0 + 0.5), vec3(0.173, 0.317, 0.111));
        vec2 buildingShift = fract(sin(buildingSeed * vec2(12.9898, 78.233)) * 43758.5453);
        bool wall = surface > 0 && surface <= ${WALL_SURFACE.stone};
        if (vUpright > 0.5) {
          wallTangents = wallFrame(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), viewDx, viewDy, wallDx.x, wallDy.x);
        }
        float viewDist = length(vViewPosition);
        if (surface > 0) {
          float metres = metresOfSurface[surface - 1];
          vec2 surfaceUv = vWall / metres;
          vec2 surfaceDx = wallDx / metres;
          vec2 surfaceDy = wallDy / metres;
          vec4 texel;
          float texels;
          if (surface > ${WALL_SURFACE.stone}) {
            texel = textureGrad(roofSurfaces, surfaceUv, surfaceDx, surfaceDy);
            texels = float(textureSize(roofSurfaces, 0).x);
          } else {
            texel = textureGrad(wallSurfaces, surfaceUv, surfaceDx, surfaceDy);
            texels = float(textureSize(wallSurfaces, 0).x);
          }
          vec2 texelDx = surfaceDx * texels;
          vec2 texelDy = surfaceDy * texels;
          float longSq = max(dot(texelDx, texelDx), dot(texelDy, texelDy));
          float shortSq = min(dot(texelDx, texelDx), dot(texelDy, texelDy));
          float sampledSq = max(shortSq, longSq / (surfaceAnisotropy * surfaceAnisotropy));
          float mip = 0.5 * log2(max(sampledSq, 1e-12));
          float contrast = clamp(1.0 + (mip - ${DISTANT_CONTRAST.fromMip.toFixed(1)}) * ${DISTANT_CONTRAST.perMip.toFixed(2)}, 1.0, ${DISTANT_CONTRAST.max.toFixed(2)});
          float grain = clamp((dot(texel, channelOfSurface[surface - 1]) - 0.5) * contrast, -0.5, 0.5);
          float tint = 1.0 + strengthOfSurface[surface - 1] * grain * 2.0;
          if (wall) {
            ${reliefBlock}
          } else {
            surfaceHeight = grain * reliefOfSurface[surface - 1];
          }
          diffuseColor.rgb *= tint;
        }
        bool facadeWall = vFacade.x >= 0.0;
        bool plain = surface == 0 && facadeWall && vUpright > 0.5;
        float baseRow = floor(vFacade.x + 0.01);
        bool townhousePlot = facadeWall && vUpright > 0.5 && baseRow != ${ATLAS_ROWS.glass.toFixed(1)} && baseRow != ${ATLAS_ROWS.gothic.toFixed(1)} && baseRow != ${ATLAS_ROWS.office.toFixed(1)} && baseRow != ${ATLAS_ROWS.dormer.toFixed(1)};
        float plotSpan = ${(BAY_METRES * 2.0).toFixed(1)};
        float plotIdx = floor(vWall.x / plotSpan + 0.001);
        vec2 plotRoll = fract(sin(vec2(plotIdx * 19.31 + buildingSeed * 3.7, plotIdx * 47.17 + buildingSeed * 11.3)) * 43758.5453);
        if (wall || plain) {
          float span = ${TONE.metres.toFixed(1)};
          float tone = textureGrad(wallDetail, vWall / span + buildingShift.yx, wallDx / span, wallDy / span).b - 0.5;
          float lift = 1.0 + ${GRADIENT.lift.toFixed(3)} * vUpright * smoothstep(0.0, ${GRADIENT.metres.toFixed(1)}, vWall.y);
          diffuseColor.rgb = hueShift(diffuseColor.rgb, tone * ${(TONE.hue * 2).toFixed(3)}) * (1.0 + tone * ${(TONE.value * 2).toFixed(3)}) * lift;
          if (townhousePlot) {
            diffuseColor.rgb = hueShift(diffuseColor.rgb, (plotRoll.x - 0.5) * 0.78) * (0.82 + 0.34 * plotRoll.y);
            float plotEdge = abs(fract(vWall.x / plotSpan) - 0.5);
            float plotSeam = smoothstep(0.478, 0.496, plotEdge);
            diffuseColor.rgb *= 1.0 - plotSeam * 0.16;
            float bandY = abs(vWall.y - ${FLOOR_METRES.toFixed(2)});
            float stringCourse = 1.0 - smoothstep(0.06, 0.14, bandY);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.12 + vec3(0.05), stringCourse * 0.65);
          }
        }
        float blank = ${blankLineGlsl("vFacade.y")};
        if (vFacade.x >= 0.0 && vWall.y >= blank) {
          float row = floor(vFacade.x + 0.01);
          if (row == ${STUCCO_STACK.toFixed(1)}) {
            float level = floor(vWall.y / ${FLOOR_METRES.toFixed(2)} + 0.001);
            row = level < 0.5 ? ${ATLAS_ROWS.stucco_ground.toFixed(1)} : level < 1.5 ? ${ATLAS_ROWS.stucco_balcony.toFixed(1)} : ${ATLAS_ROWS.classical.toFixed(1)};
          }
          float storey = storeyOfRow[int(row + 0.5)];
          vec2 rawCell = vec2(vWall.x / ${BAY_METRES.toFixed(2)}, (vWall.y - blank) / storey);
          vec2 cell = rawCell;
          vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
          vec2 atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          vec2 atlasDx = dFdx(cell) * scale;
          vec2 atlasDy = dFdy(cell) * scale;
          vec4 kit = textureGrad(facadeMaps, atlasUv, atlasDx, atlasDy);
          kitTilt = kit.rg * 2.0 - 1.0;
          kitOcclusion = pow(kit.b, mix(1.0, ${KIT.distantOcclusion.power.toFixed(1)}, smoothstep(${KIT.distantOcclusion.from.toFixed(1)}, ${KIT.distantOcclusion.to.toFixed(1)}, viewDist)));
          ${parallaxBlock}
          vec4 texel = textureGrad(facadeAtlas, atlasUv, atlasDx * ${ATLAS_MIP_BIAS.toFixed(2)}, atlasDy * ${ATLAS_MIP_BIAS.toFixed(2)});
          glassMask = smoothstep(0.06, 0.16, texel.b - texel.r) * texel.a;
          float seed = buildingSeed + row * 7.0;
          float roll = fract(sin(dot(vec3(floor(cell), seed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float paneRoll = fract(sin(dot(vec3(floor(vec2(cell.x * 2.0, cell.y)), seed + 13.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          bool pairedRow = row == ${ATLAS_ROWS.sash.toFixed(1)} || row == ${ATLAS_ROWS.classical.toFixed(1)} || row == ${ATLAS_ROWS.arched.toFixed(1)} || row == ${ATLAS_ROWS.stucco_ground.toFixed(1)} || row == ${ATLAS_ROWS.stucco_balcony.toFixed(1)};
          float winRoll = pairedRow ? mix(roll, paneRoll, 0.65) : roll;
          vec2 paneUv = fract(cell);
          glassCellUv = paneUv;
          ${
            detail === "low"
              ? "vec2 roomUv = paneUv;"
              : `vec2 roomUv = paneUv;
          if (glassMask > 0.01 && viewDist < ${parallaxFade[1].toFixed(1)}) {
            vec3 roomEye = normalize(vViewPosition) * wallTangents;
            roomUv = clamp(paneUv + roomEye.xy / max(roomEye.z, 0.35) * 0.24, 0.0, 1.0);
          }`
          }
          float blind = smoothstep(0.60, 0.68, roomUv.y) * step(0.58, fract(winRoll * 13.71));
          float drape = step(0.55, fract(winRoll * 23.17)) * (1.0 - smoothstep(0.14, 0.26, min(roomUv.x, 1.0 - roomUv.x))) * smoothstep(0.10, 0.35, roomUv.y);
          float roomShade = mix(0.48, 1.0, smoothstep(0.12, 0.88, roomUv.y)) * (1.0 - 0.32 * abs(roomUv.x - 0.5)) * (1.0 - 0.38 * blind) * (1.0 - 0.34 * drape);
          float roomLamp = 0.55 + 0.45 * exp(-pow((roomUv.x - 0.5) * 2.2, 2.0) - pow((roomUv.y - 0.62) * 2.6, 2.0));
          float isGround = step(cell.y, 1.0);
          float litChance = clamp((row == ${ATLAS_ROWS.glass.toFixed(1)} ? 0.11 : mix(0.24, 0.32, isGround)) + uFacadeMood.x, 0.0, 0.92);
          float litFlag = step(1.0 - litChance, winRoll);
          vec3 darkGlass = texel.rgb * vec3(0.40, 0.46, 0.58) * (0.78 + 0.34 * roomShade);
          vec3 warmTone = mix(vec3(1.0, 0.72, 0.28), vec3(1.0, 0.85, 0.50), fract(winRoll * 19.31));
          if (uFacadeMood.w > 0.01) {
            float neonRoll = fract(winRoll * 41.73);
            float neonChance = 0.65 * isGround;
            if (neonRoll > 1.0 - neonChance) {
              float neonPick = fract(winRoll * 73.19);
              vec3 neonCol = neonPick < 0.36
                ? vec3(0.16, 0.92, 1.0)
                : (neonPick < 0.72 ? vec3(1.0, 0.22, 0.72) : vec3(1.0, 0.78, 0.18));
              warmTone = mix(warmTone, neonCol, uFacadeMood.w);
            }
          }
          vec3 litBase = mix(darkGlass, warmTone * (0.28 + 0.28 * roomShade * roomLamp), 0.68);
          texel.rgb = mix(texel.rgb, mix(darkGlass, litBase, litFlag), glassMask);
          glassLit = litFlag * glassMask;
          glassRoomColor = warmTone * (0.58 + 0.48 * roomShade * roomLamp);
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, texel.a);
          reliefMask = 1.0 - texel.a;
        }
        bool body = vFacade.x >= 0.0 || vPavement != 0.0;
        float baseShade = 0.0;
        if (body) {
          float rise = clamp((vWall.y + vPavement) / ${WALL_OCCLUSION.reach.toFixed(2)}, 0.0, 1.0);
          baseShade = ${WALL_OCCLUSION.depth.toFixed(2)} * (1.0 - rise * rise * (3.0 - 2.0 * rise));
        }
        diffuseColor.rgb *= 1.0 - baseShade;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        ${roofBlock}vec2 tilt = kitTilt + wallTilt * reliefMask;
        if (dot(tilt, tilt) > 1e-4 && dot(wallTangents[2], wallTangents[2]) > 0.0) {
          vec3 bent = wallTangents * vec3(tilt, sqrt(max(1.0 - dot(kitTilt, kitTilt), 0.0)));
          if (dot(bent, bent) > 1e-12) normal = normalize(bent);
        }
        ${roofBumpBlock}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(1.0, roughnessFactor, reliefFade);`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= kitOcclusion;
        reflectedLight.indirectSpecular *= kitOcclusion;
        reflectedLight.directDiffuse *= mix(1.0, kitOcclusion, ${KIT.directOcclusion.toFixed(2)});`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (glassMask > 0.0) {
          vec3 eye = normalize(vViewPosition);
          vec3 bounce = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
          float facing = 1.0 - abs(dot(normal, eye));
          float fresnel = 0.10 + 0.55 * facing * facing * facing;
          vec3 sky = mix(vec3(0.46, 0.78, 1.0), vec3(0.10, 0.36, 1.0), clamp(bounce.y, 0.0, 1.0));
          float diag = fract(glassCellUv.x * 1.15 + glassCellUv.y * 0.85);
          float glint = smoothstep(0.62, 0.74, diag) * (1.0 - smoothstep(0.74, 0.84, diag)) * clamp(bounce.y * 0.7 + 0.45, 0.0, 1.0);
          float unlitKeep = 1.0 - glassLit * 0.38;
          totalEmissiveRadiance += sky * fresnel * glassMask * 0.34 * unlitKeep * uFacadeMood.z
            + vec3(0.75, 0.90, 1.0) * glint * glassMask * 0.32 * unlitKeep * uFacadeMood.z
            + glassRoomColor * glassLit * 0.58 * uFacadeMood.y;
        }`,
      )
      .replace(
        "#include <fog_fragment>",
        "#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, vHaze * uHazeEnabled);\n#endif",
      );
  };
  return material;
}
