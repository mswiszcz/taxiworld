import {
  BoxGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from "three";
import { cabBuildSchema, type PodiumEntry } from "@taxiworld/shared";
import { cabLook, type HornVariant } from "../game/cabLook.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import {
  PODIUM_SLOTS,
  podiumCameraShot,
  podiumCarDriftPose,
  type PodiumAnchor,
  type PodiumSlot,
} from "../game/podiumLayout.ts";
import { toScene } from "./coords.ts";
import { LEVEL_GROUND } from "./groundTilt.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { buildCar, type CarRig } from "./models/car.ts";
import { isModelLoaded, loadModelFile } from "./models/library.ts";
import { Particles } from "./particles.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { ShockRings } from "./vfx/shockRings.ts";
import { SkidMarks } from "./vfx/skidMarks.ts";
import { SparkStreaks, type SparkTone } from "./vfx/sparkStreaks.ts";

const PLINTH_COLOR = "#1e293b";
const SKIRT_COLOR = "#0f172a";
const CARPET_COLOR = "#991b1b";
const CARPET_TRIM_COLOR = "#f59e0b";
const BRASS_COLOR = "#fbbf24";
const CONFETTI_COUNT = 180;
const CANNON_CONFETTI_COUNT = 60;
const CANNON_BURST_SECONDS = 1.8;
const HOP_SECONDS = 0.42;
const HOP_HEIGHT = 0.32;
const CONFETTI_COLORS = ["#ffc21a", "#3dff7a", "#38bdf8", "#fb7185", "#ffffff"];
const FIREWORK_PALETTES: readonly (readonly string[])[] = [
  ["#ffc21a", "#fff3b0", "#ff7a10"],
  ["#38bdf8", "#a5f3fc", "#ffffff"],
  ["#fb7185", "#f472b6", "#fef08a"],
  ["#3dff7a", "#bbf7d0", "#ffffff"],
];
const TIRE_SMOKE_COLORS = ["#cfd8e3", "#e2e8f0"] as const;
const PAPARAZZI_FLASH_COLORS = ["#ffffff", "#e0f7ff"] as const;
const SKID_CAPACITY = 240;
const SPARK_CAPACITY = 180;
const RING_CAPACITY = 8;
const PARTICLE_CAPACITY = 1024;
const HDR_COLLAR_BOOST = 1.85;
const RANK_SPARK_TONES: readonly SparkTone[] = [2, 1, 0];

export interface PodiumAudioCallbacks {
  onDriftStart?: (rank: 1 | 2 | 3) => void;
  onCarSettle?: (rank: 1 | 2 | 3, horn: HornVariant) => void;
  onFirework?: () => void;
}

interface ConfettiPiece {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  swayFreq: number;
  phase: number;
  spinSpeed: number;
  cannonSide: -1 | 1;
  vx: number;
  vy: number;
  vz: number;
}

export interface MountedWinner {
  slot: PodiumSlot;
  playerRoot: Group;
  carRoot: Group;
  figure: PersonaFigure | undefined;
  rig: CarRig | undefined;
  horn: HornVariant;
  lamps: readonly CarLamp[];
  wasStarted: boolean;
  wasSettled: boolean;
  hopTimer: number;
  nextCelebrateAt: number;
}

function victoryPlaque(
  slot: PodiumSlot,
  entry: PodiumEntry,
  owned: { dispose(): void }[],
): Mesh | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 160;
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  context.fillStyle = "#0b1224";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = slot.color;
  context.lineWidth = 10;
  context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = slot.color;
  context.font = "900 44px sans-serif";
  context.fillText(`#${slot.rank}`, canvas.width / 2, 38);

  const label = entry.name.trim().slice(0, 12).toUpperCase() || `DRIVER #${slot.rank}`;
  context.fillStyle = "#f8fafc";
  context.font = "800 28px sans-serif";
  context.fillText(label, canvas.width / 2, 86);

  context.fillStyle = "#4ade80";
  context.font = "900 32px sans-serif";
  context.fillText(`£${Math.round(entry.money).toLocaleString("en-US")}`, canvas.width / 2, 128);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const width = slot.rank === 1 ? 1.55 : 1.32;
  const height = Math.min(slot.rank === 1 ? 0.72 : 0.62, Math.max(0.24, slot.height - 0.16));
  const geometry = new PlaneGeometry(width, height);
  const material = new MeshBasicMaterial({ map: texture });
  owned.push(texture, geometry, material);
  return new Mesh(geometry, material);
}

