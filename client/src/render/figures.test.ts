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
import { NO_FACE } from "./instanceLayer.ts";
import { crowdFace } from "./models/people.ts";

function compiled(material: Material): { vertex: string; fragment: string } {
  const shader = {
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
    uniforms: {},
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, undefined as unknown as WebGLRenderer);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

const WRITES_FACE_CELL = "vFaceCell = vec2(";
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
  describe("with a walker on the near layer", () => {
    it("stores the face of its look", () => {
      const face = drawn(walker, "near").geometry.getAttribute("faceLook").getX(0);
      expect(face).toBe(crowdFace(walker.variant, walker.look));
    });

    it("writes the face cell per vertex", () => {
      expect(compiled(drawn(walker, "near").material as Material).vertex).toContain(
        WRITES_FACE_CELL,
      );
    });

    it("samples the face in the fragment", () => {
      expect(compiled(drawn(walker, "near").material as Material).fragment).toContain(SAMPLES_FACE);
    });
  });

  describe("with a customer in a fare top", () => {
    it("keeps the figure's baked face", () => {
      const customer = { ...walker, top: "#ff3b30" };
      expect(drawn(customer, "near").geometry.getAttribute("faceLook").getX(0)).toBe(NO_FACE);
    });
  });

  describe("with a walker on the far layer", () => {
    it("draws without a face lookup", () => {
      const far = drawn(walker, "far");
      expect(far.geometry.getAttribute("faceLook")).toBeUndefined();
      const { vertex, fragment } = compiled(far.material as Material);
      expect(vertex).not.toContain("faceLook");
      expect(fragment).not.toContain(SAMPLES_FACE);
    });
  });
});
