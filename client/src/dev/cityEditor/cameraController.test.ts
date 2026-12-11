import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { CAMERA_DEFAULTS } from "../cameraParams.ts";
import { EditorCameraController, type CameraCanvasLike } from "./cameraController.ts";

class FakeEventTarget implements EventTarget {
  private readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (!listener) return;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null): void {
    if (!listener) return;
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: Event): boolean {
    for (const listener of this.listeners.get(event.type) ?? []) {
      if (typeof listener === "function") listener(event);
      else listener.handleEvent(event);
    }
    return true;
  }
}

class FakeCanvas extends FakeEventTarget implements CameraCanvasLike {
  private readonly captures = new Set<number>();

  setPointerCapture(pointerId: number): void {
    this.captures.add(pointerId);
  }

  releasePointerCapture(pointerId: number): void {
    this.captures.delete(pointerId);
  }

  hasPointerCapture(pointerId: number): boolean {
    return this.captures.has(pointerId);
  }
}

function dispatchFake(target: FakeEventTarget, type: string, props: Record<string, unknown>): void {
  target.dispatchEvent({
    type,
    preventDefault() {},
    ...props,
  } as unknown as Event);
}

describe("EditorCameraController", () => {
  it("flies with WASD+QE and applies 4x Shift boost matching camera.html", () => {
    const canvas = new FakeCanvas();
    const keyTarget = new FakeEventTarget();
    const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 1000);
    const ctrl = new EditorCameraController(canvas, camera, keyTarget);
    ctrl.init({ ...CAMERA_DEFAULTS, x: 10, y: 20, h: 40, yaw: 0, pitch: -20 });

    dispatchFake(keyTarget, "keydown", {
      code: "KeyW",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
    });
    ctrl.step(0.5, () => 5);
    expect(ctrl.params.x).toBeCloseTo(25);
    expect(ctrl.params.y).toBeCloseTo(20);
    expect(camera.position.y).toBeCloseTo(45);

    dispatchFake(keyTarget, "keydown", {
      code: "ShiftLeft",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
    });
    dispatchFake(keyTarget, "keydown", {
      code: "KeyE",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
    });
    ctrl.step(0.5, () => 5);
    // Boosted 4 * 30 * 0.5 = 60 m forward and 60 m up
    expect(ctrl.params.x).toBeCloseTo(85);
    expect(ctrl.params.h).toBeCloseTo(100);
    ctrl.dispose();
  });

  it("steers on left-drag after 3px threshold and blocks steering while gizmo is dragging", () => {
    const canvas = new FakeCanvas();
    const keyTarget = new FakeEventTarget();
    const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 1000);
    const ctrl = new EditorCameraController(canvas, camera, keyTarget);
    ctrl.init({ ...CAMERA_DEFAULTS, yaw: 0, pitch: 0 });

    dispatchFake(canvas, "pointerdown", {
      button: 0,
      altKey: false,
      clientX: 100,
      clientY: 100,
      pointerId: 1,
    });
    dispatchFake(canvas, "pointermove", { clientX: 101, clientY: 101, movementX: 1, movementY: 1 });
    expect(ctrl.params.yaw).toBe(0);
    expect(ctrl.params.pitch).toBe(0);

    dispatchFake(canvas, "pointermove", {
      clientX: 110,
      clientY: 105,
      movementX: 10,
      movementY: 5,
    });
    expect(ctrl.params.yaw).toBeCloseTo(-2);
    expect(ctrl.params.pitch).toBeCloseTo(-1);

    ctrl.setGizmoDraggingGuard(() => true);
    dispatchFake(canvas, "pointermove", {
      clientX: 140,
      clientY: 120,
      movementX: 30,
      movementY: 15,
    });
    expect(ctrl.params.yaw).toBeCloseTo(-2);
    expect(ctrl.params.pitch).toBeCloseTo(-1);

    dispatchFake(canvas, "pointerup", { pointerId: 1 });
    ctrl.dispose();
  });

  it("ignores modifier chords like Cmd+S and Ctrl+D so movement keys never stick", () => {
    const canvas = new FakeCanvas();
    const keyTarget = new FakeEventTarget();
    const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 1000);
    const ctrl = new EditorCameraController(canvas, camera, keyTarget);
    ctrl.init({ ...CAMERA_DEFAULTS, x: 0, y: 0, yaw: 0 });

    dispatchFake(keyTarget, "keydown", {
      code: "KeyS",
      metaKey: true,
      ctrlKey: false,
      altKey: false,
    });
    dispatchFake(keyTarget, "keydown", {
      code: "KeyD",
      metaKey: false,
      ctrlKey: true,
      altKey: false,
    });
    ctrl.step(1, () => 0);

    expect(ctrl.params.x).toBe(0);
    expect(ctrl.params.y).toBe(0);
    ctrl.dispose();
  });

  it("preserves topdown pan (x, y) when returning to fly while restoring fly h/yaw/pitch", () => {
    const canvas = new FakeCanvas();
    const keyTarget = new FakeEventTarget();
    const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 1000);
    const ctrl = new EditorCameraController(canvas, camera, keyTarget);
    ctrl.init({ ...CAMERA_DEFAULTS, x: 10, y: 20, h: 35, yaw: 45, pitch: -18, fov: 60 });

    ctrl.setMode("topdown");
    expect(ctrl.params.pitch).toBe(-89);

    dispatchFake(keyTarget, "keydown", {
      code: "KeyW",
      metaKey: false,
      ctrlKey: false,
      altKey: false,
    });
    ctrl.step(1, () => 0);
    const pannedY = ctrl.params.y;
    expect(pannedY).toBeGreaterThan(20);

    ctrl.setMode("fly");
    expect(ctrl.params.x).toBe(10);
    expect(ctrl.params.y).toBe(pannedY);
    expect(ctrl.params.h).toBe(35);
    expect(ctrl.params.yaw).toBe(45);
    expect(ctrl.params.pitch).toBe(-18);
    expect(ctrl.params.fov).toBe(60);
    ctrl.dispose();
  });
});
