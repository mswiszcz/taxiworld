import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Footprint } from "../contactShadows.ts";
import type { MorphPose } from "../juggernautMorph.ts";
import { REFLECTION, reflectSky } from "./parts.ts";

export const IMMUNE_SHIELD_COUNT = 4;
export const IMMUNE_SHIELD_RADIUS = 2.95;

const SHIELD_HEIGHT = 1.08;
const BUS_SHIELD_HEIGHT = 1.95;
const ORBIT_CLEARANCE = 0.52;
const ORBIT_SPEED = 2.1;
const BOB_AMPLITUDE = 0.1;
const BOB_SPEED = 4.2;
const PULSE_SPEED = 5;
const SHIELD_PULSE = 0.04;
const RING_PULSE = 0.025;
const SHIELD_TILT = -0.16;
const BASE_PHASE = Math.PI / 4;
const MIN_SHIELD_SCALE = 0.6;
const MAX_SHIELD_SCALE = 1.5;
const MIN_GROUND_CLEARANCE = 0.62;
const RING_HALF_WIDTH = 0.08;
const RING_SEGMENTS = 48;

type Point2 = readonly [x: number, y: number];
type Point3 = readonly [x: number, y: number, z: number];

// Strictly convex CCW heraldic heater shield outline (~0.86 m wide x 1.06 m tall).
const OUTER_CONTOUR: readonly Point2[] = [
  [0, 0.52],
  [-0.24, 0.49],
  [-0.43, 0.42],
  [-0.41, 0.08],
  [-0.28, -0.25],
  [0, -0.54],
  [0.28, -0.25],
  [0.41, 0.08],
  [0.43, 0.42],
  [0.24, 0.49],
];

const RIM_CREST_INSET = 0.042;
const RIM_INNER_INSET = 0.092;

const OUTER_Z = 0.055;
const RIM_PEAK_Z = 0.11;
const FIELD_EDGE_Z = 0.06;
const FIELD_PEAK_Z = 0.125;
const FIELD_CENTER_Y = 0.02;

const CREST_CENTER_Y = 0.03;
const CREST_OUTER_Z = 0.078;
const CREST_VALLEY_Z = 0.095;
const CREST_PEAK_Z = 0.162;

// 8-point CCW 4-point arcade star / heraldic diamond crest embedded cleanly into the shield face.
const CREST_RING: readonly Point3[] = [
  [0, CREST_CENTER_Y + 0.22, CREST_OUTER_Z],
  [-0.055, CREST_CENTER_Y + 0.06, CREST_VALLEY_Z],
  [-0.17, CREST_CENTER_Y, CREST_OUTER_Z],
  [-0.055, CREST_CENTER_Y - 0.06, CREST_VALLEY_Z],
  [0, CREST_CENTER_Y - 0.24, CREST_OUTER_Z],
  [0.055, CREST_CENTER_Y - 0.06, CREST_VALLEY_Z],
  [0.17, CREST_CENTER_Y, CREST_OUTER_Z],
  [0.055, CREST_CENTER_Y + 0.06, CREST_VALLEY_Z],
];

const NAVY_EDGE = new Color("#0c2f6e");
const FIELD_LEFT = new Color("#2cb8ff");
const FIELD_RIGHT = new Color("#0f82eb");
const RIM_INNER_GLOW = new Color("#6ee6ff");
const RIM_CREST_GLOW = new Color("#b8f6ff");
const CREST_GLOW = new Color("#e6fcff");

export interface ImmuneOrbit {
  radius: number;
  height: number;
  shieldScale: number;
  ringScale: number;
}

