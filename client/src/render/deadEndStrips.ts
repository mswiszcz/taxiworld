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
import { blockadeSpan, type BlockadeProp, type Vec2 } from "@taxiworld/shared";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import { glowStrength, type Clock } from "./markerMaterials.ts";
import { DISPLAY_FONT } from "./markers.ts";

export const STRIP_CURTAIN_HEIGHT = 2.95;
export const STRIP_TILE_WIDTH = 7.0;
export const RIBBON_CURTAIN_HEIGHT = 1.9;
export const RIBBON_TILE_WIDTH = 4.0;
const GROUND_CORE_HALF = 0.55;
const GROUND_HALO_HALF = 1.65;
const GROUND_LIFT = 0.16;
const CURTAIN_LIFT = 0.04;
const SAMPLE_STEP = 2.0;
const POST_SIZE = 0.24;
const POST_HEIGHT = 2.55;
const STRIP_RENDER_ORDER = GROUND_LAYERS.route + 1;

const CORE_RGB: readonly [number, number, number] = [1.65, 0.36, 0.22];
const ZERO_RGB: readonly [number, number, number] = [0, 0, 0];

const COMMON = "#include <common>";
const BEGIN_VERTEX = "#include <begin_vertex>";
const UV_VERTEX = "#include <uv_vertex>";
const COLOR_FRAGMENT = "#include <color_fragment>";

type HeightAt = (x: number, y: number) => number;

