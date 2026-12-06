import { describe, expect, it } from "vitest";
import { customerMarkerGeometry } from "./peoplePin.ts";

describe("customerMarkerGeometry", () => {
  const geometry = customerMarkerGeometry();
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const color = geometry.getAttribute("color");
  const alphas = Array.from({ length: color.count }, (_, i) => color.getW(i));

  it("stays chunky but cheap", () => {
    const triangles = (geometry.getIndex()?.count ?? geometry.getAttribute("position").count) / 3;
    expect(triangles).toBeGreaterThan(100);
    expect(triangles).toBeLessThan(160);
  });

  it("is a pin with its tip below the head", () => {
    expect(box.min.y).toBeLessThan(-0.7);
    expect(box.max.y).toBeGreaterThan(0.9);
  });

  it("stands taller than the old 0.9 m cone", () => {
    expect(box.max.y - box.min.y).toBeGreaterThan(1.5);
  });

  it("takes the fare colour on the body only", () => {
    expect(alphas).toContain(1);
    expect(alphas).toContain(0);
  });

  it("keeps a white taxi glyph clear of the fare colour", () => {
    const white = alphas.filter((alpha, i) => alpha === 0 && color.getX(i) > 0.9);
    expect(white.length).toBeGreaterThan(0);
  });

  it("is the same on both faces", () => {
    expect(box.max.z).toBeCloseTo(-box.min.z, 6);
  });
});
