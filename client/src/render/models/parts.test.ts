import { MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { REFLECTION, reflectSky, withBakedAo } from "./parts.ts";

describe("withBakedAo", () => {
  it("opts a copy in and leaves the source alone", () => {
    const source = new MeshStandardMaterial({ name: "trim", color: "#336699" });
    const shaded = withBakedAo(source);
    expect(shaded).not.toBe(source);
    expect(shaded.defines?.USE_VERTEX_AO).toBeDefined();
    expect(shaded.name).toBe("trim");
    expect(shaded.color.getHexString()).toBe("336699");
    expect(source.defines?.USE_VERTEX_AO).toBeUndefined();
  });

  it("shares one copy per source", () => {
    const source = new MeshStandardMaterial();
    expect(withBakedAo(source)).toBe(withBakedAo(source));
  });

  it("returns an opted-in material as it is", () => {
    const shaded = withBakedAo(new MeshStandardMaterial());
    expect(withBakedAo(shaded)).toBe(shaded);
  });

  it("keeps the sky reflection of the source", () => {
    const source = reflectSky(new MeshStandardMaterial(), REFLECTION.chrome);
    expect(withBakedAo(source).envMapIntensity).toBe(REFLECTION.chrome);
  });
});
