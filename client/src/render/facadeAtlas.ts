import {
  CanvasTexture,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
} from "three";
import { WALL_OCCLUSION } from "./occlusion.ts";
import { ATLAS_ROW_COUNT, ATLAS_ROWS } from "./facades.ts";

const TILE = 128;
export const BAY_METRES = 4;
export const FLOOR_METRES = 3.5;
export const GROUND_FLOOR_METRES = 4.2;

type Draw = (context: CanvasRenderingContext2D) => void;

const FRAME = "#F7F5EE";
const GLASS = "#2E4A6E";
const GLASS_LIGHT = "#7FA8CF";
const SHADE = "rgba(40,30,20,0.28)";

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

function sashWindow(c: CanvasRenderingContext2D, arched: boolean): void {
  const x = 36;
  const w = 56;
  const top = 26;
  const bottom = 104;
  c.fillStyle = SHADE;
  c.fillRect(x - 6, top - 10, w + 12, 6);
  c.fillStyle = FRAME;
  c.fillRect(x - 6, top - 4, w + 12, bottom - top + 8);
  if (arched) {
    c.beginPath();
    c.arc(x + w / 2, top - 2, w / 2 + 6, Math.PI, 0);
    c.fill();
  }
  glass(c, x, top, w, bottom - top);
  if (arched) {
    c.fillStyle = GLASS;
    c.beginPath();
    c.arc(x + w / 2, top, w / 2, Math.PI, 0);
    c.fill();
  }
  c.fillStyle = FRAME;
  c.fillRect(x, (top + bottom) / 2 - 3, w, 6);
  c.fillRect(x + w / 2 - 2, top, 4, bottom - top);
  c.fillRect(x - 10, bottom + 2, w + 20, 8);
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
  c.fillStyle = SHADE;
  c.fillRect(0, 0, 8, TILE);
  c.fillRect(0, 10, TILE, 5);
  for (const x of [30, 74]) {
    const w = 24;
    c.fillStyle = "#F4E6C2";
    c.fillRect(x - 4, 36, w + 8, 82);
    c.beginPath();
    c.moveTo(x - 4, 38);
    c.lineTo(x + w / 2, 14);
    c.lineTo(x + w + 4, 38);
    c.closePath();
    c.fill();
    c.fillStyle = "#33445E";
    c.fillRect(x, 40, w, 74);
    c.beginPath();
    c.moveTo(x, 42);
    c.lineTo(x + w / 2, 22);
    c.lineTo(x + w, 42);
    c.closePath();
    c.fill();
    c.fillStyle = "#F4E6C2";
    c.fillRect(x + w / 2 - 1.5, 30, 3, 84);
    c.fillRect(x, 74, w, 3);
  }
}

function shopfront(c: CanvasRenderingContext2D): void {
  c.fillStyle = "#2A2F3A";
  c.fillRect(8, 24, TILE - 16, 104);
  c.fillStyle = "#BFE6FF";
  c.fillRect(14, 32, 64, 90);
  c.fillStyle = "#EAF7FF";
  c.beginPath();
  c.moveTo(20, 122);
  c.lineTo(50, 32);
  c.lineTo(64, 32);
  c.lineTo(34, 122);
  c.closePath();
  c.fill();
  c.fillStyle = "#6B4426";
  c.fillRect(86, 40, 30, 88);
  c.fillStyle = "#E8B84A";
  c.fillRect(108, 84, 4, 6);
  c.fillStyle = SHADE;
  c.fillRect(0, 0, TILE, 20);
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
  [ATLAS_ROWS.sash]: (c) => sashWindow(c, false),
  [ATLAS_ROWS.arched]: (c) => sashWindow(c, true),
  [ATLAS_ROWS.classical]: classicalWindow,
  [ATLAS_ROWS.glass]: curtainWall,
  [ATLAS_ROWS.gothic]: gothicWindows,
  [ATLAS_ROWS.shopfront]: shopfront,
  [ATLAS_ROWS.awning]: awningStripes,
  [ATLAS_ROWS.office]: officeBands,
};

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

export function facadeMaterial(atlas: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    flatShading: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facadeAtlas = { value: atlas };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 facade;\nvarying vec2 vFacade;\nvarying vec2 vWall;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFacade = facade;\nvWall = uv;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D facadeAtlas;
        varying vec2 vFacade;
        varying vec2 vWall;
        float glassMask = 0.0;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (vFacade.x >= 0.0) {
          bool shop = vFacade.y >= 0.0;
          bool ground = shop && vWall.y < ${GROUND_FLOOR_METRES.toFixed(2)};
          float row = ground ? vFacade.y : vFacade.x;
          float lift = shop ? ${GROUND_FLOOR_METRES.toFixed(2)} : 0.0;
          vec2 cell = ground
            ? vec2(vWall.x / ${BAY_METRES.toFixed(2)}, vWall.y / ${GROUND_FLOOR_METRES.toFixed(2)})
            : vec2(vWall.x / ${BAY_METRES.toFixed(2)}, (vWall.y - lift) / ${FLOOR_METRES.toFixed(2)});
          vec2 scale = vec2(1.0, 1.0 / ${ATLAS_ROW_COUNT.toFixed(1)});
          vec2 atlasUv = vec2(fract(cell.x), (row + fract(cell.y)) * scale.y);
          vec4 texel = textureGrad(facadeAtlas, atlasUv, dFdx(cell) * scale, dFdy(cell) * scale);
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
          diffuseColor.rgb = mix(diffuseColor.rgb, texel.rgb, texel.a);
        }
        bool body = vFacade.x >= 0.0 && abs(vFacade.x - ${ATLAS_ROWS.awning.toFixed(1)}) > 0.5;
        if (body) {
          float rise = clamp(vWall.y / ${WALL_OCCLUSION.reach.toFixed(2)}, 0.0, 1.0);
          diffuseColor.rgb *= 1.0 - ${WALL_OCCLUSION.depth.toFixed(2)} * (1.0 - rise * rise * (3.0 - 2.0 * rise));
        }`,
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
