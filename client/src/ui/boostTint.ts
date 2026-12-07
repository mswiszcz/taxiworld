import { el } from "./dom.ts";
import "./vignette.css";

const GRADE_STEPS = 100;

export class BoostTint {
  readonly root: HTMLElement;
  private shown = 0;

  constructor(tinted: boolean, root: HTMLElement = el("div", { class: "game-vignette" })) {
    this.root = root;
    this.root.classList.toggle("is-tinted", tinted);
  }

  set(grade: number): void {
    const step = Math.round(grade * GRADE_STEPS);
    if (step === this.shown) return;
    this.shown = step;
    this.root.style.setProperty("--grade", (step / GRADE_STEPS).toFixed(2));
  }
}

export function speedLineLevel(lines: number, grade: number): number {
  return Math.max(lines, grade);
}
