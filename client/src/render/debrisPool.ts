import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  Euler,
  Matrix4,
  MeshStandardMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from "three";
import type { Chunk, DebrisShape } from "./shatter.ts";

export const DEBRIS_SHAPES = ["clump", "splinter", "shard", "bar", "leaf"] as const;

const GRAVITY = 20;
const LEAF_GRAVITY = 10;
const AIR_DRAG = 0.6;
const LEAF_DRAG = 1.8;
const BOUNCE = 0.28;
const LEAF_BOUNCE = 0.08;
const GROUND_FRICTION = 0.65;
const SHRINK_SECONDS = 0.5;
const SPIN = 11;
const BASE_CAPACITY = 200;
const FLOOR_REFRESH_SQ = 1.0;
const EXACT_CONTACT_SQ = 0.0625;

const HALF_HEIGHT: Record<DebrisShape, number> = {
  clump: 0.22,
  splinter: 0.06,
  shard: 0.035,
  bar: 0.07,
  leaf: 0.045,
};

interface DebrisSlot {
  active: boolean;
  shape: DebrisShape;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
  size: number;
  sx: number;
  sy: number;
  sz: number;
  floor: number;
  floorX: number;
  floorY: number;
  restTiltX: number;
  restTiltZ: number;
  sleeping: boolean;
}

function buildFromPositions(positions: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function pushTri(
  out: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): void {
  out.push(ax, ay, az, bx, by, bz, cx, cy, cz);
}

function pushExtrudedPolygon(
  ring: readonly (readonly [number, number])[],
  halfY: number,
): BufferGeometry {
  const out: number[] = [];
  const n = ring.length;
  const [x0, z0] = ring[0]!;
  // Top & bottom fans (CCW viewed from above for +Y normal)
  for (let i = 1; i < n - 1; i++) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[i + 1]!;
    pushTri(out, x0, halfY, z0, bx, halfY, bz, ax, halfY, az);
    pushTri(out, x0, -halfY, z0, ax, -halfY, az, bx, -halfY, bz);
  }
  // Side quads
  for (let i = 0; i < n; i++) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[(i + 1) % n]!;
    pushTri(out, ax, -halfY, az, ax, halfY, az, bx, halfY, bz);
    pushTri(out, ax, -halfY, az, bx, halfY, bz, bx, -halfY, bz);
  }
  return buildFromPositions(out);
}

/** Angular asymmetric stone/rubble wedge (~8 tris, settled half-height 0.22). */
export function clumpGeometry(): BufferGeometry {
  const raw = new OctahedronGeometry(0.42, 0);
  const geometry = raw.index ? raw.toNonIndexed() : raw;
  if (raw.index) raw.dispose();
  geometry.deleteAttribute("uv");
  const pos = geometry.getAttribute("position");
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const qx = Math.round(vx * 100);
    const qy = Math.round(vy * 100);
    const qz = Math.round(vz * 100);
    const h1 = Math.sin(qx * 12.9898 + qy * 78.233 + qz * 37.719) * 43758.5453;
    const h2 = Math.sin(qx * 39.3 + qz * 11.7 + qy * 19.1) * 21345.6789;
    const h3 = Math.cos(qy * 27.1 + qx * 53.9 + qz * 7.3) * 19283.4756;
    const nx = (vx + (h1 - Math.floor(h1) - 0.5) * 0.14) * 1.05;
    const ny = (vy + (h2 - Math.floor(h2) - 0.5) * 0.08) * 0.54;
    const nz = (vz + (h3 - Math.floor(h3) - 0.5) * 0.14) * 0.88;
    pos.setXYZ(i, nx, ny, nz);
    if (ny < minY) minY = ny;
    if (ny > maxY) maxY = ny;
  }
  // Center vertically so half-height matches HALF_HEIGHT.clump
  const midY = (minY + maxY) * 0.5;
  const spanY = Math.max(0.01, maxY - minY);
  const scaleY = (HALF_HEIGHT.clump * 2) / spanY;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, (pos.getY(i) - midY) * scaleY);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Irregular tapered wood plank/slat (~1.1 x 0.12 x 0.32, settled half-height 0.06). */
