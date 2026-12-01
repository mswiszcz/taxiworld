import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { setInstanceMatrix } from "./cityView.ts";

describe("setInstanceMatrix", () => {
  describe("when one prop slot changes", () => {
    it("uploads only that instance", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      setInstanceMatrix(mesh, 3, new Matrix4().makeScale(0, 0, 0));
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 48, count: 16 }]);
      expect(mesh.instanceMatrix.version).toBe(1);
    });
  });
});
