import { el, setText } from "../ui/dom.ts";
import type { DevBridge } from "./devBridge.ts";
import { formatCompactCount, formatStatsCopyText, type RenderTelemetry } from "./perfStats.ts";

const HUD_STORAGE_KEY = "taxiworld.dev.perfHud";
const REFRESH_MS = 250;
const SPARK_WIDTH = 420;
const SPARK_HEIGHT = 56;
const TARGET_60_MS = 16.7;
const TARGET_30_MS = 33.3;

export interface PerfPanelResult {
  element: HTMLElement;
  hud: HTMLElement;
  toggleHud(): boolean;
}

function readStoredHudFlag(): boolean {
  try {
    return window.localStorage.getItem(HUD_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeStoredHudFlag(on: boolean): void {
  try {
    window.localStorage.setItem(HUD_STORAGE_KEY, on ? "1" : "0");
  } catch {
    // Ignore storage quota / privacy mode errors in dev.
  }
}

function fpsTier(fps: number, active: boolean): "good" | "warn" | "bad" | "idle" {
  if (!active || fps <= 0) return "idle";
  if (fps >= 50) return "good";
  if (fps >= 30) return "warn";
  return "bad";
}

function formatHudDetail(t: RenderTelemetry): string {
  if (!t.active) return "No active 3D scene";
  const parts = [
    `${t.frameMs.toFixed(1)}ms (p95 ${t.p95Ms.toFixed(1)})`,
    `${t.calls} calls`,
    `${formatCompactCount(t.triangles)} tris`,
  ];
  if (t.lines > 0) parts.push(`${formatCompactCount(t.lines)} lines`);
  if (t.gpuTotalMs !== undefined) parts.push(`GPU ${t.gpuTotalMs.toFixed(1)}ms`);
  parts.push(`DPR ${t.dpr.toFixed(2)}`);
  return parts.join(" · ");
}

function drawSparkline(canvas: HTMLCanvasElement, history: readonly number[]): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(12, 8, 28, 0.7)";
  ctx.fillRect(0, 0, w, h);

  let maxMs = 40;
  for (const ms of history) {
    if (ms > maxMs) maxMs = ms;
  }
  const scaleMax = Math.min(120, Math.ceil(maxMs / 10) * 10);

  const guide = (ms: number, color: string): void => {
    const y = h - (ms / scaleMax) * (h - 6) - 2;
    if (y <= 1 || y >= h - 1) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  };

  guide(TARGET_60_MS, "rgba(59, 227, 122, 0.35)");
  guide(TARGET_30_MS, "rgba(255, 194, 26, 0.35)");

  if (history.length === 0) return;
  const slots = 90;
  const barWidth = w / slots;
  const startSlot = slots - history.length;
  for (let i = 0; i < history.length; i += 1) {
    const ms = history[i]!;
    const barHeight = Math.max(2, Math.min(h - 4, (ms / scaleMax) * (h - 6)));
    ctx.fillStyle = ms <= 18 ? "#3be37a" : ms <= 34 ? "#ffc21a" : "#ff4d5e";
    ctx.fillRect(
      (startSlot + i) * barWidth + 0.5,
      h - barHeight - 1,
      Math.max(1, barWidth - 1),
      barHeight,
    );
  }
}

interface MetricRow {
  row: HTMLElement;
  value: HTMLElement;
}

function metricRow(label: string): MetricRow {
  const value = el("span", { class: "dev-perf-val" }, "—");
  const row = el(
    "div",
    { class: "dev-perf-item" },
    el("span", { class: "dev-perf-key" }, label),
    value,
  );
  return { row, value };
}

export function perfPanel(
  bridge: DevBridge,
  onToast: (message: string, ok?: boolean) => void,
): PerfPanelResult {
  let hudPinned = readStoredHudFlag();

  const hudBadge = el("span", { class: "dev-perf-hud__badge", "data-tier": "idle" }, "-- FPS");
  const hudDetail = el("span", { class: "dev-perf-hud__detail" }, "No active 3D scene");
  const hud = el(
    "aside",
    { class: "dev-perf-hud", "aria-label": "FPS and GPU stats", hidden: !hudPinned },
    hudBadge,
    hudDetail,
  );

  const pinBtn = el("button", {
    type: "button",
    class: "dev-btn",
    "aria-pressed": String(hudPinned),
    title: "Pin FPS/GPU HUD (Alt+4)",
  });
  const copyBtn = el("button", { type: "button", class: "dev-btn" }, "Copy Stats");
  const hitchBtn = el("button", { type: "button", class: "dev-btn" }, "Copy Hitch Report");
  const freezeBtn = el("button", { type: "button", class: "dev-btn" }, "Mark Freeze");
  const resetBtn = el("button", { type: "button", class: "dev-btn" }, "Reset");
  const status = el("p", { class: "dev-status", role: "status" });

  const spark = el("canvas", {
    class: "dev-perf-spark",
    width: SPARK_WIDTH,
    height: SPARK_HEIGHT,
    "aria-label": "Frame time sparkline",
  });

  const m = {
    fps1: metricRow("FPS (1s)"),
    fps10: metricRow("FPS (10s)"),
    frameMs: metricRow("Frame ms"),
    p95Ms: metricRow("p95 ms"),
    calls: metricRow("Draw calls"),
    tris: metricRow("Triangles"),
    linesPts: metricRow("Lines / Pts"),
    dpr: metricRow("DPR"),
    buffer: metricRow("Buffer px"),
    gpuPasses: metricRow("GPU passes"),
    gpuTotal: metricRow("GPU total"),
    gpuQueue: metricRow("GPU Queue"),
    geoms: metricRow("Geometries"),
    textures: metricRow("Textures"),
    programs: metricRow("Programs"),
    world: metricRow("World drawn"),
    heap: metricRow("JS Heap"),
    hitches: metricRow("Hitches >300ms"),
    gpuHw: metricRow("GPU"),
    caps: metricRow("MultiDraw / Tex"),
  };

  const syncPinButton = (): void => {
    pinBtn.setAttribute("aria-pressed", String(hudPinned));
    pinBtn.replaceChildren(
      `Pin HUD: ${hudPinned ? "ON" : "OFF"} `,
      el("kbd", { class: "dev-kbd" }, "Alt+4"),
    );
  };

  const updateHud = (t: RenderTelemetry): void => {
    if (hud.hidden) return;
    hudBadge.dataset.tier = fpsTier(t.fps1s, t.active);
    setText(hudBadge, t.active && t.fps1s > 0 ? `${Math.round(t.fps1s)} FPS` : "-- FPS");
    setText(hudDetail, formatHudDetail(t));
  };

  const updateTab = (t: RenderTelemetry): void => {
    syncPinButton();
    copyBtn.disabled = !t.active;
    drawSparkline(spark, t.history);

    if (!t.active) {
      for (const item of Object.values(m)) setText(item.value, "—");
      return;
    }

    setText(m.fps1.value, t.fps1s > 0 ? t.fps1s.toFixed(1) : "—");
    setText(m.fps10.value, t.fps10s > 0 ? t.fps10s.toFixed(1) : "—");
    setText(m.frameMs.value, t.frameMs > 0 ? `${t.frameMs.toFixed(2)} ms` : "—");
    setText(m.p95Ms.value, t.p95Ms > 0 ? `${t.p95Ms.toFixed(2)} ms` : "—");

    setText(m.calls.value, String(t.calls));
    setText(m.tris.value, `${formatCompactCount(t.triangles)} (${t.triangles})`);
    setText(m.linesPts.value, `${formatCompactCount(t.lines)} / ${formatCompactCount(t.points)}`);
    setText(m.dpr.value, `${t.dpr.toFixed(2)} (${t.profile ?? ""})`);
    setText(m.buffer.value, `${t.drawWidth}×${t.drawHeight}`);

    if (t.gpu) {
      const passSummary = (["scene", "bloom", "output"] as const)
        .filter((name) => typeof t.gpu?.[name] === "number")
        .map((name) => `${name[0]}:${t.gpu![name]!.toFixed(1)}`)
        .join(" ");
      setText(m.gpuPasses.value, passSummary || "pending");
      setText(
        m.gpuTotal.value,
        t.gpuTotalMs !== undefined ? `${t.gpuTotalMs.toFixed(2)} ms` : "pending",
      );
    } else {
      setText(m.gpuPasses.value, "Timer query n/a");
      setText(m.gpuTotal.value, "—");
    }
    setText(m.gpuQueue.value, t.gpuQueueMs !== undefined ? `${t.gpuQueueMs.toFixed(1)} ms` : "—");

    setText(m.geoms.value, String(t.geometries));
    setText(m.textures.value, String(t.textures));
    setText(m.programs.value, String(t.programs));
    if (t.worldCounts) {
      const w = t.worldCounts;
      setText(m.world.value, `${w.cabsDrawn}c · ${w.peopleDrawn}p · ${w.particles}fx`);
    } else {
      setText(m.world.value, "—");
    }
    setText(m.heap.value, t.jsHeapMb ? `${t.jsHeapMb.used} / ${t.jsHeapMb.limit} MB` : "n/a");
    const hitchSummary = bridge.hitchLog.summary();
    setText(
      m.hitches.value,
      hitchSummary.count === 0
        ? "0"
        : `${hitchSummary.count} (last ${Math.round(hitchSummary.lastGapMs ?? 0)}ms)`,
    );
    setText(m.gpuHw.value, t.gpuInfo ? t.gpuInfo.gpu : "n/a");
    setText(
      m.caps.value,
      t.gpuInfo ? `${t.gpuInfo.multiDraw ? "yes" : "no"} / ${t.gpuInfo.maxTextureSize}` : "n/a",
    );
  };

  const element = el(
    "div",
    { class: "dev-perf" },
    el("div", { class: "dev-actions" }, pinBtn, copyBtn, hitchBtn, freezeBtn, resetBtn, status),
    spark,
    el(
      "div",
      { class: "dev-perf-grid" },
      m.fps1.row,
      m.fps10.row,
      m.frameMs.row,
      m.p95Ms.row,
      m.calls.row,
      m.tris.row,
      m.linesPts.row,
      m.dpr.row,
      m.buffer.row,
      m.gpuPasses.row,
      m.gpuTotal.row,
      m.gpuQueue.row,
      m.geoms.row,
      m.textures.row,
      m.programs.row,
      m.world.row,
      m.heap.row,
      m.hitches.row,
      m.gpuHw.row,
      m.caps.row,
    ),
  );

  const refreshAll = (): void => {
    const tabVisible = element.isConnected && !element.closest(".dev-panel[hidden]");
    if (hud.hidden && !tabVisible) return;
    const telemetry = bridge.telemetry();
    updateHud(telemetry);
    if (tabVisible) updateTab(telemetry);
  };

  const toggleHud = (): boolean => {
    hudPinned = !hudPinned;
    hud.hidden = !hudPinned;
    writeStoredHudFlag(hudPinned);
    syncPinButton();
    if (hudPinned) updateHud(bridge.telemetry());
    onToast(`FPS/GPU HUD ${hudPinned ? "pinned" : "hidden"}`, true);
    return hudPinned;
  };

  pinBtn.addEventListener("click", () => {
    toggleHud();
  });

  copyBtn.addEventListener("click", async () => {
    const text = formatStatsCopyText(bridge.telemetry());
    try {
      await navigator.clipboard.writeText(text);
      status.dataset.ok = "true";
      setText(status, "Copied stats.");
      onToast("Copied FPS/GPU stats.", true);
    } catch {
      status.dataset.ok = "false";
      setText(status, "Clipboard blocked.");
      onToast("Clipboard blocked.", false);
    }
  });

  hitchBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(bridge.hitchReport());
      status.dataset.ok = "true";
      setText(status, "Copied hitch report.");
      onToast("Copied hitch report.", true);
    } catch {
      status.dataset.ok = "false";
      setText(status, "Clipboard blocked.");
      onToast("Clipboard blocked.", false);
    }
  });

  freezeBtn.addEventListener("click", async () => {
    const report = bridge.markFreeze("manual-button");
    refreshAll();
    try {
      await navigator.clipboard.writeText(report);
      status.dataset.ok = "true";
      setText(status, "Marked freeze & copied.");
      onToast("Marked freeze & copied.", true);
    } catch {
      status.dataset.ok = "false";
      setText(status, "Marked freeze (clipboard blocked).");
      onToast("Marked freeze (clipboard blocked).", false);
    }
  });

  resetBtn.addEventListener("click", () => {
    bridge.resetStats();
    delete status.dataset.ok;
    setText(status, "Reset frame window.");
    refreshAll();
  });

  bridge.onChange(() => {
    const telemetry = bridge.telemetry();
    updateHud(telemetry);
    if (element.isConnected && !element.closest(".dev-panel[hidden]")) {
      updateTab(telemetry);
    }
  });
  setInterval(refreshAll, REFRESH_MS);
  syncPinButton();
  if (hudPinned) updateHud(bridge.telemetry());

  return { element, hud, toggleHud };
}
