import {
  Group,
  Quaternion,
  SkinnedMesh,
  Skeleton,
  type Material,
  type Mesh,
  type Object3D,
  type Vector3,
} from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  FACE_FEATURES,
  FACE_PRESETS,
  PERSONA_ITEMS,
  PERSONA_SLOTS,
  type Persona,
  type PersonaSlot,
} from "@taxiworld/shared";
import { armRaise, PUMP_SECONDS } from "../carMotion.ts";
import {
  bodyFile,
  bodyTint,
  FACE_KINDS,
  itemSkin,
  materialKind,
  pieceFile,
  pieceMaterialTint,
  type PersonaKit,
} from "./kit.ts";
import { CLIP_LOOPS, type ClipName } from "../crowdMotion.ts";
import { CROWD_ANIMS } from "../models/library.ts";
import {
  emptyPlacedFrame,
  fitFigure,
  poseFrame,
  sampleClips,
  type ClipPoses,
  type FigureFit,
  type PlacedFrame,
  type RigPose,
} from "../models/crowdRig.ts";
import { pickIdleClip, Rig, sampledFrame, type PersonaPose } from "./pose.ts";

export type FigureDetail = "full" | "cab";

export interface FigureOptions {
  pose: PersonaPose;
  detail: FigureDetail;
  /** The idle clip to play; picked by weight when left out. */
  idle?: ClipName;
}

const CAB_SKIPS: ReadonlySet<PersonaSlot> = new Set(["bottom", "shoes"]);
const BIND_TOLERANCE = 1e-3;

interface Body {
  model: Object3D;
  skeleton: Skeleton;
  rig: Rig;
  meshes: SkinnedMesh[];
  face: [SkinnedMesh, Object3D][];
}

export function faceKeys(persona: Persona): Record<string, number> {
  const keys: Record<string, number> = {};
  for (const feature of FACE_FEATURES) {
    FACE_PRESETS[feature].forEach((preset, index) => {
      if (index > 0) keys[`${feature}_${preset}`] = index === persona[feature] ? 1 : 0;
    });
  }
  return keys;
}

export function setKeys(mesh: Mesh, keys: Record<string, number>): void {
  const influences = mesh.morphTargetInfluences;
  if (!influences) return;
  for (const [name, value] of Object.entries(keys)) {
    const index = mesh.morphTargetDictionary?.[name];
    if (index !== undefined) influences[index] = value;
  }
}

export function skinnedMeshes(root: Object3D): SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  root.traverse((node) => {
    if (node instanceof SkinnedMesh) found.push(node);
  });
  return found;
}

function sameBinding(a: Skeleton, b: Skeleton): boolean {
  return (
    a.bones.length === b.bones.length &&
    a.bones.every((bone, index) => bone.name === b.bones[index]!.name) &&
    a.boneInverses.every((inverse, index) =>
      inverse.elements.every(
        (value, at) => Math.abs(value - b.boneInverses[index]!.elements[at]!) < BIND_TOLERANCE,
      ),
    )
  );
}

/** The body's skeleton when the mesh was bound to the same rest pose, else a remap by bone name. */
export function skeletonFor(source: Skeleton, body: Skeleton): Skeleton | undefined {
  if (sameBinding(source, body)) return body;
  const byName = new Map(body.bones.map((bone) => [bone.name, bone]));
  const bones = source.bones.flatMap((bone) => byName.get(bone.name) ?? []);
  if (bones.length !== source.bones.length) return undefined;
  return new Skeleton(bones, source.boneInverses);
}

/**
 * A persona assembled from the character kit: the body plus one skinned mesh per worn piece, all
 * driven by the body's skeleton. Returns at once with an empty `root`; `ready` settles once every
 * file the current detail needs has loaded or been skipped. `cab` detail neither loads nor draws the
 * face parts and the bottom and shoes slots.
 */
