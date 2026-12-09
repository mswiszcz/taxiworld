import { el, setText } from "../ui/dom.ts";
import type { DevBridge } from "./devBridge.ts";
import { formatPositionText, type PositionReport } from "./positionInfo.ts";
import { copyScreenshot, downloadScreenshot } from "./screenshot.ts";

const REFRESH_MS = 250;

export interface SceneToolsResult {
  element: HTMLElement;
  actions: {
    toggleWireframe(): boolean;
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

  const refresh = (): void => {
    syncWireButton();
    const report = bridge.positionReport(window.location.origin);
    setText(readout, summarizeReport(report));
    const hasScene = report !== undefined;
    savePngBtn.disabled = !hasScene;
    copyPngBtn.disabled = !hasScene;
    copyPosBtn.disabled = !hasScene;
    copyJsonBtn.disabled = !hasScene;
    copyUrlBtn.disabled = !report?.cameraUrl;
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
  savePngBtn.addEventListener("click", () => void saveScreenshot());
  copyPngBtn.addEventListener("click", () => void handleCopyScreenshot());
  copyPosBtn.addEventListener("click", () => void copyPosition());
  copyUrlBtn.addEventListener("click", () => void copyCameraUrl());
  copyJsonBtn.addEventListener("click", () => void copyJson());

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
      el("div", { class: "dev-actions" }, copyPosBtn, copyUrlBtn, copyJsonBtn),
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
      saveScreenshot,
      copyPosition,
    },
  };
}
