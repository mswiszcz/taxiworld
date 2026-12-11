import { DEFAULT_QUICK_CHAT_WHEEL, QUICK_CHAT_MAP, type QuickChatId } from "@taxiworld/shared";
import { QuickChatState, WHEEL_SLOTS, digitToSlot, slotPosition } from "../game/quickChatWheel.ts";
import { el, setText } from "./dom.ts";
import { quickChatIcon } from "./quickChatIcons.ts";

const SLOT_RADIUS_PX = 134;

export interface QuickChatWheelOptions {
  slots?: readonly QuickChatId[];
  onPick: (emote: QuickChatId) => void;
  canOpen?: () => boolean;
  onHoverChange?: () => void;
  isCoolingDown?: () => boolean;
}

export class QuickChatWheel {
  readonly root: HTMLElement;
  private readonly ring: HTMLElement;
  private readonly wedge: HTMLElement;
  private readonly reticle: HTMLElement;
  private readonly wheelSlots: readonly QuickChatId[];
  private readonly state: QuickChatState;
  private readonly slots: HTMLButtonElement[];
  private readonly hub: HTMLButtonElement;
  private readonly hubKey: HTMLElement;
  private readonly hubGlyph: HTMLElement;
  private readonly hubLabel: HTMLElement;
  private readonly hubIcons = new Map<QuickChatId, SVGSVGElement>();
  private hubEmote: QuickChatId | undefined;
  private lastPointer: { x: number; y: number } | undefined;

  constructor(private readonly options: QuickChatWheelOptions) {
    this.wheelSlots =
      options.slots && options.slots.length === WHEEL_SLOTS
        ? [...options.slots]
        : [...DEFAULT_QUICK_CHAT_WHEEL];
    this.state = new QuickChatState(this.wheelSlots);
    this.slots = this.wheelSlots.map((id, index) => {
      const emote = QUICK_CHAT_MAP[id];
      const pos = slotPosition(index, SLOT_RADIUS_PX);
      const button = el(
        "button",
        {
          type: "button",
          class: "quick-chat-slot",
          tabindex: -1,
          "aria-label": emote.label,
        },
        el("span", { class: "quick-chat-glyph" }, quickChatIcon(emote.id, "quick-chat-glyph-svg")),
        el("span", { class: "quick-chat-key" }, String(index + 1)),
      ) as HTMLButtonElement;
      button.style.setProperty("--slot-x", `${pos.x.toFixed(1)}px`);
      button.style.setProperty("--slot-y", `${pos.y.toFixed(1)}px`);
      button.style.setProperty("--slot-accent", emote.accent);
      return button;
    });

    this.hubKey = el("span", { class: "quick-chat-hub-key" }, "Q");
    for (const id of this.wheelSlots) {
      if (this.hubIcons.has(id)) continue;
      const svg = quickChatIcon(id, "quick-chat-hub-svg");
      svg.style.display = "none";
      this.hubIcons.set(id, svg);
    }
    this.hubGlyph = el(
      "span",
      { class: "quick-chat-hub-glyph" },
      this.hubKey,
      ...this.hubIcons.values(),
    );
    this.hubLabel = el("span", { class: "quick-chat-hub-label", "aria-hidden": "true" });
    this.hub = el(
      "button",
      {
        type: "button",
        class: "quick-chat-hub",
        tabindex: -1,
        "aria-label": "Quick chat",
      },
      this.hubGlyph,
      this.hubLabel,
    ) as HTMLButtonElement;

    this.wedge = el("div", { class: "quick-chat-wedge", "aria-hidden": "true" });
    this.reticle = el("div", { class: "quick-chat-reticle", "aria-hidden": "true" });
    this.ring = el(
      "div",
      { class: "quick-chat-ring" },
      this.wedge,
      ...this.slots,
      this.hub,
      this.reticle,
    );
    this.root = el(
      "div",
      { class: "quick-chat-wheel", hidden: true, role: "dialog", "aria-label": "Quick chat" },
      this.ring,
    );
    this.root.addEventListener("pointerdown", this.onPointerDown);
    this.root.addEventListener("contextmenu", this.onContextMenu);

    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("blur", this.onBlur);
  }

