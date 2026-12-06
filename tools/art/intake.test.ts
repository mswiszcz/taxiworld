import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  Box3,
  Vector3,
  type BufferAttribute,
  type Material,
  type Object3D,
  type SkinnedMesh,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import { FACE_PRESETS, PERSONA_PIECE_IDS } from "../../shared/src/persona.ts";
import { checkModels, describeModel, type Budgets, type ModelReport } from "./budget.ts";

const FIXTURES = new URL("intake_fixtures/", import.meta.url);
const BUDGETS = JSON.parse(
  readFileSync(new URL("budgets.json", import.meta.url), "utf8"),
) as Budgets;

async function load(file: string) {
  const bytes = readFileSync(fileURLToPath(new URL(file, FIXTURES)));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().parseAsync(buffer as ArrayBuffer, "");
  return { gltf, report: describeModel(file, bytes.length, gltf.scene) };
}

function skinnedMeshes(scene: Object3D): SkinnedMesh[] {
  const found: SkinnedMesh[] = [];
  scene.traverse((node) => {
    if ((node as SkinnedMesh).isSkinnedMesh) found.push(node as SkinnedMesh);
  });
  return found;
}

function skinned(scene: Object3D): SkinnedMesh {
  const [first] = skinnedMeshes(scene);
  if (!first) throw new Error("no skinned mesh");
  return first;
}

function extent(scene: Object3D): Box3 {
  const box = new Box3();
  for (const mesh of skinnedMeshes(scene)) {
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    box.union(new Box3().setFromBufferAttribute(position));
  }
  return box;
}

const PRESET_KEYS = Object.entries(FACE_PRESETS).flatMap(([feature, presets]) =>
  presets.slice(1).map((preset) => `${feature}_${preset}`),
);
const PRESET_PARTS: Record<string, string[]> = {
  eyes: ["eye", "brow"],
  mouth: ["mouth"],
  nose: ["nose"],
};

const FACE_MATERIALS = ["eye", "brow", "mouth", "nose"];

function trunkDepth(scene: Object3D): { middle: number; hips: number } {
  scene.updateMatrixWorld(true);
  const bones = skinned(scene).skeleton.bones;
  const at = (name: string) =>
    bones.find((bone) => bone.name === name)!.getWorldPosition(new Vector3());
  const hips = at("hips");
  const top = at("spine").y;
  let front = -Infinity;
  let back = Infinity;
  for (const mesh of skinnedMeshes(scene)) {
    if (FACE_MATERIALS.includes((mesh.material as Material).name)) continue;
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (Math.abs(point.z - hips.z) < 0.1 && point.y >= hips.y && point.y <= top) {
        front = Math.max(front, point.x);
        back = Math.min(back, point.x);
      }
    }
  }
  return { middle: (front + back) / 2, hips: hips.x };
}

function moves(mesh: SkinnedMesh, key: string): boolean {
  const delta = mesh.geometry.morphAttributes.position![mesh.morphTargetDictionary![key]!]!;
  return Array.from(delta.array as Float32Array).some((value) => Math.abs(value) > 1e-6);
}

describe("intake queue", () => {
  it("lists every persona piece", () => {
    const listed = execFileSync(
      "python3",
      [
        "-c",
        "import json, intake_core as c; print(json.dumps([n for k in c.PIECE_KINDS for n in c.QUEUE[k]]))",
      ],
      { cwd: fileURLToPath(new URL(".", import.meta.url)), encoding: "utf8" },
    );
    expect([...(JSON.parse(listed) as string[])].sort()).toEqual([...PERSONA_PIECE_IDS].sort());
  });
});

