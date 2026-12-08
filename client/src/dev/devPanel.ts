import { el } from "../ui/dom.ts";
import "./devPanel.css";

export interface DevTool {
  label: string;
  element: HTMLElement;
}

const TOGGLE_KEY = "Backquote";

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && target.type !== "range")
  );
}

function releaseFocus(event: Event): void {
  const target = event.target;
  if (event.type === "click" && isTyping(target)) return;
  if (target instanceof HTMLButtonElement || target instanceof HTMLInputElement) target.blur();
}

export function mountDevPanel(tools: readonly DevTool[]): void {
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
    flip();
  });
  select(0);
  document.body.append(panel, toggle);
}
