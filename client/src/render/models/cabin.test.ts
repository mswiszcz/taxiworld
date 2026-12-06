import { readFileSync } from "node:fs";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CAR_IDS } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { PASSENGER_HEIGHT, PASSENGER_HIP, PASSENGER_SHOULDER } from "../passengers.ts";
import { PASSENGER_SCALE, cabinLayout, furnishCabin, passengerSpot } from "./cabin.ts";

const DRIVER_SEAT = { x: 0.1, y: 1, z: 0.42 };
const HEADREST_HEIGHT = 0.14;

function panel(name: string, corners: number[][]): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flat()), 3));
  return new Mesh(geometry, new MeshStandardMaterial({ name }));
}

function cab({ roof = true } = {}): Group {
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
  model.add(seat, windscreen, floor);
  if (roof) model.add(rear);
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
    expect(spot.y + PASSENGER_HEIGHT * PASSENGER_SCALE).toBeLessThan(layout.roof!.height);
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

  describe("without glass behind the seat", () => {
    const layout = cabinLayout(cab({ roof: false }))!;
    const spot = passengerSpot(layout);

    it("has no roof", () => {
      expect(layout.roof).toBeUndefined();
    });

    it("sits the rider on the seat height", () => {
      expect(spot.y + PASSENGER_HIP * PASSENGER_SCALE).toBeCloseTo(DRIVER_SEAT.y);
    });

    it("sits behind the driver in the tub", () => {
      expect(spot.x).toBeLessThan(DRIVER_SEAT.x - 0.5);
      expect(spot.x).toBeGreaterThan(layout.rear);
    });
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

  describe("without a roof", () => {
    it("adds no trim above the seats", () => {
      const model = cab({ roof: false });
      const { backTop } = cabinLayout(model)!;
      const tops = furnishedBoxes(model).map((box) => box.max.y);
      expect(Math.max(...tops)).toBeLessThanOrEqual(backTop + HEADREST_HEIGHT + 1e-6);
    });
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

function furnishedBoxes(model: Object3D): Box3[] {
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

const DRIVER_SEAT_BACK = 0.32;
const ROOF_BAND = 0.06;

async function carModel(id: string): Promise<Object3D> {
  const bytes = readFileSync(new URL(`../../../public/models/${id}.glb`, import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    "",
  );
  const model = gltf.scene.getObjectByName(id)!;
  model.removeFromParent();
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);
  return model;
}

function glassPoints(model: Object3D): Vector3[] {
  const found: Vector3[] = [];
  const toModel = new Matrix4().copy(model.matrixWorld).invert();
  model.traverse((object) => {
    if (!(object instanceof Mesh) || (object.material as Material).name !== "glass") return;
    const matrix = new Matrix4().multiplyMatrices(toModel, object.matrixWorld);
    const position = (object.geometry as BufferGeometry).getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      found.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
    }
  });
  return found;
}

function extents(points: Vector3[]) {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    halfWidth: Math.max(...points.map((p) => Math.abs(p.z))),
  };
}

describe("real car models", () => {
  for (const id of CAR_IDS) {
    describe(`with the ${id}`, async () => {
      const model = await carModel(id);
      const glass = glassPoints(model);
      const roof = Math.max(...glass.map((p) => p.y));
      const windows = extents(glass);
      const roofLine = extents(glass.filter((p) => p.y > roof - ROOF_BAND));
      const driver = model.getObjectByName("driver_seat")!.position.x;
      const layout = cabinLayout(model)!;
      const boxes = furnishedBoxes(model);
      const spot = model.getObjectByName("passenger_seat")!.position;
      const headliner = boxes.reduce((top, box) => (box.max.y > top.max.y ? box : top));

      it("seats the rider behind the driver", () => {
        expect(spot.x).toBeLessThan(driver - DRIVER_SEAT_BACK);
      });

      if (layout.roof) {
        it("seats the rider inside the windows", () => {
          expect(spot.x).toBeGreaterThan(windows.minX);
          expect(Math.abs(spot.z)).toBeLessThan(windows.halfWidth);
        });

        it("keeps the headliner under the roof", () => {
          expect(headliner.min.x).toBeGreaterThanOrEqual(roofLine.minX - 1e-6);
          expect(headliner.max.x).toBeLessThanOrEqual(roofLine.maxX + 1e-6);
          expect(Math.max(-headliner.min.z, headliner.max.z)).toBeLessThanOrEqual(
            roofLine.halfWidth + 1e-6,
          );
        });
      } else {
        it("shows the rider above the belt", () => {
          expect(spot.y + PASSENGER_SHOULDER * PASSENGER_SCALE).toBeGreaterThan(layout.belt);
        });
      }
    });
  }

  describe("with the cabrio", () => {
    it("has the roof down", async () => {
      expect(cabinLayout(await carModel("cabrio"))!.roof).toBeUndefined();
    });
  });
});
