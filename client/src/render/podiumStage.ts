import {
  BoxGeometry,
  CanvasTexture,
  Color,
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
import { cabLook } from "../game/cabLook.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import {
  PODIUM_SLOTS,
  podiumCameraFrame,
  podiumCarDriftPose,
  type PodiumAnchor,
  type PodiumSlot,
} from "../game/podiumLayout.ts";
import { toScene } from "./coords.ts";
import { LEVEL_GROUND } from "./groundTilt.ts";
import { buildCar, type CarRig } from "./models/car.ts";
import { isModelLoaded, loadModelFile } from "./models/library.ts";
import { Particles } from "./particles.ts";
import { PersonaFigure } from "./persona/figure.ts";
import type { PersonaKit } from "./persona/kit.ts";
import { SkidMarks } from "./vfx/skidMarks.ts";

const PLINTH_COLOR = "#1e293b";
const CARPET_COLOR = "#991b1b";
const CARPET_TRIM_COLOR = "#f59e0b";
const CONFETTI_COUNT = 96;
const CONFETTI_COLORS = ["#ffc21a", "#3dff7a", "#38bdf8", "#fb7185", "#ffffff"];
const TIRE_SMOKE_COLORS = ["#9aa6b8", "#b4c0d0"] as const;
const SKID_CAPACITY = 240;
const PARTICLE_CAPACITY = 512;

interface ConfettiPiece {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  swayFreq: number;
  phase: number;
  spinSpeed: number;
}

export interface MountedWinner {
  slot: PodiumSlot;
  playerRoot: Group;
  carRoot: Group;
  figure: PersonaFigure | undefined;
  rig: CarRig | undefined;
  wasSettled: boolean;
  nextCelebrateAt: number;
}

