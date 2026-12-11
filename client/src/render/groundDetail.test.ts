import { MeshStandardMaterial, RepeatWrapping, ShaderLib, Texture } from "three";
import { describe, expect, it } from "vitest";
import { applyGroundDetail, loadSurfacePack } from "./groundDetail.ts";

function loader(): { load: (url: string) => Promise<Texture>; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    load: (url) => {
      urls.push(url);
      return Promise.resolve(new Texture());
    },
  };
}

const PHONE = { groundTexture: 512, anisotropy: 4, groundAnisotropy: 8 } as const;

describe("loadSurfacePack", () => {
  describe("with a desktop ground size", () => {
    it("caps the pack at 512", async () => {
      const { load, urls } = loader();
      await loadSurfacePack(
        "walls",
        { groundTexture: 1024, anisotropy: 16, groundAnisotropy: 16 },
        load,
      );
      expect(urls).toEqual(["/textures/surface/walls-512.ktx2"]);
    });
  });

  describe("with the low ground size", () => {
    it("fetches the 256 pack", async () => {
      const { load, urls } = loader();
      await loadSurfacePack(
        "ground",
        { groundTexture: 256, anisotropy: 2, groundAnisotropy: 2 },
        load,
      );
      expect(urls).toEqual(["/textures/surface/ground-256.ktx2"]);
    });
  });

  describe("when the pack loads", () => {
    it("tiles it", async () => {
      const { load } = loader();
      const texture = await loadSurfacePack("ground", PHONE, load);
      expect(texture.wrapS).toBe(RepeatWrapping);
      expect(texture.wrapT).toBe(RepeatWrapping);
    });

    it("sharpens the ground by its own setting", async () => {
      const { load } = loader();
      const ground = await loadSurfacePack("ground", PHONE, load);
      const walls = await loadSurfacePack("walls", PHONE, load);
      expect([ground.anisotropy, walls.anisotropy]).toEqual([
        PHONE.groundAnisotropy,
        PHONE.anisotropy,
      ]);
    });
  });
});

describe("applyGroundDetail", () => {
  function patchedFragment(wetRoads: boolean): string {
    const material = new MeshStandardMaterial();
    applyGroundDetail(material, new Texture(), { wetRoads });
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };
    material.onBeforeCompile!(shader as never, undefined as never);
    return shader.fragmentShader;
  }

  describe("with wet roads", () => {
    it("darkens puddles, lowers their roughness floor, and adds grazing sheen, soap storm, and wetness uniforms", () => {
      const fragment = patchedFragment(true);
      expect(fragment).toContain("uniform float uWetness;");
      expect(fragment).toContain("float puddle = smoothstep(mix(0.06, -0.28, uWetness)");
      expect(fragment).toContain("puddle * (0.34 + 0.20 * uWetness)");
      expect(fragment).toContain("mix(0.30, 0.14, uWetness), 1.0);");
      expect(fragment).toContain("roadFresnel");
      expect(fragment).toContain("uniform vec2 uSoap;");
      expect(fragment).toContain("soapFoam");
    });

    it("gates puddles to upward-facing decks when combined with triplanar bridge shading", () => {
      const material = new MeshStandardMaterial();
      applyGroundDetail(material, new Texture(), { triplanar: true, wetRoads: true });
      const shader = {
        uniforms: {} as Record<string, { value: unknown }>,
        vertexShader: ShaderLib.standard.vertexShader,
        fragmentShader: ShaderLib.standard.fragmentShader,
      };
      material.onBeforeCompile!(shader as never, undefined as never);
      expect(shader.fragmentShader).toContain("puddle *= step(0.5, gn.y);");
      expect(shader.fragmentShader).toContain("uniform vec4 uWetSheen;");
    });
  });

  describe("without wet roads", () => {
    it("keeps the dry roughness floor and no puddles", () => {
      const fragment = patchedFragment(false);
      expect(fragment).not.toContain("puddle");
      expect(fragment).toContain(", 0.45, 1.0);");
    });
  });
});
