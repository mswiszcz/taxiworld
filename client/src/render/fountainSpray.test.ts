import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Mesh, ShaderMaterial } from "three";
import { createFountainSpray } from "./fountainSpray.ts";
import { fountainWaterMaterial } from "./fountainWater.ts";
import { waterNoiseTexture } from "./toonWater.ts";

describe("createFountainSpray", () => {
  it("returns undefined for empty fountain placements", () => {
    expect(createFountainSpray([])).toBeUndefined();
  });

  it("allocates spray particles per fountain, advances time, and disposes", () => {
    const spray = createFountainSpray([
      { x: -165, y: 36.1, z: -222, scale: 1.5 },
      { x: -116, y: 35.4, z: -236, scale: 1.4 },
    ]);
    expect(spray).toBeDefined();
    expect(spray!.points.geometry.getAttribute("position").count).toBe(312);
    expect(spray!.points.geometry.getAttribute("aVelocity").count).toBe(312);
    expect(spray!.points.geometry.getAttribute("aParams").count).toBe(312);
    const mat = spray!.points.material as ShaderMaterial;
    spray!.update(4.5);
    expect(mat.uniforms.uTime?.value).toBe(4.5);
    spray!.dispose();
  });
});

describe("fountainWaterMaterial and fountain GLB UVs", () => {
  it("exposes directional flowing water shader and updates fountainTime", () => {
    const noise = waterNoiseTexture();
    const water = fountainWaterMaterial(noise);
    const shader = {
      uniforms: {},
      vertexShader: "#include <common>\n#include <begin_vertex>\n#include <project_vertex>",
      fragmentShader: "#include <common>\n#include <map_fragment>",
    };
    water.material.onBeforeCompile(shader as never, null as never);
    water.update(2.25);
    expect((shader.uniforms as Record<string, { value: unknown }>).fountainTime?.value).toBe(2.25);
    expect(shader.fragmentShader).toContain("+ fountainTime *");
    noise.dispose();
    water.material.dispose();
  });

  it("preserves non-degenerate TEXCOORD_0 UVs on the fountain spray mesh", async () => {
    const bytes = readFileSync(new URL("../../public/models/fountain.glb", import.meta.url));
    const gltf = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      "",
    );
    let sprayUvCount = 0;
    let minV = Infinity;
    let maxV = -Infinity;
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof Mesh)) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (mat?.name !== "spray") return;
      const uv = obj.geometry.getAttribute("uv");
      if (!uv) return;
      sprayUvCount += uv.count;
      for (let i = 0; i < uv.count; i++) {
        minV = Math.min(minV, uv.getY(i));
        maxV = Math.max(maxV, uv.getY(i));
      }
    });
    expect(sprayUvCount).toBeGreaterThan(100);
    expect(maxV - minV).toBeGreaterThan(0.5);
  });
});
