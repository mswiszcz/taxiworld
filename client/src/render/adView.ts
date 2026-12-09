import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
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
  adCreativeUrl,
  parodyCreativeFor,
  type AdAssignment,
  type AdFace,
  type AdSlot,
  type AdSlotKind,
  type Vec2,
} from "@taxiworld/shared";
import { drawnCreative } from "../game/drawnCreative.ts";
import type { Billboards } from "../platform/platform.ts";
import { serverUrl } from "../net/serverUrl.ts";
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
}

const UP = new Vector3(0, 1, 0);
const UNIT = new Vector3(1, 1, 1);
const FRAME_COLOR = 0x2b2f3a;
const PLACEHOLDER_COLOR = 0xf2e8cf;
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

let blank: Texture | undefined;

function blankTexture(): Texture {
  if (!blank) {
    blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.colorSpace = SRGBColorSpace;
    blank.needsUpdate = true;
  }
  return blank;
}
const REPORT_DELAY_MS = 500;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const FRAME_PARTS = ["legs", "panels", "poles"] as const;

interface SlotPlan {
  kind: AdSlotKind;
  faces: Matrix4[];
}

type FramePart = (typeof FRAME_PARTS)[number];

interface SlotPiece {
  slotId: number;
  matrix: Matrix4;
}

type Frames = Record<FramePart, SlotPiece[]>;

interface SlotInstance {
  mesh: InstancedMesh;
  index: number;
  matrix: Matrix4;
}

