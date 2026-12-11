import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Material,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
} from "three";
import {
  AD_CREATIVE_ID,
  AD_FACES,
  AD_FRAMES,
  parodyCreativeFor,
  type AdAssignment,
  type AdFace,
  type AdSlot,
  type AdSlotKind,
  type Vec2,
} from "@taxiworld/shared";
import { drawnCreative } from "../game/drawnCreative.ts";
import type { Billboards } from "../platform/platform.ts";
import { adAssetUrl } from "../net/serverUrl.ts";
import { AdAtlas, applyAtlasUv, type UvRect } from "./adAtlas.ts";
import { WALL_AD_OFFSET, type WallAdMount } from "./buildings/wallAds.ts";

export type TextureLoad = (url: string) => Promise<Texture>;
export type GroundHeight = (x: number, y: number) => number;

export interface BusStopAdMount {
  id: number;
  position: Vector3;
  rotation: Quaternion;
}

export interface AdViewOptions {
  loader?: TextureLoad;
  billboards?: Billboards;
  wallMounts?: ReadonlyMap<number, WallAdMount>;
  busStops?: readonly BusStopAdMount[];
  castShadow?: boolean;
  lowQuality?: boolean;
}

const UP = new Vector3(0, 1, 0);
const UNIT = new Vector3(1, 1, 1);
const FRAME_COLOR = 0x2b2f3a;
const PLACEHOLDER_HEX = "#f2e8cf";
const WHITE = 0xffffff;
const WALL_OFFSET = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
const WALL_AD_FLOOR = 0.25;
const WALL_AD_PUSH = 0.03;
const WALL_BAR = { overhang: 0.24, height: 0.14, depth: 0.14, centre: 0.06 };
const BUS_STOP_AD_FLOOR = 0.35;
const BUS_STOP_POSTER = { width: 0.74, height: 1.12 };
const BUS_STOP_BEZEL = {
  size: new Vector3(0.055, 1.52, 0.78),
  offset: new Vector3(-0.658, 1.28, 1.32),
};
const BUS_STOP_FACE_X = { front: -0.624, back: -0.692 };
const REPORT_DELAY_MS = 500;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

type AtlasKey = "wide" | "portrait";

interface SlotPlan {
  kind: AdSlotKind;
  faces: Matrix4[];
}

interface SlotPiece {
  slotId: number;
  matrix: Matrix4;
}

interface BoxPiece {
  matrix: Matrix4;
  slotId?: number;
  busStopId?: number;
}

interface SlotInstance {
  mesh: InstancedMesh;
  index: number;
  matrix: Matrix4;
}

interface FaceGroup {
  atlas: AtlasKey;
  uvRect: InstancedBufferAttribute;
  creatives: string[];
  reportable: boolean;
}

