import { Matrix4, Vector3, Vector4, type Camera } from "three";
import { SpatialGrid } from "./cityMath.ts";
import type { Wall } from "./cameraObstacles.ts";

const WIDTH = 64;
const HEIGHT = 32;
const MIN_WALL_HEIGHT = 4;
const TOP_INSET = 0.6;
const NEAR_W = 0.5;
const RASTER_RADIUS = 220;
const CAMERA_CLEAR_DIST = 8;
const DEPTH_BIAS = 0.002;
const MOVE_THRESHOLD = 1.0;
const TURN_COS = Math.cos((2 * Math.PI) / 180);

function wallTop(wall: Wall): number {
  return wall.top - TOP_INSET;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function nearInterval(w0: number, w1: number): [number, number] | undefined {
  const aOk = w0 >= NEAR_W;
  const bOk = w1 >= NEAR_W;
  if (aOk && bOk) return [0, 1];
  if (!aOk && !bOk) return undefined;
  const t = (NEAR_W - w0) / (w1 - w0);
  return aOk ? [0, t] : [t, 1];
}

function perspectiveT(alpha: number, wLeft: number, wRight: number): number {
  const denom = (1 - alpha) / wLeft + alpha / wRight;
  if (denom === 0) return alpha;
  return clamp01(alpha / wRight / denom);
}

function lerp4(a: Vector4, b: Vector4, t: number): Vector4 {
  return new Vector4(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t), lerp(a.w, b.w, t));
}

function screenX(v: Vector4): number {
  return (v.x / v.w) * 0.5 * WIDTH + WIDTH * 0.5;
}

export class OcclusionCuller {
  private readonly grid = new SpatialGrid<Wall>(64);
  private readonly depthBuf = new Float32Array(WIDTH * HEIGHT).fill(1.0);
  private readonly viewProj = new Matrix4();
  private readonly lastPos = new Vector3();
  private readonly lastDir = new Vector3();
  private hasBuilt = false;

  constructor(walls: readonly Wall[]) {
    for (const wall of walls) {
      if (wall.top - wall.bottom < MIN_WALL_HEIGHT) continue;
      if (Math.hypot(wall.bx - wall.ax, wall.by - wall.ay) <= 1e-4) continue;
      this.grid.insertBox(
        Math.min(wall.ax, wall.bx),
        Math.min(wall.ay, wall.by),
        Math.max(wall.ax, wall.bx),
        Math.max(wall.ay, wall.by),
        wall,
      );
    }
  }

  update(camera: Camera, force = false): boolean {
    camera.updateMatrixWorld();
    const pos = camera.getWorldPosition(new Vector3());
    const dir = camera.getWorldDirection(new Vector3());
    if (
      this.hasBuilt &&
      !force &&
      pos.distanceTo(this.lastPos) < MOVE_THRESHOLD &&
      dir.dot(this.lastDir) > TURN_COS
    ) {
      return false;
    }

    this.lastPos.copy(pos);
    this.lastDir.copy(dir);
    this.hasBuilt = true;
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.depthBuf.fill(1.0);

    const nearWalls = new Set<Wall>();
    this.grid.forEachNear(pos.x, -pos.z, RASTER_RADIUS, (w) => nearWalls.add(w));

    for (const wall of nearWalls) this.rasterizeWall(wall);
    return true;
  }

