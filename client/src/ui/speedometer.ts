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

const SVG = "http://www.w3.org/2000/svg";
const CENTRE = 60;
const ARC_RADIUS = 50;
const BANDS: [number, number, string][] = [
  [0, 0.45, "#2fd0ff"],
  [0.45, 0.75, "#ffc21a"],
  [0.75, 1, "#ff3d5a"],
];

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
  private readonly live = node("path", {
    class: "speedo-live",
    d: arcPath(
      CENTRE,
      CENTRE,
      ARC_RADIUS,
      DIAL_START_DEGREES,
      DIAL_START_DEGREES + DIAL_SWEEP_DEGREES,
    ),
    pathLength: 1,
    "stroke-dasharray": 1,
    "stroke-dashoffset": 1,
  });
  private readonly ticks = node("g", {});
  private maxMph = 0;
  private shownMph = -1;

  constructor() {
    const dial = node("svg", {
      viewBox: "0 0 120 120",
      class: "speedo-dial",
      "aria-hidden": "true",
    });
    dial.append(node("circle", { cx: CENTRE, cy: CENTRE, r: 58, class: "speedo-face" }));
    const end = DIAL_START_DEGREES + DIAL_SWEEP_DEGREES;
    dial.append(
      node("path", {
        d: arcPath(CENTRE, CENTRE, ARC_RADIUS, DIAL_START_DEGREES, end),
        class: "speedo-track",
      }),
    );
    for (const [from, to, color] of BANDS) {
      dial.append(
        node("path", {
          d: arcPath(CENTRE, CENTRE, ARC_RADIUS, needleDegrees(from), needleDegrees(to)),
          class: "speedo-band",
          stroke: color,
        }),
      );
    }
    dial.append(this.live, this.ticks);
    this.needle.append(
      node("polygon", {
        points: `${CENTRE - 8},${CENTRE - 3.5} ${CENTRE + 44},${CENTRE} ${CENTRE - 8},${CENTRE + 3.5}`,
        class: "speedo-needle-shape",
      }),
      node("circle", { cx: CENTRE, cy: CENTRE, r: 6, class: "speedo-hub" }),
    );
    dial.append(this.needle);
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

  setMax(maxMph: number): void {
    if (maxMph === this.maxMph) return;
    this.maxMph = maxMph;
    this.shownMph = -1;
    this.ticks.replaceChildren(
      ...dialTicks(maxMph).map((mph) => {
        const angle = needleDegrees(dialFraction(mph, maxMph));
        const [x0, y0] = polar(CENTRE, CENTRE, 40, angle);
        const [x1, y1] = polar(CENTRE, CENTRE, 45, angle);
        return node("line", { x1: x0, y1: y0, x2: x1, y2: y1, class: "speedo-tick" });
      }),
    );
  }

  update(mph: number, boost: boolean): void {
    this.root.classList.toggle("is-boost", boost);
    if (mph === this.shownMph) return;
    this.shownMph = mph;
    setText(this.value, String(mph));
    this.root.setAttribute("aria-label", `Speed ${mph} mph`);
    const fraction = dialFraction(mph, this.maxMph);
    const angle = needleDegrees(fraction);
    this.needle.setAttribute("transform", `rotate(${angle.toFixed(1)} ${CENTRE} ${CENTRE})`);
    this.live.style.strokeDashoffset = (1 - fraction).toFixed(4);
  }
}
