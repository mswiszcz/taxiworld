import { ShaderChunk } from "three";
import { describe, expect, it } from "vitest";
import { wallHazedFog } from "./fogTint.ts";
import { FAR_BEYOND_FOG } from "./sky.ts";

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
  });

  describe("without the expected fog mix", () => {
    it("throws instead of skipping the tint", () => {
      expect(() => wallHazedFog("#ifdef USE_FOG\n#endif", 0.85, [1, 1, 1])).toThrow(
        /no longer mixes/,
      );
    });
  });
});
