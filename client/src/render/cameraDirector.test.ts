import {
  BoxGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Vector3,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CameraView } from "../game/cameraView.ts";
import { CameraDirector } from "./cameraDirector.ts";
import type { CameraObstacles, Point3 } from "./cameraObstacles.ts";
import type { ShotDriver } from "./driverShot.ts";
import { JUGGERNAUT_CAMERA_HEIGHT } from "./juggernautMorph.ts";

const PARKED = { speed: 0, forward: 0, lateral: 0 };

const FRAME = 1 / 60;
const pose = { x: 10, y: 20, z: 2, heading: 0.7 };
let reducedMotion = false;

interface Rig {
  root: Group;
  height: number;
  model: Group;
  chassis: Group;
  body: Mesh<BoxGeometry, MeshBasicMaterial>;
  glass: Mesh;
  figure: Group;
  driver: LookingDriver;
  steering: Object3D;
}

class LookingDriver implements ShotDriver {
  readonly target = new Vector3();
  amount = 0;

  look(target: Vector3, amount: number): void {
    this.target.copy(target);
    this.amount = amount;
  }

  lookAhead(): void {
    this.amount = 0;
  }
}

function buildRig(height = 2.2): Rig {
  const root = new Group();
  const model = new Group();
  const chassis = new Group();
  chassis.name = "chassis";
  chassis.position.y = 0.55;
  const frame = new Group();
  frame.position.y = -0.55;
  const glass = new Mesh(new BoxGeometry(2.3, 0.8, 1.7), new MeshBasicMaterial({ name: "glass" }));
  glass.position.set(-0.45, 1.6, 0);
  const seat = new Object3D();
  seat.name = "driver_seat";
  seat.position.set(0.1, 1, 0.42);
  const figure = new Group();
  figure.name = "persona";
  const passenger = new Object3D();
  seat.add(figure, passenger);
  const steering = new Object3D();
  steering.name = "steering_wheel";
  steering.position.set(0.52, 1.32, 0.42);
  const body = new Mesh(new BoxGeometry(4, 1, 1.9), new MeshBasicMaterial({ name: "paint" }));
  frame.add(glass, seat, body, steering);
  chassis.add(frame);
  model.add(chassis);
  root.add(model);
  root.position.set(10, 2, -20);
  root.rotation.y = 0.7;
  const driver = new LookingDriver();
  return { root, height, model, chassis, body, glass, figure, driver, steering };
}

function director(view: CameraView) {
  const camera = new PerspectiveCamera(65, 1, 1, 1000);
  return { camera, director: new CameraDirector(camera, view) };
}

function forwardOf(camera: PerspectiveCamera): Vector3 {
  camera.updateMatrixWorld();
  return camera.getWorldDirection(new Vector3());
}

function cabForward(rig: Rig): Vector3 {
  rig.root.updateMatrixWorld(true);
  return new Vector3(1, 0, 0).transformDirection(rig.chassis.matrixWorld);
}

function rollOf(camera: PerspectiveCamera): number {
  return Math.asin(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y);
}

function settle(cameraDirector: CameraDirector, rig: Rig, frames = 120) {
  for (let i = 0; i < frames; i++) cameraDirector.update(rig, pose, PARKED, FRAME, false);
}

function placed(view: CameraView, height?: number): Vector3 {
  const { camera, director: cameraDirector } = director(view);
  cameraDirector.update(buildRig(height), pose, PARKED, FRAME, false);
  return camera.position.clone();
}

