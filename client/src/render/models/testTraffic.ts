import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D } from "three";

export interface FixtureWheels {
  radius: number;
  width: number;
  front: number;
  rear: number;
  halfTrack: number;
}

export const FIXTURE_WHEELS: FixtureWheels = {
  radius: 0.35,
  width: 0.3,
  front: 1.4,
  rear: -1.3,
  halfTrack: 0.8,
};

function wheel(name: string, { radius, width }: FixtureWheels): Group {
  const node = new Group();
  node.name = name;
  const tyre = new Mesh(
    new CylinderGeometry(radius, radius, width, 8).rotateX(Math.PI / 2),
    new MeshStandardMaterial({ name: "tyre", color: "#222222" }),
  );
  tyre.name = name;
  const rim = new Mesh(
    new CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.8, 8).rotateX(Math.PI / 2),
    new MeshStandardMaterial({ name: "tyre", color: "#cccccc" }),
  );
  rim.name = `${name}_1`;
  node.add(tyre, rim);
  return node;
}

export function fixtureTrafficNode(file: string, name: string): Object3D | undefined {
  return file === "traffic" || file === "traffic_pack" ? fixtureTrafficCar(name) : undefined;
}

export function fixtureTrafficCar(variant: string, wheels = FIXTURE_WHEELS): Object3D {
  const car = new Group();
  car.name = variant;
  const body = new Mesh(
    new BoxGeometry(4, 1, 1.8).translate(0, 1, 0),
    new MeshStandardMaterial({ name: "paint_body" }),
  );
  body.name = `${variant}_body`;
  car.add(body);
  for (const side of ["l", "r"] as const) {
    const z = side === "l" ? -wheels.halfTrack : wheels.halfTrack;
    const steer = new Object3D();
    steer.name = `${variant}_steer_f${side}`;
    steer.position.set(wheels.front, wheels.radius, z);
    steer.add(wheel(`${variant}_wheel_f${side}`, wheels));
    const rear = wheel(`${variant}_wheel_r${side}`, wheels);
    rear.position.set(wheels.rear, wheels.radius, z);
    car.add(steer, rear);
  }
  return car;
}
