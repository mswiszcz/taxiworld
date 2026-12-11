import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { cabBuildSchema, type PodiumEntry } from "@taxiworld/shared";
import { cabLook, type HornVariant } from "../game/cabLook.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import {
  ZERO_PODIUM_FLIGHT_FX,
  type PodiumFlightFx,
  type PodiumStreetFlight,
} from "../game/podiumFlight.ts";
import {
  PODIUM_SLOTS,
  PODIUM_SPECTATOR_SLOTS,
  podiumCameraShot,
  podiumCarDriftPose,
  podiumCrowdSlots,
  podiumFlightCamera,
  podiumFlightDuration,
  type PodiumAnchor,
  type PodiumCameraFlightStart,
  type PodiumCrowdSlot,
  type PodiumSlot,
  type PodiumSpectatorSlot,
} from "../game/podiumLayout.ts";
import type { EmoteTarget } from "../play/playerEmotes.ts";
import { loadModel } from "./assets.ts";
import { toScene } from "./coords.ts";
import { idleMotion, type ClipName } from "./crowdMotion.ts";
import { Figures, type Figure } from "./figures.ts";
import { LEVEL_GROUND } from "./groundTilt.ts";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";
import { buildCar, type CarRig } from "./models/car.ts";
import { isModelLoaded, loadModelFile } from "./models/library.ts";
import { reflectSky } from "./models/parts.ts";
import { Particles } from "./particles.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { withHeroRim, withStylizedWrap } from "./stylizedLighting.ts";
import { bakedAo, withVertexAo } from "./vertexAo.ts";
import { ShockRings } from "./vfx/shockRings.ts";
import { SkidMarks } from "./vfx/skidMarks.ts";
import { SparkStreaks, type SparkTone } from "./vfx/sparkStreaks.ts";

const DECK_HEIGHT = 0.14;
const STANCHION_X = 3.5;
const TRUSS_X = 6.55;
const TRUSS_Z = -0.35;
const PODIUM_CAMERA_NEAR = 0.5;
const WORLD_HIDE_DISTANCE = 55;
const CONFETTI_COUNT = 180;
const CANNON_CONFETTI_COUNT = 60;
const CANNON_BURST_SECONDS = 1.8;
const HOP_SECONDS = 0.42;
const HOP_HEIGHT = 0.34;
const COLD_SPARK_SECONDS = 3.0;
const COLD_SPARK_NOZZLES = [
  [-1.55, 0.2, 1.95],
  [1.55, 0.2, 1.95],
  [-3.85, 0.2, 0.35],
  [3.85, 0.2, 0.35],
] as const;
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
const SPARK_CAPACITY = 320;
const RING_CAPACITY = 8;
const PARTICLE_CAPACITY = 1024;
const RANK_SPARK_TONES: readonly SparkTone[] = [2, 1, 0];

export interface PodiumAudioCallbacks {
  onDriftStart?: (rank: 1 | 2 | 3) => void;
  onCarSettle?: (rank: 1 | 2 | 3, horn: HornVariant) => void;
  onFirework?: () => void;
}

