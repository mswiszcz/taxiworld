import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { WALL_OCCLUSION } from "./occlusion.ts";
import type { QualityProfile } from "./quality.ts";
import {
  ATLAS_ROW_COUNT,
  ATLAS_ROWS,
  SHOP_FASCIA,
  SHOP_FACE,
  SHOP_MASONRY_PERIOD,
  SHOP_PACKS,
  SHOP_SIGN_LINE,
  WALL_SURFACE,
  blankLineGlsl,
} from "./facades.ts";

const TILE = 128;
const SHOP_CELL_LIMIT = 192;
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
const WEATHERING = {
  metres: 12,
  wash: 0.3,
  patch: [0.08, 0.3],
  soot: 0.6,
  rise: 6,
  base: 0.175,
  foot: 0.4,
} as const;
const MOTTLE = { metres: 9, strength: 0.35 };
const DRIPS = {
  across: 9.0,
  down: 6.0,
  reach: 4.0,
  wash: 0.7,
  soft: 0.45,
  column: 0.18,
  dry: 0.15,
  weight: 1.6,
  edge: 0.35,
  sill: 0.7,
};
const SOOT = { darken: 0.55, desaturate: 0.3 };
const PLAIN_DIRT = 0.5;
const SILLS: Partial<
  Record<keyof typeof ATLAS_ROWS, { sill: number; centres: [number, number]; half: number }>
> = {
  sash: { sill: 0.5, centres: [0, 0], half: 1.1 },
  arched: { sill: 0.5, centres: [0, 0], half: 1.1 },
  classical: { sill: 0.36, centres: [0, 0], half: 1.1 },
  office: { sill: 0.81, centres: [0, 0], half: 2.0 },
  glass: { sill: 0.33, centres: [0, 0], half: 2.0 },
  gothic: { sill: 0.38, centres: [-0.5, 0.9], half: 0.44 },
};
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
export const FLOOR_METRES = 3.5;
export const GROUND_FLOOR_METRES = 4.2;
export const GOTHIC_STOREY_METRES = 5.25;
export const ROOFTOP_STOREY_METRES = 2.8;
const STOREYS: Partial<Record<keyof typeof ATLAS_ROWS, number>> = {
  gothic: GOTHIC_STOREY_METRES,
  dormer: ROOFTOP_STOREY_METRES,
  louvre: ROOFTOP_STOREY_METRES,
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
  "louvre",
] as const;
type BakedTile = (typeof BAKED_TILES)[number];

const bakedTiles = new Map<BakedTile, ImageBitmap>();
const storefronts = new Map<string, ImageBitmap>();
let loadingTiles: Promise<void> | undefined;

