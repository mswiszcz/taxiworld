export type TrailerPresetId = "arcade" | "golden" | "diorama" | "action" | "raw";
export type LetterboxMode = "none" | "2.0" | "2.39";

export interface TrailerPostConfig {
  enabled: boolean;
  preset: TrailerPresetId;
  exposure: number;
  contrast: number;
  vibrance: number;
  saturation: number;
  warmth: number;
  bloomIntensity: number;
  bloomThreshold: number;
  clarity: number;
  vignette: number;
  chromatic: number;
  tiltShift: number;
  focusCenter: number;
  focusWidth: number;
  grain: number;
  letterbox: LetterboxMode;
}

export const TRAILER_PRESET_LABELS: Readonly<Record<TrailerPresetId, string>> = {
  arcade: "Arcade Trailer",
  golden: "Golden Rush",
  diorama: "Toy Diorama",
  action: "Action Stunt",
  raw: "Clean Raw",
};

export const TRAILER_PRESET_IDS: readonly TrailerPresetId[] = [
  "arcade",
  "golden",
  "diorama",
  "action",
  "raw",
];

const PRESET_VALUES: Readonly<Record<TrailerPresetId, Omit<TrailerPostConfig, "preset">>> = {
  arcade: {
    enabled: true,
    exposure: 0.04,
    contrast: 1.1,
    vibrance: 0.24,
    saturation: 1.06,
    warmth: 0.16,
    bloomIntensity: 0.24,
    bloomThreshold: 0.78,
    clarity: 0.38,
    vignette: 0.18,
    chromatic: 0.18,
    tiltShift: 0,
    focusCenter: 0.48,
    focusWidth: 0.28,
    grain: 0.025,
    letterbox: "none",
  },
  golden: {
    enabled: true,
    exposure: 0.06,
    contrast: 1.15,
    vibrance: 0.28,
    saturation: 1.08,
    warmth: 0.3,
    bloomIntensity: 0.36,
    bloomThreshold: 0.72,
    clarity: 0.32,
    vignette: 0.26,
    chromatic: 0.24,
    tiltShift: 0.2,
    focusCenter: 0.48,
    focusWidth: 0.3,
    grain: 0.032,
    letterbox: "none",
  },
  diorama: {
    enabled: true,
    exposure: 0.08,
    contrast: 1.12,
    vibrance: 0.34,
    saturation: 1.1,
    warmth: 0.14,
    bloomIntensity: 0.22,
    bloomThreshold: 0.8,
    clarity: 0.44,
    vignette: 0.16,
    chromatic: 0.1,
    tiltShift: 0.68,
    focusCenter: 0.46,
    focusWidth: 0.24,
    grain: 0.02,
    letterbox: "none",
  },
  action: {
    enabled: true,
    exposure: 0.03,
    contrast: 1.18,
    vibrance: 0.22,
    saturation: 1.08,
    warmth: 0.18,
    bloomIntensity: 0.34,
    bloomThreshold: 0.74,
    clarity: 0.52,
    vignette: 0.3,
    chromatic: 0.42,
    tiltShift: 0.16,
    focusCenter: 0.48,
    focusWidth: 0.3,
    grain: 0.038,
    letterbox: "2.39",
  },
  raw: {
    enabled: false,
    exposure: 0,
    contrast: 1,
    vibrance: 0,
    saturation: 1,
    warmth: 0,
    bloomIntensity: 0,
    bloomThreshold: 0.85,
    clarity: 0,
    vignette: 0,
    chromatic: 0,
    tiltShift: 0,
    focusCenter: 0.5,
    focusWidth: 0.3,
    grain: 0,
    letterbox: "none",
  },
};

export function trailerPresetConfig(preset: TrailerPresetId): TrailerPostConfig {
  return { preset, ...PRESET_VALUES[preset] };
}

export interface CoverUvTransform {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
}

export function computeCoverUv(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
): CoverUvTransform {
  const sw = Math.max(1, srcWidth);
  const sh = Math.max(1, srcHeight);
  const dw = Math.max(1, dstWidth);
  const dh = Math.max(1, dstHeight);
  const srcAspect = sw / sh;
  const dstAspect = dw / dh;
  if (Math.abs(srcAspect - dstAspect) < 1e-4) {
    return { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };
  }
  if (srcAspect > dstAspect) {
    const scaleX = dstAspect / srcAspect;
    return { scaleX, scaleY: 1, offsetX: (1 - scaleX) * 0.5, offsetY: 0 };
  }
  const scaleY = srcAspect / dstAspect;
  return { scaleX: 1, scaleY, offsetX: 0, offsetY: (1 - scaleY) * 0.5 };
}

