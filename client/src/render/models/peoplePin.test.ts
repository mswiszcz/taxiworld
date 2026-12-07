import { describe, expect, it } from "vitest";
import { ShaderLib, type WebGLProgramParametersWithUniforms } from "three";
import { customerMarkerGeometry, customerMarkerMaterial, facingYaw } from "./peoplePin.ts";

describe("customerMarkerGeometry", () => {
  const geometry = customerMarkerGeometry();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const color = geometry.getAttribute("color");
  const alphas = Array.from({ length: color.count }, (_, i) => color.getW(i));

  it("stays chunky but cheap", () => {
    const triangles = (geometry.getIndex()?.count ?? geometry.getAttribute("position").count) / 3;
    expect(triangles).toBeGreaterThan(100);
    expect(triangles).toBeLessThan(200);
  });

  it("is a pin with its tip below the head", () => {
    expect(box.min.y).toBeLessThan(-0.7);
    expect(box.max.y).toBeGreaterThan(0.9);
  });

  it("takes the fare colour on the body only", () => {
    expect(alphas).toContain(1);
    expect(alphas).toContain(0);
  });

  it("keeps the glyph white", () => {
    const white = alphas.filter((alpha, i) => alpha === 0 && color.getX(i) > 0.9);
    expect(white.length).toBeGreaterThan(0);
  });

  it("is the same on both faces", () => {
    expect(box.max.z).toBeCloseTo(-box.min.z, 6);
  });
});

describe("customerMarkerMaterial", () => {
  const compile = (vertexShader: string) => {
    const shader = { vertexShader, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms;
    customerMarkerMaterial().onBeforeCompile(shader, undefined as never);
    return shader.vertexShader;
  };

  it("tints only where the vertex alpha asks", () => {
    expect(compile(ShaderLib.basic.vertexShader)).toContain(
      "mix( vec3( 1.0 ), instanceColor.rgb, vColor.a )",
    );
  });

  it("refuses a shader that lost its anchor", () => {
    expect(() => compile("void main() {}")).toThrow(/no longer matches/);
  });
});

describe("facingYaw", () => {
  const front = (yaw: number) => [Math.sin(yaw), Math.cos(yaw)];

  it.each([
    ["ahead", { x: 0, z: 10 }],
    ["behind", { x: 0, z: -10 }],
    ["east", { x: 10, z: 0 }],
    ["diagonal", { x: -6, z: 8 }],
  ])("turns the front face to an eye %s", (_, eye) => {
    const [fx, fz] = front(facingYaw(eye, 0, 0));
    const length = Math.hypot(eye.x, eye.z);
    expect(fx).toBeCloseTo(eye.x / length, 9);
    expect(fz).toBeCloseTo(eye.z / length, 9);
  });

  it("measures from the pin, not the origin", () => {
    expect(facingYaw({ x: 5, z: 5 }, 5, 0)).toBeCloseTo(0, 9);
  });
});
