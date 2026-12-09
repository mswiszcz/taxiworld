import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Box3, Vector3, type Object3D, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { describe, expect, it } from "vitest";
import {
  bodyWears,
  PERSONA_BODIES,
  PERSONA_ITEM_IDS,
  PERSONA_ITEMS,
} from "../../shared/src/persona.ts";
import { checkModels, describeModel, type Budgets, type ModelReport } from "./budget.ts";

const MODELS = new URL("../../client/public/models/", import.meta.url);
const BUDGETS = JSON.parse(
  readFileSync(new URL("budgets.json", import.meta.url), "utf8"),
) as Budgets;

const EXPECTED_FILES: string[] = [
  ...PERSONA_BODIES.map((body) => `body_base_${body}.glb`),
  ...PERSONA_ITEM_IDS.flatMap((id) => {
    const slot = PERSONA_ITEMS[id].slot;
    return PERSONA_BODIES.filter((body) => bodyWears(body, slot)).map((body) =>
      body === "female" && slot !== "beard" ? `${id}_f.glb` : `${id}.glb`,
    );
  }),
];

async function load(file: string) {
  const bytes = readFileSync(fileURLToPath(new URL(file, MODELS)));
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

describe("pack persona catalogue", () => {
  it("exports all 202 GLBs matching PERSONA_ITEM_IDS and passes budgets.json", async () => {
    expect(EXPECTED_FILES).toHaveLength(202);
    const loaded = await Promise.all(
      EXPECTED_FILES.map(async (file) => ({ file, ...(await load(file)) })),
    );
    const reports: ModelReport[] = loaded.map((entry) => entry.report);
    const own = checkModels(reports, BUDGETS).filter((problem) =>
      reports.some((report) => problem.startsWith(report.file)),
    );
    expect(own).toEqual([]);

    for (const { file, gltf } of loaded) {
      const meshes = skinnedMeshes(gltf.scene);
      expect(meshes.length, file).toBeGreaterThan(0);
      const weighted = new Set<string>();
      for (const mesh of meshes) {
        expect(mesh.skeleton.bones, file).toHaveLength(18);
        expect(mesh.morphTargetInfluences?.length ?? 0, file).toBe(0);
        const si = mesh.geometry.getAttribute("skinIndex");
        const sw = mesh.geometry.getAttribute("skinWeight");
        const bones = mesh.skeleton.bones;
        for (let i = 0; i < si.count; i++) {
          for (let k = 0; k < 4; k++) {
            if (sw.getComponent(i, k) > 0) weighted.add(bones[si.getComponent(i, k)]!.name);
          }
        }
      }
      if (file.startsWith("bottom_")) {
        for (const armBone of [
          "upper_arm_l",
          "forearm_l",
          "hand_l",
          "upper_arm_r",
          "forearm_r",
          "hand_r",
        ]) {
          expect(weighted.has(armBone), `${file} should not weight ${armBone}`).toBe(false);
        }
      }
      if (file.startsWith("top_")) {
        expect(weighted.has("hand_l"), `${file} missing hand_l`).toBe(true);
        expect(weighted.has("hand_r"), `${file} missing hand_r`).toBe(true);
      }
      if (file.startsWith("top_") || file.startsWith("bottom_")) {
        const vertex = new Vector3();
        gltf.scene.updateMatrixWorld(true);
        for (const mesh of meshes) {
          mesh.skeleton.update();
          const pos = mesh.geometry.getAttribute("position");
          for (let i = 0; i < pos.count; i++) {
            mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
            if (vertex.y >= 0.86 && vertex.y <= 1.0 && Math.abs(vertex.z) < 0.25) {
              expect(vertex.x, `${file} rear waist protrusion`).toBeGreaterThanOrEqual(-0.16);
            }
          }
        }
      }
    }
  }, 30_000);

  it("stands bodies upright and shoes on the floor", async () => {
    for (const body of PERSONA_BODIES) {
      const { gltf } = await load(`body_base_${body}.glb`);
      const box = extent(gltf.scene);
      expect(box.min.y, body).toBeGreaterThan(1.3);
      expect(box.max.y, body).toBeGreaterThan(1.6);

      const suffix = body === "female" ? "_f" : "";
      const shoes = await load(`shoes_sneakers${suffix}.glb`);
      expect(extent(shoes.gltf.scene).min.y, `${body} shoes`).toBeCloseTo(0, 2);
    }
  });
});
