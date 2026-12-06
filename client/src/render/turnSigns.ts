import {
  CanvasTexture,
  DoubleSide,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";
import type { Vec2 } from "@taxiworld/shared";
import {
  SIGN_COUNT,
  routeTurns,
  signsAhead,
  turnSignSpot,
  type TurnSignSpot,
} from "../game/navigation.ts";
import { toScene } from "./coords.ts";
import type { GroundAt } from "./routeRibbon.ts";

export const SIGN_WIDTH = 3.6;
export const SIGN_HEIGHT = 1.8;
export const SIGN_LIFT = 3.5;
const BOB = 0.12;
const BOB_RATE = 3;
const FACE_SIZE = { width: 256, height: 128 };
const YELLOW = "#ffc21a";
const BLACK = "#1B1B1F";

function signTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = FACE_SIZE.width;
  canvas.height = FACE_SIZE.height;
  const context = canvas.getContext("2d")!;
  const { width, height } = FACE_SIZE;
  context.fillStyle = BLACK;
  context.fillRect(0, 0, width, height);
  context.fillStyle = YELLOW;
  context.fillRect(8, 8, width - 16, height - 16);
  context.strokeStyle = BLACK;
  context.lineWidth = 17;
  context.lineJoin = "miter";
  const arm = 34;
  const pitch = 64;
  for (let i = 0; i < 3; i++) {
    const x = width / 2 + (i - 1) * pitch;
    context.beginPath();
    context.moveTo(x - arm * 0.5, height / 2 - arm * 1.1);
    context.lineTo(x + arm * 0.5, height / 2);
    context.lineTo(x - arm * 0.5, height / 2 + arm * 1.1);
    context.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export class TurnSigns {
  readonly mesh: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly placer = new Object3D();
  private spots: TurnSignSpot[] = [];
  private readonly ground = new WeakMap<TurnSignSpot, number>();

  constructor(
    private readonly groundAt: GroundAt,
    private readonly isClear: (x: number, y: number, radius: number) => boolean,
    private readonly reducedMotion: boolean,
  ) {
    this.mesh = new InstancedMesh(
      new PlaneGeometry(SIGN_WIDTH, SIGN_HEIGHT),
      new MeshBasicMaterial({ map: signTexture(), side: DoubleSide }),
      SIGN_COUNT,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  setRoute(points: readonly Vec2[] | undefined): void {
    this.spots = [];
    this.mesh.count = 0;
    if (!points) return;
    for (const turn of routeTurns(points)) {
      const spot = turnSignSpot(turn, this.isClear);
      if (!spot) continue;
      this.spots.push(spot);
      this.ground.set(spot, this.groundAt(spot.x, spot.y, Infinity));
    }
  }

  update(time: number, along: number, range?: number): void {
    const shown = signsAhead(this.spots, along, range);
    const bob = this.reducedMotion ? 0 : Math.sin(time * BOB_RATE) * BOB;
    shown.forEach((spot, i) => {
      const z = this.ground.get(spot)! + SIGN_LIFT + bob;
      toScene(spot.x, spot.y, z, this.placer.position);
      this.placer.rotation.set(0, spot.facing + Math.PI / 2, 0);
      this.placer.scale.set(spot.direction === "left" ? -1 : 1, 1, 1);
      this.placer.updateMatrix();
      this.mesh.setMatrixAt(i, this.placer.matrix);
    });
    this.mesh.count = shown.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
