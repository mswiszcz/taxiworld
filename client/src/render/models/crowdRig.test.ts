import { readFileSync } from "node:fs";
import { Group, Matrix4, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { CLIP_NAMES, layoutClips } from "../crowdMotion.ts";
import {
  BONE_TEXELS,
  KEY_BYTES,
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
  return [{ name: "idle_a", seconds: 1, frames }];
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

describe("sampleClips with packed keys", () => {
  const reference = new Group();
  for (const [index, name] of RIG_BONES.entries()) {
    const bone = new Group();
    bone.name = name;
    bone.position.set(0, index * 0.1, 0);
    reference.add(bone);
  }

  function packed(turn: Quaternion, pelvis: readonly [number, number, number], keys = 1) {
    const buffer = new ArrayBuffer(KEY_BYTES * keys);
    const view = new DataView(buffer);
    const parts = turn.toArray();
    const largest = parts.reduce(
      (best, part, k) => (Math.abs(part) > Math.abs(parts[best]!) ? k : best),
      0,
    );
    let word = largest;
    for (const [k, part] of parts.entries()) {
      if (k === largest) continue;
      const signed = part * Math.sign(parts[largest]!);
      word = word * 1024 + Math.round(((signed / Math.SQRT1_2 + 1) / 2) * 1023);
    }
    for (let key = 0; key < keys; key++) {
      const base = key * KEY_BYTES;
      for (let bone = 0; bone < RIG_BONES.length; bone++)
        view.setUint32(base + bone * 4, word, true);
      pelvis.forEach((mm, k) => view.setInt16(base + RIG_BONES.length * 4 + k * 2, mm, true));
    }
    return buffer;
  }

  it.each([
    ["a turn forward", FORWARD_QUARTER],
    ["a turn the long way round", new Quaternion(0.6, -0.2, 0.1, -0.76).normalize()],
    ["no turn", new Quaternion()],
  ])("reads %s back", (_label, turn) => {
    const listed = [{ name: "idle_a", seconds: 2, keys: 1 }];
    const [clip] = sampleClips(reference, listed, packed(turn, [0, 0, 0])).clips;
    expect(clip!.frames[0]!.turns[3]!.angleTo(turn)).toBeLessThan(0.004);
  });

  it("reads the pelvis in millimetres", () => {
    const listed = [{ name: "idle_a", seconds: 2, keys: 1 }];
    const [clip] = sampleClips(reference, listed, packed(new Quaternion(), [10, -250, 3])).clips;
    expect(clip!.frames[0]!.pelvis.toArray()).toEqual([0.01, -0.25, 0.003]);
  });

  it("gives every clip its own keys, skipping one the game does not play", () => {
    const listed = [
      { name: "moonwalk", seconds: 1, keys: 2 },
      { name: "walk_a", seconds: 1.5, keys: 3 },
    ];
    const { clips } = sampleClips(reference, listed, packed(new Quaternion(), [0, 0, 0], 5));
    expect(clips.map(({ name, seconds, frames }) => [name, seconds, frames.length])).toEqual([
      ["walk_a", 1.5, 3],
    ]);
  });

  describe("with fewer keys than the list promises", () => {
    it("leaves the cut clip out", () => {
      const listed = [{ name: "walk_a", seconds: 1, keys: 3 }];
      expect(sampleClips(reference, listed, packed(new Quaternion(), [0, 0, 0], 2)).clips).toEqual(
        [],
      );
    });
  });

  describe.each([
    ["without keys", [{ name: "walk_a", seconds: 1, keys: 1 }], undefined],
    ["without a list", undefined, new ArrayBuffer(KEY_BYTES)],
    ["with a malformed list", [{ name: "walk_a", keys: -1 }, 7, null], new ArrayBuffer(KEY_BYTES)],
  ])("%s", (_label, listed, keys) => {
    it("has no clips", () => {
      expect(sampleClips(reference, listed, keys).clips).toEqual([]);
    });
  });

  describe("without a skeleton", () => {
    it("refuses to read", () => {
      expect(() => sampleClips(new Group(), [], new ArrayBuffer(0))).toThrow("no skeleton");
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
    const keys: unknown = await gltf.parser.getDependency("bufferView", gltf.userData.clipKeys);
    return sampleClips(gltf.scene, gltf.userData.clips, keys);
  }

  describe("with the shipped clips", () => {
    it("finds every clip the game plays", async () => {
      const { clips } = await shipped();
      expect(clips.map(({ name }) => name).sort()).toEqual([...CLIP_NAMES].sort());
    });

    it("drops the closing key of a loop", async () => {
      const { clips } = await shipped();
      expect(clips.find(({ name }) => name === "walk_a")!.frames).toHaveLength(16);
    });

    it("leans the runner forward", async () => {
      const { clips } = await shipped();
      for (const { turns } of clips.find(({ name }) => name === "run_b")!.frames) {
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

    it("lowers the pelvis of a person sitting on the grass", async () => {
      const { clips, rest } = await shipped();
      const floor = clips.find(({ name }) => name === "floor_idle")!;
      const hips = rest[RIG_BONES.indexOf("hips")]!.y;
      for (const { pelvis } of floor.frames) expect(hips + pelvis.y).toBeLessThan(0.2);
    });

    it("plays every gait in place", async () => {
      const { clips } = await shipped();
      for (const { name, frames } of clips) {
        if (!/^(walk|jog|run)/.test(name)) continue;
        for (const { pelvis } of frames) expect(Math.hypot(pelvis.x, pelvis.z)).toBeLessThan(0.25);
      }
    });

    it("turns every bone by a whole rotation", async () => {
      const { clips } = await shipped();
      for (const { frames } of clips) {
        for (const { turns } of frames) {
          for (const turn of turns) expect(turn.length()).toBeCloseTo(1);
        }
      }
    });

    it("stands the reference hips above the ground", async () => {
      const { rest } = await shipped();
      expect(rest[RIG_BONES.indexOf("hips")]!.y).toBeGreaterThan(0.6);
    });
  });
});