function fallbackTexture(): Texture {
  const data = new Uint8Array([255, 64, 52, 200]);
  const texture = new DataTexture(data, 1, 1, RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

function drawChevronRail(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  stripeWidth: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = "#1b1b1f";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = "#ffc21a";
  for (let sx = -height; sx < width + height; sx += stripeWidth * 2) {
    ctx.beginPath();
    ctx.moveTo(x + sx, y + height);
    ctx.lineTo(x + sx + stripeWidth, y + height);
    ctx.lineTo(x + sx + stripeWidth + height, y);
    ctx.lineTo(x + sx + height, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function createStripTexture(): Texture {
  if (typeof document === "undefined") return fallbackTexture();
  const width = 1024;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return fallbackTexture();

  ctx.clearRect(0, 0, width, height);

  // Upper translucent holographic crimson fade-out (matching DestinationBeacon column glow).
  const topGrad = ctx.createLinearGradient(0, 0, 0, 74);
  topGrad.addColorStop(0, "rgba(255, 52, 46, 0.0)");
  topGrad.addColorStop(0.55, "rgba(255, 52, 46, 0.18)");
  topGrad.addColorStop(1, "rgba(255, 52, 46, 0.44)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, width, 74);

  // Subtle horizontal scanlines in the energy field.
  ctx.fillStyle = "rgba(255, 180, 120, 0.14)";
  for (let sy = 18; sy < 72; sy += 10) ctx.fillRect(0, sy, width, 2);

  // Arcade dark-ink banner strip matching DestinationBeacon's drawArcadeLabel palette.
  ctx.fillStyle = "rgba(27, 18, 52, 0.84)";
  ctx.fillRect(0, 74, width, 98);
  ctx.fillStyle = "#ff3b30";
  ctx.fillRect(0, 72, width, 6);
  ctx.fillRect(0, 168, width, 6);
  ctx.fillStyle = "#ffc21a";
  ctx.fillRect(0, 78, width, 3);
  ctx.fillRect(0, 165, width, 3);

  // Slanted caution slashes framing the arcade text.
  ctx.save();
  ctx.fillStyle = "rgba(255, 194, 26, 0.88)";
  for (const base of [42, 74, 106, width - 132, width - 100, width - 68]) {
    ctx.beginPath();
    ctx.moveTo(base, 152);
    ctx.lineTo(base + 18, 152);
    ctx.lineTo(base + 34, 94);
    ctx.lineTo(base + 16, 94);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `26px ${DISPLAY_FONT}`;
  ctx.fillStyle = "#ff6b5e";
  ctx.fillText("SITE CLOSED  •  DO NOT CROSS", width / 2, 101, width - 290);

  ctx.font = `56px ${DISPLAY_FONT}`;
  ctx.lineWidth = 10;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1b1b1f";
  ctx.strokeText("DEAD END", width / 2, 141, width - 290);
  ctx.fillStyle = "#ffc21a";
  ctx.fillText("DEAD END", width / 2, 141, width - 290);

  // Lower translucent crimson energy veil.
  const lowGrad = ctx.createLinearGradient(0, 174, 0, 218);
  lowGrad.addColorStop(0, "rgba(255, 52, 46, 0.5)");
  lowGrad.addColorStop(1, "rgba(255, 52, 46, 0.34)");
  ctx.fillStyle = lowGrad;
  ctx.fillRect(0, 174, width, 44);
  ctx.fillStyle = "rgba(255, 200, 140, 0.14)";
  for (let sy = 182; sy < 216; sy += 9) ctx.fillRect(0, sy, width, 2);

  // Foot hazard chevron fence rail (echoing DestinationBeacon FENCE_CELLS).
  drawChevronRail(ctx, 0, 218, width, 38, 32);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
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

  ctx.clearRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, "rgba(255, 52, 46, 0.0)");
  grad.addColorStop(0.45, "rgba(255, 52, 46, 0.24)");
  grad.addColorStop(1, "rgba(255, 52, 46, 0.52)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 96);

  ctx.fillStyle = "#ffc21a";
  ctx.fillRect(0, 92, width, 4);
  drawChevronRail(ctx, 0, 96, width, 32, 24);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createCurtainMaterial(
  map: Texture,
  clock: Clock,
  bloom: boolean,
  key: string,
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    map,
    color: new Color().setScalar(bloom ? 1.12 : 1.0),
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
        float stripWave = 0.88 + 0.16 * sin(markerTime * 3.4 - vDeadEndUv.x * 8.0 + vDeadEndUv.y * 4.0);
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
  height: number,
  tileWidth: number,
  groundAt: HeightAt,
): BufferGeometry | null {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 0.2) return null;
  const slices = Math.max(1, Math.ceil(length / SAMPLE_STEP));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const repeatU = Math.max(1, Math.round(length / tileWidth));

  for (let i = 0; i <= slices; i++) {
    const t = i / slices;
    const wx = a[0] + (b[0] - a[0]) * t;
    const wy = a[1] + (b[1] - a[1]) * t;
    const y0 = groundAt(wx, wy) + CURTAIN_LIFT;
    const u = t * repeatU;
    positions.push(wx, y0, -wy);
    uvs.push(u, 0);
    positions.push(wx, y0 + height, -wy);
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

function paintedPost(x: number, y: number, groundY: number): BufferGeometry {
  const box = new BoxGeometry(POST_SIZE, POST_HEIGHT, POST_SIZE).toNonIndexed();
  box.translate(x, groundY + POST_HEIGHT / 2, -y);
  const pos = box.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const capThreshold = groundY + POST_HEIGHT - 0.38;
  const bandThreshold = groundY + 0.55;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py >= capThreshold) {
      colors.set([1.0, 0.28, 0.2], i * 3);
    } else if (py <= bandThreshold) {
      colors.set([1.0, 0.76, 0.1], i * 3);
    } else {
      colors.set([0.14, 0.15, 0.2], i * 3);
    }
  }
  box.setAttribute("color", new BufferAttribute(colors, 3));
  for (const name of Object.keys(box.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "color") box.deleteAttribute(name);
  }
  return box;
}

function mergeAndDispose(parts: BufferGeometry[]): BufferGeometry | null {
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

export class DeadEndStrips {
  readonly root = new Group();
  private readonly clock: Clock = { value: 0 };
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];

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

    for (const blockade of blockades) {
      const [a, b] = blockadeSpan(blockade);
      const curtain = curtainSegmentGeometry(
        a,
        b,
        STRIP_CURTAIN_HEIGHT,
        STRIP_TILE_WIDTH,
        groundAt,
      );
      if (curtain) curtainParts.push(curtain);
      const glow = groundStripSegmentGeometry(a, b, groundAt);
      if (glow) groundParts.push(glow);
      postParts.push(
        paintedPost(a[0], a[1], groundAt(a[0], a[1])),
        paintedPost(b[0], b[1], groundAt(b[0], b[1])),
      );
    }

    for (const line of ribbons) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const ribbon = curtainSegmentGeometry(
          a,
          b,
          RIBBON_CURTAIN_HEIGHT,
          RIBBON_TILE_WIDTH,
          groundAt,
        );
        if (ribbon) ribbonParts.push(ribbon);
        const glow = groundStripSegmentGeometry(a, b, groundAt);
        if (glow) groundParts.push(glow);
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
      this.owned.push(curtainGeom, stripTex, curtainMat);
    }

    const ribbonGeom = mergeAndDispose(ribbonParts);
    if (ribbonGeom) {
      const ribbonTex = createRibbonTexture();
      const ribbonMat = createCurtainMaterial(ribbonTex, this.clock, bloom, "dead-end-ribbon");
      const mesh = new Mesh(ribbonGeom, ribbonMat);
      mesh.renderOrder = STRIP_RENDER_ORDER + 1;
      this.root.add(mesh);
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
  }

  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
    this.root.clear();
  }
}
