import {
  AdditiveBlending,
  Color,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { ITEM_COLORS, ITEMS, type EffectKind, type TrapView } from "@taxiworld/shared";
import { InstanceLayer } from "../instanceLayer.ts";
import type { MorphPose } from "../juggernautMorph.ts";
import {
  hyperWingGeometry,
  hyperWingMaterial,
  oilBubbleGeometry,
  oilBubbleMaterial,
  oilSlickGeometry,
  oilSlickMaterial,
  pinballBumperGeometry,
  pinballBumperMaterials,
  quakeRockGeometry,
  quakeRockMaterials,
  rocketSpringArrowGeometry,
  rocketSpringArrowMaterial,
  rocketSpringGeometry,
  rocketSpringMaterials,
  sirenStrobeGeometry,
  sirenStrobeMaterial,
  sirenWedgeGeometry,
  sirenWedgeMaterials,
  soapBubbleGeometry,
  soapBubbleMaterial,
  superBumperGeometry,
  superBumperMaterials,
} from "../models/chaosPowerMeshes.ts";
import { glowGeometry } from "../models/effects.ts";
import {
  escortPennantGeometry,
  escortPennantMaterial,
  escortProwGeometry,
  escortProwMaterial,
  magnetBeaconGeometry,
  magnetBeaconMaterials,
  magnetWaveRingGeometry,
  magnetWaveRingMaterial,
  midasSparkGeometry,
  midasSparkMaterial,
  overdriveGhostMaterial,
  rcAntennaGeometry,
  rcAntennaMaterials,
  rcWaveRingGeometry,
  rcWaveRingMaterial,
  teslaArcGeometry,
  teslaArcMaterial,
  tubeNoseGeometry,
  tubeNoseMaterials,
  tubeRailsGeometry,
  tubeRailsMaterial,
} from "../models/powerMeshes.ts";
import { trafficGeometry } from "../models/traffic.ts";
import type { Particles } from "../particles.ts";
import { cachedRadialTexture } from "../textures.ts";

export interface PowerCabInput {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  effects: readonly EffectKind[];
}

interface TrailSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  time: number;
}

const MAGNET_WAVES = 3;
const MAGNET_WAVE_RATE = 0.52;
const MAGNET_BEACON_SPIN = 2.8;
const MAGNET_COLOR = new Color(ITEM_COLORS.magnet);

const MIDAS_GLINT_COUNT = 22;
const MIDAS_DUST_COLORS = ["#fff8cc", "#ffe066", "#ffd000", "#f59e0b"] as const;

const DRIFT_CAGE_ARCS = 4;

const OVERDRIVE_ECHO_DELAYS = [0.06, 0.13, 0.21] as const;
const OVERDRIVE_ECHO_FALLBACK_DIST = [1.55, 3.25, 5.05] as const;
const OVERDRIVE_ECHO_SCALES = [0.98, 0.94, 0.89] as const;
const OVERDRIVE_ECHO_COLORS = [
  new Color("#ffae38"),
  new Color("#ff6b14"),
  new Color("#9e2b00"),
] as const;
const OVERDRIVE_MAX_HISTORY = 0.4;

const ESCORT_BLUE = new Color("#3b82f6");
const ESCORT_RED = new Color("#ef4444");

const RC_WAVES = 3;
const RC_WAVE_COLOR = new Color("#4ade80");
const RC_TIP_LOCAL = new Vector3(-0.24, 1.98, 0);

const OIL_BUBBLES_PER_SLICK = 5;
const OILY_WHEEL_OFFSETS: readonly [number, number][] = [
  [1.35, -0.96],
  [1.35, 0.96],
  [-1.35, -0.96],
  [-1.35, 0.96],
];
const SOAPY_BUBBLES = 7;
const PINBALL_BUMPERS = 4;
const LOW_GRAV_ROCKS = 6;

const SIREN_RED = new Color("#ff2a2a");
const SIREN_AMBER = new Color("#fbbf24");
const HYPER_CYAN = new Color("#38bdf8");
const HYPER_LIGHT = new Color("#7dd3fc");
const HYPER_GOLD = new Color("#facc15");

const CAB_ROOF_Y = 1.65;
const BUS_ROOF_Y = 4.2;

