import { CITY_MOOD_LABELS, PUBLIC_MOOD_ROTATION, type CityMood } from "@taxiworld/shared";
import { el, setText } from "../ui/dom.ts";
import type { DevBridge } from "./devBridge.ts";
import { formatPositionText, type PositionReport } from "./positionInfo.ts";
import { copyScreenshot, downloadScreenshot } from "./screenshot.ts";

const REFRESH_MS = 250;
const AUTO_ROTATE_MS = 5000;

export interface SceneToolsResult {
  element: HTMLElement;
  actions: {
    toggleWireframe(): boolean;
    nextMood(): CityMood | undefined;
    saveScreenshot(): Promise<void>;
    copyPosition(): Promise<void>;
  };
}

function summarizeReport(report: PositionReport | undefined): string {
  if (!report) return "No active 3D scene.\nDrive or open the garage showroom to inspect.";
  const c = report.camera;
  const lines = [
    `Scene   ${report.city ?? report.kind} (${report.profile}) · Wire ${report.wireframe ? "ON" : "OFF"}`,
    `Camera  x=${c.x}  y=${c.y}  z=${c.z}  h=${c.h}m  yaw=${c.yaw}°  pitch=${c.pitch}°  fov=${c.fov}°`,
  ];
  if (report.cab) {
    const cab = report.cab;
    lines.push(
      `Cab     x=${cab.x}  y=${cab.y}  z=${cab.z}  hdg=${cab.headingDeg}°  ${cab.car}  ${cab.speedMph} mph`,
    );
  }
  const nearParts: string[] = [];
  if (report.nearestLandmark) {
    nearParts.push(`${report.nearestLandmark.name} (${report.nearestLandmark.distanceM}m)`);
  }
  if (report.nearestRoad) {
    nearParts.push(`${report.nearestRoad.name} (${report.nearestRoad.distanceM}m)`);
  }
  if (nearParts.length > 0) lines.push(`Near    ${nearParts.join(" · ")}`);
  if (report.latLon) lines.push(`GPS     ${report.latLon.lat}, ${report.latLon.lon}`);
  return lines.join("\n");
}

