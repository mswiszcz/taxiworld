import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { drapeLine } from "./cityGeometry.ts";
import { miterNormal } from "./cityMath.ts";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import type { QualityProfile } from "./quality.ts";

export const ROUTE_WIDTH = 3.2;
export const ROUTE_LIFT = 0.22;
const ROUTE_FADE: readonly [number, number] = [110, 150];
const CHEVRON_SPACING = 4.5;
const CHEVRON_SPEED = 1.4;
const CHEVRON_LENGTH = 0.3;
const CHEVRON_OUTLINE = 0.045;
const CHEVRON_REACH = 0.96;
const GLOW_ALPHA = 0.14;
const CORE_WHITE = 0.1;
const CORE_GAIN = 1.32;
const DECK_REACH = 1.5;
const ROUTE_STEP: Record<QualityProfile["name"], number> = { desktop: 2, phone: 3, low: 4 };
const ROUTE = new Color("#ffc21a");
const OUTLINE = new Color("#1B1B1F");

export type GroundAt = (x: number, y: number, fromZ: number) => number;

function walkDeck(
  line: readonly Vec2[],
  groundAt: GroundAt,
  startZ: number,
  visit: (point: Vec2, index: number, along: number, height: number) => void,
): void {
  let along = 0;
  let height = startZ;
  line.forEach((point, i) => {
    if (i > 0) along += Math.hypot(point[0] - line[i - 1]![0], point[1] - line[i - 1]![1]);
    height = i === 0 ? startZ : groundAt(point[0], point[1], height + DECK_REACH);
    visit(point, i, along, height);
  });
}

export function routeRibbonGeometry(
  points: readonly Vec2[],
  groundAt: GroundAt,
  startZ: number,
  step: number,
): BufferGeometry | undefined {
  const line = drapeLine(points, step);
  if (line.length < 2) return undefined;
  const half = ROUTE_WIDTH / 2;
  const positions = new Float32Array(line.length * 6);
  const route = new Float32Array(line.length * 4);
  const indices: number[] = [];
  walkDeck(line, groundAt, startZ, ([x, y], i, along, height) => {
    const [nx, ny, scale] = miterNormal(line, i);
    const ox = nx * half * scale;
    const oy = ny * half * scale;
    const z = height + ROUTE_LIFT;
    positions.set([x + ox, z, -(y + oy), x - ox, z, -(y - oy)], i * 6);
    route.set([along, 1, along, -1], i * 4);
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("route", new BufferAttribute(route, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

const vertexShader = /* glsl */ `
  attribute vec2 route;
  varying vec2 vRoute;
  void main() {
    vRoute = route;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 color;
  uniform vec3 outline;
  uniform float time;
  uniform float cab;
  uniform float motion;
  uniform float opacity;
  varying vec2 vRoute;
  void main() {
    float across = abs(vRoute.y);
    float ahead = vRoute.x - cab;
    float fade = 1.0 - smoothstep(${ROUTE_FADE[0].toFixed(1)}, ${ROUTE_FADE[1].toFixed(1)}, abs(ahead));
    float travel = vRoute.x / ${CHEVRON_SPACING.toFixed(1)} - time * ${CHEVRON_SPEED.toFixed(1)} * motion + across * 0.6;
    float phase = fract(travel);
    float soft = max(fwidth(travel), 0.002);
    float softAcross = max(fwidth(across), 0.002);
    float rim = ${CHEVRON_OUTLINE.toFixed(3)};
    float outer = smoothstep(0.0, soft, phase) * (1.0 - smoothstep(${CHEVRON_LENGTH.toFixed(2)} + 2.0 * rim - soft, ${CHEVRON_LENGTH.toFixed(2)} + 2.0 * rim, phase));
    outer *= 1.0 - smoothstep(${CHEVRON_REACH.toFixed(2)} - softAcross, ${CHEVRON_REACH.toFixed(2)}, across);
    float inner = smoothstep(rim, rim + soft, phase) * (1.0 - smoothstep(${CHEVRON_LENGTH.toFixed(2)} + rim - soft, ${CHEVRON_LENGTH.toFixed(2)} + rim, phase));
    inner *= 1.0 - smoothstep(${CHEVRON_REACH.toFixed(2)} - rim * 2.8 - softAcross, ${CHEVRON_REACH.toFixed(2)} - rim * 2.8, across);
    float glow = (1.0 - across * across) * ${GLOW_ALPHA.toFixed(2)};
    vec3 core = mix(color, vec3(1.0), ${CORE_WHITE.toFixed(2)}) * ${CORE_GAIN.toFixed(2)};
    vec3 rgb = mix(mix(color, outline, outer), core, inner);
    float alpha = max(outer * 0.97, glow) * fade * opacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(rgb, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RouteRibbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly step: number;
  private hasGeometry = false;

  constructor(
    quality: QualityProfile["name"],
    private readonly groundAt: GroundAt,
    reducedMotion: boolean,
  ) {
    this.step = ROUTE_STEP[quality];
    const material = new ShaderMaterial({
      uniforms: {
        color: { value: ROUTE.clone() },
        outline: { value: OUTLINE },
        time: { value: 0 },
        cab: { value: 0 },
        motion: { value: reducedMotion ? 0 : 1 },
        opacity: { value: 1 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(new BufferGeometry(), material);
    this.mesh.renderOrder = GROUND_LAYERS.route;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  setRoute(points: readonly Vec2[] | undefined, startZ: number): void {
    this.mesh.geometry.dispose();
    const geometry = points && routeRibbonGeometry(points, this.groundAt, startZ, this.step);
    this.mesh.geometry = geometry ?? new BufferGeometry();
    this.hasGeometry = geometry !== undefined;
    this.mesh.visible =
      this.hasGeometry && (this.mesh.material.uniforms.opacity!.value as number) > 0.01;
  }

  update(time: number, along: number, opacity = 1): void {
    const clamped = Math.min(1, Math.max(0, opacity));
    const { uniforms } = this.mesh.material;
    uniforms.time!.value = time;
    uniforms.cab!.value = along;
    uniforms.opacity!.value = clamped;
    this.mesh.visible = this.hasGeometry && clamped > 0.01;
  }

  hide(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
