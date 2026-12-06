import {
  BufferAttribute,
  BufferGeometry,
  SkinnedMesh,
  Vector3,
  type Material,
  type Matrix4,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  PERSONA_ITEMS,
  SKIN_TONES,
  type Persona,
  type PersonaBody,
  type PersonaPieceId,
  type PersonaSlot,
} from "@taxiworld/shared";
import { InstanceLayer } from "../instanceLayer.ts";
import { tintMaterial } from "../models/tint.ts";
import { bakedAo } from "../vertexAo.ts";
import { bodyFile, isDetail, materialKind, itemTint, pieceFile, type PersonaKit } from "./kit.ts";
import { skeletonFor, skinnedMeshes } from "./figure.ts";
import { Rig } from "./pose.ts";

export const RIVAL_SLOTS = ["hair", "hat", "top"] as const satisfies readonly PersonaSlot[];

interface RivalPart {
  file: string;
  piece: PersonaPieceId | undefined;
  tint: string | undefined;
}

export interface BakedPart {
  geometry: BufferGeometry;
  tinted: boolean;
}

const NO_LAYERS: readonly InstanceLayer[] = [];

const partsOf = new WeakMap<Persona, readonly RivalPart[]>();

/** The body and worn rival slots of a persona, derived once per persona object. */
function rivalParts(persona: Persona): readonly RivalPart[] {
  const known = partsOf.get(persona);
  if (known) return known;
  const { body } = persona;
  const parts: RivalPart[] = [
    { file: bodyFile(body), piece: undefined, tint: SKIN_TONES[persona.skin] },
  ];
  for (const slot of RIVAL_SLOTS) {
    const worn = persona.wear[slot];
    if (!worn) continue;
    const { piece } = PERSONA_ITEMS[worn];
    parts.push({ file: pieceFile(piece, body), piece, tint: itemTint(worn, persona) });
  }
  partsOf.set(persona, parts);
  return parts;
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
  if (source.index) geometry.setIndex(source.index.clone());
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(count * 3).fill(1), 3));
  geometry.setAttribute("tint", new BufferAttribute(new Float32Array(count).fill(1), 1));
  geometry.setAttribute("glow", new BufferAttribute(new Float32Array(count * 2), 2));
  geometry.setAttribute("ao", bakedAo(source));
  return geometry;
}

function merged(meshes: SkinnedMesh[], name: string): BufferGeometry | undefined {
  const parts = meshes.map(bakeMesh);
  const geometry = parts.length > 1 ? mergeGeometries(parts) : parts[0];
  if (parts.length > 1) for (const part of parts) part.dispose();
  if (geometry) geometry.name = name;
  return geometry ?? undefined;
}

/**
 * Static geometry of the body's skin, or of one piece, in the seated pose with the hips at the
 * origin (the seat): one tinted part, plus an untinted one for a piece's `detail` faces. Face parts
 * are left out. Empty when a file is missing.
 */
export async function bakeSeated(
  kit: PersonaKit,
  body: PersonaBody,
  piece?: PersonaPieceId,
): Promise<BakedPart[]> {
  const [bodySource, pieceSource] = await Promise.all([
    kit.model(bodyFile(body)),
    piece ? kit.model(pieceFile(piece, body)) : undefined,
  ]);
  if (!bodySource || (piece && !pieceSource)) return [];
  const model = clone(bodySource);
  const skin = skinnedMeshes(model).filter(
    (mesh) => materialKind(mesh.material as Material) === "skin",
  );
  const skeleton = skin[0]?.skeleton;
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
    baked.push(...skin);
  }
  model.updateMatrixWorld(true);
  for (const mesh of baked) {
    mesh.morphTargetInfluences?.fill(0);
    mesh.skeleton.update();
  }
  const name = piece ? pieceFile(piece, body) : bodyFile(body);
  const parts: BakedPart[] = [];
  for (const tinted of [true, false]) {
    const meshes = baked.filter((mesh) => isDetail(mesh.material as Material) !== tinted);
    const geometry = merged(meshes, tinted ? name : `${name}:detail`);
    if (geometry) parts.push({ geometry, tinted });
  }
  return parts;
}

/**
 * Rival drivers as instanced, pre-posed figures: one tinted layer per (body, piece) actually seen,
 * plus an untinted one for a piece with `detail` faces, so draw calls are bounded by the catalogue,
 * never by the number of players. Use like SeatedPassengers:
 * `begin()`, `add()` per rival cab, `end()` once per frame. A part appears from the first frame
 * after its files have loaded.
 */
export class RivalDrivers {
  private readonly layers = new Map<string, readonly InstanceLayer[]>();
  private readonly geometries: BufferGeometry[] = [];
  private disposed = false;

  constructor(
    private readonly parent: Object3D,
    private readonly kit: PersonaKit,
  ) {}

  begin(): void {
    for (const layers of this.layers.values()) for (const layer of layers) layer.begin();
  }

  add(persona: Persona, seat: Matrix4): void {
    for (const part of rivalParts(persona)) {
      if (!this.layers.has(part.file)) this.load(part.file, persona.body, part.piece);
      for (const layer of this.layers.get(part.file)!) layer.pushMatrix(seat, part.tint);
    }
  }

  end(): void {
    for (const layers of this.layers.values()) for (const layer of layers) layer.end();
  }

  dispose(): void {
    this.disposed = true;
    for (const layers of this.layers.values()) for (const layer of layers) layer.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    this.layers.clear();
    this.geometries.length = 0;
  }

  private load(file: string, body: PersonaBody, piece: PersonaPieceId | undefined): void {
    this.layers.set(file, NO_LAYERS);
    void bakeSeated(this.kit, body, piece).then((parts) => {
      if (this.disposed) {
        for (const { geometry } of parts) geometry.dispose();
        return;
      }
      const layers = parts.map(({ geometry, tinted }) => {
        this.geometries.push(geometry);
        const layer = new InstanceLayer(this.parent, geometry, tintMaterial, { colored: tinted });
        layer.begin();
        return layer;
      });
      this.layers.set(file, layers);
    });
  }
}
