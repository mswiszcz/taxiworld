import type { ItemId } from "@taxiworld/shared";
import { itemName } from "../game/format.ts";
import type { TouchButton, TouchPad } from "../input/touchPad.ts";
import { el } from "./dom.ts";
import { controlIcon, itemIcon } from "./icons.ts";

const ACTION_BUTTONS: readonly [Exclude<TouchButton, "item" | "pause">, string][] = [
  ["drift", "Drift"],
  ["nitro", "Nitro"],
];

export interface TouchOptions {
  items?: boolean;
}

export class TouchControls {
  readonly root: HTMLElement;
  readonly rotateOverlay: HTMLElement;
  private readonly zone = el("div", { class: "touch-stick-zone" });
  private readonly hint = el("div", { class: "touch-stick-hint", "aria-hidden": "true" });
  private readonly base = el("div", { class: "touch-stick", hidden: true, "aria-hidden": "true" });
  private readonly knob = el("div", { class: "touch-stick-knob" });
  private readonly item = el("button", {
    type: "button",
    class: "touch-btn touch-item is-empty",
    tabindex: -1,
    "aria-label": "Use item",
  });
  private readonly buttons = new Map<TouchButton, HTMLElement>();
  private readonly pause: HTMLButtonElement;
  private readonly portrait = window.matchMedia("(orientation: portrait)");
  private itemShown: ItemId | null | undefined;
  private nitroReady: boolean | undefined;

  constructor(
    private readonly pad: TouchPad,
    { items = true }: TouchOptions = {},
  ) {
    this.base.append(this.knob);
    this.zone.append(this.hint, this.base);
    this.bindStick();
    this.pause = this.button("pause", "touch-pause", "Pause", controlIcon("pause", "touch-icon"));
    const actions = ACTION_BUTTONS.map(([name, label]) =>
      this.button(
        name,
        `touch-btn touch-${name}`,
        label,
        controlIcon(name, "touch-icon"),
        el("span", { class: "touch-label" }, label),
      ),
    );
    this.bindButton("item", this.item);
    this.setItem(null);
    this.root = el(
      "div",
      { class: "touch-controls" },
      this.zone,
      el("div", { class: "touch-buttons" }, ...actions, ...(items ? [this.item] : [])),
      this.pause,
    );
    this.root.addEventListener("contextmenu", (event) => event.preventDefault());
    this.root.addEventListener("gesturestart", (event) => event.preventDefault());
    this.rotateOverlay = el(
      "div",
      { class: "rotate-overlay", role: "alert" },
      el("div", { class: "rotate-phone", "aria-hidden": "true" }),
      el("p", {}, "Rotate your phone"),
      el("p", { class: "muted" }, "Taxiworld plays in landscape."),
    );
    window.addEventListener("blur", this.releaseAll);
    document.addEventListener("visibilitychange", this.releaseAll);
    this.portrait.addEventListener("change", this.releaseAll);
  }

  setItem(item: ItemId | null): void {
    if (item === this.itemShown) return;
    this.itemShown = item;
    this.item.classList.toggle("is-empty", !item);
    this.item.setAttribute("aria-label", item ? `Use ${itemName(item)}` : "No item");
    this.item.replaceChildren(
      ...(item
        ? [itemIcon(item, "touch-icon"), el("span", { class: "touch-label" }, itemName(item))]
        : [el("span", { class: "touch-label" }, "Item")]),
    );
  }

  setPauseShown(shown: boolean): void {
    this.pause.hidden = !shown;
  }

  setNitroReady(ready: boolean): void {
    if (ready === this.nitroReady) return;
    this.nitroReady = ready;
    const nitro = this.buttons.get("nitro");
    if (!nitro) return;
    nitro.classList.toggle("is-disabled", !ready);
    nitro.setAttribute("aria-disabled", String(!ready));
  }

  flashItem(): void {
    this.item.classList.remove("is-flash");
    void this.item.offsetWidth;
    this.item.classList.add("is-flash");
  }

  dispose(): void {
    window.removeEventListener("blur", this.releaseAll);
    document.removeEventListener("visibilitychange", this.releaseAll);
    this.portrait.removeEventListener("change", this.releaseAll);
    this.pad.releaseAll();
  }

  private button(
    name: TouchButton,
    className: string,
    label: string,
    ...children: Node[]
  ): HTMLButtonElement {
    const button = el(
      "button",
      { type: "button", class: className, tabindex: -1, "aria-label": label },
      ...children,
    );
    this.bindButton(name, button);
    return button;
  }

  private bindButton(name: TouchButton, button: HTMLElement): void {
    this.buttons.set(name, button);
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.pad.press(event.pointerId, name);
      this.render();
      button.setPointerCapture(event.pointerId);
    });
    this.bindRelease(button);
  }

  private bindStick(): void {
    this.zone.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const rect = this.zone.getBoundingClientRect();
      if (
        !this.pad.startStick(event.pointerId, event.clientX - rect.left, event.clientY - rect.top)
      )
        return;
      this.zone.setPointerCapture(event.pointerId);
      this.render();
    });
    this.zone.addEventListener("pointermove", (event) => {
      const rect = this.zone.getBoundingClientRect();
      this.pad.moveStick(event.pointerId, event.clientX - rect.left, event.clientY - rect.top);
      this.render();
    });
    this.bindRelease(this.zone);
  }

  private bindRelease(target: HTMLElement): void {
    const release = (event: PointerEvent) => {
      this.pad.release(event.pointerId);
      this.render();
    };
    target.addEventListener("pointerup", release);
    target.addEventListener("pointercancel", release);
    target.addEventListener("lostpointercapture", release);
  }

  private readonly releaseAll = (): void => {
    this.pad.releaseAll();
    this.render();
  };

  private render(): void {
    const stick = this.pad.stick;
    this.base.hidden = !stick;
    this.hint.hidden = Boolean(stick);
    if (stick) {
      this.base.style.transform = `translate(${stick.originX}px, ${stick.originY}px)`;
      this.knob.style.transform = `translate(${stick.dx}px, ${stick.dy}px)`;
    }
    for (const [name, button] of this.buttons) {
      button.classList.toggle("is-pressed", this.pad.isPressed(name));
    }
  }
}
