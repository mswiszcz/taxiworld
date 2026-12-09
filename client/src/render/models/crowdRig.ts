import {
  DataTexture,
  FloatType,
  Matrix4,
  NearestFilter,
  Quaternion,
  RGBAFormat,
  Vector3,
  type Object3D,
} from "three";
import { CLIP_NAMES, layoutClips, type ClipName, type ClipTable } from "../crowdMotion.ts";
import { crowdBones } from "./crowdMaterial.ts";
import { CROWD_ANIMS, CROWD_FIGURES, modelData, modelNode } from "./library.ts";

const SIDES = ["l", "r"] as const;
const LIMB = ["upper_arm", "forearm", "hand", "thigh", "shin", "foot"] as const;
export const RIG_BONES = [
  "root",
  "hips",
  "spine",
  "chest",
  "neck",
  "head",
  ...SIDES.flatMap((side) => LIMB.map((part) => `${part}_${side}`)),
];
const PARENT_NAME: Record<string, string> = {
  hips: "root",
  spine: "hips",
  chest: "spine",
  neck: "chest",
  head: "neck",
  upper_arm: "chest",
  forearm: "upper_arm",
  hand: "forearm",
  thigh: "hips",
  shin: "thigh",
  foot: "shin",
};
const PARENT = RIG_BONES.map((name) => {
  const side = /_[lr]$/.exec(name)?.[0] ?? "";
  const above = PARENT_NAME[side ? name.slice(0, -2) : name];
  if (!above) return -1;
  return RIG_BONES.indexOf(RIG_BONES.includes(above + side) ? above + side : above);
});
const HIPS = RIG_BONES.indexOf("hips");
const ARMS = SIDES.map((side) => ({
  shoulder: RIG_BONES.indexOf(`upper_arm_${side}`),
  hand: RIG_BONES.indexOf(`hand_${side}`),
  bones: ["upper_arm", "forearm", "hand"].map((part) => RIG_BONES.indexOf(`${part}_${side}`)),
}));
export const BONE_TEXELS = 3;

export interface RigPose {
  turns: Quaternion[];
  pelvis: Vector3;
}

export interface ClipPoses {
  name: ClipName;
  seconds: number;
  frames: RigPose[];
}

export interface CrowdRig {
  table: ClipTable;
  texture: DataTexture;
}

export function rigJoints(root: Object3D): Vector3[] | undefined {
  root.updateWorldMatrix(true, true);
  const joints: Vector3[] = [];
  for (const name of RIG_BONES) {
    const bone = root.getObjectByName(name);
    if (!bone) return undefined;
    joints.push(root.worldToLocal(bone.getWorldPosition(new Vector3())));
  }
  return joints;
}

export interface PackedClip {
  name: string;
  seconds: number;
  keys: number;
}

const TURN_BYTES = 4;
const PELVIS_BYTES = 6;
export const KEY_BYTES = RIG_BONES.length * TURN_BYTES + PELVIS_BYTES;
const TURN_RANGE = Math.SQRT1_2;
const PELVIS_UNITS = 1000;

function unpackTurn(word: number, out: Quaternion): Quaternion {
  const parts = [0, 0, 0, 0];
  const largest = word >>> 30;
  let rest = 1;
  let shift = 20;
  for (let k = 0; k < 4; k++) {
    if (k === largest) continue;
    const part = ((((word >>> shift) & 1023) / 1023) * 2 - 1) * TURN_RANGE;
    parts[k] = part;
    rest -= part * part;
    shift -= 10;
  }
  parts[largest] = Math.sqrt(Math.max(0, rest));
  return out.fromArray(parts).normalize();
}

function packedClips(value: unknown): PackedClip[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (clip): clip is PackedClip =>
      typeof clip?.name === "string" &&
      typeof clip.seconds === "number" &&
      Number.isInteger(clip.keys) &&
      clip.keys > 0,
  );
}

/**
 * Reads the clips `tools/art/crowd_anims.py` packs into `crowd_anims.glb`: `listed` names them in
 * file order and `keys` holds their keys end to end, `KEY_BYTES` each. A key is the world turn of
 * every bone from its rest pose, in `RIG_BONES` order, as 32 bits (the index of the largest of
 * x, y, z, w, then the other three at 10 bits), followed by the pelvis offset in millimetres as
 * three 16-bit integers. Clips the game does not play, and clips the buffer is too short for,
 * are left out.
 */
export function sampleClips(
  reference: Object3D,
  listed: unknown,
  keys: unknown,
): { rest: Vector3[]; clips: ClipPoses[] } {
  const rest = rigJoints(reference);
  if (!rest) throw new Error("Crowd clips have no skeleton to play on");
  const clips: ClipPoses[] = [];
  if (!(keys instanceof ArrayBuffer)) return { rest, clips };
  const view = new DataView(keys);
  let at = 0;
  for (const { name: label, seconds, keys: count } of packedClips(listed)) {
    const start = at;
    at += count * KEY_BYTES;
    const name = CLIP_NAMES.find((clip) => clip === label);
    if (!name || at > view.byteLength) continue;
    const frames: RigPose[] = [];
    for (let key = 0; key < count; key++) {
      const base = start + key * KEY_BYTES;
      const pelvis = base + RIG_BONES.length * TURN_BYTES;
      frames.push({
        turns: RIG_BONES.map((_, bone) =>
          unpackTurn(view.getUint32(base + bone * TURN_BYTES, true), new Quaternion()),
        ),
        pelvis: new Vector3(
          view.getInt16(pelvis, true),
          view.getInt16(pelvis + 2, true),
          view.getInt16(pelvis + 4, true),
        ).divideScalar(PELVIS_UNITS),
      });
    }
    clips.push({ name, seconds, frames });
  }
  return { rest, clips };
}