  get open(): boolean {
    return this.state.open;
  }

  close(): void {
    if (!this.state.open) return;
    this.state.close();
    this.sync();
    this.syncReticle();
  }

  dispose(): void {
    this.root.removeEventListener("pointerdown", this.onPointerDown);
    this.root.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("blur", this.onBlur);
    this.root.remove();
  }

  private choose(index: number): void {
    const picked = this.state.pick(index);
    this.sync();
    if (picked) this.options.onPick(picked);
  }

  private sync(): void {
    this.root.hidden = !this.state.open;
    this.root.classList.toggle(
      "is-cooldown",
      this.state.open && Boolean(this.options.isCoolingDown?.()),
    );
    const hovered = this.state.hovered;
    this.slots.forEach((slot, index) => {
      slot.classList.toggle("is-active", index === hovered);
    });
    this.ring.classList.toggle("has-active", hovered !== undefined);
    this.ring.style.setProperty("--active-slot", String(hovered ?? 0));

    const hoveredId = hovered !== undefined ? this.wheelSlots[hovered] : undefined;
    const emote = hoveredId !== undefined ? QUICK_CHAT_MAP[hoveredId] : undefined;
    const nextEmote = emote?.id;
    if (nextEmote !== this.hubEmote) {
      if (this.hubEmote !== undefined) {
        const previousIcon = this.hubIcons.get(this.hubEmote);
        if (previousIcon) previousIcon.style.display = "none";
      }
      this.hubEmote = nextEmote;
      if (nextEmote !== undefined) {
        this.hubKey.hidden = true;
        const nextIcon = this.hubIcons.get(nextEmote);
        if (nextIcon) nextIcon.style.display = "";
      } else {
        this.hubKey.hidden = false;
      }
    }
    setText(this.hubLabel, emote ? emote.label : "");
    this.ring.style.setProperty("--hub-accent", emote ? emote.accent : "var(--taxi)");
    this.hub.classList.toggle("has-emote", Boolean(emote));
  }

  private syncReticle(): void {
    this.ring.style.setProperty("--cursor-x", `${this.state.vx.toFixed(1)}px`);
    this.ring.style.setProperty("--cursor-y", `${this.state.vy.toFixed(1)}px`);
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.state.open) return;
    event.preventDefault();
    if (event.button === 0) {
      const picked = this.state.pickHovered();
      this.sync();
      this.syncReticle();
      if (picked) this.options.onPick(picked);
    } else if (event.button === 2) {
      this.close();
    }
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (this.state.open) event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== "KeyQ" || !this.state.open) return;
    const picked = this.state.onKeyUp();
    this.sync();
    this.syncReticle();
    if (picked) this.options.onPick(picked);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === "KeyQ") {
      if (
        event.repeat ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isInteractiveTarget(event.target)
      ) {
        return;
      }
      if (!(this.options.canOpen?.() ?? true)) return;
      event.preventDefault();
      this.state.onKeyDown();
      this.sync();
      this.syncReticle();
      return;
    }
    if (!this.state.open) return;
    const slot = digitToSlot(event.code);
    if (slot === undefined) return;
    event.preventDefault();
    this.choose(slot);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const dx = this.lastPointer ? event.clientX - this.lastPointer.x : event.movementX || 0;
    const dy = this.lastPointer ? event.clientY - this.lastPointer.y : event.movementY || 0;
    this.lastPointer = { x: event.clientX, y: event.clientY };
    if (!this.state.open || (dx === 0 && dy === 0)) return;
    const prev = this.state.hovered;
    const next = this.state.moveDelta(dx, dy);
    this.syncReticle();
    if (next !== prev) {
      this.sync();
      if (next !== undefined) this.options.onHoverChange?.();
    }
  };

  private readonly onBlur = (): void => {
    this.lastPointer = undefined;
    this.close();
  };
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLButtonElement ||
    target instanceof HTMLAnchorElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}
