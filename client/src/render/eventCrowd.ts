import {
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { idleMotion, motionRows, protestMotion, type ClipTable } from "./crowdMotion.ts";
import { PLACARD_HEX, placardGeometries, type EventFigure } from "./eventDressing.ts";
import { dressed, figureLayer } from "./figures.ts";
import { InstanceLayer, restRows } from "./instanceLayer.ts";
import { crowdRig } from "./models/crowdRig.ts";
import { CROWD_BODY, CROWD_FACES, type CrowdPart } from "./models/library.ts";
import { crowdOutfit, partGeometry, type PersonColours } from "./models/people.ts";

const PLACARD_GRIP = new Vector3(0.12, 1.45, 0.32);
const PLACARD_PUMP = 0.12;
const PLACARD_SWAY = 0.14;
const PLACARD_NOD = 0.07;
export const ANIMATE_RADIUS = 180;
const SITE_CLUSTER_RADIUS = 40;

const scratchOffset = new Vector3();
const scratchEuler = new Euler();
const scratchRotation = new Quaternion();
const scratchScale = new Vector3(1, 1, 1);
const scratchLocal = new Matrix4();

/** Computes the world matrix of a pumped/swayed placard from its figure's base matrix and clip phase. */
export function placardWorldMatrix(base: Matrix4, phase: number, out = new Matrix4()): Matrix4 {
  const angle = phase * Math.PI * 2;
  scratchOffset.set(
    PLACARD_GRIP.x,
    PLACARD_GRIP.y + Math.sin(angle * 4) * PLACARD_PUMP,
    PLACARD_GRIP.z,
  );
  scratchEuler.set(Math.sin(angle * 2) * PLACARD_SWAY, 0, Math.cos(angle * 4) * PLACARD_NOD);
  scratchRotation.setFromEuler(scratchEuler);
  scratchLocal.compose(scratchOffset, scratchRotation, scratchScale);
  return out.multiplyMatrices(base, scratchLocal);
}

interface FigureEntry {
  index: number;
  look: number;
  placard: boolean;
}

interface VariantBatch {
  layer: InstanceLayer;
  geometry: BufferGeometry;
  figures: FigureEntry[];
}

interface PlacardEntry {
  index: number;
  look: number;
  base: Matrix4;
}

interface PlacardBatch {
  sticks: InstanceLayer;
  boards: InstanceLayer;
  stickGeometry: BufferGeometry;
  boardGeometry: BufferGeometry;
  entries: PlacardEntry[];
}

interface ProtestSite {
  x: number;
  z: number;
  radius: number;
}

interface SiteCluster {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  points: [number, number][];
}

function clusterSites(crowd: readonly EventFigure[]): ProtestSite[] {
  const clusters: SiteCluster[] = [];
  for (const { at } of crowd) {
    const x = at.elements[12]!;
    const z = at.elements[14]!;
    let match: SiteCluster | undefined;
    for (const cluster of clusters) {
      const cx = (cluster.minX + cluster.maxX) / 2;
      const cz = (cluster.minZ + cluster.maxZ) / 2;
      if (Math.hypot(x - cx, z - cz) <= SITE_CLUSTER_RADIUS) {
        match = cluster;
        break;
      }
    }
    if (match) {
      match.minX = Math.min(match.minX, x);
      match.maxX = Math.max(match.maxX, x);
      match.minZ = Math.min(match.minZ, z);
      match.maxZ = Math.max(match.maxZ, z);
      match.points.push([x, z]);
    } else {
      clusters.push({ minX: x, maxX: x, minZ: z, maxZ: z, points: [[x, z]] });
    }
  }
  return clusters.map(({ minX, maxX, minZ, maxZ, points }) => {
    const x = (minX + maxX) / 2;
    const z = (minZ + maxZ) / 2;
    let radius = 0;
    for (const [px, pz] of points) radius = Math.max(radius, Math.hypot(px - x, pz - z));
    return { x, z, radius };
  });
}

/** Instanced protest crowd and animated placards for daily city events. */
export class EventCrowd {
  private readonly layers: VariantBatch[] = [];
  private readonly placards: PlacardBatch | undefined;
  private readonly sites: ProtestSite[];
  private readonly motion = idleMotion();
  private readonly rows = restRows();
  private readonly matrix = new Matrix4();
  private lastTime = 0;

  constructor(
    parent: Object3D,
    crowd: readonly EventFigure[],
    placardMaterial: Material,
    shadows: boolean,
    name: string,
    private readonly table: ClipTable = crowdRig().table,
  ) {
    const batches = new Map<CrowdPart, VariantBatch>();
    const colours: PersonColours = {
      skin: 0,
      hair: 0,
      top: 0,
      bottom: 0,
      headwear: 0,
      face: CROWD_FACES[0],
    };
    const headwearColours: PersonColours = {
      skin: 0,
      hair: 0,
      top: 0,
      bottom: 0,
      headwear: 0,
      face: CROWD_FACES[0],
    };
    const placardFigures: EventFigure[] = [];
    for (const figure of crowd) {
      const hasPlacard = figure.placard !== undefined;
      if (hasPlacard) placardFigures.push(figure);
      const outfit = crowdOutfit(figure.variant);
      const bodyColours = dressed(figure.variant, figure.look, undefined, colours);
      headwearColours.skin = bodyColours.skin;
      headwearColours.hair = bodyColours.hair;
      headwearColours.top = bodyColours.headwear;
      headwearColours.bottom = bodyColours.bottom;
      protestMotion(this.table, figure.look, 0, hasPlacard, this.motion);
      const rows = motionRows(this.table, this.motion, this.rows);
      for (const [part, partColours] of [
        [CROWD_BODY, bodyColours],
        [bodyColours.face, bodyColours],
        [outfit.top, bodyColours],
        [outfit.bottom, bodyColours],
        [outfit.headwear, headwearColours],
      ] as const) {
        let batch = batches.get(part);
        if (!batch) {
          const geometry = partGeometry(part);
          const layer = figureLayer(parent, geometry, { cast: shadows, receive: true }, name);
          batch = { layer, geometry, figures: [] };
          batches.set(part, batch);
          this.layers.push(batch);
        }
        const index = batch.layer.drawn;
        batch.layer.pushZoned(figure.at, partColours, rows);
        batch.figures.push({ index, look: figure.look, placard: hasPlacard });
      }
    }
    for (const batch of this.layers) batch.layer.end();

    if (placardFigures.length > 0) {
      const { stick, board } = placardGeometries();
      const sticks = new InstanceLayer(parent, stick, placardMaterial, {
        castShadow: shadows,
        receiveShadow: true,
        initialCapacity: placardFigures.length,
        name,
      });
      const boards = new InstanceLayer(parent, board, placardMaterial, {
        colored: true,
        castShadow: shadows,
        receiveShadow: true,
        initialCapacity: placardFigures.length,
        name,
      });
      const entries: PlacardEntry[] = [];
      for (const figure of placardFigures) {
        const index = sticks.drawn;
        protestMotion(this.table, figure.look, 0, true, this.motion);
        placardWorldMatrix(figure.at, this.motion.phase, this.matrix);
        sticks.pushMatrix(this.matrix);
        boards.pushMatrix(this.matrix, PLACARD_HEX[figure.placard! % PLACARD_HEX.length]);
        entries.push({ index, look: figure.look, base: figure.at.clone() });
      }
      sticks.end();
      boards.end();
      this.placards = {
        sticks,
        boards,
        stickGeometry: stick,
        boardGeometry: board,
        entries,
      };
    }

    this.sites = clusterSites(crowd);
  }

  animate(time: number, camera?: Vector3): void {
    if (this.layers.length === 0 || time === this.lastTime) return;
    if (
      camera &&
      !this.sites.some(
        (site) => Math.hypot(camera.x - site.x, camera.z - site.z) <= ANIMATE_RADIUS + site.radius,
      )
    ) {
      return;
    }
    this.lastTime = time;
    for (const batch of this.layers) {
      for (const figure of batch.figures) {
        protestMotion(this.table, figure.look, time, figure.placard, this.motion);
        batch.layer.setMotionAt(figure.index, motionRows(this.table, this.motion, this.rows));
      }
      batch.layer.commitMotion();
    }
    if (this.placards) {
      const { sticks, boards, entries } = this.placards;
      for (const entry of entries) {
        protestMotion(this.table, entry.look, time, true, this.motion);
        placardWorldMatrix(entry.base, this.motion.phase, this.matrix);
        sticks.setMatrixAt(entry.index, this.matrix);
        boards.setMatrixAt(entry.index, this.matrix);
      }
      sticks.commitMatrices();
      boards.commitMatrices();
    }
  }

  dispose(): void {
    for (const batch of this.layers) {
      batch.layer.dispose();
      batch.geometry.dispose();
    }
    if (this.placards) {
      this.placards.sticks.dispose();
      this.placards.boards.dispose();
      this.placards.stickGeometry.dispose();
      this.placards.boardGeometry.dispose();
    }
  }
}