function fract(value: number): number {
  return value - Math.floor(value);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class PowerVfx {
  private readonly layers: InstanceLayer[] = [];
  private readonly owned: { dispose(): void }[] = [];

  // Batch 1 — Parcel cab powers
  private readonly magnetBeacons: InstanceLayer;
  private readonly magnetWaves: InstanceLayer;
  private readonly midasGlints: InstanceLayer;
  private readonly midasGlows: InstanceLayer;
  private readonly driftArcs: InstanceLayer;
  private readonly overdriveGhosts: InstanceLayer;
  private readonly tubeNoses: InstanceLayer;
  private readonly tubeRails: InstanceLayer;
  private readonly royalEscorts: InstanceLayer;
  private readonly escortProws: InstanceLayer;
  private readonly escortPennants: InstanceLayer;
  private readonly rcAntennas: InstanceLayer;
  private readonly rcWaves: InstanceLayer;
  private readonly superBumpers: InstanceLayer;
  private readonly oilyDrops: InstanceLayer;

  // Batch 2 — Road traps
  private readonly oilSlicks: InstanceLayer;
  private readonly oilBubbles: InstanceLayer;
  private readonly rocketSprings: InstanceLayer;
  private readonly springArrows: InstanceLayer;

  // Batch 3 — Chaos Orb powers
  private readonly soapyBubbles: InstanceLayer;
  private readonly pinballBumpers: InstanceLayer;
  private readonly sirenWedges: InstanceLayer;
  private readonly sirenStrobes: InstanceLayer;
  private readonly hyperWings: InstanceLayer;
  private readonly lowGravRocks: InstanceLayer;

  private readonly overdriveTrails = new Map<number, TrailSample[]>();
  private readonly activeOverdrive = new Set<number>();
  private readonly midasTimers = new Map<number, number>();
  private readonly activeMidas = new Set<number>();

  private readonly mat = new Matrix4();
  private readonly step = new Matrix4();
  private readonly pos = new Vector3();
  private readonly tipPos = new Vector3();
  private readonly euler = new Euler(0, 0, 0, "YXZ");
  private readonly quat = new Quaternion();
  private readonly scale = new Vector3();
  private readonly color = new Color();

  constructor(
    private readonly root: Object3D,
    private readonly groundHeight: (x: number, y: number) => number,
    private readonly particles: Particles,
    private readonly reducedMotion = false,
  ) {
    // Batch 1
    const [magnetBody, magnetGlow] = magnetBeaconMaterials();
    this.magnetBeacons = this.layer(
      magnetBeaconGeometry(),
      [this.own(magnetBody), this.own(magnetGlow)],
      { initialCapacity: 8, name: "magnetBeacons" },
    );
    this.magnetWaves = this.layer(magnetWaveRingGeometry(), this.own(magnetWaveRingMaterial()), {
      initialCapacity: 16,
      colored: true,
      name: "magnetWaves",
    });

    this.midasGlints = this.layer(midasSparkGeometry(), this.own(midasSparkMaterial()), {
      initialCapacity: 48,
      name: "midasGlints",
    });
    const midasGlowMap = cachedRadialTexture("rgba(255,212,56,0.58)", "rgba(245,158,11,0)");
    this.midasGlows = this.layer(
      glowGeometry(),
      this.own(
        new MeshBasicMaterial({
          map: midasGlowMap,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      ),
      { initialCapacity: 8, name: "midasGlows" },
    );

    this.driftArcs = this.layer(teslaArcGeometry(), this.own(teslaArcMaterial()), {
      initialCapacity: 24,
      name: "driftArcs",
    });

    this.overdriveGhosts = this.layer(
      trafficGeometry("blackcab"),
      this.own(overdriveGhostMaterial()),
      { initialCapacity: 16, colored: true, name: "overdriveGhosts" },
    );

    const [tubeShell, tubeRibs] = tubeNoseMaterials();
    this.tubeNoses = this.layer(tubeNoseGeometry(), [this.own(tubeShell), this.own(tubeRibs)], {
      initialCapacity: 8,
      name: "tubeNoses",
    });
    this.tubeRails = this.layer(tubeRailsGeometry(), this.own(tubeRailsMaterial()), {
      initialCapacity: 8,
      name: "tubeRails",
    });

    this.royalEscorts = this.layer(
      trafficGeometry("blackcab"),
      this.own(
        new MeshBasicMaterial({
          color: ITEM_COLORS.royalEscort,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
          blending: AdditiveBlending,
        }),
      ),
      { initialCapacity: 16, name: "royalEscort" },
    );
    this.escortProws = this.layer(escortProwGeometry(), this.own(escortProwMaterial()), {
      initialCapacity: 16,
      colored: true,
      name: "escortProws",
    });
    this.escortPennants = this.layer(escortPennantGeometry(), this.own(escortPennantMaterial()), {
      initialCapacity: 16,
      name: "escortPennants",
    });

    const [rcBody, rcTip] = rcAntennaMaterials();
    this.rcAntennas = this.layer(rcAntennaGeometry(), [this.own(rcBody), this.own(rcTip)], {
      initialCapacity: 8,
      name: "rcAntennas",
    });
    this.rcWaves = this.layer(rcWaveRingGeometry(), this.own(rcWaveRingMaterial()), {
      initialCapacity: 16,
      colored: true,
      name: "rcWaves",
    });
    const [bumperBody, bumperGlow] = superBumperMaterials();
    this.superBumpers = this.layer(
      superBumperGeometry(),
      [this.own(bumperBody), this.own(bumperGlow)],
      { initialCapacity: 8, name: "superBumpers" },
    );
    this.oilyDrops = this.layer(oilBubbleGeometry(), this.own(oilBubbleMaterial()), {
      initialCapacity: 48,
      name: "oilyDrops",
    });

    // Batch 2 — Road traps
    this.oilSlicks = this.layer(oilSlickGeometry(), this.own(oilSlickMaterial()), {
      initialCapacity: 16,
      name: "oilSlicks",
    });
    this.oilBubbles = this.layer(oilBubbleGeometry(), this.own(oilBubbleMaterial()), {
      initialCapacity: 32,
      name: "oilBubbles",
    });
    const [springBody, springGlow] = rocketSpringMaterials();
    this.rocketSprings = this.layer(
      rocketSpringGeometry(),
      [this.own(springBody), this.own(springGlow)],
      { initialCapacity: 16, name: "rocketSprings" },
    );
    this.springArrows = this.layer(
      rocketSpringArrowGeometry(),
      this.own(rocketSpringArrowMaterial()),
      { initialCapacity: 16, name: "springArrows" },
    );

    // Batch 3 — Chaos Orb powers
    this.soapyBubbles = this.layer(soapBubbleGeometry(), this.own(soapBubbleMaterial()), {
      initialCapacity: 32,
      name: "soapyBubbles",
    });
    const [pinballBody, pinballGlow] = pinballBumperMaterials();
    this.pinballBumpers = this.layer(
      pinballBumperGeometry(),
      [this.own(pinballBody), this.own(pinballGlow)],
      { initialCapacity: 32, name: "pinballBumpers" },
    );
    const [sirenShell, sirenRibs] = sirenWedgeMaterials();
    this.sirenWedges = this.layer(
      sirenWedgeGeometry(),
      [this.own(sirenShell), this.own(sirenRibs)],
      { initialCapacity: 8, name: "sirenWedges" },
    );
    this.sirenStrobes = this.layer(sirenStrobeGeometry(), this.own(sirenStrobeMaterial()), {
      initialCapacity: 16,
      colored: true,
      name: "sirenStrobes",
    });
    this.hyperWings = this.layer(hyperWingGeometry(), this.own(hyperWingMaterial()), {
      initialCapacity: 24,
      colored: true,
      name: "hyperWings",
    });
    const [quakeRock, quakeCrystal] = quakeRockMaterials();
    this.lowGravRocks = this.layer(
      quakeRockGeometry(),
      [this.own(quakeRock), this.own(quakeCrystal)],
      { initialCapacity: 32, name: "lowGravRocks" },
    );
  }

  begin(): void {
    for (const layer of this.layers) layer.begin();
    this.activeOverdrive.clear();
    this.activeMidas.clear();
  }

  drawCab(
    cab: PowerCabInput,
    yaw: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    time: number,
    dt: number,
  ): void {
    if (cab.effects.length === 0) return;
    const motion = this.reducedMotion ? 0 : time;
    const sx = morph.scaleXZ;
    const sy = morph.scaleY;
    const roofY = (morph.busVisible ? BUS_ROOF_Y : CAB_ROOF_Y) * sy;

    if (cab.effects.includes("magnet")) {
      this.drawMagnet(cab, roofY, sx, motion);
    }
    if (cab.effects.includes("midas")) {
      this.activeMidas.add(cab.net);
      this.drawMidas(cab, yaw, sx, sy, motion, dt);
    }
    if (cab.effects.includes("driftStorm")) {
      this.drawDriftStorm(cab, yaw, sx, sy, motion);
    }
    if (cab.effects.includes("overdrive")) {
      this.activeOverdrive.add(cab.net);
      this.drawOverdrive(cab, yaw, sx, sy, time);
    }
    if (cab.effects.includes("tubeExpress")) {
      this.drawTubeExpress(cab, yaw, morph, motion);
    }
    if (cab.effects.includes("royalEscort")) {
      this.drawRoyalEscort(cab, yaw, morph, motion);
    }
    if (cab.effects.includes("rc")) {
      this.drawRc(cab, yaw, roofY, sx, motion);
    }
    if (cab.effects.includes("superBumper")) {
      this.drawSuperBumper(cab, yaw, morph, motion);
    }
    if (cab.effects.includes("oily")) {
      this.drawOily(cab, yaw, sx, sy, motion);
    }
    if (cab.effects.includes("soapy")) {
      this.drawSoapy(cab, sx, sy, motion);
    }
    if (cab.effects.includes("pinball")) {
      this.drawPinball(cab, morph, motion);
    }
    if (cab.effects.includes("sirenPlow")) {
      this.drawSirenPlow(cab, yaw, roofY, morph, motion);
    }
    const hyperGrip = cab.effects.includes("hyperGrip");
    if (hyperGrip || cab.effects.includes("hyper")) {
      this.drawHyper(cab, yaw, morph, motion, hyperGrip);
    }
    if (cab.effects.includes("lowGrav")) {
      this.drawLowGrav(cab, sx, sy, motion);
    }
  }

  drawTraps(traps: readonly TrapView[] | undefined, time: number): void {
    if (!traps || traps.length === 0) return;
    const motion = this.reducedMotion ? 0 : time;
    for (const trap of traps) {
      const groundY = this.groundHeight(trap.x, trap.y);
      if (trap.kind === "oilSlick") {
        this.oilSlicks.push(trap.x, groundY + 0.06, -trap.y, trap.id * 1.3, 1);
        const bubbleCount = this.reducedMotion ? 3 : OIL_BUBBLES_PER_SLICK;
        for (let b = 0; b < bubbleCount; b++) {
          const p = this.reducedMotion
            ? 0.35 + (b % 3) * 0.22
            : fract(motion * 0.68 + b / OIL_BUBBLES_PER_SLICK + trap.id * 0.29);
          const angle = trap.id * 1.9 + b * 1.38;
          const dist = 0.75 + (b % 4) * 0.92;
          const bx = trap.x + Math.cos(angle) * dist;
          const bz = -trap.y + Math.sin(angle) * dist;
          const lift = 0.12 + p * 0.34;
          const rScale = Math.sin(p * Math.PI) * (0.62 + (b % 2) * 0.28);
          if (rScale > 0.05) {
            this.oilBubbles.push(bx, groundY + lift, bz, motion * 1.2 + b, rScale);
          }
        }
      } else {
        const bounce = this.reducedMotion ? 1 : 1 + Math.sin(motion * 6.5 + trap.id) * 0.14;
        this.rocketSprings.push(trap.x, groundY + 0.04, -trap.y, trap.id * 0.7, [1, bounce, 1]);
        const arrowBob = this.reducedMotion ? 0 : Math.sin(motion * 5.2 + trap.id) * 0.3;
        const arrowSpin = this.reducedMotion ? 0.4 : motion * 2.2 + trap.id;
        this.springArrows.push(trap.x, groundY + 1.92 + arrowBob, -trap.y, arrowSpin, 1.18);
      }
    }
  }

  end(): void {
    for (const net of this.overdriveTrails.keys()) {
      if (!this.activeOverdrive.has(net)) this.overdriveTrails.delete(net);
    }
    for (const net of this.midasTimers.keys()) {
      if (!this.activeMidas.has(net)) this.midasTimers.delete(net);
    }
    for (const layer of this.layers) layer.end();
  }

  dispose(): void {
    for (const layer of this.layers) layer.dispose();
    for (const resource of this.owned) resource.dispose();
    this.overdriveTrails.clear();
    this.midasTimers.clear();
  }

  private drawMagnet(cab: PowerCabInput, roofY: number, sx: number, motion: number): void {
    const bob = this.reducedMotion ? 0 : Math.sin(motion * 4.5 + cab.net) * 0.1;
    const beaconScale = Math.max(0.75, Math.min(1.4, sx * 1.05));
    this.pos.set(cab.x, cab.z + roofY + 0.92 + bob, -cab.y);
    this.euler.set(0.18, motion * MAGNET_BEACON_SPIN + cab.net * 0.8, 0.22, "YXZ");
    this.quat.setFromEuler(this.euler);
    this.scale.setScalar(beaconScale);
    this.mat.compose(this.pos, this.quat, this.scale);
    this.magnetBeacons.pushMatrix(this.mat);

    const groundY = this.groundHeight(cab.x, cab.y) + 0.16;
    const minRadius = 2.1 * sx;
    const maxRadius = ITEMS.magnet.coinRadius;
    for (let k = 0; k < MAGNET_WAVES; k++) {
      const p = this.reducedMotion
        ? 0.22 + k * 0.31
        : fract(motion * MAGNET_WAVE_RATE + k / MAGNET_WAVES + cab.net * 0.17);
      const radius = minRadius + (maxRadius - minRadius) * (1 - p) ** 1.35;
      const fadeIn = smoothstep(0, 0.16, p);
      const fadeOut = 1 - smoothstep(0.86, 1, p);
      const intensity = fadeIn * fadeOut * (0.14 + 0.86 * p);
      this.color.copy(MAGNET_COLOR).multiplyScalar(intensity);
      this.magnetWaves.push(cab.x, groundY + k * 0.02, -cab.y, 0, radius, this.color);
    }
  }

  private drawMidas(
    cab: PowerCabInput,
    yaw: number,
    sx: number,
    sy: number,
    motion: number,
    dt: number,
  ): void {
    const speed = Math.hypot(cab.vx, cab.vy);
    const groundY = this.groundHeight(cab.x, cab.y);
    const glowScale =
      (0.95 + (this.reducedMotion ? 0 : Math.sin(motion * 6 + cab.net) * 0.06)) * sx;
    this.midasGlows.push(cab.x, groundY + 0.1, -cab.y, 0, glowScale);

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const wakeLength = (2.1 + Math.min(speed, 30) * 0.18) * sx;
    for (let i = 0; i < MIDAS_GLINT_COUNT; i++) {
      const seed = i * 2.39996 + cab.net * 1.17;
      const p = this.reducedMotion
        ? (i + 0.5) / MIDAS_GLINT_COUNT
        : fract(motion * 0.9 + i / MIDAS_GLINT_COUNT);
      const sideJitter = Math.sin(seed * 3.1) * 1.35 * sx;
      const startAlong = Math.cos(seed * 2.3) * 1.7 * sx;
      const startHeight = (0.35 + (Math.sin(seed * 4.7) + 1) * 0.5 * 1.2) * sy;

      const along = startAlong - p * wakeLength;
      const lateral = sideJitter * (1 + p * 0.65);
      const lift = startHeight + p * 1.05 * sy + Math.sin(p * Math.PI * 2 + seed) * 0.14;

      const wx = cab.x + cos * along - sin * lateral;
      const wy = cab.y + sin * along + cos * lateral;
      const wz = cab.z + lift;

      const envelope = Math.sin(p * Math.PI);
      const twinkle = this.reducedMotion ? 0.9 : 0.7 + 0.3 * Math.sin(motion * 12 + seed * 5);
      const size = (0.72 + (i % 3) * 0.28) * envelope * twinkle * Math.max(0.75, sx);
      if (size < 0.04) continue;

      this.pos.set(wx, wz, -wy);
      this.euler.set(motion * 2.4 + seed, motion * 4.2 + seed * 1.7, motion * 1.8, "YXZ");
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(size);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.midasGlints.pushMatrix(this.mat);
    }

    if (!this.reducedMotion && dt > 0) {
      const rate = 24 + Math.min(speed * 2.2, 52);
      let bank = (this.midasTimers.get(cab.net) ?? 0) + dt * rate;
      const emitCount = Math.min(8, Math.floor(bank));
      bank -= emitCount;
      this.midasTimers.set(cab.net, bank);
      for (let i = 0; i < emitCount; i++) {
        const lateral = (Math.random() - 0.5) * 2.2 * sx;
        const along = (Math.random() - 0.65) * 3.2 * sx;
        const wx = cab.x + cos * along - sin * lateral;
        const wy = cab.y + sin * along + cos * lateral;
        const wz = cab.z + (0.25 + Math.random() * 1.15) * sy;
        const backSpeed = 1.5 + speed * 0.18;
        const vx = -cos * backSpeed + (Math.random() - 0.5) * 1.8;
        const vz = sin * backSpeed + (Math.random() - 0.5) * 1.8;
        const vy = 0.9 + Math.random() * 1.4;
        const tint = MIDAS_DUST_COLORS[Math.floor(Math.random() * MIDAS_DUST_COLORS.length)]!;
        this.particles.emit(wx, wz, -wy, vx, vy, vz, tint, 0.38 + Math.random() * 0.34, 0.08);
      }
    }
  }

  private drawDriftStorm(
    cab: PowerCabInput,
    yaw: number,
    sx: number,
    sy: number,
    motion: number,
  ): void {
    const speed = Math.hypot(cab.vx, cab.vy);
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lateralSpeed = Math.abs(-sin * cab.vx + cos * cab.vy);
    const driftBoost = speed > 4 ? Math.min(1, lateralSpeed / 8) : 0;
    const snapStep = this.reducedMotion ? 0 : Math.floor(motion * (10 + driftBoost * 6));
    const arcScale = (0.95 + driftBoost * 0.3) * Math.max(0.75, sx);

    for (const side of [-1, 1] as const) {
      const jitter = this.reducedMotion
        ? 0
        : Math.sin(snapStep * 5.7 + side * 3.1 + cab.net) * 0.35;
      const roll = this.reducedMotion ? 0 : Math.cos(snapStep * 7.3 + side * 2.2) * 0.45;
      this.mat
        .makeTranslation(cab.x, cab.z, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(this.step.makeTranslation(-1.45 * sx, 0.72 * sy, side * 1.38 * sx))
        .multiply(this.step.makeRotationY(side * 0.65 + jitter))
        .multiply(this.step.makeRotationZ(0.45 + roll))
        .multiply(this.step.makeScale(arcScale * 1.05, arcScale, arcScale));
      this.driftArcs.pushMatrix(this.mat);
    }

    const orbitR = 2.45 * sx;
    for (let i = 0; i < DRIFT_CAGE_ARCS; i++) {
      const angle =
        (i * Math.PI * 2) / DRIFT_CAGE_ARCS +
        (this.reducedMotion ? Math.PI / 4 : snapStep * 0.55 + cab.net * 0.9);
      const lift = (0.78 + ((i + snapStep) % 2) * 0.38) * sy;
      const pitch = this.reducedMotion ? 0.2 : Math.sin(snapStep * 4.1 + i * 2.7) * 0.55;
      const roll = this.reducedMotion ? 0.15 : Math.cos(snapStep * 6.3 + i * 1.9) * 0.65;

      this.pos.set(
        cab.x + Math.cos(angle) * orbitR,
        cab.z + lift,
        -cab.y + Math.sin(angle) * orbitR,
      );
      this.euler.set(pitch, -angle, roll, "YXZ");
      this.quat.setFromEuler(this.euler);
      this.scale.set(arcScale * 1.15, arcScale * 0.95, arcScale * 0.95);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.driftArcs.pushMatrix(this.mat);
    }
  }

  private drawOverdrive(
    cab: PowerCabInput,
    yaw: number,
    sx: number,
    sy: number,
    time: number,
  ): void {
    let trail = this.overdriveTrails.get(cab.net);
    if (!trail) {
      trail = [];
      this.overdriveTrails.set(cab.net, trail);
    }
    const last = trail[trail.length - 1];
    if (
      !last ||
      time < last.time ||
      time - last.time >= 0.02 ||
      Math.hypot(cab.x - last.x, cab.y - last.y) >= 0.25
    ) {
      if (last && time < last.time) trail.length = 0;
      trail.push({ x: cab.x, y: cab.y, z: cab.z, yaw, time });
    }
    while (trail.length > 2 && time - trail[0]!.time > OVERDRIVE_MAX_HISTORY) {
      trail.shift();
    }

    const echoCount = this.reducedMotion ? 2 : OVERDRIVE_ECHO_DELAYS.length;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);

    for (let k = 0; k < echoCount; k++) {
      const targetTime = time - OVERDRIVE_ECHO_DELAYS[k]!;
      const sampled = this.sampleTrail(trail, targetTime);
      const moved = sampled ? Math.hypot(cab.x - sampled.x, cab.y - sampled.y) : 0;

      let ex: number;
      let ey: number;
      let ez: number;
      let eyaw: number;
      if (sampled && moved >= 0.85 * sx) {
        ex = sampled.x;
        ey = sampled.y;
        ez = sampled.z;
        eyaw = sampled.yaw;
      } else {
        const back = OVERDRIVE_ECHO_FALLBACK_DIST[k]! * sx;
        ex = cab.x - cos * back;
        ey = cab.y - sin * back;
        ez = cab.z;
        eyaw = yaw;
      }

      const echoScale = OVERDRIVE_ECHO_SCALES[k]!;
      this.mat
        .makeTranslation(ex, ez + 0.04, -ey)
        .multiply(this.step.makeRotationY(eyaw))
        .multiply(this.step.makeScale(sx * echoScale, sy * echoScale, sx * echoScale));
      this.overdriveGhosts.pushMatrix(this.mat, OVERDRIVE_ECHO_COLORS[k]!);
    }
  }

  private sampleTrail(trail: readonly TrailSample[], targetTime: number): TrailSample | undefined {
    if (trail.length < 2) return undefined;
    for (let i = trail.length - 1; i > 0; i--) {
      const newer = trail[i]!;
      const older = trail[i - 1]!;
      if (older.time <= targetTime && targetTime <= newer.time) {
        const span = newer.time - older.time;
        const t = span > 1e-5 ? (targetTime - older.time) / span : 0;
        const deltaYaw = Math.atan2(
          Math.sin(newer.yaw - older.yaw),
          Math.cos(newer.yaw - older.yaw),
        );
        return {
          x: older.x + (newer.x - older.x) * t,
          y: older.y + (newer.y - older.y) * t,
          z: older.z + (newer.z - older.z) * t,
          yaw: older.yaw + deltaYaw * t,
          time: targetTime,
        };
      }
    }
    return trail[0];
  }

  private drawTubeExpress(
    cab: PowerCabInput,
    yaw: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
  ): void {
    const sx = morph.scaleXZ * (morph.busVisible ? 1.45 : 1);
    const sy = morph.scaleY * (morph.busVisible ? 1.55 : 1);
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(motion * 14 + cab.net) * 0.035;

    this.mat
      .makeTranslation(cab.x, cab.z, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeScale(sx * pulse, sy, sx * pulse));
    this.tubeNoses.pushMatrix(this.mat);

    const groundY = this.groundHeight(cab.x, cab.y);
    const scroll = this.reducedMotion ? 0 : -(fract(motion * 6.5) * 1.45);
    this.mat
      .makeTranslation(cab.x, groundY + 0.06, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeTranslation(scroll * sx, 0, 0))
      .multiply(this.step.makeScale(sx, 1, sx));
    this.tubeRails.pushMatrix(this.mat);
  }

  private drawRoyalEscort(
    cab: PowerCabInput,
    yaw: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
  ): void {
    const sx = morph.scaleXZ;
    const sy = morph.scaleY;

    for (const side of [-1, 1] as const) {
      const hoverBob = this.reducedMotion
        ? 0.06
        : 0.06 + Math.sin(motion * 6 + cab.net + side) * 0.06;
      this.mat
        .makeTranslation(cab.x, cab.z + hoverBob, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(
          this.step.makeTranslation(
            -ITEMS.royalEscort.wingBack,
            0,
            ITEMS.royalEscort.wingSide * side,
          ),
        );
      this.royalEscorts.pushMatrix(this.mat);
    }

    const strobe = !this.reducedMotion && Math.floor(motion * 7) % 2 === 0;
    const leadColor = strobe ? ESCORT_RED : ESCORT_BLUE;
    const trailColor = strobe ? ESCORT_BLUE : ESCORT_RED;
    const prowScale = morph.busVisible ? 1.5 : sx;
    const bob = this.reducedMotion ? 0 : Math.sin(motion * 8 + cab.net) * 0.05;

    this.mat
      .makeTranslation(cab.x, cab.z + bob, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeScale(prowScale, Math.max(0.8, sy), prowScale));
    this.escortProws.pushMatrix(this.mat, leadColor);

    this.mat
      .makeTranslation(cab.x, cab.z + bob, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeTranslation(0.75 * prowScale, 0, 0))
      .multiply(this.step.makeScale(prowScale * 0.78, Math.max(0.7, sy * 0.85), prowScale * 0.78));
    this.escortProws.pushMatrix(this.mat, trailColor);

    const fenderX = (morph.busVisible ? 4.1 : 1.72) * sx;
    const fenderY = (morph.busVisible ? 1.52 : 1.02) * sy;
    const fenderZ = (morph.busVisible ? 1.22 : 1.02) * sx;
    const flagScale = Math.max(1.0, sx * 1.35);
    for (const side of [-1, 1] as const) {
      const flutter = this.reducedMotion ? 0 : Math.sin(motion * 15 + side * 1.8 + cab.net) * 0.22;
      this.mat
        .makeTranslation(cab.x, cab.z, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(this.step.makeTranslation(fenderX, fenderY, side * fenderZ))
        .multiply(this.step.makeRotationY(flutter))
        .multiply(this.step.makeScale(flagScale, flagScale, flagScale));
      this.escortPennants.pushMatrix(this.mat);
    }
  }

  private drawRc(cab: PowerCabInput, yaw: number, roofY: number, sx: number, motion: number): void {
    const speed = Math.hypot(cab.vx, cab.vy);
    const leanBack = this.reducedMotion ? 0.08 : 0.06 + Math.min(0.32, speed * 0.011);
    const wobble = this.reducedMotion ? 0 : Math.sin(motion * 9 + cab.net) * 0.08;

    this.mat
      .makeTranslation(cab.x, cab.z, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeTranslation(-0.22 * sx, roofY * 0.94, 0))
      .multiply(this.step.makeRotationZ(leanBack + wobble));
    this.rcAntennas.pushMatrix(this.mat);

    this.tipPos.copy(RC_TIP_LOCAL).applyMatrix4(this.mat);

    for (let k = 0; k < RC_WAVES; k++) {
      const p = this.reducedMotion
        ? 0.25 + k * 0.3
        : fract(motion * 1.15 + k / RC_WAVES + cab.net * 0.23);
      const ringScale = 0.85 + p * 3.1;
      const fade = smoothstep(0, 0.15, p) * (1 - smoothstep(0.65, 1, p));
      this.color.copy(RC_WAVE_COLOR).multiplyScalar(fade);
      this.rcWaves.push(
        this.tipPos.x,
        this.tipPos.y + p * 0.65,
        this.tipPos.z,
        0,
        ringScale,
        this.color,
      );
    }
  }

  private drawSuperBumper(
    cab: PowerCabInput,
    yaw: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
  ): void {
    const sx = morph.scaleXZ * (morph.busVisible ? 1.48 : 1);
    const sy = morph.scaleY * (morph.busVisible ? 1.35 : 1);
    const breathe = this.reducedMotion ? 1 : 1 + Math.sin(motion * 9.5 + cab.net) * 0.045;
    const puffY = this.reducedMotion ? 1 : 1 - Math.sin(motion * 9.5 + cab.net) * 0.03;

    this.mat
      .makeTranslation(cab.x, cab.z, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeScale(sx * breathe, sy * puffY, sx * breathe));
    this.superBumpers.pushMatrix(this.mat);
  }

  private drawOily(cab: PowerCabInput, yaw: number, sx: number, sy: number, motion: number): void {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const speed = Math.hypot(cab.vx, cab.vy);
    const flingRate = 1.65 + Math.min(2.6, speed * 0.11);
    const dropBase = Math.max(0.65, sx);

    for (let w = 0; w < OILY_WHEEL_OFFSETS.length; w++) {
      const [lx, lz] = OILY_WHEEL_OFFSETS[w]!;
      const wx = cab.x + (lx * cos + lz * sin) * sx;
      const wz = -cab.y + (-lx * sin + lz * cos) * sx;

      // Glistening black crude-oil coating clinging directly to the tyre rim.
      const pulse = this.reducedMotion ? 1 : 0.9 + 0.14 * Math.sin(motion * 7 + w * 1.7 + cab.net);
      this.oilyDrops.push(wx, cab.z + 0.24 * sy, wz, motion * 2 + w, 0.44 * dropBase * pulse);

      // Three staggered sleek glossy black oil droplets flinging upward and backward off each spinning tyre.
      for (let d = 0; d < 3; d++) {
        const p = this.reducedMotion
          ? 0.2 + d * 0.28
          : fract(motion * flingRate + w * 0.23 + d / 3 + cab.net * 0.17);
        const backDist = (0.25 + p * (0.95 + Math.min(1.3, speed * 0.055))) * sx;
        const sideSign = lz >= 0 ? 1 : -1;
        const sideDrift = sideSign * (0.06 + p * 0.18) * sx;
        const localX = lx * sx - backDist;
        const localZ = lz * sx + sideDrift;
        const px = cab.x + localX * cos + localZ * sin;
        const pz = -cab.y - localX * sin + localZ * cos;
        const arcY = (0.18 + Math.sin(p * Math.PI) * (0.34 + (d % 2) * 0.16)) * sy;
        const rScale = (1 - p * 0.58) * (0.32 + (d % 2) * 0.13) * dropBase;
        if (rScale < 0.05) continue;

        this.pos.set(px, cab.z + arcY, pz);
        this.euler.set(motion * 4 + w, yaw + d * 1.1, p * 2.8, "YXZ");
        this.quat.setFromEuler(this.euler);
        // Stretch droplets slightly along the spray arc so they look like flying liquid splashes.
        this.scale.set(rScale * 1.45, rScale * 0.72, rScale * 0.72);
        this.mat.compose(this.pos, this.quat, this.scale);
        this.oilyDrops.pushMatrix(this.mat);
      }
    }
  }

  private drawSoapy(cab: PowerCabInput, sx: number, sy: number, motion: number): void {
    for (let i = 0; i < SOAPY_BUBBLES; i++) {
      const p = this.reducedMotion
        ? (i + 0.5) / SOAPY_BUBBLES
        : fract(motion * 0.55 + i / SOAPY_BUBBLES + cab.net * 0.19);
      const angle = (i * Math.PI * 2) / SOAPY_BUBBLES + motion * 1.4 + cab.net;
      const radius = (1.85 + (i % 3) * 0.42 + Math.sin(p * Math.PI * 2) * 0.2) * sx;
      const height = (0.3 + p * 2.15) * sy;
      const pop = smoothstep(0, 0.12, p) * (1 - smoothstep(0.88, 1, p));
      const bubbleScale = (0.58 + (i % 3) * 0.34) * pop * Math.max(0.7, sx);
      if (bubbleScale < 0.04) continue;

      this.pos.set(
        cab.x + Math.cos(angle) * radius,
        cab.z + height,
        -cab.y + Math.sin(angle) * radius,
      );
      this.euler.set(motion * 0.9 + i, motion * 1.3 + i * 2.1, 0, "YXZ");
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(bubbleScale);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.soapyBubbles.pushMatrix(this.mat);
    }
  }

  private drawPinball(
    cab: PowerCabInput,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
  ): void {
    const orbitR = (morph.busVisible ? 4.8 : 2.65) * morph.scaleXZ;
    const height = (morph.busVisible ? 1.85 : 0.96) * morph.scaleY;
    const bumperScale = Math.max(0.7, Math.min(1.45, morph.scaleXZ * (morph.busVisible ? 1.3 : 1)));

    for (let i = 0; i < PINBALL_BUMPERS; i++) {
      const angle =
        Math.PI / 4 +
        (i * Math.PI * 2) / PINBALL_BUMPERS +
        motion * 2.5 +
        (this.reducedMotion ? 0 : cab.net * 0.8);
      const bob = this.reducedMotion ? 0 : Math.sin(motion * 6 + i * 1.57 + cab.net) * 0.1;
      const pulse = this.reducedMotion ? 1 : 1 + Math.sin(motion * 10 + i * 1.2) * 0.06;

      this.pos.set(
        cab.x + Math.cos(angle) * orbitR,
        cab.z + height + bob,
        -cab.y + Math.sin(angle) * orbitR,
      );
      // Tilt slightly outward like living pop-bumper caps framing the cab.
      this.euler.set(0.24, Math.PI / 2 - angle + motion * 3.2, 0, "YXZ");
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(bumperScale * pulse);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.pinballBumpers.pushMatrix(this.mat);
    }
  }

  private drawSirenPlow(
    cab: PowerCabInput,
    yaw: number,
    roofY: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
  ): void {
    const sx = morph.scaleXZ * (morph.busVisible ? 1.45 : 1);
    const sy = morph.scaleY * (morph.busVisible ? 1.35 : 1);
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(motion * 11 + cab.net) * 0.04;

    // 1. Holographic crimson energy ram-wedge ahead of the front bumper.
    this.mat
      .makeTranslation(cab.x, cab.z, -cab.y)
      .multiply(this.step.makeRotationY(yaw))
      .multiply(this.step.makeScale(sx * pulse, sy, sx * pulse));
    this.sirenWedges.pushMatrix(this.mat);

    // 2. Twin flashing holographic rooftop emergency strobes (crimson / amber).
    const flash = !this.reducedMotion && Math.floor(motion * 9) % 2 === 0;
    const beaconScale = Math.max(0.75, morph.scaleXZ);
    for (const side of [-1, 1] as const) {
      const isLeft = side < 0;
      const active = isLeft ? flash : !flash;
      const baseColor = isLeft ? SIREN_RED : SIREN_AMBER;
      this.color.copy(baseColor).multiplyScalar(this.reducedMotion ? 0.85 : active ? 1.0 : 0.32);
      const beamYaw = this.reducedMotion ? 0 : motion * 6.5 * side;
      this.mat
        .makeTranslation(cab.x, cab.z, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(this.step.makeTranslation(0.1 * morph.scaleXZ, roofY + 0.14, side * 0.46 * sx))
        .multiply(this.step.makeRotationY(beamYaw))
        .multiply(this.step.makeScale(beaconScale, beaconScale, beaconScale));
      this.sirenStrobes.pushMatrix(this.mat, this.color);
    }
  }

  private drawHyper(
    cab: PowerCabInput,
    yaw: number,
    morph: Pick<MorphPose, "busVisible" | "scaleXZ" | "scaleY">,
    motion: number,
    hyperGrip: boolean,
  ): void {
    const sx = morph.scaleXZ * (morph.busVisible ? 1.45 : 1);
    const sy = morph.scaleY * (morph.busVisible ? 1.55 : 1);

    // Two staggered holographic cyan Mach-cone shock shells pulsing backward.
    for (let k = 0; k < 2; k++) {
      const p = this.reducedMotion
        ? 0.25 + k * 0.45
        : fract(motion * 2.6 + k * 0.5 + cab.net * 0.2);
      const back = -p * 1.15 * sx;
      const swell = 0.92 + p * 0.24;
      const fade = smoothstep(0, 0.15, p) * (1 - smoothstep(0.6, 1, p));
      this.color.copy(k === 0 ? HYPER_CYAN : HYPER_LIGHT).multiplyScalar(0.35 + 0.65 * fade);
      this.mat
        .makeTranslation(cab.x, cab.z, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(this.step.makeTranslation(back, 0, 0))
        .multiply(this.step.makeScale(sx * swell, sy, sx * swell));
      this.hyperWings.pushMatrix(this.mat, this.color);
    }

    // Hyper Grip (claimer perk) adds a bright outer gold holographic wing fin!
    if (hyperGrip) {
      const shimmer = this.reducedMotion ? 0.95 : 0.78 + 0.22 * Math.sin(motion * 10 + cab.net);
      this.color.copy(HYPER_GOLD).multiplyScalar(shimmer);
      this.mat
        .makeTranslation(cab.x, cab.z, -cab.y)
        .multiply(this.step.makeRotationY(yaw))
        .multiply(this.step.makeTranslation(-0.25 * sx, 0.18 * sy, 0))
        .multiply(this.step.makeScale(sx * 1.16, sy * 1.1, sx * 1.16));
      this.hyperWings.pushMatrix(this.mat, this.color);
    }
  }

  private drawLowGrav(cab: PowerCabInput, sx: number, sy: number, motion: number): void {
    for (let i = 0; i < LOW_GRAV_ROCKS; i++) {
      const seed = i * 2.17 + cab.net * 0.9;
      const angle = (i * Math.PI * 2) / LOW_GRAV_ROCKS + motion * 0.85 + seed * 0.3;
      const radius = (2.25 + (i % 3) * 0.42) * sx;
      const bob = this.reducedMotion ? 0 : Math.sin(motion * 2.2 + seed * 1.7) * 0.35;
      const height = (0.72 + (i % 3) * 0.55 + bob) * sy;
      const rockScale = (0.72 + (i % 3) * 0.24) * Math.max(0.7, sx);

      this.pos.set(
        cab.x + Math.cos(angle) * radius,
        cab.z + height,
        -cab.y + Math.sin(angle) * radius,
      );
      this.euler.set(motion * 1.1 + seed, motion * 1.5 + seed * 2, motion * 0.8, "YXZ");
      this.quat.setFromEuler(this.euler);
      this.scale.setScalar(rockScale);
      this.mat.compose(this.pos, this.quat, this.scale);
      this.lowGravRocks.pushMatrix(this.mat);
    }
  }

  private layer(
    geometry: BufferGeometry,
    material: Material | Material[],
    options: ConstructorParameters<typeof InstanceLayer>[3],
  ): InstanceLayer {
    this.owned.push(geometry);
    const layer = new InstanceLayer(this.root, geometry, material, options);
    this.layers.push(layer);
    return layer;
  }

  private own<T extends { dispose(): void }>(resource: T): T {
    this.owned.push(resource);
    return resource;
  }
}
