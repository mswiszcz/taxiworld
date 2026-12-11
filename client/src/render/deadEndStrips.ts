import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  type Material,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  blockadeSpan,
  distanceToSegment,
  innerRect,
  segmentsCross,
  type BlockadeProp,
  type CityData,
  type Rect,
  type Vec2,
} from "@taxiworld/shared";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import { glowStrength, type Clock } from "./markerMaterials.ts";
import { DISPLAY_FONT } from "./markers.ts";

export const STRIP_BOTTOM_Y = 0.95;
export const STRIP_BAND_HEIGHT = 1.0;
export const STRIP_CURTAIN_HEIGHT = 2.2;
export const STRIP_TILE_WIDTH = 7.6;
export const STRIP_SCROLL_SPEED = 0.24;

export const RIBBON_BOTTOM_Y = STRIP_BOTTOM_Y;
export const RIBBON_BAND_HEIGHT = STRIP_BAND_HEIGHT;
export const RIBBON_TILE_WIDTH = 3.2;
export const RIBBON_SCROLL_SPEED = 0.57;

const PERIMETER_RECT_TOL = 1.5;
const PERIMETER_BFS_STEP = 2.0;
const PERIMETER_SLICE_STEP = 4.0;
const PERIMETER_CLUSTER_PAD = 35;
const PERIMETER_RECT_SNAP = 150;
const PERIMETER_BARRIER_PAD = 0.35;
const PERIMETER_MIN_FRAGMENT = 1.5;

const GROUND_CORE_HALF = 0.22;
const GROUND_HALO_HALF = 0.72;
const GROUND_LIFT = 0.16;
const CURTAIN_LIFT = 0.04;
const SAMPLE_STEP = 2.0;
const RIBBON_POST_STEP = 16.0;
const MIN_POST_GAP = 1.5;
const STRIP_RENDER_ORDER = GROUND_LAYERS.route + 1;

const CORE_RGB: readonly [number, number, number] = [0.58, 0.46, 0.04];
const ZERO_RGB: readonly [number, number, number] = [0, 0, 0];
const CHARCOAL_RGB: readonly [number, number, number] = [0.13, 0.14, 0.17];
const POLE_YELLOW_RGB: readonly [number, number, number] = [1.0, 0.82, 0.08];
const CAP_YELLOW_RGB: readonly [number, number, number] = [1.0, 0.88, 0.18];

const COMMON = "#include <common>";
const BEGIN_VERTEX = "#include <begin_vertex>";
const UV_VERTEX = "#include <uv_vertex>";
const COLOR_FRAGMENT = "#include <color_fragment>";

type HeightAt = (x: number, y: number) => number;

