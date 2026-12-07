import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from "three";
import { WARM_HIDDEN } from "../warmHidden.ts";

const RISE_PER_SECOND = 20;
const FALL_PER_SECOND = 4;
const POP_SECONDS = 0.2;
const LENGTH = { min: 1, max: 2.2, pop: 1, cap: 2.8 } as const;
const CORE_SHARE = 0.8;
const RIM_RADIUS = 0.3;
const CORE_RADIUS = 0.15;
const CONE_SEGMENTS = { around: 8, along: 2 } as const;
const CORE_COLORS = { base: "#e8ffff", tip: "#1a8cff" } as const;
const RIM_COLORS = { base: "#1fb8ff", tip: "#1030ff" } as const;
type ConeMesh = InstancedMesh<BufferGeometry, MeshBasicMaterial>;
const GRADE_SPEED = 1.7;
const UP = new Vector3(0, 1, 0);

export function flameLength(
  strength: number,
  pop: number,
  flicker: number,
  reducedMotion: boolean,
): number {
  const steady = reducedMotion ? 0 : flicker;
  const middle = (LENGTH.min + LENGTH.max) / 2;
  const swing = (LENGTH.max - LENGTH.min) / 2;
  const popped = reducedMotion ? 0 : pop * LENGTH.pop * strength;
  return Math.min(LENGTH.cap, strength * (middle + swing * steady) + popped);
}

function flicker(clock: number, phase: number): number {
  return (Math.sin(clock * 47 + phase) + 0.6 * Math.sin(clock * 83 + phase * 2.3)) / 1.6;
}

export class BoostEnvelope {
  strength = 0;
  pop = 0;
  onset = false;
  private boosting = false;

  update(boost: boolean, dashed: boolean, dt: number, reducedMotion: boolean): void {
    this.onset = dashed || (boost && !this.boosting);
    this.boosting = boost;
    const rate = boost ? RISE_PER_SECOND : FALL_PER_SECOND;
    const target = boost ? 1 : 0;
    const step = rate * dt;
    this.strength =
      this.strength < target
        ? Math.min(target, this.strength + step)
        : Math.max(target, this.strength - step);
    this.pop = this.onset && !reducedMotion ? 1 : Math.max(0, this.pop - dt / POP_SECONDS);
  }
}

function cone(base: string, tip: string): BufferGeometry {
  const geometry = new ConeGeometry(1, 1, CONE_SEGMENTS.around, CONE_SEGMENTS.along, true);
  geometry.translate(0, 0.5, 0);
  const positions = geometry.getAttribute("position");
  const from = new Color(base);
  const to = new Color(tip);
  const colors = new Float32Array(positions.count * 3);
  const mixed = new Color();
  for (let i = 0; i < positions.count; i++) {
    mixed.copy(from).lerp(to, Math.min(1, positions.getY(i) * GRADE_SPEED));
    mixed.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  return geometry;
}

export class BoostFlame {
  readonly root = new Group();
  readonly core: ConeMesh;
  readonly rim: ConeMesh;
  readonly envelope = new BoostEnvelope();
  private readonly phases: number[] = [];
  private readonly matrix = new Matrix4();
  private readonly orientation = new Quaternion();
  private readonly direction = new Vector3();
  private readonly size = new Vector3();
  private clock = 0;

  constructor(
    private readonly random: () => number,
    private readonly reducedMotion: boolean,
    exhausts = 2,
  ) {
    this.core = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(
      cone(CORE_COLORS.base, CORE_COLORS.tip),
      new MeshBasicMaterial({ vertexColors: true }),
      exhausts,
    );
    this.rim = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(
      cone(RIM_COLORS.base, RIM_COLORS.tip),
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
      exhausts,
    );
    for (const mesh of [this.rim, this.core]) {
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.root.add(mesh);
    }
    this.rim.renderOrder = 4;
    this.root.visible = false;
    this.root.userData[WARM_HIDDEN] = true;
    for (let i = 0; i < exhausts; i++) this.phases.push(this.random() * Math.PI * 2);
  }

  get onset(): boolean {
    return this.envelope.onset;
  }

  update(
    exhausts: readonly Vector3[],
    heading: number,
    dt: number,
    boost: boolean,
    dashed: boolean,
  ): void {
    this.envelope.update(boost, dashed, dt, this.reducedMotion);
    this.clock += dt;
    const { strength, pop } = this.envelope;
    this.root.visible = strength > 0;
    if (strength <= 0) return;
    this.direction.set(-Math.cos(heading), 0, Math.sin(heading));
    this.orientation.setFromUnitVectors(UP, this.direction);
    const width = strength * (1 + (this.reducedMotion ? 0 : pop * 0.5));
    exhausts.forEach((exhaust, i) => {
      const length = flameLength(
        strength,
        pop,
        flicker(this.clock, this.phases[i]!),
        this.reducedMotion,
      );
      this.place(this.rim, i, exhaust, RIM_RADIUS * width, length);
      this.place(this.core, i, exhaust, CORE_RADIUS * width, length * CORE_SHARE);
    });
    this.rim.instanceMatrix.needsUpdate = true;
    this.core.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.core, this.rim]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.root.clear();
  }

  private place(mesh: ConeMesh, index: number, at: Vector3, radius: number, length: number): void {
    this.size.set(radius, length, radius);
    this.matrix.compose(at, this.orientation, this.size);
    mesh.setMatrixAt(index, this.matrix);
  }
}
