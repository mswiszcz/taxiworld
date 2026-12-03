import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { bakeModel } from "./modelBake.ts";

function texturedProp(): Group {
  const root = new Group();
  root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const lamp = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ emissive: "#ffffff" }));
  lamp.position.set(0, 2, 0);
  root.add(lamp);
  return root;
}

describe("bakeModel", () => {
  describe("with an atlas-mapped model", () => {
    it("keeps the uvs of solid faces", () => {
      const { solid } = bakeModel(texturedProp());
      expect(solid?.getAttribute("uv").count).toBe(36);
    });

    it("keeps the uvs of glowing faces", () => {
      const { glow } = bakeModel(texturedProp());
      expect(glow?.getAttribute("uv").count).toBe(36);
    });
  });

  describe("without uvs", () => {
    it("still bakes vertex colours", () => {
      const geometry = new BoxGeometry();
      geometry.deleteAttribute("uv");
      const root = new Mesh(geometry, new MeshStandardMaterial({ color: "#ff0000" }));
      const { solid } = bakeModel(root);
      expect(solid?.getAttribute("uv")).toBeUndefined();
      expect(solid?.getAttribute("color").getX(0)).toBe(1);
    });
  });
});