export class PersonaFigure {
  readonly root = new Group();
  readonly ready: Promise<void>;
  private readonly body: Promise<Body | undefined>;
  private mounted: Body | undefined;
  private readonly pieces = new Map<PersonaSlot, SkinnedMesh[]>();
  private readonly loading = new Map<PersonaSlot, Promise<void>>();
  private readonly skeletons = new Set<Skeleton>();
  private readonly pose: PersonaPose;
  private readonly idleClipName: ClipName;
  private detail: FigureDetail;
  private pumpTime = PUMP_SECONDS;
  private raised = false;
  private disposed = false;
  private missing = false;
  private idleTime = 0;
  private clips: ClipPoses[] | undefined;
  private referenceRest: Vector3[] | undefined;
  private figureRest: Vector3[] | undefined;
  private fit: FigureFit | undefined;
  private sampled: RigPose | undefined;
  private placed: PlacedFrame | undefined;

  constructor(
    private readonly persona: Persona,
    { pose, detail, idle }: FigureOptions,
    private readonly kit: PersonaKit,
  ) {
    this.root.name = "persona";
    this.pose = pose;
    this.idleClipName = pose === "idle" ? (idle ?? pickIdleClip()) : "idle_a";
    this.detail = detail;
    this.body = kit.model(bodyFile(persona.body)).then((source) => this.mount(source));
    const clips = pose === "idle" ? this.loadIdleClips() : Promise.resolve();
    this.ready = Promise.all([this.wearShown(), clips]).then(() => undefined);
  }

  /** Whether every file loaded so far arrived; false once one failed to load. */
  get complete(): boolean {
    return !this.missing;
  }

  setDetail(detail: FigureDetail): Promise<void> {
    if (detail !== this.detail) {
      this.detail = detail;
      this.show();
    }
    return this.wearShown();
  }

  celebrate(): void {
    this.pumpTime = 0;
  }

  /** Turns the head toward a world point; `amount` 0 faces ahead, 1 faces the point. */
  look(target: Vector3, amount: number): void {
    const rig = this.mounted?.rig;
    rig?.turn(rig.yawTo(target) * amount);
  }

  lookAhead(): void {
    this.mounted?.rig.turn(0);
  }

  update(dt: number): void {
    this.pumpTime += dt;
    const body = this.mounted;
    if (!body) return;
    const raise = armRaise(this.pumpTime);
    const raised = raise !== 0;
    if (this.pose === "idle") {
      this.idleTime += dt;
      const placed = this.placedAt(this.idleTime);
      if (!placed && !raised && !this.raised) return;
      this.raised = raised;
      body.rig.pose("idle", raise, placed);
      this.pumpKeys(body, raised);
      return;
    }
    if (!raised && !this.raised) return;
    this.raised = raised;
    body.rig.pose(this.pose, raise);
    this.pumpKeys(body, raised);
  }

  private pumpKeys(body: Body, raised: boolean): void {
    const keys = { fist_r: raised ? 1 : 0, cheer: raised && this.detail === "full" ? 1 : 0 };
    for (const mesh of body.meshes) setKeys(mesh, keys);
  }

  private loadIdleClips(): Promise<void> {
    return this.kit.model(CROWD_ANIMS).then((scene) => {
      if (!scene || this.disposed) return;
      try {
        const { clips, clipKeys } = scene.userData as { clips?: unknown; clipKeys?: unknown };
        const reference = scene.getObjectByName(CROWD_ANIMS) ?? scene;
        const sampled = sampleClips(reference, clips, clipKeys);
        this.clips = sampled.clips;
        this.referenceRest = sampled.rest;
      } catch (error) {
        console.warn("Persona idle clips did not load", error);
      }
      this.showIdleFrame();
    });
  }

  private showIdleFrame(): void {
    const body = this.mounted;
    if (!body || this.pose !== "idle") return;
    const placed = this.placedAt(this.idleTime);
    if (placed) body.rig.pose("idle", 0, placed);
  }

  private placedAt(time: number): PlacedFrame | undefined {
    const body = this.mounted;
    const clip = this.clips?.find((candidate) => candidate.name === this.idleClipName);
    if (!body || !clip || !this.referenceRest) return undefined;
    this.figureRest ??= body.rig.restJoints();
    if (!this.figureRest) return undefined;
    this.fit ??= fitFigure(this.referenceRest, this.figureRest);
    this.sampled ??= {
      turns: clip.frames[0]!.turns.map(() => new Quaternion()),
      pelvis: clip.frames[0]!.pelvis.clone(),
    };
    sampledFrame(clip.frames, clip.seconds, CLIP_LOOPS[clip.name], time, this.sampled);
    this.placed ??= emptyPlacedFrame();
    return poseFrame(this.figureRest, this.fit, this.sampled, this.placed);
  }

