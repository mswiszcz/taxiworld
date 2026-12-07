import {
  DataTexture,
  FloatType,
  Matrix4,
  NearestFilter,
  Quaternion,
  RGBAFormat,
  Vector3,
  type AnimationClip,
  type Object3D,
} from "three";
import {
  CLIP_NAMES,
  clipFrames,
  layoutClips,
  type ClipName,
  type ClipTable,
} from "../crowdMotion.ts";
import { crowdBones } from "./crowdMaterial.ts";
import { CROWD_ANIMS, CROWD_FIGURES, modelClips, modelNode } from "./library.ts";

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

export function sampleClips(
  reference: Object3D,
  animations: readonly AnimationClip[],
): { rest: Vector3[]; clips: ClipPoses[] } {
  const rest = rigJoints(reference);
  if (!rest) throw new Error("Crowd clips have no skeleton to play on");
  const bones = RIG_BONES.map((name) => reference.getObjectByName(name)!);
  const restLocal = bones.map((bone) => ({
    position: bone.position.clone(),
    quaternion: bone.quaternion.clone(),
  }));
  const restWorld = bones.map((bone) => bone.getWorldQuaternion(new Quaternion()).invert());
  const hipsRest = bones[HIPS]!.getWorldPosition(new Vector3());
  const clips: ClipPoses[] = [];
  for (const animation of animations) {
    const name = CLIP_NAMES.find((clip) => clip === animation.name);
    const keys = animation.tracks[0]?.times.length;
    if (!name || !keys) continue;
    const frames: RigPose[] = [];
    for (let frame = 0; frame < clipFrames(name, keys); frame++) {
      bones.forEach((bone, index) => {
        bone.position.copy(restLocal[index]!.position);
        bone.quaternion.copy(restLocal[index]!.quaternion);
      });
      for (const track of animation.tracks) {
        const dot = track.name.lastIndexOf(".");
        const bone = bones[RIG_BONES.indexOf(track.name.slice(0, dot))];
        const size = track.getValueSize();
        if (track.name.endsWith(".quaternion"))
          bone?.quaternion.fromArray(track.values, frame * size);
        else if (track.name.endsWith(".position"))
          bone?.position.fromArray(track.values, frame * size);
      }
      reference.updateMatrixWorld(true);
      frames.push({
        turns: bones.map((bone, index) =>
          bone.getWorldQuaternion(new Quaternion()).multiply(restWorld[index]!),
        ),
        pelvis: bones[HIPS]!.getWorldPosition(new Vector3()).sub(hipsRest),
      });
    }
    clips.push({ name, seconds: animation.duration, frames });
  }
  bones.forEach((bone, index) => {
    bone.position.copy(restLocal[index]!.position);
    bone.quaternion.copy(restLocal[index]!.quaternion);
  });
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
  const turned = RIG_BONES.map(() => new Quaternion());
  const placed = RIG_BONES.map(() => new Vector3());
  const offset = new Vector3();
  const matrix = new Matrix4();
  const back = new Matrix4();
  const one = new Vector3(1, 1, 1);
  figures.forEach((rest, figure) => {
    if (!rest) return;
    const fits = armFits(reference, rest);
    const scale = rest[HIPS]!.y / reference[HIPS]!.y;
    for (const { name, frames } of clips) {
      frames.forEach(({ turns, pelvis }, frame) => {
        const row = table.clips[name].start + frame;
        RIG_BONES.forEach((_, bone) => {
          const above = PARENT[bone]!;
          turned[bone]!.multiplyQuaternions(turns[bone]!, fits[bone]!);
          if (above < 0) placed[bone]!.copy(rest[bone]!);
          else {
            offset.subVectors(rest[bone]!, rest[above]!).applyQuaternion(turned[above]!);
            placed[bone]!.addVectors(placed[above]!, offset);
          }
          if (bone === HIPS) placed[bone]!.addScaledVector(pelvis, scale);
          matrix
            .compose(placed[bone]!, turned[bone]!, one)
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
  const sampled = reference
    ? sampleClips(reference, modelClips(CROWD_ANIMS))
    : { rest: [], clips: [] };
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