beforeEach(() => {
  reducedMotion = false;
  vi.stubGlobal("window", {
    matchMedia: () => ({
      get matches() {
        return reducedMotion;
      },
    }),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("CameraDirector chase views", () => {
  it("sits further behind in far", () => {
    expect(placed("far").x).toBeLessThan(placed("close").x);
    expect(placed("further").x).toBeLessThan(placed("far").x);
  });

  it("sits higher in far", () => {
    expect(placed("far").y).toBeGreaterThan(placed("close").y);
    expect(placed("further").y).toBeGreaterThan(placed("far").y);
  });

  describe("with a double-decker", () => {
    it("backs off and rises", () => {
      expect(placed("close", 3.5).x).toBeLessThan(placed("close").x);
      expect(placed("close", 3.5).y).toBeGreaterThan(placed("close").y);
    });

    it("smoothly transitions chase camera to JUGGERNAUT_CAMERA_HEIGHT and back", () => {
      const rig = buildRig();
      const { camera, director: cameraDirector } = director("close");
      const atRest = { x: pose.x, y: pose.y, z: pose.z, heading: 0 };
      for (let i = 0; i < 60; i++) cameraDirector.update(rig, atRest, PARKED, FRAME, false);
      const cabPos = camera.position.clone();

      for (let i = 0; i < 60; i++) {
        cameraDirector.update(rig, atRest, PARKED, FRAME, false, {
          height: JUGGERNAUT_CAMERA_HEIGHT,
          bus: true,
        });
      }
      expect(camera.position.x).toBeLessThan(cabPos.x);
      expect(camera.position.y).toBeGreaterThan(cabPos.y);

      for (let i = 0; i < 90; i++) {
        cameraDirector.update(rig, atRest, PARKED, FRAME, false, {
          height: rig.height,
          bus: false,
        });
      }
      expect(camera.position.distanceTo(cabPos)).toBeLessThan(0.05);
    });
  });
});

describe("CameraDirector mounted views", () => {
  it("moves hood and cockpit views onto the upper deck when morphed into the bus", () => {
    for (const view of ["hood", "cockpit"] as const) {
      const rig = buildRig();
      rig.root.position.set(pose.x, pose.z, -pose.y);
      rig.root.updateMatrixWorld(true);
      const { camera, director: cameraDirector } = director(view);
      cameraDirector.update(rig, pose, PARKED, FRAME, false, {
        height: JUGGERNAUT_CAMERA_HEIGHT,
        bus: true,
      });
      const localEye = rig.root.worldToLocal(camera.position.clone());
      expect(localEye.x).toBeGreaterThan(4.6);
      expect(localEye.y).toBeGreaterThan(3.0);
    }
  });
  it("puts hood ahead of the windscreen", () => {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director("hood");
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    const expected = new Vector3(0.95, 1.55, 0).applyMatrix4(rig.root.matrixWorld);
    expect(camera.position.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it("puts cockpit at the driver's eyes", () => {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director("cockpit");
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    const expected = new Vector3(-0.1, 1.84, 0.42).applyMatrix4(rig.root.matrixWorld);
    expect(camera.position.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it("looks along the cab's heading", () => {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director("hood");
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    expect(forwardOf(camera).distanceTo(cabForward(rig))).toBeLessThan(1e-6);
  });

  describe("when the body pitches", () => {
    it("follows with mild smoothing", () => {
      const rig = buildRig();
      const { camera, director: cameraDirector } = director("hood");
      cameraDirector.update(rig, pose, PARKED, FRAME, false);
      rig.chassis.rotation.set(0, 0, 0.2);
      cameraDirector.update(rig, pose, PARKED, FRAME, false);
      const lagging = forwardOf(camera).y;
      expect(lagging).toBeGreaterThan(0);
      expect(lagging).toBeLessThan(cabForward(rig).y * 0.5);
      for (let i = 0; i < 120; i++) cameraDirector.update(rig, pose, PARKED, FRAME, false);
      expect(forwardOf(camera).distanceTo(cabForward(rig))).toBeLessThan(1e-3);
    });

    it("stays level with reduced motion", () => {
      reducedMotion = true;
      const rig = buildRig();
      rig.chassis.rotation.set(0, 0, 0.2);
      const { camera, director: cameraDirector } = director("hood");
      cameraDirector.update(rig, pose, PARKED, FRAME, false);
      expect(forwardOf(camera).y).toBeCloseTo(0, 6);
    });
  });

  describe("when the cab rests on flat ground", () => {
    it("keeps the horizon level", () => {
      for (const view of ["hood", "cockpit"] as const) {
        const rig = buildRig();
        const { camera, director: cameraDirector } = director(view);
        settle(cameraDirector, rig);
        expect(Math.abs(rollOf(camera))).toBeLessThan(1e-6);
      }
    });
  });

  describe("when the road is cambered", () => {
    it("keeps the horizon level", () => {
      const rig = buildRig();
      rig.model.rotation.x = 0.08;
      const { camera, director: cameraDirector } = director("hood");
      settle(cameraDirector, rig);
      expect(Math.abs(rollOf(camera))).toBeLessThan(0.035);
    });
  });

  describe("when the body leans in a turn", () => {
    it("leans less than the body", () => {
      const rig = buildRig();
      rig.chassis.rotation.x = 0.1;
      const { camera, director: cameraDirector } = director("hood");
      settle(cameraDirector, rig);
      expect(Math.abs(rollOf(camera))).toBeGreaterThan(0.02);
      expect(Math.abs(rollOf(camera))).toBeLessThan(0.08);
    });

    it("caps the roll near 3 degrees", () => {
      const rig = buildRig();
      rig.chassis.rotation.x = 0.22;
      const { camera, director: cameraDirector } = director("hood");
      settle(cameraDirector, rig);
      expect(Math.abs(rollOf(camera))).toBeLessThan(0.055);
    });
  });

  describe("when the cab spins", () => {
    it("keeps facing the heading", () => {
      for (const view of ["hood", "cockpit"] as const) {
        const rig = buildRig();
        const steady = director(view);
        settle(steady.director, rig, 1);
        const spinning = director(view);
        rig.root.rotation.y = pose.heading + 2.4;
        settle(spinning.director, rig, 1);
        expect(forwardOf(spinning.camera).distanceTo(forwardOf(steady.camera))).toBeLessThan(1e-6);
        expect(spinning.camera.position.distanceTo(steady.camera.position)).toBeLessThan(1e-6);
      }
    });

    it("keeps the cockpit trimmed", () => {
      const rig = buildRig();
      const { director: cameraDirector } = director("cockpit");
      rig.root.rotation.y = pose.heading + 2.4;
      cameraDirector.update(rig, pose, PARKED, FRAME, false);
      cameraDirector.settle();
      expect(cameraDirector.seated).toBe(true);
      expect(rig.figure.visible).toBe(false);
    });
  });

  it("dips the cockpit view below the hood", () => {
    const rig = buildRig();
    const hood = director("hood");
    const cockpit = director("cockpit");
    settle(hood.director, rig, 1);
    settle(cockpit.director, rig, 1);
    expect(forwardOf(cockpit.camera).y).toBeLessThan(forwardOf(hood.camera).y - 0.05);
  });

  describe("when the cab turns at speed", () => {
    function turn(view: CameraView) {
      const rig = buildRig();
      const { camera, director: cameraDirector } = director(view);
      for (let i = 0; i < 120; i++) {
        cameraDirector.update(
          rig,
          { ...pose, heading: pose.heading + 0.02 * i },
          { speed: 15, forward: 15, lateral: 18 },
          FRAME,
          false,
        );
      }
      return rollOf(camera);
    }

    it("leans a chase view out of the turn", () => {
      expect(Math.abs(turn("close"))).toBeGreaterThan(0.02);
    });

    it("keeps the mounted hood level", () => {
      expect(Math.abs(turn("hood"))).toBeLessThan(1e-6);
    });
  });

  it("widens the view a little with speed", () => {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director("hood");
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    const still = camera.fov;
    for (let i = 0; i < 120; i++)
      cameraDirector.update(rig, pose, { ...PARKED, speed: 45 }, FRAME, false);
    expect(camera.fov - still).toBeGreaterThan(2);
    expect(camera.fov - still).toBeLessThan(8);
  });
});

describe("CameraDirector own cab trim", () => {
  function frameIn(cameraDirector: CameraDirector, rig: Rig) {
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    cameraDirector.settle();
  }

  it("hides glass and driver in cockpit", () => {
    const rig = buildRig();
    const { director: cameraDirector } = director("cockpit");
    frameIn(cameraDirector, rig);
    expect([rig.glass.visible, rig.figure.visible]).toEqual([false, false]);
  });

  it("shows the body from inside in cockpit", () => {
    const rig = buildRig();
    const paint = rig.body.material;
    const { director: cameraDirector } = director("cockpit");
    frameIn(cameraDirector, rig);
    expect((rig.body.material as MeshBasicMaterial).side).toBe(DoubleSide);
    expect(paint.side).toBe(FrontSide);
    cameraDirector.view = "close";
    frameIn(cameraDirector, rig);
    expect(rig.body.material).toBe(paint);
  });

  it("keeps the cab whole on the hood", () => {
    const rig = buildRig();
    const { director: cameraDirector } = director("hood");
    frameIn(cameraDirector, rig);
    expect([rig.glass.visible, rig.figure.visible]).toEqual([true, true]);
  });

  it("restores the cab in a chase view", () => {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director("cockpit");
    frameIn(cameraDirector, rig);
    cameraDirector.view = "close";
    frameIn(cameraDirector, rig);
    expect([rig.glass.visible, rig.figure.visible]).toEqual([true, true]);
    expect(camera.near).toBe(1);
  });

  describe("when disposed", () => {
    it("releases the inside materials", () => {
      const rig = buildRig();
      const paint = rig.body.material;
      const { director: cameraDirector } = director("cockpit");
      frameIn(cameraDirector, rig);
      const inside = rig.body.material as MeshBasicMaterial;
      const released = vi.fn();
      inside.addEventListener("dispose", released);
      cameraDirector.dispose();
      expect(rig.body.material).toBe(paint);
      expect(released).toHaveBeenCalledOnce();
    });
  });

  describe("with a chase view", () => {
    it("releases on dispose", () => {
      const rig = buildRig();
      const { director: cameraDirector } = director("cockpit");
      frameIn(cameraDirector, rig);
      const released = vi.fn();
      (rig.body.material as MeshBasicMaterial).addEventListener("dispose", released);
      cameraDirector.view = "close";
      frameIn(cameraDirector, rig);
      cameraDirector.dispose();
      expect(released).toHaveBeenCalledOnce();
      cameraDirector.view = "cockpit";
      frameIn(cameraDirector, buildRig());
      expect(released).toHaveBeenCalledOnce();
    });
  });

  it("hides everything on the seat", () => {
    const rig = buildRig();
    const { director: cameraDirector } = director("cockpit");
    frameIn(cameraDirector, rig);
    const seat = rig.figure.parent!;
    expect(seat.children.every((child) => !child.visible)).toBe(true);
  });

  it("shows a wheel rim in cockpit only", () => {
    const rig = buildRig();
    const { director: cameraDirector } = director("cockpit");
    frameIn(cameraDirector, rig);
    const rim = () => rig.steering.children[0];
    expect(rim()?.visible).toBe(true);
    cameraDirector.view = "hood";
    frameIn(cameraDirector, rig);
    expect(rim()?.visible).toBe(false);
  });

  describe("when disposed with a rim", () => {
    it("removes the rim", () => {
      const rig = buildRig();
      const { director: cameraDirector } = director("cockpit");
      frameIn(cameraDirector, rig);
      cameraDirector.dispose();
      expect(rig.steering.children).toHaveLength(0);
    });
  });

  describe("when a moment pulls the camera out", () => {
    it("shows the whole cab", () => {
      const rig = buildRig();
      const { camera, director: cameraDirector } = director("cockpit");
      frameIn(cameraDirector, rig);
      cameraDirector.update(rig, pose, PARKED, FRAME, false);
      camera.position.x += 5;
      cameraDirector.settle();
      expect([rig.glass.visible, rig.figure.visible]).toEqual([true, true]);
    });
  });
});

describe("CameraDirector driver shot", () => {
  const GLIDE_FRAMES = Math.ceil(1.4 / FRAME) + 1;

  function cabLocal(rig: Rig, camera: PerspectiveCamera): Vector3 {
    rig.root.updateMatrixWorld(true);
    return rig.root.worldToLocal(camera.position.clone());
  }

  function shotOf(view: CameraView) {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director(view);
    settle(cameraDirector, rig, 30);
    const arrived = vi.fn();
    cameraDirector.frameDriver(arrived);
    return { rig, camera, cameraDirector, arrived };
  }

  it("starts from the current camera", () => {
    const steady = director("close");
    const { camera, cameraDirector, rig } = shotOf("close");
    settle(steady.director, rig, 30);
    settle(steady.director, rig, 1);
    settle(cameraDirector, rig, 1);
    expect(camera.position.distanceTo(steady.camera.position)).toBeLessThan(1e-9);
    expect(camera.fov).toBeCloseTo(steady.camera.fov, 9);
  });

  it("arrives at the driver's window", () => {
    const { camera, cameraDirector, rig, arrived } = shotOf("close");
    settle(cameraDirector, rig, GLIDE_FRAMES - 1);
    expect(arrived).not.toHaveBeenCalled();
    settle(cameraDirector, rig, 1);
    expect(arrived).toHaveBeenCalledOnce();
    const local = cabLocal(rig, camera);
    expect(local.z).toBeGreaterThan(2);
    expect(local.x).toBeGreaterThan(0.5);
    expect(camera.fov).toBeCloseTo(38, 6);
    settle(cameraDirector, rig, 60);
    expect(arrived).toHaveBeenCalledOnce();
  });

  it("never passes through the cab", () => {
    const { camera, cameraDirector, rig } = shotOf("close");
    for (let i = 0; i < GLIDE_FRAMES; i++) {
      settle(cameraDirector, rig, 1);
      const { x, y, z } = cabLocal(rig, camera);
      expect(Math.abs(x) < 2.1 && y < 2.2 && Math.abs(z) < 1).toBe(false);
    }
  });

  it("turns the driver to the camera", () => {
    const { camera, cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, GLIDE_FRAMES);
    expect(rig.driver.amount).toBe(1);
    expect(rig.driver.target.distanceTo(camera.position)).toBeLessThan(1e-9);
  });

  it("keeps the head ahead at first", () => {
    const { cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, 1);
    expect(rig.driver.amount).toBe(0);
  });

  it("holds the shot while the cab moves", () => {
    const { camera, cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, GLIDE_FRAMES);
    const before = cabLocal(rig, camera);
    rig.root.position.x += 3;
    for (let i = 0; i < 3; i++)
      cameraDirector.update(rig, { ...pose, x: pose.x + 3 }, PARKED, FRAME, false);
    expect(cabLocal(rig, camera).distanceTo(before)).toBeLessThan(1e-6);
  });

  it("releases back to the chase", () => {
    const { camera, cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, GLIDE_FRAMES);
    cameraDirector.releaseDriver();
    settle(cameraDirector, rig, 1);
    expect(cameraDirector.framingDriver).toBe(false);
    expect(rig.driver.amount).toBe(0);
    expect(cabLocal(rig, camera).x).toBeLessThan(-5);
    expect(camera.fov).toBeCloseTo(50, 6);
  });

  it("opens the windows only for the shot", () => {
    const { cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, 1);
    cameraDirector.settle();
    expect(rig.glass.visible).toBe(false);
    cameraDirector.releaseDriver();
    settle(cameraDirector, rig, 1);
    cameraDirector.settle();
    expect(rig.glass.visible).toBe(true);
  });

  it("plays again on the next shift end", () => {
    const { cameraDirector, rig } = shotOf("close");
    settle(cameraDirector, rig, GLIDE_FRAMES);
    cameraDirector.releaseDriver();
    settle(cameraDirector, rig, 30);
    const again = vi.fn();
    cameraDirector.frameDriver(again);
    settle(cameraDirector, rig, 2);
    expect(again).not.toHaveBeenCalled();
    settle(cameraDirector, rig, GLIDE_FRAMES);
    expect(again).toHaveBeenCalledOnce();
  });

  describe("with the cockpit view", () => {
    it("leaves through the driver's window", () => {
      const { camera, cameraDirector, rig } = shotOf("cockpit");
      for (let i = 0; i < GLIDE_FRAMES; i++) {
        settle(cameraDirector, rig, 1);
        const { x, z } = cabLocal(rig, camera);
        if (Math.abs(z) < 1) expect(x).toBeLessThan(0.15);
      }
    });

    it("shows the driver at the shot", () => {
      const { camera, cameraDirector, rig } = shotOf("cockpit");
      cameraDirector.settle();
      expect(rig.figure.visible).toBe(false);
      settle(cameraDirector, rig, GLIDE_FRAMES);
      cameraDirector.settle();
      expect([rig.glass.visible, rig.figure.visible]).toEqual([false, true]);
      expect(cabLocal(rig, camera).z).toBeGreaterThan(2);
    });
  });

  describe("with a wall at the driver's window", () => {
    it("shoots from the passenger side", () => {
      const right = { x: Math.sin(pose.heading), y: -Math.cos(pose.heading) };
      const wall = {
        clearFraction: (from: Point3, to: Point3) =>
          (to.x - from.x) * right.x + (to.y - from.y) * right.y > 0 ? 0.2 : 1,
        pushOut: () => undefined,
      } as unknown as CameraObstacles;
      const rig = buildRig();
      const camera = new PerspectiveCamera(65, 1, 1, 1000);
      const cameraDirector = new CameraDirector(camera, "close", undefined, wall);
      settle(cameraDirector, rig, 30);
      cameraDirector.frameDriver(() => undefined);
      settle(cameraDirector, rig, GLIDE_FRAMES);
      expect(cabLocal(rig, camera).z).toBeLessThan(-1.5);
      expect(rig.driver.target.distanceTo(camera.position)).toBeLessThan(1e-9);
    });
  });

  describe("with reduced motion", () => {
    it("cuts to the shot at once", () => {
      reducedMotion = true;
      const { camera, cameraDirector, rig, arrived } = shotOf("close");
      settle(cameraDirector, rig, 1);
      expect(arrived).toHaveBeenCalledOnce();
      expect(cabLocal(rig, camera).z).toBeGreaterThan(2);
      expect(rig.driver.amount).toBe(1);
    });
  });
});

describe("CameraDirector impact jolts", () => {
  function shoved(view: CameraView): number {
    const rig = buildRig();
    const { camera, director: cameraDirector } = director(view);
    settle(cameraDirector, rig);
    const rest = camera.position.clone();
    cameraDirector.jolt(0.5, 0);
    cameraDirector.update(rig, pose, PARKED, FRAME, false);
    return camera.position.distanceTo(rest);
  }

  describe("with a chase view", () => {
    it("shoves the camera", () => {
      expect(shoved("close")).toBeGreaterThan(0.3);
    });
  });

  describe("with a mounted view", () => {
    it("stays on its mount", () => {
      expect(shoved("hood")).toBeLessThan(1e-6);
      expect(shoved("cockpit")).toBeLessThan(1e-6);
    });
  });
});
