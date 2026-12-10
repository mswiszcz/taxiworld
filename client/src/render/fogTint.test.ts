import { Color, ShaderChunk, SRGBColorSpace } from "three";
import { describe, expect, it } from "vitest";
import { aerialTint, mieTint, wallHazedFog } from "./fogTint.ts";
import { FAR_BEYOND_FOG } from "./sky.ts";
import { gradedToneMapped } from "./toneCurve.ts";

describe("wall-hazed fog", () => {
  describe("with the patch loaded", () => {
    const chunk = ShaderChunk.fog_fragment;

    it("fogs towards the tint", () => {
      expect(chunk).toContain("mix( gl_FragColor.rgb, fogTint, fogFactor )");
    });

    it("dims walls, not ground", () => {
      expect(chunk).toContain("fogFlat = abs( dot( normal, normalize( viewMatrix[ 1 ].xyz ) ) )");
      expect(chunk).toContain("fogTint *= mix( 0.850, 1.0, fogFlat )");
    });

    it("lifts the dimming before the far clip", () => {
      const fade = /smoothstep\( fogFar \+ ([\d.]+), fogFar \+ ([\d.]+), vFogDepth \)/.exec(chunk);
      expect(Number(fade?.[1])).toBeLessThan(FAR_BEYOND_FOG);
      expect(Number(fade?.[2])).toBe(FAR_BEYOND_FOG);
    });

    it("lifts far lit surfaces before the fog", () => {
      const aerial = chunk.indexOf("mix( gl_FragColor.rgb, vec3(");
      expect(aerial).toBeGreaterThan(chunk.indexOf("#if defined( STANDARD )"));
      expect(aerial).toBeLessThan(
        chunk.indexOf("#endif\n    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint"),
      );
    });

    it("spares emissive surfaces", () => {
      expect(chunk).toContain("aerial *= 1.0 - saturate( max( totalEmissiveRadiance.r");
    });

    it("only reads normals in lit shaders", () => {
      expect(chunk).toMatch(/#if defined\( STANDARD \)[^\n]*TOON \)\n\s*float fogFlat/);
    });

    it("attenuates fog with height and adds warm sun Mie scatter", () => {
      expect(ShaderChunk.fog_vertex).toContain("vFogWorldY");
      expect(chunk).toContain("fogMie");
      expect(chunk).toContain("fogHeight");
    });
  });

  describe("without the expected fog mix", () => {
    it("throws instead of skipping the tint", () => {
      expect(() => wallHazedFog("#ifdef USE_FOG\n#endif", 0.85, [1, 1, 1])).toThrow(
        /no longer mixes/,
      );
    });
  });
});

describe("aerialTint", () => {
  const rgbOf = (color: Color) => color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);

  describe("with post processing on", () => {
    it("stays linear for the graded composer", () => {
      const tint = aerialTint("full");
      const linear = new Color().fromArray(tint);
      const encoded = rgbOf(linear);
      expect(encoded.b).toBeGreaterThan(tint[2]);
      expect(encoded.b).toBeGreaterThan(encoded.r);
    });
  });

  describe("with post processing off", () => {
    it("is graded and sRGB encoded for the direct canvas", () => {
      const [r, g, b] = aerialTint("off");
      const graded = rgbOf(gradedToneMapped(new Color().fromArray(aerialTint("full"))));
      expect([r, g, b]).toEqual([graded.r, graded.g, graded.b]);
    });

    it("differs from the linear tint", () => {
      expect(aerialTint("off")).not.toEqual(aerialTint("full"));
    });
  });
});

describe("mieTint", () => {
  it("leans warm gold-peach for sun forward scatter", () => {
    const [r, , b] = mieTint("full");
    expect(r).toBeGreaterThan(b);
  });
});