function fallbackTexture(): Texture {
  const data = new Uint8Array([255, 224, 38, 220]);
  const texture = new DataTexture(data, 1, 1, RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

function drawHoloTapeFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  feather: number,
  railHeight: number,
  backAlpha: number,
): { bandTop: number; bandBottom: number; innerTop: number; innerBottom: number } {
  const bandTop = feather;
  const bandBottom = height - feather;
  const innerTop = bandTop + railHeight;
  const innerBottom = bandBottom - railHeight;

  ctx.clearRect(0, 0, width, height);

  // Soft yellow holo-glow feather above and below the suspended tape.
  const topGrad = ctx.createLinearGradient(0, 0, 0, bandTop);
  topGrad.addColorStop(0, "rgba(255, 224, 38, 0.0)");
  topGrad.addColorStop(1, "rgba(255, 224, 38, 0.36)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, bandTop);

  const botGrad = ctx.createLinearGradient(0, bandBottom, 0, height);
  botGrad.addColorStop(0, "rgba(255, 224, 38, 0.36)");
  botGrad.addColorStop(1, "rgba(255, 224, 38, 0.0)");
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, bandBottom, width, feather);

  // Translucent dark-charcoal holo backing for punchy daylight legibility.
  ctx.fillStyle = `rgba(24, 21, 10, ${backAlpha})`;
  ctx.fillRect(0, bandTop, width, bandBottom - bandTop);

  // Luminous yellow laser border rails at top and bottom of the tape.
  const hotH = Math.max(2, Math.round(railHeight * 0.35));
  const hotOffset = Math.floor((railHeight - hotH) / 2);
  ctx.fillStyle = "#ffd000";
  ctx.fillRect(0, bandTop, width, railHeight);
  ctx.fillRect(0, innerBottom, width, railHeight);
  ctx.fillStyle = "#fff49a";
  ctx.fillRect(0, bandTop + hotOffset, width, hotH);
  ctx.fillRect(0, innerBottom + hotOffset, width, hotH);

  return { bandTop, bandBottom, innerTop, innerBottom };
}

function drawLeftChevron(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  centerY: number,
  spanX: number,
  halfH: number,
  thickness: number,
  outlineWidth: number,
): void {
  const rightX = tipX + spanX;
  const innerTipX = tipX + thickness;
  const innerRightX = rightX + thickness;

  ctx.beginPath();
  ctx.moveTo(tipX, centerY);
  ctx.lineTo(rightX, centerY - halfH);
  ctx.lineTo(innerRightX, centerY - halfH);
  ctx.lineTo(innerTipX, centerY);
  ctx.lineTo(innerRightX, centerY + halfH);
  ctx.lineTo(rightX, centerY + halfH);
  ctx.closePath();

  ctx.lineWidth = outlineWidth;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1b1b1f";
  ctx.stroke();
  ctx.fillStyle = "#ffe026";
  ctx.fill();

  // Crisp upper arm sheen matching comical arcade trim.
  ctx.beginPath();
  ctx.moveTo(tipX + 2, centerY);
  ctx.lineTo(rightX, centerY - halfH + 2);
  ctx.lineTo(rightX + thickness * 0.55, centerY - halfH + 2);
  ctx.lineTo(tipX + thickness * 0.55, centerY);
  ctx.closePath();
  ctx.fillStyle = "#fff59e";
  ctx.fill();
}

function drawLedScanlines(
  ctx: CanvasRenderingContext2D,
  width: number,
  top: number,
  bottom: number,
): void {
  ctx.fillStyle = "rgba(18, 15, 4, 0.22)";
  for (let y = top; y < bottom; y += 6) {
    ctx.fillRect(0, y, width, 2);
  }
  ctx.fillStyle = "rgba(18, 15, 4, 0.14)";
  for (let x = 0; x < width; x += 10) {
    ctx.fillRect(x, top, 2, bottom - top);
  }
  ctx.fillStyle = "rgba(255, 250, 190, 0.15)";
  for (let y = top + 3; y < bottom; y += 12) {
    ctx.fillRect(0, y, width, 1);
  }
}

function finalizeHoloTexture(canvas: HTMLCanvasElement): Texture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createStripTexture(): Texture {
  if (typeof document === "undefined") return fallbackTexture();
  const width = 1024;
  const height = 192;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return fallbackTexture();

  const { innerTop, innerBottom } = drawHoloTapeFrame(ctx, width, height, 24, 10, 0.54);
  const centerY = (innerTop + innerBottom) / 2 + 2;

  // Pack of 4 chunky left-pointing comic chevrons (<<<) on x = 24..216.
  for (let i = 0; i < 4; i++) {
    drawLeftChevron(ctx, 28 + i * 44, centerY - 2, 22, 42, 16, 7);
  }

  // Single bold comic-arcade cyberpunk warning line.
  const textX = 618;
  const textY = 98;
  const maxTextW = 740;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `74px ${DISPLAY_FONT}`;
  ctx.lineWidth = 11;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1b1b1f";
  ctx.strokeText("DEAD END!  DO NOT CROSS!", textX, textY, maxTextW);
  ctx.fillStyle = "#ffe026";
  ctx.fillText("DEAD END!  DO NOT CROSS!", textX, textY, maxTextW);

  ctx.save();
  ctx.beginPath();
  ctx.rect(226, innerTop, width - 236, (innerBottom - innerTop) * 0.44);
  ctx.clip();
  ctx.fillStyle = "#fff6a6";
  ctx.fillText("DEAD END!  DO NOT CROSS!", textX, textY, maxTextW);
  ctx.restore();

  drawLedScanlines(ctx, width, innerTop, innerBottom);
  return finalizeHoloTexture(canvas);
}

function createRibbonTexture(): Texture {
  if (typeof document === "undefined") return fallbackTexture();
  const width = 512;
  const height = 128;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return fallbackTexture();

  const { innerTop, innerBottom } = drawHoloTapeFrame(ctx, width, height, 16, 8, 0.5);
  const centerY = (innerTop + innerBottom) / 2;

  // Seamless repeating row of comic left-pointing chevrons across the open flank.
  const count = 8;
  const step = width / count;
  for (let i = 0; i < count; i++) {
    drawLeftChevron(ctx, 12 + i * step, centerY, 20, 28, 15, 6);
  }

  drawLedScanlines(ctx, width, innerTop, innerBottom);
  return finalizeHoloTexture(canvas);
}

function createCurtainMaterial(
  map: Texture,
  clock: Clock,
  bloom: boolean,
  key: string,
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    map,
    color: new Color().setScalar(bloom ? 1.24 : 1.04),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (
      !shader.vertexShader.includes(COMMON) ||
      !shader.vertexShader.includes(UV_VERTEX) ||
      !shader.fragmentShader.includes(COMMON) ||
      !shader.fragmentShader.includes(COLOR_FRAGMENT)
    ) {
      throw new Error(`MeshBasicMaterial no longer matches the anchors ${key} uses`);
    }
    shader.uniforms.markerTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace(COMMON, `${COMMON}\nvarying vec2 vDeadEndUv;`)
      .replace(UV_VERTEX, `${UV_VERTEX}\nvDeadEndUv = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(COMMON, `${COMMON}\nuniform float markerTime;\nvarying vec2 vDeadEndUv;`)
      .replace(
        COLOR_FRAGMENT,
        `${COLOR_FRAGMENT}
        float stripWave = 0.90 + 0.14 * sin(markerTime * 4.5 - vDeadEndUv.x * 6.0 + vDeadEndUv.y * 14.0);
        diffuseColor.rgb *= stripWave;`,
      );
  };
  return material;
}

function createGroundGlowMaterial(clock: Clock, bloom: boolean): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    color: new Color().setScalar(glowStrength(bloom)),
    vertexColors: true,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    fog: true,
  });
  material.forceSinglePass = true;
  material.customProgramCacheKey = () => "dead-end-ground-glow";
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    if (
      !shader.vertexShader.includes(COMMON) ||
      !shader.vertexShader.includes(BEGIN_VERTEX) ||
      !shader.fragmentShader.includes(COMMON) ||
      !shader.fragmentShader.includes(COLOR_FRAGMENT)
    ) {
      throw new Error("MeshBasicMaterial no longer matches the anchors dead-end-ground-glow uses");
    }
    shader.uniforms.markerTime = clock;
    shader.vertexShader = shader.vertexShader
      .replace(COMMON, `${COMMON}\nvarying float vStripPhase;`)
      .replace(
        BEGIN_VERTEX,
        `${BEGIN_VERTEX}\nvStripPhase = position.x * 0.22 + position.z * 0.22;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(COMMON, `${COMMON}\nuniform float markerTime;\nvarying float vStripPhase;`)
      .replace(
        COLOR_FRAGMENT,
        `${COLOR_FRAGMENT}\nfloat pulse = 0.84 + 0.22 * sin(markerTime * 4.2 + vStripPhase);\ndiffuseColor.rgb *= pulse;`,
      );
  };
  return material;
}

function curtainSegmentGeometry(
  a: Vec2,
  b: Vec2,
  bottomY: number,
  bandHeight: number,
  tileWidth: number,
  groundAt: HeightAt,
): BufferGeometry | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.2) return null;
  const slices = Math.max(1, Math.ceil(length / SAMPLE_STEP));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const repeatU = length / tileWidth;

  const yA = groundAt(a[0], a[1]);
  const yB = groundAt(b[0], b[1]);

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const wx = a[0] + (b[0] - a[0]) * t;
    const wy = a[1] + (b[1] - a[1]) * t;
    // Keep tape taut between stanchion endpoints over curb dips while clearing road crowns.
    const yBase = Math.max(yA + (yB - yA) * t, groundAt(wx, wy));
    const y0 = yBase + bottomY + CURTAIN_LIFT;
    const u = t * repeatU;
    positions.push(wx, y0, -wy);
    uvs.push(u, 0);
    positions.push(wx, y0 + bandHeight, -wy);
    uvs.push(u, 1);
  }
  for (let i = 0; i < slices; i++) {
    const v0 = i * 2;
    const v1 = v0 + 1;
    const v2 = v0 + 2;
    const v3 = v0 + 3;
    indices.push(v0, v2, v3, v0, v3, v1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices);
  return geometry;
}

