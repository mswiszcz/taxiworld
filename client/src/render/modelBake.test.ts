import { BoxGeometry, BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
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

  describe("with a baked occlusion attribute", () => {
    function occluded(): Mesh {
      const geometry = new BoxGeometry();
      geometry.setAttribute("_ao", new BufferAttribute(new Float32Array(24).fill(0.4), 1));
      return new Mesh(geometry, new MeshStandardMaterial());
    }

    it("keeps it as ao", () => {
      const { solid } = bakeModel(occluded());
      expect(solid?.getAttribute("ao").getX(5)).toBeCloseTo(0.4);
    });

    it("keeps it on glowing faces", () => {
      const root = new Group();
      const lamp = occluded();
      lamp.material = new MeshStandardMaterial({ emissive: "#ffffff" });
      root.add(lamp);
      expect(bakeModel(root).glow?.getAttribute("ao").getX(5)).toBeCloseTo(0.4);
    });
  });

  describe("without a baked occlusion attribute", () => {
    it("leaves every vertex fully open", () => {
      const { solid } = bakeModel(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
      expect(solid?.getAttribute("ao").getX(7)).toBe(1);
    });
  });

  describe("with a baked tint mask", () => {
    it("keeps it as tintMask", () => {
      const geometry = new BoxGeometry().toNonIndexed();
      const count = geometry.getAttribute("position").count;
      const mask = new Float32Array(count).fill(1).fill(0, 0, 6);
      geometry.setAttribute("_tint", new BufferAttribute(mask, 1));
      const { solid } = bakeModel(new Mesh(geometry, new MeshStandardMaterial()));
      expect([
        solid?.getAttribute("tintMask").getX(5),
        solid?.getAttribute("tintMask").getX(6),
      ]).toEqual([0, 1]);
    });
  });

  describe("without a baked tint mask", () => {
    it("lets every vertex take the instance tint", () => {
      const { solid } = bakeModel(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
      expect(solid?.getAttribute("tintMask").getX(7)).toBe(1);
    });
  });
});

describe("bakeModel surfaces", () => {
  function named(name: string): Mesh {
    return new Mesh(new BoxGeometry(), new MeshStandardMaterial({ name }));
  }

  describe("with a surface per material", () => {
    it("writes the material's surface on its faces", () => {
      const root = new Group().add(named("stone"), named("gold"));
      const { solid } = bakeModel(root, { surfaceOf: (name) => (name === "stone" ? 3 : 0) });
      const surface = solid!.getAttribute("wallSurface");
      expect([surface.getX(0), surface.getX(36)]).toEqual([3, 0]);
    });
  });

  describe("without a surface per material", () => {
    it("adds no surface attribute", () => {
      expect(bakeModel(named("stone")).solid?.getAttribute("wallSurface")).toBeUndefined();
    });
  });

  describe("with atlasOf splitting", () => {
    it("separates lit and glowing atlas meshes while preserving UVs", () => {
      const root = new Group().add(named("stone"), named("lm_atlas"), named("lm_atlas_glow"));
      const baked = bakeModel(root, {
        surfaceOf: (name) => (name === "stone" ? 3 : 0),
        atlasOf: (name) =>
          name === "lm_atlas" ? "solid" : name === "lm_atlas_glow" ? "glow" : undefined,
      });
      expect(baked.solid?.getAttribute("position").count).toBe(36);
      expect(baked.atlas?.getAttribute("uv").count).toBe(36);
      expect(baked.atlasGlow?.getAttribute("uv").count).toBe(36);
      expect(baked.atlas?.getAttribute("wallSurface")).toBeUndefined();
    });

    it("routes glassOf meshes into baked.glass without UVs", () => {
      const root = new Group().add(named("stone"), named("lm_black_glass"));
      const baked = bakeModel(root, {
        surfaceOf: () => 0,
        glassOf: (name) => name === "lm_black_glass",
      });
      expect(baked.solid?.getAttribute("position").count).toBe(36);
      expect(baked.glass?.getAttribute("position").count).toBe(36);
      expect(baked.glass?.getAttribute("uv")).toBeUndefined();
    });

    it("routes waterOf meshes into baked.water with radial shore ramp", () => {
      const root = new Group().add(named("stone"), named("lm_water"));
      const baked = bakeModel(root, {
        surfaceOf: () => 0,
        waterOf: (name) => name === "lm_water",
      });
      expect(baked.solid?.getAttribute("position").count).toBe(36);
      expect(baked.water?.getAttribute("position").count).toBe(36);
      expect(baked.water?.getAttribute("shore").itemSize).toBe(2);
      expect(baked.water?.getAttribute("shore").count).toBe(36);
      expect(baked.water?.getAttribute("uv")).toBeUndefined();
    });
  });
});
