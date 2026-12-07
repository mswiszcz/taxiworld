import {
  Group,
  InstancedMesh,
  ShaderLib,
  type Material,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";
import { describe, expect, it } from "vitest";
import { idleMotion } from "./crowdMotion.ts";
import { Figures, type Figure, type FigureDetail } from "./figures.ts";

function compiled(material: Material): { vertex: string; fragment: string } {
  const shader = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

const SAMPLES_FACE = "textureGrad(map, vFaceCell + faceAt";

function drawn(figure: Figure, detail: FigureDetail): InstancedMesh {
  const parent = new Group();
  const figures = new Figures(parent);
  figures.begin();
  figures.push(figure, idleMotion(), 0, detail);
  figures.end();
  return parent.children.find(
    (child): child is InstancedMesh => child instanceof InstancedMesh && child.visible,
  )!;
}

const walker: Figure = { variant: 1, look: 417, x: 0, y: 0, z: 0, yaw: 0 };

describe("Figures faces", () => {
  describe.each(["near", "far"] as const)("with a walker on the %s layer", (detail) => {
    it("draws without a painted face", () => {
      const layer = drawn(walker, detail);
      expect(layer.geometry.getAttribute("faceLook")).toBeUndefined();
      const { vertex, fragment } = compiled(layer.material as Material);
      expect(vertex).not.toContain("faceLook");
      expect(fragment).not.toContain(SAMPLES_FACE);
    });
  });
});
