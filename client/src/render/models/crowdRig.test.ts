import { readFileSync } from "node:fs";
import { Matrix4, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { layoutClips } from "../crowdMotion.ts";
import {
  BONE_TEXELS,
  RIG_BONES,
  bakeBones,
  sampleClips,
  type ClipPoses,
  type RigPose,
} from "./crowdRig.ts";

const FORWARD_QUARTER = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);

function joints(arm: readonly [number, number, number] = [0, -0.4, 0.3]): Vector3[] {
  const at: Record<string, [number, number, number]> = {
    root: [0, 0, 0],
    hips: [0, 0.8, 0],
    spine: [0, 0.95, 0],
    chest: [0, 1.1, 0],
    neck: [0, 1.3, 0],
    head: [0, 1.4, 0],
  };
  for (const [side, sign] of [
    ["l", -1],
    ["r", 1],
  ] as const) {
    at[`upper_arm_${side}`] = [0, 1.25, 0.2 * sign];
    at[`forearm_${side}`] = [arm[0] * 0.5, 1.25 + arm[1] * 0.5, (0.2 + arm[2] * 0.5) * sign];
    at[`hand_${side}`] = [arm[0], 1.25 + arm[1], (0.2 + arm[2]) * sign];
    at[`thigh_${side}`] = [0, 0.8, 0.1 * sign];
    at[`shin_${side}`] = [0, 0.45, 0.1 * sign];
    at[`foot_${side}`] = [0, 0.1, 0.1 * sign];
  }
  return RIG_BONES.map((name) => new Vector3(...at[name]!));
}

function pose(turned: Record<string, Quaternion> = {}, pelvis = new Vector3()): RigPose {
  return { turns: RIG_BONES.map((name) => turned[name] ?? new Quaternion()), pelvis };
}

function clip(frames: RigPose[]): ClipPoses[] {
  return [{ name: "idle", seconds: 1, frames }];
}

function table(clips: readonly ClipPoses[]) {
  return layoutClips(
    clips.map(({ name, seconds, frames }) => ({ name, seconds, frames: frames.length })),
  );
}

function boneMatrix(texels: Float32Array, figures: number, figure: number, bone: string, row = 0) {
  const width = figures * RIG_BONES.length * BONE_TEXELS;
  const at =
    (row * width + (figure * RIG_BONES.length + RIG_BONES.indexOf(bone)) * BONE_TEXELS) * 4;
  const m = texels.subarray(at, at + 12);
  return new Matrix4().set(
    m[0]!,
    m[1]!,
    m[2]!,
    m[3]!,
    m[4]!,
    m[5]!,
    m[6]!,
    m[7]!,
    m[8]!,
    m[9]!,
    m[10]!,
    m[11]!,
    0,
    0,
    0,
    1,
  );
}

function moved(matrix: Matrix4, point: Vector3): number[] {
  return point
    .clone()
    .applyMatrix4(matrix)
    .toArray()
    .map((value) => Math.round(value * 1000) / 1000);
}

