import { AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import type { DriftBoostTier } from "@taxiworld/shared";
import { GROUND_LAYERS } from "../groundOcclusion.ts";
import type { CabPoseFx } from "./cabEffects.ts";

export interface GroundGlowState {
  boost: boolean;
  driftTier: DriftBoostTier;
  braking: boolean;
  reachAlong: number;
  reachAcross: number;
  active: boolean;
}

const HEIGHT_OFFSET = 0.05;
const BASE_LENGTH = 5.4;
const BASE_WIDTH = 3.4;
const FLASH_DECAY = 7.5;
const CALM_FLASH = 0.45;
const CALM_ALPHA = 0.65;
const MIN_ALPHA = 0.01;

const BOOST_COLOR = new Color("#28c8ff");
const DRIFT_TIER1_COLOR = new Color("#24e8ff");
const DRIFT_TIER2_COLOR = new Color("#ffae1a");
const BRAKE_COLOR = new Color("#ff2828");

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uShift;
varying vec2 vUv;

void main() {
  if (uAlpha <= 0.01) discard;
  vec2 centered = (vUv - 0.5) * 2.0;
  float edgeMask = (1.0 - smoothstep(0.68, 1.0, abs(centered.x))) * (1.0 - smoothstep(0.68, 1.0, abs(centered.y)));
  vec2 p = vec2((vUv.x - 0.5 - uShift) * 2.0, centered.y);
  float dist = length(vec2(p.x * 1.15, p.y * 1.05));
  float falloff = exp(-dist * dist * 3.1) * edgeMask;
  float core = exp(-dist * dist * 8.5) * edgeMask;
  float alpha = (falloff * 0.72 + core * 0.42) * uAlpha;
  if (alpha <= 0.01) discard;
  vec3 rgb = uColor * (1.2 + 0.85 * core);
  gl_FragColor = vec4(rgb, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class GroundGlow {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly sustainColor = new Color();
  private readonly flashColor = new Color();
  private readonly colorUniform = new Color();
  private flashStrength = 0;
  private flashShift = 0;
  private moodBoost = 1;

  constructor(private readonly reducedMotion: boolean) {
    const geometry = new PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: this.colorUniform },
        uAlpha: { value: 0 },
        uShift: { value: 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = GROUND_LAYERS.route + 1;
    this.mesh.visible = false;
  }

  setMoodBoost(scale: number): void {
    this.moodBoost = Math.max(0.5, scale);
  }

  get hasFlash(): boolean {
    return this.flashStrength > MIN_ALPHA;
  }

  flash(color: string, strength: number, shift = 0): void {
    const scaled = strength * (this.reducedMotion ? CALM_FLASH : 1);
    if (scaled < this.flashStrength * 0.4) return;
    this.flashColor.set(color);
    this.flashStrength = Math.min(1.4, Math.max(this.flashStrength, scaled));
    this.flashShift = shift;
  }

  update(pose: CabPoseFx, state: GroundGlowState, dt: number): void {
    if (dt > 0 && this.flashStrength > 0) {
      this.flashStrength *= Math.exp(-FLASH_DECAY * dt);
      if (this.flashStrength <= MIN_ALPHA) this.flashStrength = 0;
    }

    let sustainAlpha = 0;
    let sustainShift = 0;
    if (state.boost) {
      this.sustainColor.copy(BOOST_COLOR);
      sustainAlpha = 0.62;
      sustainShift = -0.35;
    } else if (state.driftTier === 2) {
      this.sustainColor.copy(DRIFT_TIER2_COLOR);
      sustainAlpha = 0.52;
      sustainShift = -0.22;
    } else if (state.driftTier === 1) {
      this.sustainColor.copy(DRIFT_TIER1_COLOR);
      sustainAlpha = 0.38;
      sustainShift = -0.22;
    } else if (state.braking) {
      this.sustainColor.copy(BRAKE_COLOR);
      sustainAlpha = 0.48;
      sustainShift = -0.42;
    }

    if (this.reducedMotion) sustainAlpha *= CALM_ALPHA;
    sustainAlpha *= this.moodBoost;

    const flashAlpha = Math.min(1, this.flashStrength);
    const totalAlpha = Math.min(1.35, sustainAlpha + flashAlpha * 0.85);
    if (!state.active || totalAlpha <= MIN_ALPHA) {
      this.mesh.visible = false;
      this.mesh.material.uniforms.uAlpha!.value = 0;
      return;
    }

    const mixWeight = flashAlpha / Math.max(0.001, sustainAlpha + flashAlpha);
    if (sustainAlpha <= MIN_ALPHA) {
      this.colorUniform.copy(this.flashColor);
    } else if (flashAlpha <= MIN_ALPHA) {
      this.colorUniform.copy(this.sustainColor);
    } else {
      this.colorUniform.copy(this.sustainColor).lerp(this.flashColor, mixWeight);
    }

    const shift =
      sustainAlpha <= MIN_ALPHA
        ? this.flashShift
        : flashAlpha <= MIN_ALPHA
          ? sustainShift
          : sustainShift + (this.flashShift - sustainShift) * mixWeight;

    this.mesh.material.uniforms.uAlpha!.value = totalAlpha;
    this.mesh.material.uniforms.uShift!.value = shift;
    this.mesh.position.set(pose.x, pose.z + HEIGHT_OFFSET, -pose.y);
    this.mesh.rotation.set(0, pose.heading, 0);
    this.mesh.scale.set(BASE_LENGTH * state.reachAlong, 1, BASE_WIDTH * state.reachAcross);
    this.mesh.visible = true;
  }

  expire(): void {
    this.flashStrength = 0;
    this.mesh.visible = false;
    this.mesh.material.uniforms.uAlpha!.value = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
