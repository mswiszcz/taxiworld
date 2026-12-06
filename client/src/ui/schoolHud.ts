import type { Lesson } from "@taxiworld/shared";
import { formatClock } from "../game/format.ts";
import { SCHOOL_MENU } from "../game/menuContext.ts";
import { el, setText } from "./dom.ts";
import { ModalLayer } from "./modalLayer.ts";
import "./school.css";

export interface SchoolHudCallbacks {
  retry: () => void;
  quit: () => void;
}

export interface SchoolHudOptions {
  keyboard: boolean;
  attribution: string;
}

export class SchoolHud {
  readonly element: HTMLElement;
  readonly modal: ModalLayer;
  private readonly clock = el("p", { class: "school-clock ink" });
  private readonly readout = el("p", { class: "school-readout ink" });
  private readonly countdown = el("p", {
    class: "school-countdown ink",
    hidden: true,
    "aria-live": "assertive",
  });

  constructor(
    lesson: Lesson,
    callbacks: SchoolHudCallbacks,
    { keyboard, attribution }: SchoolHudOptions,
  ) {
    this.modal = new ModalLayer(SCHOOL_MENU, attribution);
    const retry = el("button", { type: "button", class: "btn" }, keyboard ? "Retry (R)" : "Retry");
    retry.addEventListener("click", () => callbacks.retry());
    const quit = el("button", { type: "button", class: "btn" }, "Quit");
    quit.addEventListener("click", () => callbacks.quit());

    this.element = el(
      "div",
      { class: "school-hud" },
      el(
        "div",
        { class: "school-hud-top" },
        el(
          "div",
          { class: "school-hud-centre" },
          this.clock,
          el("p", { class: "school-hud-instruction ink" }, lesson.instruction),
        ),
        el(
          "div",
          { class: "school-hud-side" },
          this.readout,
          el("div", { class: "school-hud-actions" }, retry, quit),
        ),
      ),
      this.countdown,
      this.modal.root,
    );
  }

  setCountdown(value: number | null): void {
    this.countdown.hidden = value === null;
    if (value !== null) setText(this.countdown, value === 0 ? "GO!" : String(value));
  }

  update(timeLeft: number, readout: string): void {
    setText(this.clock, formatClock(timeLeft));
    setText(this.readout, readout);
    this.readout.hidden = readout === "";
  }
}
