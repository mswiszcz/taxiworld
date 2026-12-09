import { Color, Group, InstancedMesh, Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { CollisionWorld } from "@taxiworld/shared";
import { ContactShadows, blobFade } from "./contactShadows.ts";
import { DrawnGround, RoadSink } from "./roadSink.ts";

const FOOTPRINT = { length: 4, width: 2 };

function worldWith(height: number, gx = 0, gy = 0): CollisionWorld {
  return {
    groundAt: (_x: number, _y: number, _z: number, out: object) =>
      Object.assign(out, { height, gx, gy, onDeck: false }),
  } as unknown as CollisionWorld;
}

function shadows(world: CollisionWorld): { blobs: ContactShadows; mesh: () => InstancedMesh } {
  const parent = new Group();
  const blobs = new ContactShadows(parent, new DrawnGround(world, new RoadSink()));
  return { blobs, mesh: () => parent.children[0] as InstancedMesh };
}

function instance(mesh: InstancedMesh, index = 0): Matrix4 {
  return mesh.getMatrixAt(index, new Matrix4());
}

function instanceShade(mesh: InstancedMesh, index = 0): number {
  return mesh.getColorAt(index, new Color()).r;
}

describe("blobFade", () => {
  describe("with a car on the ground", () => {
    it("is full size and full strength nearby", () => {
      expect(blobFade(0, 10)).toEqual({ shrink: 1, strength: 1 });
    });

    it("treats a car sunk below the ground as grounded", () => {
      expect(blobFade(-0.3, 10)).toEqual(blobFade(0, 10));
    });
  });

  describe("with a car in the air", () => {
    it("shrinks and weakens as the car rises", () => {
      const low = blobFade(1, 10)!;
      const high = blobFade(4, 10)!;
      expect(low.shrink).toBeLessThan(1);
      expect(high.shrink).toBeLessThan(low.shrink);
      expect(high.strength).toBeLessThan(low.strength);
    });

    it("drops the blob once the car is too high", () => {
      expect(blobFade(6.5, 10)).toBeUndefined();
    });
  });

  describe("with a distant car", () => {
    it("fades out smoothly toward the cut-off", () => {
      const near = blobFade(0, 60)!.strength;
      const middle = blobFade(0, 70)!.strength;
      const edge = blobFade(0, 79.9)!.strength;
      expect(near).toBe(1);
      expect(middle).toBeLessThan(near);
      expect(middle).toBeGreaterThan(edge);
      expect(edge).toBeGreaterThanOrEqual(0);
    });

    it("skips cars beyond the cut-off", () => {
      expect(blobFade(0, 80.5)).toBeUndefined();
    });
  });
});

describe("ContactShadows", () => {
  describe("with a car on level ground", () => {
    it("draws one blob under it, larger than the car", () => {
      const { blobs, mesh } = shadows(worldWith(2));
      blobs.begin();
      blobs.push(5, 7, 2, 0, FOOTPRINT);
      blobs.end();
      expect(mesh().count).toBe(1);
      const position = new Vector3().setFromMatrixPosition(instance(mesh()));
      expect(position.x).toBe(5);
      expect(position.z).toBe(-7);
      expect(position.y).toBeGreaterThan(2);
      expect(position.y).toBeLessThan(2.2);
      const size = new Vector3().setFromMatrixScale(instance(mesh()));
      expect(size.x).toBeGreaterThan(FOOTPRINT.length);
      expect(size.z).toBeGreaterThan(FOOTPRINT.width);
    });

    it("turns the blob with the car's heading", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 0, Math.PI / 2, FOOTPRINT);
      blobs.end();
      const lengthAxis = new Vector3(1, 0, 0).transformDirection(instance(mesh()));
      expect(lengthAxis.x).toBeCloseTo(0);
      expect(Math.abs(lengthAxis.z)).toBeCloseTo(1);
    });
  });

  describe("with a car on a slope", () => {
    it("lays the blob on the slope", () => {
      const { blobs, mesh } = shadows(worldWith(0, 0.2, 0));
      blobs.begin();
      blobs.push(0, 0, 0, 0, FOOTPRINT);
      blobs.end();
      const up = new Vector3(0, 1, 0).transformDirection(instance(mesh()));
      expect(up.x).toBeCloseTo(-0.196, 2);
      expect(up.y).toBeCloseTo(0.98, 2);
    });
  });

  describe("with a car in the air", () => {
    it("draws a smaller blob than on the ground", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 0, 0, FOOTPRINT);
      blobs.push(0, 0, 3, 0, FOOTPRINT);
      blobs.end();
      const grounded = new Vector3().setFromMatrixScale(instance(mesh(), 0));
      const airborne = new Vector3().setFromMatrixScale(instance(mesh(), 1));
      expect(airborne.x).toBeLessThan(grounded.x);
    });

    it("draws none above the fade height", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 9, 0, FOOTPRINT);
      blobs.end();
      expect(mesh().count).toBe(0);
    });
  });

  describe("with a custom strength", () => {
    it("scales the shade without changing the default", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 0, 0, FOOTPRINT);
      blobs.push(0, 0, 0, 0, FOOTPRINT, 1.15);
      blobs.push(0, 0, 0, 0, FOOTPRINT, 0.5);
      blobs.end();
      expect(instanceShade(mesh(), 0)).toBeCloseTo(1);
      expect(instanceShade(mesh(), 1)).toBeCloseTo(1.15);
      expect(instanceShade(mesh(), 2)).toBeCloseTo(0.5);
    });

    it("scales the airborne fade too", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 3, 0, FOOTPRINT);
      blobs.push(0, 0, 3, 0, FOOTPRINT, 1.15);
      blobs.end();
      expect(instanceShade(mesh(), 1)).toBeCloseTo(instanceShade(mesh(), 0) * 1.15);
    });

    it("clamps the scaled shade", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin();
      blobs.push(0, 0, 0, 0, FOOTPRINT, 99);
      blobs.push(0, 0, 0, 0, FOOTPRINT, -1);
      blobs.end();
      expect(instanceShade(mesh(), 0)).toBeCloseTo(1.5);
      expect(instanceShade(mesh(), 1)).toBeCloseTo(0);
    });
  });

  describe("with an eye position", () => {
    it("skips cars beyond 80 m and keeps nearer ones", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin(new Vector3(0, 10, 0));
      blobs.push(30, 0, 0, 0, FOOTPRINT);
      blobs.push(0, 90, 0, 0, FOOTPRINT);
      blobs.end();
      expect(mesh().count).toBe(1);
      expect(new Vector3().setFromMatrixPosition(instance(mesh())).x).toBe(30);
    });

    it("measures distance in the three.js frame", () => {
      const { blobs, mesh } = shadows(worldWith(0));
      blobs.begin(new Vector3(0, 5, -100));
      blobs.push(0, 100, 0, 0, FOOTPRINT);
      blobs.push(0, -100, 0, 0, FOOTPRINT);
      blobs.end();
      expect(mesh().count).toBe(1);
      expect(new Vector3().setFromMatrixPosition(instance(mesh())).z).toBe(-100);
    });
  });
});
