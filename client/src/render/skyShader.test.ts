import { MeshBasicMaterial, ShaderLib, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { MOOD_VISUALS } from "./moods.ts";
import {
  applySkyShader,
  patchSkyFragmentShader,
  patchSkyVertexShader,
  setSkyLightning,
  setSkyMood,
} from "./skyShader.ts";

const SUN = new Vector3(-0.58, 0.34, 0.42).normalize();

describe("patchSkyVertexShader", () => {
  it("pins depth, passes the sky direction and drifts the clouds", () => {
    const patched = patchSkyVertexShader(ShaderLib.basic.vertexShader);
    expect(patched).toContain("gl_Position.z = gl_Position.w;");
    expect(patched).toContain("vSkyDir = (modelMatrix * vec4(position, 0.0)).xyz;");
    expect(patched).toContain("vMapUv.x += uSkyTime * 0.0012;");
  });

  it("throws when an anchor is missing", () => {
    expect(() => patchSkyVertexShader("#include <common>")).toThrow(/uv_vertex/);
  });
});

describe("patchSkyFragmentShader", () => {
  it("adds mood-controlled sun disc, corona, night stars, and storm lightning", () => {
    const patched = patchSkyFragmentShader(ShaderLib.basic.fragmentShader, SUN);
    expect(patched).toContain("float sunDot = dot(skyDir, normalize(uSkySunDir));");
    expect(patched).toContain("sunDisc * 4.0 * uSunDiscScale;");
    expect(patched).toContain("pow(max(sunDot, 0.0), 90.0)");
    expect(patched).toContain("uniform float uStarStrength;");
    expect(patched).toContain("uniform float uLightning;");
  });

  it("throws when an anchor is missing", () => {
    expect(() => patchSkyFragmentShader("#include <common>", SUN)).toThrow(/color_fragment/);
  });
});

describe("applySkyShader", () => {
  it("wires time, sun, star, and lightning uniforms with a stable cache key", () => {
    const material = new MeshBasicMaterial();
    applySkyShader(material, SUN);
    expect(material.customProgramCacheKey()).toBe("sky-sphere");
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.basic.vertexShader,
      fragmentShader: ShaderLib.basic.fragmentShader,
    };
    material.onBeforeCompile!(shader as never, undefined as never);
    expect(shader.uniforms.uSkyTime!.value).toBe(0);
    expect(shader.vertexShader).toContain("uSkyTime");
    expect(shader.fragmentShader).toContain("sunDisc");
    expect(shader.uniforms.uSkyHalo!.value).toBe(MOOD_VISUALS.sunny.skyHaloStrength);
    expect(shader.uniforms.uSunDiscScale!.value).toBe(1);
    expect(shader.uniforms.uStarStrength!.value).toBe(0);
  });

  it("updates shared sky mood and lightning uniforms", () => {
    const material = new MeshBasicMaterial();
    applySkyShader(material, SUN);
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.basic.vertexShader,
      fragmentShader: ShaderLib.basic.fragmentShader,
    };
    material.onBeforeCompile!(shader as never, undefined as never);
    setSkyMood(MOOD_VISUALS.wet);
    expect(shader.uniforms.uSkyHalo!.value).toBe(MOOD_VISUALS.wet.skyHaloStrength);
    expect(shader.uniforms.uSunDiscScale!.value).toBe(MOOD_VISUALS.wet.sunDiscScale);
    expect(shader.uniforms.uSkyDesat!.value).toBe(MOOD_VISUALS.wet.skyDesat);
    setSkyLightning(0.4);
    expect(shader.uniforms.uLightning!.value).toBe(0.4);
    setSkyLightning(0);
    setSkyMood(MOOD_VISUALS.sunny);
    expect(shader.uniforms.uSkyHalo!.value).toBe(MOOD_VISUALS.sunny.skyHaloStrength);
    expect(shader.uniforms.uSunDiscScale!.value).toBe(1);
    expect(shader.uniforms.uSkyDesat!.value).toBe(0);
  });
});
