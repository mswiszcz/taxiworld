import { el } from "./dom.ts";

const GRADE_STEPS = 100;

export class BoostTint {
  readonly root: HTMLElement;
  private shown = 0;

  constructor(visible: boolean, root: HTMLElement = el("div", { class: "boost-tint" })) {
    this.root = root;
    this.root.hidden = !visible;
  }

  set(grade: number): void {
    const step = Math.round(grade * GRADE_STEPS);
    if (step === this.shown) return;
    this.shown = step;
    this.root.style.setProperty("--grade", (step / GRADE_STEPS).toFixed(2));
  }
}

const BOOST_LINES = 0.7;

export function speedLineLevel(lines: number, grade: number): number {
  return Math.max(lines, grade * BOOST_LINES);
}
