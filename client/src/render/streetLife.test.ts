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
import { signalAspect, type SignalAspect, type SignalPlan } from "./signals.ts";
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
  ["traffic_light", { solid: geometry(21), glow: undefined }],
  ["signal_red", { solid: undefined, glow: geometry(3) }],
  ["signal_amber", { solid: undefined, glow: geometry(4) }],
  ["signal_green", { solid: undefined, glow: geometry(5) }],
]);
const LAMP_VERTICES: Record<SignalAspect, number> = { red: 3, amber: 4, green: 5 };

const tree: ScatterItem = { kind: "tree_round", position: [0, 0], heading: 0 };
const lamp: ScatterItem = { kind: "lamp_post", position: [3, 0], heading: 0 };

function build(items: readonly ScatterItem[], lodDistance = 80, radius = 300) {
  const life = new StreetLife(items, models, new Texture(), () => 0, {
    radius,
    shadows: false,
    lodDistance,
  });
  const solid = life.root.children[0] as BatchedMesh;
  const glow = life.root.children[1] as BatchedMesh;
  const vertices = (id: number) => solid.getGeometryRangeAt(solid.getGeometryIdAt(id)).vertexCount;
  const glowVertices = (id: number) =>
    glow.getGeometryRangeAt(glow.getGeometryIdAt(id)).vertexCount;
  return { life, solid, glow, vertices, glowVertices };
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

  describe("with the camera hovering at the LOD distance", () => {
    it("keeps a full model while it is just past the distance", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(20));
      life.update(eye(83));
      expect(vertices(0)).toBe(NEAR);
    });

    it("swaps a full model once it is well past the distance", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(20));
      life.update(eye(95));
      expect(vertices(0)).toBe(FAR);
    });

    it("keeps a far model while it is just past the distance and swaps back inside it", () => {
      const { life, vertices } = build([tree]);
      life.update(eye(120));
      life.update(eye(83));
      expect(vertices(0)).toBe(FAR);
      life.update(eye(70));
      expect(vertices(0)).toBe(NEAR);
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

  describe("with a smashed tree regrowing", () => {
    it("grows about its base and ends at its own size", () => {
      const { life, solid } = build([{ ...tree, position: [40, 15] }]);
      const own = solid.getMatrixAt(0, new Matrix4());
      life.setBroken(0, true);
      life.setGrowth(0, 0.5);
      const half = solid.getMatrixAt(0, new Matrix4());
      expect(new Vector3().setFromMatrixPosition(half).toArray()).toEqual(
        new Vector3().setFromMatrixPosition(own).toArray(),
      );
      expect(new Vector3().setFromMatrixScale(half).x).toBeCloseTo(
        new Vector3().setFromMatrixScale(own).x / 2,
      );
      life.setGrowth(0, 1);
      life.setBroken(0, false);
      expect(solid.getMatrixAt(0, new Matrix4()).toArray()).toEqual(own.toArray());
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

  describe("with a lamp post that is smashed", () => {
    it("takes its glow down with it and brings it back when restored", () => {
      const { life, glow } = build([lamp]);
      life.update(eye(20));
      life.setBroken(0, true);
      expect(glow.getVisibleAt(0)).toBe(false);
      life.setBroken(0, false);
      expect(glow.getVisibleAt(0)).toBe(true);
    });
  });

  describe("with a traffic light", () => {
    const plan: SignalPlan = { offset: 4, group: 0 };
    const light: ScatterItem = {
      kind: "traffic_light",
      position: [0, 0],
      heading: 0,
      signal: plan,
    };
    const lampVertices = (time: number) => LAMP_VERTICES[signalAspect(time, plan)];

    it("lights the lamp of the aspect it starts on", () => {
      const { glow, glowVertices } = build([light]);
      expect(glow.instanceCount).toBe(1);
      expect(glowVertices(0)).toBe(lampVertices(0));
    });

    it("changes lamp as time passes", () => {
      const { life, glowVertices } = build([light]);
      const seen = new Set<number>();
      for (let time = 0; time < 40; time += 1) {
        life.cycleSignals(time);
        expect(glowVertices(0)).toBe(lampVertices(time));
        seen.add(glowVertices(0));
      }
      expect(seen).toEqual(new Set([3, 4, 5]));
    });

    it("shows the other lamp on the crossing street's light", () => {
      const across: ScatterItem = { ...light, signal: { ...plan, group: 1 } };
      const { life, glowVertices } = build([light, across]);
      life.cycleSignals(2);
      expect(glowVertices(0)).not.toBe(glowVertices(1));
    });

    it("hides its lamp while smashed", () => {
      const { life, glow } = build([light]);
      life.update(eye(20));
      life.setBroken(0, true);
      expect(glow.getVisibleAt(0)).toBe(false);
    });

    it("keeps the pole when the lamp models are missing", () => {
      const bare = new Map(models);
      for (const name of ["signal_red", "signal_amber", "signal_green"]) bare.delete(name);
      const life = new StreetLife([light], bare, new Texture(), () => 0, {
        radius: 300,
        shadows: false,
        lodDistance: 80,
      });
      expect(() => life.cycleSignals(5)).not.toThrow();
      expect(life.items).toHaveLength(1);
    });
  });

  describe("without any traffic lights", () => {
    it("has nothing to cycle", () => {
      const { life, glow } = build([lamp]);
      life.cycleSignals(12);
      expect(glow.instanceCount).toBe(1);
    });
  });

  describe("opaque batch sorting", () => {
    it("disables per-instance CPU sorting on solid and glow batches", () => {
      const { solid, glow } = build([tree, lamp]);
      expect(solid.sortObjects).toBe(false);
      expect(glow.sortObjects).toBe(false);
    });
  });
});
