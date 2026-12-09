import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MeshStandardMaterial,
  SkinnedMesh,
  Vector3,
  type Material,
  type Matrix4,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  PERSONA_ITEMS,
  SKIN_TONES,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";
import { InstanceLayer } from "../instanceLayer.ts";
import {
  bodyFile,
  itemTint,
  materialKind,
  pieceFile,
  ZONE_NEUTRAL,
  type PersonaKit,
} from "./kit.ts";
import { skeletonFor, skinnedMeshes } from "./figure.ts";
import { Rig } from "./pose.ts";

export const RIVAL_SLOTS = ["hair", "hat", "top"] as const satisfies readonly PersonaSlot[];

export type RivalBucket = "skin" | "tint" | "detail";

interface RivalPart {
  file: string;
  item: PersonaItemId | undefined;
  slot: PersonaSlot | undefined;
}

export interface BakedPart {
  geometry: BufferGeometry;
  bucket: RivalBucket;
}

interface RivalLayerEntry {
  bucket: RivalBucket;
  layer: InstanceLayer;
}

const NO_LAYERS: readonly RivalLayerEntry[] = [];
const BUCKETS: readonly RivalBucket[] = ["skin", "tint", "detail"];

const partsOf = new WeakMap<Persona, readonly RivalPart[]>();

function hatHidesHair(persona: Persona): boolean {
  const hat = persona.wear.hat;
  return hat !== undefined && Boolean(PERSONA_ITEMS[hat].hidesHair);
}

/** The body and worn rival slots of a persona, derived once per persona object. */
function rivalParts(persona: Persona): readonly RivalPart[] {
  const known = partsOf.get(persona);
  if (known) return known;
  const { body } = persona;
  const hidesHair = hatHidesHair(persona);
  const parts: RivalPart[] = [{ file: bodyFile(body), item: undefined, slot: undefined }];
  for (const slot of RIVAL_SLOTS) {
    if (slot === "hair" && hidesHair) continue;
    const item = persona.wear[slot];
    if (!item) continue;
    parts.push({ file: pieceFile(item, body), item, slot });
  }
  partsOf.set(persona, parts);
  return parts;
}

function bucketOf(material: Material): RivalBucket {
  const kind = materialKind(material);
  if (kind === "skin" || kind === "tint") return kind;
  return "detail";
}

function partTint(
  bucket: RivalBucket,
  slot: PersonaSlot | undefined,
  persona: Persona,
): string | undefined {
  if (bucket === "skin") return SKIN_TONES[persona.skin];
  if (bucket === "tint" && slot) return itemTint(slot, persona);
  return undefined;
}

