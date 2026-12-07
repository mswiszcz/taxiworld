import { CAR_IDS } from "@taxiworld/shared";
import { Group, Object3D } from "three";
import { describe, expect, it } from "vitest";
import { readAnchors, singleExhaust } from "./cabAnchors.ts";
import { cabBox } from "./cabSize.ts";
import { carModel } from "./models/testModels.ts";

function node(name: string, x: number, y: number, z: number): Object3D {
  const empty = new Object3D();
  empty.name = name;
  empty.position.set(x, y, z);
  return empty;
}

function anchoredCab(): Group {
  const model = new Group();
  model.add(
    node("fx_exhaust_0_l", -2.2, 0.4, -0.3),
    node("fx_exhaust_0_r", -2.2, 0.4, 0.3),
    node("fx_exhaust_1_l", -2.2, 0.4, 0.3),
    node("fx_exhaust_1_r", -2.2, 0.4, 0.3),
    node("fx_tail_l", -2.05, 0.9, -0.6),
    node("fx_tail_r", -2.05, 0.9, 0.6),
    node("fx_wheel_rl", -1.3, 0, -0.8),
    node("fx_wheel_rr", -1.3, 0, 0.8),
  );
  return model;
}

describe("readAnchors", () => {
  describe("with every anchor node", () => {
    it("reads each position from its node", () => {
      const anchors = readAnchors(anchoredCab(), 0)!;
      expect(anchors.exhaust[0].toArray()).toEqual([-2.2, 0.4, -0.3]);
      expect(anchors.exhaust[1].toArray()).toEqual([-2.2, 0.4, 0.3]);
      expect(anchors.tail[0].toArray()).toEqual([-2.05, 0.9, -0.6]);
      expect(anchors.wheel[1].toArray()).toEqual([-1.3, 0, 0.8]);
    });

    it("reads them through a moved parent", () => {
      const model = new Group();
      const frame = new Group();
      frame.position.set(0, 0.5, 0);
      for (const child of [...anchoredCab().children]) frame.add(child);
      model.add(frame);
      expect(readAnchors(model, 0)!.tail[0].y).toBeCloseTo(1.4);
    });
  });

  describe("with an exhaust variant", () => {
    it("reads that variant's pipes", () => {
      const model = anchoredCab();
      expect(singleExhaust(readAnchors(model, 0)!)).toBe(false);
      expect(singleExhaust(readAnchors(model, 1)!)).toBe(true);
    });
  });

  describe("without an anchor node", () => {
    it("reads none", () => {
      const model = anchoredCab();
      model.getObjectByName("fx_tail_r")!.removeFromParent();
      expect(readAnchors(model, 0)).toBeUndefined();
    });

    it("reads none for an unknown variant", () => {
      expect(readAnchors(anchoredCab(), 7)).toBeUndefined();
    });
  });
});

describe("the shipped cabs", () => {
  for (const id of CAR_IDS) {
    describe(`with the ${id}`, () => {
      for (const variant of [0, 1]) {
        it(`clears the rear face (exhaust ${variant})`, async () => {
          const model = await carModel(id);
          const rear = cabBox(model).min.x;
          for (const point of readAnchors(model, variant)!.exhaust) {
            expect(point.x).toBeLessThanOrEqual(rear + 0.001);
            expect(point.x).toBeGreaterThan(rear - 0.15);
          }
        });
      }

      it("puts the contacts under the rear tyres", async () => {
        const model = await carModel(id);
        const [left, right] = readAnchors(model, 0)!.wheel;
        for (const [contact, name] of [
          [left, "wheel_rl"],
          [right, "wheel_rr"],
        ] as const) {
          const wheel = model.getObjectByName(name)!.position;
          expect([contact.x, contact.z]).toEqual([wheel.x, wheel.z]);
          expect(contact.y).toBeCloseTo(0, 3);
        }
      });

      it("keeps the tail lights on the body", async () => {
        const model = await carModel(id);
        const box = cabBox(model);
        const [left, right] = readAnchors(model, 0)!.tail;
        expect(left.z).toBeLessThan(0);
        expect(right.z).toBeGreaterThan(0);
        expect(left.x).toBeLessThan(box.min.x + 0.4);
        expect(left.y).toBeGreaterThan(box.min.y);
        expect(left.y).toBeLessThan(box.max.y);
      });
    });
  }

  describe("with the stock cabbie", () => {
    it("has twin exhausts, the oval one pipe", async () => {
      const model = await carModel("cabbie");
      expect(singleExhaust(readAnchors(model, 0)!)).toBe(false);
      expect(singleExhaust(readAnchors(model, 1)!)).toBe(true);
    });
  });
});
