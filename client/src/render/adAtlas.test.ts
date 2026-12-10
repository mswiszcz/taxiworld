import { MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { AdAtlas, applyAtlasUv } from "./adAtlas.ts";

describe("AdAtlas", () => {
  it("reserves distinct non-overlapping UV rects inside cell 0..N and keeps placeholder in slot 0", () => {
    const atlas = new AdAtlas({ cols: 4, rows: 4, width: 512, height: 512, pad: 2 });
    const placeholder = atlas.placeholderRect;
    expect(atlas.rectOf("unloaded")).toEqual(placeholder);

    const a = atlas.draw("creative-a");
    const b = atlas.draw("creative-b");
    expect(a).not.toEqual(placeholder);
    expect(b).not.toEqual(a);
    expect(atlas.rectOf("creative-a")).toEqual(a);

    // Inset width/height stays strictly inside 1/cols x 1/rows cell bounds.
    expect(a[2]).toBeLessThan(1 / 4);
    expect(a[3]).toBeLessThan(1 / 4);
    expect(a[0]).toBeGreaterThanOrEqual(0);
    expect(a[1]).toBeGreaterThanOrEqual(0);
    expect(a[0] + a[2]).toBeLessThanOrEqual(1);
    expect(a[1] + a[3]).toBeLessThanOrEqual(1);

    // Same cell reused cleanly on duplicate draw calls.
    expect(atlas.draw("creative-a")).toEqual(a);
    atlas.dispose();
  });

  it("evicts oldest non-placeholder cell when capacity fills up", () => {
    const atlas = new AdAtlas({ cols: 2, rows: 2, width: 256, height: 256, pad: 2 });
    const first = atlas.draw("one");
    atlas.draw("two");
    atlas.draw("three");
    const fourth = atlas.draw("four");

    expect(fourth).toEqual(first);
    expect(atlas.rectOf("one")).toEqual(atlas.placeholderRect);
    atlas.dispose();
  });

  it("chains existing onBeforeCompile hooks and injects aUvRect once", () => {
    let calls = 0;
    const material = new MeshStandardMaterial();
    material.customProgramCacheKey = () => "base";
    material.onBeforeCompile = () => {
      calls++;
    };

    applyAtlasUv(material);
    applyAtlasUv(material);
    expect(material.customProgramCacheKey()).toBe("base|ad-atlas-uv");

    const shader = {
      vertexShader: "#include <common>\nvoid main() {\n#include <uv_vertex>\n}",
      fragmentShader: "",
      uniforms: {},
    };
    material.onBeforeCompile(shader as never, {} as never);

    expect(calls).toBe(1);
    expect(shader.vertexShader).toContain("attribute vec4 aUvRect;");
    expect(shader.vertexShader).toContain("vMapUv = aUvRect.xy + vMapUv * aUvRect.zw;");
    expect(shader.vertexShader).toContain(
      "vEmissiveMapUv = aUvRect.xy + vEmissiveMapUv * aUvRect.zw;",
    );
    material.dispose();
  });
});
