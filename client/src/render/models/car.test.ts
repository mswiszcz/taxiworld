import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LOOK } from "../../game/cabLook.ts";
import { DEFAULT_AXLES, wheelGround } from "../groundTilt.ts";
import { buildCar, CAB_GLASS, PARKED, takeGlass } from "./car.ts";
import { modelNode } from "./library.ts";
import { bakeCabParts } from "./parts.ts";

vi.mock("./library.ts", () => ({ modelNode: vi.fn() }));

describe("textured cabs", () => {
  it("keeps the atlas through a paint swap and bake", () => {
    const root = new Group();
    const atlas = new Texture();
    const source = new MeshStandardMaterial({ name: "paint", map: atlas, color: "#ffffff" });
    const body = new Mesh(new BoxGeometry(1, 1, 1), source);
    body.name = "body";
    root.add(body, new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()));
    vi.mocked(modelNode).mockReturnValueOnce(root);
    const color = "#cc2280";
    const rig = buildCar("cabbie", undefined, "plain", { ...DEFAULT_LOOK, paint: color });
    const mesh = rig.root.getObjectByName("body") as Mesh<BoxGeometry, MeshStandardMaterial>;
    expect(mesh.material.map).toBe(atlas);
    expect(mesh.material.color.getHexString()).toBe(color.slice(1));
    expect(source.color.getHexString()).toBe("ffffff");

    const baked = bakeCabParts(rig.root);
    const paint = baked.find((part) => part.map === atlas)!;
    expect(baked).toHaveLength(2);
    expect(paint.geometry.getAttribute("uv").count).toBe(
      paint.geometry.getAttribute("position").count,
    );
    const tint = paint.geometry.getAttribute("color");
    expect(new Color().fromBufferAttribute(tint, 0).getHexString()).toBe(color.slice(1));
    for (const part of baked) part.geometry.dispose();
    rig.dispose();
  });
});

function cab() {
  const root = new Group();
  const pane = new Mesh(new BoxGeometry(1, 1, 1), CAB_GLASS);
  pane.position.x = 2;
  const body = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ name: "paint" }));
  root.add(pane, body);
  return { root, pane, body };
}

describe("takeGlass", () => {
  it("lifts the panes out of the cab", () => {
    const { root, pane, body } = cab();
    takeGlass(root);
    expect(pane.parent).toBeNull();
    expect(body.parent).toBe(root);
  });

  it("keeps the panes where they sat", () => {
    const glass = takeGlass(cab().root)!;
    glass.computeBoundingBox();
    expect(glass.boundingBox!.min.x).toBeCloseTo(1.5);
  });

  it("leaves the shared pane geometry alone", () => {
    const { root, pane } = cab();
    takeGlass(root);
    pane.geometry.computeBoundingBox();
    expect(pane.geometry.boundingBox!.min.x).toBeCloseTo(-0.5);
  });

  describe("without glass", () => {
    it("returns nothing", () => {
      const { root, pane } = cab();
      pane.removeFromParent();
      expect(takeGlass(root)).toBeUndefined();
    });
  });
});

describe("body frame", () => {
  const tail = new Vector3(-2, 0.5, 0);

  function tailHeight(slope: number): number {
    const rig = buildCar("cabbie", undefined);
    const ground = wheelGround((x) => slope * x, 0, 0, 0, 0, DEFAULT_AXLES);
    for (let i = 0; i < 60; i++) rig.update(1 / 30, { ...PARKED, ground });
    rig.root.updateMatrixWorld(true);
    const height = tail.clone().applyMatrix4(rig.body.matrixWorld).y;
    rig.dispose();
    return height;
  }

  it("follows the ground tilt", () => {
    expect(tailHeight(0)).toBeCloseTo(0.5);
    expect(tailHeight(0.25)).toBeLessThan(0.5 - 0.3);
  });
});
