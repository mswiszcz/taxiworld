import {
  BoxGeometry,
  Group,
  type InstancedMesh,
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

    describe("with wheels hidden", () => {
      it("packs both flags in one value", () => {
        const geometry = new BoxGeometry();
        const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
          braking: true,
        });
        layer.begin();
        layer.pushMatrix(identity, undefined, false, true);
        layer.pushMatrix(identity, undefined, true, true);
        layer.end();
        expect(brakeValues(geometry, 2)).toEqual([2, 3]);
      });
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

describe("InstanceLayer zones", () => {
  const identity = new Matrix4();
  const person = (seed: number) => ({
    skin: seed,
    hair: seed + 1,
    top: seed + 2,
    bottom: seed + 3,
  });

  function zoneValues(geometry: BoxGeometry, count: number): number[] {
    const attribute = geometry.getAttribute("zones") as InstancedBufferAttribute;
    return Array.from(attribute.array.slice(0, count * 4));
  }

  const rows = (seed: number) => ({
    a: seed,
    b: seed + 1,
    mix: 0.5,
    otherA: seed + 2,
    otherB: seed + 3,
    otherMix: 0.25,
    share: 0.75,
  });

  function motionValues(geometry: BoxGeometry, count: number): number[] {
    const attribute = geometry.getAttribute("motion") as InstancedBufferAttribute;
    return Array.from(attribute.array.slice(0, count * 4));
  }

  describe("with zones enabled", () => {
    it("stores the pose rows per instance", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        zoned: true,
      });
      layer.begin();
      layer.pushZoned(identity, person(10), rows(4));
      layer.pushZoned(identity, person(20), rows(7));
      layer.end();
      expect(motionValues(geometry, 2)).toEqual([4, 5, 0.5, 0.75, 7, 8, 0.5, 0.75]);
      const other = geometry.getAttribute("motionOther") as InstancedBufferAttribute;
      expect(Array.from(other.array.slice(0, 6))).toEqual([6, 7, 0.25, 9, 10, 0.25]);
    });

    it("keeps the pose rows when the layer grows", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        zoned: true,
        initialCapacity: 1,
      });
      layer.begin();
      for (let i = 0; i < 3; i++) layer.pushZoned(identity, person(i), rows(i));
      layer.end();
      expect(motionValues(geometry, 3)).toEqual([
        0, 1, 0.5, 0.75, 1, 2, 0.5, 0.75, 2, 3, 0.5, 0.75,
      ]);
    });

    it("stores four colours per instance", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        zoned: true,
      });
      layer.begin();
      layer.pushZoned(identity, person(10), rows(1));
      layer.pushZoned(identity, person(20), rows(2));
      layer.end();
      expect(zoneValues(geometry, 2)).toEqual([10, 11, 12, 13, 20, 21, 22, 23]);
    });

    it("keeps the colours when the layer grows", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial(), {
        zoned: true,
        initialCapacity: 1,
      });
      layer.begin();
      for (let i = 0; i < 3; i++) layer.pushZoned(identity, person(i * 10), rows(i));
      layer.end();
      expect(zoneValues(geometry, 3)).toEqual([0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23]);
      expect(layer.drawn).toBe(3);
    });
  });

  describe("without zones enabled", () => {
    it("adds no attribute", () => {
      const geometry = new BoxGeometry();
      const layer = new InstanceLayer(new Group(), geometry, new MeshBasicMaterial());
      layer.begin();
      layer.pushZoned(identity, person(1), rows(1));
      expect(geometry.getAttribute("zones")).toBeUndefined();
    });
  });

  describe("upload ranges", () => {
    it("skips GPU upload when zero instances are pushed and bounds updateRanges otherwise", () => {
      const parent = new Group();
      const layer = new InstanceLayer(parent, new BoxGeometry(), new MeshBasicMaterial(), {
        initialCapacity: 16,
      });
      const mesh = parent.children[0] as InstancedMesh;
      const before = mesh.instanceMatrix.version;
      layer.begin();
      layer.end();
      expect(mesh.instanceMatrix.version).toBe(before);

      layer.begin();
      layer.pushMatrix(identity);
      layer.pushMatrix(identity);
      layer.end();
      expect(mesh.instanceMatrix.version).toBe(before + 1);
      expect(mesh.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 32 }]);
    });
  });
});
