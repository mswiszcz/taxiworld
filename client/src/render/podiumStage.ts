import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  type Texture,
} from "three";
import { cabBuildSchema, type PodiumEntry } from "@taxiworld/shared";
import { cabLook } from "../game/cabLook.ts";
import { parsedPersona } from "../game/parsedPersona.ts";
import { PODIUM_SLOTS, podiumCameraFrame, type PodiumSlot } from "../game/podiumLayout.ts";
import { buildCar, PARKED, type CarRig } from "./models/car.ts";
import { isModelLoaded, loadModelFile } from "./models/library.ts";
import type { PersonaKit } from "./persona/kit.ts";

const BG_COLOR = "#0e1528";
const FLOOR_COLOR = "#161e33";
const PLINTH_COLOR = "#1e293b";
const RING_COLOR = "#ffc21a";
const CONFETTI_COUNT = 96;
const CONFETTI_COLORS = ["#ffc21a", "#3dff7a", "#38bdf8", "#fb7185", "#ffffff"];

interface ConfettiPiece {
  x: number;
  y: number;
  z: number;
  fallSpeed: number;
  swayFreq: number;
  phase: number;
  spinSpeed: number;
}

interface MountedWinner {
  slot: PodiumSlot;
  root: Group;
  rig: CarRig | undefined;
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
  const geometry = new PlaneGeometry(1.15, 0.56);
  const material = new MeshBasicMaterial({ map: texture });
  owned.push(texture, geometry, material);
  return new Mesh(geometry, material);
}