function groundStripSegmentGeometry(a: Vec2, b: Vec2, groundAt: HeightAt): BufferGeometry | null {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length < 0.2) return null;
  // Normal perpendicular to span in 2D world coordinates.
  const nx = -dy / length;
  const ny = dx / length;
  const slices = Math.max(1, Math.ceil(length / SAMPLE_STEP));
  const bands: readonly [offset: number, rgb: readonly [number, number, number]][] = [
    [-GROUND_HALO_HALF, ZERO_RGB],
    [-GROUND_CORE_HALF, CORE_RGB],
    [GROUND_CORE_HALF, CORE_RGB],
    [GROUND_HALO_HALF, ZERO_RGB],
  ];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const cx = a[0] + dx * t;
    const cy = a[1] + dy * t;
    for (const [off, rgb] of bands) {
      const wx = cx + nx * off;
      const wy = cy + ny * off;
      const h = groundAt(wx, wy) + GROUND_LIFT;
      positions.push(wx, h, -wy);
      colors.push(rgb[0], rgb[1], rgb[2]);
    }
  }
  const cols = bands.length;
  for (let i = 0; i < slices; i++) {
    const r0 = i * cols;
    const r1 = r0 + cols;
    for (let c = 0; c < cols - 1; c++) {
      indices.push(r0 + c, r1 + c, r1 + c + 1, r0 + c, r1 + c + 1, r0 + c + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(indices);
  return geometry;
}

function coloredBox(
  width: number,
  height: number,
  depth: number,
  x: number,
  yBottom: number,
  z: number,
  rgb: readonly [number, number, number],
): BufferGeometry {
  const box = new BoxGeometry(width, height, depth).toNonIndexed();
  box.translate(x, yBottom + height / 2, z);
  const pos = box.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) colors.set(rgb, i * 3);
  box.setAttribute("color", new BufferAttribute(colors, 3));
  for (const name of Object.keys(box.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "color") box.deleteAttribute(name);
  }
  return box;
}

function paintedStanchion(
  x: number,
  y: number,
  groundY: number,
  bandBottom: number,
  bandTop: number,
): BufferGeometry {
  const z = -y;
  const housingBottom = bandBottom - 0.06;
  const housingTop = bandTop + 0.08;
  const parts = [
    // Foot base
    coloredBox(0.42, 0.14, 0.42, x, groundY, z, CHARCOAL_RGB),
    // Yellow stanchion pole
    coloredBox(0.14, housingTop - 0.14, 0.14, x, groundY + 0.14, z, POLE_YELLOW_RGB),
    // Mid collar
    coloredBox(0.18, 0.1, 0.18, x, groundY + 0.48, z, CHARCOAL_RGB),
    // Dark-charcoal holographic projector housing bracketing the floating tape
    coloredBox(0.26, housingTop - housingBottom, 0.26, x, groundY + housingBottom, z, CHARCOAL_RGB),
    // Bright yellow emitter cap
    coloredBox(0.28, 0.12, 0.28, x, groundY + housingTop, z, CAP_YELLOW_RGB),
  ];
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error("Failed to merge DeadEndStrips stanchion geometry");
  return merged;
}

function mergeAndDispose(parts: BufferGeometry[]): BufferGeometry | null {
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

function widenSpan([a, b]: [Vec2, Vec2], pad: number): [Vec2, Vec2] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return [a, b];
  const ux = (dx / len) * pad;
  const uy = (dy / len) * pad;
  return [
    [a[0] - ux, a[1] - uy],
    [b[0] + ux, b[1] + uy],
  ];
}

function isOnRect(p: Vec2, rect: Rect): boolean {
  return (
    Math.abs(p[0] - rect.minX) < PERIMETER_RECT_TOL ||
    Math.abs(p[0] - rect.maxX) < PERIMETER_RECT_TOL ||
    Math.abs(p[1] - rect.minY) < PERIMETER_RECT_TOL ||
    Math.abs(p[1] - rect.maxY) < PERIMETER_RECT_TOL
  );
}

interface PolyBox {
  ring: readonly Vec2[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface BarrierSeg {
  a: Vec2;
  b: Vec2;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface ClusterBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  seeds: Vec2[];
}

interface ClusterGrid {
  box: ClusterBox;
  cols: number;
  rows: number;
  blocked: Uint8Array;
  reached: Uint8Array;
}

function pointInRing(x: number, y: number, ring: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function boxFromPoints(pts: readonly Vec2[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function expandClusterBox(
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  rect: Rect,
): { minX: number; maxX: number; minY: number; maxY: number } {
  const snapX = Math.min(PERIMETER_RECT_SNAP, (rect.maxX - rect.minX) * 0.4);
  const snapY = Math.min(PERIMETER_RECT_SNAP, (rect.maxY - rect.minY) * 0.4);
  return {
    minX: minX - rect.minX < snapX ? rect.minX : Math.max(rect.minX, minX - PERIMETER_CLUSTER_PAD),
    maxX: rect.maxX - maxX < snapX ? rect.maxX : Math.min(rect.maxX, maxX + PERIMETER_CLUSTER_PAD),
    minY: minY - rect.minY < snapY ? rect.minY : Math.max(rect.minY, minY - PERIMETER_CLUSTER_PAD),
    maxY: rect.maxY - maxY < snapY ? rect.maxY : Math.min(rect.maxY, maxY + PERIMETER_CLUSTER_PAD),
  };
}

function polylineLength(line: readonly Vec2[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    total += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
  }
  return total;
}

export function visiblePerimeterLines(
  city: Pick<CityData, "bounds" | "perimeter" | "closureRibbons" | "roads"> &
    Partial<Pick<CityData, "buildings" | "areas">>,
  permanentBlockades: readonly BlockadeProp[],
): Vec2[][] {
  if (city.perimeter.length === 0) return [];
  const rect = innerRect(city.bounds);
  const pulled = permanentBlockades.filter((b) => !b.interior && !isOnRect(b.position, rect));
  const ribbons = city.closureRibbons ?? [];
  if (pulled.length === 0 && ribbons.length === 0) {
    return city.perimeter.map((line) => line.map((pt) => [pt[0], pt[1]] as Vec2));
  }

  const barriers: BarrierSeg[] = [];
  const addBarrier = (seg: [Vec2, Vec2]) => {
    const [a, b] = widenSpan(seg, PERIMETER_BARRIER_PAD);
    barriers.push({
      a,
      b,
      minX: Math.min(a[0], b[0]),
      minY: Math.min(a[1], b[1]),
      maxX: Math.max(a[0], b[0]),
      maxY: Math.max(a[1], b[1]),
    });
  };
  for (const blockade of permanentBlockades) {
    if (blockade.interior) continue;
    addBarrier(blockadeSpan(blockade));
  }
  for (const line of ribbons) {
    for (let i = 1; i < line.length; i++) {
      addBarrier([line[i - 1]!, line[i]!]);
    }
  }

  const polys: PolyBox[] = [];
  for (const bldg of city.buildings ?? []) {
    if (bldg.footprint.length >= 3)
      polys.push({ ring: bldg.footprint, ...boxFromPoints(bldg.footprint) });
  }
  for (const area of city.areas ?? []) {
    if (area.kind === "water" && area.polygon.length >= 3) {
      polys.push({ ring: area.polygon, ...boxFromPoints(area.polygon) });
    }
  }

  const attachedRibbon = new Set<number>();
  const clusters: ClusterBox[] = [];
  for (const blockade of pulled) {
    const [sa, sb] = blockadeSpan(blockade);
    let minX = Math.min(sa[0], sb[0]);
    let maxX = Math.max(sa[0], sb[0]);
    let minY = Math.min(sa[1], sb[1]);
    let maxY = Math.max(sa[1], sb[1]);
    ribbons.forEach((ribbon, idx) => {
      if (ribbon.length === 0) return;
      const r0 = ribbon[0]!;
      const r1 = ribbon.at(-1)!;
      const touchesSpan =
        Math.hypot(r0[0] - sa[0], r0[1] - sa[1]) <= 2.0 ||
        Math.hypot(r0[0] - sb[0], r0[1] - sb[1]) <= 2.0 ||
        Math.hypot(r1[0] - sa[0], r1[1] - sa[1]) <= 2.0 ||
        Math.hypot(r1[0] - sb[0], r1[1] - sb[1]) <= 2.0;
      if (!touchesSpan) return;
      attachedRibbon.add(idx);
      for (const p of ribbon) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1];
        if (p[1] > maxY) maxY = p[1];
      }
    });
    const expanded = expandClusterBox(minX, maxX, minY, maxY, rect);
    const nx = Math.cos(blockade.heading);
    const ny = Math.sin(blockade.heading);
    clusters.push({
      ...expanded,
      seeds: [
        [blockade.position[0] + nx * 2.5, blockade.position[1] + ny * 2.5],
        [blockade.position[0] + nx * 5.0, blockade.position[1] + ny * 5.0],
      ],
    });
  }
  ribbons.forEach((ribbon, idx) => {
    if (attachedRibbon.has(idx) || ribbon.length < 2) return;
    const box = boxFromPoints(ribbon);
    clusters.push({
      ...expandClusterBox(box.minX, box.maxX, box.minY, box.maxY, rect),
      seeds: [],
    });
  });

  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        const a = clusters[i]!;
        const b = clusters[j]!;
        if (a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY) {
          a.minX = Math.min(a.minX, b.minX);
          a.maxX = Math.max(a.maxX, b.maxX);
          a.minY = Math.min(a.minY, b.minY);
          a.maxY = Math.max(a.maxY, b.maxY);
          a.seeds.push(...b.seeds);
          clusters.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }

  const grids: ClusterGrid[] = clusters.map((box) => {
    const cols = Math.max(1, Math.ceil((box.maxX - box.minX) / PERIMETER_BFS_STEP));
    const rows = Math.max(1, Math.ceil((box.maxY - box.minY) / PERIMETER_BFS_STEP));
    const localPolys = polys.filter(
      (p) => p.maxX >= box.minX && p.minX <= box.maxX && p.maxY >= box.minY && p.minY <= box.maxY,
    );
    const localBarriers = barriers.filter(
      (b) =>
        b.maxX >= box.minX - PERIMETER_BFS_STEP &&
        b.minX <= box.maxX + PERIMETER_BFS_STEP &&
        b.maxY >= box.minY - PERIMETER_BFS_STEP &&
        b.minY <= box.maxY + PERIMETER_BFS_STEP,
    );

    const blocked = new Uint8Array(cols * rows);
    for (const p of localPolys) {
      const c0 = Math.max(0, Math.floor((p.minX - box.minX) / PERIMETER_BFS_STEP));
      const c1 = Math.min(cols - 1, Math.floor((p.maxX - box.minX) / PERIMETER_BFS_STEP));
      const r0 = Math.max(0, Math.floor((p.minY - box.minY) / PERIMETER_BFS_STEP));
      const r1 = Math.min(rows - 1, Math.floor((p.maxY - box.minY) / PERIMETER_BFS_STEP));
      for (let r = r0; r <= r1; r++) {
        const y = box.minY + (r + 0.5) * PERIMETER_BFS_STEP;
        for (let c = c0; c <= c1; c++) {
          const idx = r * cols + c;
          if (blocked[idx]) continue;
          const x = box.minX + (c + 0.5) * PERIMETER_BFS_STEP;
          if (pointInRing(x, y, p.ring)) blocked[idx] = 1;
        }
      }
    }

    const reached = new Uint8Array(cols * rows);
    const queue = new Int32Array(cols * rows);
    let qh = 0;
    let qt = 0;
    const pushCell = (c: number, r: number) => {
      if (c < 0 || c >= cols || r < 0 || r >= rows) return;
      const idx = r * cols + c;
      if (blocked[idx] || reached[idx]) return;
      reached[idx] = 1;
      queue[qt++] = idx;
    };

    if (box.minX > rect.minX + 1) for (let r = 0; r < rows; r++) pushCell(0, r);
    if (box.maxX < rect.maxX - 1) for (let r = 0; r < rows; r++) pushCell(cols - 1, r);
    if (box.minY > rect.minY + 1) for (let c = 0; c < cols; c++) pushCell(c, 0);
    if (box.maxY < rect.maxY - 1) for (let c = 0; c < cols; c++) pushCell(c, rows - 1);
    for (const [sx, sy] of box.seeds) {
      pushCell(
        Math.floor((sx - box.minX) / PERIMETER_BFS_STEP),
        Math.floor((sy - box.minY) / PERIMETER_BFS_STEP),
      );
    }

    const dirs: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (qh < qt) {
      const idx = queue[qh++]!;
      const c = idx % cols;
      const r = (idx - c) / cols;
      const x0 = box.minX + (c + 0.5) * PERIMETER_BFS_STEP;
      const y0 = box.minY + (r + 0.5) * PERIMETER_BFS_STEP;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nidx = nr * cols + nc;
        if (blocked[nidx] || reached[nidx]) continue;
        const x1 = box.minX + (nc + 0.5) * PERIMETER_BFS_STEP;
        const y1 = box.minY + (nr + 0.5) * PERIMETER_BFS_STEP;
        const segMinX = Math.min(x0, x1);
        const segMaxX = Math.max(x0, x1);
        const segMinY = Math.min(y0, y1);
        const segMaxY = Math.max(y0, y1);
        let hit = false;
        for (const b of localBarriers) {
          if (
            b.maxX < segMinX - 0.3 ||
            b.minX > segMaxX + 0.3 ||
            b.maxY < segMinY - 0.3 ||
            b.minY > segMaxY + 0.3
          ) {
            continue;
          }
          if (
            segmentsCross([x0, y0], [x1, y1], b.a, b.b) ||
            distanceToSegment(x1, y1, b.a, b.b) < 0.25 ||
            distanceToSegment((x0 + x1) * 0.5, (y0 + y1) * 0.5, b.a, b.b) < 0.25
          ) {
            hit = true;
            break;
          }
        }
        if (hit) continue;
        reached[nidx] = 1;
        queue[qt++] = nidx;
      }
    }
    return { box, cols, rows, blocked, reached };
  });

  const ribbonRectPts: Vec2[] = [];
  for (const ribbon of ribbons) {
    if (ribbon.length === 0) continue;
    for (const pt of [ribbon[0]!, ribbon.at(-1)!]) {
      if (isOnRect(pt, rect)) ribbonRectPts.push(pt);
    }
  }

  const classifyProbe = (px: number, py: number): "reached" | "blocked" | "sealed" => {
    for (const g of grids) {
      if (px < g.box.minX || px > g.box.maxX || py < g.box.minY || py > g.box.maxY) continue;
      const c = Math.max(
        0,
        Math.min(g.cols - 1, Math.floor((px - g.box.minX) / PERIMETER_BFS_STEP)),
      );
      const r = Math.max(
        0,
        Math.min(g.rows - 1, Math.floor((py - g.box.minY) / PERIMETER_BFS_STEP)),
      );
      const idx = r * g.cols + c;
      if (g.reached[idx]) return "reached";
      return g.blocked[idx] ? "blocked" : "sealed";
    }
    return "reached";
  };

  const classifySlice = (mid: Vec2, normal: Vec2): "reached" | "wall" | "sealed" => {
    const c1 = classifyProbe(mid[0] + normal[0] * 0.8, mid[1] + normal[1] * 0.8);
    const c2 = classifyProbe(mid[0] + normal[0] * 1.8, mid[1] + normal[1] * 1.8);
    if (c1 === "reached" || c2 === "reached") return "reached";
    if (c1 === "blocked" && c2 === "blocked") return "wall";
    return "sealed";
  };

  const touchesRibbonRectPt = (poly: readonly Vec2[]): boolean => {
    const a = poly[0]!;
    const b = poly.at(-1)!;
    return ribbonRectPts.some(
      (rp) =>
        Math.hypot(rp[0] - a[0], rp[1] - a[1]) <= 1.5 ||
        Math.hypot(rp[0] - b[0], rp[1] - b[1]) <= 1.5,
    );
  };

  const kept: Vec2[][] = [];
  for (const line of city.perimeter) {
    const lineKept: Vec2[][] = [];
    let current: Vec2[] | null = null;
    let hadSuppressed = false;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 0.2) {
        current = null;
        continue;
      }
      // perimeterLines runs CCW around the city rect, so left normal points inward.
      const normal: Vec2 = [-dy / len, dx / len];
      const lenSq = len * len;
      const splitTs = [0, 1];
      for (const rp of ribbonRectPts) {
        if (distanceToSegment(rp[0], rp[1], a, b) < PERIMETER_RECT_TOL) {
          const t = ((rp[0] - a[0]) * dx + (rp[1] - a[1]) * dy) / lenSq;
          if (t > 0.001 && t < 0.999) splitTs.push(t);
        }
      }
      splitTs.sort((u, v) => u - v);
      const uniqueTs: number[] = [splitTs[0]!];
      for (let tIdx = 1; tIdx < splitTs.length; tIdx++) {
        if (splitTs[tIdx]! - uniqueTs.at(-1)! > 1e-4) uniqueTs.push(splitTs[tIdx]!);
      }

      for (let s = 1; s < uniqueTs.length; s++) {
        const t0Seg = uniqueTs[s - 1]!;
        const t1Seg = uniqueTs[s]!;
        const p0: Vec2 = [a[0] + dx * t0Seg, a[1] + dy * t0Seg];
        const p1: Vec2 = [a[0] + dx * t1Seg, a[1] + dy * t1Seg];
        const segLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        if (segLen < 0.1) continue;
        const steps = Math.max(1, Math.ceil(segLen / PERIMETER_SLICE_STEP));
        const slices: { q0: Vec2; q1: Vec2; kind: "reached" | "wall" | "sealed" }[] = [];
        for (let k = 0; k < steps; k++) {
          const kt0 = k / steps;
          const kt1 = (k + 1) / steps;
          const q0: Vec2 = [p0[0] + (p1[0] - p0[0]) * kt0, p0[1] + (p1[1] - p0[1]) * kt0];
          const q1: Vec2 = [p0[0] + (p1[0] - p0[0]) * kt1, p0[1] + (p1[1] - p0[1]) * kt1];
          const mid: Vec2 = [(q0[0] + q1[0]) * 0.5, (q0[1] + q1[1]) * 0.5];
          slices.push({ q0, q1, kind: classifySlice(mid, normal) });
        }
        for (let k = 0; k < slices.length; k++) {
          const sl = slices[k]!;
          const keep =
            sl.kind === "reached" ||
            (sl.kind === "wall" &&
              (slices[k - 1]?.kind === "reached" || slices[k + 1]?.kind === "reached"));
          if (!keep) {
            hadSuppressed = true;
            current = null;
            continue;
          }
          const tail = current?.at(-1);
          if (current && tail && Math.hypot(tail[0] - sl.q0[0], tail[1] - sl.q0[1]) < 1e-4) {
            current.push(sl.q1);
          } else {
            current = [sl.q0, sl.q1];
            lineKept.push(current);
          }
        }
      }
    }
    for (const poly of lineKept) {
      if (
        hadSuppressed &&
        polylineLength(poly) < PERIMETER_MIN_FRAGMENT &&
        !touchesRibbonRectPt(poly)
      ) {
        continue;
      }
      kept.push(poly);
    }
  }
  return kept;
}

export class DeadEndStrips {
  readonly root = new Group();
  private readonly clock: Clock = { value: 0 };
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private stripTex: Texture | null = null;
  private ribbonTex: Texture | null = null;

  constructor(
    blockades: readonly BlockadeProp[],
    ribbons: readonly Vec2[][],
    groundAt: HeightAt,
    bloom = true,
  ) {
    if (blockades.length === 0 && ribbons.length === 0) return;

    const curtainParts: BufferGeometry[] = [];
    const ribbonParts: BufferGeometry[] = [];
    const groundParts: BufferGeometry[] = [];
    const postParts: BufferGeometry[] = [];
    const placedPosts: Vec2[] = [];

    const addStanchion = (x: number, y: number, bandBottom: number, bandTop: number): void => {
      if (placedPosts.some(([px, py]) => Math.hypot(px - x, py - y) < MIN_POST_GAP)) return;
      placedPosts.push([x, y]);
      postParts.push(paintedStanchion(x, y, groundAt(x, y), bandBottom, bandTop));
    };

    const stripTop = STRIP_BOTTOM_Y + STRIP_BAND_HEIGHT;
    for (const blockade of blockades) {
      const [a, b] = blockadeSpan(blockade);
      const curtain = curtainSegmentGeometry(
        a,
        b,
        STRIP_BOTTOM_Y,
        STRIP_BAND_HEIGHT,
        STRIP_TILE_WIDTH,
        groundAt,
      );
      if (curtain) curtainParts.push(curtain);
      const glow = groundStripSegmentGeometry(a, b, groundAt);
      if (glow) groundParts.push(glow);
      addStanchion(a[0], a[1], STRIP_BOTTOM_Y, stripTop);
      addStanchion(b[0], b[1], STRIP_BOTTOM_Y, stripTop);
    }

    const ribbonTop = RIBBON_BOTTOM_Y + RIBBON_BAND_HEIGHT;
    for (const line of ribbons) {
      if (line.length === 0) continue;
      addStanchion(line[0]![0], line[0]![1], RIBBON_BOTTOM_Y, ribbonTop);
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const ribbon = curtainSegmentGeometry(
          a,
          b,
          RIBBON_BOTTOM_Y,
          RIBBON_BAND_HEIGHT,
          RIBBON_TILE_WIDTH,
          groundAt,
        );
        if (ribbon) ribbonParts.push(ribbon);
        const glow = groundStripSegmentGeometry(a, b, groundAt);
        if (glow) groundParts.push(glow);

        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.round(segLen / RIBBON_POST_STEP));
        for (let k = 1; k <= steps; k++) {
          const t = k / steps;
          addStanchion(
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            RIBBON_BOTTOM_Y,
            ribbonTop,
          );
        }
      }
    }

    const groundGeom = mergeAndDispose(groundParts);
    if (groundGeom) {
      const groundMat = createGroundGlowMaterial(this.clock, bloom);
      const mesh = new Mesh(groundGeom, groundMat);
      mesh.renderOrder = STRIP_RENDER_ORDER;
      this.root.add(mesh);
      this.owned.push(groundGeom, groundMat);
    }

    const curtainGeom = mergeAndDispose(curtainParts);
    if (curtainGeom) {
      const stripTex = createStripTexture();
      const curtainMat = createCurtainMaterial(stripTex, this.clock, bloom, "dead-end-strip");
      const mesh = new Mesh(curtainGeom, curtainMat);
      mesh.renderOrder = STRIP_RENDER_ORDER + 1;
      this.root.add(mesh);
      this.stripTex = stripTex;
      this.owned.push(curtainGeom, stripTex, curtainMat);
    }

    const ribbonGeom = mergeAndDispose(ribbonParts);
    if (ribbonGeom) {
      const ribbonTex = createRibbonTexture();
      const ribbonMat = createCurtainMaterial(ribbonTex, this.clock, bloom, "dead-end-ribbon");
      const mesh = new Mesh(ribbonGeom, ribbonMat);
      mesh.renderOrder = STRIP_RENDER_ORDER + 1;
      this.root.add(mesh);
      this.ribbonTex = ribbonTex;
      this.owned.push(ribbonGeom, ribbonTex, ribbonMat);
    }

    const postGeom = mergeAndDispose(postParts);
    if (postGeom) {
      const postMat = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.15,
      });
      const mesh = new Mesh(postGeom, postMat);
      this.root.add(mesh);
      this.owned.push(postGeom, postMat);
    }
  }

  animate(time: number): void {
    this.clock.value = time;
    if (this.stripTex) {
      this.stripTex.offset.x = (((time * STRIP_SCROLL_SPEED) % 1) + 1) % 1;
    }
    if (this.ribbonTex) {
      this.ribbonTex.offset.x = (((time * RIBBON_SCROLL_SPEED) % 1) + 1) % 1;
    }
  }

  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
    this.stripTex = null;
    this.ribbonTex = null;
    this.root.clear();
  }
}
