import { DEFAULT_QUICK_CHAT_WHEEL, QUICK_CHAT_MAP, type QuickChatId } from "@taxiworld/shared";
import {
  QuickChatState,
  WHEEL_SLOTS,
  digitToSlot,
  slotFromOffset,
  slotPosition,
} from "../game/quickChatWheel.ts";
import { el, setText } from "./dom.ts";
import { quickChatIcon } from "./quickChatIcons.ts";

const SLOT_RADIUS_PX = 134;

export interface QuickChatWheelOptions {
  slots?: readonly QuickChatId[];
  onPick: (emote: QuickChatId) => void;
}

export class QuickChatWheel {
  readonly root: HTMLElement;
  private readonly wheelSlots: readonly QuickChatId[];
  private readonly state: QuickChatState;
  private readonly slots: HTMLButtonElement[];
  private readonly hub: HTMLButtonElement;
  private readonly hubGlyph: HTMLElement;
  private readonly hubLabel: HTMLElement;
  private hubEmote: QuickChatId | undefined;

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
          "aria-label": emote.label,
        },
        el("span", { class: "quick-chat-glyph" }, quickChatIcon(emote.id, "quick-chat-glyph-svg")),
        el("span", { class: "quick-chat-key" }, String(index + 1)),
      ) as HTMLButtonElement;
      button.style.setProperty("--slot-x", `${pos.x.toFixed(1)}px`);
      button.style.setProperty("--slot-y", `${pos.y.toFixed(1)}px`);
      button.style.setProperty("--slot-accent", emote.accent);
      button.addEventListener("pointerenter", () => {
        this.state.hover(index);
        this.sync();
      });
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this.choose(index);
      });
      return button;
    });

    this.hubGlyph = el("span", { class: "quick-chat-hub-glyph" }, "T");
    this.hubLabel = el("span", { class: "quick-chat-hub-label", "aria-hidden": "true" });
    this.hub = el(
      "button",
      {
        type: "button",
        class: "quick-chat-hub",
        "aria-label": "Close quick chat",
      },
      this.hubGlyph,
      this.hubLabel,
    ) as HTMLButtonElement;
    this.hub.addEventListener("pointerenter", () => {
      this.state.hover(undefined);
      this.sync();
    });
    this.hub.addEventListener("click", (event) => {
      event.stopPropagation();
      this.close();
    });

    const ring = el("div", { class: "quick-chat-ring" }, ...this.slots, this.hub);
    this.root = el(
      "div",
      { class: "quick-chat-wheel", hidden: true, role: "dialog", "aria-label": "Quick chat" },
      ring,
    );
    this.root.addEventListener("click", () => this.close());

    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("blur", this.onBlur);
  }

  get open(): boolean {
    return this.state.open;
  }

  onKeyDownT(): void {
    this.state.onKeyDownT();
    this.sync();
  }

  close(): void {
    if (!this.state.open) return;
    this.state.close();
    this.sync();
  }

  dispose(): void {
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
    const hovered = this.state.hovered;
    this.slots.forEach((slot, index) => {
      slot.classList.toggle("is-active", index === hovered);
    });
    const hoveredId = hovered !== undefined ? this.wheelSlots[hovered] : undefined;
    const emote = hoveredId !== undefined ? QUICK_CHAT_MAP[hoveredId] : undefined;
    const nextEmote = emote?.id;
    if (nextEmote !== this.hubEmote) {
      this.hubEmote = nextEmote;
      if (nextEmote !== undefined) {
        this.hubGlyph.replaceChildren(quickChatIcon(nextEmote, "quick-chat-hub-svg"));
      } else {
        setText(this.hubGlyph, "T");
      }
    }
    setText(this.hubLabel, emote ? emote.label : "");
    this.hub.style.setProperty("--hub-accent", emote ? emote.accent : "var(--taxi)");
    this.hub.classList.toggle("has-emote", Boolean(emote));
  }

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== "KeyT" || !this.state.open) return;
    const picked = this.state.onKeyUpT();
    this.sync();
    if (picked) this.options.onPick(picked);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.state.open) return;
    const slot = digitToSlot(event.code);
    if (slot === undefined) return;
    event.preventDefault();
    this.choose(slot);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.state.open) return;
    const dx = event.clientX - window.innerWidth / 2;
    const dy = event.clientY - window.innerHeight / 2;
    const next = slotFromOffset(dx, dy);
    if (next !== this.state.hovered) {
      this.state.hover(next);
      this.sync();
    }
  };

  private readonly onBlur = (): void => {
    this.close();
  };
}
