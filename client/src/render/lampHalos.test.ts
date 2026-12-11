import type { Ground } from "@taxiworld/shared";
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
import type { DrawnGround } from "./roadSink.ts";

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

function layer(ground?: Pick<DrawnGround, "at">): {
  halos: LampHalos;
  mesh: () => InstancedMesh;
  cones: () => InstancedMesh;
} {
  const parent = new Group();
  const halos = new LampHalos(parent, ground);
  return {
    halos,
    mesh: () => parent.children[0] as InstancedMesh,
    cones: () => parent.children[1] as InstancedMesh,
  };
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

  describe("with light cones", () => {
    it("draws one flat cone per lamp on the floor along the car axis", () => {
      const { halos, cones } = layer();
      halos.begin(new Vector3(22, 3, 0.5));
      halos.push(new Matrix4(), [HEAD, TAIL]);
      halos.end();
      expect(cones().count).toBe(2);
      expect(cones().visible).toBe(true);
      const headCone = halosMatrix(cones(), 0);
      const length = new Vector3().setFromMatrixColumn(headCone, 1).length();
      expect(length).toBeCloseTo(8);
      const width = new Vector3().setFromMatrixColumn(headCone, 0).length();
      expect(width).toBeCloseTo(2.4);
      const normal = new Vector3().setFromMatrixColumn(headCone, 2).normalize();
      expect(Math.abs(normal.y)).toBeCloseTo(1);
      const headCentre = new Vector3().setFromMatrixPosition(headCone);
      expect(headCentre.x).toBeCloseTo(2 + 4);
      expect(headCentre.y).toBeCloseTo(0.06);
      const tailCentre = new Vector3().setFromMatrixPosition(halosMatrix(cones(), 1));
      expect(tailCentre.x).toBeCloseTo(-2 - 1.5);
    });

    it("keeps the cone fixed to the car when the eye moves", () => {
      const { halos, cones } = layer();
      halos.begin(new Vector3(30, 3, 0.5));
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      const ahead = new Vector3().setFromMatrixPosition(halosMatrix(cones(), 0));
      halos.begin(new Vector3(-30, 3, -20));
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      const behind = new Vector3().setFromMatrixPosition(halosMatrix(cones(), 0));
      expect(behind.distanceTo(ahead)).toBeLessThan(1e-6);
    });

    it("brightens and lengthens the tail cone when braking", () => {
      const { halos, cones } = layer();
      halos.begin(new Vector3(0, 3, 0.5));
      halos.push(new Matrix4(), [TAIL]);
      halos.push(new Matrix4(), [TAIL], true);
      halos.end();
      const length = (i: number) =>
        new Vector3().setFromMatrixColumn(halosMatrix(cones(), i), 1).length();
      expect(length(1)).toBeGreaterThan(length(0));
      expect(cones().instanceColor!.getX(1)).toBeGreaterThan(cones().instanceColor!.getX(0) * 4);
    });

    it("draws a bright white tail cone only when reversing", () => {
      const { halos, cones } = layer();
      halos.begin(new Vector3(0, 3, 0.5));
      halos.push(new Matrix4(), [TAIL]);
      halos.push(new Matrix4(), [TAIL], false, true);
      halos.push(new Matrix4(), [HEAD], false, true);
      halos.end();
      const colour = cones().instanceColor!;
      expect(colour.getX(0)).toBeCloseTo(0.035);
      expect(colour.getX(1)).toBeGreaterThan(0.18);
      expect(Math.abs(colour.getY(1) - colour.getX(1))).toBeLessThan(0.02);
      expect(Math.abs(colour.getZ(1) - colour.getX(1))).toBeLessThan(0.02);
      const length = (i: number) =>
        new Vector3().setFromMatrixColumn(halosMatrix(cones(), i), 1).length();
      expect(length(1)).toBeGreaterThan(length(0));
    });

    it("places cones the same with no eye", () => {
      const { halos, cones } = layer();
      halos.begin();
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      const centre = new Vector3().setFromMatrixPosition(halosMatrix(cones(), 0));
      expect(centre.x).toBeCloseTo(2 + 4);
    });
  });

  describe("with ground", () => {
    const groundOf = (
      sample: (x: number, y: number, fromZ: number) => Partial<Ground>,
    ): Pick<DrawnGround, "at"> => ({
      at: (x, y, fromZ, out) => {
        const s = sample(x, y, fromZ);
        out.height = s.height ?? 0;
        out.gx = s.gx ?? 0;
        out.gy = s.gy ?? 0;
        out.onDeck = s.onDeck ?? false;
        return out;
      },
    });

    it("projects grounded cones onto the floor and tilts with slope", () => {
      const { halos, cones } = layer(groundOf((x) => ({ height: 0.2 * x, gx: 0.2, gy: 0 })));
      halos.begin();
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      expect(cones().count).toBe(1);
      const cone = halosMatrix(cones(), 0);
      const centre = new Vector3().setFromMatrixPosition(cone);
      expect(centre.y).toBeCloseTo(0.2 * 6 + 0.06);
      const normal = new Vector3().setFromMatrixColumn(cone, 2).normalize();
      expect(normal.x).toBeLessThan(0);
      expect(normal.dot(new Vector3(-0.2, 1, 0).normalize())).toBeCloseTo(1);
    });

    it("keeps cones on the ground and fades them when a cab hops low", () => {
      const flat = groundOf(() => ({ height: 0 }));
      const grounded = layer(flat);
      grounded.halos.begin();
      grounded.halos.push(new Matrix4(), [HEAD]);
      grounded.halos.end();

      const lowHop = layer(flat);
      lowHop.halos.begin();
      lowHop.halos.push(new Matrix4().makeTranslation(0, 1.0, 0), [HEAD]);
      lowHop.halos.end();

      expect(lowHop.cones().count).toBe(1);
      const conePos = new Vector3().setFromMatrixPosition(halosMatrix(lowHop.cones(), 0));
      const haloPos = new Vector3().setFromMatrixPosition(halosMatrix(lowHop.mesh(), 0));
      expect(conePos.y).toBeCloseTo(0.06);
      expect(haloPos.y).toBeCloseTo(1.8);
      expect(lowHop.cones().instanceColor!.getX(0)).toBeLessThan(
        grounded.cones().instanceColor!.getX(0),
      );
    });

    it("omits cones for flying cabs while keeping lamp halos", () => {
      const { halos, mesh, cones } = layer(groundOf(() => ({ height: 0 })));
      halos.begin();
      halos.push(new Matrix4().makeTranslation(0, 4.0, 0), [HEAD, TAIL]);
      halos.end();
      expect(mesh().count).toBe(2);
      expect(mesh().visible).toBe(true);
      expect(cones().count).toBe(0);
      expect(cones().visible).toBe(false);
    });

    it("omits cones over a cliff or bridge overhang", () => {
      const { halos, cones } = layer(groundOf((x) => ({ height: x > 3 ? -5 : 0 })));
      halos.begin();
      halos.push(new Matrix4(), [HEAD]);
      halos.end();
      expect(cones().count).toBe(0);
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

  describe("with a mood scale", () => {
    const flat: Pick<DrawnGround, "at"> = {
      at: (_x, _y, _z, out) => {
        out.height = 0;
        out.gx = 0;
        out.gy = 0;
        out.onDeck = false;
        return out;
      },
    };

    it("scales halo intensity and lengthens headlight cones", () => {
      const base = layer(flat);
      base.halos.begin();
      base.halos.push(new Matrix4(), [HEAD]);
      base.halos.end();

      const dusk = layer(flat);
      dusk.halos.setMoodScale(2.4);
      dusk.halos.begin();
      dusk.halos.push(new Matrix4(), [HEAD]);
      dusk.halos.end();

      expect(dusk.mesh().instanceColor!.getX(0)).toBeGreaterThan(
        base.mesh().instanceColor!.getX(0),
      );
      const baseLen = new Vector3().setFromMatrixColumn(halosMatrix(base.cones(), 0), 1).length();
      const duskLen = new Vector3().setFromMatrixColumn(halosMatrix(dusk.cones(), 0), 1).length();
      expect(duskLen).toBeGreaterThan(baseLen);
    });
  });
});

function halosMatrix(mesh: InstancedMesh, index: number): Matrix4 {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}
