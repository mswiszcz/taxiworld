import {
  BoxGeometry,
  Group,
  Matrix4,
  MeshBasicMaterial,
  type InstancedBufferAttribute,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { InstanceLayer } from "./instanceLayer.ts";

function brakeValues(geometry: BoxGeometry, count: number): number[] {
  const attribute = geometry.getAttribute("brake") as InstancedBufferAttribute;
  return Array.from(attribute.array.slice(0, count));
}

describe("InstanceLayer braking", () => {
  const identity = new Matrix4();

  describe("with braking enabled", () => {
    it("stores one flag per instance", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        braking: true,
      });
      layer.begin();
      layer.pushMatrix(identity, undefined, true);
      layer.pushMatrix(identity);
      layer.end();
      expect(brakeValues(geometry, 2)).toEqual([1, 0]);
    });

    it("keeps the flags when the layer grows", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        braking: true,
        initialCapacity: 2,
      });
      layer.begin();
      for (let i = 0; i < 5; i++) layer.pushMatrix(identity, undefined, i % 2 === 0);
      layer.end();
      expect(brakeValues(geometry, 5)).toEqual([1, 0, 1, 0, 1]);
    });

    it("frees the old buffers when it grows", () => {
      const geometry = new BoxGeometry();
      const freed = vi.fn();
      geometry.addEventListener("dispose", freed);
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        braking: true,
        initialCapacity: 2,
      });
      layer.begin();
      for (let i = 0; i < 3; i++) layer.pushMatrix(identity);
      layer.end();
      expect(freed).toHaveBeenCalledTimes(1);
    });
  });

  describe("without braking enabled", () => {
    it("adds no attribute", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial());
      layer.begin();
      layer.pushMatrix(identity, undefined, true);
      expect(geometry.getAttribute("brake")).toBeUndefined();
    });
  });
});
