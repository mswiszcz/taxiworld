import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshStandardMaterial,
  Texture,
  Vector3,
  type Object3D,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LOOK, type CabLook } from "../../game/cabLook.ts";
import { DEFAULT_AXLES, wheelGround } from "../groundTilt.ts";
import { buildCar, glassMaterial, PARKED, takeGlass } from "./car.ts";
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
  const pane = new Mesh(new BoxGeometry(1, 1, 1), glassMaterial(undefined));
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

describe("cab builds", () => {
  function named<T extends Object3D>(node: T, name: string): T {
    node.name = name;
    return node;
  }

  function kitCab() {
    const root = new Group();
    const paint = new MeshStandardMaterial({ name: "paint_#FFD22E" });
    const trim = new MeshStandardMaterial({ name: "trim" });
    root.add(named(new Mesh(new BoxGeometry(), paint), "body"));
    root.add(named(new Mesh(new BoxGeometry(), trim), "hood_0"));
    root.add(named(new Mesh(new BoxGeometry(), trim), "hood_1"));
    root.add(named(new Mesh(new BoxGeometry(), trim), "spoiler_0"));
    root.add(named(new Mesh(new BoxGeometry(), paint), "skirts_0"));
    root.add(named(new Mesh(new BoxGeometry(), paint), "skirts_1"));
    const wheel = named(new Group(), "wheel_fl");
    for (const variant of [0, 1, 2]) {
      const rim = new MeshStandardMaterial({ name: "rim" });
      wheel.add(named(new Mesh(new BoxGeometry(), rim), `rims_${variant}_fl`));
    }
    root.add(wheel);
    const glass = new MeshStandardMaterial({ name: "glass" });
    const lamp = new MeshStandardMaterial({ name: "light_reverse" });
    root.add(new Mesh(new BoxGeometry(), glass), named(new Mesh(new BoxGeometry(), lamp), "lamp"));
    vi.mocked(modelNode).mockReturnValueOnce(root);
  }

  function build(parts: Partial<CabLook["parts"]>, look: Partial<CabLook> = {}) {
    kitCab();
    return buildCar("cabbie", undefined, "plain", {
      ...DEFAULT_LOOK,
      ...look,
      parts: { ...DEFAULT_LOOK.parts, ...parts },
    });
  }

  it("keeps only the equipped variant", () => {
    const rig = build({ hood: 1 });
    expect(rig.root.getObjectByName("hood_1")).toBeDefined();
    expect(rig.root.getObjectByName("hood_0")).toBeUndefined();
    rig.dispose();
  });

  it("when a slot is empty drops every node", () => {
    const rig = build({ spoiler: 2 });
    expect(rig.root.getObjectByName("spoiler_0")).toBeUndefined();
    rig.dispose();
  });

  it("keeps the stock kit by default", () => {
    const rig = build({});
    expect(rig.root.getObjectByName("hood_0")).toBeDefined();
    expect(rig.root.getObjectByName("rims_0_fl")).toBeDefined();
    expect(rig.root.getObjectByName("rims_1_fl")).toBeUndefined();
    rig.dispose();
  });

  it("grows the rims for low-profile tyres", () => {
    const rig = build({ rims: 2, tyres: 1 });
    const rim = rig.root.getObjectByName("rims_2_fl")!;
    expect(rim.scale.x).toBeGreaterThan(1);
    expect(rim.scale.z).toBe(1);
    rig.dispose();
  });

  it("merges a part into the body", () => {
    const rig = build({ skirts: 1 });
    const body = rig.root.getObjectByName("body") as Mesh;
    expect(body.geometry.getAttribute("position").count).toBe(48);
    expect(rig.root.getObjectByName("skirts_1")).toBeUndefined();
    rig.dispose();
  });

  it("tints the glass", () => {
    const rig = build({}, { windowTint: "#050608" });
    const panes: Mesh[] = [];
    rig.root.traverse((node) => {
      if (node instanceof Mesh && node.material.name === "glass") panes.push(node);
    });
    expect(panes[0]!.material).toBe(glassMaterial("#050608"));
    expect(glassMaterial("#050608")).not.toBe(glassMaterial(undefined));
    rig.dispose();
  });

  it("lights the reverse lamp when reversing", () => {
    const rig = build({});
    const lamp = rig.root.getObjectByName("lamp") as Mesh<BoxGeometry, MeshStandardMaterial>;
    rig.update(1 / 30, { ...PARKED, reversing: true });
    expect(lamp.material.emissiveIntensity).toBeGreaterThan(0);
    rig.update(1 / 30, PARKED);
    expect(lamp.material.emissiveIntensity).toBe(0);
    rig.dispose();
  });
});

describe("bakeCabParts", () => {
  describe("with a decal-space map", () => {
    it("bakes it onto the first UV set", () => {
      const geometry = new BoxGeometry();
      const decal = geometry.getAttribute("uv").clone();
      for (let i = 0; i < decal.count; i++) decal.setX(i, 0.25);
      geometry.setAttribute("uv1", decal);
      const map = new Texture();
      map.channel = 1;
      const root = new Group().add(new Mesh(geometry, new MeshStandardMaterial({ map })));
      const [part] = bakeCabParts(root);
      expect(part!.map).toBe(map);
      expect(part!.geometry.getAttribute("uv").getX(0)).toBe(0.25);
      part!.geometry.dispose();
    });
  });
});