export function letterboxBarFraction(width: number, height: number, mode: LetterboxMode): number {
  if (mode === "none") return 0;
  const targetAspect = mode === "2.39" ? 2.39 : 2.0;
  const currentAspect = Math.max(1, width) / Math.max(1, height);
  if (currentAspect >= targetAspect) return 0;
  return Math.max(0, Math.min(0.35, (1 - currentAspect / targetAspect) * 0.5));
}

const FULLSCREEN_VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const BRIGHT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uUvScale;
uniform vec2 uUvOffset;
uniform float uThreshold;
out vec4 fragColor;

void main() {
  vec2 uv = vUv * uUvScale + uUvOffset;
  vec3 col = texture(uTex, uv).rgb;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float peak = max(max(col.r, col.g), col.b);
  float energy = mix(luma, peak, 0.45);
  float knee = 0.22;
  float soft = clamp((energy - uThreshold + knee) / (2.0 * knee), 0.0, 1.0);
  float weight = soft * soft * smoothstep(uThreshold - knee, uThreshold + 0.28, energy);
  fragColor = vec4(col * weight, 1.0);
}
`;

const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uUvScale;
uniform vec2 uUvOffset;
uniform vec2 uStep;
out vec4 fragColor;

void main() {
  vec2 uv = vUv * uUvScale + uUvOffset;
  vec2 d = uStep * uUvScale;
  vec3 sum = texture(uTex, uv).rgb * 0.227027;
  sum += (texture(uTex, clamp(uv + d * 1.0, 0.0, 1.0)).rgb +
          texture(uTex, clamp(uv - d * 1.0, 0.0, 1.0)).rgb) * 0.1945946;
  sum += (texture(uTex, clamp(uv + d * 2.0, 0.0, 1.0)).rgb +
          texture(uTex, clamp(uv - d * 2.0, 0.0, 1.0)).rgb) * 0.1216216;
  sum += (texture(uTex, clamp(uv + d * 3.0, 0.0, 1.0)).rgb +
          texture(uTex, clamp(uv - d * 3.0, 0.0, 1.0)).rgb) * 0.054054;
  sum += (texture(uTex, clamp(uv + d * 4.0, 0.0, 1.0)).rgb +
          texture(uTex, clamp(uv - d * 4.0, 0.0, 1.0)).rgb) * 0.016216;
  fragColor = vec4(sum, 1.0);
}
`;

