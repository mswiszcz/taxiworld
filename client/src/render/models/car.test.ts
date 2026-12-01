import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { CAB_GLASS, takeGlass } from "./car.ts";

function cab() {
  const root = new Group();
  const pane = new Mesh(new BoxGeometry(1, 1, 1), CAB_GLASS);
  pane.position.x = 2;
  const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: "paint" }));
  root.add(pane, body);
  return { root, pane, body };
}

describe("takeGlass", () => {
  it("lifts the panes out of the cab", () => {
    const { root, pane, body } = cab();
    takeGlass(root);
    expect(pane.parent).toBeNull();
    expect(body.parent).toBe(root);
  });

  it("keeps the panes where they sat", () => {
    const glass = takeGlass(cab().root)!;
    glass.computeBoundingBox();
    expect(glass.boundingBox!.min.x).toBeCloseTo(1.5);
  });

  it("leaves the shared pane geometry alone", () => {
    const { root, pane } = cab();
    takeGlass(root);
    pane.geometry.computeBoundingBox();
    expect(pane.geometry.boundingBox!.min.x).toBeCloseTo(-0.5);
  });

  describe("without glass", () => {
    it("returns nothing", () => {
      const { root, pane } = cab();
      pane.removeFromParent();
      expect(takeGlass(root)).toBeUndefined();
    });
  });
});
