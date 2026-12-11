import { mulberry32 } from "@taxiworld/shared";
import { Mesh, ShaderMaterial, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { RainStreaks } from "./rainStreaks.ts";

describe("RainStreaks", () => {
  it("builds one hidden quad-streak Mesh volume with 4 vertices and 6 indices per streak", () => {
    const rain = new RainStreaks({ count: 64, random: mulberry32(1) });
    expect(rain.mesh).toBeInstanceOf(Mesh);
    expect(rain.mesh.visible).toBe(false);
    expect(rain.active).toBe(false);
    expect(rain.mesh.geometry.getAttribute("position").count).toBe(256);
    expect(rain.mesh.geometry.getAttribute("aSeed").count).toBe(256);
    expect(rain.mesh.geometry.getAttribute("aCorner").count).toBe(256);
    expect(rain.mesh.geometry.getIndex()?.count).toBe(384);
    rain.dispose();
  });

  it("toggles visibility with intensity and updates GPU uniforms only while active", () => {
    const rain = new RainStreaks({ count: 32, random: mulberry32(2) });
    const material = rain.mesh.material as ShaderMaterial;

    rain.update(5, 10, 2, -20, 1);
    expect(material.uniforms.uTime!.value).toBe(0);

    rain.setIntensity(1);
    expect(rain.active).toBe(true);
    expect(rain.mesh.visible).toBe(true);
    rain.update(5, 10, 2, -20, 1);
    expect(material.uniforms.uTime!.value).toBe(5);
    expect((material.uniforms.uAnchor!.value as Vector3).toArray()).toEqual([10, 2, -20]);
    expect(material.uniforms.uFloorY!.value).toBe(1);

    rain.setIntensity(0);
    expect(rain.active).toBe(false);
    expect(rain.mesh.visible).toBe(false);
    rain.dispose();
  });
});
