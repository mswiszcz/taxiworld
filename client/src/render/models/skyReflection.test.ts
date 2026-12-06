import { MeshStandardMaterial, Texture } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { reflectSky, setSkyReflection } from "./parts.ts";

describe("reflectSky", () => {
  afterEach(() => setSkyReflection(null));

  describe("with a sky already set", () => {
    it("takes the sky and its intensity", () => {
      const sky = new Texture();
      setSkyReflection(sky);
      const material = reflectSky(new MeshStandardMaterial(), 1.3);
      expect(material.envMap).toBe(sky);
      expect(material.envMapIntensity).toBe(1.3);
    });
  });

  describe("when the sky changes", () => {
    it("follows the new sky", () => {
      const material = reflectSky(new MeshStandardMaterial(), 1);
      const sky = new Texture();
      setSkyReflection(sky);
      expect(material.envMap).toBe(sky);
    });

    it("drops the sky when it is cleared", () => {
      setSkyReflection(new Texture());
      const material = reflectSky(new MeshStandardMaterial(), 1);
      setSkyReflection(null);
      expect(material.envMap).toBeNull();
    });
  });

  describe("when the material is disposed", () => {
    it("no longer follows the sky", () => {
      const material = reflectSky(new MeshStandardMaterial(), 1);
      material.dispose();
      setSkyReflection(new Texture());
      expect(material.envMap).toBeNull();
    });
  });
});
