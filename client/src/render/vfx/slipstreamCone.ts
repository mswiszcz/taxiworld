import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
} from "three";
import { SLIPSTREAM } from "@taxiworld/shared";
import type { CabPoseFx } from "./cabEffects.ts";

const CONE_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CONE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uIntensity;
uniform float uCharge;
uniform float uMotion;
uniform float uSheath;
varying vec2 vUv;

const vec3 CYAN = vec3(0.22, 0.74, 0.97);
const vec3 ICE = vec3(0.88, 0.96, 1.0);
const vec3 GOLD = vec3(0.99, 0.88, 0.28);

void main() {
  if (uIntensity <= 0.01) discard;

  float endFade = uSheath > 0.5
    ? smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.68, vUv.y)
    : smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.82, vUv.y);

  float flowDir = uSheath > 0.5 ? 1.0 : -1.0;
  float scroll = vUv.y * (uSheath > 0.5 ? 8.0 : 12.0) + flowDir * uTime * (12.0 + uCharge * 10.0) * uMotion;
  float angle = vUv.x * 6.2831853;

  float bands = 0.5 + 0.5 * sin(angle * 7.0 + scroll * 0.45);
  float streaks = 0.5 + 0.5 * sin(scroll + sin(angle * 4.0) * 1.4);
  float shimmer = pow(clamp(bands * 0.6 + streaks * 0.4, 0.0, 1.0), 1.35);

  vec3 base = mix(CYAN, ICE, clamp(shimmer * 0.7 + uCharge * 0.25, 0.0, 1.0));
  vec3 hot = mix(base, GOLD, smoothstep(0.72, 1.0, uCharge) * (0.45 + 0.55 * shimmer));

  float alpha = endFade * (0.16 + 0.52 * shimmer) * uIntensity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(hot * (1.05 + 0.35 * shimmer), clamp(alpha, 0.0, 0.85));
}
`;

const UP = new Vector3(0, 1, 0);

function makeMaterial(sheath: boolean): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: CONE_VERTEX,
    fragmentShader: CONE_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uCharge: { value: 0 },
      uMotion: { value: 1 },
      uSheath: { value: sheath ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    fog: false,
  });
}

/**
 * Renders the slipstream wind-tunnel cone between a leading cab and the player cab,
 * plus the forward aerodynamic Mach-sheath while Slingshot is active.
 */
export class SlipstreamCone {
  readonly group = new Group();
  private readonly coneGeom: CylinderGeometry;
  private readonly coneMat: ShaderMaterial;
  private readonly coneMesh: Mesh<CylinderGeometry, ShaderMaterial>;
  private readonly sheathGeom: CylinderGeometry;
  private readonly sheathMat: ShaderMaterial;
  private readonly sheathMesh: Mesh<CylinderGeometry, ShaderMaterial>;

  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private readonly dir = new Vector3();
  private readonly fwd = new Vector3();
  private elapsed = 0;

  constructor(private readonly reducedMotion = false) {
    // Tapered tunnel: 0.75 m radius at leader tail -> 1.25 m radius at trailing cab nose.
    this.coneGeom = new CylinderGeometry(1.25, 0.75, 1, 16, 1, true);
    this.coneMat = makeMaterial(false);
    this.coneMesh = new Mesh(this.coneGeom, this.coneMat);
    this.coneMesh.frustumCulled = false;
    this.coneMesh.renderOrder = 5;
    this.coneMesh.visible = false;

    // Forward-swept Mach cone hugging the slingshotting cab's nose & flanks.
    this.sheathGeom = new CylinderGeometry(0.18, 1.42, 3.8, 16, 1, true);
    this.sheathMat = makeMaterial(true);
    this.sheathMesh = new Mesh(this.sheathGeom, this.sheathMat);
    this.sheathMesh.frustumCulled = false;
    this.sheathMesh.renderOrder = 5;
    this.sheathMesh.visible = false;

    this.group.add(this.coneMesh, this.sheathMesh);
    this.group.visible = false;
  }

  update(
    pose: CabPoseFx,
    leader: CabPoseFx | undefined,
    charge: number,
    slingshotRemaining: number,
    dt: number,
  ): void {
    this.elapsed += dt;
    const motion = this.reducedMotion ? 0 : 1;
    this.coneMat.uniforms.uTime!.value = this.elapsed;
    this.coneMat.uniforms.uMotion!.value = motion;
    this.sheathMat.uniforms.uTime!.value = this.elapsed;
    this.sheathMat.uniforms.uMotion!.value = motion;

    let showCone = false;
    if (leader && charge > 0.01) {
      const lCos = Math.cos(leader.heading);
      const lSin = Math.sin(leader.heading);
      const pCos = Math.cos(pose.heading);
      const pSin = Math.sin(pose.heading);

      this.start.set(leader.x - lCos * 2.1, leader.z + 0.9, -(leader.y - lSin * 2.1));
      this.end.set(pose.x + pCos * 1.9, pose.z + 0.85, -(pose.y + pSin * 1.9));
      this.dir.subVectors(this.end, this.start);
      const len = this.dir.length();
      if (len > 0.5) {
        this.dir.divideScalar(len);
        this.coneMesh.position.lerpVectors(this.start, this.end, 0.5);
        this.coneMesh.quaternion.setFromUnitVectors(UP, this.dir);
        const radiusScale = 0.85 + 0.3 * Math.min(1, charge);
        this.coneMesh.scale.set(radiusScale, len, radiusScale);
        this.coneMat.uniforms.uCharge!.value = Math.min(1, Math.max(0, charge));
        this.coneMat.uniforms.uIntensity!.value = Math.min(1, 0.35 + charge * 0.65);
        showCone = true;
      }
    }
    this.coneMesh.visible = showCone;

    const activeShare = Math.min(1, Math.max(0, slingshotRemaining / SLIPSTREAM.slingshotSeconds));
    const showSheath = activeShare > 0.01;
    if (showSheath) {
      const cos = Math.cos(pose.heading);
      const sin = Math.sin(pose.heading);
      this.fwd.set(cos, 0, -sin).normalize();
      this.sheathMesh.position.set(pose.x + cos * 0.9, pose.z + 0.85, -(pose.y + sin * 0.9));
      this.sheathMesh.quaternion.setFromUnitVectors(UP, this.fwd);
      const s = 0.95 + 0.15 * activeShare;
      this.sheathMesh.scale.set(s, 1, s);
      this.sheathMat.uniforms.uCharge!.value = 0.85;
      this.sheathMat.uniforms.uIntensity!.value = Math.min(1, activeShare * 1.4);
    }
    this.sheathMesh.visible = showSheath;
    this.group.visible = showCone || showSheath;
  }

  expire(): void {
    this.coneMesh.visible = false;
    this.sheathMesh.visible = false;
    this.group.visible = false;
    this.coneMat.uniforms.uIntensity!.value = 0;
    this.sheathMat.uniforms.uIntensity!.value = 0;
  }

  dispose(): void {
    this.coneGeom.dispose();
    this.coneMat.dispose();
    this.sheathGeom.dispose();
    this.sheathMat.dispose();
  }
}
