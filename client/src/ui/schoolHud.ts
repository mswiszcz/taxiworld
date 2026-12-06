import type { Lesson } from "@taxiworld/shared";
import { formatLessonClock } from "../game/school.ts";
import { el, setText } from "./dom.ts";
import "./school.css";

export interface SchoolHudCallbacks {
  retry: () => void;
  quit: () => void;
}

export class SchoolHud {
  readonly element: HTMLElement;
  private readonly clock = el("p", { class: "school-clock ink" });
  private readonly readout = el("p", { class: "school-readout ink" });
  private readonly countdown = el("p", {
    class: "school-countdown ink",
    hidden: true,
    "aria-live": "assertive",
  });

  constructor(lesson: Lesson, callbacks: SchoolHudCallbacks) {
    const retry = el("button", { type: "button", class: "btn" }, "Retry (R)");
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
    );
  }

  setCountdown(value: number | null): void {
    this.countdown.hidden = value === null;
    if (value !== null) setText(this.countdown, value === 0 ? "GO!" : String(value));
  }

  update(timeLeft: number, readout: string): void {
    setText(this.clock, formatLessonClock(timeLeft));
    setText(this.readout, readout);
    this.readout.hidden = readout === "";
  }
}