export function splinterGeometry(): BufferGeometry {
  return pushExtrudedPolygon(
    [
      [-0.55, -0.15],
      [0.48, -0.11],
      [0.56, 0.07],
      [-0.46, 0.16],
    ],
    HALF_HEIGHT.splinter,
  );
}

/** Sharp jagged 5-sided flat glass/panel plate (~0.78 x 0.07 x 0.56, settled half-height 0.035). */
export function shardGeometry(): BufferGeometry {
  return pushExtrudedPolygon(
    [
      [-0.38, -0.12],
      [0.08, -0.28],
      [0.4, -0.04],
      [0.24, 0.28],
      [-0.26, 0.21],
    ],
    HALF_HEIGHT.shard,
  );
}

/** Slender rod/pipe with angled broken ends (~1.25 x 0.14 x 0.14, settled half-height 0.07). */
export function barGeometry(): BufferGeometry {
  return pushExtrudedPolygon(
    [
      [-0.63, -0.07],
      [0.6, -0.07],
      [0.64, 0.07],
      [-0.59, 0.07],
    ],
    HALF_HEIGHT.bar,
  );
}

/** Bent V-folded diamond frond/leaf cluster (~0.85 x 0.09 x 0.58, settled half-height 0.045). */
export function leafClusterGeometry(): BufferGeometry {
  const out: number[] = [];
  const fold = HALF_HEIGHT.leaf;
  // Primary frond
  pushTri(out, -0.42, -fold * 0.4, 0.02, 0.43, fold * 0.3, -0.03, -0.05, fold, -0.27);
  pushTri(out, -0.42, -fold * 0.4, 0.02, -0.02, fold, 0.27, 0.43, fold * 0.3, -0.03);
  // Secondary angled side frond
  pushTri(out, -0.22, -fold * 0.6, -0.08, 0.25, fold * 0.5, -0.29, -0.06, -fold * 0.1, -0.29);
  pushTri(out, -0.18, -fold * 0.6, 0.08, -0.04, -fold * 0.1, 0.29, 0.28, fold * 0.5, 0.26);
  // Underside thickness rib
  pushTri(out, -0.35, -fold, 0, 0.32, -fold, 0, 0, fold * 0.4, -0.16);
  pushTri(out, -0.35, -fold, 0, 0, fold * 0.4, 0.16, 0.32, -fold, 0);
  return buildFromPositions(out);
}

const ZERO_MATRIX = new Matrix4().makeScale(0, 0, 0);
const WHITE = new Color("#ffffff");

/**
 * Single-draw-call BatchedMesh debris pool with 5 low-poly shapes (rubble clump, wood splinter,
 * jagged shard, metal bar, leaf cluster). Samples live ground height so chunks settle flush on
 * roads, kerbs, and slopes, then sleep with zero per-frame CPU/GPU overhead until shrinking out.
 */
export class DebrisPool {
  readonly mesh: BatchedMesh;
  private readonly capacity: number;
  private readonly slots: DebrisSlot[];
  private readonly geometryIds: Record<DebrisShape, number>;
  private readonly geometries: BufferGeometry[] = [];
  private readonly material: MeshStandardMaterial;
  private readonly random: () => number;
  private readonly groundAt: ((x: number, y: number) => number) | undefined;
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly scaleVec = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly color = new Color();