export interface PodiumCameraFlight {
  start: PodiumCameraFlightStart;
  streetFlight?: PodiumStreetFlight;
  onArrive?: () => void;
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

interface SearchlightBeam {
  pivot: Group;
  baseTiltX: number;
  baseTiltZ: number;
  phase: number;
}

export interface PodiumSpectator {
  net: number;
  name: string;
  persona: string;
  bot?: boolean;
}

export interface PodiumAudienceOptions {
  spectators?: readonly PodiumSpectator[];
  groundAt?: (x: number, y: number) => number;
}

export interface MountedSpectator {
  slot: PodiumSpectatorSlot;
  root: Group;
  figure: PersonaFigure | undefined;
}

interface CrowdMemberState {
  figure: Figure;
  clip: PodiumCrowdSlot["clip"];
  phase: number;
  rate: number;
}

export interface MountedWinner {
  net: number;
  slot: PodiumSlot;
  playerRoot: Group;
  carRoot: Group;
  spotPadMat: MeshBasicMaterial;
  spotBaseColor: Color;
  figure: PersonaFigure | undefined;
  rig: CarRig | undefined;
  horn: HornVariant;
  lamps: readonly CarLamp[];
  braking: boolean;
  wasStarted: boolean;
  wasSettled: boolean;
  hopTimer: number;
  nextCelebrateAt: number;
}

let cachedPodiumSet: Object3D | undefined;
let podiumSetLoad: Promise<Object3D | undefined> | undefined;

function loadPodiumSetScene(): Promise<Object3D | undefined> {
  if (cachedPodiumSet) return Promise.resolve(cachedPodiumSet);
  if (!podiumSetLoad) {
    podiumSetLoad = loadModel("podium_set").then(
      (scene) => {
        scene.traverse((child) => {
          if (!(child instanceof Mesh)) return;
          if (!child.geometry.getAttribute("ao")) {
            child.geometry.setAttribute("ao", bakedAo(child.geometry));
          }
        });
        cachedPodiumSet = scene;
        return scene;
      },
      () => {
        podiumSetLoad = undefined;
        return undefined;
      },
    );
  }
  return podiumSetLoad;
}

/** Preloads `podium_set.glb` so Westminster stage geometry mounts immediately on shift end. */
export function preloadPodiumSet(): Promise<void> {
  return loadPodiumSetScene().then(() => undefined);
}

function victoryPlaque(
  slot: PodiumSlot,
  entry: PodiumEntry,
  owned: { dispose(): void }[],
): Mesh | undefined {
  if (typeof document === "undefined") return undefined;
  const width = slot.rank === 1 ? 1.58 : 1.34;
  const height = slot.rank === 1 ? 0.68 : slot.rank === 2 ? 0.39 : 0.19;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = slot.rank === 3 ? 108 : Math.round(512 * (height / width));
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  const grad = context.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, "#1b2848");
  grad.addColorStop(1, "#101930");
  context.fillStyle = grad;
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.strokeStyle = slot.color;
  context.lineWidth = slot.rank === 3 ? 8 : 12;
  const inset = context.lineWidth / 2;
  context.strokeRect(inset, inset, canvas.width - inset * 2, canvas.height - inset * 2);

  context.textBaseline = "middle";
  context.shadowColor = "rgba(0,0,0,0.6)";
  context.shadowBlur = 6;

  const label = entry.name.trim().slice(0, 12).toUpperCase() || `DRIVER #${slot.rank}`;
  const moneyText = `£${Math.round(entry.money).toLocaleString("en-US")}`;

