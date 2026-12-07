import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  InstancedMesh,
  MeshLambertMaterial,
  Object3D,
  SRGBColorSpace,
} from "three";
import type { Vec2 } from "@taxiworld/shared";
import { SIGN_COUNT, signsAhead, turnSignSpots, type TurnSignSpot } from "../game/navigation.ts";
import { drapeLine } from "./cityGeometry.ts";
import { toScene } from "./coords.ts";
import type { GroundAt } from "./routeRibbon.ts";

export const SIGN_WIDTH = 3.2;
export const SIGN_HEIGHT = 1.6;
export const SIGN_THICKNESS = 0.3;
export const SIGN_LIFT = 3.5;
const CHAMFER = 0.3;
const BEVEL_INSET = 0.1;
const BEVEL_DEPTH = 0.08;
const BOB = 0.12;
const BOB_RATE = 3;
const LEVEL_STEP = 2;
const DECK_REACH = 1.5;
const FACE_SIZE = { width: 256, height: 128 };
const YELLOW = "#ffc21a";
const BLACK = "#1B1B1F";
const EDGE_COLOUR = "#2b2b31";
const EDGE_UV = [0.5, 0.02] as const;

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

function octagon(halfWidth: number, halfHeight: number): Vec2[] {
  const c = CHAMFER;
  return [
    [-halfWidth + c, -halfHeight],
    [halfWidth - c, -halfHeight],
    [halfWidth, -halfHeight + c],
    [halfWidth, halfHeight - c],
    [halfWidth - c, halfHeight],
    [-halfWidth + c, halfHeight],
    [-halfWidth, halfHeight - c],
    [-halfWidth, -halfHeight + c],
  ];
}

export function signGeometry(): BufferGeometry {
  const halfWidth = SIGN_WIDTH / 2;
  const halfHeight = SIGN_HEIGHT / 2;
  const back = -SIGN_THICKNESS / 2;
  const shoulder = SIGN_THICKNESS / 2 - BEVEL_DEPTH;
  const front = SIGN_THICKNESS / 2;
  const outer = octagon(halfWidth, halfHeight);
  const inner = octagon(halfWidth - BEVEL_INSET, halfHeight - BEVEL_INSET);
  const faceWidth = SIGN_WIDTH - 2 * BEVEL_INSET;
  const faceHeight = SIGN_HEIGHT - 2 * BEVEL_INSET;
  const positions: number[] = [];
  const uvs: number[] = [];
  const triangle = (a: number[], b: number[], c: number[], face = false): void => {
    for (const [x, y, z] of [a, b, c] as [number, number, number][]) {
      positions.push(x, y, z);
      uvs.push(...(face ? [0.5 + x / faceWidth, 0.5 + y / faceHeight] : EDGE_UV));
    }
  };
  const quad = (a: number[], b: number[], c: number[], d: number[]): void => {
    triangle(a, b, c);
    triangle(a, c, d);
  };
  outer.forEach(([ax, ay], i) => {
    const [bx, by] = outer[(i + 1) % outer.length]!;
    const [iax, iay] = inner[i]!;
    const [ibx, iby] = inner[(i + 1) % inner.length]!;
    triangle([0, 0, front], [iax, iay, front], [ibx, iby, front], true);
    triangle([0, 0, back], [bx, by, back], [ax, ay, back]);
    quad([ax, ay, back], [bx, by, back], [bx, by, shoulder], [ax, ay, shoulder]);
    quad([ax, ay, shoulder], [bx, by, shoulder], [ibx, iby, front], [iax, iay, front]);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function routeLevels(
  points: readonly Vec2[],
  groundAt: GroundAt,
  startZ: number,
): (along: number) => number {
  const line = drapeLine(points, LEVEL_STEP);
  const alongs: number[] = [];
  const heights: number[] = [];
  let along = 0;
  let height = startZ;
  line.forEach(([x, y], i) => {
    if (i > 0) along += Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1]);
    height = i === 0 ? startZ : groundAt(x, y, height + DECK_REACH);
    alongs.push(along);
    heights.push(height);
  });
  return (target) => {
    let nearest = 0;
    alongs.forEach((value, i) => {
      if (Math.abs(value - target) < Math.abs(alongs[nearest]! - target)) nearest = i;
    });
    return heights[nearest] ?? startZ;
  };
}

export class TurnSigns {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  private readonly placer = new Object3D();
  private readonly ground = new WeakMap<TurnSignSpot, number>();
  private spots: TurnSignSpot[] = [];
  private readonly shown: TurnSignSpot[] = [];

  constructor(
    private readonly groundAt: GroundAt,
    private readonly isClear: (x: number, y: number, radius: number) => boolean,
    private readonly reducedMotion: boolean,
  ) {
    const face = signTexture();
    this.mesh = new InstancedMesh(
      signGeometry(),
      new MeshLambertMaterial({ color: EDGE_COLOUR, emissive: 0xffffff, emissiveMap: face }),
      SIGN_COUNT,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.placer.rotation.order = "YXZ";
  }

  setRoute(points: readonly Vec2[] | undefined, startZ: number): void {
    this.mesh.count = 0;
    this.spots = points ? turnSignSpots(points, this.isClear) : [];
    if (!points) return;
    const level = routeLevels(points, this.groundAt, startZ);
    for (const spot of this.spots) {
      this.ground.set(spot, this.groundAt(spot.x, spot.y, level(spot.along) + DECK_REACH));
    }
  }

  update(time: number, along: number, range?: number): void {
    const shown = signsAhead(this.spots, along, range, this.shown);
    const bob = this.reducedMotion ? 0 : Math.sin(time * BOB_RATE) * BOB;
    for (let i = 0; i < shown.length; i++) {
      const spot = shown[i]!;
      toScene(spot.x, spot.y, this.ground.get(spot)! + SIGN_LIFT + bob, this.placer.position);
      this.placer.rotation.set(
        0,
        spot.facing + Math.PI / 2,
        spot.direction === "left" ? Math.PI : 0,
      );
      this.placer.updateMatrix();
      this.mesh.setMatrixAt(i, this.placer.matrix);
    }
    this.mesh.count = shown.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.emissiveMap?.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
