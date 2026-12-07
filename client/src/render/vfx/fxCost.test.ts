import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  Sprite,
} from "three";
import { describe, expect, it } from "vitest";
import { fxMeshes, liveCost } from "./fxCost.ts";

const BOX_TRIANGLES = 12;

function pointsOf(count: number): Points {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  return new Points(geometry, new PointsMaterial());
}

describe("fxMeshes", () => {
  describe("with a plain mesh", () => {
    it("counts one call and its triangles", () => {
      const root = new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
      const [mesh] = fxMeshes(root);
      expect(mesh).toMatchObject({ calls: 1, triangles: BOX_TRIANGLES });
    });

    it("skips a hidden mesh and its children", () => {
      const hidden = new Group().add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
      hidden.visible = false;
      expect(fxMeshes(new Group().add(hidden))).toEqual([]);
    });
  });

  describe("with an instanced mesh", () => {
    it("multiplies triangles by the live count", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      mesh.count = 4;
      expect(fxMeshes(new Group().add(mesh))[0]).toMatchObject({
        instances: 4,
        triangles: 4 * BOX_TRIANGLES,
      });
    });

    it("drops an empty one, as three does", () => {
      const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 10);
      mesh.count = 0;
      expect(fxMeshes(new Group().add(mesh))).toEqual([]);
    });
  });

  describe("with a double-sided transparent material", () => {
    it("counts two calls, as three draws it twice", () => {
      const material = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
      const [mesh] = fxMeshes(new Group().add(new Mesh(new BoxGeometry(), material)));
      expect(mesh).toMatchObject({ calls: 2, triangles: 2 * BOX_TRIANGLES });
    });

    it("counts one with forceSinglePass", () => {
      const material = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
      material.forceSinglePass = true;
      const [mesh] = fxMeshes(new Group().add(new Mesh(new BoxGeometry(), material)));
      expect(mesh?.calls).toBe(1);
    });
  });

  describe("with points", () => {
    it("counts a call and no triangles", () => {
      const [points] = fxMeshes(new Group().add(pointsOf(10)));
      expect(points).toMatchObject({ calls: 1, triangles: 0, instances: 10 });
    });
  });

  describe("with a sprite", () => {
    it("counts one call and two triangles", () => {
      expect(fxMeshes(new Group().add(new Sprite()))[0]).toMatchObject({ calls: 1, triangles: 2 });
    });
  });
});

describe("liveCost", () => {
  const box = (): Mesh => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

  it("adds up every visible drawable", () => {
    const cost = liveCost(new Group().add(box(), box(), pointsOf(5)), { calls: 9, triangles: 9 });
    expect(cost).toEqual({ calls: 3, triangles: 2 * BOX_TRIANGLES });
  });

  it("skips a hidden group", () => {
    const hidden = new Group().add(box());
    hidden.visible = false;
    expect(liveCost(new Group().add(hidden, box()), { calls: 0, triangles: 0 }).calls).toBe(1);
  });

  it("honours the root flag", () => {
    const root = new Group().add(box());
    root.visible = false;
    expect(liveCost(root, { calls: 0, triangles: 0 }).calls).toBe(0);
  });

  it("can ignore the root flag", () => {
    const root = new Group().add(box());
    root.visible = false;
    expect(liveCost(root, { calls: 0, triangles: 0 }, { ignoreRootFlag: true }).calls).toBe(1);
  });

  it("measures a root that is itself a mesh", () => {
    expect(liveCost(box(), { calls: 0, triangles: 0 }).calls).toBe(1);
  });
});

describe("liveCost with shadows", () => {
  const caster = (): Mesh => {
    const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    mesh.castShadow = true;
    return mesh;
  };
  const cost = (root: Mesh, shadows: boolean) =>
    liveCost(root, { calls: 0, triangles: 0 }, { shadows });

  it("counts the shadow pass of a caster", () => {
    expect(cost(caster(), true)).toEqual({ calls: 2, triangles: 2 * BOX_TRIANGLES });
  });

  it("ignores the casting flag when shadows are off", () => {
    expect(cost(caster(), false)).toEqual({ calls: 1, triangles: BOX_TRIANGLES });
  });

  it("draws a multi-material mesh once in triangles", () => {
    const mesh = new Mesh(new BoxGeometry(), [new MeshBasicMaterial(), new MeshBasicMaterial()]);
    expect(cost(mesh, false)).toEqual({ calls: 2, triangles: BOX_TRIANGLES });
  });
});