const GRADE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSource;
uniform sampler2D uBloom;
uniform sampler2D uBlur;
uniform vec2 uUvScale;
uniform vec2 uUvOffset;
uniform vec2 uTexel;
uniform float uEnabled;
uniform float uExposure;
uniform float uContrast;
uniform float uVibrance;
uniform float uSaturation;
uniform float uWarmth;
uniform float uBloomIntensity;
uniform float uClarity;
uniform float uVignette;
uniform float uChromatic;
uniform float uTiltShift;
uniform float uFocusCenter;
uniform float uFocusWidth;
uniform float uGrain;
uniform float uTime;
uniform float uLetterbox;
out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  if (uLetterbox > 0.0001 && (vUv.y < uLetterbox || vUv.y > 1.0 - uLetterbox)) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 srcUv = vUv * uUvScale + uUvOffset;
  vec3 col = texture(uSource, srcUv).rgb;
  if (uEnabled < 0.5) {
    fragColor = vec4(col, 1.0);
    return;
  }

  vec2 centered = vUv - 0.5;
  float rad2 = dot(centered, centered);

  // Subtle edge chromatic aberration (clean center, energetic corners).
  if (uChromatic > 0.001) {
    vec2 caShift = centered * (rad2 * uChromatic * 0.0052) * uUvScale;
    col.r = texture(uSource, clamp(srcUv + caShift, 0.0, 1.0)).r;
    col.b = texture(uSource, clamp(srcUv - caShift, 0.0, 1.0)).b;
  }

  // Tilt-shift / miniature focus mask.
  float blurMask = 0.0;
  if (uTiltShift > 0.005) {
    float halfBand = max(0.06, uFocusWidth * 0.5);
    float distY = abs(vUv.y - uFocusCenter);
    float softDist = distY + abs(centered.x) * 0.12;
    blurMask = smoothstep(halfBand, halfBand + 0.26, softDist) * uTiltShift;
    vec3 blurred = texture(uBlur, vUv).rgb;
    col = mix(col, blurred, blurMask);
  }

  // Local clarity / unsharp mask in sharp focal region (clamped against dark-edge halos).
  if (uClarity > 0.005 && blurMask < 0.95) {
    vec2 dx = vec2(uTexel.x * uUvScale.x, 0.0);
    vec2 dy = vec2(0.0, uTexel.y * uUvScale.y);
    vec3 avg = 0.25 * (
      texture(uSource, clamp(srcUv + dx, 0.0, 1.0)).rgb +
      texture(uSource, clamp(srcUv - dx, 0.0, 1.0)).rgb +
      texture(uSource, clamp(srcUv + dy, 0.0, 1.0)).rgb +
      texture(uSource, clamp(srcUv - dy, 0.0, 1.0)).rgb
    );
    vec3 detail = clamp(col - avg, vec3(-0.16), vec3(0.16));
    col = clamp(col + detail * (uClarity * 0.85 * (1.0 - blurMask)), 0.0, 1.0);
  }

  // Soft highlight halation / arcade bloom.
  if (uBloomIntensity > 0.002) {
    vec3 bloom = texture(uBloom, vUv).rgb;
    col = col + bloom * (uBloomIntensity * (1.0 - col * 0.42));
  }

  // Exposure + gentle filmic S-curve contrast with subtle shadow detail lift.
  col *= exp2(uExposure);
  col = clamp(col, 0.0, 1.0);
  vec3 scurve = col * col * (3.0 - 2.0 * col);
  col = mix(col, scurve, clamp((uContrast - 1.0) * 1.05, -0.4, 0.5));
  col = clamp((col - 0.5) * mix(1.0, uContrast, 0.5) + 0.5, 0.0, 1.0);
  if (uContrast > 1.0) {
    float shadowLift = (uContrast - 1.0) * 0.08 * (1.0 - dot(col, vec3(0.2126, 0.7152, 0.0722)));
    col = clamp(col + shadowLift, 0.0, 1.0);
  }

  // Smart vibrance (lifts muted brick/foliage/sky without clipping bright taxi yellow).
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float maxC = max(max(col.r, col.g), col.b);
  float minC = min(min(col.r, col.g), col.b);
  float sat = maxC - minC;
  float vibAmount = uVibrance * (1.0 - clamp(sat * 1.15, 0.0, 1.0));
  col = mix(vec3(luma), col, max(0.0, uSaturation + vibAmount));
  col = clamp(col, 0.0, 1.0);

  // Warm sun highlights / subtle cool shadow split-tone.
  if (abs(uWarmth) > 0.001) {
    float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float shadowMask = (1.0 - l2) * (1.0 - l2);
    float hiMask = pow(clamp(l2, 0.0, 1.0), 1.5);
    vec3 coolTint = vec3(0.92, 0.96, 1.08);
    vec3 warmTint = vec3(1.12, 1.02, 0.88);
    if (uWarmth >= 0.0) {
      col *= mix(vec3(1.0), coolTint, shadowMask * uWarmth * 0.55);
      col *= mix(vec3(1.0), warmTint, hiMask * uWarmth * 0.72);
    } else {
      float cool = -uWarmth;
      col *= mix(vec3(1.0), warmTint, shadowMask * cool * 0.45);
      col *= mix(vec3(1.0), coolTint, hiMask * cool * 0.65);
    }
  }

  // Gentle balanced vignette (pulls focus to the action).
  if (uVignette > 0.001) {
    float vigDist = length(centered * vec2(1.12, 1.05)) * 1.4142;
    float vig = 1.0 - uVignette * smoothstep(0.46, 1.24, vigDist);
    col *= vig;
  }

  // Subtle anti-banding micro-grain (midtone-weighted for clean video compression).
  if (uGrain > 0.001) {
    float l3 = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float midWeight = 4.0 * l3 * (1.0 - l3);
    float n = hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 251.0) - 0.5;
    col += n * (uGrain * 0.32 * (0.35 + 0.65 * midWeight));
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  width: number;
  height: number;
}

