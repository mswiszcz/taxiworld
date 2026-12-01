import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { PASSENGER_HEIGHT, PASSENGER_SHOULDER } from "../passengers.ts";
import { PASSENGER_SCALE, cabinLayout, furnishCabin, passengerSpot } from "./cabin.ts";

const DRIVER_SEAT = { x: 0.1, y: 1, z: 0.42 };

function panel(name: string, corners: number[][]): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
  return new Mesh(geometry, new MeshStandardMaterial({ name }));
}

function cab(): Group {
  const model = new Group();
  const seat = new Group();
  seat.name = "driver_seat";
  seat.position.set(DRIVER_SEAT.x, DRIVER_SEAT.y, DRIVER_SEAT.z);
  const windscreen = panel("glass", [
    [0.72, 1.2, -0.87],
    [0.42, 2.02, -0.87],
    [0.42, 2.02, 0.87],
  ]);
  const rear = panel("glass", [
    [-1.62, 1.2, 0.87],
    [-1.44, 2.02, 0.87],
    [-1.44, 2.02, -0.87],
  ]);
  const floor = panel("interior", [
    [-1.62, 0.95, -0.87],
    [0.72, 1.49, 0.87],
    [0.72, 0.95, 0.87],
  ]);
  model.add(seat, windscreen, rear, floor);
  return model;
}

describe("passengerSpot", () => {
  const layout = cabinLayout(cab())!;
  const spot = passengerSpot(layout);

  it("sits behind the driver", () => {
    expect(spot.x).toBeLessThan(DRIVER_SEAT.x - 0.5);
  });

  it("clears the rear window", () => {
    expect(spot.x).toBeGreaterThan(layout.rear);
  });

  it("takes the kerbside seat", () => {
    expect(spot.z).toBeCloseTo(-DRIVER_SEAT.z);
  });

  it("keeps the head under the roof", () => {
    expect(spot.y + PASSENGER_HEIGHT * PASSENGER_SCALE).toBeLessThan(layout.roof);
  });

  it("shows the shoulders above the belt", () => {
    expect(spot.y + PASSENGER_SHOULDER * PASSENGER_SCALE).toBeGreaterThan(layout.belt);
  });
});

describe("cabinLayout", () => {
  it("follows a moved driver seat", () => {
    const model = cab();
    model.getObjectByName("driver_seat")!.position.z = -0.4;
    expect(passengerSpot(cabinLayout(model)!).z).toBeCloseTo(0.4);
  });

  describe("without glass", () => {
    it("has no layout", () => {
      const model = cab();
      for (const mesh of model.children.filter((child) => child instanceof Mesh)) {
        (mesh.material as MeshStandardMaterial).name = "paint";
      }
      expect(cabinLayout(model)).toBeUndefined();
    });
  });

  describe("without a driver seat", () => {
    it("has no layout", () => {
      const model = cab();
      model.getObjectByName("driver_seat")!.name = "";
      expect(cabinLayout(model)).toBeUndefined();
    });
  });
});

describe("furnishCabin", () => {
  it("adds the seat at the passenger spot", () => {
    const model = cab();
    const layout = cabinLayout(model)!;
    const seat = furnishCabin(model, layout);
    expect(seat.position.toArray()).toEqual(passengerSpot(layout).toArray());
    expect(model.getObjectByName("passenger_seat")).toBe(seat);
  });

  describe("with a driver seat at another height", () => {
    const SEAT_Y = 1.1;
    const model = cab();
    model.getObjectByName("driver_seat")!.position.y = SEAT_Y;
    const boxes = furnishedBoxes(model);

    it("tops the front cushion at the seat height", () => {
      const driverSide = boxes.filter((box) => Math.abs(centreZ(box) - DRIVER_SEAT.z) < 1e-6);
      expect(
        gapTo(
          driverSide.map((box) => box.max.y),
          SEAT_Y,
        ),
      ).toBeCloseTo(0);
    });

    it("hangs the bench back from the seat height", () => {
      expect(
        gapTo(
          boxes.map((box) => box.min.y),
          SEAT_Y,
        ),
      ).toBeCloseTo(0);
    });
  });
});

function furnishedBoxes(model: Group): Box3[] {
  const before = new Set<object>(model.children);
  furnishCabin(model, cabinLayout(model)!);
  return model.children
    .filter((child) => child instanceof Mesh && !before.has(child))
    .map((mesh) => new Box3().setFromObject(mesh));
}

function centreZ(box: Box3): number {
  return (box.min.z + box.max.z) / 2;
}

function gapTo(values: number[], target: number): number {
  return Math.min(...values.map((value) => Math.abs(value - target)));
}
