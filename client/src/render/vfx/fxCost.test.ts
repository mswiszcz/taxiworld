import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
} from "three";
import { describe, expect, it } from "vitest";
import { liveCost } from "./fxCost.ts";

const BOX_TRIANGLES = 12;

function pointsOf(count: number): Points {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  return new Points(geometry, new PointsMaterial());
}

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

  it("draws a transparent double-sided caster once in the shadow pass", () => {
    const material = new MeshBasicMaterial({ transparent: true, side: DoubleSide });
    const mesh = Object.assign(new Mesh(new BoxGeometry(), material), { castShadow: true });
    expect(cost(mesh, true).calls).toBe(3);
  });

  it("draws a multi-material mesh once in triangles", () => {
    const mesh = new Mesh(new BoxGeometry(), [new MeshBasicMaterial(), new MeshBasicMaterial()]);
    expect(cost(mesh, false)).toEqual({ calls: 2, triangles: BOX_TRIANGLES });
  });
});