interface GlState {
  gl: WebGL2RenderingContext;
  vao: WebGLVertexArrayObject;
  sourceTex: WebGLTexture;
  brightProg: WebGLProgram;
  blurProg: WebGLProgram;
  gradeProg: WebGLProgram;
  bloomA: FboTarget;
  bloomB: FboTarget;
  blurA: FboTarget;
  blurB: FboTarget;
  brightUniforms: Record<string, WebGLUniformLocation | null>;
  blurUniforms: Record<string, WebGLUniformLocation | null>;
  gradeUniforms: Record<string, WebGLUniformLocation | null>;
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | undefined {
  const shader = gl.createShader(type);
  if (!shader) return undefined;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return undefined;
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string,
): WebGLProgram | undefined {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return undefined;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return undefined;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return undefined;
  }
  return prog;
}

function createTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function createFbo(gl: WebGL2RenderingContext, width: number, height: number): FboTarget {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const tex = createTexture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, width: w, height: h };
}

function resizeFbo(
  gl: WebGL2RenderingContext,
  target: FboTarget,
  width: number,
  height: number,
): void {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  if (target.width === w && target.height === h) return;
  target.width = w;
  target.height = h;
  gl.bindTexture(gl.TEXTURE_2D, target.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
}

function uniformsOf(
  gl: WebGL2RenderingContext,
  prog: WebGLProgram,
  names: readonly string[],
): Record<string, WebGLUniformLocation | null> {
  const map: Record<string, WebGLUniformLocation | null> = {};
  for (const name of names) map[name] = gl.getUniformLocation(prog, name);
  return map;
}

function initWebGl2(canvas: HTMLCanvasElement): GlState | undefined {
  let gl: WebGL2RenderingContext | null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
  } catch {
    return undefined;
  }
  if (!gl) return undefined;
  const brightProg = linkProgram(gl, FULLSCREEN_VERT, BRIGHT_FRAG);
  const blurProg = linkProgram(gl, FULLSCREEN_VERT, BLUR_FRAG);
  const gradeProg = linkProgram(gl, FULLSCREEN_VERT, GRADE_FRAG);
  if (!brightProg || !blurProg || !gradeProg) {
    if (brightProg) gl.deleteProgram(brightProg);
    if (blurProg) gl.deleteProgram(blurProg);
    if (gradeProg) gl.deleteProgram(gradeProg);
    return undefined;
  }
  const vao = gl.createVertexArray();
  if (!vao) return undefined;
  const sourceTex = createTexture(gl);
  const halfW = Math.max(1, Math.floor(canvas.width / 2));
  const halfH = Math.max(1, Math.floor(canvas.height / 2));
  return {
    gl,
    vao,
    sourceTex,
    brightProg,
    blurProg,
    gradeProg,
    bloomA: createFbo(gl, halfW, halfH),
    bloomB: createFbo(gl, halfW, halfH),
    blurA: createFbo(gl, halfW, halfH),
    blurB: createFbo(gl, halfW, halfH),
    brightUniforms: uniformsOf(gl, brightProg, ["uTex", "uUvScale", "uUvOffset", "uThreshold"]),
    blurUniforms: uniformsOf(gl, blurProg, ["uTex", "uUvScale", "uUvOffset", "uStep"]),
    gradeUniforms: uniformsOf(gl, gradeProg, [
      "uSource",
      "uBloom",
      "uBlur",
      "uUvScale",
      "uUvOffset",
      "uTexel",
      "uEnabled",
      "uExposure",
      "uContrast",
      "uVibrance",
      "uSaturation",
      "uWarmth",
      "uBloomIntensity",
      "uClarity",
      "uVignette",
      "uChromatic",
      "uTiltShift",
      "uFocusCenter",
      "uFocusWidth",
      "uGrain",
      "uTime",
      "uLetterbox",
    ]),
  };
}

