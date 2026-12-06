import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  Texture,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import type { BakedModel } from "./modelBake.ts";
import type { ScatterItem } from "./scatter.ts";
import { StreetLife } from "./streetLife.ts";

function geometry(vertices: number): BufferGeometry {
  const result = new BufferGeometry();
  const count = vertices * 3;
  result.setAttribute("position", new BufferAttribute(new Float32Array(count), 3));
  result.setAttribute("normal", new BufferAttribute(new Float32Array(count), 3));
  result.setAttribute("color", new BufferAttribute(new Float32Array(count), 3));
  result.setAttribute("uv", new BufferAttribute(new Float32Array(vertices * 2), 2));
  result.setAttribute("ao", new BufferAttribute(new Float32Array(vertices), 1));
  return result;
}

const NEAR = 30;
const FAR = 9;
const models = new Map<string, BakedModel>([
  ["tree_round", { solid: geometry(NEAR), glow: undefined }],
  ["tree_round_far", { solid: geometry(FAR), glow: undefined }],
  ["lamp_post", { solid: geometry(12), glow: geometry(6) }],
]);

const tree: ScatterItem = { kind: "tree_round", position: [0, 0], heading: 0 };
const lamp: ScatterItem = { kind: "lamp_post", position: [3, 0], heading: 0 };

function build(items: readonly ScatterItem[], lodDistance = 80, radius = 300) {
  const life = new StreetLife(items, models, new Texture(), () => 0, {
    radius,
    shadows: false,
    lodDistance,
  });
  const solid = life.root.children[0] as BatchedMesh;
  const vertices = (id: number) => solid.getGeometryRangeAt(solid.getGeometryIdAt(id)).vertexCount;
  return { life, solid, vertices };
}

const eye = (distance: number) => new Vector3(0, 0, -distance);

describe("StreetLife", () => {
  describe("with a tree seen up close", () => {
    it("draws the full model", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(20));
      expect(vertices(0)).toBe(NEAR);
    });
  });

  describe("with a tree beyond the LOD distance", () => {
    it("draws the far model", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(120));
      expect(vertices(0)).toBe(FAR);
    });

    it("returns to the full model when the camera comes back", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(120));
      life.update(eye(20));
      expect(vertices(0)).toBe(NEAR);
    });

    it("keeps the instance transform", () => {
      const { life, solid } = build([{ ...tree, position: [40, 15] }]);
      const before = solid.getMatrixAt(0, new Matrix4()).toArray();
      life.update(new Vector3(40, 0, 200));
      expect(solid.getMatrixAt(0, new Matrix4()).toArray()).toEqual(before);
    });
  });

  describe("with a smaller LOD distance", () => {
    it("switches sooner", () => {
      const { life, vertices } = build([tree], 30);
      life.update(eye(45));
      expect(vertices(0)).toBe(FAR);
    });
  });

  describe("with a prop that has no far model", () => {
    it("keeps drawing the full model", () => {
      const { life, vertices } = build([tree, lamp]);
      life.update(eye(200));
      expect(vertices(1)).toBe(12);
    });
  });

  describe("with a broken tree", () => {
    it("stays hidden at either distance and shows again once restored", () => {
      const { life, solid, vertices } = build([tree]);
      life.update(eye(20));
      life.setBroken(0, true);
      expect(solid.getVisibleAt(0)).toBe(false);
      life.update(eye(120));
      expect(solid.getVisibleAt(0)).toBe(false);
      life.setBroken(0, false);
      expect(solid.getVisibleAt(0)).toBe(true);
      expect(vertices(0)).toBe(FAR);
    });
  });

  describe("with a tree beyond the scatter radius", () => {
    it("is hidden", () => {
      const { life, solid } = build([tree], 80, 100);
      life.update(eye(150));
      expect(solid.getVisibleAt(0)).toBe(false);
    });
  });

  describe("with trees and a lamp", () => {
    it("tints each tree and leaves the lamp white", () => {
      const { solid } = build([tree, { ...tree, position: [50, 20] }, lamp]);
      const colors = [0, 1, 2].map((id) => solid.getColorAt(id, new Color()));
      expect(colors[0]!.equals(colors[1]!)).toBe(false);
      expect(colors[2]!.getHex()).toBe(0xffffff);
    });

    it("sizes the trees differently", () => {
      const { solid } = build([tree, { ...tree, position: [50, 20] }]);
      const scale = (id: number) =>
        new Vector3().setFromMatrixScale(solid.getMatrixAt(id, new Matrix4()));
      expect(scale(0).x).not.toBeCloseTo(scale(1).x, 3);
    });
  });
});
