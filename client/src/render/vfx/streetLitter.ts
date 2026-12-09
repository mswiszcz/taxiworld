import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Matrix4,
  MathUtils,
  MeshLambertMaterial,
  OctahedronGeometry,
  Quaternion,
  Vector3,
} from "three";
import type { Mover } from "../crowdMood.ts";
import {
  FLYER_ATLAS_COLS,
  FLYER_ATLAS_ROWS,
  createFlyerAtlas,
  type FlyerAtlas,
  type FlyerImageLoader,
} from "./flyerAtlas.ts";
import type { StreetEnvironment } from "./streetEnvironment.ts";

export type LitterKind = "flyer" | "trash" | "leaf";

export interface StreetLitterSite {
  insideBuilding(x: number, y: number): boolean;
  isInWater(x: number, y: number): boolean;
  groundHeight(x: number, y: number): number;
}

export interface StreetLitterOptions {
  capacity: number;
  radius: number;
  wakeRange: number;
  env: StreetEnvironment;
  site: StreetLitterSite;
  random?: () => number;
  flyerCreatives?: readonly string[];
  flyerLoader?: FlyerImageLoader;
  anisotropy?: number;
}

export interface LitterFocus {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
}

interface LitterSlot {
  active: boolean;
  kind: LitterKind;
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
  scale: number;
  phase: number;
  floor: number;
  floorX: number;
  floorY: number;
}

const FLYER_TINTS = ["#FFFFFF", "#FAF6EE", "#F5EFE4"];
const TRASH_COLORS = ["#EFECE6", "#D9C3A3", "#D86A58", "#4B86AD", "#C4CAD1", "#5EA882"];
const GREEN_LEAF_COLORS = ["#4CBB4A", "#2E9E45", "#7ED455", "#6CB83E"];
const AUTUMN_LEAF_COLORS = ["#F2A21D", "#D4601C", "#FFD84A", "#C95B24"];

const MAX_WAKES = 16;
const MIN_WAKE_SPEED = 4;
const WAKE_RADIUS = 5.5;
const WAKE_RADIUS_SQ = WAKE_RADIUS * WAKE_RADIUS;
const MAX_RESPAWNS_PER_FRAME = 8;
const RESPAWN_ATTEMPTS = 4;
const FLOOR_REFRESH_SQ = 9;
const MAX_DT = 0.05;
const CLEAR_EYE_NEAR = 1.6;
const CLEAR_EYE_FAR = 3.2;

const GRAVITY: Record<LitterKind, number> = {
  flyer: 4.5,
  leaf: 3.8,
  trash: 11.0,
};

const AIR_DRAG: Record<LitterKind, number> = {
  flyer: 2.4,
  leaf: 2.8,
  trash: 1.2,
};

const LIGHTNESS: Record<LitterKind, number> = {
  flyer: 1.0,
  leaf: 1.1,
  trash: 0.55,
};

const CLEARANCE: Record<LitterKind, number> = {
  flyer: 0.04,
  leaf: 0.04,
  trash: 0.08,
};

function buildNonIndexed(positions: number[], uvs?: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  if (uvs) geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.computeVertexNormals();
  return geometry;
}

/** 4-triangle folded portrait handbill (~0.24 m x 0.34 m) mapped to one cell of the flyer atlas. */
export function flyerGeometry(
  col = 0,
  row = 0,
  cols = FLYER_ATLAS_COLS,
  rows = FLYER_ATLAS_ROWS,
): BufferGeometry {
  const hw = 0.12;
  const hd = 0.17;
  const fold = 0.028;
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const vTop = 1 - row / rows;
  const vMid = 1 - (row + 0.5) / rows;
  const vBot = 1 - (row + 1) / rows;
  return buildNonIndexed(
    [
      // Top half (-hd to 0)
      -hw,
      0,
      -hd,
      hw,
      0,
      -hd,
      hw,
      fold,
      0,
      -hw,
      0,
      -hd,
      hw,
      fold,
      0,
      -hw,
      fold,
      0,
      // Bottom half (0 to +hd)
      -hw,
      fold,
      0,
      hw,
      fold,
      0,
      hw,
      0.006,
      hd,
      -hw,
      fold,
      0,
      hw,
      0.006,
      hd,
      -hw,
      0.006,
      hd,
    ],
    [
      u0,
      vTop,
      u1,
      vTop,
      u1,
      vMid,
      u0,
      vTop,
      u1,
      vMid,
      u0,
      vMid,
      u0,
      vMid,
      u1,
      vMid,
      u1,
      vBot,
      u0,
      vMid,
      u1,
      vBot,
      u0,
      vBot,
    ],
  );
}

