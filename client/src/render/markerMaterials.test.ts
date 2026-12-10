import { ShaderLib, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import {
  breathingMaterial,
  columnMaterial,
  glowStrength,
  swayingMaterial,
} from "./markerMaterials.ts";
import type { Texture } from "three";

function compile(
  material: {
    onBeforeCompile: (shader: WebGLProgramParametersWithUniforms, renderer: never) => void;
  },
  vertexShader: string,
  fragmentShader: string = ShaderLib.basic.fragmentShader,
) {
  const shader = {
    vertexShader,
    fragmentShader,
    uniforms: {},
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as never);
  return shader;
}

describe("swayingMaterial", () => {
  it("displaces the cloth and shares its clock", () => {
    const { material, clock } = swayingMaterial({} as Texture);
    const shader = compile(material, ShaderLib.basic.vertexShader);
    expect(shader.vertexShader).toContain("attribute float sway;");
    expect(shader.uniforms.markerTime).toBe(clock);
  });

  it("refuses a shader that lost its anchors", () => {
    const { material } = swayingMaterial({} as Texture);
    expect(() => compile(material, "void main() {}")).toThrow(/no longer matches/);
  });
});

describe("breathingMaterial", () => {
  it("scales the rings and shares its clock", () => {
    const { material, clock } = breathingMaterial();
    const shader = compile(material, ShaderLib.basic.vertexShader);
    expect(shader.vertexShader).toContain("attribute float breath;");
    expect(shader.uniforms.markerTime).toBe(clock);
  });

  it("draws in one pass", () => {
    expect(breathingMaterial().material.forceSinglePass).toBe(true);
  });

  it("pulses its glow in the fragment shader", () => {
    const { material } = breathingMaterial();
    const shader = compile(material, ShaderLib.basic.vertexShader, ShaderLib.basic.fragmentShader);
    expect(shader.fragmentShader).toContain("breathPulse");
  });

  it("dims the glow without bloom", () => {
    expect(breathingMaterial(glowStrength(false)).material.color.g).toBeLessThan(
      breathingMaterial(glowStrength(true)).material.color.g,
    );
  });
});

describe("columnMaterial", () => {
  it("adds animated energy-ribbon shading", () => {
    const material = columnMaterial();
    const shader = compile(material, ShaderLib.basic.vertexShader, ShaderLib.basic.fragmentShader);
    expect(shader.fragmentShader).toContain("colRibbon");
    expect(shader.fragmentShader).toContain("colRim");
  });
});
