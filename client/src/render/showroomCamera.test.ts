import { Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { GARAGE_LAYOUT, placeSet } from "./garageSet.ts";
import { DRIFT_AFTER, ShowroomCamera } from "./showroomCamera.ts";
import {
  PITCH_LIMITS,
  ROOM,
  ZOOM_LIMITS,
  eyeOf,
  orbitFits,
  type SafeArea,
} from "./showroomShots.ts";

const CAB = new Box3(new Vector3(-2.3, 0, -1.1), new Vector3(2.3, 2.2, 1.1));
const WHOLE = { eye: new Vector3(7, 3, 6), target: new Vector3(0, 1.1, 0) };
const WHEEL = { eye: new Vector3(2.4, 0.7, -3.4), target: new Vector3(1.4, 0.45, -0.8) };
const REAR = { eye: new Vector3(-6, 2.5, -4), target: new Vector3(-2.3, 1.1, 0) };
const FRAME = 1 / 60;

function run(camera: ShowroomCamera, seconds: number, drift = false): void {
  for (let t = 0; t < seconds; t += FRAME) camera.step(FRAME, drift);
}

function insideRoom(eye: Vector3): boolean {
  return (
    eye.y > 0 &&
    eye.y < ROOM.height &&
    Math.abs(eye.x) < ROOM.halfLength &&
    Math.abs(eye.z) < ROOM.halfWidth
  );
}

describe("ShowroomCamera", () => {
  describe("when gliding to a shot", () => {
    it("arrives within 0.6 s", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.aim(WHEEL, false);
      run(camera, 0.6);
      expect(camera.eye().distanceTo(WHEEL.eye)).toBeLessThan(1e-6);
    });

    it("starts from where the camera is", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.aim(WHEEL, false);
      expect(camera.eye().distanceTo(WHOLE.eye)).toBeLessThan(1e-6);
    });

    it("retargets mid-glide without a jump", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.aim(WHEEL, false);
      run(camera, 0.2);
      const before = camera.eye();
      camera.aim(REAR, false);
      expect(camera.eye().distanceTo(before)).toBeLessThan(1e-6);
      camera.step(FRAME, false);
      expect(camera.eye().distanceTo(before)).toBeLessThan(0.15 * before.distanceTo(REAR.eye));
      run(camera, 0.6);
      expect(camera.eye().distanceTo(REAR.eye)).toBeLessThan(1e-6);
    });
  });

  describe("when the free area changes", () => {
    it("glides to the new frame", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.reframe(REAR, false);
      expect(camera.eye().distanceTo(WHOLE.eye)).toBeLessThan(1e-6);
      run(camera, 0.6);
      expect(camera.eye().distanceTo(REAR.eye)).toBeLessThan(1e-6);
    });

    it("retargets a running glide", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.aim(WHEEL, false);
      run(camera, 0.2);
      const before = camera.eye();
      camera.reframe(REAR, false);
      expect(camera.eye().distanceTo(before)).toBeLessThan(1e-6);
      run(camera, 0.6);
      expect(camera.eye().distanceTo(REAR.eye)).toBeLessThan(1e-6);
    });

    describe("after a drag", () => {
      it("keeps the player's view", () => {
        const camera = new ShowroomCamera(WHOLE, CAB);
        camera.drag(40, 10);
        const before = camera.eye();
        camera.reframe(REAR, false);
        run(camera, 0.6);
        expect(camera.eye().distanceTo(before)).toBeLessThan(1e-6);
      });
    });
  });

  describe("moved", () => {
    it("is set by a drag", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.drag(40, 0);
      expect(camera.moved).toBe(true);
    });

    it("is set by a zoom", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.zoom(1.2);
      expect(camera.moved).toBe(true);
    });

    it("is cleared by the next shot", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.drag(40, 0);
      camera.aim(WHOLE, false);
      expect(camera.moved).toBe(false);
    });

    describe("without player input", () => {
      it("stays clear", () => {
        const camera = new ShowroomCamera(WHOLE, CAB);
        run(camera, DRIFT_AFTER + 1, true);
        expect(camera.moved).toBe(false);
      });
    });
  });

  describe("with a cut", () => {
    it("jumps to the shot at once", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.aim(REAR, true);
      expect(camera.eye().distanceTo(REAR.eye)).toBeLessThan(1e-6);
    });
  });

  describe("when dragged past the limits", () => {
    it("stops above the floor", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.drag(0, -1e5);
      expect(camera.orbit.pitch).toBe(PITCH_LIMITS.min);
      expect(camera.eye().y).toBeGreaterThan(0);
    });

    it("stops at the top", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.drag(0, 1e5);
      expect(camera.orbit.pitch).toBe(PITCH_LIMITS.max);
    });

    it("stays inside the walls all round", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      camera.zoom(1e3);
      for (let turn = 0; turn < 36; turn++) {
        camera.drag(30, 0);
        expect(insideRoom(camera.eye()), `turn ${turn}`).toBe(true);
      }
    });

    it("keeps out of the set all round", () => {
      const set = placeSet(GARAGE_LAYOUT);
      const camera = new ShowroomCamera(WHOLE, CAB);
      for (let turn = 0; turn < 360; turn++) {
        camera.drag(3, 0);
        camera.zoom(1e3);
        const { x, z } = camera.eye();
        const inside = set.filter(
          (piece) => Math.abs(x - piece.x) < piece.halfX && Math.abs(z - piece.z) < piece.halfZ,
        );
        expect(
          inside.map(({ item }) => item),
          `turn ${turn}`,
        ).toEqual([]);
      }
    });

    it("keeps out of the cab", () => {
      const camera = new ShowroomCamera(WHEEL, CAB);
      for (let turn = 0; turn < 36; turn++) {
        camera.drag(30, 0);
        expect(CAB.containsPoint(camera.eye()), `turn ${turn}`).toBe(false);
      }
    });
  });

  describe("when zoomed past the limits", () => {
    it("stops at the far limit", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      const shot = camera.orbit.distance;
      camera.zoom(1.2);
      expect(camera.orbit.distance).toBeCloseTo(shot * 1.2);
      camera.zoom(10);
      expect(camera.orbit.distance).toBeCloseTo(shot * ZOOM_LIMITS.max);
    });

    it("stops at the near limit", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      const shot = camera.orbit.distance;
      camera.zoom(0.01);
      expect(camera.orbit.distance).toBeCloseTo(shot * ZOOM_LIMITS.min);
    });
  });

  describe("with the distance capped by the room", () => {
    const aspect = 390 / 844;
    const safe: SafeArea = { left: 0, right: 0, top: 0.2, bottom: 0.35 };
    const limo = new Box3(new Vector3(-3.3, 0, -1.05), new Vector3(3.3, 1.8, 1.05));
    const side = { target: new Vector3(0, 0.9, 0), yaw: Math.PI / 2, pitch: 0.17, distance: 12 };

    it("raises the camera to fit the cab", () => {
      const director = new ShowroomCamera({ eye: eyeOf(side), target: side.target }, limo);
      director.fits = (orbit) => orbitFits(orbit, limo, aspect, safe);
      expect(director.orbit.distance).toBeLessThan(side.distance);
      expect(director.orbit.pitch).toBeGreaterThan(side.pitch);
      expect(orbitFits(director.orbit, limo, aspect, safe)).toBe(true);
    });
  });

  describe("when left alone", () => {
    it("drifts after four seconds", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      const yaw = camera.orbit.yaw;
      run(camera, DRIFT_AFTER - 0.1, true);
      expect(camera.orbit.yaw).toBe(yaw);
      run(camera, 1, true);
      expect(camera.orbit.yaw).toBeGreaterThan(yaw);
    });

    it("holds still without drift", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      const yaw = camera.orbit.yaw;
      run(camera, DRIFT_AFTER * 2, false);
      expect(camera.orbit.yaw).toBe(yaw);
    });

    it("waits again after a nudge", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      run(camera, DRIFT_AFTER - 0.5, true);
      camera.nudge();
      const yaw = camera.orbit.yaw;
      run(camera, 1, true);
      expect(camera.orbit.yaw).toBe(yaw);
    });

    it("waits again after a drag", () => {
      const camera = new ShowroomCamera(WHOLE, CAB);
      run(camera, DRIFT_AFTER + 1, true);
      camera.drag(1, 0);
      const yaw = camera.orbit.yaw;
      run(camera, DRIFT_AFTER - 0.1, true);
      expect(camera.orbit.yaw).toBe(yaw);
    });
  });
});