async function decodeTile(
  name: BakedTile | (typeof SHOP_PACKS)[number]["tile"],
  tile: number,
): Promise<ImageBitmap> {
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
    ...SHOP_PACKS.map(({ tile: name }) =>
      decodeTile(name, Math.min(tile, SHOP_CELL_LIMIT) * 2).then(
        (image) => void storefronts.set(name, image),
        (error: unknown) =>
          console.warn(`Storefront pack "${name}" failed to load; using the baked shop bay`, error),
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

function awningStripes(c: CanvasRenderingContext2D): void {
  c.fillStyle = "#FFFFFF";
  for (let x = TILE / 8; x < TILE; x += TILE / 4) c.fillRect(x, 0, TILE / 8, TILE);
}

const ROWS: Record<number, Draw> = {
  ...Object.fromEntries(BAKED_TILES.map((name) => [ATLAS_ROWS[name], bakedTile(name)])),
  [ATLAS_ROWS.awning]: awningStripes,
};

export function shopfrontAtlas(tile: number, anisotropy: number): CanvasTexture {
  const cell = Math.min(tile, SHOP_CELL_LIMIT);
  const canvas = document.createElement("canvas");
  canvas.width = cell * 4;
  canvas.height = cell * SHOP_PACKS.length;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available for the shopfront atlas");
  const signHeight = cell * (1 - SHOP_SIGN_LINE);
  for (const [row, pack] of SHOP_PACKS.entries()) {
    const image = storefronts.get(pack.tile);
    if (!image) continue;
    const source = image.width / 2;
    for (const [column, fascia] of pack.fascia.entries()) {
      const x = (column % 2) * source;
      const y = Math.floor(column / 2) * source;
      const top = Math.round(source * fascia);
      const margin = Math.round(source * (pack.topMargin?.[column] ?? 0));
      const left = column * cell;
      const upper = row * cell;
      context.drawImage(image, x, y + margin, source, top - margin, left, upper, cell, signHeight);
      context.drawImage(
        image,
        x,
        y + top,
        source,
        source - top,
        left,
        upper + signHeight,
        cell,
        cell - signHeight,
      );
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function wallSpan(length: number): number {
  return Math.max(1, Math.round(length / BAY_METRES)) * BAY_METRES;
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

function sillTable(): string {
  const rows = Array.from({ length: ATLAS_ROW_COUNT }, (_, row) => {
    const name = rowName(row);
    const sill = name && SILLS[name];
    const values = sill ? [sill.sill, ...sill.centres, sill.half] : [0, 0, 0, 0];
    return `vec4(${values.map((value) => value.toFixed(2)).join(", ")})`;
  });
  return `const vec4 sillOfRow[${ATLAS_ROW_COUNT}] = vec4[](${rows.join(", ")});`;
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

export function facadeMaterial({
  atlas,
  shops,
  maps,
  walls,
  wallRelief,
  wallDetail,
  roofs,
}: FacadeTextures): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeAtlas = { value: atlas };
    shader.uniforms.shopfrontAtlas = { value: shops };
    shader.uniforms.facadeMaps = { value: maps };
    shader.uniforms.wallSurfaces = { value: walls };
    shader.uniforms.wallRelief = { value: wallRelief };
    shader.uniforms.wallDetail = { value: wallDetail };
    shader.uniforms.roofSurfaces = { value: roofs };
    shader.uniforms.surfaceAnisotropy = { value: Math.max(1, walls.anisotropy) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 facade;\nattribute float pavement;\nattribute float wallSurface;\nvarying vec2 vFacade;\nvarying vec2 vWall;\nvarying float vPavement;\nvarying float vWallSurface;\nvarying float vUpright;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFacade = facade;\nvWall = uv;\nvPavement = pavement;\nvWallSurface = wallSurface;\nvUpright = step(abs(objectNormal.y), 0.5);",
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
        vec4 shopArt(float variant, vec2 uv, vec2 dx, vec2 dy) {
          vec2 scale = vec2(0.25, 1.0 / ${SHOP_PACKS.length.toFixed(1)});
          vec2 offset = vec2(mod(variant, 4.0), ${(SHOP_PACKS.length - 1).toFixed(1)} - floor(variant / 4.0)) * scale;
          vec2 insideTile = mix(vec2(0.005), vec2(0.995), clamp(uv, 0.0, 1.0));
          return textureGrad(shopfrontAtlas, offset + insideTile * scale, dx * scale * 0.99, dy * scale * 0.99);
        }
        ${channelMasks()}
        ${surfaceTable("metres")}
        ${surfaceTable("strength")}
        ${surfaceTable("relief")}
        ${sillTable()}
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
        float baseGrime = 0.0;
        float soot = 0.0;
        float dirtiness = 1.0;
        vec3 soiled(vec3 color, float amount) {
          float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
          return mix(color, vec3(grey), ${SOOT.desaturate.toFixed(2)} * amount) * (1.0 - ${SOOT.darken.toFixed(2)} * amount);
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
            vec4 relief = surface == ${WALL_SURFACE.stucco}
              ? textureGrad(wallDetail, surfaceUv, surfaceDx, surfaceDy)
              : textureGrad(wallRelief, surfaceUv, surfaceDx, surfaceDy);
            wallTilt = ((surface == ${WALL_SURFACE.stone} ? relief.ba : relief.rg) * 2.0 - 1.0) * reliefOfSurface[surface - 1] * contrast;
          } else {
            surfaceHeight = grain * reliefOfSurface[surface - 1];
          }
          diffuseColor.rgb *= tint;
        }
        bool facadeWall = vFacade.x >= 0.0 && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        bool plain = surface == 0 && facadeWall && vUpright > 0.5;
        if (wall || plain) {
          dirtiness = wall ? 1.0 : ${PLAIN_DIRT.toFixed(2)};
          float span = ${WEATHERING.metres.toFixed(1)};
          float grime = textureGrad(wallSurfaces, vWall / span + buildingShift, wallDx / span, wallDy / span).a - 0.5;
          float rise = vUpright * (1.0 - smoothstep(0.0, ${WEATHERING.rise.toFixed(1)}, vWall.y));
          soot = dirtiness * smoothstep(${WEATHERING.patch[0].toFixed(2)}, ${WEATHERING.patch[1].toFixed(2)}, -grime) * mix(${WEATHERING.soot.toFixed(2)}, ${(WEATHERING.soot + WEATHERING.foot).toFixed(2)}, rise);
          baseGrime = ${WEATHERING.base.toFixed(3)} * rise;
          float mottleSpan = ${MOTTLE.metres.toFixed(1)};
          float mottle = textureGrad(wallDetail, vWall / mottleSpan + buildingShift.yx, wallDx / mottleSpan, wallDy / mottleSpan).b - 0.5;
          diffuseColor.rgb *= (1.0 + ${WEATHERING.wash.toFixed(2)} * max(grime, 0.0)) * (1.0 + ${(MOTTLE.strength * 2).toFixed(2)} * mottle);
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
          float range = length(vViewPosition);
          kitTilt = kit.rg * 2.0 - 1.0;
          kitOcclusion = pow(kit.b, mix(1.0, ${KIT.distantOcclusion.power.toFixed(1)}, smoothstep(${KIT.distantOcclusion.from.toFixed(1)}, ${KIT.distantOcclusion.to.toFixed(1)}, range)));
          vec3 eye = normalize(vViewPosition) * wallTangents;
          float fade = 1.0 - smoothstep(${KIT.parallaxFade[0].toFixed(1)}, ${KIT.parallaxFade[1].toFixed(1)}, range);
          float sink = (${WALL_LEVEL.toFixed(4)} - kit.a) * ${(KIT.recess + KIT.proud).toFixed(2)} * fade;
          vec2 shift = clamp(-eye.xy / max(eye.z, ${KIT.grazing.toFixed(2)}) * sink, -${KIT.maxShift.toFixed(2)}, ${KIT.maxShift.toFixed(2)});
          cell += shift / vec2(${BAY_METRES.toFixed(2)}, storeyHeight);
          atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          vec4 texel = textureGrad(facadeAtlas, atlasUv, atlasDx, atlasDy);
          glassMask = smoothstep(0.06, 0.16, texel.b - texel.r) * texel.a;
          vec2 pane = fract(cell);
          float seed = buildingSeed + row * 7.0;
          float roll = fract(sin(dot(vec3(floor(cell), seed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec4 sill = sillOfRow[int(row + 0.5)];
          if ((wall || plain) && !ground && sill.w > 0.0) {
            float across = (pane.x - 0.5) * ${BAY_METRES.toFixed(2)};
            float below = fract(sill.x / storeyHeight - pane.y) * storeyHeight;
            float under = min(abs(across - sill.y), abs(across - sill.z));
            float width = sill.w * mix(0.6, 1.0, roll);
            float run = clamp(below / (${DRIPS.reach.toFixed(1)} * mix(0.5, 1.0, fract(roll * 3.7))), 0.0, 1.0);
            float fall = 1.0 - run * run;
            float weight = step(${DRIPS.dry.toFixed(2)}, fract(roll * 11.3)) * mix(0.45, ${DRIPS.weight.toFixed(1)}, fract(roll * 5.9));
            float centre = smoothstep(width, width - ${DRIPS.soft.toFixed(2)}, under);
            float edge = 1.0 - smoothstep(0.0, ${DRIPS.edge.toFixed(2)}, abs(under - sill.w));
            float hang = max(centre * ${DRIPS.sill.toFixed(2)}, edge) * fall * weight;
            float streak;
            if (wall) {
              vec2 dripUv = vec2(across / ${DRIPS.across.toFixed(1)} + roll * 5.0, below / ${DRIPS.down.toFixed(1)} + roll * 3.0);
              vec2 dripDx = vec2(wallDx.x / ${DRIPS.across.toFixed(1)}, -wallDx.y / ${DRIPS.down.toFixed(1)});
              vec2 dripDy = vec2(wallDy.x / ${DRIPS.across.toFixed(1)}, -wallDy.y / ${DRIPS.down.toFixed(1)});
              streak = smoothstep(0.45, 0.25, textureGrad(wallDetail, dripUv, dripDx, dripDy).a);
            } else {
              float column = floor(across / ${DRIPS.column.toFixed(2)} + roll * 13.0);
              streak = smoothstep(0.3, 1.0, fract(sin(column * 91.7 + seed) * 43758.5453));
            }
            soot += dirtiness * hang * mix(${DRIPS.wash.toFixed(2)}, 1.0, streak);
          }
          diffuseColor.rgb = soiled(diffuseColor.rgb, clamp(soot, 0.0, 1.0));
          vec3 curtain = roll < 0.07 ? vec3(0.95, 0.55, 0.45) : roll < 0.14 ? vec3(0.95, 0.85, 0.55) : vec3(0.55, 0.75, 0.6);
          float upper = ground ? 0.0 : 1.0;
          float drape = upper * step(roll, 0.2) * smoothstep(0.14, 0.2, abs(pane.x - 0.5));
          float blind = upper * step(0.2, roll) * step(roll, 0.34) * smoothstep(0.64, 0.7, pane.y);
          curtain *= mix(0.78, 1.0, pane.y);
          vec3 tinted = texel.rgb * (0.82 + 0.36 * fract(roll * 7.31));
          tinted = mix(tinted, curtain, drape * 0.8);
          tinted = mix(tinted, vec3(0.92, 0.88, 0.78), blind * 0.85);
          texel.rgb = mix(texel.rgb, tinted, glassMask);
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, texel.a);
          reliefMask = 1.0 - texel.a;
          baseGrime *= 1.0 - texel.a;
        } else {
          diffuseColor.rgb = soiled(diffuseColor.rgb, clamp(soot, 0.0, 1.0));
        }
        bool body = (vFacade.x >= 0.0 || vPavement != 0.0) && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        float baseShade = baseGrime;
        if (body) {
          float rise = clamp((vWall.y + vPavement) / ${WALL_OCCLUSION.reach.toFixed(2)}, 0.0, 1.0);
          baseShade = max(baseShade, ${WALL_OCCLUSION.depth.toFixed(2)} * (1.0 - rise * rise * (3.0 - 2.0 * rise)));
        }
        diffuseColor.rgb *= 1.0 - baseShade;
        if (vFacade.x == ${SHOP_FASCIA.toFixed(1)} || vFacade.x == ${SHOP_FACE.toFixed(1)}) {
          vec4 art = shopArt(vFacade.y, vWall, wallDx, wallDy);
          if (vFacade.x == ${SHOP_FACE.toFixed(1)} && art.a < 0.01) {
            vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
            vec2 uv = vec2(vWall.x, ${ATLAS_ROWS.shopfront.toFixed(1)} + vWall.y) * scale;
            art = textureGrad(facadeAtlas, uv, wallDx * scale, wallDy * scale);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, art.rgb, art.a);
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
        normal = reliefNormal(normal, viewDx, viewDy, heightSlope, faceDirection);`,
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
      );
  };
  return material;
}
