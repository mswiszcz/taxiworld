import type { AudioSettingsControl } from "../audio/audioEngine.ts";
import { createAudioSettings } from "./audioSettings.ts";
import { el } from "./dom.ts";
import "./settingsButton.css";

const SVG_NS = "http://www.w3.org/2000/svg";
const GEAR_OUTER =
  "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z";

function gearIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");

  const center = document.createElementNS(SVG_NS, "circle");
  center.setAttribute("cx", "12");
  center.setAttribute("cy", "12");
  center.setAttribute("r", "3");

  const outer = document.createElementNS(SVG_NS, "path");
  outer.setAttribute("d", GEAR_OUTER);

  svg.append(center, outer);
  return svg;
}

export function createSettingsButton(control: AudioSettingsControl): {
  element: HTMLButtonElement;
  dialog: HTMLDialogElement;
  close(): void;
  dispose(): void;
} {
  let disposed = false;
  const audio = createAudioSettings(control);
  const closeBtn = el(
    "button",
    { type: "button", class: "btn btn-primary settings-close" },
    "Done",
  );
  const element = el(
    "button",
    {
      type: "button",
      class: "settings-toggle",
      "aria-label": "Settings",
      "aria-haspopup": "dialog",
      "aria-expanded": "false",
    },
    gearIcon(),
  );
  const dialog = el(
    "dialog",
    { class: "panel modal-card settings-dialog", "aria-labelledby": "settings-title" },
    el("h2", { id: "settings-title", class: "ink" }, "Settings"),
    el(
      "section",
      { class: "settings-section" },
      el("h3", { class: "settings-section-title" }, "Audio"),
      audio.element,
    ),
    el("div", { class: "settings-actions" }, closeBtn),
  );

  const isOpen = (): boolean => Boolean(dialog.open) || dialog.getAttribute("open") !== null;

  const open = (): void => {
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
    element.setAttribute("aria-expanded", "true");
    closeBtn.focus?.();
  };

  const close = (): void => {
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    dialog.removeAttribute("open");
    element.setAttribute("aria-expanded", "false");
  };

  const onToggleClick = (): void => {
    if (disposed) return;
    if (isOpen()) close();
    else open();
  };
  const onDoneClick = (): void => {
    if (disposed) return;
    close();
  };
  const onDialogClick = (event: MouseEvent): void => {
    if (disposed) return;
    if (event.target === dialog) close();
  };
  const onDialogClose = (): void => {
    element.setAttribute("aria-expanded", "false");
  };

  element.addEventListener("click", onToggleClick);
  closeBtn.addEventListener("click", onDoneClick);
  dialog.addEventListener("click", onDialogClick);
  dialog.addEventListener("close", onDialogClose);

  return {
    element,
    dialog,
    close,
    dispose() {
      if (disposed) return;
      disposed = true;
      close();
      element.removeEventListener("click", onToggleClick);
      closeBtn.removeEventListener("click", onDoneClick);
      dialog.removeEventListener("click", onDialogClick);
      dialog.removeEventListener("close", onDialogClose);
      audio.dispose();
    },
  };
}
