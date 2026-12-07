import { describe, expect, it } from "vitest";
import { checkBark, checkCrownSupport, checkTrunkFoot } from "./treeTrunks.ts";

describe("checkCrownSupport", () => {
  it("passes bark that reaches into the crown", () => {
    const vertices = { heights: [0, 3.2, 3, 5], tint: [0, 0, 1, 1] };
    expect(checkCrownSupport("tree_x", vertices)).toEqual([]);
  });

  it("passes forks that end inside the crown", () => {
    const vertices = { heights: [0, 2, 4.1, 4.1, 4, 6], tint: [0, 0, 0, 0, 1, 1] };
    expect(checkCrownSupport("tree_x", vertices)).toEqual([]);
  });

  it("fails a crown above the highest bark", () => {
    const vertices = { heights: [0, 2.4, 2.74, 5], tint: [0, 0, 1, 1] };
    expect(checkCrownSupport("tree_x", vertices)).toEqual([
      "tree_x.glb: the crown starts 0.34 m above the highest bark, so it floats",
    ]);
  });

  it("passes a bare trunk", () => {
    expect(checkCrownSupport("tree_x", { heights: [0, 2], tint: [0, 0] })).toEqual([]);
  });

  it("leaves a model with no mask to checkBark", () => {
    expect(checkCrownSupport("tree_x", { heights: [0, 2], tint: undefined })).toEqual([]);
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

describe("checkTrunkFoot", () => {
  it("passes a foot sunk below the ground", () => {
    const vertices = { heights: [-0.3, 0, 3, 5], tint: [0, 0, 1, 1] };
    expect(checkTrunkFoot("tree_x", vertices)).toEqual([]);
  });

  it("passes a foot sunk to the limit", () => {
    const vertices = { heights: [-0.05, 3, 5], tint: [0, 0, 1] };
    expect(checkTrunkFoot("tree_x", vertices)).toEqual([]);
  });

  it("fails a foot resting on the ground", () => {
    const vertices = { heights: [0, 3, 5], tint: [0, 0, 1] };
    expect(checkTrunkFoot("tree_x", vertices)).toEqual([
      "tree_x.glb: the trunk foot ends 0.00 m from the ground, so the tree floats",
    ]);
  });

  it("ignores crown vertices below the foot", () => {
    const vertices = { heights: [-1, 0.2, 3], tint: [1, 0, 0] };
    expect(checkTrunkFoot("tree_x", vertices)).toEqual([
      "tree_x.glb: the trunk foot ends 0.20 m from the ground, so the tree floats",
    ]);
  });

  it("leaves a model with no mask to checkBark", () => {
    expect(checkTrunkFoot("tree_x", { heights: [0, 2], tint: undefined })).toEqual([]);
  });
});