interface FaceGroup {
  kind: AdSlotKind;
  creativeId: string;
  pieces: SlotPiece[];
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
  frames: Frames,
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
    frames.legs.push({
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
  frames.panels.push({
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
  frames: Frames,
): Matrix4[] {
  const frame = AD_FRAMES.post;
  const poleHeight = face.elevation;
  frames.poles.push({
    slotId,
    matrix: place(
      position,
      ground + poleHeight / 2,
      heading,
      new Vector3(frame.legRadius, poleHeight, frame.legRadius),
    ),
  });
  const panelY = ground + face.elevation + face.height / 2;
  frames.panels.push({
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
  bars: Matrix4[],
): Matrix4[] {
  const y = bottom + face.height / 2;
  const barSize = new Vector3(face.width + WALL_BAR.overhang, WALL_BAR.height, WALL_BAR.depth);
  const barPos = offset(position, heading, WALL_BAR.centre, 0);
  bars.push(
    place(barPos, bottom - WALL_BAR.height / 2, heading, barSize),
    place(barPos, bottom + face.height + WALL_BAR.height / 2, heading, barSize),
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
  private readonly faceGeometries: Readonly<Record<AdSlotKind, BufferGeometry>>;
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly textures = new Map<string, Promise<Texture | undefined>>();
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private faceMeshes: InstancedMesh[] = [];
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
    }: AdViewOptions = {},
  ) {
    this.load = loader;
    this.billboards = billboards;
    this.castShadow = castShadow;
    const frames: Frames = { legs: [], panels: [], poles: [] };
    const wallBars: Matrix4[] = [];
    for (const slot of slots) {
      const face = AD_FACES[slot.kind];
      if (slot.kind === "wall") {
        const mount = wallMounts?.get(slot.id);
        if (mount) {
          this.plans.set(slot.id, { kind: slot.kind, faces: wallPlan(mount, face, wallBars) });
        }
        continue;
      }
      const ground = groundHeight(slot.position[0], slot.position[1]);
      const faces =
        slot.kind === "billboard"
          ? billboardPlan(slot, ground, face, frames, groundHeight)
          : postPlan(slot, ground, face, frames);
      this.plans.set(slot.id, { kind: slot.kind, faces });
    }
    this.faceGeometries = {
      billboard: this.own(new PlaneGeometry(AD_FACES.billboard.width, AD_FACES.billboard.height)),
      post: this.own(new PlaneGeometry(AD_FACES.post.width, AD_FACES.post.height)),
      wall: this.own(new PlaneGeometry(AD_FACES.wall.width, AD_FACES.wall.height)),
    };
    this.addFrames(frames, wallBars);
    this.addBusStops(busStops);
    this.rebuildFaces();
  }

  apply(ads: readonly AdAssignment[]): void {
    for (const [slotId, creativeId] of ads) {
      if (!this.plans.has(slotId) || !AD_CREATIVE_ID.test(creativeId)) continue;
      this.assigned.set(slotId, creativeId);
    }
    this.rebuildFaces();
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

  private addFrames(frames: Frames, wallBars: readonly Matrix4[]): void {
    const material = this.own(
      new MeshStandardMaterial({ color: FRAME_COLOR, roughness: 0.8, flatShading: true }),
    );
    const cylinder = this.own(new CylinderGeometry(1, 1, 1, 10));
    const box = this.own(new BoxGeometry(1, 1, 1));
    const geometries: Record<FramePart, BufferGeometry> = {
      legs: cylinder,
      panels: box,
      poles: cylinder,
    };
    for (const part of FRAME_PARTS) {
      const pieces = frames[part];
      const mesh = instancedMesh(
        geometries[part],
        material,
        pieces.map((piece) => piece.matrix),
        part,
      );
      mesh.castShadow = this.castShadow;
      this.group.add(mesh);
      this.track(this.frameInstances, mesh, pieces);
    }
    if (wallBars.length > 0) {
      this.group.add(instancedMesh(box, material, wallBars, "wall_bars"));
    }
  }

  private addBusStops(busStops: readonly BusStopAdMount[]): void {
    if (busStops.length === 0) return;
    const frameMaterial = this.own(
      new MeshStandardMaterial({ color: FRAME_COLOR, roughness: 0.75, flatShading: true }),
    );
    const frameGeo = this.own(new BoxGeometry(1, 1, 1));
    const faceGeo = this.own(new PlaneGeometry(BUS_STOP_POSTER.width, BUS_STOP_POSTER.height));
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
    const frameMatrices: Matrix4[] = [];
    const byCreative = new Map<string, SlotPiece[]>();
    const stopMatrix = new Matrix4();
    busStops.forEach((mount, index) => {
      stopMatrix.compose(mount.position, mount.rotation, UNIT);
      const frame = stopMatrix.clone().multiply(frameLocal);
      const frameIdx = frameMatrices.push(frame) - 1;
      const list = this.busStopInstances.get(mount.id) ?? [];
      list.push({ mesh: undefined as unknown as InstancedMesh, index: frameIdx, matrix: frame });
      this.busStopInstances.set(mount.id, list);
      const creativeId = parodyCreativeFor("post", index);
      if (!creativeId) return;
      const pieces = byCreative.get(creativeId) ?? [];
      pieces.push(
        { slotId: mount.id, matrix: stopMatrix.clone().multiply(frontLocal) },
        { slotId: mount.id, matrix: stopMatrix.clone().multiply(backLocal) },
      );
      byCreative.set(creativeId, pieces);
    });
    const bezelMesh = instancedMesh(frameGeo, frameMaterial, frameMatrices, "bus_stop_bezel");
    this.group.add(bezelMesh);
    for (const instances of this.busStopInstances.values()) {
      for (const item of instances) item.mesh = bezelMesh;
    }
    for (const [creativeId, pieces] of byCreative) {
      const material = this.busStopMaterial(creativeId);
      const mesh = instancedMesh(
        faceGeo,
        material,
        pieces.map((p) => p.matrix),
        `bus_stop:${creativeId}`,
      );
      this.group.add(mesh);
      pieces.forEach(({ slotId, matrix }, idx) => {
        this.busStopInstances.get(slotId)!.push({ mesh, index: idx, matrix });
      });
    }
  }

  private busStopMaterial(creativeId: string): MeshStandardMaterial {
    const key = `bus_stop:${creativeId}`;
    const cached = this.materials.get(key);
    if (cached) return cached;
    const material = this.own(
      new MeshStandardMaterial({
        ...WALL_OFFSET,
        color: PLACEHOLDER_COLOR,
        roughness: 0.45,
        map: blankTexture(),
        emissive: WHITE,
        emissiveMap: blankTexture(),
        emissiveIntensity: BUS_STOP_AD_FLOOR,
      }),
    );
    this.materials.set(key, material);
    void this.creativeTexture(creativeId).then((texture) => {
      if (!texture) return;
      material.map = texture;
      material.emissiveMap = texture;
      material.color.setHex(WHITE);
      this.loaded.add(creativeId);
    });
    return material;
  }

  private track(
    instances: Map<number, SlotInstance[]>,
    mesh: InstancedMesh,
    pieces: readonly SlotPiece[],
  ): void {
    pieces.forEach(({ slotId, matrix }, index) => {
      const list = instances.get(slotId) ?? [];
      list.push({ mesh, index, matrix });
      instances.set(slotId, list);
      if (this.broken.has(slotId)) mesh.setMatrixAt(index, HIDDEN);
    });
  }

  private rebuildFaces(): void {
    for (const mesh of this.faceMeshes) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.faceInstances.clear();
    const groups = new Map<string, FaceGroup>();
    for (const [slotId, plan] of this.plans) {
      const creativeId = this.drawn(slotId, plan.kind);
      const key = `${plan.kind}:${creativeId}`;
      const group = groups.get(key) ?? { kind: plan.kind, creativeId, pieces: [] };
      group.pieces.push(...plan.faces.map((matrix) => ({ slotId, matrix })));
      groups.set(key, group);
    }
    this.faceMeshes = [...groups].map(([key, { kind, creativeId, pieces }]) => {
      const matrices = pieces.map((piece) => piece.matrix);
      const mesh = instancedMesh(
        this.faceGeometries[kind],
        this.material(kind, creativeId),
        matrices,
        key,
      );
      this.track(this.faceInstances, mesh, pieces);
      return mesh;
    });
    if (this.faceMeshes.length > 0) this.group.add(...this.faceMeshes);
  }

  private material(kind: AdSlotKind, creativeId: string): MeshStandardMaterial {
    const key = `${kind}:${creativeId}`;
    const cached = this.materials.get(key);
    if (cached) return cached;
    const material = this.own(
      new MeshStandardMaterial({
        color: PLACEHOLDER_COLOR,
        roughness: 0.6,
        ...(kind === "wall"
          ? {
              ...WALL_OFFSET,
              side: DoubleSide,
              map: blankTexture(),
              emissive: WHITE,
              emissiveMap: blankTexture(),
              emissiveIntensity: WALL_AD_FLOOR,
            }
          : {}),
      }),
    );
    this.materials.set(key, material);
    if (creativeId) this.showCreative(creativeId, material, kind === "wall");
    return material;
  }

  private showCreative(creativeId: string, material: MeshStandardMaterial, floor: boolean): void {
    void this.creativeTexture(creativeId).then((texture) => {
      if (!texture) return;
      material.map = texture;
      if (floor) material.emissiveMap = texture;
      material.color.setHex(WHITE);
      if (!floor) material.needsUpdate = true;
      this.loaded.add(creativeId);
      this.scheduleReport();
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

  private creativeTexture(creativeId: string): Promise<Texture | undefined> {
    const cached = this.textures.get(creativeId);
    if (cached) return cached;
    const pending = this.load(serverUrl(adCreativeUrl(creativeId))).then(
      (texture) => this.keep(texture),
      () => {
        console.warn(`Ad creative "${creativeId}" failed to load`);
        return undefined;
      },
    );
    this.textures.set(creativeId, pending);
    return pending;
  }

  private keep(texture: Texture): Texture | undefined {
    if (this.disposed) {
      texture.dispose();
      return undefined;
    }
    this.owned.push(texture);
    return texture;
  }

  private own<T extends BufferGeometry | Material>(resource: T): T {
    this.owned.push(resource);
    return resource;
  }
}
