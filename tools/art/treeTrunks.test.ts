import { BoxGeometry, Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { axisSpans, checkBark, checkTrunk } from "./treeTrunks.ts";

function box(height: number, bottom: number, width = 1): Mesh {
  const mesh = new Mesh(new BoxGeometry(width, height, width), new MeshBasicMaterial());
  mesh.position.y = bottom + height / 2;
  mesh.updateMatrixWorld(true);
  return mesh;
}

describe("axisSpans", () => {
  it("lists the solid stretches along the axis", () => {
    expect(axisSpans([box(2, 0), box(1, 3)], 0.03, 0.02)).toEqual([
      [0, 2],
      [3, 4],
    ]);
  });

  it("merges overlapping parts into one stretch", () => {
    expect(axisSpans([box(3, 0, 0.3), box(2, 2, 2)], 0.03, 0.02)).toEqual([[0, 4]]);
  });

  it("leaves a mesh's material as it was", () => {
    const [trunk] = [box(2, 0)];
    axisSpans([trunk!], 0.03, 0.02);
    expect((trunk!.material as MeshBasicMaterial).side).toBe(0);
  });
});

describe("checkTrunk", () => {
  it("passes a trunk that runs into the crown", () => {
    expect(checkTrunk("tree_x", [[0, 4]])).toEqual([]);
  });

  it("fails a crown that starts above the trunk top", () => {
    expect(
      checkTrunk("tree_x", [
        [0, 2.4],
        [2.74, 5],
      ]),
    ).toEqual([
      "tree_x.glb: the crown starts 0.34 m above the trunk top, so it floats on the axis",
    ]);
  });

  it("passes a bare trunk", () => {
    expect(checkTrunk("tree_x", [[0, 2]])).toEqual([]);
  });
});

describe("checkBark", () => {
  const heights = [0, 0.2, 3, 6, 6.9, 7];

  it("passes a bark foot and a tinted crown top", () => {
    expect(checkBark("tree_x", { heights, tint: [0, 0, 0, 1, 1, 1] })).toEqual([]);
  });

  it("fails a model with no mask", () => {
    expect(checkBark("tree_x", { heights, tint: undefined })).toEqual([
      "tree_x.glb: lacks the _tint attribute that keeps its trunk bark-coloured",
    ]);
  });

  it("fails a trunk foot that takes the tint", () => {
    expect(checkBark("tree_x", { heights, tint: [1, 0, 0, 1, 1, 1] })).toEqual([
      "tree_x.glb: a trunk vertex at the foot takes the instance tint",
    ]);
  });

  it("fails a crown top that ignores the tint", () => {
    expect(checkBark("tree_x", { heights, tint: [0, 0, 0, 0, 0, 0] })).toEqual([
      "tree_x.glb: a crown vertex near the top ignores the instance tint",
    ]);
  });
});