function checkerTexture(owned: { dispose(): void }[]): CanvasTexture | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  const size = 32;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      context.fillStyle = (row + col) % 2 === 0 ? "#111827" : "#facc15";
      context.fillRect(col * size, row * size, size, size);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  owned.push(texture);
  return texture;
}

function buildCrown(owned: { dispose(): void }[]): Group {
  const crown = new Group();
  crown.name = "champion-crown";

  const goldMat = new MeshStandardMaterial({
    color: "#ffd026",
    emissive: "#a16207",
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.85,
  });
  const capMat = new MeshStandardMaterial({
    color: CARPET_COLOR,
    roughness: 0.78,
    metalness: 0.08,
  });
  const gemMat = new MeshBasicMaterial({ color: new Color(2.4, 2.1, 0.9) });

  const bandGeo = new TorusGeometry(0.27, 0.06, 8, 8);
  bandGeo.rotateX(Math.PI / 2);
  const band = new Mesh(bandGeo, goldMat);

  const capGeo = new CylinderGeometry(0.23, 0.23, 0.14, 8);
  const cap = new Mesh(capGeo, capMat);
  cap.position.y = 0.06;

  const spikeGeo = new ConeGeometry(0.085, 0.24, 4);
  const gemGeo = new SphereGeometry(0.036, 8, 6);
  crown.add(band, cap);

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const sx = Math.cos(angle) * 0.24;
    const sz = Math.sin(angle) * 0.24;
    const spike = new Mesh(spikeGeo, goldMat);
    spike.position.set(sx, 0.17, sz);
    spike.rotation.z = -Math.cos(angle) * 0.22;
    spike.rotation.x = Math.sin(angle) * 0.22;
    const gem = new Mesh(gemGeo, gemMat);
    gem.position.set(sx * 1.08, 0.28, sz * 1.08);
    crown.add(spike, gem);
  }

  owned.push(goldMat, capMat, gemMat, bandGeo, capGeo, spikeGeo, gemGeo);
  return crown;
}