function rankPlaque(slot: PodiumSlot, owned: { dispose(): void }[]): Mesh | undefined {
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 80;
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  context.fillStyle = "#0f172a";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = slot.color;
  context.lineWidth = 8;
  context.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  context.fillStyle = slot.color;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "900 44px sans-serif";
  context.fillText(`#${slot.rank}`, canvas.width / 2, canvas.height / 2 + 2);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const geometry = new PlaneGeometry(1.12, 0.54);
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
 * Players stand on stepped plinths in front of Big Ben while their driverless cabs drift into place behind them.
 */
export class PodiumStage {
  readonly root = new Group();
  readonly worldOrigin = new Vector3();
  readonly winners: MountedWinner[] = [];

  private readonly owned: { dispose(): void }[] = [];
  private readonly skids = new SkidMarks(SKID_CAPACITY);
  private readonly particles: Particles | undefined;
  private readonly confettiMesh: InstancedMesh;
  private readonly confetti: ConfettiPiece[] = [];
  private readonly dummy = new Object3D();
  private readonly localCam = new Vector3();
  private readonly worldCam = new Vector3();
  private readonly worldTarget = new Vector3();
  private elapsed = 0;
  private activeDriftSlip = 0;
  private disposed = false;

  constructor(
    entries: readonly PodiumEntry[],
    anchor: PodiumAnchor,
    private readonly kit: PersonaKit | undefined,
    private readonly reducedMotion: boolean,
  ) {
    this.root.name = "westminster-podium";
    toScene(anchor.x, anchor.y, anchor.z, this.worldOrigin);
    this.root.position.copy(this.worldOrigin);
    this.root.rotation.y = anchor.rotationY;

    const borderGeo = new PlaneGeometry(8.9, 3.7);
    const borderMat = new MeshStandardMaterial({
      color: CARPET_TRIM_COLOR,
      roughness: 0.5,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const border = new Mesh(borderGeo, borderMat);
    border.rotation.x = -Math.PI / 2;
    border.position.set(0, 0.02, 1.0);
    border.receiveShadow = true;

    const carpetGeo = new PlaneGeometry(8.5, 3.3);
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
    carpet.position.set(0, 0.03, 1.0);
    carpet.receiveShadow = true;

    const plinthBaseMat = new MeshStandardMaterial({
      color: PLINTH_COLOR,
      roughness: 0.72,
      metalness: 0.2,
    });
    this.owned.push(borderGeo, borderMat, carpetGeo, carpetMat, plinthBaseMat);
    this.particles = typeof document === "undefined" ? undefined : new Particles(PARTICLE_CAPACITY);
    this.root.add(border, carpet, this.skids.mesh);
    if (this.particles) this.root.add(this.particles.points);

    const topThree = entries.slice(0, 3);
    topThree.forEach((entry, index) => {
      const slot = PODIUM_SLOTS[index]!;
      const plinthGeo = new BoxGeometry(2.15, slot.height, 1.85);
      const capGeo = new BoxGeometry(2.24, 0.09, 1.94);
      const capMat = new MeshStandardMaterial({
        color: slot.color,
        roughness: 0.3,
        metalness: 0.55,
      });
      this.owned.push(plinthGeo, capGeo, capMat);

      const plinth = new Mesh(plinthGeo, plinthBaseMat);
      plinth.position.set(slot.x, slot.height / 2, slot.z);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const cap = new Mesh(capGeo, capMat);
      cap.position.set(slot.x, slot.height - 0.045, slot.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      this.root.add(plinth, cap);

      const plaque = rankPlaque(slot, this.owned);
      if (plaque) {
        plaque.position.set(slot.x, Math.max(0.24, slot.height * 0.52), slot.z + 0.94);
        this.root.add(plaque);
      }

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

      const carRoot = new Group();
      const initialPose = podiumCarDriftPose(slot, 0, this.reducedMotion);
      carRoot.position.set(initialPose.x, 0, initialPose.z);
      carRoot.rotation.y = initialPose.yaw;
      carRoot.visible = initialPose.visible;
      this.root.add(carRoot);

      const winner: MountedWinner = {
        slot,
        playerRoot,
        carRoot,
        figure,
        rig: undefined,
        wasSettled: this.reducedMotion,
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
      this.confetti.push({
        x: (seededUnit(i * 3 + 1) - 0.5) * 14,
        y: 1 + seededUnit(i * 3 + 2) * 7.5,
        z: -5 + seededUnit(i * 3 + 3) * 8,
        fallSpeed: 1.2 + seededUnit(i * 5 + 1) * 1.4,
        swayFreq: 1.5 + seededUnit(i * 5 + 2) * 2.0,
        phase: seededUnit(i * 5 + 3) * Math.PI * 2,
        spinSpeed: 2.0 + seededUnit(i * 5 + 4) * 3.0,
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

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const wx = baseX + sin * sign * track;
      const wz = baseZ + cos * sign * track;
      this.skids.mark(index * 2 + side, wx, 0.01, wz, slip);
      const shade = TIRE_SMOKE_COLORS[(index + side) % TIRE_SMOKE_COLORS.length]!;
      this.particles?.emit(
        wx + (Math.random() - 0.5) * 0.25,
        0.22,
        wz + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 1.4,
        1.1 + Math.random() * 1.0,
        (Math.random() - 0.5) * 1.4,
        shade,
        0.55 + Math.random() * 0.25,
        -0.06,
      );
    }
  }

  private syncConfetti(time: number): void {
    for (let i = 0; i < this.confetti.length; i++) {
      const piece = this.confetti[i]!;
      const travel = this.reducedMotion ? 0 : time * piece.fallSpeed;
      const y = 1 + ((piece.y - 1 - (travel % 7.5) + 7.5) % 7.5);
      const x =
        piece.x + (this.reducedMotion ? 0 : Math.sin(time * piece.swayFreq + piece.phase) * 0.4);
      this.dummy.position.set(x, y, piece.z);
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
    this.root.updateMatrixWorld(true);

    const frame = podiumCameraFrame(width, height);
    const aspect = width / Math.max(1, height);
    if (this.cameraNeedsUpdate(camera, frame.fov, aspect)) {
      camera.fov = frame.fov;
      camera.aspect = aspect;
      camera.near = 0.25;
      camera.updateProjectionMatrix();
    }
    const sway = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.45) * 0.55;
    this.worldCam.set(frame.position[0] + sway, frame.position[1], frame.position[2]);
    this.worldTarget.set(frame.target[0], frame.target[1], frame.target[2]);
    this.root.localToWorld(this.worldCam);
    this.root.localToWorld(this.worldTarget);
    camera.position.copy(this.worldCam);
    camera.lookAt(this.worldTarget);

    let maxSlip = 0;
    this.winners.forEach((winner, index) => {
      const pose = podiumCarDriftPose(winner.slot, this.elapsed, this.reducedMotion);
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

      if (!winner.wasSettled && pose.settled) {
        winner.wasSettled = true;
        winner.figure?.celebrate();
        this.particles?.burst(
          winner.slot.x,
          winner.slot.height + 1.8,
          winner.slot.z - 0.8,
          18,
          CONFETTI_COLORS,
          5.5,
          0.9,
          0.6,
        );
      }

      if (winner.figure) {
        winner.figure.look(camera.position, 0.85);
        if (!this.reducedMotion && this.elapsed >= winner.nextCelebrateAt) {
          winner.nextCelebrateAt = this.elapsed + 2.4;
          winner.figure.celebrate();
        }
        winner.figure.update(dt);
      }
    });

    this.activeDriftSlip = maxSlip;
    this.localCam.copy(camera.position);
    this.root.worldToLocal(this.localCam);
    this.particles?.update(dt, this.localCam);
    if (!this.reducedMotion) this.syncConfetti(this.elapsed);
  }

  private cameraNeedsUpdate(camera: PerspectiveCamera, fov: number, aspect: number): boolean {
    return camera.fov !== fov || Math.abs(camera.aspect - aspect) > 1e-4 || camera.near !== 0.25;
  }

  dispose(): void {
    this.disposed = true;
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
