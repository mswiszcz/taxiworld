import {
  Vector3,
  type BufferGeometry,
  type Mesh,
  type MeshStandardMaterial,
  type RingGeometry,
} from "three";
import { describe, expect, it } from "vitest";
import { GuideArrow, PickupRing } from "./markers.ts";

const HEADING = 0.7;
const cab = { x: 10, y: 20, z: 2 };
const eye = new Vector3(11, 3.6, -20.5);
const chase = new Vector3(cab.x - 9, cab.z + 3.2, -cab.y);

function placed(mountHeading?: number): Vector3 {
  const arrow = new GuideArrow(true);
  arrow.update(cab.x, cab.y, cab.z, HEADING + 0.5, 0, 0, eye, mountHeading);
  return arrow.root.position.clone();
}

describe("GuideArrow", () => {
  describe("when the player hides it", () => {
    it("stays hidden with a target", () => {
      const arrow = new GuideArrow();
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      expect(arrow.root.visible).toBe(false);
    });

    it("hides once switched off", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      arrow.shown = false;
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0.1, 0.1, chase);
      expect(arrow.root.visible).toBe(false);
    });
  });

  describe("with a chase view", () => {
    it("floats above the cab", () => {
      const at = placed();
      expect([at.x, at.z]).toEqual([cab.x, -cab.y]);
      expect(at.y).toBeGreaterThan(cab.z + 2);
    });
  });

  describe("with a mounted view", () => {
    it("sits ahead of the eye", () => {
      const offset = placed(HEADING).sub(eye);
      const forward = new Vector3(Math.cos(HEADING), 0, -Math.sin(HEADING));
      const along = offset.dot(forward);
      expect(along).toBeGreaterThan(4);
      expect(along).toBeLessThan(10);
      expect(offset.clone().addScaledVector(forward, -along).setY(0).length()).toBeLessThan(1e-9);
    });

    it("sits a little below the eye", () => {
      const drop = eye.y - placed(HEADING).y;
      expect(drop).toBeGreaterThan(0.3);
      expect(drop).toBeLessThan(1.5);
    });
  });

  describe("when the camera is close", () => {
    it("fades the arrow out", () => {
      const arrow = new GuideArrow(true);
      const near = new Vector3(cab.x, cab.z + 3.5, -cab.y + 1);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, near);
      expect(arrow.root.visible).toBe(false);
    });
  });

  describe("when the camera is far", () => {
    it("shows the arrow fully", () => {
      const arrow = new GuideArrow(true);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, chase);
      expect(arrow.root.visible).toBe(true);
    });
  });

  describe("when the camera is part way in", () => {
    it("shows it see-through", () => {
      const arrow = new GuideArrow(true);
      const mid = new Vector3(cab.x, cab.z + 3.1, -cab.y + 3);
      arrow.update(cab.x, cab.y, cab.z, HEADING, 0, 0, mid);
      const body = arrow.root.children[0]!.children[1] as Mesh<
        BufferGeometry,
        MeshStandardMaterial
      >;
      expect(body.material.opacity).toBeGreaterThan(0);
      expect(body.material.opacity).toBeLessThan(1);
    });
  });
});

describe("PickupRing", () => {
  const outerRadius = (ring: PickupRing) =>
    ((ring.root.children[0] as Mesh).geometry as RingGeometry).parameters.outerRadius;

  it("draws the radius it is given", () => {
    expect(outerRadius(new PickupRing(6))).toBe(6);
  });
});