  dispose(): void {
    this.disposed = true;
    this.root.removeFromParent();
    this.root.clear();
    for (const skeleton of this.skeletons) skeleton.dispose();
    this.skeletons.clear();
  }

  private shown(slot: PersonaSlot): boolean {
    const worn = this.persona.wear[slot] !== undefined;
    return worn && (this.detail === "full" || !CAB_SKIPS.has(slot));
  }

  private wearShown(): Promise<void> {
    const slots = PERSONA_SLOTS.filter((slot) => this.shown(slot));
    return Promise.all([this.body, ...slots.map((slot) => this.wear(slot))]).then(() => undefined);
  }

  private wear(slot: PersonaSlot): Promise<void> {
    let pending = this.loading.get(slot);
    if (!pending) {
      const file = pieceFile(PERSONA_ITEMS[this.persona.wear[slot]!].piece, this.persona.body);
      pending = Promise.all([this.body, this.kit.model(file)]).then(([body, source]) => {
        if (!source) this.missing = true;
        else if (body && !this.disposed) this.attach(slot, body, source);
      });
      this.loading.set(slot, pending);
    }
    return pending;
  }

  private mount(source: Object3D | undefined): Body | undefined {
    if (!source) this.missing = true;
    if (!source || this.disposed) return undefined;
    const model = clone(source);
    const meshes = skinnedMeshes(model);
    const skin = meshes.find((mesh) => materialKind(mesh.material as Material) === "skin");
    const skeleton = (skin ?? meshes[0])?.skeleton;
    if (!skeleton) return undefined;
    const keys = faceKeys(this.persona);
    const face: Body["face"] = [];
    for (const mesh of meshes) {
      const cloned = mesh.skeleton;
      const bound = skeletonFor(cloned, skeleton);
      if (bound) mesh.bind(bound, mesh.bindMatrix);
      this.skeletons.add(cloned).add(mesh.skeleton);
      const kind = materialKind(mesh.material as Material);
      const isFace = FACE_KINDS.has(kind);
      const tint = bodyTint(kind, this.persona);
      mesh.material = this.kit.material(mesh.material as Material, tint, !isFace);
      mesh.castShadow = !isFace;
      mesh.morphTargetInfluences?.fill(0);
      setKeys(mesh, keys);
      if (isFace && mesh.parent) face.push([mesh, mesh.parent]);
    }
    const rig = new Rig(skeleton, model);
    if (this.pose === "seated") model.position.copy(rig.seat).negate();
    rig.pose(this.pose);
    this.root.add(model);
    this.mounted = { model, skeleton, rig, meshes, face };
    this.showIdleFrame();
    this.show();
    return this.mounted;
  }

  private attach(slot: PersonaSlot, body: Body, source: Object3D): void {
    const item = this.persona.wear[slot]!;
    const skin = itemSkin(item);
    const meshes = skinnedMeshes(source).flatMap((piece) => {
      const skeleton = skeletonFor(piece.skeleton, body.skeleton);
      if (!skeleton) return [];
      const authored = piece.material as Material;
      const tint = pieceMaterialTint(authored, item, this.persona);
      const material = this.kit.material(authored, tint, true, skin);
      const mesh = new SkinnedMesh(piece.geometry, material);
      mesh.name = `${slot}:${piece.name}`;
      mesh.castShadow = true;
      mesh.bind(skeleton, piece.bindMatrix);
      this.skeletons.add(skeleton);
      return [mesh];
    });
    this.pieces.set(slot, meshes);
    this.show();
  }

  private show(): void {
    const body = this.mounted;
    if (!body) return;
    const full = this.detail === "full";
    for (const [mesh, parent] of body.face) {
      if (full) parent.add(mesh);
      else mesh.removeFromParent();
    }
    for (const [slot, meshes] of this.pieces) {
      for (const mesh of meshes) {
        if (this.shown(slot)) body.model.add(mesh);
        else mesh.removeFromParent();
      }
    }
  }
}