/** 4-triangle V-folded diamond (~0.22 m x 0.15 m) for drifting leaves. */
export function leafGeometry(): BufferGeometry {
  const tip = 0.11;
  const stem = -0.11;
  const mid = -0.015;
  const half = 0.075;
  const curl = 0.024;
  return buildNonIndexed([
    // Left blade
    stem,
    0,
    0,
    tip,
    0.008,
    0,
    mid,
    curl,
    -half,
    // Right blade
    stem,
    0,
    0,
    mid,
    curl,
    half,
    tip,
    0.008,
    0,
    // Subtle underside bevel triangles for fuller silhouette
    stem,
    0,
    0,
    mid,
    curl,
    -half,
    -0.06,
    0.01,
    -half * 0.6,
    stem,
    0,
    0,
    -0.06,
    0.01,
    half * 0.6,
    mid,
    curl,
    half,
  ]);
}

/** Low-poly crumpled wrapper/cup (8 triangles, ~0.18 m across) with deterministic vertex jitter. */
export function trashGeometry(): BufferGeometry {
  const raw = new OctahedronGeometry(0.11, 0);
  const geometry = raw.index ? raw.toNonIndexed() : raw;
  if (raw.index) raw.dispose();
  geometry.deleteAttribute("uv");
  const pos = geometry.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    // Deterministic hash on quantized corner so coincident vertices move identically
    const qx = Math.round(vx * 100);
    const qy = Math.round(vy * 100);
    const qz = Math.round(vz * 100);
    const h = Math.sin(qx * 12.9898 + qy * 78.233 + qz * 37.719) * 43758.5453;
    const jx = (h - Math.floor(h) - 0.5) * 0.04;
    const jy = (Math.sin(qx * 39.3 + qz * 11.7) * 0.5 + 0.5 - 0.5) * 0.03;
    const jz = (Math.cos(qy * 27.1 + qx * 53.9) * 0.5 + 0.5 - 0.5) * 0.04;
    pos.setXYZ(i, (vx + jx) * 1.15, (vy + jy) * 0.72, (vz + jz) * 0.9);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const ZERO_MATRIX = new Matrix4().makeScale(0, 0, 0);
const WHITE = new Color("#ffffff");

function configureBatch(mesh: BatchedMesh): void {
  mesh.sortObjects = false;
  mesh.frustumCulled = false;
  mesh.perObjectFrustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
}

/**
 * Reactive BatchedMesh layers of parody-ad street flyers, trash, and park/tree leaves
 * that tumble in the breeze and swirl upward in vehicle slipstreams.
 */
export class StreetLitter {
  readonly flyerMesh: BatchedMesh;
  readonly propMesh: BatchedMesh;
  private readonly capacity: number;
  private readonly radius: number;
  private readonly radiusSq: number;
  private readonly wakeRangeSq: number;
  private readonly env: StreetEnvironment;
  private readonly site: StreetLitterSite;
  private readonly random: () => number;
  private readonly atlas: FlyerAtlas;
  private readonly flyerMaterial: MeshLambertMaterial;
  private readonly propMaterial: MeshLambertMaterial;
  private readonly geometries: BufferGeometry[] = [];
  private readonly flyerGeoIds: number[] = [];
  private readonly propGeoIds: Record<Exclude<LitterKind, "flyer">, number>;
  private readonly slots: LitterSlot[];
  private readonly wakes = new Float32Array(MAX_WAKES * 5);
  private readonly wakeDistSq = new Float32Array(MAX_WAKES);
  private readonly position = new Vector3();
  private readonly euler = new Euler();
  private readonly rotation = new Quaternion();
  private readonly scaleVec = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly color = new Color();
  private filledOnce = false;

  constructor(options: StreetLitterOptions) {
    this.capacity = Math.max(1, options.capacity);
    this.radius = options.radius;
    this.radiusSq = options.radius * options.radius;
    this.wakeRangeSq = options.wakeRange * options.wakeRange;
    this.env = options.env;
    this.site = options.site;
    this.random = options.random ?? Math.random;

    this.atlas = createFlyerAtlas({
      creatives: options.flyerCreatives,
      loader: options.flyerLoader,
      anisotropy: options.anisotropy,
    });
    this.flyerMaterial = new MeshLambertMaterial({
      map: this.atlas.texture,
      flatShading: true,
      side: DoubleSide,
    });
    const flyerGeos: BufferGeometry[] = [];
    let flyerVertices = 0;
    for (let i = 0; i < this.atlas.count; i++) {
      const col = i % this.atlas.cols;
      const row = Math.floor(i / this.atlas.cols);
      const geo = flyerGeometry(col, row, this.atlas.cols, this.atlas.rows);
      flyerGeos.push(geo);
      this.geometries.push(geo);
      flyerVertices += geo.getAttribute("position").count;
    }
    this.flyerMesh = new BatchedMesh(this.capacity, flyerVertices, 0, this.flyerMaterial);
    configureBatch(this.flyerMesh);
    for (const geo of flyerGeos) {
      this.flyerGeoIds.push(this.flyerMesh.addGeometry(geo));
    }

    const trash = trashGeometry();
    const leaf = leafGeometry();
    this.geometries.push(trash, leaf);
    const propVertices = trash.getAttribute("position").count + leaf.getAttribute("position").count;
    this.propMaterial = new MeshLambertMaterial({
      flatShading: true,
      side: DoubleSide,
    });
    this.propMesh = new BatchedMesh(this.capacity, propVertices, 0, this.propMaterial);
    configureBatch(this.propMesh);
    this.propGeoIds = {
      trash: this.propMesh.addGeometry(trash),
      leaf: this.propMesh.addGeometry(leaf),
    };

    const defaultFlyerGeo = this.flyerGeoIds[0]!;
    this.slots = new Array<LitterSlot>(this.capacity);
    for (let i = 0; i < this.capacity; i++) {
      this.flyerMesh.addInstance(defaultFlyerGeo);
      this.flyerMesh.setMatrixAt(i, ZERO_MATRIX);
      this.flyerMesh.setColorAt(i, WHITE);
      this.flyerMesh.setVisibleAt(i, false);

      this.propMesh.addInstance(this.propGeoIds.trash);
      this.propMesh.setMatrixAt(i, ZERO_MATRIX);
      this.propMesh.setColorAt(i, WHITE);
      this.propMesh.setVisibleAt(i, false);

      this.slots[i] = {
        active: false,
        kind: "flyer",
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
        scale: 1,
        phase: 0,
        floor: 0,
        floorX: 0,
        floorY: 0,
      };
    }
  }

  get activeCount(): number {
    let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.slots[i]!.active) n++;
    }
    return n;
  }

  kindCounts(): Record<LitterKind, number> {
    const counts = { flyer: 0, trash: 0, leaf: 0 };
    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i]!;
      if (slot.active) counts[slot.kind]++;
    }
    return counts;
  }

  reset(): void {
    this.filledOnce = false;
    for (let i = 0; i < this.capacity; i++) {
      this.slots[i]!.active = false;
      this.flyerMesh.setVisibleAt(i, false);
      this.propMesh.setVisibleAt(i, false);
    }
  }

  update(
    time: number,
    rawDt: number,
    focus: LitterFocus,
    movers: readonly Mover[],
    eye: Vector3,
  ): void {
    if (rawDt <= 0) return;
    const dt = Math.min(rawDt, MAX_DT);

    const wakeCount = this.collectWakes(focus.x, focus.y, movers);
    const focusVx = focus.vx ?? 0;
    const focusVy = focus.vy ?? 0;
    const focusSpeed = Math.hypot(focusVx, focusVy);
    const forwardHeading = focusSpeed > 3 ? Math.atan2(focusVy, focusVx) : 0;
    const biasForward = this.filledOnce && focusSpeed > 3;

    const maxRespawns = this.filledOnce ? MAX_RESPAWNS_PER_FRAME : this.capacity;
    let respawns = 0;

    // Gentle shifting city breeze
    const windAngle = 0.65 + Math.sin(time * 0.17) * 0.45;
    const windSpeed = 1.6 + Math.sin(time * 0.43) * 0.7;
    const windX = Math.cos(windAngle) * windSpeed;
    const windY = Math.sin(windAngle) * windSpeed;

    for (let i = 0; i < this.capacity; i++) {
      const slot = this.slots[i]!;
      if (slot.active) {
        const dx = slot.x - focus.x;
        const dy = slot.y - focus.y;
        if (dx * dx + dy * dy > this.radiusSq) {
          slot.active = false;
          this.flyerMesh.setVisibleAt(i, false);
          this.propMesh.setVisibleAt(i, false);
        }
      }

      if (!slot.active && respawns < maxRespawns) {
        respawns++;
        if (!this.trySpawn(i, slot, focus.x, focus.y, biasForward, forwardHeading)) {
          continue;
        }
      }

      if (!slot.active) continue;
      this.stepSlot(i, slot, time, dt, windX, windY, wakeCount, eye);
    }

    this.filledOnce = true;
  }

  private collectWakes(fx: number, fy: number, movers: readonly Mover[]): number {
    let count = 0;
    for (let i = 0; i < movers.length; i++) {
      const m = movers[i]!;
      const speed = Math.hypot(m.vx, m.vy);
      if (speed < MIN_WAKE_SPEED) continue;
      const dx = m.x - fx;
      const dy = m.y - fy;
      const d2 = dx * dx + dy * dy;
      if (d2 > this.wakeRangeSq) continue;

      if (count < MAX_WAKES) {
        const base = count * 5;
        this.wakes[base] = m.x;
        this.wakes[base + 1] = m.y;
        this.wakes[base + 2] = m.vx;
        this.wakes[base + 3] = m.vy;
        this.wakes[base + 4] = speed;
        this.wakeDistSq[count] = d2;
        count++;
      } else {
        let worstIdx = 0;
        let worstDist = this.wakeDistSq[0]!;
        for (let k = 1; k < MAX_WAKES; k++) {
          if (this.wakeDistSq[k]! > worstDist) {
            worstDist = this.wakeDistSq[k]!;
            worstIdx = k;
          }
        }
        if (d2 < worstDist) {
          const base = worstIdx * 5;
          this.wakes[base] = m.x;
          this.wakes[base + 1] = m.y;
          this.wakes[base + 2] = m.vx;
          this.wakes[base + 3] = m.vy;
          this.wakes[base + 4] = speed;
          this.wakeDistSq[worstIdx] = d2;
        }
      }
    }
    return count;
  }

  private trySpawn(
    index: number,
    slot: LitterSlot,
    fx: number,
    fy: number,
    biasForward: boolean,
    heading: number,
  ): boolean {
    for (let attempt = 0; attempt < RESPAWN_ATTEMPTS; attempt++) {
      let angle: number;
      let dist: number;
      if (biasForward && this.random() < 0.6) {
        angle = heading + (this.random() - 0.5) * Math.PI;
        dist = 12 + Math.sqrt(this.random()) * Math.max(4, this.radius - 12);
      } else {
        angle = this.random() * Math.PI * 2;
        dist = 4 + Math.sqrt(this.random()) * Math.max(4, this.radius - 4);
      }
      const sx = fx + Math.cos(angle) * dist;
      const sy = fy + Math.sin(angle) * dist;

      if (this.site.insideBuilding(sx, sy) || this.site.isInWater(sx, sy)) continue;

      const leafTone = this.env.leafContext(sx, sy);
      let kind: LitterKind;
      let hex: string;
      if (leafTone !== undefined && this.random() < 0.65) {
        kind = "leaf";
        const useAutumn = leafTone === "autumn" ? this.random() < 0.85 : this.random() < 0.25;
        const palette = useAutumn ? AUTUMN_LEAF_COLORS : GREEN_LEAF_COLORS;
        hex = palette[Math.floor(this.random() * palette.length)]!;
      } else {
        if (leafTone === undefined) {
          const comm = this.env.commercialWeight(sx, sy);
          if (this.random() > comm) continue;
        }
        if (this.random() < 0.55) {
          kind = "flyer";
          hex = FLYER_TINTS[Math.floor(this.random() * FLYER_TINTS.length)]!;
        } else {
          kind = "trash";
          hex = TRASH_COLORS[Math.floor(this.random() * TRASH_COLORS.length)]!;
        }
      }

      const floor = this.site.groundHeight(sx, sy);
      const lift = kind === "leaf" && this.random() < 0.3 ? 0.5 + this.random() * 2.3 : 0;

      slot.active = true;
      slot.kind = kind;
      slot.x = sx;
      slot.y = sy;
      slot.z = floor + CLEARANCE[kind] + lift;
      slot.vx = (this.random() - 0.5) * 0.8;
      slot.vy = (this.random() - 0.5) * 0.8;
      slot.vz = lift > 0 ? -0.3 : 0;
      slot.rx = lift > 0 ? this.random() * Math.PI : (this.random() - 0.5) * 0.12;
      slot.ry = this.random() * Math.PI * 2;
      slot.rz = lift > 0 ? this.random() * Math.PI : (this.random() - 0.5) * 0.12;
      slot.vrx = 0;
      slot.vry = (this.random() - 0.5) * 1.2;
      slot.vrz = 0;
      slot.scale = 0.85 + this.random() * 0.35;
      slot.phase = this.random() * Math.PI * 2;
      slot.floor = floor;
      slot.floorX = sx;
      slot.floorY = sy;

      if (kind === "flyer") {
        const poster = Math.floor(this.random() * this.flyerGeoIds.length);
        this.flyerMesh.setGeometryIdAt(index, this.flyerGeoIds[poster]!);
        this.flyerMesh.setColorAt(index, this.color.set(hex));
        this.flyerMesh.setVisibleAt(index, true);
        this.propMesh.setVisibleAt(index, false);
      } else {
        this.propMesh.setGeometryIdAt(index, this.propGeoIds[kind]);
        this.propMesh.setColorAt(index, this.color.set(hex));
        this.propMesh.setVisibleAt(index, true);
        this.flyerMesh.setVisibleAt(index, false);
      }
      return true;
    }
    return false;
  }

  private stepSlot(
    index: number,
    slot: LitterSlot,
    time: number,
    dt: number,
    windX: number,
    windY: number,
    wakeCount: number,
    eye: Vector3,
  ): void {
    const kind = slot.kind;
    const minZ = slot.floor + CLEARANCE[kind];
    const lightness = LIGHTNESS[kind];

    // Vehicle slipstream wakes (own cab, rivals, traffic)
    for (let w = 0; w < wakeCount; w++) {
      const base = w * 5;
      const wx = this.wakes[base]!;
      const wy = this.wakes[base + 1]!;
      const dx = slot.x - wx;
      const dy = slot.y - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= WAKE_RADIUS_SQ) continue;

      const d = Math.sqrt(d2);
      const wvx = this.wakes[base + 2]!;
      const wvy = this.wakes[base + 3]!;
      const wSpeed = this.wakes[base + 4]!;
      const falloff = 1 - d / WAKE_RADIUS;
      const strength = Math.min(1.6, (wSpeed - MIN_WAKE_SPEED) / 18) * falloff;
      const fx = wvx / wSpeed;
      const fy = wvy / wSpeed;
      const px = -fy;
      const py = fx;
      const ahead = dx * fx + dy * fy;
      const side = dx * px + dy * py >= 0 ? 1 : -1;
      const swirl = ahead >= 0 ? side : -side;

      const kick = strength * lightness * dt;
      slot.vx += (fx * 14 + px * swirl * 9) * kick;
      slot.vy += (fy * 14 + py * swirl * 9) * kick;
      slot.vz += 18 * kick;

      if (slot.z <= minZ + 0.06) {
        slot.vz = Math.max(slot.vz, (2.2 + 2.5 * strength) * lightness);
      }

      const spinKick = 10 * kick;
      slot.vrx += (this.random() - 0.5) * spinKick;
      slot.vry += swirl * spinKick;
      slot.vrz += (this.random() - 0.5) * spinKick;
    }

    const airborne = slot.z > minZ + 0.03;
    const damp = Math.exp(-AIR_DRAG[kind] * dt);

    if (airborne) {
      const gust = 0.7 + 0.3 * Math.sin(time * 2.1 + slot.phase);
      slot.vx = (slot.vx + (windX * gust - slot.vx) * 0.9 * dt) * damp;
      slot.vy = (slot.vy + (windY * gust - slot.vy) * 0.9 * dt) * damp;
      slot.vz -= GRAVITY[kind] * dt;

      if (kind === "flyer" || kind === "leaf") {
        // Gentle aerodynamic flutter slows fall and rocks pitch/roll
        const flutter = Math.sin(time * 7.5 + slot.phase);
        slot.vz += Math.max(0, -slot.vz) * 0.4 * dt;
        slot.vx += Math.cos(slot.phase + time * 3.1) * 1.1 * dt;
        slot.vy += Math.sin(slot.phase + time * 2.7) * 1.1 * dt;
        slot.vrx += flutter * 4.5 * dt;
        slot.vrz += Math.cos(time * 6.3 + slot.phase) * 4.5 * dt;
      }
    } else {
      // Gentle ground skitter from wind gusts
      const skitter = kind === "trash" ? 0.12 : 0.32;
      const gust = Math.max(0, Math.sin(time * 1.4 + slot.phase * 2));
      slot.vx = slot.vx * Math.exp(-5.5 * dt) + windX * skitter * gust * dt;
      slot.vy = slot.vy * Math.exp(-5.5 * dt) + windY * skitter * gust * dt;
    }

    slot.x += slot.vx * dt;
    slot.y += slot.vy * dt;
    slot.z += slot.vz * dt;

    // Refresh cached floor height only when particle moves > 3 m horizontally
    const fdx = slot.x - slot.floorX;
    const fdy = slot.y - slot.floorY;
    if (fdx * fdx + fdy * fdy > FLOOR_REFRESH_SQ) {
      slot.floor = this.site.groundHeight(slot.x, slot.y);
      slot.floorX = slot.x;
      slot.floorY = slot.y;
    }

    const updatedMinZ = slot.floor + CLEARANCE[kind];
    if (slot.z <= updatedMinZ) {
      slot.z = updatedMinZ;
      if (kind === "trash" && slot.vz < -1.2) {
        slot.vz = -slot.vz * 0.25;
      } else {
        slot.vz = 0;
      }
      slot.vx *= 0.85;
      slot.vy *= 0.85;
      if (kind !== "trash") {
        // Settle flat on pavement while allowing slow yaw spin
        const settle = Math.min(1, 9 * dt);
        slot.rx += (0 - slot.rx) * settle;
        slot.rz += (0 - slot.rz) * settle;
        slot.vrx *= 0.6;
        slot.vrz *= 0.6;
      }
      slot.vry *= 0.88;
    }

    slot.rx += slot.vrx * dt;
    slot.ry += slot.vry * dt;
    slot.rz += slot.vrz * dt;
    slot.vrx *= 0.96;
    slot.vry *= 0.96;
    slot.vrz *= 0.96;

    // Near-camera fade (Three.js coordinates: x, z, -y)
    const ex = slot.x - eye.x;
    const ey = slot.z - eye.y;
    const ez = -slot.y - eye.z;
    const eyeDist = Math.hypot(ex, ey, ez);
    const fade = MathUtils.smoothstep(eyeDist, CLEAR_EYE_NEAR, CLEAR_EYE_FAR);
    const s = slot.scale * fade;

    this.position.set(slot.x, slot.z, -slot.y);
    this.rotation.setFromEuler(this.euler.set(slot.rx, slot.ry, slot.rz));
    this.matrix.compose(this.position, this.rotation, this.scaleVec.set(s, s, s));
    const target = kind === "flyer" ? this.flyerMesh : this.propMesh;
    target.setMatrixAt(index, this.matrix);
  }

  dispose(): void {
    this.flyerMesh.dispose();
    this.propMesh.dispose();
    this.flyerMaterial.dispose();
    this.propMaterial.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    this.atlas.dispose();
  }
}
