import {
  Box3,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { FIGURE_SCALE } from "./crowd.ts";
import { layoutClips } from "./crowdMotion.ts";
import { placardGeometries, type EventFigure } from "./eventDressing.ts";
import { ANIMATE_RADIUS, EventCrowd, placardWorldMatrix } from "./eventCrowd.ts";
import { dressedPerson } from "./models/people.ts";

const TEST_TABLE = layoutClips([
  { name: "cheer_a", frames: 29, seconds: 2.9 },
  { name: "cheer_b", frames: 14, seconds: 1.17 },
  { name: "hail", frames: 25, seconds: 3.17 },
  { name: "chat_a", frames: 62, seconds: 10.25 },
  { name: "chat_b", frames: 31, seconds: 5.15 },
  { name: "chat_c", frames: 24, seconds: 3.93 },
]);

function makeFigure(
  x: number,
  z: number,
  look: number,
  placard: number | undefined,
  variant = 0,
): EventFigure {
  return {
    variant,
    look,
    placard,
    at: new Matrix4().compose(
      new Vector3(x, 0, z),
      new Quaternion(),
      new Vector3().setScalar(FIGURE_SCALE),
    ),
  };
}

function crowdMeshes(root: Group): InstancedMesh[] {
  const meshes: InstancedMesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof InstancedMesh) meshes.push(obj);
  });
  return meshes;
}

describe("placardWorldMatrix", () => {
  it("keeps the placard raised above head height and the stick clear of the ground across a loop", () => {
    const { stick, board } = placardGeometries();
    stick.computeBoundingBox();
    board.computeBoundingBox();
    const base = new Matrix4().makeScale(FIGURE_SCALE, FIGURE_SCALE, FIGURE_SCALE);
    const mat = new Matrix4();
    const stickBox = new Box3();
    const boardBox = new Box3();
    for (let step = 0; step <= 16; step++) {
      const phase = step / 16;
      placardWorldMatrix(base, phase, mat);
      stickBox.copy(stick.boundingBox!).applyMatrix4(mat);
      boardBox.copy(board.boundingBox!).applyMatrix4(mat);
      expect(stickBox.min.y).toBeGreaterThan(0.5);
      expect(boardBox.max.y).toBeCloseTo(2.575 * FIGURE_SCALE, 0);
    }
    stick.dispose();
    board.dispose();
  });

  it("wraps seamlessly from phase 0 to phase 1", () => {
    const base = new Matrix4().makeTranslation(10, 0, -5);
    const a = placardWorldMatrix(base, 0, new Matrix4());
    const b = placardWorldMatrix(base, 1, new Matrix4());
    for (let i = 0; i < 16; i++) {
      expect(b.elements[i]).toBeCloseTo(a.elements[i]!, 5);
    }
  });
});

describe("EventCrowd", () => {
  const figures: EventFigure[] = [
    makeFigure(10, -20, 3, 0, 0),
    makeFigure(12, -21, 7, undefined, 0),
    makeFigure(14, -22, 11, 2, 1),
  ];
  // 5 modular body/outfit layers (2 variants) + distinct 3D expression overlays + 2 placard meshes
  const expectedMeshes = 5 + new Set(figures.map((f) => dressedPerson(f.look).face)).size + 2;

  it("populates named figure and placard InstancedMeshes immediately on construction", () => {
    const root = new Group();
    const material = new MeshStandardMaterial({ vertexColors: true });
    const crowd = new EventCrowd(root, figures, material, true, "event-dressing", TEST_TABLE);
    const meshes = crowdMeshes(root);
    expect(meshes).toHaveLength(expectedMeshes);
    for (const mesh of meshes) {
      expect(mesh.name).toBe("event-dressing");
      expect(mesh.count).toBeGreaterThan(0);
    }
    crowd.dispose();
    material.dispose();
  });

  it("advances figure motion and placard transforms when the camera is near", () => {
    const root = new Group();
    const material = new MeshStandardMaterial({ vertexColors: true });
    const crowd = new EventCrowd(root, figures, material, false, "event-dressing", TEST_TABLE);
    const meshes = crowdMeshes(root);
    const figureMesh = meshes.find((m) => m.geometry.getAttribute("motion"))!;
    const placardMesh = meshes.find((m) => !m.geometry.getAttribute("motion"))!;

    const motionBefore = Array.from(figureMesh.geometry.getAttribute("motion").array);
    const matrixBefore = Array.from(placardMesh.instanceMatrix.array);

    crowd.animate(1.25, new Vector3(12, 5, -20));

    const motionAfter = Array.from(figureMesh.geometry.getAttribute("motion").array);
    const matrixAfter = Array.from(placardMesh.instanceMatrix.array);
    expect(motionAfter).not.toEqual(motionBefore);
    expect(matrixAfter).not.toEqual(matrixBefore);

    crowd.dispose();
    material.dispose();
  });

  it("skips updates when far from all protest sites and catches up once near", () => {
    const root = new Group();
    const material = new MeshStandardMaterial({ vertexColors: true });
    const crowd = new EventCrowd(root, figures, material, false, "event-dressing", TEST_TABLE);
    const meshes = crowdMeshes(root);
    const figureMesh = meshes.find((m) => m.geometry.getAttribute("motion"))!;
    const motionStart = Array.from(figureMesh.geometry.getAttribute("motion").array);

    // Camera well outside ANIMATE_RADIUS
    crowd.animate(1.5, new Vector3(12 + ANIMATE_RADIUS + 100, 5, -20));
    expect(Array.from(figureMesh.geometry.getAttribute("motion").array)).toEqual(motionStart);

    // Camera moves within range at the same timestamp -> must update immediately
    crowd.animate(1.5, new Vector3(12, 5, -20));
    expect(Array.from(figureMesh.geometry.getAttribute("motion").array)).not.toEqual(motionStart);

    crowd.dispose();
    material.dispose();
  });

  it("removes all created meshes from parent on dispose", () => {
    const root = new Group();
    const material = new MeshStandardMaterial({ vertexColors: true });
    const crowd = new EventCrowd(root, figures, material, false, "event-dressing", TEST_TABLE);
    expect(crowdMeshes(root).length).toBe(expectedMeshes);
    crowd.dispose();
    expect(crowdMeshes(root)).toHaveLength(0);
    material.dispose();
  });
});
