import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Box3, type BufferAttribute, type Object3D, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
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

describe("intake output", () => {
  it("passes the art:check rules for its family", async () => {
    const reports: ModelReport[] = [
      (await load("body_base_male.glb")).report,
      (await load("hair_neat.glb")).report,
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

    it("shares the body's skeleton names", async () => {
      const body = skinned((await load("body_base_male.glb")).gltf.scene);
      const hair = skinned((await load("hair_neat.glb")).gltf.scene);
      expect(hair.skeleton.bones.map((bone) => bone.name).sort()).toEqual(
        body.skeleton.bones.map((bone) => bone.name).sort(),
      );
    });
  });
});
