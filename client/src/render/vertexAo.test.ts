import { BoxGeometry, BufferAttribute, MeshStandardMaterial, ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { bakedAo, bakedTintMask, guardedAoMap, withTintMask, withVertexAo } from "./vertexAo.ts";

describe("guardedAoMap", () => {
  describe("with the patched chunk", () => {
    it("reads the vertex attribute under USE_VERTEX_AO", () => {
      expect(ShaderChunk.aomap_fragment).toContain("float ambientOcclusion = vAo;");
    });

    it("keeps the map read for aoMap materials", () => {
      expect(ShaderChunk.aomap_fragment).toContain("texture2D( aoMap, vAoMapUv )");
    });

    it("multiplies indirect light only", () => {
      expect(ShaderChunk.aomap_fragment).toContain(
        "reflectedLight.indirectDiffuse *= ambientOcclusion;",
      );
      expect(ShaderChunk.aomap_fragment).not.toMatch(/\bdirect(Diffuse|Specular)/);
    });
  });

  describe("when three changes the chunk", () => {
    it("throws instead of silently doing nothing", () => {
      expect(() => guardedAoMap("#ifdef USE_AOMAP\n#endif")).toThrow(/no longer reads/);
    });
  });

  describe("with the vertex stages", () => {
    it("declares and forwards the attribute", () => {
      expect(ShaderChunk.color_pars_vertex).toContain("attribute float ao;");
      expect(ShaderChunk.color_vertex).toContain("vAo = ao;");
      expect(ShaderChunk.color_pars_fragment).toContain("varying float vAo;");
    });
  });
});

describe("withVertexAo", () => {
  it("adds the define and keeps the others", () => {
    const material = new MeshStandardMaterial();
    material.defines = { BOUND_GAIT: "" };
    expect(withVertexAo(material).defines).toEqual({ BOUND_GAIT: "", USE_VERTEX_AO: "" });
  });
});

describe("bakedAo", () => {
  it("copies the baked values", () => {
    const geometry = new BoxGeometry();
    geometry.setAttribute("_ao", new BufferAttribute(new Float32Array(24).fill(0.25), 1));
    expect(bakedAo(geometry).array.every((value) => value === 0.25)).toBe(true);
  });

  it("opens every vertex when nothing was baked", () => {
    const ao = bakedAo(new BoxGeometry());
    expect([ao.count, ao.getX(0)]).toEqual([24, 1]);
  });
});

describe("with the tint mask stage", () => {
  it("declares the attribute and lets the mask blend the instance colour out", () => {
    expect(ShaderChunk.color_pars_vertex).toContain("attribute float tintMask;");
    expect(ShaderChunk.color_vertex).toContain("mix( vec3( 1.0 ), vColor.rgb, tintMask )");
  });

  it("only acts under USE_TINT_MASK", () => {
    expect(ShaderChunk.color_vertex).toMatch(/#ifdef USE_TINT_MASK[\s\S]*tintMask/);
  });
});

describe("withTintMask", () => {
  it("adds the define and keeps the others", () => {
    const material = new MeshStandardMaterial();
    material.defines = { BOUND_GAIT: "" };
    expect(withTintMask(material).defines).toEqual({ BOUND_GAIT: "", USE_TINT_MASK: "" });
  });
});

describe("bakedTintMask", () => {
  it("copies the baked values", () => {
    const geometry = new BoxGeometry();
    const values = new Float32Array(24).fill(1);
    values[0] = 0;
    geometry.setAttribute("_tint", new BufferAttribute(values, 1));
    const mask = bakedTintMask(geometry);
    expect([mask.getX(0), mask.getX(1)]).toEqual([0, 1]);
  });

  it("lets the whole model take the tint when nothing was baked", () => {
    const mask = bakedTintMask(new BoxGeometry());
    expect([mask.count, mask.getX(0)]).toEqual([24, 1]);
  });
});