function bakeMesh(mesh: SkinnedMesh): BufferGeometry {
  const source = mesh.geometry;
  const count = source.getAttribute("position").count;
  const positions = new Float32Array(count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < count; i++) {
    mesh
      .getVertexPosition(i, vertex)
      .applyMatrix4(mesh.matrixWorld)
      .toArray(positions, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const uv = source.getAttribute("uv");
  geometry.setAttribute(
    "uv",
    uv ? uv.clone() : new BufferAttribute(new Float32Array(count * 2), 2),
  );
  if (source.index) geometry.setIndex(source.index.clone());
  return geometry;
}

function merged(meshes: SkinnedMesh[], name: string): BufferGeometry | undefined {
  if (meshes.length === 0) return undefined;
  const parts = meshes.map(bakeMesh);
  const geometry = parts.length > 1 ? mergeGeometries(parts) : parts[0];
  if (parts.length > 1) for (const part of parts) part.dispose();
  if (geometry) geometry.name = name;
  return geometry ?? undefined;
}

function partName(base: string, item: PersonaItemId | undefined, bucket: RivalBucket): string {
  if (bucket === "detail") return `${base}:detail`;
  if (bucket === "skin" && item) return `${base}:skin`;
  return base;
}

/**
 * Static geometry of the body or of one piece, in the seated pose with the hips at the origin
 * (the seat), bucketed into `skin`, `tint`, and `detail` parts. Empty when a file is missing.
 */
export async function bakeSeated(
  kit: PersonaKit,
  body: PersonaBody,
  item?: PersonaItemId,
): Promise<BakedPart[]> {
  const [bodySource, pieceSource] = await Promise.all([
    kit.model(bodyFile(body)),
    item ? kit.model(pieceFile(item, body)) : undefined,
  ]);
  if (!bodySource || (item && !pieceSource)) return [];
  const model = clone(bodySource);
  const bodyMeshes = skinnedMeshes(model);
  const skin = bodyMeshes.find((mesh) => materialKind(mesh.material as Material) === "skin");
  const skeleton = (skin ?? bodyMeshes[0])?.skeleton;
  if (!skeleton) return [];
  const rig = new Rig(skeleton, model);
  model.position.copy(rig.seat).negate();
  rig.pose("seated");
  const baked: SkinnedMesh[] = [];
  if (pieceSource) {
    for (const piece of skinnedMeshes(pieceSource)) {
      const bound = skeletonFor(piece.skeleton, skeleton);
      if (!bound) continue;
      const mesh = new SkinnedMesh(piece.geometry, piece.material);
      mesh.bind(bound, piece.bindMatrix);
      model.add(mesh);
      baked.push(mesh);
    }
  } else {
    baked.push(...bodyMeshes);
  }
  model.updateMatrixWorld(true);
  for (const mesh of baked) mesh.skeleton.update();
  const base = item ? pieceFile(item, body) : bodyFile(body);
  const parts: BakedPart[] = [];
  for (const bucket of BUCKETS) {
    const meshes = baked.filter((mesh) => bucketOf(mesh.material as Material) === bucket);
    const geometry = merged(meshes, partName(base, item, bucket));
    if (geometry) parts.push({ geometry, bucket });
  }
  return parts;
}

/**
 * Rival drivers as instanced, pre-posed figures: one layer per `(body, item, bucket)` actually
 * seen, so draw calls stay bounded by the catalogue, never by the number of players.
 */
export class RivalDrivers {
  private readonly layers = new Map<string, readonly RivalLayerEntry[]>();
  private readonly geometries: BufferGeometry[] = [];
  private tintedMat: MeshStandardMaterial | undefined;
  private detailMat: MeshStandardMaterial | undefined;
  private disposed = false;

  constructor(
    private readonly parent: Object3D,
    private readonly kit: PersonaKit,
  ) {}

  begin(): void {
    for (const entries of this.layers.values()) for (const { layer } of entries) layer.begin();
  }

  add(persona: Persona, seat: Matrix4): void {
    for (const part of rivalParts(persona)) {
      if (!this.layers.has(part.file)) this.load(part.file, persona.body, part.item);
      for (const { bucket, layer } of this.layers.get(part.file)!) {
        layer.pushMatrix(seat, partTint(bucket, part.slot, persona));
      }
    }
  }

  end(): void {
    for (const entries of this.layers.values()) for (const { layer } of entries) layer.end();
  }

  dispose(): void {
    this.disposed = true;
    for (const entries of this.layers.values()) for (const { layer } of entries) layer.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    this.tintedMat?.dispose();
    this.detailMat?.dispose();
    this.tintedMat = undefined;
    this.detailMat = undefined;
    this.layers.clear();
    this.geometries.length = 0;
  }

  private materialFor(bucket: RivalBucket, atlas: Texture | undefined): MeshStandardMaterial {
    if (bucket === "detail") {
      this.detailMat ??= new MeshStandardMaterial({
        color: 0xffffff,
        map: atlas ?? null,
        flatShading: true,
        roughness: 0.85,
        metalness: 0,
        side: DoubleSide,
      });
      return this.detailMat;
    }
    this.tintedMat ??= new MeshStandardMaterial({
      color: new Color().setScalar(1 / ZONE_NEUTRAL),
      map: atlas ?? null,
      flatShading: true,
      roughness: 0.85,
      metalness: 0,
      side: DoubleSide,
    });
    return this.tintedMat;
  }

  private load(file: string, body: PersonaBody, item: PersonaItemId | undefined): void {
    this.layers.set(file, NO_LAYERS);
    void Promise.all([
      bakeSeated(this.kit, body, item),
      this.kit.atlas().catch(() => undefined),
    ]).then(([parts, atlas]) => {
      if (this.disposed) {
        for (const { geometry } of parts) geometry.dispose();
        return;
      }
      const entries = parts.map(({ geometry, bucket }) => {
        this.geometries.push(geometry);
        const layer = new InstanceLayer(this.parent, geometry, this.materialFor(bucket, atlas), {
          colored: bucket !== "detail",
        });
        layer.begin();
        return { bucket, layer };
      });
      this.layers.set(file, entries);
    });
  }
}
