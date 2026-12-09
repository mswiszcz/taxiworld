import {
  DIAL_START_DEGREES,
  DIAL_SWEEP_DEGREES,
  arcPath,
  dialFraction,
  dialTicks,
  needleDegrees,
  polar,
} from "../game/dial.ts";
import { el, setText } from "./dom.ts";
import { Spring1D, prefersReducedMotion } from "./spring.ts";

const SVG = "http://www.w3.org/2000/svg";
const CENTRE = 60;
const ARC_RADIUS = 48;
const SPEEDO_SEGS = 24;
const SEG_STEP = DIAL_SWEEP_DEGREES / SPEEDO_SEGS;
const SEG_GAP_DEG = 1.6;

function bandForSegment(index: number): "cyan" | "taxi" | "red" {
  if (index < 12) return "cyan";
  if (index < 18) return "taxi";
  return "red";
}

function node<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

export class Speedometer {
  readonly root: HTMLElement;
  private readonly value = el("span", { class: "speedo-value" });
  private readonly needle = node("g", { class: "speedo-needle" });
  private readonly segments: SVGPathElement[] = [];
  private readonly ticks = node("g", {});
  private readonly needleSpring = new Spring1D(DIAL_START_DEGREES, 210, 15);
  private elapsed = 0;
  private maxMph = 0;
  private shownMph = -1;
  private litCount = -1;
  private lastHeat = "";
  private lastAngle = NaN;

  constructor() {
    const dial = node("svg", {
      viewBox: "0 0 120 120",
      class: "speedo-dial",
      "aria-hidden": "true",
    });
    dial.append(node("circle", { cx: CENTRE, cy: CENTRE, r: 58, class: "speedo-face" }));
    for (let i = 0; i < SPEEDO_SEGS; i++) {
      const from = DIAL_START_DEGREES + i * SEG_STEP + SEG_GAP_DEG;
      const to = DIAL_START_DEGREES + (i + 1) * SEG_STEP - SEG_GAP_DEG;
      const seg = node("path", {
        d: arcPath(CENTRE, CENTRE, ARC_RADIUS, from, to),
        class: "speedo-seg",
        "data-band": bandForSegment(i),
      });
      this.segments.push(seg);
      dial.append(seg);
    }
    dial.append(this.ticks);
    this.needle.append(
      node("polygon", {
        points: `${CENTRE - 8},${CENTRE - 3.5} ${CENTRE + 44},${CENTRE} ${CENTRE - 8},${CENTRE + 3.5}`,
        class: "speedo-needle-shape",
      }),
      node("circle", { cx: CENTRE, cy: CENTRE, r: 6, class: "speedo-hub" }),
    );
    dial.append(this.needle);
    this.needle.setAttribute(
      "transform",
      `rotate(${DIAL_START_DEGREES.toFixed(1)} ${CENTRE} ${CENTRE})`,
    );
    this.root = el(
      "div",
      { class: "hud-speedo", role: "img", "aria-label": "Speed" },
      dial,
      el("div", { class: "speedo-flame", "aria-hidden": "true" }),
      el(
        "div",
        { class: "speedo-readout" },
        this.value,
        el("span", { class: "speedo-unit" }, "mph"),
      ),
    );
  }

  impulse(velocity: number): void {
    if (!prefersReducedMotion()) this.needleSpring.impulse(velocity);
  }

  setMax(maxMph: number): void {
    if (maxMph === this.maxMph) return;
    this.maxMph = maxMph;
    this.shownMph = -1;
    this.litCount = -1;
    this.ticks.replaceChildren(
      ...dialTicks(maxMph).map((mph) => {
        const angle = needleDegrees(dialFraction(mph, maxMph));
        const [x0, y0] = polar(CENTRE, CENTRE, 38, angle);
        const [x1, y1] = polar(CENTRE, CENTRE, 42, angle);
        return node("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: "speedo-tick" });
      }),
    );
  }

  update(mph: number, boost: boolean, dt = 1 / 60): void {
    this.elapsed += Math.max(0, dt);
    this.root.classList.toggle("is-boost", boost);

    const reduced = prefersReducedMotion();
    const fraction = dialFraction(mph, this.maxMph);
    const targetDeg = needleDegrees(fraction);
    const sprung = reduced ? targetDeg : this.needleSpring.step(targetDeg, dt);
    const jitter = boost && !reduced ? Math.sin(this.elapsed * 48) * 2.2 : 0;
    const angle = sprung + jitter;
    if (Number.isNaN(this.lastAngle) || Math.abs(angle - this.lastAngle) > 0.05) {
      this.lastAngle = angle;
      this.needle.setAttribute("transform", `rotate(${angle.toFixed(1)} ${CENTRE} ${CENTRE})`);
    }

    const heat = boost ? "1" : Math.max(0, (fraction - 0.6) * 2).toFixed(2);
    if (heat !== this.lastHeat) {
      this.lastHeat = heat;
      this.root.style.setProperty("--dial-heat", heat);
    }

    const lit = Math.round(fraction * SPEEDO_SEGS);
    if (lit !== this.litCount) {
      this.litCount = lit;
      for (let i = 0; i < SPEEDO_SEGS; i++) {
        this.segments[i]!.classList.toggle("is-lit", i < lit);
      }
    }

    if (mph === this.shownMph) return;
    this.shownMph = mph;
    setText(this.value, String(mph));
    this.root.setAttribute("aria-label", `Speed ${mph} mph`);
  }
}