export class TrailerPostProcessor {
  readonly canvas: HTMLCanvasElement;
  private glState: GlState | undefined;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private disposed = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement("canvas");
    this.canvas.width = 2;
    this.canvas.height = 2;
    this.glState = initWebGl2(this.canvas);
    if (!this.glState) {
      this.ctx2d =
        typeof this.canvas.getContext === "function" ? this.canvas.getContext("2d") : null;
    }
  }

  get accelerated(): boolean {
    return this.glState !== undefined;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w;
    this.canvas.height = h;
    if (this.glState) {
      const halfW = Math.max(1, Math.floor(w / 2));
      const halfH = Math.max(1, Math.floor(h / 2));
      const { gl, bloomA, bloomB, blurA, blurB } = this.glState;
      resizeFbo(gl, bloomA, halfW, halfH);
      resizeFbo(gl, bloomB, halfW, halfH);
      resizeFbo(gl, blurA, halfW, halfH);
      resizeFbo(gl, blurB, halfW, halfH);
    }
  }

  process(
    source: HTMLCanvasElement,
    config: TrailerPostConfig,
    timeSeconds = 0,
    targetWidth = source.width,
    targetHeight = source.height,
  ): HTMLCanvasElement {
    if (this.disposed || source.width === 0 || source.height === 0) return this.canvas;
    const outW = Math.max(1, Math.round(targetWidth));
    const outH = Math.max(1, Math.round(targetHeight));
    this.setSize(outW, outH);

    if (this.glState) {
      this.renderWebGl(this.glState, source, config, timeSeconds, outW, outH);
    } else if (this.ctx2d) {
      this.render2dFallback(this.ctx2d, source, config, outW, outH);
    }
    return this.canvas;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.glState) {
      const { gl, vao, sourceTex, brightProg, blurProg, gradeProg, bloomA, bloomB, blurA, blurB } =
        this.glState;
      for (const target of [bloomA, bloomB, blurA, blurB]) {
        gl.deleteFramebuffer(target.fbo);
        gl.deleteTexture(target.tex);
      }
      gl.deleteTexture(sourceTex);
      gl.deleteProgram(brightProg);
      gl.deleteProgram(blurProg);
      gl.deleteProgram(gradeProg);
      gl.deleteVertexArray(vao);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      this.glState = undefined;
    }
    this.ctx2d = null;
  }

  private renderWebGl(
    state: GlState,
    source: HTMLCanvasElement,
    config: TrailerPostConfig,
    timeSeconds: number,
    outW: number,
    outH: number,
  ): void {
    const { gl, vao, sourceTex, brightProg, blurProg, gradeProg, bloomA, bloomB, blurA, blurB } =
      state;
    if (gl.isContextLost()) return;

    const uv = computeCoverUv(source.width, source.height, outW, outH);
    const letterbox = config.enabled ? letterboxBarFraction(outW, outH, config.letterbox) : 0;

    gl.bindVertexArray(vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    // Upload freshly rendered WebGL frame.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    // Pass 1: Highlight extract + 2-iteration separable soft bloom (half-res).
    if (config.enabled && config.bloomIntensity > 0.002) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomA.fbo);
      gl.viewport(0, 0, bloomA.width, bloomA.height);
      gl.useProgram(brightProg);
      gl.uniform1i(state.brightUniforms.uTex!, 0);
      gl.uniform2f(state.brightUniforms.uUvScale!, uv.scaleX, uv.scaleY);
      gl.uniform2f(state.brightUniforms.uUvOffset!, uv.offsetX, uv.offsetY);
      gl.uniform1f(state.brightUniforms.uThreshold!, config.bloomThreshold);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.runSeparableBlur(state, bloomA, bloomB, 1.35);
      this.runSeparableBlur(state, bloomA, bloomB, 2.5);
    }

    // Pass 2: Optional tilt-shift / miniature focus bokeh blur (half-res).
    if (config.enabled && config.tiltShift > 0.005) {
      const spread = 1.15 + config.tiltShift * 1.45;
      gl.bindFramebuffer(gl.FRAMEBUFFER, blurB.fbo);
      gl.viewport(0, 0, blurB.width, blurB.height);
      gl.useProgram(blurProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sourceTex);
      gl.uniform1i(state.blurUniforms.uTex!, 0);
      gl.uniform2f(state.blurUniforms.uUvScale!, uv.scaleX, uv.scaleY);
      gl.uniform2f(state.blurUniforms.uUvOffset!, uv.offsetX, uv.offsetY);
      gl.uniform2f(state.blurUniforms.uStep!, spread / blurB.width, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, blurA.fbo);
      gl.viewport(0, 0, blurA.width, blurA.height);
      gl.bindTexture(gl.TEXTURE_2D, blurB.tex);
      gl.uniform2f(state.blurUniforms.uUvScale!, 1, 1);
      gl.uniform2f(state.blurUniforms.uUvOffset!, 0, 0);
      gl.uniform2f(state.blurUniforms.uStep!, 0, spread / blurA.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.runSeparableBlur(state, blurA, blurB, spread * 1.5);
    }

    // Pass 3: Master trailer grade & composite.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    gl.useProgram(gradeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sourceTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomA.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, blurA.tex);

    const u = state.gradeUniforms;
    gl.uniform1i(u.uSource!, 0);
    gl.uniform1i(u.uBloom!, 1);
    gl.uniform1i(u.uBlur!, 2);
    gl.uniform2f(u.uUvScale!, uv.scaleX, uv.scaleY);
    gl.uniform2f(u.uUvOffset!, uv.offsetX, uv.offsetY);
    gl.uniform2f(u.uTexel!, 1 / outW, 1 / outH);
    gl.uniform1f(u.uEnabled!, config.enabled ? 1 : 0);
    gl.uniform1f(u.uExposure!, config.exposure);
    gl.uniform1f(u.uContrast!, config.contrast);
    gl.uniform1f(u.uVibrance!, config.vibrance);
    gl.uniform1f(u.uSaturation!, config.saturation);
    gl.uniform1f(u.uWarmth!, config.warmth);
    gl.uniform1f(u.uBloomIntensity!, config.bloomIntensity);
    gl.uniform1f(u.uClarity!, config.clarity);
    gl.uniform1f(u.uVignette!, config.vignette);
    gl.uniform1f(u.uChromatic!, config.chromatic);
    gl.uniform1f(u.uTiltShift!, config.tiltShift);
    gl.uniform1f(u.uFocusCenter!, config.focusCenter);
    gl.uniform1f(u.uFocusWidth!, config.focusWidth);
    gl.uniform1f(u.uGrain!, config.grain);
    gl.uniform1f(u.uTime!, timeSeconds);
    gl.uniform1f(u.uLetterbox!, letterbox);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private runSeparableBlur(
    state: GlState,
    io: FboTarget,
    scratch: FboTarget,
    radius: number,
  ): void {
    const { gl, blurProg, blurUniforms } = state;
    gl.useProgram(blurProg);
    gl.uniform1i(blurUniforms.uTex!, 0);
    gl.uniform2f(blurUniforms.uUvScale!, 1, 1);
    gl.uniform2f(blurUniforms.uUvOffset!, 0, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, scratch.fbo);
    gl.viewport(0, 0, scratch.width, scratch.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, io.tex);
    gl.uniform2f(blurUniforms.uStep!, radius / io.width, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, io.fbo);
    gl.viewport(0, 0, io.width, io.height);
    gl.bindTexture(gl.TEXTURE_2D, scratch.tex);
    gl.uniform2f(blurUniforms.uStep!, 0, radius / io.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private render2dFallback(
    ctx: CanvasRenderingContext2D,
    source: HTMLCanvasElement,
    config: TrailerPostConfig,
    outW: number,
    outH: number,
  ): void {
    const uv = computeCoverUv(source.width, source.height, outW, outH);
    const sx = uv.offsetX * source.width;
    const sy = uv.offsetY * source.height;
    const sw = uv.scaleX * source.width;
    const sh = uv.scaleY * source.height;

    ctx.save();
    if (config.enabled) {
      const bright = Math.pow(2, config.exposure);
      const sat = Math.max(0, config.saturation + config.vibrance * 0.5);
      ctx.filter = `brightness(${bright.toFixed(3)}) contrast(${config.contrast.toFixed(3)}) saturate(${sat.toFixed(3)})`;
    } else {
      ctx.filter = "none";
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, outW, outH);
    ctx.filter = "none";

    if (config.enabled && config.vignette > 0.01) {
      const grad = ctx.createRadialGradient(
        outW * 0.5,
        outH * 0.5,
        Math.min(outW, outH) * 0.25,
        outW * 0.5,
        outH * 0.5,
        Math.hypot(outW, outH) * 0.55,
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, config.vignette).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    }

    const bar = config.enabled ? letterboxBarFraction(outW, outH, config.letterbox) : 0;
    if (bar > 0.0001) {
      const px = Math.round(outH * bar);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, outW, px);
      ctx.fillRect(0, outH - px, outW, px);
    }
    ctx.restore();
  }
}
