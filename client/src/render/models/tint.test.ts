import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { describe, expect, it } from "vitest";
import { fixtureTrafficCar } from "./testTraffic.ts";
import { bakeTinted, createTintMaterial, tintMaterial } from "./tint.ts";

function paintedMesh(name: string, geometry = new BoxGeometry()): Mesh {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: "paint" }));
  mesh.name = name;
  return mesh;
}

const BODY_VERTICES = new BoxGeometry().getAttribute("position").count;

function wheelMarks(): number[] {
  return Array.from(bakeTinted(fixtureTrafficCar("x")).getAttribute("wheel").array);
}

describe("bakeTinted wheel marks", () => {
  it("marks every wheel vertex", () => {
    const wheels = wheelMarks().slice(BODY_VERTICES);
    expect(wheels.length).toBeGreaterThan(0);
    expect(new Set(wheels)).toEqual(new Set([1]));
  });

  it("leaves the body unmarked", () => {
    expect(new Set(wheelMarks().slice(0, BODY_VERTICES))).toEqual(new Set([0]));
  });
});

describe("bakeTinted texture coordinates", () => {
  describe("when every mesh has uvs", () => {
    it("keeps the uv of the source vertices", () => {
      const box = new BoxGeometry();
      const source = box.getAttribute("uv");
      const root = new Group().add(paintedMesh("body", box));
      const uv = bakeTinted(root).getAttribute("uv");
      expect([uv.getX(0), uv.getY(0)]).toEqual([source.getX(0), source.getY(0)]);
    });
  });

  describe("when one mesh lacks uvs", () => {
    it("bakes no uvs for any part", () => {
      const bare = new BoxGeometry();
      bare.deleteAttribute("uv");
      const root = new Group().add(paintedMesh("body"), paintedMesh("trim", bare));
      const baked = bakeTinted(root);
      expect(baked.getAttribute("position").count).toBe(2 * 24);
      expect(baked.hasAttribute("uv")).toBe(false);
    });
  });
});

describe("createTintMaterial", () => {
  describe("when given an atlas", () => {
    it("samples the atlas as its map", () => {
      const atlas = new Texture();
      expect(createTintMaterial(atlas).map).toBe(atlas);
    });
  });

  describe("when given no atlas", () => {
    it("keeps the shared material without a map", () => {
      expect(tintMaterial.map).toBeNull();
    });
  });
});
