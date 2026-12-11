import { describe, expect, it } from "vitest";
import { Mesh } from "three";
import type { BlockadeProp, Vec2 } from "@taxiworld/shared";
import { DeadEndStrips, STRIP_CURTAIN_HEIGHT } from "./deadEndStrips.ts";

const STRIP: BlockadeProp = {
  kind: "blockade",
  position: [40, 10],
  heading: Math.PI,
  width: 12,
};

describe("DeadEndStrips", () => {
  it("stays empty when there are no permanent blockades or flank ribbons", () => {
    const strips = new DeadEndStrips([], [], () => 0);
    expect(strips.root.children).toHaveLength(0);
    strips.dispose();
  });

  it("builds batched ground glow, holographic curtain, flank ribbon, and pylon meshes on terrain", () => {
    const ribbon: Vec2[] = [
      [40, 16],
      [40, 34],
    ];
    const strips = new DeadEndStrips([STRIP], [ribbon], (x) => x * 0.1);
    const meshes = strips.root.children.filter((c): c is Mesh => c instanceof Mesh);
    expect(meshes).toHaveLength(4);
    for (const mesh of meshes) {
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      // Terrain at x=40 is height 4.0 m; curtain rises ~3 m above it.
      expect(box.min.y).toBeGreaterThanOrEqual(3.9);
      expect(box.max.y).toBeLessThanOrEqual(4.1 + STRIP_CURTAIN_HEIGHT + 0.1);
    }
    strips.animate(1.25);
    strips.dispose();
    expect(strips.root.children).toHaveLength(0);
  });
});
