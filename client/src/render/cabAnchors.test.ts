import { CAR_IDS } from "@taxiworld/shared";
import { BoxGeometry, Box3, Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { deriveAnchors, readAnchors } from "./cabAnchors.ts";
import { cabBox } from "./cabSize.ts";
import { carModel } from "./models/testModels.ts";

function block(name: string, size: Vector3, at: Vector3): Mesh {
  const mesh = new Mesh(new BoxGeometry(size.x, size.y, size.z), new MeshStandardMaterial());
  mesh.name = name;
  mesh.position.copy(at);
  return mesh;
}

function node(name: string, x: number, y: number, z: number): Object3D {
  const empty = new Object3D();
  empty.name = name;
  empty.position.set(x, y, z);
  return empty;
}

function toyCab(): Group {
  const model = new Group();
  model.add(block("body", new Vector3(4, 1, 1.8), new Vector3(0, 0.8, 0)));
  model.add(node("wheel_rl", -1.3, 0.4, -0.8), node("wheel_rr", -1.3, 0.4, 0.8));
  return model;
}

describe("deriveAnchors", () => {
  const body = new Box3(new Vector3(-2, 0.3, -0.9), new Vector3(2, 1.8, 0.9));
  const wheels = [new Vector3(-1.3, 0.4, -0.8), new Vector3(-1.3, 0.4, 0.8)] as const;

  it("puts the exhausts on the rear face above the underside", () => {
    const { exhaust } = deriveAnchors(body, wheels);
    for (const point of exhaust) {
      expect(point.x).toBeLessThanOrEqual(body.min.x);
      expect(point.x).toBeGreaterThan(body.min.x - 0.2);
      expect(point.y).toBeGreaterThan(body.min.y);
      expect(point.y).toBeLessThan(body.min.y + 0.3);
    }
  });

  it("puts the tail lights on the rear face, left and right", () => {
    const [left, right] = deriveAnchors(body, wheels).tail;
    expect(left.z).toBeLessThan(0);
    expect(right.z).toBeCloseTo(-left.z);
    expect(Math.abs(left.z)).toBeLessThan(0.9);
    expect(left.x).toBeCloseTo(body.min.x, 1);
    expect(left.y).toBeGreaterThan(body.min.y);
    expect(left.y).toBeLessThan(body.max.y);
  });

  it("puts the contact points on the ground under the rear wheels", () => {
    const [left, right] = deriveAnchors(body, wheels).wheel;
    expect(left.toArray()).toEqual([-1.3, 0, -0.8]);
    expect(right.toArray()).toEqual([-1.3, 0, 0.8]);
  });

  describe("without wheel nodes", () => {
    it("places the contacts behind the middle, inside the body width", () => {
      const [left, right] = deriveAnchors(body, undefined).wheel;
      expect(left.y).toBe(0);
      expect(left.x).toBeLessThan(0);
      expect(left.x).toBeGreaterThan(body.min.x);
      expect(left.z).toBeLessThan(0);
      expect(right.z).toBeCloseTo(-left.z);
      expect(Math.abs(left.z)).toBeLessThan(0.9);
    });
  });
});

describe("readAnchors", () => {
  describe("with anchor nodes in the model", () => {
    it("reads each position from its node", () => {
      const model = toyCab();
      model.add(
        node("fx_exhaust_l", -2.2, 0.4, -0.3),
        node("fx_exhaust_r", -2.2, 0.4, 0.3),
        node("fx_tail_l", -2.05, 0.9, -0.6),
        node("fx_tail_r", -2.05, 0.9, 0.6),
        node("fx_wheel_rl", -1.3, 0, -0.8),
        node("fx_wheel_rr", -1.3, 0, 0.8),
      );
      const anchors = readAnchors(model);
      expect(anchors.exhaust[0].toArray()).toEqual([-2.2, 0.4, -0.3]);
      expect(anchors.exhaust[1].toArray()).toEqual([-2.2, 0.4, 0.3]);
      expect(anchors.tail[0].toArray()).toEqual([-2.05, 0.9, -0.6]);
      expect(anchors.wheel[1].toArray()).toEqual([-1.3, 0, 0.8]);
    });

    it("reads them through a transformed parent", () => {
      const model = toyCab();
      const frame = new Group();
      frame.position.set(0, 0.5, 0);
      frame.add(node("fx_tail_l", -2.05, 0.4, -0.6));
      model.add(frame);
      expect(readAnchors(model).tail[0].y).toBeCloseTo(0.9);
    });
  });

  describe("without anchor nodes", () => {
    it("derives them from the rear wheels and the body", () => {
      const anchors = readAnchors(toyCab());
      expect(anchors.exhaust[1].x).toBeLessThanOrEqual(-2);
      expect(anchors.exhaust[1].z).toBeGreaterThan(0);
      expect(anchors.tail[0].x).toBeCloseTo(-2);
      expect(anchors.tail[0].z).toBeLessThan(0);
      expect(anchors.wheel[0].toArray()).toEqual([-1.3, 0, -0.8]);
    });

    it("ignores the wheels when measuring the body", () => {
      const model = toyCab();
      model
        .getObjectByName("wheel_rl")!
        .add(block("tyre", new Vector3(0.8, 0.8, 0.3), new Vector3(0, -0.4, 0)));
      const [exhaust] = readAnchors(model).exhaust;
      expect(exhaust.y).toBeGreaterThan(0.3);
    });
  });

  describe("with only some anchor nodes", () => {
    it("derives the missing ones", () => {
      const model = toyCab();
      model.add(node("fx_tail_l", -2.05, 0.9, -0.6));
      const anchors = readAnchors(model);
      expect(anchors.tail[0].toArray()).toEqual([-2.05, 0.9, -0.6]);
      expect(anchors.tail[1].z).toBeGreaterThan(0);
    });
  });
});

describe("the shipped cabs", () => {
  for (const id of CAR_IDS) {
    describe(`with the ${id}`, () => {
      it("puts the exhausts clear of the rear face", async () => {
        const model = await carModel(id);
        const rear = cabBox(model).min.x;
        for (const point of readAnchors(model).exhaust) {
          expect(point.x).toBeLessThanOrEqual(rear + 0.001);
          expect(point.x).toBeGreaterThan(rear - 0.15);
        }
      });

      it("puts the contacts on the ground, behind the middle", async () => {
        const [left, right] = readAnchors(await carModel(id)).wheel;
        expect(left.y).toBeCloseTo(0, 3);
        expect(left.x).toBeLessThan(0);
        expect(left.z).toBeLessThan(0);
        expect(right.z).toBeGreaterThan(0);
      });

      it("keeps the tail lights on the body", async () => {
        const model = await carModel(id);
        const box = cabBox(model);
        const [left, right] = readAnchors(model).tail;
        expect(left.z).toBeLessThan(0);
        expect(right.z).toBeGreaterThan(0);
        expect(left.x).toBeLessThan(box.min.x + 0.4);
        expect(left.y).toBeGreaterThan(box.min.y);
        expect(left.y).toBeLessThan(box.max.y);
      });
    });
  }
});
