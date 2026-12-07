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
import { FACE_PRESETS, PERSONA_PIECE_IDS, pieceModel } from "../../shared/src/persona.ts";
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
  scene.updateMatrixWorld(true);
  for (const mesh of skinnedMeshes(scene)) {
    mesh.skeleton.update();
    mesh.computeBoundingBox();
    box.union(mesh.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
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

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

function moves(mesh: SkinnedMesh, key: string): boolean {
  const delta = mesh.geometry.morphAttributes.position![mesh.morphTargetDictionary![key]!]!;
  return Array.from(delta.array as Float32Array).some((value) => Math.abs(value) > 1e-6);
}

describe("intake queue", () => {
  it("lists every persona piece's model", () => {
    const listed = execFileSync(
      "python3",
      [
        "-c",
        "import json, intake_core as c; print(json.dumps([n for k in c.PIECE_KINDS for n in c.QUEUE[k]]))",
      ],
      { cwd: fileURLToPath(new URL(".", import.meta.url)), encoding: "utf8" },
    );
    expect([...(JSON.parse(listed) as string[])].sort()).toEqual(
      [...new Set(PERSONA_PIECE_IDS.map(pieceModel))].sort(),
    );
  });
});

describe("intake output", () => {
  it("passes the art:check rules for its family", async () => {
    const reports: ModelReport[] = [
      (await load("body_base_male.glb")).report,
      (await load("body_base_female.glb")).report,
      (await load("hair_neat.glb")).report,
      (await load("hair_neat_f.glb")).report,
      (await load("top_jacket.glb")).report,
      (await load("top_two_colour.glb")).report,
      (await load("ped_casual_man.glb")).report,
      (await load("ped_casual_man_far.glb")).report,
      (await load("ped_casual_woman.glb")).report,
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
      const top = skinned((await load("top_jacket.glb")).gltf.scene);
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

    it("in one colour, has only its kind material", async () => {
      const { report } = await load("hair_neat.glb");
      expect(report.materials).toEqual(["hair"]);
    });

    it("names the colour its tinted zone was", async () => {
      const { gltf } = await load("hair_neat.glb");
      expect(gltf.asset.extras?.zones).toEqual({ hair: expect.stringMatching(/^#[0-9a-f]{6}$/) });
    });

    it("with the female refit, keeps the zone colour", async () => {
      const male = (await load("hair_neat.glb")).gltf.asset.extras;
      const female = (await load("hair_neat_f.glb")).gltf.asset.extras;
      expect(female).toEqual({ fit: "auto", zones: male?.zones });
    });

    describe("with two colours", () => {
      it("keeps the smaller colour as detail", async () => {
        const { report } = await load("top_two_colour.glb");
        expect([...report.materials].sort()).toEqual(["detail", "top"]);
      });

      it("has at most two primitives", async () => {
        const { gltf } = await load("top_two_colour.glb");
        expect(skinnedMeshes(gltf.scene).length).toBeLessThanOrEqual(2);
      });

      it("names the bigger colour, an orange", async () => {
        const { gltf } = await load("top_two_colour.glb");
        const zones = gltf.asset.extras?.zones as Record<string, string>;
        expect(Object.keys(zones)).toEqual(["top"]);
        const [r, g, b] = [1, 3, 5].map((at) => parseInt(zones.top!.slice(at, at + 2), 16));
        expect(r).toBeGreaterThan(g!);
        expect(g).toBeGreaterThan(b!);
      });

      it("tints mostly the bigger colour", async () => {
        const { gltf } = await load("top_two_colour.glb");
        const tris = (kind: string) =>
          skinnedMeshes(gltf.scene)
            .filter((mesh) => (mesh.material as Material).name === kind)
            .reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0);
        expect(tris("top")).toBeGreaterThan(tris("detail"));
        expect(tris("detail")).toBeGreaterThan(0);
      });
    });

    it("shares the body's skeleton names", async () => {
      const body = skinned((await load("body_base_male.glb")).gltf.scene);
      const hair = skinned((await load("hair_neat.glb")).gltf.scene);
      expect(hair.skeleton.bones.map((bone) => bone.name).sort()).toEqual(
        body.skeleton.bones.map((bone) => bone.name).sort(),
      );
    });
  });

  describe("for a crowd figure", () => {
    it("is a figure on the body's 18 bones", async () => {
      const { gltf, report } = await load("ped_casual_man.glb");
      const body = skinned((await load("body_base_male.glb")).gltf.scene);
      expect(report.roots[0]!.nodes).toContain("figure");
      expect(skinned(gltf.scene).skeleton.bones.map((bone) => bone.name)).toEqual(
        body.skeleton.bones.map((bone) => bone.name),
      );
    });

    it("stays within 600 tris", async () => {
      const { report } = await load("ped_casual_man.glb");
      expect(report.roots[0]!.tris).toBeLessThanOrEqual(600);
      expect(report.roots[0]!.tris).toBeGreaterThan(200);
    });

    it("has one material per zone", async () => {
      const { report } = await load("ped_casual_man.glb");
      expect([...report.materials].sort()).toEqual(["bottom", "detail", "hair", "skin", "top"]);
    });

    it("has no shape keys", async () => {
      const { gltf } = await load("ped_casual_man.glb");
      for (const mesh of skinnedMeshes(gltf.scene)) {
        expect(mesh.morphTargetDictionary).toBeUndefined();
      }
    });

    it("names the colour its zones were", async () => {
      for (const file of ["ped_casual_man.glb", "ped_casual_man_far.glb"]) {
        const zones = (await load(file)).gltf.asset.extras.zones as Record<string, string>;
        const [topRed, topGreen, topBlue] = channels(zones.top!);
        expect(topRed, file).toBeGreaterThan(topGreen);
        expect(topGreen, file).toBeGreaterThan(topBlue);
        const [bottomRed, bottomGreen, bottomBlue] = channels(zones.bottom!);
        expect(bottomBlue, file).toBeGreaterThan(Math.max(bottomRed, bottomGreen));
      }
    });

    it("with the far figure, stays within 200 tris", async () => {
      const { report } = await load("ped_casual_man_far.glb");
      expect(report.roots[0]!.tris).toBeLessThanOrEqual(200);
    });

    it("with the far figure, shares the bone names", async () => {
      const near = skinned((await load("ped_casual_man.glb")).gltf.scene);
      const far = skinned((await load("ped_casual_man_far.glb")).gltf.scene);
      expect(far.skeleton.bones.map((bone) => bone.name)).toEqual(
        near.skeleton.bones.map((bone) => bone.name),
      );
    });

    it("with a skirt, weights every vertex", async () => {
      const { gltf } = await load("ped_casual_woman.glb");
      const meshes = skinnedMeshes(gltf.scene);
      expect(meshes.length).toBeGreaterThan(0);
      for (const mesh of meshes) {
        const weights = mesh.geometry.getAttribute("skinWeight");
        for (let i = 0; i < weights.count; i++) {
          expect(weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i)).toBeCloseTo(
            1,
            2,
          );
        }
      }
    });
  });
});
