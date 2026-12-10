import { describe, expect, it } from "vitest";
import { HitchLog, type HitchRecord } from "./hitchLog.ts";

function record(atMs: number, gapMs: number): Omit<HitchRecord, "notes"> {
  return {
    wallTime: new Date(atMs).toISOString(),
    atMs,
    gapMs,
    heapUsedMb: 412,
    heapLimitMb: 2048,
    calls: 812,
    triangles: 1_200_000,
    programs: 96,
    geometries: 300,
    textures: 80,
    gpuMs: 12.3,
    gpuSceneMs: 9.1,
    gpuBloomMs: 2.4,
    gpuOutputMs: 0.8,
    jsMs: 42,
    cab: { x: 123, y: 456, z: 7, heading: 1.2, speedMps: 31, car: "hackney" },
  };
}

describe("HitchLog", () => {
  describe("with a bake note landing inside the gap", () => {
    it("attaches the note to the hitch report", () => {
      const log = new HitchLog();
      log.note("shadow-bake", 10_000, 8100);
      log.record(record(10_050, 8420));
      const report = log.report();
      expect(report).toContain("[raf-gap]");
      expect(report).toContain("gap 8420ms");
      expect(report).toContain("shadow-bake 8100ms");
      expect(report).toContain("heap 412/2048MB");
      expect(report).toContain("js 42ms");
      expect(report).toContain("(scene 9.1 bloom 2.4 output 0.8)");
      expect(report).toContain("cab hackney");
      expect(report).toContain("31.0m/s");
    });
  });

  describe("with phase, GPU queue, network, and error diagnostics", () => {
    it("formats the extended diagnostics cleanly", () => {
      const log = new HitchLog();
      log.record({
        ...record(20_000, 6200),
        kind: "gpu-stall",
        gpuQueueMs: 6150,
        dpr: 1.45,
        phases: { predMs: 1.2, worldMs: 4.5, bakeMs: 38.4, renderMs: 2.1, hudMs: 0.7 },
        net: { status: "open", snapshotAgeMs: 42, pendingInputs: 3 },
        glError: "OUT_OF_MEMORY",
        detail: "recovered",
      });
      const report = log.report();
      expect(report).toContain("[gpu-stall]");
      expect(report).toContain("[pred=1.2 world=4.5 bake=38.4 render=2.1 hud=0.7]");
      expect(report).toContain("gpuQ 6150ms");
      expect(report).toContain("net open age=42ms q=3");
      expect(report).toContain("dpr 1.45");
      expect(report).toContain("glErr OUT_OF_MEMORY");
      expect(report).toContain("detail: recovered");
    });
  });

  describe("with a stale note", () => {
    it("leaves it off later hitches", () => {
      const log = new HitchLog();
      log.note("shadow-bake", 1000, 50);
      log.record(record(60_000, 500));
      expect(log.report()).not.toContain("shadow-bake");
    });
  });

  describe("when persisted", () => {
    it("round-trips through serialize and restore, including legacy entries without kind", () => {
      const log = new HitchLog();
      log.record(record(5000, 900));
      const legacy = JSON.parse(log.serialize()) as Record<string, unknown>[];
      delete legacy[0]!.kind;

      const restored = new HitchLog();
      restored.restore(JSON.stringify(legacy));
      expect(restored.size).toBe(1);
      expect(restored.summary().lastKind).toBe("raf-gap");
      expect(restored.report()).toContain("[raf-gap] gap 900ms");
    });

    it("keeps only the newest hitches", () => {
      const log = new HitchLog();
      for (let i = 0; i < 25; i++) log.record(record(10_000 + i * 1000, 400 + i));
      expect(log.size).toBe(20);
      expect(log.report()).toContain("gap 424ms");
      expect(log.report()).not.toContain("gap 400ms");
    });
  });

  describe("when cleared", () => {
    it("reports none recorded", () => {
      const log = new HitchLog();
      log.record(record(5000, 900));
      log.clear();
      expect(log.report()).toContain("no hitches");
    });
  });
});
