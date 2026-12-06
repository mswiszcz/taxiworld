import { BoxGeometry, Group, Mesh, MeshBasicMaterial, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { findCabMounts, trimCab } from "./cabMounts.ts";

function cab() {
  const root = new Group();
  const chassis = new Group();
  chassis.name = "chassis";
  const box = (name: string) => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ name }));
  const glass = box("glass");
  const driverSeat = new Group();
  driverSeat.name = "driver_seat";
  const driver = box("jacket");
  driverSeat.add(driver);
  const passengerSeat = new Group();
  passengerSeat.name = "passenger_seat";
  const passenger = box("shirt");
  passengerSeat.add(passenger);
  chassis.add(glass, driverSeat, passengerSeat, box("paint"));
  root.add(chassis);
  return { mounts: findCabMounts(root)!, driver, passenger };
}

function shown(object: Object3D | null): boolean {
  return !object || (object.visible && shown(object.parent));
}

describe("trimCab", () => {
  describe("when seated in the cockpit", () => {
    it("hides the driver", () => {
      const { mounts, driver } = cab();
      trimCab(mounts, { view: "cockpit", seated: true, open: false });
      expect(shown(driver)).toBe(false);
    });

    it("keeps the passenger visible", () => {
      const { mounts, passenger } = cab();
      trimCab(mounts, { view: "cockpit", seated: true, open: false });
      expect(shown(passenger)).toBe(true);
    });

    it("keeps the passenger's material", () => {
      const { mounts, passenger } = cab();
      const shirt = passenger.material;
      trimCab(mounts, { view: "cockpit", seated: true, open: false });
      expect(passenger.material).toBe(shirt);
    });
  });
});
