import type { PassTimes } from "../render/passTimer.ts";
import type { ProfileName } from "./cameraParams.ts";
import type { GpuReport } from "./crowdGpu.ts";

export interface WorldCounts {
  cabsDrawn: number;
  peopleDrawn: number;
  customerCues: { rings: number; markers: number };
  particles: number;
}

export interface RenderTelemetry {
  active: boolean;
  kind?: "level" | "garage";
  profile?: ProfileName;
  fps1s: number;
  fps10s: number;
  frameMs: number;
  p95Ms: number;
  calls: number;
  triangles: number;
  lines: number;
  points: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  drawWidth: number;
  drawHeight: number;
  gpu?: PassTimes;
  gpuTotalMs?: number;
  gpuQueueMs?: number;
  worldCounts?: WorldCounts;
  jsHeapMb?: { used: number; limit: number };
  gpuInfo?: GpuReport;
  history: readonly number[];
}

export function totalGpuMs(times: PassTimes | undefined): number | undefined {
  if (!times) return undefined;
  let sum = 0;
  let seen = false;
  for (const value of [times.scene, times.bloom, times.output]) {
    if (typeof value === "number" && Number.isFinite(value)) {
      sum += value;
      seen = true;
    }
  }
  return seen ? sum : undefined;
}

export function formatCompactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function formatHudStrip(telemetry: RenderTelemetry): string {
  if (!telemetry.active) return "No active 3D scene";
  const parts = [
    `${Math.round(telemetry.fps1s)} FPS`,
    `${telemetry.frameMs.toFixed(1)}ms (p95 ${telemetry.p95Ms.toFixed(1)})`,
    `${telemetry.calls} calls`,
    `${formatCompactCount(telemetry.triangles)} tris`,
  ];
  if (telemetry.lines > 0) parts.push(`${formatCompactCount(telemetry.lines)} lines`);
  if (telemetry.gpuTotalMs !== undefined) parts.push(`GPU ${telemetry.gpuTotalMs.toFixed(1)}ms`);
  else if (telemetry.gpuQueueMs !== undefined)
    parts.push(`GPUq ${telemetry.gpuQueueMs.toFixed(1)}ms`);
  parts.push(`DPR ${telemetry.dpr.toFixed(2)}`);
  return parts.join(" · ");
}

export function formatStatsCopyText(telemetry: RenderTelemetry): string {
  if (!telemetry.active) return "No active 3D scene";
  const lines = [
    `Scene: ${telemetry.kind ?? "unknown"} | Profile: ${telemetry.profile ?? "unknown"} | Buffer: ${telemetry.drawWidth}x${telemetry.drawHeight} @ DPR ${telemetry.dpr.toFixed(2)}`,
    `FPS: 1s=${telemetry.fps1s.toFixed(1)} 10s=${telemetry.fps10s.toFixed(1)} | Frame: last=${telemetry.frameMs.toFixed(2)}ms p95=${telemetry.p95Ms.toFixed(2)}ms`,
    `Draw: calls=${telemetry.calls} triangles=${telemetry.triangles} lines=${telemetry.lines} points=${telemetry.points}`,
    `Memory: geometries=${telemetry.geometries} textures=${telemetry.textures} programs=${telemetry.programs}`,
  ];
  if (telemetry.gpu) {
    const passParts = (["scene", "bloom", "output"] as const)
      .filter((key) => typeof telemetry.gpu?.[key] === "number")
      .map((key) => `${key}=${telemetry.gpu![key]!.toFixed(2)}ms`);
    const total =
      telemetry.gpuTotalMs !== undefined ? ` total=${telemetry.gpuTotalMs.toFixed(2)}ms` : "";
    if (passParts.length > 0) lines.push(`GPU Passes: ${passParts.join(" ")}${total}`);
  }
  if (telemetry.gpuQueueMs !== undefined) {
    lines.push(`GPU Queue: ${telemetry.gpuQueueMs.toFixed(2)}ms`);
  }
  if (telemetry.worldCounts) {
    const w = telemetry.worldCounts;
    lines.push(
      `World: cabs=${w.cabsDrawn} people=${w.peopleDrawn} cues=${w.customerCues.rings}/${w.customerCues.markers} particles=${w.particles}`,
    );
  }
  if (telemetry.jsHeapMb) {
    lines.push(`JS Heap: ${telemetry.jsHeapMb.used} / ${telemetry.jsHeapMb.limit} MB`);
  }
  if (telemetry.gpuInfo) {
    lines.push(
      `Hardware: ${telemetry.gpuInfo.gpu} | multiDraw=${telemetry.gpuInfo.multiDraw} | maxTex=${telemetry.gpuInfo.maxTextureSize}`,
    );
  }
  return lines.join("\n");
}