const loadCreative: TextureLoad = async (url) => {
  const texture = await new TextureLoader().loadAsync(url);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

function offset(position: Vec2, heading: number, across: number, along: number): Vec2 {
  const [x, y] = position;
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  return [x + cos * across - sin * along, y + sin * across + cos * along];
}

function place(point: Vec2, y: number, heading: number, size: Vector3): Matrix4 {
  const cos = Math.cos(heading);
  const sin = Math.sin(heading);
  const along = new Vector3(-sin, 0, -cos);
  const normal = new Vector3(cos, 0, -sin);
  return new Matrix4()
    .makeBasis(along, UP, normal)
    .scale(size)
    .setPosition(new Vector3(point[0], y, -point[1]));
}

function billboardPlan(
  { id: slotId, position, heading }: AdSlot,
  ground: number,
  face: AdFace,
  cylinders: SlotPiece[],
  boxes: BoxPiece[],
  groundAt: GroundHeight,
): Matrix4[] {
  const frame = AD_FRAMES.billboard;
  const panelDepth = 0.54;
  const panelCentre = -frame.setback;
  const legTop = ground + face.elevation;
  for (const along of frame.legs) {
    const [x, y] = offset(position, heading, -frame.setback, along);
    const legGround = groundAt(x, y);
    const legHeight = Math.max(0, legTop - legGround);
    cylinders.push({
      slotId,
      matrix: place(
        [x, y],
        legGround + legHeight / 2,
        heading,
        new Vector3(frame.legRadius, legHeight, frame.legRadius),
      ),
    });
  }
  const panelY = ground + face.elevation + face.height / 2;
  boxes.push({
    slotId,
    matrix: place(
      offset(position, heading, panelCentre, 0),
      panelY,
      heading,
      new Vector3(face.width + 0.4, face.height + 0.4, panelDepth),
    ),
  });
  const front = panelCentre + panelDepth / 2 + 0.01;
  const back = panelCentre - panelDepth / 2 - 0.01;
  return [
    place(offset(position, heading, front, 0), panelY, heading, UNIT),
    place(offset(position, heading, back, 0), panelY, heading + Math.PI, UNIT),
  ];
}

function postPlan(
  { id: slotId, position, heading }: AdSlot,
  ground: number,
  face: AdFace,
  cylinders: SlotPiece[],
  boxes: BoxPiece[],
): Matrix4[] {
  const frame = AD_FRAMES.post;
  const poleHeight = face.elevation;
  cylinders.push({
    slotId,
    matrix: place(
      position,
      ground + poleHeight / 2,
      heading,
      new Vector3(frame.legRadius, poleHeight, frame.legRadius),
    ),
  });
  const panelY = ground + face.elevation + face.height / 2;
  boxes.push({
    slotId,
    matrix: place(
      position,
      panelY,
      heading,
      new Vector3(face.width + 0.1, face.height + 0.1, 0.15),
    ),
  });
  return [
    place(offset(position, heading, 0.08, 0), panelY, heading, UNIT),
    place(offset(position, heading, -0.08, 0), panelY, heading + Math.PI, UNIT),
  ];
}

function wallPlan(
  { position, heading, bottom }: WallAdMount,
  face: AdFace,
  boxes: BoxPiece[],
): Matrix4[] {
  const y = bottom + face.height / 2;
  const barSize = new Vector3(face.width + WALL_BAR.overhang, WALL_BAR.height, WALL_BAR.depth);
  const barPos = offset(position, heading, WALL_BAR.centre, 0);
  boxes.push(
    { matrix: place(barPos, bottom - WALL_BAR.height / 2, heading, barSize) },
    { matrix: place(barPos, bottom + face.height + WALL_BAR.height / 2, heading, barSize) },
  );
  return [place(offset(position, heading, WALL_AD_OFFSET + WALL_AD_PUSH, 0), y, heading, UNIT)];
}

function instancedMesh(
  geometry: BufferGeometry,
  material: Material,
  matrices: readonly Matrix4[],
  name: string,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
  mesh.name = name;
  mesh.computeBoundingSphere();
  return mesh;
}

function writeUvRect(attr: InstancedBufferAttribute, index: number, rect: UvRect): void {
  attr.setXYZW(index, rect[0], rect[1], rect[2], rect[3]);
}

function faceGeometryWithRects(
  width: number,
  height: number,
  count: number,
  initialRect: UvRect,
): { geometry: PlaneGeometry; uvRect: InstancedBufferAttribute } {
  const geometry = new PlaneGeometry(width, height);
  const uvRect = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  for (let i = 0; i < count; i++) writeUvRect(uvRect, i, initialRect);
  geometry.setAttribute("aUvRect", uvRect);
  return { geometry, uvRect };
}

export class AdView {
  readonly group = new Group();
  onShown: ((ads: AdAssignment[]) => void) | null = null;
  private readonly plans = new Map<number, SlotPlan>();
  private readonly frameInstances = new Map<number, SlotInstance[]>();
  private readonly faceInstances = new Map<number, SlotInstance[]>();
  private readonly busStopInstances = new Map<number, SlotInstance[]>();
  private readonly brokenBusStops = new Set<number>();
  private readonly broken = new Set<number>();
  private readonly assigned = new Map<number, string>();
  private readonly loaded = new Set<string>();
  private readonly reported = new Map<number, string>();
  private readonly atlases: Record<AtlasKey, AdAtlas>;
  private readonly textures = new Map<string, Promise<Texture | undefined>>();
  private readonly faceGroups: FaceGroup[] = [];
  private readonly faceMaterials: { material: MeshStandardMaterial; base: number }[] = [];
  private readonly slotFaces = new Map<
    number,
    { kind: AdSlotKind; atlas: AtlasKey; uvRect: InstancedBufferAttribute; indices: number[] }
  >();
  private readonly owned: (BufferGeometry | Material | AdAtlas)[] = [];
  private reportTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private readonly load: TextureLoad;
  private readonly billboards: Billboards;
  private readonly castShadow: boolean;

  constructor(
    slots: readonly AdSlot[],
    groundHeight: GroundHeight,
    {
      loader = loadCreative,
      billboards = "paid",
      wallMounts,
      busStops = [],
      castShadow = true,
      lowQuality = false,
    }: AdViewOptions = {},
  ) {
    this.load = loader;
    this.billboards = billboards;
    this.castShadow = castShadow;
    const scale = lowQuality ? 0.5 : 1;
    this.atlases = {
      wide: this.own(
        new AdAtlas({
          cols: 4,
          rows: 8,
          width: Math.round(2048 * scale),
          height: Math.round(1024 * scale),
          placeholderColor: PLACEHOLDER_HEX,
          anisotropy: lowQuality ? 2 : 8,
        }),
      ),
      portrait: this.own(
        new AdAtlas({
          cols: 6,
          rows: 6,
          width: Math.round(2048 * scale),
          height: Math.round(2048 * scale),
          placeholderColor: PLACEHOLDER_HEX,
          anisotropy: lowQuality ? 2 : 8,
        }),
      ),
    };

    const cylinders: SlotPiece[] = [];
    const boxes: BoxPiece[] = [];
    for (const slot of slots) {
      const face = AD_FACES[slot.kind];
      if (slot.kind === "wall") {
        const mount = wallMounts?.get(slot.id);
        if (mount) {
          this.plans.set(slot.id, { kind: slot.kind, faces: wallPlan(mount, face, boxes) });
        }
        continue;
      }
      const ground = groundHeight(slot.position[0], slot.position[1]);
      const faces =
        slot.kind === "billboard"
          ? billboardPlan(slot, ground, face, cylinders, boxes, groundHeight)
          : postPlan(slot, ground, face, cylinders, boxes);
      this.plans.set(slot.id, { kind: slot.kind, faces });
    }

    const stopPieces = this.planBusStops(busStops, boxes);
    this.addFrames(cylinders, boxes);
    this.buildSlotFaces();
    this.buildBusStopFaces(stopPieces);
    this.syncFaces();
  }

  apply(ads: readonly AdAssignment[]): void {
    for (const [slotId, creativeId] of ads) {
      if (!this.plans.has(slotId) || !AD_CREATIVE_ID.test(creativeId)) continue;
      this.assigned.set(slotId, creativeId);
    }
    this.syncFaces();
    this.scheduleReport();
  }

  setBroken(slotId: number, broken: boolean): void {
    const pieces = this.frameInstances.get(slotId);
    if (!pieces || this.broken.has(slotId) === broken) return;
    if (broken) this.broken.add(slotId);
    else this.broken.delete(slotId);
    for (const { mesh, index, matrix } of [...pieces, ...(this.faceInstances.get(slotId) ?? [])]) {
      mesh.setMatrixAt(index, broken ? HIDDEN : matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setBusStopBroken(id: number, broken: boolean): void {
    const pieces = this.busStopInstances.get(id);
    if (!pieces || this.brokenBusStops.has(id) === broken) return;
    if (broken) this.brokenBusStops.add(id);
    else this.brokenBusStops.delete(id);
    for (const { mesh, index, matrix } of pieces) {
      mesh.setMatrixAt(index, broken ? HIDDEN : matrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  resetReports(): void {
    this.reported.clear();
    this.scheduleReport();
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.reportTimer);
    this.reportTimer = undefined;
    for (const mesh of this.group.children) {
      if (mesh instanceof InstancedMesh) mesh.dispose();
    }
    this.group.clear();
    for (const resource of this.owned) resource.dispose();
    this.owned.length = 0;
  }

  private planBusStops(
    busStops: readonly BusStopAdMount[],
    boxes: BoxPiece[],
  ): { slotId: number; matrix: Matrix4; creativeId: string }[] {
    if (busStops.length === 0) return [];
    const frameLocal = new Matrix4().compose(
      BUS_STOP_BEZEL.offset,
      new Quaternion(),
      BUS_STOP_BEZEL.size,
    );
    const frontLocal = new Matrix4().compose(
      new Vector3(BUS_STOP_FACE_X.front, BUS_STOP_BEZEL.offset.y, BUS_STOP_BEZEL.offset.z),
      new Quaternion().setFromAxisAngle(UP, Math.PI / 2),
      UNIT,
    );
    const backLocal = new Matrix4().compose(
      new Vector3(BUS_STOP_FACE_X.back, BUS_STOP_BEZEL.offset.y, BUS_STOP_BEZEL.offset.z),
      new Quaternion().setFromAxisAngle(UP, -Math.PI / 2),
      UNIT,
    );
    const facePieces: { slotId: number; matrix: Matrix4; creativeId: string }[] = [];
    const stopMatrix = new Matrix4();
    busStops.forEach((mount, index) => {
      stopMatrix.compose(mount.position, mount.rotation, UNIT);
      boxes.push({ busStopId: mount.id, matrix: stopMatrix.clone().multiply(frameLocal) });
      const creativeId = parodyCreativeFor("post", index);
      if (!creativeId) return;
      facePieces.push(
        { slotId: mount.id, matrix: stopMatrix.clone().multiply(frontLocal), creativeId },
        { slotId: mount.id, matrix: stopMatrix.clone().multiply(backLocal), creativeId },
      );
    });
    return facePieces;
  }

  private addFrames(cylinders: readonly SlotPiece[], boxes: readonly BoxPiece[]): void {
    if (cylinders.length === 0 && boxes.length === 0) return;
    const material = this.own(
      new MeshStandardMaterial({ color: FRAME_COLOR, roughness: 0.78, flatShading: true }),
    );
    if (cylinders.length > 0) {
      const cylinder = this.own(new CylinderGeometry(1, 1, 1, 10));
      const mesh = instancedMesh(
        cylinder,
        material,
        cylinders.map((piece) => piece.matrix),
        "frame_cylinders",
      );
      mesh.castShadow = this.castShadow;
      this.group.add(mesh);
      this.track(this.frameInstances, mesh, cylinders);
    }
    if (boxes.length > 0) {
      const box = this.own(new BoxGeometry(1, 1, 1));
      const mesh = instancedMesh(
        box,
        material,
        boxes.map((piece) => piece.matrix),
        "frame_boxes",
      );
      mesh.castShadow = this.castShadow;
      this.group.add(mesh);
      boxes.forEach((piece, index) => {
        if (piece.slotId !== undefined) {
          this.pushTracked(this.frameInstances, piece.slotId, {
            mesh,
            index,
            matrix: piece.matrix,
          });
          if (this.broken.has(piece.slotId)) mesh.setMatrixAt(index, HIDDEN);
        }
        if (piece.busStopId !== undefined) {
          this.pushTracked(this.busStopInstances, piece.busStopId, {
            mesh,
            index,
            matrix: piece.matrix,
          });
          if (this.brokenBusStops.has(piece.busStopId)) mesh.setMatrixAt(index, HIDDEN);
        }
      });
    }
  }

  private buildSlotFaces(): void {
    const byKind: Record<AdSlotKind, { slotId: number; matrix: Matrix4 }[]> = {
      billboard: [],
      post: [],
      wall: [],
    };
    for (const [slotId, plan] of this.plans) {
      for (const matrix of plan.faces) byKind[plan.kind].push({ slotId, matrix });
    }
    for (const kind of ["billboard", "post", "wall"] as const) {
      const pieces = byKind[kind];
      if (pieces.length === 0) continue;
      const atlasKey: AtlasKey = kind === "billboard" ? "wide" : "portrait";
      const atlas = this.atlases[atlasKey];
      const spec = AD_FACES[kind];
      const { geometry, uvRect } = faceGeometryWithRects(
        spec.width,
        spec.height,
        pieces.length,
        atlas.placeholderRect,
      );
      this.own(geometry);
      const baseEmissive = kind === "wall" ? WALL_AD_FLOOR : 0;
      const material = this.own(
        applyAtlasUv(
          new MeshStandardMaterial({
            color: WHITE,
            roughness: 0.6,
            map: atlas.texture,
            emissive: WHITE,
            emissiveMap: atlas.texture,
            emissiveIntensity: baseEmissive,
            ...(kind === "wall"
              ? {
                  ...WALL_OFFSET,
                  side: DoubleSide,
                }
              : {}),
          }),
        ),
      );
      this.faceMaterials.push({ material, base: baseEmissive });
      const mesh = instancedMesh(
        geometry,
        material,
        pieces.map((p) => p.matrix),
        `${kind}s`,
      );
      this.group.add(mesh);
      this.track(this.faceInstances, mesh, pieces);
      const creatives = new Array<string>(pieces.length).fill("");
      this.faceGroups.push({ atlas: atlasKey, uvRect, creatives, reportable: true });
      pieces.forEach(({ slotId }, index) => {
        let entry = this.slotFaces.get(slotId);
        if (!entry) {
          entry = { kind, atlas: atlasKey, uvRect, indices: [] };
          this.slotFaces.set(slotId, entry);
        }
        entry.indices.push(index);
      });
    }
  }

  private buildBusStopFaces(
    pieces: readonly { slotId: number; matrix: Matrix4; creativeId: string }[],
  ): void {
    if (pieces.length === 0) return;
    const atlas = this.atlases.portrait;
    const { geometry, uvRect } = faceGeometryWithRects(
      BUS_STOP_POSTER.width,
      BUS_STOP_POSTER.height,
      pieces.length,
      atlas.placeholderRect,
    );
    this.own(geometry);
    const material = this.own(
      applyAtlasUv(
        new MeshStandardMaterial({
          ...WALL_OFFSET,
          color: WHITE,
          roughness: 0.45,
          map: atlas.texture,
          emissive: WHITE,
          emissiveMap: atlas.texture,
          emissiveIntensity: BUS_STOP_AD_FLOOR,
        }),
      ),
    );
    this.faceMaterials.push({ material, base: BUS_STOP_AD_FLOOR });
    const mesh = instancedMesh(
      geometry,
      material,
      pieces.map((p) => p.matrix),
      "bus_stops",
    );
    this.group.add(mesh);
    const creatives = pieces.map((p) => p.creativeId);
    const group: FaceGroup = { atlas: "portrait", uvRect, creatives, reportable: false };
    this.faceGroups.push(group);
    pieces.forEach(({ slotId, matrix, creativeId }, index) => {
      this.pushTracked(this.busStopInstances, slotId, { mesh, index, matrix });
      if (this.brokenBusStops.has(slotId)) mesh.setMatrixAt(index, HIDDEN);
      writeUvRect(uvRect, index, atlas.rectOf(creativeId));
      void this.ensureCreative("portrait", creativeId, false);
    });
    uvRect.needsUpdate = true;
  }

  setMoodGlow(boost: number): void {
    const extra = Math.max(0, boost);
    for (const { material, base } of this.faceMaterials) {
      material.emissiveIntensity = base + extra;
    }
  }

  private syncFaces(): void {
    for (const group of this.faceGroups) {
      if (group.reportable) group.creatives.fill("");
    }
    const dirtyRects = new Set<InstancedBufferAttribute>();
    for (const [slotId, entry] of this.slotFaces) {
      const creativeId = this.drawn(slotId, entry.kind);
      const atlas = this.atlases[entry.atlas];
      const rect = creativeId ? atlas.rectOf(creativeId) : atlas.placeholderRect;
      const group = this.faceGroups.find((candidate) => candidate.uvRect === entry.uvRect);
      for (const index of entry.indices) {
        if (group) group.creatives[index] = creativeId;
        writeUvRect(entry.uvRect, index, rect);
      }
      dirtyRects.add(entry.uvRect);
      if (creativeId) void this.ensureCreative(entry.atlas, creativeId, true);
    }
    for (const uvRect of dirtyRects) uvRect.needsUpdate = true;
  }

  private ensureCreative(
    atlasKey: AtlasKey,
    creativeId: string,
    reportable: boolean,
  ): Promise<void> {
    const cacheKey = `${atlasKey}:${creativeId}`;
    let pending = this.textures.get(cacheKey);
    if (!pending) {
      pending = this.load(adAssetUrl(creativeId)).then(
        (texture) => {
          if (this.disposed) {
            texture.dispose();
            return undefined;
          }
          const rect = this.atlases[atlasKey].draw(creativeId, texture.image);
          texture.dispose();
          for (const group of this.faceGroups) {
            if (group.atlas !== atlasKey) continue;
            let touched = false;
            for (let i = 0; i < group.creatives.length; i++) {
              if (group.creatives[i] === creativeId) {
                writeUvRect(group.uvRect, i, rect);
                touched = true;
              }
            }
            if (touched) group.uvRect.needsUpdate = true;
          }
          if (reportable) {
            this.loaded.add(creativeId);
            this.scheduleReport();
          }
          return undefined;
        },
        () => {
          console.warn(`Ad creative "${creativeId}" failed to load`);
          return undefined;
        },
      );
      this.textures.set(cacheKey, pending);
    } else if (reportable && this.loaded.has(creativeId)) {
      this.scheduleReport();
    }
    return pending.then(() => undefined);
  }

  private pushTracked(
    instances: Map<number, SlotInstance[]>,
    id: number,
    entry: SlotInstance,
  ): void {
    const list = instances.get(id) ?? [];
    list.push(entry);
    instances.set(id, list);
  }

  private track(
    instances: Map<number, SlotInstance[]>,
    mesh: InstancedMesh,
    pieces: readonly SlotPiece[],
  ): void {
    pieces.forEach(({ slotId, matrix }, index) => {
      this.pushTracked(instances, slotId, { mesh, index, matrix });
      if (this.broken.has(slotId)) mesh.setMatrixAt(index, HIDDEN);
    });
  }

  private scheduleReport(): void {
    if (this.disposed || this.reportTimer !== undefined) return;
    this.reportTimer = setTimeout(() => {
      this.reportTimer = undefined;
      this.report();
    }, REPORT_DELAY_MS);
  }

  private report(): void {
    if (!this.onShown || this.billboards !== "paid") return;
    const shown: AdAssignment[] = [];
    for (const [slotId, creativeId] of this.assigned) {
      if (!this.loaded.has(creativeId) || this.reported.get(slotId) === creativeId) continue;
      shown.push([slotId, creativeId]);
      this.reported.set(slotId, creativeId);
    }
    if (shown.length > 0) this.onShown(shown);
  }

  private drawn(slotId: number, kind: AdSlotKind): string {
    return drawnCreative(kind, slotId, this.assigned.get(slotId) ?? "", this.billboards);
  }

  private own<T extends BufferGeometry | Material | AdAtlas>(resource: T): T {
    this.owned.push(resource);
    return resource;
  }
}
