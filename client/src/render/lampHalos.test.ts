import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { LampHalos, carLamps, type CarLamp } from "./lampHalos.ts";

function lamp(name: string, x: number): Mesh {
  const mesh = new Mesh(new BoxGeometry(0.1, 0.2, 1.6), new MeshStandardMaterial({ name }));
  mesh.position.set(x, 0.8, 0);
  return mesh;
}

function car(): Group {
  const model = new Group();
  model.add(lamp("light_head", 2.2), lamp("light_brake", -2.2), lamp("paint", 0));
  return model;
}

function layer(): { halos: LampHalos; mesh: () => InstancedMesh } {
  const parent = new Group();
  const halos = new LampHalos(parent);
  return { halos, mesh: () => parent.children[0] as InstancedMesh };
}

const HEAD: CarLamp = { kind: "head", at: new Vector3(2, 0.8, 0.5) };
const TAIL: CarLamp = { kind: "tail", at: new Vector3(-2, 0.8, 0.5) };

describe("carLamps", () => {
  describe("with head and brake lamps", () => {
    const lamps = carLamps(car());

    it("pairs them across the car", () => {
      expect(lamps.map(({ kind }) => kind)).toEqual(["head", "head", "tail", "tail"]);
      expect(lamps[0]!.at.z).toBeCloseTo(-0.65);
      expect(lamps[1]!.at.z).toBeCloseTo(0.65);
    });

    it("sits just outside the lamp faces", () => {
      expect(lamps[0]!.at.x).toBeCloseTo(2.3);
      expect(lamps[2]!.at.x).toBeCloseTo(-2.3);
      expect(lamps[0]!.at.y).toBeCloseTo(0.8);
    });
  });

  describe("when the model is already turned", () => {
    it("measures in the model's own frame", () => {
      const model = car();
      model.rotation.y = 1.1;
      model.position.set(40, 2, -7);
      expect(carLamps(model)[0]!.at.x).toBeCloseTo(2.3);
    });
  });

  describe("without lamp materials", () => {
    it("finds no lamps", () => {
      expect(carLamps(new Group().add(lamp("paint", 0)))).toEqual([]);
    });
  });
});

describe("LampHalos", () => {
  describe("with a placed car", () => {
    it("draws one halo per lamp", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4(), [HEAD, TAIL]);
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      expect(mesh().count).toBe(3);
      expect(mesh().visible).toBe(true);
    });

    it("moves the halo with the body", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4().makeTranslation(10, 0, -5), [HEAD]);
      halos.end();
      const at = new Vector3().setFromMatrixPosition(halosMatrix(mesh(), 0));
      expect(at.distanceTo(new Vector3(12, 0.8, -4.5))).toBeLessThan(1e-6);
    });

    it("points tail halos backwards", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4().makeRotationY(Math.PI / 2), [TAIL]);
      halos.end();
      const axis = new Vector3().setFromMatrixColumn(halosMatrix(mesh(), 0), 0).normalize();
      expect(axis.z).toBeCloseTo(1);
    });
  });

  describe("when braking", () => {
    it("brightens and grows the tail halos", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4(), [TAIL]);
      halos.push(new Matrix4(), [TAIL], true);
      halos.end();
      const size = (i: number) => new Vector3().setFromMatrixColumn(halosMatrix(mesh(), i), 0);
      expect(size(1).length()).toBeGreaterThan(size(0).length());
      expect(mesh().instanceColor!.getX(1)).toBeGreaterThan(mesh().instanceColor!.getX(0));
    });

    it("leaves headlamps alone", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4(), [HEAD]);
      halos.push(new Matrix4(), [HEAD], true);
      halos.end();
      expect(mesh().instanceColor!.getX(1)).toBe(mesh().instanceColor!.getX(0));
    });
  });

  describe("with more lamps than the first buffer holds", () => {
    it("grows and keeps every halo", () => {
      const { halos, mesh } = layer();
      halos.begin();
      for (let i = 0; i < 50; i++) halos.push(new Matrix4().makeTranslation(i, 0, 0), [HEAD, TAIL]);
      halos.end();
      expect(mesh().count).toBe(100);
      expect(new Vector3().setFromMatrixPosition(halosMatrix(mesh(), 0)).x).toBeCloseTo(2);
    });
  });

  describe("with an eye position", () => {
    const eye = new Vector3(0, 0, 0);

    it("skips lamps beyond the fade distance", () => {
      const { halos, mesh } = layer();
      halos.begin(eye);
      halos.push(new Matrix4().makeTranslation(60, 0, 0), [HEAD, TAIL]);
      halos.push(new Matrix4().makeTranslation(130, 0, 0), [HEAD, TAIL]);
      halos.end();
      expect(mesh().count).toBe(2);
    });

    it("keeps lamps just inside it", () => {
      const { halos, mesh } = layer();
      halos.begin(eye);
      halos.push(new Matrix4().makeTranslation(115, 0, 0), [HEAD]);
      halos.end();
      expect(mesh().count).toBe(1);
    });
  });

  describe("when uploading", () => {
    it("sends only the lamps drawn", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.push(new Matrix4(), [HEAD, TAIL]);
      halos.end();
      expect(mesh().instanceMatrix.updateRanges).toEqual([{ start: 0, count: 2 * 16 }]);
      expect(mesh().instanceColor!.updateRanges).toEqual([{ start: 0, count: 2 * 3 }]);
    });

    it("does not pile up ranges across frames", () => {
      const { halos, mesh } = layer();
      for (let frame = 0; frame < 3; frame++) {
        halos.begin();
        halos.push(new Matrix4(), [HEAD]);
        halos.end();
      }
      expect(mesh().instanceMatrix.updateRanges).toHaveLength(1);
    });
  });

  describe("without cars", () => {
    it("hides the layer", () => {
      const { halos, mesh } = layer();
      halos.begin();
      halos.end();
      expect(mesh().visible).toBe(false);
    });
  });
});

function halosMatrix(mesh: InstancedMesh, index: number): Matrix4 {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}
