import { describe, expect, it } from "vitest";
import { SkidMarks } from "./skidMarks.ts";

describe("SkidMarks.clear", () => {
  it("wipes every laid mark", () => {
    const skids = new SkidMarks(4);
    skids.mark(0, 0, 0, 0);
    skids.mark(0, 2, 0, 0);
    skids.clear();
    const position = skids.mesh.geometry.getAttribute("position").array;
    expect([...position].every((value) => value === 0)).toBe(true);
  });

  it("starts a fresh track after", () => {
    const skids = new SkidMarks(4);
    skids.mark(0, 0, 0, 0);
    skids.clear();
    skids.mark(0, 2, 0, 0);
    const position = skids.mesh.geometry.getAttribute("position").array;
    expect([...position].every((value) => value === 0)).toBe(true);
  });
});