  constructor(
    vfx: number,
    random: () => number,
    capacity = BASE_CAPACITY,
    groundAt?: (x: number, y: number) => number,
  ) {
    this.random = random;
    this.groundAt = groundAt;
    this.capacity = Math.max(1, Math.ceil(capacity * vfx));

    const clump = clumpGeometry();
    const splinter = splinterGeometry();
    const shard = shardGeometry();
    const bar = barGeometry();
    const leaf = leafClusterGeometry();
    this.geometries.push(clump, splinter, shard, bar, leaf);

    let totalVertices = 0;
    for (const geo of this.geometries) totalVertices += geo.getAttribute("position").count;

    this.material = new MeshStandardMaterial({ roughness: 0.78, flatShading: true });
    this.mesh = new BatchedMesh(this.capacity, totalVertices, 0, this.material);
    this.mesh.sortObjects = false;
    this.mesh.frustumCulled = false;
    this.mesh.perObjectFrustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;

    this.geometryIds = {
      clump: this.mesh.addGeometry(clump),
      splinter: this.mesh.addGeometry(splinter),
      shard: this.mesh.addGeometry(shard),
      bar: this.mesh.addGeometry(bar),
      leaf: this.mesh.addGeometry(leaf),
    };

    this.slots = new Array<DebrisSlot>(this.capacity);
    for (let i = 0; i < this.capacity; i++) {
      this.mesh.addInstance(this.geometryIds.clump);
      this.mesh.setMatrixAt(i, ZERO_MATRIX);
      this.mesh.setColorAt(i, WHITE);
      this.mesh.setVisibleAt(i, false);
      this.slots[i] = {
        active: false,
        shape: "clump",
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        life: 0,
        size: 1,
        sx: 1,
        sy: 1,
        sz: 1,
        floor: 0,
        floorX: 0,
        floorY: 0,
        restTiltX: 0,
        restTiltZ: 0,
        sleeping: false,
      };
    }
  }