describe("bakeBones", () => {
  describe("with a figure shaped like the reference", () => {
    const rest = joints();

    it("leaves a resting bone where it is", () => {
      const clips = clip([pose()]);
      const texels = bakeBones(rest, clips, [rest], table(clips));
      expect(boneMatrix(texels, 1, 0, "shin_l").elements).toEqual(new Matrix4().elements);
    });

    it("turns a bone about its own joint", () => {
      const clips = clip([pose({ thigh_l: FORWARD_QUARTER })]);
      const texels = bakeBones(rest, clips, [rest], table(clips));
      const knee = rest[RIG_BONES.indexOf("shin_l")]!;
      expect(moved(boneMatrix(texels, 1, 0, "thigh_l"), knee)).toEqual([0.35, 0.8, -0.1]);
    });

    it("carries the bones below along", () => {
      const clips = clip([pose({ thigh_l: FORWARD_QUARTER, shin_l: FORWARD_QUARTER })]);
      const texels = bakeBones(rest, clips, [rest], table(clips));
      const ankle = rest[RIG_BONES.indexOf("foot_l")]!;
      expect(moved(boneMatrix(texels, 1, 0, "shin_l"), ankle)).toEqual([0.7, 0.8, -0.1]);
    });

    it("moves the whole figure with the pelvis", () => {
      const clips = clip([pose({}, new Vector3(0, -0.2, 0))]);
      const texels = bakeBones(rest, clips, [rest], table(clips));
      expect(moved(boneMatrix(texels, 1, 0, "head"), new Vector3(0, 1.5, 0))).toEqual([0, 1.3, 0]);
    });

    it("writes every frame on its own row", () => {
      const clips = clip([pose(), pose({}, new Vector3(0, 0.1, 0))]);
      const texels = bakeBones(rest, clips, [rest], table(clips));
      expect(moved(boneMatrix(texels, 1, 0, "hips", 1), new Vector3())).toEqual([0, 0.1, 0]);
    });
  });

  describe("with a figure half the reference's size", () => {
    it("scales the pelvis travel", () => {
      const small = joints().map((joint) => joint.multiplyScalar(0.5));
      const clips = clip([pose({}, new Vector3(0, -0.2, 0))]);
      const texels = bakeBones(joints(), clips, [small], table(clips));
      expect(moved(boneMatrix(texels, 1, 0, "hips"), new Vector3())).toEqual([0, -0.1, 0]);
    });
  });

  describe("with arms held wider than the reference", () => {
    it("brings the hand onto the reference arm", () => {
      const wide = joints([0, -0.3, 0.4]);
      const clips = clip([pose()]);
      const texels = bakeBones(joints(), clips, [wide], table(clips));
      const hand = wide[RIG_BONES.indexOf("hand_r")]!;
      expect(moved(boneMatrix(texels, 1, 0, "hand_r"), hand)).toEqual([0, 0.85, 0.5]);
    });
  });

  describe("with a figure that failed to load", () => {
    it("keeps its columns at rest", () => {
      const rest = joints();
      const clips = clip([pose({ thigh_l: FORWARD_QUARTER })]);
      const texels = bakeBones(rest, clips, [rest, undefined], table(clips));
      expect(boneMatrix(texels, 2, 1, "thigh_l").elements).toEqual(new Matrix4().elements);
    });
  });

  describe("without clips", () => {
    it("fills the rest row", () => {
      const rest = joints();
      const texels = bakeBones(rest, [], [rest], table([]));
      expect(boneMatrix(texels, 1, 0, "head").elements).toEqual(new Matrix4().elements);
    });
  });
});

describe("sampleClips", () => {
  async function shipped() {
    const bytes = readFileSync(new URL("../../../public/models/crowd_anims.glb", import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      "",
    );
    return sampleClips(gltf.scene, gltf.animations);
  }

  describe("with the shipped clips", () => {
    it("finds every clip the game plays", async () => {
      const { clips } = await shipped();
      expect(clips.map(({ name }) => name).sort()).toEqual(
        [
          "brisk",
          "chat",
          "cheer",
          "hail",
          "idle",
          "leap",
          "recover",
          "run",
          "sit",
          "stroll",
          "walk",
        ].sort(),
      );
    });

    it("drops the closing key of a loop", async () => {
      const { clips } = await shipped();
      expect(clips.find(({ name }) => name === "walk")!.frames).toHaveLength(16);
    });

    it("leans the runner forward", async () => {
      const { clips } = await shipped();
      for (const { turns } of clips.find(({ name }) => name === "run")!.frames) {
        const up = new Vector3(0, 1, 0).applyQuaternion(turns[RIG_BONES.indexOf("chest")]!);
        expect(up.x).toBeGreaterThan(0.1);
      }
    });

    it("reads the seated thigh as raised forward", async () => {
      const { clips } = await shipped();
      const sit = clips.find(({ name }) => name === "sit")!.frames[0]!;
      const thigh = new Vector3(0, -1, 0).applyQuaternion(sit.turns[RIG_BONES.indexOf("thigh_l")]!);
      expect(thigh.x).toBeGreaterThan(0.9);
    });

    it("carries a child's turn through its parents", async () => {
      const { clips } = await shipped();
      const sit = clips.find(({ name }) => name === "sit")!.frames[0]!;
      const shin = new Vector3(0, -1, 0).applyQuaternion(sit.turns[RIG_BONES.indexOf("shin_l")]!);
      expect(shin.y).toBeLessThan(-0.9);
    });

    it("lifts the pelvis in the hail hop", async () => {
      const { clips } = await shipped();
      const hail = clips.find(({ name }) => name === "hail")!;
      expect(Math.max(...hail.frames.map(({ pelvis }) => pelvis.y))).toBeGreaterThan(0.2);
    });

    it("stands the reference hips above the ground", async () => {
      const { rest } = await shipped();
      expect(rest[RIG_BONES.indexOf("hips")]!.y).toBeGreaterThan(0.6);
    });
  });
});
