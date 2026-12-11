import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { CAMERA_DEFAULTS } from "../cameraParams.ts";
import { EditorCameraController, type CameraCanvasLike } from "./cameraController.ts";
import { computeMinimapViewport, minimapToWorld, worldToMinimap } from "./minimap.ts";

class NoopCanvas implements CameraCanvasLike {
  addEventListener(): void {}
  removeEventListener(): void {}
}

describe("cityEditor minimap coordinates", () => {
  const bounds = { minX: -400, maxX: 400, minY: -300, maxY: 300 };

  it("fits the full city inside the canvas in full mode", () => {
    const vp = computeMinimapViewport(bounds, "full", [120, -45], 450, 240, 10);
    expect(vp.centerX).toBe(0);
    expect(vp.centerY).toBe(0);
    // Max span 800 across 220 usable px
    expect(vp.metresPerPixel).toBeCloseTo(800 / 220);

    const [pxMin, pyMax] = worldToMinimap(vp, [-400, 300]);
    expect(pxMin).toBeCloseTo(10);
    expect(pyMax).toBeGreaterThanOrEqual(10);
  });

  it("centers on camera position and clamps zoom in follow mode", () => {
    const vp = computeMinimapViewport(bounds, "follow", [125, -80], 40, 240);
    expect(vp.centerX).toBe(125);
    expect(vp.centerY).toBe(-80);
    // Clamped to minimum 120m across 240px = 0.5 m/px
    expect(vp.metresPerPixel).toBeCloseTo(0.5);

    const maxed = computeMinimapViewport(bounds, "follow", [0, 0], 5000, 240);
    expect(maxed.metresPerPixel).toBeCloseTo(800 / 240);
  });

  it("round-trips worldToMinimap and minimapToWorld north-up", () => {
    const vp = computeMinimapViewport(bounds, "follow", [50, -30], 360, 240);
    const point: [number, number] = [142.5, 67.25];
    const pixel = worldToMinimap(vp, point);
    // Point is north (+Y) and east (+X) of center, so canvas Y < size/2 and X > size/2
    expect(pixel[0]).toBeGreaterThan(120);
    expect(pixel[1]).toBeLessThan(120);

    const back = minimapToWorld(vp, pixel);
    expect(back[0]).toBeCloseTo(point[0]);
    expect(back[1]).toBeCloseTo(point[1]);
  });

  it("teleports the camera cleanly including switching out of podium mode", () => {
    const camera = new PerspectiveCamera(65, 16 / 9, 0.1, 1000);
    const ctrl = new EditorCameraController(new NoopCanvas(), camera, undefined);
    ctrl.init({ ...CAMERA_DEFAULTS, x: 0, y: 0, h: 35, yaw: 45, pitch: -20 });

    ctrl.setMode(
      "podium",
      {
        origin: { lat: 51.5, lon: -0.1 },
        landmarks: [],
        spawnPoints: [[0, 0]],
      },
      () => 0,
      { width: 1280, height: 720 },
    );
    expect(ctrl.mode).toBe("podium");

    ctrl.teleportTo(185, -240);
    expect(ctrl.mode).toBe("fly");
    expect(ctrl.params.x).toBe(185);
    expect(ctrl.params.y).toBe(-240);
    expect(ctrl.params.h).toBe(35);
    expect(ctrl.params.yaw).toBe(45);
    ctrl.dispose();
  });
});