  get count(): number {
    let alive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i]!.active) alive++;
    }
    return alive;
  }

  emit(chunks: readonly Chunk[], floor: number): void {
    this.mesh.visible = true;
    for (let c = 0; c < chunks.length; c++) {
      const chunk = chunks[c]!;
      const index = this.allocateSlot();
      const slot = this.slots[index]!;
      const shape: DebrisShape = chunk.shape ?? "clump";
      const sampledFloor = this.groundAt ? this.groundAt(chunk.x, chunk.y) : floor;

      slot.active = true;
      slot.shape = shape;
      slot.x = chunk.x;
      slot.y = chunk.y;
      slot.z = chunk.z;
      slot.vx = chunk.vx;
      slot.vy = chunk.vy;
      slot.vz = chunk.vz;
      slot.rx = this.random() * Math.PI * 2;
      slot.ry = this.random() * Math.PI * 2;
      slot.rz = this.random() * Math.PI * 2;
      slot.vrx = (this.random() - 0.5) * SPIN;
      slot.vry = (this.random() - 0.5) * SPIN;
      slot.vrz = (this.random() - 0.5) * SPIN;
      slot.life = chunk.life;
      slot.size = chunk.size;
      if (!chunk.shape && chunk.dims) {
        slot.sx = chunk.dims[0];
        slot.sy = chunk.dims[1];
        slot.sz = chunk.dims[2];
      } else {
        slot.sx = 0.85 + this.random() * 0.35;
        slot.sy = 0.85 + this.random() * 0.32;
        slot.sz = 0.85 + this.random() * 0.35;
      }
      slot.floor = sampledFloor;
      slot.floorX = chunk.x;
      slot.floorY = chunk.y;
      slot.restTiltX = (this.random() - 0.5) * 0.12;
      slot.restTiltZ = (this.random() - 0.5) * 0.12;
      slot.sleeping = false;

      this.mesh.setGeometryIdAt(index, this.geometryIds[shape]);
      this.mesh.setColorAt(index, this.color.set(chunk.color));
      this.mesh.setVisibleAt(index, true);
      this.writeMatrix(index, slot, Math.min(1, slot.life / SHRINK_SECONDS));
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    const rigidSlow = Math.exp(-AIR_DRAG * dt);
    const leafSlow = Math.exp(-LEAF_DRAG * dt);

    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i]!;
      if (!slot.active) continue;

      slot.life -= dt;
      if (slot.life <= 0) {
        slot.active = false;
        this.mesh.setVisibleAt(i, false);
        continue;
      }

      if (slot.sleeping && slot.life > SHRINK_SECONDS) continue;
      slot.sleeping = false;

      const isLeaf = slot.shape === "leaf";
      const slow = isLeaf ? leafSlow : rigidSlow;
      const gravity = isLeaf ? LEAF_GRAVITY : GRAVITY;

      slot.vx *= slow;
      slot.vy *= slow;
      slot.vz -= gravity * dt;
      slot.x += slot.vx * dt;
      slot.y += slot.vy * dt;
      slot.z += slot.vz * dt;

      if (this.groundAt) {
        const fdx = slot.x - slot.floorX;
        const fdy = slot.y - slot.floorY;
        if (fdx * fdx + fdy * fdy > FLOOR_REFRESH_SQ) {
          slot.floor = this.groundAt(slot.x, slot.y);
          slot.floorX = slot.x;
          slot.floorY = slot.y;
        }
      }

      const halfY = slot.size * slot.sy * HALF_HEIGHT[slot.shape];
      let rest = slot.floor + halfY;

      if (slot.z <= rest) {
        if (this.groundAt) {
          const fdx = slot.x - slot.floorX;
          const fdy = slot.y - slot.floorY;
          if (fdx * fdx + fdy * fdy > EXACT_CONTACT_SQ) {
            slot.floor = this.groundAt(slot.x, slot.y);
            slot.floorX = slot.x;
            slot.floorY = slot.y;
            rest = slot.floor + halfY;
          }
        }
        if (slot.z <= rest) {
          slot.z = rest;
          slot.vz = Math.abs(slot.vz) * (isLeaf ? LEAF_BOUNCE : BOUNCE);
          slot.vx *= GROUND_FRICTION;
          slot.vy *= GROUND_FRICTION;
          slot.vrx *= GROUND_FRICTION;
          slot.vry *= GROUND_FRICTION;
          slot.vrz *= GROUND_FRICTION;

          const settle = Math.min(1, 12 * dt);
          const dx = Math.atan2(
            Math.sin(slot.restTiltX - slot.rx),
            Math.cos(slot.restTiltX - slot.rx),
          );
          const dz = Math.atan2(
            Math.sin(slot.restTiltZ - slot.rz),
            Math.cos(slot.restTiltZ - slot.rz),
          );
          slot.rx += dx * settle;
          slot.rz += dz * settle;

          if (
            slot.life > SHRINK_SECONDS &&
            Math.abs(slot.vx) < 0.08 &&
            Math.abs(slot.vy) < 0.08 &&
            Math.abs(slot.vz) < 0.2 &&
            Math.abs(slot.vrx) < 0.15 &&
            Math.abs(slot.vry) < 0.15 &&
            Math.abs(slot.vrz) < 0.15 &&
            Math.abs(dx) < 0.04 &&
            Math.abs(dz) < 0.04
          ) {
            slot.vx = 0;
            slot.vy = 0;
            slot.vz = 0;
            slot.vrx = 0;
            slot.vry = 0;
            slot.vrz = 0;
            slot.rx = slot.restTiltX;
            slot.rz = slot.restTiltZ;
            slot.z = rest;
            slot.sleeping = true;
          }
        }
      }

      slot.rx += slot.vrx * dt;
      slot.ry += slot.vry * dt;
      slot.rz += slot.vrz * dt;

      this.writeMatrix(i, slot, Math.min(1, slot.life / SHRINK_SECONDS));
    }
  }

  expire(): void {
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i]!;
      if (!slot.active) continue;
      slot.active = false;
      this.mesh.setVisibleAt(i, false);
    }
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
    for (const geometry of this.geometries) geometry.dispose();
  }

  private allocateSlot(): number {
    let oldest = 0;
    let lowestLife = Infinity;
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i]!;
      if (!slot.active) return i;
      if (slot.life < lowestLife) {
        lowestLife = slot.life;
        oldest = i;
      }
    }
    return oldest;
  }

  private writeMatrix(index: number, slot: DebrisSlot, shrink: number): void {
    this.position.set(slot.x, slot.z, -slot.y);
    this.rotation.setFromEuler(this.euler.set(slot.rx, slot.ry, slot.rz, "YXZ"));
    this.scaleVec.set(
      slot.size * slot.sx * shrink,
      slot.size * slot.sy * shrink,
      slot.size * slot.sz * shrink,
    );
    this.mesh.setMatrixAt(index, this.matrix.compose(this.position, this.rotation, this.scaleVec));
  }
}
