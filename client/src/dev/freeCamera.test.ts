import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FreeCameraRig,
  applyPoseToCamera,
  evalEasing,
  interpolateKeyframe,
  lookAtAngles,
  poseFromCamera,
  shortestAngleDelta,
  wrapAngle,
  type CameraKeyframe,
} from "./freeCamera.ts";
import type { DevCabPose } from "./positionInfo.ts";

function makeCanvas(): HTMLCanvasElement {
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  return {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
  } as unknown as HTMLCanvasElement;
}

function makeWindow() {
  const listeners = new Map<string, ((event: unknown) => void)[]>();
  const win = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch: (type: string, event: Record<string, unknown>) => {
      for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
    },
  };
  vi.stubGlobal("window", win);
  return win;
}

describe("freeCamera math", () => {
  it("round-trips PerspectiveCamera pose without sign inversion across directions", () => {
    const targets = [
      new Vector3(0, 5, -20),
      new Vector3(20, 8, 0),
      new Vector3(-15, 2, 18),
      new Vector3(12, 24, -10),
    ];
    for (const target of targets) {
      const camera = new PerspectiveCamera(54, 16 / 9, 1, 800);
      camera.position.set(3, 6, -4);
      camera.lookAt(target);
      camera.updateMatrixWorld();

      const beforeDir = new Vector3();
      camera.getWorldDirection(beforeDir);

      const pose = poseFromCamera(camera);
      const restored = new PerspectiveCamera(65, 16 / 9, 1, 800);
      applyPoseToCamera(restored, pose);
      restored.updateMatrixWorld();

      const afterDir = new Vector3();
      restored.getWorldDirection(afterDir);

      expect(restored.position.distanceTo(camera.position)).toBeLessThan(1e-5);
      expect(afterDir.distanceTo(beforeDir)).toBeLessThan(1e-5);
      expect(restored.fov).toBeCloseTo(54, 4);
    }
  });

  it("interpolates yaw along the shortest arc across the ±PI seam", () => {
    const deg = Math.PI / 180;
    const a: CameraKeyframe = { x: 0, y: 5, z: 0, yaw: 170 * deg, pitch: 0, roll: 0, fov: 60 };
    const b: CameraKeyframe = {
      x: 10,
      y: 15,
      z: -20,
      yaw: -170 * deg,
      pitch: -0.2,
      roll: 0.1,
      fov: 40,
    };

    expect(shortestAngleDelta(a.yaw, b.yaw)).toBeCloseTo(20 * deg, 5);
    const mid = interpolateKeyframe(a, b, 0.5, "linear");
    expect(Math.abs(wrapAngle(mid.yaw - Math.PI))).toBeLessThan(1e-5);
    expect(mid.x).toBeCloseTo(5, 5);
    expect(mid.y).toBeCloseTo(10, 5);
    expect(mid.z).toBeCloseTo(-10, 5);
    expect(mid.fov).toBeCloseTo(50, 5);
  });

  it("respects easing boundary values and monotonic progression", () => {
    for (const mode of ["smooth", "linear", "easeIn", "easeOut"] as const) {
      expect(evalEasing(0, mode)).toBe(0);
      expect(evalEasing(1, mode)).toBe(1);
      expect(evalEasing(0.25, mode)).toBeLessThan(evalEasing(0.75, mode));
    }
  });
});

describe("FreeCameraRig lifecycle and modes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves and restores camera near/fov/order on attach/detach and gates keyboard by allowKeyboard", () => {
    const win = makeWindow();
    const camera = new PerspectiveCamera(65, 16 / 9, 1.2, 800);
    camera.position.set(0, 5, 0);
    camera.lookAt(0, 5, -10);
    camera.updateMatrixWorld();

    const rig = new FreeCameraRig();
    rig.setSmoothing(0);
    rig.attach(camera, makeCanvas());
    expect(camera.near).toBeLessThan(1.2);

    // Hold W while allowKeyboard is true -> flies forward (-Z).
    win.dispatch("keydown", { code: "KeyW", altKey: false, metaKey: false, target: null });
    rig.update(camera, 0.1, undefined, true);
    const movedZ = camera.position.z;
    expect(movedZ).toBeLessThan(-1);

    // Flip to Drive Cab mode (allowKeyboard = false) -> camera holds position even if W is pressed.
    rig.update(camera, 0.1, undefined, false);
    win.dispatch("keydown", { code: "KeyW", altKey: false, metaKey: false, target: null });
    rig.update(camera, 0.1, undefined, false);
    expect(camera.position.z).toBeCloseTo(movedZ, 5);

    rig.detach();
    expect(camera.near).toBeCloseTo(1.2, 5);
    expect(camera.fov).toBeCloseTo(65, 5);
    expect(camera.rotation.order).toBe("XYZ");
  });

  it("tracks moving cab from a stationary tripod in track mode", () => {
    makeWindow();
    const camera = new PerspectiveCamera(60, 16 / 9, 1, 800);
    camera.position.set(0, 4, 0);
    camera.lookAt(0, 4, -10);
    camera.updateMatrixWorld();

    const rig = new FreeCameraRig();
    rig.setSmoothing(0);
    rig.attach(camera, makeCanvas());
    rig.setMode("track");

    const cab: DevCabPose = { x: 30, y: 0, z: 0, heading: 0, speedMps: 20, car: "cabbie" };
    rig.update(camera, 0.05, cab, false);

    // Tripod position stays fixed while camera rotates to look east (+X) toward the cab.
    expect(camera.position.x).toBeCloseTo(0, 4);
    expect(camera.position.y).toBeCloseTo(4, 4);
    expect(camera.position.z).toBeCloseTo(0, 4);
    const expected = lookAtAngles(new Vector3(0, 4, 0), new Vector3(30, 1.15, 0));
    expect(camera.rotation.y).toBeCloseTo(expected.yaw, 3);
    expect(camera.rotation.x).toBeCloseTo(expected.pitch, 3);
    rig.detach();
  });

  it("glides from Dolly A to B and fires onDollyComplete once when non-looping", () => {
    makeWindow();
    const camera = new PerspectiveCamera(60, 16 / 9, 1, 800);
    camera.position.set(0, 5, 0);
    camera.lookAt(0, 5, -10);
    camera.updateMatrixWorld();

    const rig = new FreeCameraRig();
    rig.setSmoothing(0);
    rig.attach(camera, makeCanvas());
    rig.captureKeyframe("a");

    camera.position.set(20, 10, -30);
    rig.attach(camera, makeCanvas());
    rig.captureKeyframe("b");

    rig.dolly.duration = 1;
    rig.dolly.easing = "linear";
    rig.dolly.loop = false;
    const onComplete = vi.fn();
    rig.onDollyComplete = onComplete;

    expect(rig.playDolly()).toBe(true);
    for (let i = 0; i < 12; i += 1) {
      rig.update(camera, 0.1, undefined, false);
    }

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(rig.dolly.playing).toBe(false);
    expect(camera.position.x).toBeCloseTo(20, 3);
    expect(camera.position.y).toBeCloseTo(10, 3);
    expect(camera.position.z).toBeCloseTo(-30, 3);
    rig.detach();
  });
});
