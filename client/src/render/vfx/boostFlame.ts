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

const RISE_PER_SECOND = 20;
const FALL_PER_SECOND = 4;
const POP_SECONDS = 0.2;
const BACKFIRE_SECONDS = 0.11;
const LENGTH = { min: 1, max: 2.2, pop: 1, cap: 2.8 } as const;
const CORE_SHARE = 0.8;
const RIM_RADIUS = 0.26;
const CORE_RADIUS = 0.13;
const CONE_SEGMENTS = { around: 8, along: 2 } as const;
const CORE_COLORS = { base: "#f4ffff", tip: "#289eff" } as const;
const RIM_COLORS = { base: "#28d4ff", tip: "#1238ff" } as const;
type ConeMesh = InstancedMesh<BufferGeometry, MeshBasicMaterial>;
const GRADE_SPEED = 1.7;
const UP = new Vector3(0, 1, 0);

function flameMaterial(
  time: { value: number },
  backfire: { value: number },
  core: boolean,
  additive: boolean,
): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    ...(additive ? { blending: AdditiveBlending } : {}),
  });
  material.customProgramCacheKey = () => (core ? "boost-flame-core" : "boost-flame-rim");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFlameTime = time;
    shader.uniforms.uBackfire = backfire;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying float vFlameY;\nvarying float vFlameAngle;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFlameY = position.y;\nvFlameAngle = atan(position.z, position.x);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uFlameTime;\nuniform float uBackfire;\nvarying float vFlameY;\nvarying float vFlameAngle;",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          float wave = sin(vFlameY * 14.0 - uFlameTime * 28.0 + vFlameAngle * 3.0) * 0.5 + 0.5;
          float tipFade = smoothstep(1.0, ${core ? "0.38" : "0.18"} + wave * 0.18, vFlameY);
          float hdrGain = ${core ? "mix(2.0, 1.0, vFlameY)" : "mix(1.25, 0.45, vFlameY)"};
          vec3 fireTint = ${core ? "vec3(3.2, 2.7, 1.4)" : "vec3(2.4, 1.05, 0.22)"};
          diffuseColor.rgb = mix(diffuseColor.rgb * hdrGain, fireTint, clamp(uBackfire, 0.0, 1.0));
          diffuseColor.rgb *= (0.85 + 0.30 * wave);
          diffuseColor.a *= tipFade;
          if (diffuseColor.a < 0.02) discard;
        }`,
      );
  };
  return material;
}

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

  update(boost: boolean, onset: boolean, dt: number, reducedMotion: boolean): void {
    const rate = boost ? RISE_PER_SECOND : FALL_PER_SECOND;
    const target = boost ? 1 : 0;
    const step = rate * dt;
    this.strength =
      this.strength < target
        ? Math.min(target, this.strength + step)
        : Math.max(target, this.strength - step);
    this.pop = onset && !reducedMotion ? 1 : Math.max(0, this.pop - dt / POP_SECONDS);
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
  private readonly flameTime = { value: 0 };
  private readonly backfireUniform = { value: 0 };
  private clock = 0;
  private backfireLeft = 0;
  private backfirePeak = 0;

  constructor(
    private readonly random: () => number,
    private readonly reducedMotion: boolean,
    exhausts = 2,
  ) {
    this.core = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(
      cone(CORE_COLORS.base, CORE_COLORS.tip),
      flameMaterial(this.flameTime, this.backfireUniform, true, false),
      exhausts,
    );
    this.rim = new InstancedMesh<BufferGeometry, MeshBasicMaterial>(
      cone(RIM_COLORS.base, RIM_COLORS.tip),
      flameMaterial(this.flameTime, this.backfireUniform, false, true),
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
    for (let i = 0; i < exhausts; i++) this.phases.push(this.random() * Math.PI * 2);
  }

  get active(): boolean {
    return this.envelope.strength > 0 || this.backfireLeft > 0;
  }

  get backfiring(): boolean {
    return this.backfireLeft > 0;
  }

  get pop(): number {
    return this.envelope.pop;
  }

  backfire(strength = 1): void {
    if (this.reducedMotion) return;
    this.backfireLeft = BACKFIRE_SECONDS;
    this.backfirePeak = Math.max(this.backfirePeak, strength);
  }

  update(
    exhausts: readonly Vector3[],
    heading: number,
    dt: number,
    boost: boolean,
    onset: boolean,
  ): void {
    this.envelope.update(boost, onset, dt, this.reducedMotion);
    this.clock += dt;
    this.flameTime.value = this.reducedMotion ? 0 : this.clock;
    this.backfireLeft = Math.max(0, this.backfireLeft - dt);
    if (this.backfireLeft <= 0) this.backfirePeak = 0;
    const backfireAmount =
      this.backfireLeft > 0 ? (this.backfireLeft / BACKFIRE_SECONDS) * this.backfirePeak : 0;
    const { strength, pop } = this.envelope;
    this.root.visible = strength > 0 || backfireAmount > 0;
    if (!this.root.visible) {
      this.backfireUniform.value = 0;
      return;
    }
    this.backfireUniform.value = strength > 0 ? Math.min(1, backfireAmount * 0.65) : 1;
    this.rim.count = this.core.count = exhausts.length;
    this.direction.set(-Math.cos(heading), 0, Math.sin(heading));
    this.orientation.setFromUnitVectors(UP, this.direction);
    const width =
      strength > 0
        ? strength * (1 + (this.reducedMotion ? 0 : pop * 0.5))
        : Math.min(1.25, backfireAmount) * 1.15;
    for (let i = 0; i < exhausts.length; i++) {
      const exhaust = exhausts[i]!;
      const flick = flicker(this.clock, this.phases[i]!);
      const length =
        strength > 0
          ? flameLength(strength, pop, flick, this.reducedMotion)
          : Math.min(LENGTH.cap, (0.95 + 0.35 * flick) * Math.min(1.4, backfireAmount));
      this.place(this.rim, i, exhaust, RIM_RADIUS * width, length);
      this.place(this.core, i, exhaust, CORE_RADIUS * width, length * CORE_SHARE);
    }
    this.rim.instanceMatrix.needsUpdate = true;
    this.core.instanceMatrix.needsUpdate = true;
  }

  expire(): void {
    this.envelope.strength = 0;
    this.envelope.pop = 0;
    this.backfireLeft = 0;
    this.backfirePeak = 0;
    this.backfireUniform.value = 0;
    this.root.visible = false;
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
