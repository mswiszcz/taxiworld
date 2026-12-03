import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { TextureLoad } from "./adView.ts";
import { loadKtx2 } from "./ktx2.ts";
import { WALL_OCCLUSION } from "./occlusion.ts";
import type { QualityProfile } from "./quality.ts";
import { ATLAS_ROW_COUNT, ATLAS_ROWS, SIGN_COLORS, WALL_SURFACE } from "./facades.ts";

const TILE = 128;
interface SurfaceTexture {
  channel: number;
  metres: number;
  strength: number;
  relief: number;
}
const SURFACE_TEXTURE: Record<Exclude<keyof typeof WALL_SURFACE, "plain">, SurfaceTexture> = {
  brick: { channel: 0, metres: 1.8, strength: 0.55, relief: -0.9 },
  stucco: { channel: 1, metres: 3.0, strength: 0.35, relief: 0.4 },
  stone: { channel: 2, metres: 3.0, strength: 0.45, relief: 0.8 },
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
const WEATHERING = { metres: 12, strength: 0.35, rise: 6, base: 0.5 };
const RELIEF_FADE = [10, 40] as const;
const DISTANT_CONTRAST = { fromMip: 1, perMip: 0.45, max: 2.2 };
const KIT_DIRECT_OCCLUSION = 0.6;
export const BAY_METRES = 4;
export const FLOOR_METRES = 3.5;
export const GROUND_FLOOR_METRES = 4.2;
export const GOTHIC_STOREY_METRES = 5.25;

type Draw = (context: CanvasRenderingContext2D) => void;

const FRAME = "#F7F5EE";
const GLASS = "#2E4A6E";
const GLASS_LIGHT = "#7FA8CF";
const SHADE = "rgba(40,30,20,0.28)";
const BAKED_TILES = ["sash", "arched", "shopfront"] as const;
type BakedTile = (typeof BAKED_TILES)[number];

const bakedTiles = new Map<BakedTile, ImageBitmap>();
let loadingTiles: Promise<void> | undefined;

async function decodeTile(name: BakedTile, tile: number): Promise<ImageBitmap> {
  const response = await fetch(`${import.meta.env.BASE_URL}textures/facade/${name}.png`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return createImageBitmap(await response.blob(), {
    resizeWidth: tile,
    resizeHeight: tile,
    resizeQuality: "high",
  });
}

export function loadFacadeTiles(tile: number): Promise<void> {
  loadingTiles ??= Promise.all(
    BAKED_TILES.map((name) =>
      decodeTile(name, tile).then(
        (image) => void bakedTiles.set(name, image),
        (error: unknown) =>
          console.warn(`Facade tile "${name}" failed to load; drawing a plain tile`, error),
      ),
    ),
  ).then(() => undefined);
  return loadingTiles;
}

function bakedTile(name: BakedTile): Draw {
  return (c) => {
    const image = bakedTiles.get(name);
    if (image) c.drawImage(image, 0, 0, TILE, TILE);
  };
}

function glass(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  c.fillStyle = GLASS;
  c.fillRect(x, y, w, h);
  c.fillStyle = GLASS_LIGHT;
  c.beginPath();
  c.moveTo(x + w * 0.15, y + h);
  c.lineTo(x + w * 0.55, y);
  c.lineTo(x + w * 0.8, y);
  c.lineTo(x + w * 0.4, y + h);
  c.closePath();
  c.fill();
}

function classicalWindow(c: CanvasRenderingContext2D): void {
  const x = 38;
  const w = 52;
  const top = 34;
  const bottom = 104;
  c.fillStyle = FRAME;
  c.fillRect(x - 8, top - 6, w + 16, bottom - top + 10);
  c.beginPath();
  c.moveTo(x - 14, top - 8);
  c.lineTo(x + w / 2, top - 24);
  c.lineTo(x + w + 14, top - 8);
  c.closePath();
  c.fill();
  glass(c, x, top, w, bottom - top);
  c.fillStyle = FRAME;
  c.fillRect(x, top + 22, w, 5);
  c.fillRect(x + w / 2 - 2, top, 4, bottom - top);
  c.fillRect(x - 12, bottom + 4, w + 24, 8);
  c.fillStyle = SHADE;
  c.fillRect(0, 0, TILE, 5);
}

function curtainWall(c: CanvasRenderingContext2D): void {
  const gradient = c.createLinearGradient(0, 0, TILE, TILE);
  gradient.addColorStop(0, "#9CCFF5");
  gradient.addColorStop(1, "#3F7FC0");
  c.fillStyle = gradient;
  c.fillRect(0, 0, TILE, TILE);
  c.fillStyle = "rgba(255,255,255,0.18)";
  c.beginPath();
  c.moveTo(10, TILE);
  c.lineTo(60, 0);
  c.lineTo(80, 0);
  c.lineTo(30, TILE);
  c.closePath();
  c.fill();
  c.clearRect(0, 0, 5, TILE);
  c.clearRect(TILE / 2 - 2, 0, 4, TILE);
  c.clearRect(0, TILE - 12, TILE, 12);
}

function gothicWindows(c: CanvasRenderingContext2D): void {
  c.fillStyle = "rgba(70,44,14,0.42)";
  c.fillRect(0, 0, 12, TILE);
  c.fillStyle = "rgba(255,240,205,0.5)";
  c.fillRect(12, 0, 6, TILE);
  c.fillStyle = "rgba(70,44,14,0.3)";
  c.fillRect(18, 0, 2, TILE);
  c.fillStyle = "#F2E2B8";
  c.fillRect(0, TILE - 7, TILE, 4);
  c.fillStyle = SHADE;
  c.fillRect(0, TILE - 3, TILE, 3);
  for (const x of [36, 80]) {
    const w = 18;
    c.fillStyle = "#F2E2B8";
    c.fillRect(x - 4, 26, w + 8, TILE - 34);
    c.beginPath();
    c.moveTo(x - 4, 28);
    c.lineTo(x + w / 2, 2);
    c.lineTo(x + w + 4, 28);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(80,52,18,0.55)";
    c.fillRect(x - 1, 28, w + 2, TILE - 38);
    c.fillStyle = "#2A3A52";
    c.fillRect(x, 30, w, TILE - 41);
    c.beginPath();
    c.moveTo(x, 32);
    c.lineTo(x + w / 2, 10);
    c.lineTo(x + w, 32);
    c.closePath();
    c.fill();
    c.fillStyle = "#F2E2B8";
    c.fillRect(x + w / 2 - 1, 18, 2, TILE - 30);
    c.fillRect(x, 66, w, 2);
  }
}

function awningStripes(c: CanvasRenderingContext2D): void {
  c.fillStyle = "#FFFFFF";
  for (let x = TILE / 8; x < TILE; x += TILE / 4) c.fillRect(x, 0, TILE / 8, TILE);
}

function officeBands(c: CanvasRenderingContext2D): void {
  c.fillStyle = "#4F86BB";
  c.fillRect(0, 24, TILE, 70);
  c.fillStyle = "#8FC0E8";
  c.fillRect(0, 24, TILE, 14);
  c.fillStyle = "#EEF2F4";
  for (let x = 0; x < TILE; x += 32) c.fillRect(x, 24, 4, 70);
  c.fillStyle = SHADE;
  c.fillRect(0, 94, TILE, 4);
}

const ROWS: Record<number, Draw> = {
  [ATLAS_ROWS.sash]: bakedTile("sash"),
  [ATLAS_ROWS.arched]: bakedTile("arched"),
  [ATLAS_ROWS.classical]: classicalWindow,
  [ATLAS_ROWS.glass]: curtainWall,
  [ATLAS_ROWS.gothic]: gothicWindows,
  [ATLAS_ROWS.shopfront]: bakedTile("shopfront"),
  [ATLAS_ROWS.awning]: awningStripes,
  [ATLAS_ROWS.office]: officeBands,
};

const SIGN_BAND = [0.81, 0.955] as const;

function signPalette(): string {
  return SIGN_COLORS.map((hex) => {
    const { r, g, b } = new Color(hex);
    return `vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})`;
  }).join(", ");
}

export function wallSpan(length: number): number {
  return Math.max(1, Math.round(length / BAY_METRES)) * BAY_METRES;
}

export function facadeAtlas(tile: number, anisotropy: number): Texture {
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
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const texture = await load(`${import.meta.env.BASE_URL}textures/facade/maps-${facadeTile}.ktx2`);
  texture.anisotropy = anisotropy;
  return texture;
}

function surfaceTable(field: Exclude<keyof SurfaceTexture, "channel">): string {
  const values = SURFACES.map((surface) => surface[field].toFixed(3));
  return `const float ${field}OfSurface[${SURFACES.length}] = float[](${values.join(", ")});`;
}

function channelMasks(): string {
  const masks = SURFACES.map(
    ({ channel }) => `vec4(${[0, 1, 2, 3].map((k) => (k === channel ? "1.0" : "0.0")).join(", ")})`,
  );
  return `const vec4 channelOfSurface[${SURFACES.length}] = vec4[](${masks.join(", ")});`;
}

export function facadeMaterial(
  atlas: Texture,
  maps: Texture,
  walls: Texture,
  roofs: Texture,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeAtlas = { value: atlas };
    shader.uniforms.facadeMaps = { value: maps };
    shader.uniforms.wallSurfaces = { value: walls };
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
        uniform sampler2D facadeMaps;
        uniform sampler2D wallSurfaces;
        uniform sampler2D roofSurfaces;
        uniform float surfaceAnisotropy;
        const vec3 signColors[${SIGN_COLORS.length}] = vec3[](${signPalette()});
        ${channelMasks()}
        ${surfaceTable("metres")}
        ${surfaceTable("strength")}
        ${surfaceTable("relief")}
        varying vec2 vFacade;
        varying vec2 vWall;
        varying float vPavement;
        varying float vWallSurface;
        varying float vUpright;
        float glassMask = 0.0;
        float surfaceHeight = 0.0;
        float reliefMask = 1.0;
        float baseGrime = 0.0;
        vec2 kitTilt = vec2(0.0);
        float kitOcclusion = 1.0;
        vec3 kitNormal(vec3 normal, vec3 dpdx, vec3 dpdy, float alongDx, float alongDy, vec2 tilt) {
          vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vec3 across = cross(up, normal);
          vec3 rise = up - normal * dot(normal, up);
          if (dot(across, across) < 1e-6 || dot(rise, rise) < 1e-6) return normal;
          across = normalize(across);
          float hand = dot(across, dpdx) * alongDx + dot(across, dpdy) * alongDy;
          vec3 tangent = hand < 0.0 ? -across : across;
          float lean = sqrt(max(1.0 - dot(tilt, tilt), 0.0));
          vec3 bent = tangent * tilt.x + normalize(rise) * tilt.y + normal * lean;
          return dot(bent, bent) < 1e-12 ? normal : normalize(bent);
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
          surfaceHeight = grain * reliefOfSurface[surface - 1];
          float tint = 1.0 + strengthOfSurface[surface - 1] * grain * 2.0;
          if (surface <= ${WALL_SURFACE.stone}) {
            float span = ${WEATHERING.metres.toFixed(1)};
            float grime = textureGrad(wallSurfaces, vWall / span, wallDx / span, wallDy / span).a - 0.5;
            float rise = vUpright * (1.0 - smoothstep(0.0, ${WEATHERING.rise.toFixed(1)}, vWall.y));
            tint *= 1.0 + ${WEATHERING.strength.toFixed(2)} * grime * mix(1.2, 2.0, rise);
            baseGrime = ${(WEATHERING.strength * WEATHERING.base).toFixed(3)} * rise;
          }
          diffuseColor.rgb *= tint;
        }
        if (vFacade.x >= 0.0) {
          bool shop = vFacade.y >= 0.0;
          bool ground = shop && vWall.y < ${GROUND_FLOOR_METRES.toFixed(2)};
          float row = floor((ground ? vFacade.y : vFacade.x) + 0.01);
          float lift = shop ? ${GROUND_FLOOR_METRES.toFixed(2)} : 0.0;
          float storey = abs(row - ${ATLAS_ROWS.gothic.toFixed(1)}) < 0.5 ? ${GOTHIC_STOREY_METRES.toFixed(2)} : ${FLOOR_METRES.toFixed(2)};
          vec2 cell = ground
            ? vec2(vWall.x / ${BAY_METRES.toFixed(2)}, vWall.y / ${GROUND_FLOOR_METRES.toFixed(2)})
            : vec2(vWall.x / ${BAY_METRES.toFixed(2)}, (vWall.y - lift) / storey);
          vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
          vec2 atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          vec2 atlasDx = dFdx(cell) * scale;
          vec2 atlasDy = dFdy(cell) * scale;
          vec4 texel = textureGrad(facadeAtlas, atlasUv, atlasDx, atlasDy);
          vec4 kit = textureGrad(facadeMaps, atlasUv, atlasDx, atlasDy);
          kitTilt = kit.rg * 2.0 - 1.0;
          kitOcclusion = kit.b;
          glassMask = smoothstep(0.06, 0.16, texel.b - texel.r) * texel.a;
          vec2 pane = fract(cell);
          float seed = dot(vColor.rgb, vec3(17.3, 31.7, 11.1)) + row * 7.0;
          float roll = fract(sin(dot(vec3(floor(cell), seed), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 curtain = roll < 0.07 ? vec3(0.95, 0.55, 0.45) : roll < 0.14 ? vec3(0.95, 0.85, 0.55) : vec3(0.55, 0.75, 0.6);
          float upper = ground ? 0.0 : 1.0;
          float drape = upper * step(roll, 0.2) * step(0.17, abs(pane.x - 0.5));
          float blind = upper * step(0.2, roll) * step(roll, 0.34) * step(0.68, pane.y);
          vec3 tinted = texel.rgb * (0.82 + 0.36 * fract(roll * 7.31));
          tinted = mix(tinted, curtain, drape * 0.8);
          tinted = mix(tinted, vec3(0.92, 0.88, 0.78), blind * 0.85);
          texel.rgb = mix(texel.rgb, tinted, glassMask);
          bool sign = ground && abs(row - ${ATLAS_ROWS.shopfront.toFixed(1)}) < 0.5;
          if (sign && pane.y > ${SIGN_BAND[0].toFixed(3)} && pane.y < ${SIGN_BAND[1].toFixed(3)}) {
            vec3 board = signColors[int(fract(vFacade.y + 0.01) * ${SIGN_COLORS.length.toFixed(1)})];
            float letters = step(0.3, roll) * step(0.22, pane.x) * step(pane.x, 0.78)
              * step(0.855, pane.y) * step(pane.y, 0.905);
            texel = vec4(mix(board, vec3(0.93, 0.9, 0.82), letters * 0.85), 1.0);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, texel.a);
          reliefMask = 1.0 - texel.a;
          baseGrime *= 1.0 - texel.a;
        }
        bool body = (vFacade.x >= 0.0 || vPavement != 0.0) && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        float baseShade = baseGrime;
        if (body) {
          float rise = clamp((vWall.y + vPavement) / ${WALL_OCCLUSION.reach.toFixed(2)}, 0.0, 1.0);
          baseShade = max(baseShade, ${WALL_OCCLUSION.depth.toFixed(2)} * (1.0 - rise * rise * (3.0 - 2.0 * rise)));
        }
        diffuseColor.rgb *= 1.0 - baseShade;`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float relief = 1.0 - smoothstep(${RELIEF_FADE[0].toFixed(1)}, ${RELIEF_FADE[1].toFixed(1)}, length(vViewPosition));
        vec2 heightSlope = vec2(dFdx(surfaceHeight), dFdy(surfaceHeight)) * relief * reliefMask;
        vec3 viewDx = dFdx(-vViewPosition);
        vec3 viewDy = dFdy(-vViewPosition);
        if (dot(kitTilt, kitTilt) > 1e-4) normal = kitNormal(normal, viewDx, viewDy, wallDx.x, wallDy.x, kitTilt);
        normal = reliefNormal(normal, viewDx, viewDy, heightSlope, faceDirection);`,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= kitOcclusion;
        reflectedLight.indirectSpecular *= kitOcclusion;
        reflectedLight.directDiffuse *= mix(1.0, kitOcclusion, ${KIT_DIRECT_OCCLUSION.toFixed(2)});`,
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