export function sceneToolsPanel(
  bridge: DevBridge,
  onToast: (message: string, ok?: boolean) => void,
): SceneToolsResult {
  const wireBtn = el("button", { type: "button", class: "dev-btn", "aria-pressed": "false" });
  const moodButtons = PUBLIC_MOOD_ROTATION.map((mood) => ({
    mood,
    button: el(
      "button",
      { type: "button", class: "dev-btn", "data-mood": mood, "aria-pressed": "false" },
      CITY_MOOD_LABELS[mood],
    ),
  }));
  const nextMoodBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Next Mood (Alt+5)" },
    "Next Mood ",
    el("kbd", { class: "dev-kbd" }, "Alt+5"),
  );
  const rushWarmthBtn = el(
    "button",
    { type: "button", class: "dev-btn", "aria-pressed": "false" },
    "Rush Warmth",
  );
  const autoRotateCheck = el("input", { type: "checkbox" });
  let autoRotateTimer: ReturnType<typeof setInterval> | undefined;
  const overlayCheck = el("input", { type: "checkbox" });
  overlayCheck.checked = true;
  const savePngBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Save PNG (Alt+2)" },
    "Save PNG ",
    el("kbd", { class: "dev-kbd" }, "Alt+2"),
  );
  const copyPngBtn = el("button", { type: "button", class: "dev-btn" }, "Copy PNG");
  const shotStatus = el("p", { class: "dev-status", role: "status" });

  const readout = el("pre", { class: "dev-readout" });
  const copyPosBtn = el(
    "button",
    { type: "button", class: "dev-btn", title: "Copy Position (Alt+3)" },
    "Copy Position ",
    el("kbd", { class: "dev-kbd" }, "Alt+3"),
  );
  const copyUrlBtn = el("button", { type: "button", class: "dev-btn" }, "Copy Camera URL");
  const copyJsonBtn = el("button", { type: "button", class: "dev-btn" }, "Copy JSON");
  const openEditorBtn = el("button", { type: "button", class: "dev-btn" }, "Open City Editor");
  const posStatus = el("p", { class: "dev-status", role: "status" });
  const fallback = el("textarea", {
    class: "dev-fallback",
    rows: 4,
    readonly: true,
    hidden: true,
    "aria-label": "Position text fallback",
  });

  const setStatus = (node: HTMLElement, message: string, ok?: boolean): void => {
    if (ok === undefined) delete node.dataset.ok;
    else node.dataset.ok = String(ok);
    setText(node, message);
  };

  const syncWireButton = (): void => {
    const on = bridge.wireframe.enabled;
    wireBtn.setAttribute("aria-pressed", String(on));
    wireBtn.replaceChildren(
      `Mesh Wireframe: ${on ? "ON" : "OFF"} `,
      el("kbd", { class: "dev-kbd" }, "Alt+1"),
    );
  };

  const stopAutoRotate = (): void => {
    if (autoRotateTimer !== undefined) {
      clearInterval(autoRotateTimer);
      autoRotateTimer = undefined;
    }
    autoRotateCheck.checked = false;
  };

  const syncMoodControls = (): void => {
    const state = bridge.mood()?.get();
    const hasMood = state !== undefined;
    if (!hasMood && autoRotateTimer !== undefined) stopAutoRotate();
    for (const { mood, button } of moodButtons) {
      button.disabled = !hasMood;
      button.setAttribute("aria-pressed", String(state?.mood === mood));
    }
    nextMoodBtn.disabled = !hasMood;
    rushWarmthBtn.disabled = !hasMood;
    rushWarmthBtn.setAttribute("aria-pressed", String((state?.rushBlend ?? 0) >= 0.5));
    autoRotateCheck.disabled = !hasMood;
  };

  const refresh = (): void => {
    syncWireButton();
    syncMoodControls();
    const report = bridge.positionReport(window.location.origin);
    setText(readout, summarizeReport(report));
    const hasScene = report !== undefined;
    savePngBtn.disabled = !hasScene;
    copyPngBtn.disabled = !hasScene;
    copyPosBtn.disabled = !hasScene;
    copyJsonBtn.disabled = !hasScene;
    copyUrlBtn.disabled = !report?.cameraUrl;
    openEditorBtn.disabled = !report?.city;
  };

  const writeClipboardText = async (text: string, label: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      const msg = `Copied ${label}.`;
      setStatus(posStatus, msg, true);
      onToast(msg, true);
    } catch {
      fallback.value = text;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      const msg = "Clipboard blocked — select text below to copy.";
      setStatus(posStatus, msg, false);
      onToast(msg, false);
    }
  };

  const toggleWireframe = (): boolean => {
    const on = bridge.toggleWireframe();
    onToast(`Mesh wireframe ${on ? "ON" : "OFF"}`, true);
    return on;
  };

  const selectMood = (mood: CityMood): void => {
    const state = bridge.setMood(mood);
    if (!state) {
      onToast("No active city scene", false);
      return;
    }
    syncMoodControls();
    onToast(`Mood: ${CITY_MOOD_LABELS[state.mood]}`, true);
  };

  const nextMood = (): CityMood | undefined => {
    const next = bridge.nextMood();
    if (!next) {
      onToast("No active city scene", false);
      return undefined;
    }
    syncMoodControls();
    onToast(`Mood: ${CITY_MOOD_LABELS[next]}`, true);
    return next;
  };

  const toggleRushWarmth = (): void => {
    const state = bridge.mood()?.get();
    if (!state) {
      onToast("No active city scene", false);
      return;
    }
    const nextBlend = state.rushBlend >= 0.5 ? 0 : 1;
    bridge.setMood(state.mood, nextBlend);
    syncMoodControls();
    onToast(`Rush warmth ${nextBlend > 0 ? "ON" : "OFF"}`, true);
  };

  const saveScreenshot = async (): Promise<void> => {
    setStatus(shotStatus, "Capturing frame…");
    try {
      const result = await downloadScreenshot(bridge, {
        overlay: overlayCheck.checked,
        originUrl: window.location.origin,
      });
      const msg = `Saved ${result.filename} (${result.width}×${result.height})`;
      setStatus(shotStatus, msg, true);
      onToast(msg, true);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(shotStatus, msg, false);
      onToast(msg, false);
    }
  };

  const handleCopyScreenshot = async (): Promise<void> => {
    setStatus(shotStatus, "Capturing frame…");
    try {
      const result = await copyScreenshot(bridge, {
        overlay: overlayCheck.checked,
        originUrl: window.location.origin,
      });
      const msg = `Copied PNG (${result.width}×${result.height}) to clipboard.`;
      setStatus(shotStatus, msg, true);
      onToast(msg, true);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setStatus(shotStatus, msg, false);
      onToast(msg, false);
    }
  };

  const copyPosition = async (): Promise<void> => {
    const report = bridge.positionReport(window.location.origin);
    if (!report) {
      const msg = "No active 3D scene";
      setStatus(posStatus, msg, false);
      onToast(msg, false);
      return;
    }
    await writeClipboardText(formatPositionText(report), "position info");
  };

  const copyCameraUrl = async (): Promise<void> => {
    const report = bridge.positionReport(window.location.origin);
    if (!report?.cameraUrl) {
      const msg = "Camera URL is only available in city scenes.";
      setStatus(posStatus, msg, false);
      onToast(msg, false);
      return;
    }
    await writeClipboardText(report.cabCameraUrl ?? report.cameraUrl, "camera URL");
  };

  const copyJson = async (): Promise<void> => {
    const report = bridge.positionReport(window.location.origin);
    if (!report) {
      const msg = "No active 3D scene";
      setStatus(posStatus, msg, false);
      onToast(msg, false);
      return;
    }
    await writeClipboardText(JSON.stringify(report, null, 2), "position JSON");
  };

  wireBtn.addEventListener("click", () => {
    toggleWireframe();
  });
  for (const { mood, button } of moodButtons) {
    button.addEventListener("click", () => {
      selectMood(mood);
    });
  }
  nextMoodBtn.addEventListener("click", () => {
    nextMood();
  });
  rushWarmthBtn.addEventListener("click", () => {
    toggleRushWarmth();
  });
  autoRotateCheck.addEventListener("change", () => {
    if (!autoRotateCheck.checked) {
      stopAutoRotate();
      return;
    }
    if (!bridge.mood()) {
      stopAutoRotate();
      onToast("No active city scene", false);
      return;
    }
    if (autoRotateTimer !== undefined) clearInterval(autoRotateTimer);
    autoRotateTimer = setInterval(() => {
      if (!bridge.mood()) {
        stopAutoRotate();
        return;
      }
      nextMood();
    }, AUTO_ROTATE_MS);
  });
  savePngBtn.addEventListener("click", () => void saveScreenshot());
  copyPngBtn.addEventListener("click", () => void handleCopyScreenshot());
  copyPosBtn.addEventListener("click", () => void copyPosition());
  copyUrlBtn.addEventListener("click", () => void copyCameraUrl());
  copyJsonBtn.addEventListener("click", () => void copyJson());
  openEditorBtn.addEventListener("click", () => {
    const report = bridge.positionReport(window.location.origin);
    if (!report?.city) {
      onToast("City editor is only available in city scenes.", false);
      return;
    }
    const targetUrl =
      report.cameraUrl ??
      (() => {
        const url = new URL("/dev/city-editor.html", window.location.origin);
        url.searchParams.set("city", report.city);
        url.searchParams.set("profile", report.profile);
        url.searchParams.set("x", String(report.camera.x));
        url.searchParams.set("y", String(report.camera.y));
        url.searchParams.set("h", String(report.camera.h));
        url.searchParams.set("yaw", String(report.camera.yaw));
        url.searchParams.set("pitch", String(report.camera.pitch));
        url.searchParams.set("fov", String(report.camera.fov));
        return url.toString();
      })();
    window.open(targetUrl, "_blank", "noopener");
  });

  const element = el(
    "div",
    { class: "dev-scene" },
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Mesh View"),
      el("div", { class: "dev-actions" }, wireBtn),
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Mood Rotation"),
      el("div", { class: "dev-actions" }, ...moodButtons.map((entry) => entry.button)),
      el("div", { class: "dev-actions" }, nextMoodBtn, rushWarmthBtn),
      el("label", { class: "dev-check" }, autoRotateCheck, el("span", {}, "Auto-rotate (5s)")),
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Screenshot"),
      el("label", { class: "dev-check" }, overlayCheck, el("span", {}, "Stamp coordinates on PNG")),
      el("div", { class: "dev-actions" }, savePngBtn, copyPngBtn),
      shotStatus,
    ),
    el(
      "section",
      { class: "dev-section" },
      el("h3", {}, "Position Info"),
      readout,
      el("div", { class: "dev-actions" }, copyPosBtn, copyUrlBtn, copyJsonBtn, openEditorBtn),
      posStatus,
      fallback,
    ),
  );

  bridge.onChange(refresh);
  setInterval(() => {
    if (!element.isConnected || element.closest(".dev-panel[hidden]")) return;
    refresh();
  }, REFRESH_MS);
  refresh();

  return {
    element,
    actions: {
      toggleWireframe,
      nextMood,
      saveScreenshot,
      copyPosition,
    },
  };
}
