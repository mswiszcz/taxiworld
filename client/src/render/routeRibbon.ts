import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial } from "three";
import type { Vec2 } from "@taxiworld/shared";
import { drapeLine } from "./cityGeometry.ts";
import { miterNormal } from "./cityMath.ts";
import { GROUND_LAYERS } from "./groundOcclusion.ts";
import type { QualityProfile } from "./quality.ts";

export const ROUTE_WIDTH = 3.2;
export const ROUTE_LIFT = 0.22;
export const ROUTE_FADE: readonly [number, number] = [110, 150];
const CHEVRON_SPACING = 4.5;
const CHEVRON_SPEED = 1.4;
const DECK_REACH = 1.5;
const ROUTE_STEP: Record<QualityProfile["name"], number> = { desktop: 2, phone: 3, low: 4 };
const HUNTING = new Color("#ffc21a");
const CARRYING = new Color("#3be37a");

export type GroundAt = (x: number, y: number, fromZ: number) => number;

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
  let along = 0;
  let previous = startZ;
  line.forEach(([x, y], i) => {
    if (i > 0) along += Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1]);
    previous = groundAt(x, y, previous + DECK_REACH);
    const [nx, ny, scale] = miterNormal(line, i);
    const ox = nx * half * scale;
    const oy = ny * half * scale;
    const z = previous + ROUTE_LIFT;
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
  uniform float time;
  uniform float cab;
  uniform float motion;
  varying vec2 vRoute;
  void main() {
    float across = abs(vRoute.y);
    float ahead = vRoute.x - cab;
    float fade = 1.0 - smoothstep(${ROUTE_FADE[0].toFixed(1)}, ${ROUTE_FADE[1].toFixed(1)}, abs(ahead));
    float phase = fract(vRoute.x / ${CHEVRON_SPACING.toFixed(1)} - time * ${CHEVRON_SPEED.toFixed(1)} * motion + across * 0.6);
    float chevron = smoothstep(0.0, 0.07, phase) * (1.0 - smoothstep(0.3, 0.38, phase));
    chevron *= 1.0 - smoothstep(0.72, 0.92, across);
    float glow = (1.0 - across * across) * 0.3;
    float alpha = max(chevron * 0.95, glow) * fade;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(color * (0.7 + chevron * 0.8), alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RouteRibbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly step: number;

  constructor(
    quality: QualityProfile["name"],
    private readonly groundAt: GroundAt,
    reducedMotion: boolean,
  ) {
    this.step = ROUTE_STEP[quality];
    const material = new ShaderMaterial({
      uniforms: {
        color: { value: HUNTING.clone() },
        time: { value: 0 },
        cab: { value: 0 },
        motion: { value: reducedMotion ? 0 : 1 },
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
    this.mesh.visible = geometry !== undefined;
  }

  update(time: number, along: number, carrying: boolean): void {
    const { uniforms } = this.mesh.material;
    uniforms.time!.value = time;
    uniforms.cab!.value = along;
    (uniforms.color!.value as Color).copy(carrying ? CARRYING : HUNTING);
  }

  hide(): void {
    this.mesh.visible = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
