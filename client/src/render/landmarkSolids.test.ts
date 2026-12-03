import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Box3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { LANDMARK_SOLIDS } from "@taxiworld/shared";

async function groundBox(model: string): Promise<number[]> {
  const bytes = readFileSync(new URL(`../../public/models/${model}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  const box = new Box3().setFromObject(gltf.scene);
  return [box.min.x, -box.max.z, box.max.x, -box.min.z];
}

describe("LANDMARK_SOLIDS", () => {
  for (const solid of LANDMARK_SOLIDS.filter((entry) => entry.model)) {
    it(`matches the ${solid.model} model`, async () => {
      const [minU, minV, maxU, maxV] = await groundBox(solid.model!);
      expect(minU).toBeCloseTo(solid.min[0], 1);
      expect(minV).toBeCloseTo(solid.min[1], 1);
      expect(maxU).toBeCloseTo(solid.max[0], 1);
      expect(maxV).toBeCloseTo(solid.max[1], 1);
    });
  }
});