function seededUnit(seed: number): number {
  const raw = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * Live 3D #2 · #1 · #3 podium showcase rendered between synchronized public waves.
 * Reuses the active Stage WebGLRenderer cleanly via renderScene().
 */
export class PodiumStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 16 / 9, 0.2, 120);
  readonly winners: MountedWinner[] = [];

  private readonly owned: { dispose(): void }[] = [];
  private readonly confettiMesh: InstancedMesh;
  private readonly confetti: ConfettiPiece[] = [];
  private readonly dummy = new Object3D();
  private readonly lookTarget = new Vector3();
  private readonly spotTargets: Object3D[] = [];
  private disposed = false;

  constructor(
    entries: readonly PodiumEntry[],
    private readonly kit: PersonaKit | undefined,
    private readonly reducedMotion: boolean,
    environment?: Texture | null,
  ) {
    this.scene.background = new Color(BG_COLOR);
    this.scene.fog = new Fog(BG_COLOR, 18, 56);
    if (environment) this.scene.environment = environment;

    const hemi = new HemisphereLight("#c8dcff", "#252b3d", 1.35);
    const key = new DirectionalLight("#fff1d6", 2.4);
    key.position.set(6, 14, 10);
    this.scene.add(hemi, key);

    const floorGeo = new CylinderGeometry(11.5, 11.5, 0.2, 48);
    const floorMat = new MeshStandardMaterial({
      color: FLOOR_COLOR,
      roughness: 0.85,
      metalness: 0.1,
    });
    const floor = new Mesh(floorGeo, floorMat);
    floor.position.y = -0.1;

    const ringGeo = new RingGeometry(8.8, 9.05, 48);
    const ringMat = new MeshBasicMaterial({ color: RING_COLOR });
    const ring = new Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    this.owned.push(floorGeo, floorMat, ringGeo, ringMat);
    this.scene.add(floor, ring);

    const coneGeo = new ConeGeometry(2.8, 9.5, 24, 1, true);
    const plinthBaseMat = new MeshStandardMaterial({
      color: PLINTH_COLOR,
      roughness: 0.72,
      metalness: 0.2,
    });
    this.owned.push(coneGeo, plinthBaseMat);

    const topThree = entries.slice(0, 3);
    topThree.forEach((entry, index) => {
      const slot = PODIUM_SLOTS[index]!;
      const plinthGeo = new CylinderGeometry(1.95, 2.15, slot.height, 8);
      const rimGeo = new CylinderGeometry(2.02, 2.02, 0.08, 8);
      const rimMat = new MeshStandardMaterial({
        color: slot.color,
        roughness: 0.3,
        metalness: 0.65,
      });
      this.owned.push(plinthGeo, rimGeo, rimMat);

      const plinth = new Mesh(plinthGeo, plinthBaseMat);
      plinth.position.set(slot.x, slot.height / 2, slot.z);

      const rim = new Mesh(rimGeo, rimMat);
      rim.position.set(slot.x, slot.height - 0.04, slot.z);

      const spotTarget = new Object3D();
      spotTarget.position.set(slot.x, slot.height, slot.z);
      this.spotTargets.push(spotTarget);

      const spot = new SpotLight(slot.spotColor, 18, 20, Math.PI / 5, 0.55, 1.2);
      spot.position.set(slot.x, 9.5, slot.z + 1.8);
      spot.target = spotTarget;

      const coneMat = new MeshBasicMaterial({
        color: slot.spotColor,
        transparent: true,
        opacity: 0.08,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      this.owned.push(coneMat);
      const cone = new Mesh(coneGeo, coneMat);
      cone.position.set(slot.x, 4.75, slot.z);

      this.scene.add(plinth, rim, spotTarget, spot, cone);

      const plaque = rankPlaque(slot, this.owned);
      if (plaque) {
        plaque.position.set(slot.x, Math.max(0.28, slot.height * 0.52), slot.z + 1.98);
        this.scene.add(plaque);
      }

      const root = new Group();
      root.position.set(slot.x, slot.height, slot.z);
      root.rotation.y = slot.yaw;
      this.scene.add(root);

      const winner: MountedWinner = {
        slot,
        root,
        rig: undefined,
        nextCelebrateAt: 0.8 + index * 0.7,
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
        y: 1 + seededUnit(i * 3 + 2) * 8,
        z: (seededUnit(i * 3 + 3) - 0.5) * 6,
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
    this.scene.add(this.confettiMesh);
    this.update(0, 0, 1280, 720);
  }

  private mountCar(winner: MountedWinner, entry: PodiumEntry): void {
    if (winner.rig) {
      winner.root.remove(winner.rig.root);
      winner.rig.dispose();
    }
    const parsed = cabBuildSchema.safeParse(entry.build);
    const look = cabLook(parsed.success ? parsed.data : undefined);
    const seated = this.kit ? { persona: parsedPersona(entry.persona), kit: this.kit } : undefined;
    const rig = buildCar(entry.car, seated, "plain", look);
    winner.root.add(rig.root);
    winner.root.updateMatrixWorld(true);
    for (let step = 0; step < 8; step++) rig.update(1 / 60, PARKED);
    rig.celebrate();
    winner.rig = rig;
  }

  private syncConfetti(time: number): void {
    for (let i = 0; i < this.confetti.length; i++) {
      const piece = this.confetti[i]!;
      const travel = this.reducedMotion ? 0 : time * piece.fallSpeed;
      const y = 1 + ((piece.y - 1 - (travel % 8) + 8) % 8);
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

  update(dt: number, time: number, width: number, height: number): void {
    const frame = podiumCameraFrame(width, height);
    const aspect = width / Math.max(1, height);
    if (this.camera.fov !== frame.fov || Math.abs(this.camera.aspect - aspect) > 1e-4) {
      this.camera.fov = frame.fov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    const sway = this.reducedMotion ? 0 : Math.sin(time * 0.45) * 0.75;
    this.camera.position.set(frame.position[0] + sway, frame.position[1], frame.position[2]);
    this.lookTarget.set(frame.target[0], frame.target[1], frame.target[2]);
    this.camera.lookAt(this.lookTarget);

    for (const winner of this.winners) {
      if (!winner.rig) continue;
      if (!this.reducedMotion && time >= winner.nextCelebrateAt) {
        winner.nextCelebrateAt = time + 2.4;
        winner.rig.celebrate();
      }
      winner.rig.update(dt, PARKED);
    }

    if (!this.reducedMotion) this.syncConfetti(time);
  }

  dispose(): void {
    this.disposed = true;
    for (const winner of this.winners) {
      if (winner.rig) {
        winner.root.remove(winner.rig.root);
        winner.rig.dispose();
        winner.rig = undefined;
      }
    }
    this.winners.length = 0;
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
    this.scene.clear();
  }
}