describe("intake output", () => {
  it("passes the art:check rules for its family", async () => {
    const reports: ModelReport[] = [
      (await load("body_base_male.glb")).report,
      (await load("body_base_female.glb")).report,
      (await load("hair_neat.glb")).report,
      (await load("hair_neat_f.glb")).report,
      (await load("top_bomber.glb")).report,
    ];
    const own = checkModels(reports, BUDGETS).filter((problem) =>
      reports.some((report) => problem.startsWith(report.file)),
    );
    expect(own).toEqual([]);
  });

  describe("for a body", () => {
    it("stands 1.75 m tall on the floor", async () => {
      const { gltf } = await load("body_base_male.glb");
      const box = extent(gltf.scene);
      expect(box.min.y).toBeCloseTo(0, 2);
      expect(box.max.y).toBeCloseTo(1.75, 2);
    });

    it("carries an 18-bone skeleton", async () => {
      const { gltf } = await load("body_base_male.glb");
      expect(skinned(gltf.scene).skeleton.bones).toHaveLength(18);
    });

    it("carries expression and hand shape keys", async () => {
      const { gltf } = await load("body_base_male.glb");
      const keys = Object.keys(skinned(gltf.scene).morphTargetDictionary ?? {});
      expect(keys).toEqual(
        expect.arrayContaining(["wink", "laugh", "cheer", "fist_l", "thumbs_up_r", "point_l"]),
      );
    });

    it("carries exactly the face preset keys", async () => {
      const { gltf } = await load("body_base_male.glb");
      const keys = Object.keys(skinned(gltf.scene).morphTargetDictionary ?? {});
      expect(keys.filter((key) => /^(eyes|mouth|nose)_/.test(key)).sort()).toEqual(
        [...PRESET_KEYS].sort(),
      );
    });

    it("moves only the preset's own face parts", async () => {
      const { gltf } = await load("body_base_male.glb");
      for (const key of PRESET_KEYS) {
        const moved = skinnedMeshes(gltf.scene)
          .filter((mesh) => moves(mesh, key))
          .map((mesh) => (mesh.material as Material).name);
        expect(new Set(moved), key).toEqual(new Set(PRESET_PARTS[key.split("_")[0]!]));
      }
    });

    it("ships every shape key at weight 0", async () => {
      const { gltf } = await load("body_base_male.glb");
      for (const mesh of skinnedMeshes(gltf.scene)) {
        expect(mesh.morphTargetInfluences?.length).toBeGreaterThan(0);
        expect(mesh.morphTargetInfluences!.every((weight) => weight === 0)).toBe(true);
      }
    });

    it("centres the trunk on its bones", async () => {
      for (const file of ["body_base_male.glb", "body_base_female.glb"]) {
        const { middle, hips } = trunkDepth((await load(file)).gltf.scene);
        expect(Math.abs(middle - hips), file).toBeLessThan(0.01);
      }
    });

    it("weights face parts to the head alone", async () => {
      const { gltf } = await load("body_base_male.glb");
      const parts = skinnedMeshes(gltf.scene).filter((mesh) =>
        FACE_MATERIALS.includes((mesh.material as Material).name),
      );
      expect(parts.map((mesh) => (mesh.material as Material).name).sort()).toEqual(
        [...FACE_MATERIALS].sort(),
      );
      for (const part of parts) {
        const joints = part.geometry.getAttribute("skinIndex");
        const weights = part.geometry.getAttribute("skinWeight");
        for (let i = 0; i < joints.count; i++) {
          for (let k = 0; k < 4; k++) {
            const weight = weights.getComponent(i, k);
            if (weight > 0) {
              expect(part.skeleton.bones[joints.getComponent(i, k)]!.name).toBe("head");
              expect(weight).toBeCloseTo(1, 3);
            }
          }
        }
      }
    });

    it("weights every vertex to bones", async () => {
      const { gltf } = await load("body_base_male.glb");
      const weights = skinned(gltf.scene).geometry.getAttribute("skinWeight");
      for (let i = 0; i < weights.count; i++) {
        expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(
          1,
          2,
        );
      }
    });
  });

  describe("for a piece", () => {
    it("sits on the head of the body", async () => {
      const { gltf } = await load("hair_neat.glb");
      const box = extent(gltf.scene);
      expect(box.min.y).toBeGreaterThan(1.3);
      expect(box.max.y).toBeLessThan(1.85);
    });

    it("with the female refit, sits lower", async () => {
      const male = extent((await load("hair_neat.glb")).gltf.scene);
      const female = extent((await load("hair_neat_f.glb")).gltf.scene);
      expect(female.max.y).toBeLessThan(male.max.y - 0.03);
      expect(female.min.y).toBeGreaterThan(1.25);
    });

    it("with the female refit, is marked auto", async () => {
      const { gltf } = await load("hair_neat_f.glb");
      expect(gltf.asset.extras).toEqual(expect.objectContaining({ fit: "auto" }));
    });

    it("with long sleeves, weights both arms", async () => {
      const top = skinned((await load("top_bomber.glb")).gltf.scene);
      const joints = top.geometry.getAttribute("skinIndex");
      const weights = top.geometry.getAttribute("skinWeight");
      const used = new Set<string>();
      for (let i = 0; i < joints.count; i++) {
        for (let k = 0; k < 4; k++) {
          if (weights.getComponent(i, k) > 0.01) {
            used.add(top.skeleton.bones[joints.getComponent(i, k)]!.name);
          }
        }
      }
      expect([...used]).toEqual(
        expect.arrayContaining(["upper_arm_l", "upper_arm_r", "forearm_l", "forearm_r"]),
      );
    });

    it("shares the body's skeleton names", async () => {
      const body = skinned((await load("body_base_male.glb")).gltf.scene);
      const hair = skinned((await load("hair_neat.glb")).gltf.scene);
      expect(hair.skeleton.bones.map((bone) => bone.name).sort()).toEqual(
        body.skeleton.bones.map((bone) => bone.name).sort(),
      );
    });
  });
});