  isBoxVisible(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
  ): boolean {
    if (!this.hasBuilt) return true;

    const cx = Math.max(minX, Math.min(maxX, this.lastPos.x));
    const cy = Math.max(minY, Math.min(maxY, this.lastPos.y));
    const cz = Math.max(minZ, Math.min(maxZ, this.lastPos.z));
    const dx = cx - this.lastPos.x;
    const dy = cy - this.lastPos.y;
    const dz = cz - this.lastPos.z;
    if (dx * dx + dy * dy + dz * dz <= CAMERA_CLEAR_DIST * CAMERA_CLEAR_DIST) return true;

    let xMin = Infinity;
    let xMax = -Infinity;
    let yMin = Infinity;
    let yMax = -Infinity;
    let zNear = Infinity;
    const corner = new Vector4();
    for (const x of [minX, maxX]) {
      for (const y of [minY, maxY]) {
        for (const z of [minZ, maxZ]) {
          corner.set(x, y, z, 1).applyMatrix4(this.viewProj);
          if (corner.w <= 0.1) return true;
          const sx = (corner.x / corner.w) * 0.5 * WIDTH + WIDTH * 0.5;
          const sy = (corner.y / corner.w) * 0.5 * HEIGHT + HEIGHT * 0.5;
          const sz = (corner.z / corner.w) * 0.5 + 0.5;
          if (sx < xMin) xMin = sx;
          if (sx > xMax) xMax = sx;
          if (sy < yMin) yMin = sy;
          if (sy > yMax) yMax = sy;
          if (sz < zNear) zNear = sz;
        }
      }
    }

    if (xMax < 0 || xMin >= WIDTH || yMax < 0 || yMin >= HEIGHT) return false;

    const ix0 = Math.max(0, Math.floor(xMin));
    const ix1 = Math.min(WIDTH - 1, Math.ceil(xMax));
    const iy0 = Math.max(0, Math.floor(yMin));
    const iy1 = Math.min(HEIGHT - 1, Math.ceil(yMax));
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        if (this.depthBuf[iy * WIDTH + ix]! >= zNear) return true;
      }
    }
    return false;
  }

  private rasterizeWall(wall: Wall): void {
    const topY = wallTop(wall);
    const botY = wall.bottom;
    if (topY <= botY + 2.0) return;

    const botA = new Vector4(wall.ax, botY, -wall.ay, 1).applyMatrix4(this.viewProj);
    const botB = new Vector4(wall.bx, botY, -wall.by, 1).applyMatrix4(this.viewProj);
    const topA = new Vector4(wall.ax, topY, -wall.ay, 1).applyMatrix4(this.viewProj);
    const topB = new Vector4(wall.bx, topY, -wall.by, 1).applyMatrix4(this.viewProj);

    const botInterval = nearInterval(botA.w, botB.w);
    const topInterval = nearInterval(topA.w, topB.w);
    if (!botInterval || !topInterval) return;
    const t0 = Math.max(botInterval[0], topInterval[0], 0);
    const t1 = Math.min(botInterval[1], topInterval[1], 1);
    if (t0 >= t1) return;

    const botAtT0 = lerp4(botA, botB, t0);
    const botAtT1 = lerp4(botA, botB, t1);
    const topAtT0 = lerp4(topA, topB, t0);
    const topAtT1 = lerp4(topA, topB, t1);

    const midX0 = (screenX(botAtT0) + screenX(topAtT0)) / 2;
    const midX1 = (screenX(botAtT1) + screenX(topAtT1)) / 2;
    const swap = midX0 > midX1;
    const botL = swap ? botAtT1 : botAtT0;
    const botR = swap ? botAtT0 : botAtT1;
    const topL = swap ? topAtT1 : topAtT0;
    const topR = swap ? topAtT0 : topAtT1;

    const xC = screenX(botL);
    const xD = screenX(botR);
    const xTopL = screenX(topL);
    const xTopR = screenX(topR);
    const ix0 = Math.max(0, Math.ceil(xC + 0.5));
    const ix1 = Math.min(WIDTH - 1, Math.floor(xD - 0.5));
    if (ix0 > ix1) return;

    const spanX = Math.max(1e-5, xD - xC);
    for (let ix = ix0; ix <= ix1; ix++) {
      const alphaBot = clamp01((ix + 0.5 - xC) / spanX);
      const uBot = perspectiveT(alphaBot, botL.w, botR.w);
      const wBot = lerp(botL.w, botR.w, uBot);
      const yBot = ((lerp(botL.y, botR.y, uBot) / wBot) * 0.5 + 0.5) * HEIGHT;
      const zBot = (lerp(botL.z, botR.z, uBot) / wBot) * 0.5 + 0.5;

      const spanTopX = xTopR - xTopL;
      const alphaTop =
        Math.abs(spanTopX) > 1e-5 ? clamp01((ix + 0.5 - xTopL) / spanTopX) : alphaBot;
      const uTop = perspectiveT(alphaTop, topL.w, topR.w);
      const wTop = lerp(topL.w, topR.w, uTop);
      const yTop = ((lerp(topL.y, topR.y, uTop) / wTop) * 0.5 + 0.5) * HEIGHT;
      const zTop = (lerp(topL.z, topR.z, uTop) / wTop) * 0.5 + 0.5;

      const yMin = Math.min(yBot, yTop);
      const yMax = Math.max(yBot, yTop);
      const iy0 = Math.max(0, Math.ceil(yMin));
      const iy1 = Math.min(HEIGHT - 1, Math.floor(yMax));
      if (iy0 > iy1) continue;

      const zCol = Math.min(1, Math.max(zBot, zTop) + DEPTH_BIAS);
      for (let iy = iy0; iy <= iy1; iy++) {
        const index = iy * WIDTH + ix;
        if (zCol < this.depthBuf[index]!) this.depthBuf[index] = zCol;
      }
    }
  }
}