function seededUnit(seed: number): number {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * In-world 3D #2 · #1 · #3 Westminster podium mounted directly into the active city scene.
 * Players stand on stepped plinths in front of Big Ben while their driverless cabs drift into place behind them.
 */
export class PodiumStage {
  readonly root = new Group();
  readonly worldOrigin = new Vector3();
  readonly winners: MountedWinner[] = [];
  readonly crown: Group | undefined;
  readonly sparks = new SparkStreaks(SPARK_CAPACITY);
  readonly rings: ShockRings;

  private readonly owned: { dispose(): void }[] = [];
  private readonly skids = new SkidMarks(SKID_CAPACITY);
  private readonly particles: Particles | undefined;
  private readonly halos: LampHalos | undefined;
  private readonly confettiMesh: InstancedMesh;
  private readonly confetti: ConfettiPiece[] = [];
  private readonly dummy = new Object3D();
  private readonly localCam = new Vector3();
  private readonly worldCam = new Vector3();
  private readonly worldTarget = new Vector3();
  private elapsed = 0;
  private activeDriftSlip = 0;
  private cameraKick = 0;
  private fovPunch = 0;
  private twinSalvoFired = false;
  private nextFireworkAt = 1.15;
  private fireworkIndex = 0;
  private nextFlashAt = 0.35;
  private flashIndex = 0;
  private disposed = false;

  constructor(
    entries: readonly PodiumEntry[],
    anchor: PodiumAnchor,
    private readonly kit: PersonaKit | undefined,
    private readonly reducedMotion: boolean,
    worldParent?: Object3D,
    private readonly audio?: PodiumAudioCallbacks,
  ) {
    this.root.name = "westminster-podium";
    toScene(anchor.x, anchor.y, anchor.z, this.worldOrigin);
    this.root.position.copy(this.worldOrigin);
    this.root.rotation.y = anchor.rotationY;

    this.rings = new ShockRings(reducedMotion, RING_CAPACITY);
    if (worldParent) this.halos = new LampHalos(worldParent);
    this.particles = typeof document === "undefined" ? undefined : new Particles(PARTICLE_CAPACITY);

    this.buildCarpetStage();
    this.buildStanchions();
    this.buildPylons();

    const plinthBaseMat = new MeshStandardMaterial({
      color: PLINTH_COLOR,
      roughness: 0.72,
      metalness: 0.2,
    });
    const skirtMat = new MeshStandardMaterial({
      color: SKIRT_COLOR,
      roughness: 0.8,
      metalness: 0.15,
    });
    this.owned.push(plinthBaseMat, skirtMat);

    this.root.add(this.skids.mesh, this.sparks.mesh, this.rings.mesh);
    if (this.particles) this.root.add(this.particles.points);

    const topThree = entries.slice(0, 3);
    topThree.forEach((entry, index) => {
      const slot = PODIUM_SLOTS[index]!;
      this.buildPlinth(slot, entry, plinthBaseMat, skirtMat);

      const playerRoot = new Group();
      playerRoot.position.set(slot.x, slot.height, slot.z);
      playerRoot.rotation.y = slot.playerYaw;
      this.root.add(playerRoot);

      const figure = this.kit
        ? new PersonaFigure(
            parsedPersona(entry.persona),
            { pose: "idle", detail: "full", idle: slot.idleClip, idleTime: index * 0.45 },
            this.kit,
          )
        : undefined;
      if (figure) {
        playerRoot.add(figure.root);
        if (this.reducedMotion) figure.celebrate();
      }

      if (slot.rank === 1) {
        const crown = buildCrown(this.owned);
        crown.position.set(slot.x, slot.height + 2.42, slot.z);
        this.root.add(crown);
        (this as { crown: Group | undefined }).crown = crown;
      }

      const carRoot = new Group();
      const initialPose = podiumCarDriftPose(slot, 0, this.reducedMotion);
      carRoot.position.set(initialPose.x, 0, initialPose.z);
      carRoot.rotation.y = initialPose.yaw;
      carRoot.visible = initialPose.visible;
      this.root.add(carRoot);

      const parsed = cabBuildSchema.safeParse(entry.build);
      const look = cabLook(parsed.success ? parsed.data : undefined);

      const winner: MountedWinner = {
        slot,
        playerRoot,
        carRoot,
        figure,
        rig: undefined,
        horn: look.horn,
        lamps: [],
        wasStarted: this.reducedMotion,
        wasSettled: this.reducedMotion,
        hopTimer: 0,
        nextCelebrateAt: slot.driftDelay + slot.driftDuration + 0.6 + index * 0.4,
      };
      this.winners.push(winner);
      this.mountCar(winner, entry);
      if (!isModelLoaded(entry.car)) {
        void loadModelFile(entry.car).then(() => {
          if (!this.disposed) this.mountCar(winner, entry);
        });
      }
    });

    const confettiGeo = new PlaneGeometry(0.16, 0.28);
    const confettiMat = new MeshBasicMaterial({ color: "#ffffff", side: 2 });
    this.owned.push(confettiGeo, confettiMat);
    this.confettiMesh = new InstancedMesh(confettiGeo, confettiMat, CONFETTI_COUNT);
    this.confettiMesh.frustumCulled = false;

    const tint = new Color();
    for (let i = 0; i < CONFETTI_COUNT; i++) {
      const cannonSide: -1 | 1 = i % 2 === 0 ? -1 : 1;
      const spreadX = (seededUnit(i * 7 + 1) - 0.5) * 3.5;
      this.confetti.push({
        x: (seededUnit(i * 3 + 1) - 0.5) * 14,
        y: 1 + seededUnit(i * 3 + 2) * 7.5,
        z: -5 + seededUnit(i * 3 + 3) * 9,
        fallSpeed: 1.2 + seededUnit(i * 5 + 1) * 1.4,
        swayFreq: 1.5 + seededUnit(i * 5 + 2) * 2.0,
        phase: seededUnit(i * 5 + 3) * Math.PI * 2,
        spinSpeed: 2.0 + seededUnit(i * 5 + 4) * 3.0,
        cannonSide,
        vx: -cannonSide * (2.6 + seededUnit(i * 7 + 2) * 3.4) + spreadX * 0.35,
        vy: 5.5 + seededUnit(i * 7 + 3) * 4.5,
        vz: (seededUnit(i * 7 + 4) - 0.5) * 3.2,
      });
      tint.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]!);
      this.confettiMesh.setColorAt(i, tint);
    }
    this.confettiMesh.instanceColor!.needsUpdate = true;
    this.syncConfetti(0);
    this.root.add(this.confettiMesh);
    this.root.updateMatrixWorld(true);
  }

  get driftSlip(): number {
    return this.activeDriftSlip;
  }

  private buildCarpetStage(): void {
    const borderGeo = new PlaneGeometry(9.0, 5.1);
    const borderMat = new MeshStandardMaterial({
      color: CARPET_TRIM_COLOR,
      roughness: 0.45,
      metalness: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const border = new Mesh(borderGeo, borderMat);
    border.rotation.x = -Math.PI / 2;
    border.position.set(0, 0.02, 2.25);
    border.receiveShadow = true;

    const carpetGeo = new PlaneGeometry(8.6, 4.7);
    const carpetMat = new MeshStandardMaterial({
      color: CARPET_COLOR,
      roughness: 0.88,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const carpet = new Mesh(carpetGeo, carpetMat);
    carpet.rotation.x = -Math.PI / 2;
    carpet.position.set(0, 0.03, 2.25);
    carpet.receiveShadow = true;

    this.owned.push(borderGeo, borderMat, carpetGeo, carpetMat);
    this.root.add(border, carpet);
  }

  private buildStanchions(): void {
    const brassMat = new MeshStandardMaterial({
      color: BRASS_COLOR,
      roughness: 0.25,
      metalness: 0.82,
    });
    const ropeMat = new MeshStandardMaterial({
      color: CARPET_COLOR,
      roughness: 0.82,
      metalness: 0.05,
    });
    const baseGeo = new CylinderGeometry(0.18, 0.2, 0.06, 12);
    const postGeo = new CylinderGeometry(0.038, 0.045, 0.88, 10);
    const capGeo = new SphereGeometry(0.068, 10, 8);
    const ropeGeo = new CylinderGeometry(0.028, 0.028, 1.9, 8);
    ropeGeo.rotateX(Math.PI / 2);
    this.owned.push(brassMat, ropeMat, baseGeo, postGeo, capGeo, ropeGeo);

    const zRows = [0.6, 2.5, 4.4];
    for (const side of [-1, 1] as const) {
      const x = side * 4.25;
      for (const z of zRows) {
        const base = new Mesh(baseGeo, brassMat);
        base.position.set(x, 0.05, z);
        const post = new Mesh(postGeo, brassMat);
        post.position.set(x, 0.49, z);
        post.castShadow = true;
        const cap = new Mesh(capGeo, brassMat);
        cap.position.set(x, 0.95, z);
        this.root.add(base, post, cap);
      }
      for (let i = 0; i < zRows.length - 1; i++) {
        const rope = new Mesh(ropeGeo, ropeMat);
        rope.position.set(x, 0.78, (zRows[i]! + zRows[i + 1]!) / 2);
        this.root.add(rope);
      }
    }
  }

  private buildPylons(): void {
    const pillarGeo = new BoxGeometry(0.55, 3.5, 0.55);
    const pillarMat = new MeshStandardMaterial({
      color: SKIRT_COLOR,
      roughness: 0.65,
      metalness: 0.25,
    });
    const bandGeo = new BoxGeometry(0.59, 0.56, 0.59);
    const checkTex = checkerTexture(this.owned);
    const bandMat = new MeshStandardMaterial({
      color: checkTex ? "#ffffff" : CARPET_TRIM_COLOR,
      map: checkTex ?? null,
      roughness: 0.45,
      metalness: 0.15,
    });
    const stripGeo = new BoxGeometry(0.09, 2.55, 0.09);
    const stripMat = new MeshBasicMaterial({ color: new Color(2.2, 1.7, 0.35) });
    const cannonGeo = new CylinderGeometry(0.11, 0.14, 0.52, 10);
    const cannonMat = new MeshStandardMaterial({
      color: BRASS_COLOR,
      roughness: 0.28,
      metalness: 0.78,
    });
    this.owned.push(
      pillarGeo,
      pillarMat,
      bandGeo,
      bandMat,
      stripGeo,
      stripMat,
      cannonGeo,
      cannonMat,
    );

    for (const side of [-1, 1] as const) {
      const pylon = new Group();
      pylon.position.set(side * 4.65, 0, 0.45);

      const pillar = new Mesh(pillarGeo, pillarMat);
      pillar.position.y = 1.75;
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const band = new Mesh(bandGeo, bandMat);
      band.position.y = 2.65;

      const strip = new Mesh(stripGeo, stripMat);
      strip.position.set(-side * 0.27, 1.65, 0.27);

      const cannon = new Mesh(cannonGeo, cannonMat);
      cannon.position.set(-side * 0.08, 3.55, 0);
      cannon.rotation.z = side * 0.46;

      pylon.add(pillar, band, strip, cannon);
      this.root.add(pylon);
    }
  }

  private buildPlinth(
    slot: PodiumSlot,
    entry: PodiumEntry,
    plinthBaseMat: MeshStandardMaterial,
    skirtMat: MeshStandardMaterial,
  ): void {
    const skirtGeo = new BoxGeometry(2.38, 0.14, 2.08);
    const plinthGeo = new BoxGeometry(2.15, slot.height, 1.85);
    const collarGeo = new BoxGeometry(2.21, 0.07, 1.91);
    const collarColor = new Color(slot.color).multiplyScalar(HDR_COLLAR_BOOST);
    const collarMat = new MeshBasicMaterial({ color: collarColor });
    const capGeo = new BoxGeometry(2.26, 0.09, 1.96);
    const capMat = new MeshStandardMaterial({
      color: slot.color,
      roughness: 0.3,
      metalness: 0.55,
    });
    this.owned.push(skirtGeo, plinthGeo, collarGeo, collarMat, capGeo, capMat);

    const skirt = new Mesh(skirtGeo, skirtMat);
    skirt.position.set(slot.x, 0.07, slot.z);
    skirt.receiveShadow = true;

    const plinth = new Mesh(plinthGeo, plinthBaseMat);
    plinth.position.set(slot.x, slot.height / 2, slot.z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;

    const collar = new Mesh(collarGeo, collarMat);
    collar.position.set(slot.x, Math.max(0.11, slot.height - 0.13), slot.z);

    const cap = new Mesh(capGeo, capMat);
    cap.position.set(slot.x, slot.height - 0.045, slot.z);
    cap.castShadow = true;
    cap.receiveShadow = true;

    this.root.add(skirt, plinth, collar, cap);

    const plaque = victoryPlaque(slot, entry, this.owned);
    if (plaque) {
      plaque.position.set(slot.x, Math.max(0.24, slot.height * 0.5), slot.z + 0.94);
      this.root.add(plaque);
    }
  }

  private mountCar(winner: MountedWinner, entry: PodiumEntry): void {
    if (winner.rig) {
      winner.carRoot.remove(winner.rig.root);
      winner.rig.dispose();
    }
    const parsed = cabBuildSchema.safeParse(entry.build);
    const look = cabLook(parsed.success ? parsed.data : undefined);
    const rig = buildCar(entry.car, undefined, "plain", look);
    winner.carRoot.add(rig.root);
    winner.carRoot.updateMatrixWorld(true);
    winner.lamps = carLamps(rig.root);
    for (let step = 0; step < 8; step++) {
      rig.update(1 / 60, {
        forward: 0,
        heading: winner.carRoot.rotation.y,
        z: 0,
        steer: 0,
        braking: false,
        reversing: false,
        airborne: false,
        drifting: false,
        ground: LEVEL_GROUND,
      });
    }
    winner.rig = rig;
  }

  private emitDriftMarks(winner: MountedWinner, index: number, slip: number, yaw: number): void {
    const rig = winner.rig;
    if (!rig) return;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const rear = -rig.halfLength * 0.62;
    const track = rig.halfWidth * 0.78;
    const baseX = winner.carRoot.position.x + cos * rear;
    const baseZ = winner.carRoot.position.z - sin * rear;
    const tone = RANK_SPARK_TONES[index] ?? 0;

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const wx = baseX + sin * sign * track;
      const wz = baseZ + cos * sign * track;
      this.skids.mark(index * 2 + side, wx, 0.01, wz, slip);

      for (let p = 0; p < 2; p++) {
        const shade = TIRE_SMOKE_COLORS[(index + side + p) % TIRE_SMOKE_COLORS.length]!;
        this.particles?.emit(
          wx + (Math.random() - 0.5) * 0.28,
          0.22 + p * 0.08,
          wz + (Math.random() - 0.5) * 0.28,
          (Math.random() - 0.5) * 1.6,
          1.2 + Math.random() * 1.1,
          (Math.random() - 0.5) * 1.6,
          shade,
          0.6 + Math.random() * 0.3,
          -0.06,
        );
      }

      for (let s = 0; s < 2; s++) {
        const shoot = 5.5 + Math.random() * 5.0;
        this.sparks.emit(
          wx,
          0.14,
          wz,
          -cos * shoot + (Math.random() - 0.5) * 2.8,
          2.0 + Math.random() * 2.4,
          sin * shoot + (Math.random() - 0.5) * 2.8,
          0.34 + Math.random() * 0.18,
          0.02,
          1.15,
          1.5,
          tone,
        );
      }
    }
  }

  private launchFirework(x: number, y: number, z: number, paletteIndex: number): void {
    const palette = FIREWORK_PALETTES[paletteIndex % FIREWORK_PALETTES.length]!;
    this.particles?.burst(x, y, z, 28, palette, 9.5, 1.15, 0.45);
    const tone = (paletteIndex % 3) as SparkTone;
    for (let i = 0; i < 18; i++) {
      const theta = (i / 18) * Math.PI * 2 + (paletteIndex % 5) * 0.2;
      const phi = (seededUnit(paletteIndex * 29 + i) - 0.3) * 1.1;
      const speed = 7.5 + seededUnit(paletteIndex * 31 + i) * 5.0;
      const horiz = Math.cos(phi) * speed;
      this.sparks.emit(
        x,
        y,
        z,
        Math.cos(theta) * horiz,
        Math.sin(phi) * speed + 2.5,
        Math.sin(theta) * horiz,
        0.55 + seededUnit(paletteIndex * 37 + i) * 0.25,
        0.2,
        1.8,
        2.2,
        tone,
      );
    }
  }

  private updateSpectacleEffects(): void {
    if (this.reducedMotion) return;

    if (!this.twinSalvoFired && this.elapsed >= 1.15) {
      this.twinSalvoFired = true;
      this.launchFirework(-12, 17, -30, 0);
      this.launchFirework(12, 18.5, -32, 1);
      this.nextFireworkAt = this.elapsed + 1.55;
      this.fireworkIndex = 2;
      this.audio?.onFirework?.();
    } else if (this.twinSalvoFired && this.elapsed >= this.nextFireworkAt) {
      const side = this.fireworkIndex % 2 === 0 ? -1 : 1;
      const idx = this.fireworkIndex++;
      const x = side * (9 + seededUnit(idx * 7 + 1) * 6);
      const y = 14 + seededUnit(idx * 7 + 2) * 7;
      const z = -(26 + seededUnit(idx * 7 + 3) * 10);
      this.launchFirework(x, y, z, idx);
      this.nextFireworkAt += 1.55;
      this.audio?.onFirework?.();
    }

    if (this.particles && this.elapsed >= this.nextFlashAt) {
      const idx = this.flashIndex++;
      const side = idx % 2 === 0 ? -1 : 1;
      const fx = side * (5.3 + seededUnit(idx * 11 + 1) * 1.9);
      const fy = 1.45 + seededUnit(idx * 11 + 2) * 0.5;
      const fz = 1.6 + seededUnit(idx * 11 + 3) * 3.0;
      for (let i = 0; i < 4; i++) {
        this.particles.emit(
          fx + (Math.random() - 0.5) * 0.2,
          fy + (Math.random() - 0.5) * 0.2,
          fz + (Math.random() - 0.5) * 0.2,
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 0.9,
          PAPARAZZI_FLASH_COLORS[i % PAPARAZZI_FLASH_COLORS.length]!,
          0.14,
          0,
        );
      }
      this.nextFlashAt += 0.42 + seededUnit(idx * 11 + 4) * 0.43;
    }
  }

  private syncConfetti(time: number): void {
    const cannonActive = !this.reducedMotion && time < CANNON_BURST_SECONDS;
    for (let i = 0; i < this.confetti.length; i++) {
      const piece = this.confetti[i]!;
      let x: number;
      let y: number;
      let z: number;
      if (cannonActive && i < CANNON_CONFETTI_COUNT) {
        const flight = time + (i % 6) * 0.04;
        x = piece.cannonSide * 4.65 + piece.vx * flight;
        y = Math.max(0.25, 3.55 + piece.vy * flight - 4.2 * flight * flight);
        z = 0.45 + piece.vz * flight;
      } else {
        const travel = this.reducedMotion ? 0 : time * piece.fallSpeed;
        y = 1 + ((piece.y - 1 - (travel % 7.5) + 7.5) % 7.5);
        x =
          piece.x + (this.reducedMotion ? 0 : Math.sin(time * piece.swayFreq + piece.phase) * 0.4);
        z = piece.z;
      }
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(
        this.reducedMotion ? 0.3 : time * piece.spinSpeed + piece.phase,
        this.reducedMotion ? piece.phase : time * 1.4 + piece.phase,
        0,
      );
      this.dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, camera: PerspectiveCamera, width: number, height: number): void {
    this.elapsed += dt;
    this.cameraKick *= Math.exp(-12 * dt);
    this.fovPunch *= Math.exp(-9 * dt);

    let maxSlip = 0;
    this.winners.forEach((winner, index) => {
      const pose = podiumCarDriftPose(winner.slot, this.elapsed, this.reducedMotion);
      if (!winner.wasStarted && pose.visible && !this.reducedMotion) {
        winner.wasStarted = true;
        this.audio?.onDriftStart?.(winner.slot.rank);
      }
      winner.carRoot.visible = pose.visible;
      winner.carRoot.position.set(pose.x, 0, pose.z);
      winner.carRoot.rotation.y = pose.yaw;

      winner.rig?.update(dt, {
        forward: pose.forward,
        heading: pose.yaw,
        z: 0,
        steer: pose.steer,
        braking: pose.braking,
        reversing: false,
        airborne: false,
        drifting: pose.drifting,
        ground: LEVEL_GROUND,
      });

      if (pose.drifting && winner.rig) {
        maxSlip = Math.max(maxSlip, pose.slip);
        this.emitDriftMarks(winner, index, pose.slip, pose.yaw);
      } else {
        this.skids.lift(index * 2);
        this.skids.lift(index * 2 + 1);
      }

      if (winner.hopTimer > 0) {
        winner.hopTimer = Math.max(0, winner.hopTimer - dt);
      }

      if (!winner.wasSettled && pose.settled) {
        winner.wasSettled = true;
        winner.figure?.celebrate();
        this.rings.emit(
          winner.slot.carX,
          -winner.slot.carZ,
          0.03,
          index === 0 ? 4.8 : 3.6,
          winner.slot.color,
        );
        this.particles?.burst(
          winner.slot.x,
          winner.slot.height + 1.8,
          winner.slot.z - 0.8,
          20,
          CONFETTI_COLORS,
          5.8,
          0.95,
          0.6,
        );
        if (!this.reducedMotion) {
          this.cameraKick = Math.max(this.cameraKick, index === 0 ? 0.14 : 0.09);
          this.fovPunch = Math.max(this.fovPunch, index === 0 ? 2.4 : 1.4);
          winner.hopTimer = HOP_SECONDS;
          this.audio?.onCarSettle?.(winner.slot.rank, winner.horn);
        }
      }

      if (winner.hopTimer > 0) {
        const hopPhase = 1 - winner.hopTimer / HOP_SECONDS;
        winner.playerRoot.position.y =
          winner.slot.height + Math.sin(hopPhase * Math.PI) * HOP_HEIGHT;
      } else {
        winner.playerRoot.position.y = winner.slot.height;
      }
    });

    if (this.crown) {
      this.crown.rotation.y = this.reducedMotion ? 0.4 : this.elapsed * 1.4;
      const bob = this.reducedMotion ? 0 : Math.sin(this.elapsed * 3.0) * 0.08;
      this.crown.position.y = this.winners[0]!.slot.height + 2.42 + bob;
    }

    const frame = podiumCameraShot(width, height, this.elapsed, this.reducedMotion);
    const aspect = width / Math.max(1, height);
    const targetFov = frame.fov + this.fovPunch;
    if (this.cameraNeedsUpdate(camera, targetFov, aspect)) {
      camera.fov = targetFov;
      camera.aspect = aspect;
      camera.near = 0.25;
      camera.updateProjectionMatrix();
    }
    const kickX = this.reducedMotion ? 0 : Math.sin(this.elapsed * 38) * this.cameraKick * 0.5;
    const kickY = this.reducedMotion ? 0 : this.cameraKick;
    this.worldCam.set(frame.position[0] + kickX, frame.position[1] + kickY, frame.position[2]);
    this.worldTarget.set(frame.target[0], frame.target[1], frame.target[2]);
    this.root.localToWorld(this.worldCam);
    this.root.localToWorld(this.worldTarget);
    camera.position.copy(this.worldCam);
    camera.lookAt(this.worldTarget);

    this.root.updateMatrixWorld(true);

    if (this.halos) {
      this.halos.begin(camera.position);
      for (const winner of this.winners) {
        if (!winner.carRoot.visible || !winner.rig || winner.lamps.length === 0) continue;
        const pose = podiumCarDriftPose(winner.slot, this.elapsed, this.reducedMotion);
        this.halos.push(winner.rig.body.matrixWorld, winner.lamps, pose.braking, false);
      }
      this.halos.end();
    }

    for (const winner of this.winners) {
      if (!winner.figure) continue;
      winner.figure.look(camera.position, 0.85);
      if (!this.reducedMotion && this.elapsed >= winner.nextCelebrateAt) {
        winner.nextCelebrateAt = this.elapsed + 2.4;
        winner.figure.celebrate();
      }
      winner.figure.update(dt);
    }

    this.updateSpectacleEffects();
    this.sparks.update(dt);
    this.rings.update(dt);
    this.activeDriftSlip = maxSlip;
    this.localCam.copy(camera.position);
    this.root.worldToLocal(this.localCam);
    this.particles?.update(dt, this.localCam);
    if (!this.reducedMotion) this.syncConfetti(this.elapsed);
  }

  private cameraNeedsUpdate(camera: PerspectiveCamera, fov: number, aspect: number): boolean {
    return (
      Math.abs(camera.fov - fov) > 1e-4 ||
      Math.abs(camera.aspect - aspect) > 1e-4 ||
      camera.near !== 0.25
    );
  }

  dispose(): void {
    this.disposed = true;
    this.halos?.dispose();
    this.sparks.dispose();
    this.rings.dispose();
    this.root.removeFromParent();
    for (const winner of this.winners) {
      winner.figure?.dispose();
      if (winner.rig) {
        winner.carRoot.remove(winner.rig.root);
        winner.rig.dispose();
        winner.rig = undefined;
      }
    }
    this.winners.length = 0;
    this.skids.dispose();
    this.particles?.dispose();
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
    this.root.clear();
  }
}
