import {
  CanvasTexture,
  Color,
  DataTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { Vec2 } from "@taxiworld/shared";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { DISPLAY_FONT } from "./markers.ts";
import { WALL_OCCLUSION } from "./occlusion.ts";
import type { QualityProfile } from "./quality.ts";
import {
  ATLAS_ROW_COUNT,
  ATLAS_ROWS,
  SHOP_BAYS,
  SHOP_FASCIA,
  SHOP_FACE,
  SHOP_MASONRY_PERIOD,
  SHOP_SIGN_LINE,
  SHOPS,
  STUCCO_STACK,
  WALL_SURFACE,
  blankLineGlsl,
} from "./facades.ts";

const TILE = 128;
const SHOP_CELL_LIMIT = 256;
const SHOP_COLUMNS = 4;
const SHOP_BAY_ROWS = Math.ceil(SHOP_BAYS.length / SHOP_COLUMNS);
const NAME_ASPECT = 6;
const NAME_ROWS = Math.ceil(SHOPS.length / SHOP_COLUMNS);
const SHOP_ATLAS_CELLS = SHOP_BAY_ROWS + NAME_ROWS / NAME_ASPECT;
const SHOP_INSET = 0.01;
const SHOP_MIP_BIAS = 1.25;
const SHOP_FONT = "Lilita One";
const SHOP_FONT_WAIT_MS = 3000;
const NAME_PADDING = 0.07;
const NAME_FILL = 0.9;
const NAME_SIZES = { line: [0.8, 0.5], wrapped: [0.48, 0.36] } as const;
const vec3 = (hex: string) =>
  `vec3(${new Color(hex)
    .toArray()
    .map((c) => c.toFixed(4))
    .join(", ")})`;
const NAME_INK = { light: vec3("#ECEAE9"), dark: vec3("#2A2A2A"), threshold: 0.2 };
interface SurfaceTexture {
  channel: number;
  metres: number;
  strength: number;
  relief: number;
}
const SURFACE_TEXTURE: Record<Exclude<keyof typeof WALL_SURFACE, "plain">, SurfaceTexture> = {
  brick: { channel: 0, metres: 1.8, strength: 0.55, relief: 1.6 },
  stucco: { channel: 1, metres: 3.0, strength: 0.35, relief: 1.0 },
  stone: { channel: 2, metres: 3.0, strength: 0.45, relief: 1.4 },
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
const TONE = { metres: 16, hue: 0.15, value: 0.09 };
const GRADIENT = { metres: 24, lift: 0.1 };
const WALL_RELIEF = { texels: [1, 4], range: [20, 45] } as const;
const ATLAS_MIP_BIAS = 1.25;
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
export const GROUND_FLOOR_METRES = 4.2;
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
  "shopfront",
  "office",
  "arched",
  "dormer",
  "stucco_ground",
  "stucco_balcony",
  "mansion",
] as const;
type BakedTile = (typeof BAKED_TILES)[number];

const bakedTiles = new Map<BakedTile, ImageBitmap>();
let shopBays: ImageBitmap | undefined;
const shopfrontAtlasCache = new Map<string, Texture>();
const facadeAtlasCache = new Map<string, Texture>();
let loadingTiles: Promise<void> | undefined;

async function decodeTile(name: string, width: number, height = width): Promise<ImageBitmap> {
  const response = await fetch(`${import.meta.env.BASE_URL}textures/facade/${name}.webp`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return createImageBitmap(await response.blob(), {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
}

function loadShopFont(): Promise<void> {
  if (typeof FontFace === "undefined") return Promise.resolve();
  const face = new FontFace(
    SHOP_FONT,
    `url(${import.meta.env.BASE_URL}fonts/lilita-one-latin.woff2)`,
  );
  const loaded = face.load().then(
    (font) => void document.fonts.add(font),
    (error: unknown) => console.warn("Shop name font failed to load; using a fallback", error),
  );
  return Promise.race([loaded, new Promise<void>((done) => setTimeout(done, SHOP_FONT_WAIT_MS))]);
}

export function loadFacadeTiles(tile: number): Promise<void> {
  const cell = Math.min(tile, SHOP_CELL_LIMIT);
  loadingTiles ??= Promise.all([
    ...BAKED_TILES.map((name) =>
      decodeTile(name, tile).then(
        (image) => void bakedTiles.set(name, image),
        (error: unknown) =>
          console.warn(`Facade tile "${name}" failed to load; drawing a plain tile`, error),
      ),
    ),
    decodeTile("shops", cell * SHOP_COLUMNS, cell * SHOP_BAY_ROWS).then(
      (image) => void (shopBays = image),
      (error: unknown) =>
        console.warn('Shop sheet "shops" failed to load; using the baked shop bay', error),
    ),
    loadShopFont(),
  ]).then(() => undefined);
  return loadingTiles;
}

function bakedTile(name: BakedTile): Draw {
  return (c) => {
    const image = bakedTiles.get(name);
    if (image) c.drawImage(image, 0, 0, TILE, TILE);
  };
}

function awningStripes(c: CanvasRenderingContext2D): void {
  c.fillStyle = "#FFFFFF";
  for (let x = TILE / 8; x < TILE; x += TILE / 4) c.fillRect(x, 0, TILE / 8, TILE);
}

const ROWS: Record<number, Draw> = {
  ...Object.fromEntries(BAKED_TILES.map((name) => [ATLAS_ROWS[name], bakedTile(name)])),
  [ATLAS_ROWS.awning]: awningStripes,
};

export interface NameLayout {
  lines: string[];
  size: number;
}

export function layoutShopName(
  measure: (text: string, size: number) => number,
  name: string,
  width: number,
  height: number,
): NameLayout {
  const fits = (lines: string[], size: number) =>
    lines.every((line) => measure(line, size) <= width);
  const largest = (lines: string[], [from, to]: readonly [number, number]) => {
    for (let size = Math.floor(height * from); size >= Math.ceil(height * to); size--) {
      if (fits(lines, size)) return size;
    }
    return undefined;
  };
  const single = largest([name], NAME_SIZES.line);
  if (single !== undefined) return { lines: [name], size: single };
  const spaces = [...name.matchAll(/ /g)].map(({ index }) => index);
  const split = spaces.sort(
    (a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2),
  )[0];
  if (split === undefined) return { lines: [name], size: Math.ceil(height * NAME_SIZES.line[1]) };
  const lines = [name.slice(0, split), name.slice(split + 1)];
  return {
    lines,
    size: largest(lines, NAME_SIZES.wrapped) ?? Math.ceil(height * NAME_SIZES.wrapped[1]),
  };
}

function drawShopNames(context: CanvasRenderingContext2D, cell: number): void {
  const height = cell / NAME_ASPECT;
  const padding = cell * NAME_PADDING;
  const measure = (text: string, size: number) => {
    context.font = `${size}px ${DISPLAY_FONT}`;
    return context.measureText(text).width;
  };
  context.fillStyle = "#FFFFFF";
  context.textAlign = "center";
  context.textBaseline = "middle";
  for (const [i, { name }] of SHOPS.entries()) {
    const x = (i % SHOP_COLUMNS) * cell + cell / 2;
    const y = cell * SHOP_BAY_ROWS + (Math.floor(i / SHOP_COLUMNS) + 0.5) * height;
    const { lines, size } = layoutShopName(measure, name, cell - 2 * padding, height * NAME_FILL);
    context.font = `${size}px ${DISPLAY_FONT}`;
    for (const [k, line] of lines.entries()) {
      context.fillText(line, x, y + (k - (lines.length - 1) / 2) * size, cell - 2 * padding);
    }
  }
}

export function shopfrontAtlas(tile: number, anisotropy: number): Texture {
  const cell = Math.min(tile, SHOP_CELL_LIMIT);
  const canvas = document.createElement("canvas");
  canvas.width = cell * SHOP_COLUMNS;
  canvas.height = Math.round(cell * SHOP_ATLAS_CELLS);
  const context = canvas.getContext("2d");
  if (!context) {
    console.warn("Canvas 2D is not available; shops use the baked bay and plain fascias");
    const blank = new DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    return blank;
  }
  if (shopBays) context.drawImage(shopBays, 0, 0, cell * SHOP_COLUMNS, cell * SHOP_BAY_ROWS);
  drawShopNames(context, cell);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function cachedShopfrontAtlas(tile: number, anisotropy: number): Texture {
  const key = `${tile}:${anisotropy}`;
  let cached = shopfrontAtlasCache.get(key);
  if (!cached) {
    cached = shopfrontAtlas(tile, anisotropy);
    shopfrontAtlasCache.set(key, cached);
  }
  return cached;
}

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
  return bayLayout(Math.hypot(b[0] - a[0], b[1] - a[1]));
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
  shops: Texture;
  maps: Texture;
  walls: Texture;
  wallRelief: Texture;
  wallDetail: Texture;
  roofs: Texture;
}

export function facadeMaterial(
  { atlas, shops, maps, walls, wallRelief, wallDetail, roofs }: FacadeTextures,
  { hazed = false }: { hazed?: boolean } = {},
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  material.customProgramCacheKey = () => "city-facade";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeAtlas = { value: atlas };
    shader.uniforms.shopfrontAtlas = { value: shops };
    shader.uniforms.facadeMaps = { value: maps };
    shader.uniforms.wallSurfaces = { value: walls };
    shader.uniforms.wallRelief = { value: wallRelief };
    shader.uniforms.wallDetail = { value: wallDetail };
    shader.uniforms.roofSurfaces = { value: roofs };
    shader.uniforms.surfaceAnisotropy = { value: Math.max(1, walls.anisotropy) };
    shader.uniforms.uHazeEnabled = { value: hazed ? 1 : 0 };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 facade;\nattribute float pavement;\nattribute float wallSurface;\nattribute float haze;\nvarying vec2 vFacade;\nvarying vec2 vWall;\nvarying float vPavement;\nvarying float vWallSurface;\nvarying float vUpright;\nvarying float vHaze;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFacade = facade;\nvWall = uv;\nvPavement = pavement;\nvWallSurface = wallSurface;\nvUpright = step(abs(objectNormal.y), 0.5);\nvHaze = haze;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D facadeAtlas;
        uniform sampler2D shopfrontAtlas;
        uniform sampler2D facadeMaps;
        uniform sampler2D wallSurfaces;
        uniform sampler2D wallRelief;
        uniform sampler2D wallDetail;
        uniform sampler2D roofSurfaces;
        uniform float surfaceAnisotropy;
        uniform float uHazeEnabled;
        varying float vHaze;
        vec4 shopTexel(float index, float rows, float lift, vec2 uv, vec2 dx, vec2 dy) {
          vec2 size = vec2(${(1 / SHOP_COLUMNS).toFixed(4)}, 1.0 / (${SHOP_ATLAS_CELLS.toFixed(4)} * rows));
          vec2 origin = vec2(mod(index, ${SHOP_COLUMNS.toFixed(1)}), lift + floor(index / ${SHOP_COLUMNS.toFixed(1)})) * size;
          vec2 inside = mix(vec2(${SHOP_INSET.toFixed(3)}), vec2(${(1 - SHOP_INSET).toFixed(3)}), clamp(uv, 0.0, 1.0));
          vec2 at = vec2(origin.x + inside.x * size.x, 1.0 - origin.y - size.y + inside.y * size.y);
          return textureGrad(shopfrontAtlas, at, dx * size * ${SHOP_MIP_BIAS.toFixed(2)}, dy * size * ${SHOP_MIP_BIAS.toFixed(2)});
        }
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
            if (viewDist < ${WALL_RELIEF.range[1].toFixed(1)}) {
              vec4 relief = surface == ${WALL_SURFACE.stucco}
                ? textureGrad(wallDetail, surfaceUv, surfaceDx, surfaceDy)
                : textureGrad(wallRelief, surfaceUv, surfaceDx, surfaceDy);
              reliefFade = (1.0 - smoothstep(${WALL_RELIEF.texels[0].toFixed(1)}, ${WALL_RELIEF.texels[1].toFixed(1)}, sqrt(longSq))) * (1.0 - smoothstep(${WALL_RELIEF.range[0].toFixed(1)}, ${WALL_RELIEF.range[1].toFixed(1)}, viewDist));
              wallTilt = ((surface == ${WALL_SURFACE.stone} ? relief.ba : relief.rg) * 2.0 - 1.0) * reliefOfSurface[surface - 1] * reliefFade;
            } else {
              reliefFade = 0.0;
            }
          } else {
            surfaceHeight = grain * reliefOfSurface[surface - 1];
          }
          diffuseColor.rgb *= tint;
        }
        bool facadeWall = vFacade.x >= 0.0 && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        bool plain = surface == 0 && facadeWall && vUpright > 0.5;
        if (wall || plain) {
          float span = ${TONE.metres.toFixed(1)};
          float tone = textureGrad(wallDetail, vWall / span + buildingShift.yx, wallDx / span, wallDy / span).b - 0.5;
          float lift = 1.0 + ${GRADIENT.lift.toFixed(3)} * vUpright * smoothstep(0.0, ${GRADIENT.metres.toFixed(1)}, vWall.y);
          diffuseColor.rgb = hueShift(diffuseColor.rgb, tone * ${(TONE.hue * 2).toFixed(3)}) * (1.0 + tone * ${(TONE.value * 2).toFixed(3)}) * lift;
        }
        float blank = ${blankLineGlsl("vFacade.y")};
        if (vFacade.x >= 0.0 && vWall.y >= blank) {
          bool shop = vFacade.y >= 0.0;
          bool ground = shop && vWall.y < ${GROUND_FLOOR_METRES.toFixed(2)};
          float row = floor((ground ? vFacade.y : vFacade.x) + 0.01);
          float streetBay = floor(vWall.x / ${BAY_METRES.toFixed(2)});
          bool shopRow = ground && row == ${ATLAS_ROWS.shopfront.toFixed(1)};
          bool retail = shopRow && mod(streetBay, ${SHOP_MASONRY_PERIOD.toFixed(1)}) < ${(SHOP_MASONRY_PERIOD - 1).toFixed(1)};
          if (shopRow && !retail) {
            row = ${ATLAS_ROWS.sash.toFixed(1)};
          }
          float lift = shop ? ${GROUND_FLOOR_METRES.toFixed(2)} : blank;
          if (!ground && row == ${STUCCO_STACK.toFixed(1)}) {
            float level = shop
              ? 1.0 + floor((vWall.y - lift) / ${FLOOR_METRES.toFixed(2)} + 0.001)
              : floor(vWall.y / ${FLOOR_METRES.toFixed(2)} + 0.001);
            row = level < 0.5 ? ${ATLAS_ROWS.stucco_ground.toFixed(1)} : level < 1.5 ? ${ATLAS_ROWS.stucco_balcony.toFixed(1)} : ${ATLAS_ROWS.classical.toFixed(1)};
          }
          float storey = storeyOfRow[int(row + 0.5)];
          float storeyHeight = ground ? ${GROUND_FLOOR_METRES.toFixed(2)} : storey;
          vec2 cell = ground
            ? vec2(vWall.x / ${BAY_METRES.toFixed(2)}, vWall.y / ${GROUND_FLOOR_METRES.toFixed(2)})
            : vec2(vWall.x / ${BAY_METRES.toFixed(2)}, (vWall.y - lift) / storey);
          vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
          vec2 atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          vec2 atlasDx = dFdx(cell) * scale;
          vec2 atlasDy = dFdy(cell) * scale;
          vec4 kit = textureGrad(facadeMaps, atlasUv, atlasDx, atlasDy);
          kitTilt = kit.rg * 2.0 - 1.0;
          kitOcclusion = pow(kit.b, mix(1.0, ${KIT.distantOcclusion.power.toFixed(1)}, smoothstep(${KIT.distantOcclusion.from.toFixed(1)}, ${KIT.distantOcclusion.to.toFixed(1)}, viewDist)));
          if (viewDist < ${KIT.parallaxFade[1].toFixed(1)}) {
            vec3 eye = normalize(vViewPosition) * wallTangents;
            float fade = 1.0 - smoothstep(${KIT.parallaxFade[0].toFixed(1)}, ${KIT.parallaxFade[1].toFixed(1)}, viewDist);
            float sink = (${WALL_LEVEL.toFixed(4)} - kit.a) * ${(KIT.recess + KIT.proud).toFixed(2)} * fade;
            vec2 shift = clamp(-eye.xy / max(eye.z, ${KIT.grazing.toFixed(2)}) * sink, -${KIT.maxShift.toFixed(2)}, ${KIT.maxShift.toFixed(2)});
            cell += shift / vec2(${BAY_METRES.toFixed(2)}, storeyHeight);
            atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          }
          vec4 texel = textureGrad(facadeAtlas, atlasUv, atlasDx * ${ATLAS_MIP_BIAS.toFixed(2)}, atlasDy * ${ATLAS_MIP_BIAS.toFixed(2)});
          glassMask = smoothstep(0.06, 0.16, texel.b - texel.r) * texel.a;
          float seed = buildingSeed + row * 7.0;
          float roll = fract(sin(dot(vec3(floor(cell), seed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          texel.rgb = mix(texel.rgb, texel.rgb * (0.82 + 0.36 * fract(roll * 7.31)), glassMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, texel.a);
          reliefMask = 1.0 - texel.a;
        }
        bool body = (vFacade.x >= 0.0 || vPavement != 0.0) && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        float baseShade = 0.0;
        if (body) {
          float rise = clamp((vWall.y + vPavement) / ${WALL_OCCLUSION.reach.toFixed(2)}, 0.0, 1.0);
          baseShade = ${WALL_OCCLUSION.depth.toFixed(2)} * (1.0 - rise * rise * (3.0 - 2.0 * rise));
        }
        diffuseColor.rgb *= 1.0 - baseShade;
        if (vFacade.x == ${SHOP_FACE.toFixed(1)}) {
          vec2 stretch = vec2(1.0, ${(1 / SHOP_SIGN_LINE).toFixed(4)});
          vec4 art = shopTexel(vFacade.y, 1.0, 0.0, vWall * stretch, wallDx * stretch, wallDy * stretch);
          if (art.a < 0.01) {
            vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
            vec2 uv = vec2(vWall.x, ${ATLAS_ROWS.shopfront.toFixed(1)} + vWall.y) * scale;
            art = textureGrad(facadeAtlas, uv, wallDx * scale * ${ATLAS_MIP_BIAS.toFixed(2)}, wallDy * scale * ${ATLAS_MIP_BIAS.toFixed(2)});
            diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a);
          } else {
            diffuseColor.rgb = mix(diffuseColor.rgb * art.rgb, art.rgb, clamp(art.a * 2.0 - 1.0, 0.0, 1.0));
          }
        }
        if (vFacade.x == ${SHOP_FASCIA.toFixed(1)}) {
          vec2 stretch = vec2(1.0, ${(1 / (1 - SHOP_SIGN_LINE)).toFixed(4)});
          vec2 board = vec2(vWall.x, vWall.y - ${SHOP_SIGN_LINE.toFixed(4)}) * stretch;
          vec4 lettering = shopTexel(vFacade.y, ${NAME_ASPECT.toFixed(1)}, ${(SHOP_BAY_ROWS * NAME_ASPECT).toFixed(1)}, board, wallDx * stretch, wallDy * stretch);
          bool paleBoard = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) > ${NAME_INK.threshold.toFixed(2)};
          vec3 ink = paleBoard ? ${NAME_INK.dark} : ${NAME_INK.light};
          diffuseColor.rgb = mix(diffuseColor.rgb, ink, lettering.a);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float roofRelief = 1.0 - smoothstep(${ROOF_RELIEF_FADE[0].toFixed(1)}, ${ROOF_RELIEF_FADE[1].toFixed(1)}, length(vViewPosition));
        vec2 heightSlope = vec2(dFdx(surfaceHeight), dFdy(surfaceHeight)) * roofRelief;
        vec2 tilt = kitTilt + wallTilt * reliefMask;
        if (dot(tilt, tilt) > 1e-4 && dot(wallTangents[2], wallTangents[2]) > 0.0) {
          vec3 bent = wallTangents * vec3(tilt, sqrt(max(1.0 - dot(kitTilt, kitTilt), 0.0)));
          if (dot(bent, bent) > 1e-12) normal = normalize(bent);
        }
        if (roofRelief > 0.0) {
          normal = reliefNormal(normal, viewDx, viewDy, heightSlope, faceDirection);
        }`,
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
          float fresnel = 0.12 + 0.6 * facing * facing * facing;
          vec3 sky = mix(vec3(0.34, 0.69, 1.0), vec3(0.03, 0.25, 1.0), clamp(bounce.y, 0.0, 1.0));
          totalEmissiveRadiance += sky * fresnel * glassMask * 0.45;
        }`,
      )
      .replace(
        "#include <fog_fragment>",
        "#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint, vHaze * uHazeEnabled);\n#endif",
      );
  };
  return material;
}