function armFits(reference: readonly Vector3[], figure: readonly Vector3[]): Quaternion[] {
  const fits = RIG_BONES.map(() => new Quaternion());
  const own = new Vector3();
  const wanted = new Vector3();
  for (const { shoulder, hand, bones } of ARMS) {
    own.subVectors(figure[hand]!, figure[shoulder]!).normalize();
    wanted.subVectors(reference[hand]!, reference[shoulder]!).normalize();
    for (const bone of bones) fits[bone]!.setFromUnitVectors(own, wanted);
  }
  return fits;
}

export interface FigureFit {
  fits: Quaternion[];
  scale: number;
}

export function fitFigure(reference: readonly Vector3[], figure: readonly Vector3[]): FigureFit {
  return {
    fits: armFits(reference, figure),
    scale: figure[HIPS]!.y / reference[HIPS]!.y,
  };
}

export interface PlacedFrame {
  turns: Quaternion[];
  placed: Vector3[];
}

export function emptyPlacedFrame(): PlacedFrame {
  return {
    turns: RIG_BONES.map(() => new Quaternion()),
    placed: RIG_BONES.map(() => new Vector3()),
  };
}

const OFFSET = new Vector3();

/** One clip key on one figure: the world turn and joint place of every bone, in `RIG_BONES` order. */
export function poseFrame(
  figure: readonly Vector3[],
  fit: FigureFit,
  frame: RigPose,
  out: PlacedFrame = emptyPlacedFrame(),
): PlacedFrame {
  const { turns: turned, placed } = out;
  RIG_BONES.forEach((_, bone) => {
    const above = PARENT[bone]!;
    turned[bone]!.multiplyQuaternions(frame.turns[bone]!, fit.fits[bone]!);
    if (above < 0) placed[bone]!.copy(figure[bone]!);
    else {
      OFFSET.subVectors(figure[bone]!, figure[above]!).applyQuaternion(turned[above]!);
      placed[bone]!.addVectors(placed[above]!, OFFSET);
    }
    if (bone === HIPS) placed[bone]!.addScaledVector(frame.pelvis, fit.scale);
  });
  return out;
}

export function bakeBones(
  reference: readonly Vector3[],
  clips: readonly ClipPoses[],
  figures: readonly (readonly Vector3[] | undefined)[],
  table: ClipTable,
): Float32Array {
  const width = figures.length * RIG_BONES.length * BONE_TEXELS;
  const texels = new Float32Array(width * table.rows * 4);
  for (let texel = 0; texel < width * table.rows; texel++) {
    texels[texel * 4 + (texel % BONE_TEXELS)] = 1;
  }
  const matrix = new Matrix4();
  const back = new Matrix4();
  const one = new Vector3(1, 1, 1);
  figures.forEach((rest, figure) => {
    if (!rest) return;
    const fit = fitFigure(reference, rest);
    const placed = emptyPlacedFrame();
    for (const { name, frames } of clips) {
      frames.forEach((key, frame) => {
        poseFrame(rest, fit, key, placed);
        const row = table.clips[name].start + frame;
        RIG_BONES.forEach((_, bone) => {
          matrix
            .compose(placed.placed[bone]!, placed.turns[bone]!, one)
            .multiply(back.makeTranslation(-rest[bone]!.x, -rest[bone]!.y, -rest[bone]!.z));
          const at = (row * width + (figure * RIG_BONES.length + bone) * BONE_TEXELS) * 4;
          const e = matrix.elements;
          for (let k = 0; k < 3; k++) {
            texels[at + k * 4] = e[k]!;
            texels[at + k * 4 + 1] = e[k + 4]!;
            texels[at + k * 4 + 2] = e[k + 8]!;
            texels[at + k * 4 + 3] = e[k + 12]!;
          }
        });
      });
    }
  });
  return texels;
}

function figureJoints(name: (typeof CROWD_FIGURES)[number]): Vector3[] | undefined {
  const root = modelNode(name, name);
  return root && rigJoints(root);
}

let rig: CrowdRig | undefined;

export function crowdRig(): CrowdRig {
  if (rig) return rig;
  const reference = modelNode(CROWD_ANIMS, CROWD_ANIMS);
  const { clips, clipKeys } = modelData(CROWD_ANIMS);
  const sampled = reference ? sampleClips(reference, clips, clipKeys) : { rest: [], clips: [] };
  const table = layoutClips(
    sampled.clips.map(({ name, seconds, frames }) => ({ name, seconds, frames: frames.length })),
  );
  const figures = CROWD_FIGURES.map((name) => (reference ? figureJoints(name) : undefined));
  const texels = bakeBones(sampled.rest, sampled.clips, figures, table);
  const width = figures.length * RIG_BONES.length * BONE_TEXELS;
  const texture = new DataTexture(texels, width, table.rows, RGBAFormat, FloatType);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  crowdBones.value = texture;
  rig = { table, texture };
  return rig;
}
