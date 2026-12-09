import { PerspectiveCamera, Scene, Vector2, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DevBridge, type DevSceneHandle } from "./devBridge.ts";
import {
  formatCompactCount,
  formatHudStrip,
  formatStatsCopyText,
  totalGpuMs,
  type RenderTelemetry,
} from "./perfStats.ts";

function fakeHandle(kind: "level" | "garage"): DevSceneHandle {
  const renderer = {
    info: {
      render: { calls: 42, triangles: 125_400, lines: 0, points: 0 },
      memory: { geometries: 18, textures: 9 },
      programs: [{}, {}],
    },
    getPixelRatio: () => 1.5,
    getDrawingBufferSize: (out: Vector2) => out.set(1920, 1080),
    getContext: () => null,
  } as unknown as WebGLRenderer;

  return {
    kind,
    canvas: { width: 1920, height: 1080 } as unknown as HTMLCanvasElement,
    renderer,
    scene: new Scene(),
    camera: new PerspectiveCamera(65, 16 / 9, 1, 500),
    profile: "desktop",
  };
}

describe("perfStats helpers", () => {
  it("sums finite GPU pass timings and returns undefined when missing", () => {
    expect(totalGpuMs(undefined)).toBeUndefined();
    expect(totalGpuMs({})).toBeUndefined();
    expect(totalGpuMs({ scene: 2.5, bloom: 1.25, output: 0.75 })).toBeCloseTo(4.5, 5);
  });

  it("formats compact counts and HUD / copy summaries", () => {
    expect(formatCompactCount(450)).toBe("450");
    expect(formatCompactCount(142_000)).toBe("142.0k");
    expect(formatCompactCount(1_250_000)).toBe("1.25M");

    const inactive: RenderTelemetry = {
      active: false,
      fps1s: 0,
      fps10s: 0,
      frameMs: 0,
      p95Ms: 0,
      calls: 0,
      triangles: 0,
      lines: 0,
      points: 0,
      geometries: 0,
      textures: 0,
      programs: 0,
      dpr: 1,
      drawWidth: 0,
      drawHeight: 0,
      history: [],
    };
    expect(formatHudStrip(inactive)).toBe("No active 3D scene");

    const active: RenderTelemetry = {
      ...inactive,
      active: true,
      kind: "level",
      profile: "desktop",
      fps1s: 60.2,
      fps10s: 59.8,
      frameMs: 16.4,
      p95Ms: 17.8,
      calls: 84,
      triangles: 142_000,
      lines: 2400,
      geometries: 30,
      textures: 12,
      programs: 5,
      dpr: 1.75,
      drawWidth: 2560,
      drawHeight: 1440,
      gpu: { scene: 3.1, output: 1.1 },
      gpuTotalMs: 4.2,
    };
    expect(formatHudStrip(active)).toBe(
      "60 FPS · 16.4ms (p95 17.8) · 84 calls · 142.0k tris · 2.4k lines · GPU 4.2ms · DPR 1.75",
    );
    const copied = formatStatsCopyText(active);
    expect(copied).toContain("GPU Passes: scene=3.10ms output=1.10ms total=4.20ms");
    expect(copied).toContain("Draw: calls=84 triangles=142000 lines=2400 points=0");
  });
});

describe("DevBridge", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tracks active scene stack, frame stats, and idempotent unregistration", () => {
    const bridge = new DevBridge();
    const garage = fakeHandle("garage");
    const level = fakeHandle("level");

    const unregGarage = bridge.register(garage);
    expect(bridge.active()).toBe(garage);

    const unregLevel = bridge.register(level);
    expect(bridge.active()).toBe(level);

    // Disposing garage while level is active keeps level active.
    unregGarage();
    unregGarage();
    expect(bridge.active()).toBe(level);

    // Simulating rendered frames updates telemetry.
    bridge.afterRender(level, 1000);
    bridge.afterRender(level, 1016);
    bridge.afterRender(level, 1032);
    const stats = bridge.telemetry();
    expect(stats.active).toBe(true);
    expect(stats.calls).toBe(42);
    expect(stats.triangles).toBe(125_400);
    expect(stats.fps1s).toBeCloseTo(62.5, 1);

    unregLevel();
    expect(bridge.active()).toBeUndefined();
    expect(bridge.telemetry().active).toBe(false);
  });

  it("captures the next rendered frame via 2D copy and rejects when no scene is active", async () => {
    const bridge = new DevBridge();
    await expect(bridge.requestFrameCapture()).rejects.toThrow("No active 3D scene");

    const drawImage = vi.fn();
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage }),
      }),
    });

    const level = fakeHandle("level");
    bridge.register(level);
    const pending = bridge.requestFrameCapture();
    bridge.afterRender(level, 100);
    const result = await pending;
    expect(drawImage).toHaveBeenCalledWith(level.canvas, 0, 0);
    expect(result.handle).toBe(level);
  });
});
