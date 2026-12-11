import type { ItemId } from "@taxiworld/shared";
import { itemName } from "../game/format.ts";
import type { TouchButton, TouchLayout, TouchPad } from "../input/touchPad.ts";
import { el } from "./dom.ts";
import { controlIcon, itemIcon } from "./icons.ts";

const ACTION_BUTTONS: readonly [
  Exclude<TouchButton, "item" | "bash" | "pause" | "left" | "right" | "brake">,
  string,
][] = [
  ["drift", "Drift"],
  ["nitro", "Nitro"],
];

export interface TouchBashState {
  visible: boolean;
  ready: boolean;
  yoink: boolean;
  cooldown: number;
}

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
  private readonly bash = el("button", {
    type: "button",
    class: "touch-btn touch-bash",
    tabindex: -1,
    hidden: true,
    "aria-label": "Bash or Yoink",
  });
  private readonly buttons = new Map<TouchButton, HTMLElement>();
  private readonly pause: HTMLButtonElement;
  private readonly portrait = window.matchMedia("(orientation: portrait)");
  private itemShown: ItemId | null | undefined;
  private nitroReady: boolean | undefined;
  private airborneShown: boolean | undefined;
  private bashKey = "";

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
    this.bindButton("bash", this.bash);
    this.setItem(null);
    this.setBashState({ visible: false, ready: false, yoink: false, cooldown: 0 });
    const left = this.button(
      "left",
      "touch-btn touch-left",
      "Left",
      el("span", { class: "touch-arrow", "aria-hidden": "true" }, "←"),
      el("span", { class: "touch-label" }, "Left"),
    );
    const right = this.button(
      "right",
      "touch-btn touch-right",
      "Right",
      el("span", { class: "touch-arrow", "aria-hidden": "true" }, "→"),
      el("span", { class: "touch-label" }, "Right"),
    );
    const steerPad = el("div", { class: "touch-steer-pad" }, left, right);
    const brake = this.button(
      "brake",
      "touch-btn touch-brake",
      "Brake",
      el("span", { class: "touch-label" }, "Brake"),
    );
    this.root = el(
      "div",
      { class: "touch-controls" },
      this.zone,
      steerPad,
      el(
        "div",
        { class: "touch-buttons" },
        brake,
        ...actions,
        this.bash,
        ...(items ? [this.item] : []),
      ),
      this.pause,
    );
    this.setLayout(this.pad.layout);
    this.root.addEventListener("contextmenu", (event) => event.preventDefault());
    this.root.addEventListener("gesturestart", (event) => event.preventDefault());
    const dismiss = el(
      "button",
      { type: "button", class: "btn rotate-dismiss" },
      "Play in portrait anyway",
    );
    this.rotateOverlay = el(
      "div",
      { class: "rotate-overlay", role: "alert" },
      el("div", { class: "rotate-phone", "aria-hidden": "true" }),
      el("p", {}, "Rotate your phone"),
      el("p", { class: "muted" }, "Taxiworld plays in landscape."),
      dismiss,
    );
    dismiss.addEventListener("click", () => {
      this.rotateOverlay.classList.add("is-dismissed");
      document.documentElement.classList.add("portrait-ok");
    });
    window.addEventListener("blur", this.releaseAll);
    document.addEventListener("visibilitychange", this.releaseAll);
    this.portrait.addEventListener("change", this.releaseAll);
  }

  setLayout(layout: TouchLayout): void {
    this.root.classList.toggle("is-arcade", layout === "arcade");
    this.root.classList.toggle("is-stick", layout === "stick");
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

  setAirborne(airborne: boolean): void {
    if (airborne === this.airborneShown) return;
    this.airborneShown = airborne;
    const drift = this.buttons.get("drift");
    if (!drift) return;
    drift.classList.toggle("is-stunt", airborne);
    drift.setAttribute("aria-label", airborne ? "Mid-air stunt flip" : "Drift");
    const label = drift.querySelector(".touch-label");
    if (label) label.textContent = airborne ? "Flip!" : "Drift";
  }

  setBashState(state: TouchBashState): void {
    const label =
      state.cooldown > 0 ? `${Math.ceil(state.cooldown)}s` : state.yoink ? "Yoink!" : "Bash!";
    const key = `${state.visible}|${state.ready}|${state.yoink}|${label}`;
    if (key === this.bashKey) return;
    this.bashKey = key;
    this.bash.hidden = !state.visible;
    this.bash.classList.toggle("is-ready", state.ready);
    this.bash.classList.toggle("is-yoink", state.yoink);
    this.bash.classList.toggle("is-disabled", !state.ready);
    this.bash.setAttribute("aria-disabled", String(!state.ready));
    this.bash.setAttribute("aria-label", state.yoink ? "Yoink passenger" : "Bash rival");
    this.bash.replaceChildren(
      controlIcon("bash", "touch-icon"),
      el("span", { class: "touch-label" }, label),
    );
  }

  flashItem(): void {
    this.item.classList.remove("is-flash");
    void this.item.offsetWidth;
    this.item.classList.add("is-flash");
  }

  dispose(): void {
    document.documentElement.classList.remove("portrait-ok");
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
