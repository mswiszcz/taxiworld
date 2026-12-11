import { el, setText } from "../ui/dom.ts";
import "./devPanel.css";

export interface DevTool {
  label: string;
  element: HTMLElement;
}

export interface DevPanelHandle {
  toast(message: string, ok?: boolean): void;
  setWireframeActive(on: boolean): void;
  setCaptureBadge(badge: { frozen: boolean; detached: boolean; recording: boolean }): void;
  isOpen(): boolean;
}

const TOGGLE_KEY = "Backquote";
const TOAST_MS = 2200;

export function isTyping(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === "undefined") return false;
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== "range") ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function releaseFocus(event: Event): void {
  const target = event.target;
  if (event.type === "click" && isTyping(target)) return;
  if (
    target instanceof HTMLButtonElement ||
    target instanceof HTMLInputElement ||
    (event.type === "change" && target instanceof HTMLSelectElement)
  ) {
    target.blur();
  }
}

export function mountDevPanel(
  tools: readonly DevTool[],
  extras: readonly HTMLElement[] = [],
  options: { onBeforeOpen?: () => boolean | void } = {},
): DevPanelHandle {
  const tabs = tools.map((tool) =>
    el("button", { type: "button", class: "dev-panel__tab", role: "tab" }, tool.label),
  );
  const body = el("div", { class: "dev-panel__body" });
  const close = el(
    "button",
    { type: "button", class: "dev-panel__close", "aria-label": "Close" },
    "×",
  );
  const panel = el(
    "aside",
    { class: "dev-panel", "aria-label": "Dev tools", hidden: true },
    el("header", { class: "dev-panel__header" }, el("div", { role: "tablist" }, ...tabs), close),
    body,
  );
  const toggle = el(
    "button",
    { type: "button", class: "dev-panel__toggle", title: "Dev tools (`)" },
    "DEV",
  );
  const toastEl = el("div", { class: "dev-toast", role: "status", hidden: true });

  const select = (index: number): void => {
    tabs.forEach((tab, i) => tab.setAttribute("aria-selected", String(i === index)));
    body.replaceChildren(tools[index]!.element);
  };
  const flip = (): void => {
    panel.hidden = !panel.hidden;
  };

  tabs.forEach((tab, i) => tab.addEventListener("click", () => select(i)));
  panel.addEventListener("click", releaseFocus);
  panel.addEventListener("change", releaseFocus);
  close.addEventListener("click", flip);
  toggle.addEventListener("click", (event) => {
    flip();
    releaseFocus(event);
  });
  window.addEventListener("keydown", (event) => {
    if (event.code !== TOGGLE_KEY || event.repeat || isTyping(event.target)) return;
    event.preventDefault();
    if (options.onBeforeOpen?.()) {
      panel.hidden = false;
      return;
    }
    flip();
  });
  select(0);
  document.body.append(panel, toggle, toastEl, ...extras);

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let wireOn = false;
  let badge = { frozen: false, detached: false, recording: false };
  const syncToggleText = (): void => {
    const tags: string[] = [];
    if (badge.recording) tags.push("REC");
    if (badge.frozen) tags.push("FREEZE");
    if (badge.detached) tags.push("CAM");
    if (wireOn) tags.push("WIRE");
    if (badge.recording) toggle.dataset.rec = "true";
    else delete toggle.dataset.rec;
    if (wireOn) toggle.dataset.wire = "true";
    else delete toggle.dataset.wire;
    setText(toggle, tags.length > 0 ? `DEV · ${tags.join(" · ")}` : "DEV");
  };

  return {
    toast(message, ok) {
      if (ok === undefined) delete toastEl.dataset.ok;
      else toastEl.dataset.ok = String(ok);
      setText(toastEl, message);
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.hidden = true;
      }, TOAST_MS);
    },
    setWireframeActive(on) {
      wireOn = on;
      syncToggleText();
    },
    setCaptureBadge(next) {
      badge = next;
      syncToggleText();
    },
    isOpen() {
      return !panel.hidden;
    },
  };
}
