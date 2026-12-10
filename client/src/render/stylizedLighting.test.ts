import { MeshStandardMaterial, ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import {
  stylizedShadeChunk,
  stylizedWrapBrdf,
  withHeroRim,
  withStylizedWrap,
} from "./stylizedLighting.ts";

describe("stylizedWrapBrdf", () => {
  it("patches the physical BRDF chunk with USE_STYLIZED_WRAP", () => {
    expect(ShaderChunk.lights_physical_pars_fragment).toContain("#ifdef USE_STYLIZED_WRAP");
    expect(ShaderChunk.lights_physical_pars_fragment).toContain(
      "saturate( ( dot( geometryNormal, directLight.direction ) + 0.32 ) / 1.32 )",
    );
  });

  it("throws when the dotNL anchor is missing", () => {
    expect(() => stylizedWrapBrdf("void RE_Direct_Physical() {}")).toThrow(/dotNL/);
  });
});

describe("stylizedShadeChunk", () => {
  it("appends warm-cool shading and hero rim after aomap_fragment", () => {
    expect(ShaderChunk.aomap_fragment).toContain("inShadow");
    expect(ShaderChunk.aomap_fragment).toContain("terminator");
    expect(ShaderChunk.aomap_fragment).toContain("#ifdef USE_HERO_RIM");
  });

  it("keeps existing AO logic before stylized shading", () => {
    const patched = stylizedShadeChunk("float ambientOcclusion = 1.0;");
    expect(patched.indexOf("ambientOcclusion")).toBeLessThan(patched.indexOf("inShadow"));
  });
});

describe("material opt-in helpers", () => {
  it("sets USE_HERO_RIM without dropping prior defines", () => {
    const material = new MeshStandardMaterial();
    material.defines = { USE_VERTEX_AO: "" };
    withHeroRim(material);
    expect(material.defines).toMatchObject({ USE_VERTEX_AO: "", USE_HERO_RIM: "" });
  });

  it("sets USE_STYLIZED_WRAP without dropping prior defines", () => {
    const material = new MeshStandardMaterial();
    withHeroRim(material);
    withStylizedWrap(material);
    expect(material.defines).toMatchObject({ USE_HERO_RIM: "", USE_STYLIZED_WRAP: "" });
  });
});