  if (slot.rank === 3) {
    const midY = canvas.height / 2;
    context.textAlign = "left";
    context.fillStyle = slot.color;
    context.font = "900 44px sans-serif";
    context.fillText(`#${slot.rank}`, 24, midY);

    context.textAlign = "center";
    context.fillStyle = "#f8fafc";
    context.font = "800 34px sans-serif";
    context.fillText(label, canvas.width * 0.48, midY);

    context.textAlign = "right";
    context.fillStyle = "#4ade80";
    context.font = "900 38px sans-serif";
    context.fillText(moneyText, canvas.width - 24, midY);
  } else {
    context.textAlign = "center";
    const h = canvas.height;
    context.fillStyle = slot.color;
    context.font = `900 ${Math.round(h * 0.28)}px sans-serif`;
    context.fillText(`#${slot.rank}`, canvas.width / 2, h * 0.24);

    context.fillStyle = "#f8fafc";
    context.font = `800 ${Math.round(h * 0.21)}px sans-serif`;
    context.fillText(label, canvas.width / 2, h * 0.55);

    context.fillStyle = "#4ade80";
    context.font = `900 ${Math.round(h * 0.22)}px sans-serif`;
    context.fillText(moneyText, canvas.width / 2, h * 0.82);
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const geometry = new PlaneGeometry(width, height);
  const material = new MeshBasicMaterial({ map: texture });
  owned.push(texture, geometry, material);
  return new Mesh(geometry, material);
}

function seededUnit(seed: number): number {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * In-world 3D #2 · #1 · #3 Westminster podium mounted directly into the active city scene.
 * Players stand on sculpted octagonal plinths in front of Big Ben while their driverless cabs drift into place behind them.
 */
export class PodiumStage {
  readonly root = new Group();
  readonly worldOrigin = new Vector3();
  readonly winners: MountedWinner[] = [];
  readonly spectators: MountedSpectator[] = [];
  readonly crown: Group | undefined;
  readonly sparks = new SparkStreaks(SPARK_CAPACITY);
  readonly rings: ShockRings;

  private readonly owned: { dispose(): void }[] = [];
  private readonly skids = new SkidMarks(SKID_CAPACITY);
  private readonly particles: Particles | undefined;
  private readonly halos: LampHalos | undefined;
  private readonly confettiMesh: InstancedMesh;
  private readonly confetti: ConfettiPiece[] = [];
  private readonly crowdRoot = new Group();
  private readonly crowdFigures: Figures;
  private readonly crowdMembers: CrowdMemberState[] = [];
  private readonly crowdMotion = idleMotion();
  private readonly searchlights: SearchlightBeam[] = [];
  private readonly ledStrips: MeshBasicMaterial[] = [];
  private readonly podiumMaterials = new Map<string, MeshStandardMaterial>();
  private readonly dummy = new Object3D();
  private readonly localCam = new Vector3();
  private readonly worldCam = new Vector3();
  private readonly worldTarget = new Vector3();
  private readonly podiumFocus = new Vector3();
  private readonly worldSample = new Vector3();
  private readonly emoteWorldPos = new Vector3();
  private readonly flightDuration: number;
  private readonly usedStreetFlight: boolean;
  private readonly winnerEntries: readonly PodiumEntry[];
  private crownHalo: Object3D | undefined;
  private setMounted = false;
  private flightElapsed = 0;
  private postArrivalElapsed = 0;
  private arrived: boolean;
  private currentFlightFx: PodiumFlightFx = ZERO_PODIUM_FLIGHT_FX;
  private currentFlightDist = Infinity;
  private elapsed = 0;
  private activeDriftSlip = 0;
  private cameraKick = 0;
  private fovPunch = 0;
  private coldSparkUntil = 0;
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
    private readonly flight?: PodiumCameraFlight,
    podiumSet?: Object3D,
    audience?: PodiumAudienceOptions,
  ) {
    this.root.name = "westminster-podium";
    toScene(anchor.x, anchor.y, anchor.z, this.worldOrigin);
    this.root.position.copy(this.worldOrigin);
    this.root.rotation.y = anchor.rotationY;
    this.root.updateMatrixWorld(true);

    this.arrived = !flight;
    this.usedStreetFlight = Boolean(flight?.streetFlight);
    if (flight?.streetFlight) {
      this.flightDuration = flight.streetFlight.duration;
    } else if (flight) {
      const [sx, sy, sz] = flight.start.position;
      const dist = Math.hypot(
        sx - this.worldOrigin.x,
        sy - this.worldOrigin.y,
        sz - this.worldOrigin.z,
      );
      this.flightDuration = podiumFlightDuration(dist, this.reducedMotion);
    } else {
      this.flightDuration = 0;
    }

    this.rings = new ShockRings(reducedMotion, RING_CAPACITY);
    if (worldParent) this.halos = new LampHalos(worldParent);
    this.particles = typeof document === "undefined" ? undefined : new Particles(PARTICLE_CAPACITY);

    this.buildSearchlights();

    this.root.add(this.skids.mesh, this.sparks.mesh, this.rings.mesh);
    if (this.particles) this.root.add(this.particles.points);

    const topThree = entries.slice(0, 3);
    this.winnerEntries = topThree;
    topThree.forEach((entry, index) => {
      const slot = PODIUM_SLOTS[index]!;
      const spotBaseColor = new Color(slot.color);
      const spotPadMat = new MeshBasicMaterial({
        color: spotBaseColor.clone().multiplyScalar(this.reducedMotion ? 2.2 : 0.4),
      });
      this.owned.push(spotPadMat);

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
        const crown = new Group();
        crown.name = "champion-crown";
        crown.position.set(slot.x, slot.height + 2.48, slot.z);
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
        net: entry.net,
        slot,
        playerRoot,
        carRoot,
        spotPadMat,
        spotBaseColor,
        figure,
        rig: undefined,
        horn: look.horn,
        lamps: [],
        braking: false,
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

    const resolvedSet = podiumSet ?? cachedPodiumSet;
    if (resolvedSet) {
      this.mountPodiumSet(resolvedSet);
    } else {
      void loadPodiumSetScene().then((scene) => {
        if (scene && !this.disposed && !this.setMounted) {
          this.mountPodiumSet(scene);
        }
      });
    }

    this.crowdRoot.name = "podium-crowd";
    this.root.add(this.crowdRoot);
    this.crowdFigures = new Figures(this.crowdRoot, true);
    this.mountAudience(audience);
    this.syncCrowd(0);

    const confettiGeo = new PlaneGeometry(0.16, 0.28);
    const confettiMat = new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide });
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

  get crowdCount(): number {
    return this.crowdMembers.length;
  }

  get isFlying(): boolean {
    return Boolean(this.flight) && !this.arrived;
  }

  get flightFx(): PodiumFlightFx {
    return this.reducedMotion || this.arrived ? ZERO_PODIUM_FLIGHT_FX : this.currentFlightFx;
  }

  get shouldHideWorld(): boolean {
    return (
      this.arrived || !this.flight?.streetFlight || this.currentFlightDist <= WORLD_HIDE_DISTANCE
    );
  }

  hasWinner(net: number): boolean {
    return this.winners.some((winner) => winner.net === net);
  }

  winnerPan(net: number): number {
    const winner = this.winners.find((candidate) => candidate.net === net);
    if (!winner) return 0;
    if (winner.slot.rank === 2) return -0.35;
    if (winner.slot.rank === 3) return 0.35;
    return 0;
  }

  reactEmote(net: number): void {
    const winner = this.winners.find((candidate) => candidate.net === net);
    if (!winner) return;
    winner.figure?.celebrate();
    if (!this.reducedMotion) {
      winner.hopTimer = Math.max(winner.hopTimer, 0.28);
    }
  }

  collectEmoteTargets(out: EmoteTarget[]): void {
    this.root.updateMatrixWorld(true);
    for (const winner of this.winners) {
      const headHeight = winner.playerRoot.position.y + (winner.slot.rank === 1 ? 2.05 : 1.9);
      this.emoteWorldPos.set(winner.slot.x, headHeight, winner.slot.z);
      this.root.localToWorld(this.emoteWorldPos);
      out.push({
        net: winner.net,
        x: this.emoteWorldPos.x,
        y: -this.emoteWorldPos.z,
        z: this.emoteWorldPos.y,
        side: winner.slot.rank === 2 ? "left" : "right",
        sideOffset: winner.slot.rank === 1 ? 0.35 : 0.45,
        scale: 0.72,
      });
    }
  }

  private localGroundY(
    localX: number,
    localZ: number,
    groundAt?: (x: number, y: number) => number,
  ): number {
    if (!groundAt) return 0;
    this.worldSample.set(localX, 0, localZ);
    this.root.localToWorld(this.worldSample);
    const delta = groundAt(this.worldSample.x, -this.worldSample.z) - this.worldOrigin.y;
    return Math.max(-0.5, Math.min(0.6, delta));
  }

  private mountAudience(audience?: PodiumAudienceOptions): void {
    const groundAt = audience?.groundAt;
    const extraPlayers = audience?.spectators?.slice(0, PODIUM_SPECTATOR_SLOTS.length) ?? [];
    extraPlayers.forEach((player, index) => {
      const slot = PODIUM_SPECTATOR_SLOTS[index]!;
      const spectatorRoot = new Group();
      spectatorRoot.name = `podium-spectator-${player.net}`;
      const y = this.localGroundY(slot.x, slot.z, groundAt);
      spectatorRoot.position.set(slot.x, y, slot.z);
      spectatorRoot.rotation.y = slot.yaw;
      this.root.add(spectatorRoot);

      const figure = this.kit
        ? new PersonaFigure(
            parsedPersona(player.persona),
            {
              pose: "idle",
              detail: "full",
              idle: slot.clip as ClipName,
              idleTime: slot.idleTime,
            },
            this.kit,
          )
        : undefined;
      if (figure) {
        spectatorRoot.add(figure.root);
        if (this.reducedMotion) figure.celebrate();
      }
      this.spectators.push({ slot, root: spectatorRoot, figure });
    });

    for (const slot of podiumCrowdSlots(this.spectators.length)) {
      const groundY = this.localGroundY(slot.x, slot.z, groundAt);
      this.crowdMembers.push({
        figure: {
          variant: slot.variant,
          look: slot.look,
          x: slot.x,
          y: -slot.z,
          z: groundY,
          yaw: slot.yaw,
        },
        clip: slot.clip,
        phase: slot.phase,
        rate: slot.rate,
      });
    }
  }

  private syncCrowd(time: number): void {
    this.crowdFigures.begin();
    const clips = this.crowdFigures.table.clips;
    for (const member of this.crowdMembers) {
      const seconds = Math.max(0.01, clips[member.clip].seconds);
      this.crowdMotion.clip = member.clip;
      this.crowdMotion.phase = member.phase + (time * member.rate) / seconds;
      this.crowdMotion.share = 0;
      this.crowdFigures.push(member.figure, this.crowdMotion, 0, "near");
    }
    this.crowdFigures.end();
  }

  private preparePodiumNode(
    source: Object3D,
    options: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      ledMaterial?: MeshBasicMaterial;
      collectLedStrips?: boolean;
    } = {},
  ): Object3D {
    const node = source.clone(true);
    node.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      const geometry = child.geometry;
      if (!geometry.getAttribute("ao")) {
        geometry.setAttribute("ao", bakedAo(geometry));
      }
      const srcMat = Array.isArray(child.material) ? child.material[0] : child.material;
      const matName = srcMat?.name ?? "";
      if (matName.startsWith("led_")) {
        if (options.ledMaterial) {
          child.material = options.ledMaterial;
        } else {
          const base =
            srcMat instanceof MeshStandardMaterial
              ? srcMat.emissive.clone().add(srcMat.color.clone().multiplyScalar(0.35))
              : new Color("#ffd12a");
          const ledMat = new MeshBasicMaterial({
            color: base.multiplyScalar(1.65),
          });
          this.owned.push(ledMat);
          if (options.collectLedStrips) this.ledStrips.push(ledMat);
          child.material = ledMat;
        }
        child.castShadow = false;
        child.receiveShadow = false;
        return;
      }
      const std = srcMat instanceof MeshStandardMaterial ? srcMat : undefined;
      const color = std ? std.color : new Color("#ece0ca");
      const roughness = std ? std.roughness : 0.72;
      const metalness = std ? Math.min(0.25, std.metalness) : 0.05;
      const key = `${matName}|${color.getHexString()}|${roughness}|${metalness}`;
      let mat = this.podiumMaterials.get(key);
      if (!mat) {
        mat = new MeshStandardMaterial({
          name: matName,
          color: color.clone(),
          roughness,
          metalness,
          flatShading: true,
        });
        withVertexAo(withHeroRim(withStylizedWrap(mat)));
        if (
          matName === "gold_bright" ||
          matName === "silver_bright" ||
          matName === "bronze_bright"
        ) {
          reflectSky(mat, 0.35);
        }
        this.podiumMaterials.set(key, mat);
        this.owned.push(mat);
      }
      child.material = mat;
      child.castShadow = options.castShadow ?? true;
      child.receiveShadow = options.receiveShadow ?? true;
    });
    return node;
  }

  private mountPodiumSet(scene: Object3D): void {
    this.setMounted = true;
    const deckSrc = scene.getObjectByName("podium_deck");
    if (deckSrc) {
      const deck = this.preparePodiumNode(deckSrc, { castShadow: false, receiveShadow: true });
      deck.position.set(0, 0, 0);
      this.root.add(deck);
    }

    const stanchionSrc = scene.getObjectByName("podium_stanchion_run");
    if (stanchionSrc) {
      for (const side of [-1, 1] as const) {
        const run = this.preparePodiumNode(stanchionSrc, { castShadow: true, receiveShadow: true });
        run.position.set(side * STANCHION_X, DECK_HEIGHT, 0);
        this.root.add(run);
      }
    }

    const leftTrussSrc = scene.getObjectByName("podium_truss_left");
    if (leftTrussSrc) {
      const leftTruss = this.preparePodiumNode(leftTrussSrc, {
        castShadow: true,
        receiveShadow: true,
        collectLedStrips: true,
      });
      leftTruss.position.set(-TRUSS_X, 0, TRUSS_Z);
      this.root.add(leftTruss);
    }

    const rightTrussSrc = scene.getObjectByName("podium_truss_right");
    if (rightTrussSrc) {
      const rightTruss = this.preparePodiumNode(rightTrussSrc, {
        castShadow: true,
        receiveShadow: true,
        collectLedStrips: true,
      });
      rightTruss.position.set(TRUSS_X, 0, TRUSS_Z);
      this.root.add(rightTruss);
    }

    const padSrc = scene.getObjectByName("podium_car_pad");
    this.winners.forEach((winner, index) => {
      const entry = this.winnerEntries[index];
      const plinthSrc = scene.getObjectByName(`podium_plinth_${winner.slot.rank}`);
      if (plinthSrc) {
        const plinth = this.preparePodiumNode(plinthSrc, { castShadow: true, receiveShadow: true });
        plinth.position.set(winner.slot.x, 0, winner.slot.z);
        if (entry) {
          const anchor = plinth.getObjectByName(`plaque_anchor_${winner.slot.rank}`);
          const plaque = victoryPlaque(winner.slot, entry, this.owned);
          if (anchor && plaque) anchor.add(plaque);
        }
        this.root.add(plinth);
      }

      if (padSrc) {
        const pad = this.preparePodiumNode(padSrc, {
          castShadow: false,
          receiveShadow: true,
          ledMaterial: winner.spotPadMat,
        });
        pad.position.set(winner.slot.carX, 0, winner.slot.carZ);
        this.root.add(pad);
      }
    });

    if (this.crown) {
      const crownSrc = scene.getObjectByName("podium_crown");
      if (crownSrc) {
        const crownObj = this.preparePodiumNode(crownSrc, {
          castShadow: false,
          receiveShadow: false,
        });
        crownObj.position.set(0, 0, 0);
        this.crown.add(crownObj);
        this.crownHalo = crownObj.getObjectByName("crown_halo");
      }
    }
  }

  private buildSearchlights(): void {
    const beamGeo = new CylinderGeometry(0.18, 1.65, 26, 16, 1, true);
    beamGeo.translate(0, 13, 0);
    const goldMat = new MeshBasicMaterial({
      color: "#fde68a",
      transparent: true,
      opacity: 0.065,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const skyMat = new MeshBasicMaterial({
      color: "#bae6fd",
      transparent: true,
      opacity: 0.055,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    this.owned.push(beamGeo, goldMat, skyMat);

    const mounts: readonly {
      x: number;
      y: number;
      z: number;
      tiltX: number;
      tiltZ: number;
      phase: number;
      mat: MeshBasicMaterial;
    }[] = [
      { x: -5.7, y: 4.86, z: TRUSS_Z, tiltX: -0.34, tiltZ: -0.22, phase: 0, mat: goldMat },
      { x: 5.7, y: 4.86, z: TRUSS_Z, tiltX: -0.34, tiltZ: 0.22, phase: 1.7, mat: goldMat },
      { x: -6.8, y: 0.15, z: -3.8, tiltX: -0.24, tiltZ: -0.28, phase: 0.9, mat: skyMat },
      { x: 6.8, y: 0.15, z: -3.8, tiltX: -0.24, tiltZ: 0.28, phase: 2.5, mat: skyMat },
    ];
    for (const mount of mounts) {
      const pivot = new Group();
      pivot.position.set(mount.x, mount.y, mount.z);
      pivot.rotation.set(mount.tiltX, 0, mount.tiltZ);
      const beam = new Mesh(beamGeo, mount.mat);
      pivot.add(beam);
      this.root.add(pivot);
      this.searchlights.push({
        pivot,
        baseTiltX: mount.tiltX,
        baseTiltZ: mount.tiltZ,
        phase: mount.phase,
      });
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

    for (const light of this.searchlights) {
      light.pivot.rotation.z = light.baseTiltZ + Math.sin(this.elapsed * 0.85 + light.phase) * 0.26;
      light.pivot.rotation.x = light.baseTiltX + Math.cos(this.elapsed * 0.65 + light.phase) * 0.12;
    }

    this.ledStrips.forEach((mat, index) => {
      const pulse = 1.45 + 0.9 * (0.5 + 0.5 * Math.sin(this.elapsed * 4.5 + index * Math.PI));
      mat.color.setRGB(pulse, pulse * 0.76, pulse * 0.18);
    });

    if (this.elapsed < this.coldSparkUntil) {
      for (const [nx, ny, nz] of COLD_SPARK_NOZZLES) {
        for (let k = 0; k < 2; k++) {
          this.sparks.emit(
            nx + (Math.random() - 0.5) * 0.12,
            ny,
            nz + (Math.random() - 0.5) * 0.12,
            (Math.random() - 0.5) * 1.4,
            6.5 + Math.random() * 3.0,
            (Math.random() - 0.5) * 1.4,
            0.55 + Math.random() * 0.2,
            0.12,
            1.25,
            1.8,
            2,
          );
        }
      }
    }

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
      const fx = side * (3.1 + seededUnit(idx * 11 + 1) * 1.8);
      const fy = 1.45 + seededUnit(idx * 11 + 2) * 0.5;
      const fz = 2.4 + seededUnit(idx * 11 + 3) * 3.2;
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
        x = piece.cannonSide * (TRUSS_X - 0.58) + piece.vx * flight;
        y = Math.max(0.25, 3.65 + piece.vy * flight - 4.2 * flight * flight);
        z = TRUSS_Z + 0.42 + piece.vz * flight;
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
    const flying = this.flight && !this.arrived;
    if (flying) {
      this.flightElapsed += dt;
      const overlapStart = Math.max(0, this.flightDuration - 0.25);
      if (this.flightElapsed > overlapStart) {
        this.elapsed += Math.min(dt, this.flightElapsed - overlapStart);
      }
    } else {
      this.elapsed += dt;
      this.postArrivalElapsed += dt;
    }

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
      winner.braking = pose.braking;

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
        winner.spotPadMat.color.copy(winner.spotBaseColor).multiplyScalar(2.4);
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
        if (index === 0 && !this.reducedMotion) {
          this.coldSparkUntil = this.elapsed + COLD_SPARK_SECONDS;
        }
        if (index === 0) {
          for (const spectator of this.spectators) spectator.figure?.celebrate();
        }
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

    if (this.crown && this.winners[0]) {
      this.crown.rotation.y = this.reducedMotion ? 0.4 : this.elapsed * 1.4;
      const bob = this.reducedMotion ? 0 : Math.sin(this.elapsed * 3.0) * 0.08;
      this.crown.position.y = this.winners[0].slot.height + 2.48 + bob;
      if (this.crownHalo) {
        this.crownHalo.rotation.y = this.reducedMotion ? 0 : -this.elapsed * 2.2;
      }
    }

    const aspect = width / Math.max(1, height);
    if (flying && this.flight?.streetFlight) {
      const destFrame = podiumCameraShot(width, height, 0, this.reducedMotion, true);
      this.worldCam.set(destFrame.position[0], destFrame.position[1], destFrame.position[2]);
      this.worldTarget.set(destFrame.target[0], destFrame.target[1], destFrame.target[2]);
      this.root.localToWorld(this.worldCam);
      this.root.localToWorld(this.worldTarget);

      const sample = this.flight.streetFlight.sample(this.flightElapsed, {
        fov: destFrame.fov,
        position: [this.worldCam.x, this.worldCam.y, this.worldCam.z],
        target: [this.worldTarget.x, this.worldTarget.y, this.worldTarget.z],
      });
      if (this.cameraNeedsUpdate(camera, sample.fov, aspect)) {
        camera.fov = sample.fov;
        camera.aspect = aspect;
        camera.near = PODIUM_CAMERA_NEAR;
        camera.updateProjectionMatrix();
      }
      camera.position.set(sample.position[0], sample.position[1], sample.position[2]);
      camera.up.set(0, 1, 0);
      this.worldTarget.set(sample.target[0], sample.target[1], sample.target[2]);
      camera.lookAt(this.worldTarget);
      if (sample.bank !== 0) camera.rotateZ(sample.bank);

      this.currentFlightFx = sample.fx;
      this.currentFlightDist = sample.distanceToDest;
      if (sample.arrived) {
        this.arrived = true;
        this.postArrivalElapsed = 0;
        this.currentFlightFx = ZERO_PODIUM_FLIGHT_FX;
        this.currentFlightDist = 0;
        this.flight.onArrive?.();
      }
    } else if (flying && this.flight) {
      const destFrame = podiumCameraShot(width, height, this.elapsed, this.reducedMotion);
      this.worldCam.set(destFrame.position[0], destFrame.position[1], destFrame.position[2]);
      this.worldTarget.set(destFrame.target[0], destFrame.target[1], destFrame.target[2]);
      this.root.localToWorld(this.worldCam);
      this.root.localToWorld(this.worldTarget);

      const progress = this.flightDuration > 0 ? this.flightElapsed / this.flightDuration : 1;
      const flyShot = podiumFlightCamera(
        this.flight.start,
        [this.worldCam.x, this.worldCam.y, this.worldCam.z],
        [this.worldTarget.x, this.worldTarget.y, this.worldTarget.z],
        destFrame.fov,
        progress,
      );
      if (this.cameraNeedsUpdate(camera, flyShot.fov, aspect)) {
        camera.fov = flyShot.fov;
        camera.aspect = aspect;
        camera.near = PODIUM_CAMERA_NEAR;
        camera.updateProjectionMatrix();
      }
      camera.position.set(flyShot.position[0], flyShot.position[1], flyShot.position[2]);
      camera.up.set(0, 1, 0);
      this.worldTarget.set(flyShot.target[0], flyShot.target[1], flyShot.target[2]);
      camera.lookAt(this.worldTarget);

      if (progress >= 1) {
        this.arrived = true;
        this.postArrivalElapsed = 0;
        this.currentFlightFx = ZERO_PODIUM_FLIGHT_FX;
        this.currentFlightDist = 0;
        this.flight.onArrive?.();
      }
    } else {
      const frame = podiumCameraShot(
        width,
        height,
        this.usedStreetFlight ? this.postArrivalElapsed : this.elapsed,
        this.reducedMotion,
        this.usedStreetFlight,
      );
      const targetFov = frame.fov + this.fovPunch;
      if (this.cameraNeedsUpdate(camera, targetFov, aspect)) {
        camera.fov = targetFov;
        camera.aspect = aspect;
        camera.near = PODIUM_CAMERA_NEAR;
        camera.updateProjectionMatrix();
      }
      const kickX = this.reducedMotion ? 0 : Math.sin(this.elapsed * 38) * this.cameraKick * 0.5;
      const kickY = this.reducedMotion ? 0 : this.cameraKick;
      this.worldCam.set(frame.position[0] + kickX, frame.position[1] + kickY, frame.position[2]);
      this.worldTarget.set(frame.target[0], frame.target[1], frame.target[2]);
      this.root.localToWorld(this.worldCam);
      this.root.localToWorld(this.worldTarget);
      camera.position.copy(this.worldCam);
      camera.up.set(0, 1, 0);
      camera.lookAt(this.worldTarget);
    }

    this.root.updateWorldMatrix(true, false);

    if (this.halos) {
      this.halos.begin(camera.position);
      for (const winner of this.winners) {
        if (!winner.carRoot.visible || !winner.rig || winner.lamps.length === 0) continue;
        winner.carRoot.updateMatrixWorld(true);
        this.halos.push(winner.rig.body.matrixWorld, winner.lamps, winner.braking, false);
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

    if (this.spectators.length > 0) {
      this.podiumFocus.set(0, 2.2, 0.9);
      this.root.localToWorld(this.podiumFocus);
      for (const spectator of this.spectators) {
        if (!spectator.figure) continue;
        spectator.figure.look(this.podiumFocus, 0.65);
        spectator.figure.update(dt);
      }
    }

    if (!this.reducedMotion) this.syncCrowd(this.elapsed);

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
      camera.near !== PODIUM_CAMERA_NEAR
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
    for (const spectator of this.spectators) {
      spectator.figure?.dispose();
    }
    this.spectators.length = 0;
    this.crowdFigures.dispose();
    this.crowdMembers.length = 0;
    this.searchlights.length = 0;
    this.ledStrips.length = 0;
    this.podiumMaterials.clear();
    this.crownHalo = undefined;
    this.skids.dispose();
    this.particles?.dispose();
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
    this.root.clear();
  }
}