class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  triangle(a: Point3, b: Point3, c: Point3, color: Color): void {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.colors.push(
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
    );
  }

  quad(a: Point3, b: Point3, c: Point3, d: Point3, color: Color): void {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  mirroredTriangle(a: Point3, b: Point3, c: Point3, color: Color): void {
    this.triangle(a, b, c, color);
    this.triangle([a[0], a[1], -a[2]], [c[0], c[1], -c[2]], [b[0], b[1], -b[2]], color);
  }

  mirroredQuad(a: Point3, b: Point3, c: Point3, d: Point3, color: Color): void {
    this.mirroredTriangle(a, b, c, color);
    this.mirroredTriangle(a, c, d, color);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

function insetContour(contour: readonly Point2[], distance: number): Point2[] {
  const count = contour.length;
  const normals: Point2[] = Array.from({ length: count }, (_, i) => {
    const a = contour[i]!;
    const b = contour[(i + 1) % count]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    return [-dy / length, dx / length];
  });
  return contour.map((point, i) => {
    const prev = normals[(i + count - 1) % count]!;
    const next = normals[i]!;
    const scale = distance / (1 + prev[0] * next[0] + prev[1] * next[1]);
    return [point[0] + (prev[0] + next[0]) * scale, point[1] + (prev[1] + next[1]) * scale];
  });
}

function lift(contour: readonly Point2[], z: number): Point3[] {
  return contour.map(([x, y]) => [x, y, z]);
}

export function immuneShieldGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const trim = new MeshBuilder();

  const rimCrest2d = insetContour(OUTER_CONTOUR, RIM_CREST_INSET);
  const rimInner2d = insetContour(OUTER_CONTOUR, RIM_INNER_INSET);

  const outerFront = lift(OUTER_CONTOUR, OUTER_Z);
  const outerBack = lift(OUTER_CONTOUR, -OUTER_Z);
  const rimCrest = lift(rimCrest2d, RIM_PEAK_Z);
  const rimInner = lift(rimInner2d, FIELD_EDGE_Z);
  const fieldPeak: Point3 = [0, FIELD_CENTER_Y, FIELD_PEAK_Z];

  const count = OUTER_CONTOUR.length;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    const isLeftHalf = i < count / 2;
    const fieldColor = isLeftHalf ? FIELD_LEFT : FIELD_RIGHT;

    // Faceted kite-domed shield face (both front and back).
    body.mirroredTriangle(fieldPeak, rimInner[i]!, rimInner[next]!, fieldColor);

    // Outer dark navy bevel + solid side casing so the shield reads cleanly against bright sky.
    body.mirroredQuad(rimCrest[i]!, outerFront[i]!, outerFront[next]!, rimCrest[next]!, NAVY_EDGE);
    body.quad(outerFront[i]!, outerBack[i]!, outerBack[next]!, outerFront[next]!, NAVY_EDGE);

    // Raised glowing cyan metallic inner rim bevel.
    trim.mirroredQuad(
      rimInner[i]!,
      rimCrest[i]!,
      rimCrest[next]!,
      rimInner[next]!,
      isLeftHalf ? RIM_CREST_GLOW : RIM_INNER_GLOW,
    );
  }

  // Sculpted 3D central 4-point star/diamond energy crest on both front and back faces.
  const crestPeak: Point3 = [0, CREST_CENTER_Y, CREST_PEAK_Z];
  const crestBaseCenter: Point3 = [0, CREST_CENTER_Y, CREST_OUTER_Z];
  for (let i = 0; i < CREST_RING.length; i++) {
    const next = (i + 1) % CREST_RING.length;
    trim.mirroredTriangle(crestPeak, CREST_RING[i]!, CREST_RING[next]!, CREST_GLOW);
    // Close the back of the star cap inside the shield body so every sub-mesh is watertight.
    trim.mirroredTriangle(crestBaseCenter, CREST_RING[next]!, CREST_RING[i]!, CREST_GLOW);
  }

  const bodyGeometry = body.build();
  const trimGeometry = trim.build();
  const merged = mergeGeometries([bodyGeometry, trimGeometry], true);
  bodyGeometry.dispose();
  trimGeometry.dispose();
  if (!merged) throw new Error("Failed to merge immune shield geometry");
  merged.computeBoundingSphere();
  return merged;
}

export function immuneShieldMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.35,
      emissive: "#0e68d8",
      emissiveIntensity: 0.38,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  const trim = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.45,
      emissive: "#48e4ff",
      emissiveIntensity: 1.32,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
  return [body, trim];
}

export function immuneOrbitRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(
    IMMUNE_SHIELD_RADIUS - RING_HALF_WIDTH,
    IMMUNE_SHIELD_RADIUS + RING_HALF_WIDTH,
    RING_SEGMENTS,
  );
  ring.rotateX(-Math.PI / 2);
  return ring;
}

export function immuneOrbitRingMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#37d8ff",
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
}

export function immuneShieldOrbit(
  baseFootprint: Footprint,
  morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
): ImmuneOrbit {
  const halfDiagonal = Math.hypot(baseFootprint.length, baseFootprint.width) / 2;
  const baseRadius = Math.max(IMMUNE_SHIELD_RADIUS, halfDiagonal + ORBIT_CLEARANCE);
  const radius = baseRadius * morph.scaleXZ;
  const ringScale = radius / IMMUNE_SHIELD_RADIUS;
  const shieldScale = Math.min(MAX_SHIELD_SCALE, Math.max(MIN_SHIELD_SCALE, ringScale ** 0.6));
  const rawHeight = (morph.busVisible ? BUS_SHIELD_HEIGHT : SHIELD_HEIGHT) * morph.scaleY;
  const height = Math.max(rawHeight, shieldScale * MIN_GROUND_CLEARANCE);
  return { radius, height, shieldScale, ringScale };
}

export function immuneOrbitRingScale(
  orbit: ImmuneOrbit,
  time: number,
  cabNet: number,
  reducedMotion: boolean,
): number {
  const pulse = reducedMotion ? 1 : 1 + Math.sin(time * PULSE_SPEED + cabNet) * RING_PULSE;
  return orbit.ringScale * pulse;
}

const scratchPos = new Vector3();
const scratchEuler = new Euler(0, 0, 0, "YXZ");
const scratchQuat = new Quaternion();
const scratchScale = new Vector3();

export function writeImmuneShieldMatrix(
  out: Matrix4,
  cabX: number,
  cabY: number,
  cabZ: number,
  cabNet: number,
  index: number,
  orbit: ImmuneOrbit,
  time: number,
  reducedMotion: boolean,
): Matrix4 {
  const motion = reducedMotion ? 0 : time;
  const phase = reducedMotion ? BASE_PHASE : BASE_PHASE + cabNet * 0.7;
  const angle = phase + motion * ORBIT_SPEED + (index * Math.PI * 2) / IMMUNE_SHIELD_COUNT;
  const bob = reducedMotion
    ? 0
    : Math.sin(motion * BOB_SPEED + index * (Math.PI / 2) + cabNet) *
      BOB_AMPLITUDE *
      orbit.shieldScale;
  const pulse = reducedMotion ? 1 : 1 + Math.sin(motion * PULSE_SPEED + cabNet) * SHIELD_PULSE;

  scratchPos.set(
    cabX + Math.cos(angle) * orbit.radius,
    cabZ + orbit.height + bob,
    -cabY + Math.sin(angle) * orbit.radius,
  );
  scratchEuler.set(SHIELD_TILT, Math.PI / 2 - angle, 0, "YXZ");
  scratchQuat.setFromEuler(scratchEuler);
  scratchScale.setScalar(orbit.shieldScale * pulse);
  return out.compose(scratchPos, scratchQuat, scratchScale);
}
