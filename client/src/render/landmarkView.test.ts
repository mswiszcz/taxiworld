import { describe, expect, it } from "vitest";
import { BoxGeometry, Mesh } from "three";
import { solidBoxes } from "./landmarkView.ts";

function block(): Mesh {
  const mesh = new Mesh(new BoxGeometry(2, 4, 2));
  mesh.position.set(1, 2, 2);
  return mesh;
}

describe("solidBoxes", () => {
  const models = new Map([
    ["front", block()],
    ["london_eye", block()],
  ]);
  const boxes = solidBoxes(models, ["front", "london_eye", "missing"]);

  it("maps the model to ground axes", () => {
    expect(boxes.get("front")).toEqual({ min: [0, -3], max: [2, -1] });
  });

  it("skips the open-frame eye", () => {
    expect([...boxes.keys()]).toEqual(["front"]);
  });
});
