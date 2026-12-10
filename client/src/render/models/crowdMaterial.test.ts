import { describe, expect, it } from "vitest";
import { crowdMaterial } from "./crowdMaterial.ts";

describe("crowdMaterial", () => {
  it("enables vertex colors, vertex AO, stylized wrap, hero rim, and static shadows", () => {
    expect(crowdMaterial.vertexColors).toBe(true);
    expect(crowdMaterial.map).toBeNull();
    expect(crowdMaterial.defines).toMatchObject({
      USE_VERTEX_AO: "",
      USE_STYLIZED_WRAP: "",
      USE_HERO_RIM: "",
    });
    const cacheKey = crowdMaterial.customProgramCacheKey();
    expect(cacheKey).toContain("crowd-skinned");
    expect(cacheKey).toContain("static-shadow");
  });
});
