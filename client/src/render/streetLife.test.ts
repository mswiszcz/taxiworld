import {
  BatchedMesh,
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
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

const BENCH_FEET: readonly [number, number, number][] = [
  [-0.45, 0, -1.26],
  [0.45, 0, -1.26],
  [-0.45, 0, 1.26],
  [0.45, 0, 1.26],
  [-0.4, 1.3, 2.4],
  [0.4, 1.3, -2.4],
];

function benchGeometry(): BufferGeometry {
  const result = geometry(BENCH_FEET.length);
  BENCH_FEET.forEach(([x, y, z], i) => result.getAttribute("position").setXYZ(i, x, y, z));
  return result;
}

const NEAR = 30;
const FAR = 9;
const models = new Map<string, BakedModel>([
  ["tree_round", { solid: geometry(NEAR), glow: undefined }],
  ["tree_round_far", { solid: geometry(FAR), glow: undefined }],
  ["lamp_post", { solid: geometry(12), glow: geometry(6) }],
  ["traffic_light", { solid: geometry(21), glow: undefined }],
  ["grass_clump", { solid: geometry(6), glow: undefined }],
  ["bench", { solid: benchGeometry(), glow: undefined }],
  ["signal_red", { solid: undefined, glow: geometry(3) }],
  ["signal_amber", { solid: undefined, glow: geometry(4) }],
  ["signal_green", { solid: undefined, glow: geometry(5) }],
]);
const LAMP_VERTICES: Record<SignalAspect, number> = { red: 3, amber: 4, green: 5 };

const tree: ScatterItem = { kind: "tree_round", position: [0, 0], heading: 0 };
const lamp: ScatterItem = { kind: "lamp_post", position: [3, 0], heading: 0 };

const atlases = { props: new Texture(), pack: new Texture() };

function batch(life: StreetLife, atlas: Texture, lit: boolean): BatchedMesh {
  return life.root.children.find((child) => {
    const material = (child as BatchedMesh).material as MeshStandardMaterial | MeshBasicMaterial;
    return material.map === atlas && material instanceof MeshBasicMaterial === lit;
  }) as BatchedMesh;
}

function drawn(mesh: BatchedMesh, id: number): number {
  return mesh.getGeometryRangeAt(mesh.getGeometryIdAt(id)).vertexCount;
}

function build(
  items: readonly ScatterItem[],
  lodDistance = 80,
  radius = 300,
  groundAt: (x: number, y: number) => number = () => 0,
) {
  const life = new StreetLife(items, models, atlases, groundAt, {
    radius,
    shadows: false,
    lodDistance,
  });
  const solid = batch(life, atlases.pack, false);
  const glow = batch(life, atlases.pack, true);
  const props = batch(life, atlases.props, false);
  const signals = batch(life, atlases.props, true);
  const vertices = (id: number) => drawn(solid, id);
  const glowVertices = (id: number) => drawn(signals, id);
  return { life, solid, glow, props, signals, vertices, glowVertices };
}

const eye = (distance: number) => new Vector3(0, 0, -distance);

describe("StreetLife", () => {
  describe("with benches on a slope", () => {
    const slope = (x: number, y: number) => 0.08 * x + 0.12 * y;
    const benches: ScatterItem[] = [0, 0.7, Math.PI / 2, 2.5, Math.PI].map((heading, k) => ({
      kind: "bench",
      position: [k * 10, 5],
      heading,
    }));
    const { solid } = build(benches, 80, 300, slope);
    const feet = (id: number) => {
      const matrix = solid.getMatrixAt(id, new Matrix4());
      return BENCH_FEET.slice(0, 4).map(([x, y, z]) => {
        const foot = new Vector3(x, y, z).applyMatrix4(matrix);
        return foot.y - slope(foot.x, -foot.z);
      });
    };

    it("stands every foot on the ground", () => {
      for (let id = 0; id < benches.length; id++) {
        for (const lift of feet(id)) expect(lift).toBeCloseTo(0, 5);
      }
    });
  });

  describe("with a bench across a kerb step", () => {
    const step = (x: number) => (x > 0 ? 2 : 0);
    const { solid } = build([{ kind: "bench", position: [0, 0], heading: 0 }], 80, 300, step);
    const matrix = solid.getMatrixAt(0, new Matrix4());
    const up = new Vector3(0, 1, 0).transformDirection(matrix);

    it("leans no more than the slope cap", () => {
      expect(up.angleTo(new Vector3(0, 1, 0))).toBeLessThanOrEqual(Math.atan(0.3) + 1e-6);
    });
  });

  describe("with a tree and a traffic light", () => {
    const light: ScatterItem = { kind: "traffic_light", position: [6, 0], heading: 0 };

    it("draws the tree from the pack atlas", () => {
      const { solid } = build([tree, light]);
      expect(solid.instanceCount).toBe(1);
      expect(drawn(solid, 0)).toBe(NEAR);
    });

    it("colours the pack models from their materials", () => {
      const { solid, props } = build([tree, light]);
      expect((solid.material as MeshStandardMaterial).vertexColors).toBe(true);
      expect((props.material as MeshStandardMaterial).vertexColors).toBe(false);
    });

    it("draws the light from the prop atlas", () => {
      const { props } = build([tree, light]);
      expect(props.instanceCount).toBe(1);
      expect(drawn(props, 0)).toBe(21);
    });

    it("hides the light alone when it is smashed", () => {
      const { life, solid, props } = build([tree, light]);
      life.update(eye(20));
      life.setBroken(1, true);
      expect(props.getVisibleAt(0)).toBe(false);
      expect(solid.getVisibleAt(0)).toBe(true);
    });
  });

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

  describe("with grass beside a tree", () => {
    const grass: ScatterItem = { kind: "grass_clump", position: [1, 0], heading: 0 };

    it("shows the grass inside the LOD distance", () => {
      const { life, solid } = build([tree, grass]);
      life.update(eye(60));
      expect(solid.getVisibleAt(1)).toBe(true);
    });

    it("hides only the grass beyond it", () => {
      const { life, solid } = build([tree, grass]);
      life.update(eye(120));
      expect(solid.getVisibleAt(0)).toBe(true);
      expect(solid.getVisibleAt(1)).toBe(false);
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
      const { signals, glowVertices } = build([light]);
      expect(signals.instanceCount).toBe(1);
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
      const { life, signals } = build([light]);
      life.update(eye(20));
      life.setBroken(0, true);
      expect(signals.getVisibleAt(0)).toBe(false);
    });

    it("keeps the pole when the lamp models are missing", () => {
      const bare = new Map(models);
      for (const name of ["signal_red", "signal_amber", "signal_green"]) bare.delete(name);
      const life = new StreetLife([light], bare, atlases, () => 0, {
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
      const { life, glow, signals } = build([lamp]);
      life.cycleSignals(12);
      expect(glow.instanceCount).toBe(1);
      expect(signals.instanceCount).toBe(0);
    });
  });

  describe("opaque batch sorting", () => {
    it("disables per-instance CPU sorting on solid and glow batches", () => {
      const { solid, glow } = build([tree, lamp]);
      expect(solid.sortObjects).toBe(false);
      expect(glow.sortObjects).toBe(false);
    });
  });

  describe("foliage sway", () => {
    function masked(values: readonly number[]): BufferGeometry {
      const result = geometry(values.length);
      result.setAttribute("tintMask", new BufferAttribute(Float32Array.from(values), 1));
      return result;
    }

    function valuesFor(mesh: BatchedMesh, instance: number, attribute: string): number[] {
      const attr = mesh.geometry.getAttribute(attribute);
      const { vertexStart, vertexCount } = mesh.getGeometryRangeAt(mesh.getGeometryIdAt(instance));
      return Array.from({ length: vertexCount }, (_, i) => attr.getX(vertexStart + i));
    }

    it("sways only foliage crowns and shrubs, never lamps, parasols, or tree trunks", () => {
      const treeGeom = masked([0, 0, 1, 1]);
      const farTreeGeom = masked([0, 1]);
      const lampGeom = masked([1, 1, 1]);
      const parasolGeom = masked([0, 1, 1]);
      const bushGeom = masked([1, 1]);
      const maskedModels = new Map<string, BakedModel>([
        ["tree_round", { solid: treeGeom, glow: undefined }],
        ["tree_round_far", { solid: farTreeGeom, glow: undefined }],
        ["lamp_post", { solid: lampGeom, glow: geometry(3) }],
        ["parasol", { solid: parasolGeom, glow: undefined }],
        ["bush", { solid: bushGeom, glow: undefined }],
      ]);
      const items: ScatterItem[] = [
        tree,
        lamp,
        { kind: "parasol", position: [6, 0], heading: 0 },
        { kind: "bush", position: [9, 0], heading: 0 },
      ];
      const life = new StreetLife(items, maskedModels, atlases, () => 0, {
        radius: 300,
        shadows: false,
        lodDistance: 80,
      });
      const solid = batch(life, atlases.pack, false);

      expect(valuesFor(solid, 0, "foliageSway")).toEqual([0, 0, 1, 1]);
      expect(valuesFor(solid, 1, "foliageSway")).toEqual([0, 0, 0]);
      expect(valuesFor(solid, 2, "foliageSway")).toEqual([0, 0, 0]);
      expect(valuesFor(solid, 2, "tintMask")).toEqual([0, 1, 1]);
      expect(valuesFor(solid, 3, "foliageSway")).toEqual([1, 1]);

      // Far tree LOD also keeps trunk anchored and sways only the crown.
      life.update(eye(120));
      expect(valuesFor(solid, 0, "foliageSway")).toEqual([0, 1]);

      // Input cached geometries are not mutated.
      expect(lampGeom.getAttribute("foliageSway")).toBeUndefined();

      // The pack vertex shader drives sway from foliageSway (not tintMask) and reads animate().
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: "#include <common>\n#include <begin_vertex>\n",
        fragmentShader: "",
      } as unknown as WebGLProgramParametersWithUniforms;
      (solid.material as MeshStandardMaterial).onBeforeCompile(shader, {} as WebGLRenderer);
      life.animate(3.5);
      expect(shader.uniforms.uFoliageTime?.value).toBe(3.5);
      expect(shader.vertexShader).toContain("foliageSway");
      expect(shader.vertexShader).not.toContain("tintMask");
    });
  });
});
