import { el } from "./dom.ts";

const SVG = "http://www.w3.org/2000/svg";

type Shape = [tag: string, attributes: Record<string, string | number>];

function svg(className: string, label: string | undefined, shapes: Shape[]): SVGSVGElement {
  const root = document.createElementNS(SVG, "svg");
  root.setAttribute("viewBox", "0 0 64 64");
  root.setAttribute("class", className);
  if (label) {
    root.setAttribute("role", "img");
    root.setAttribute("aria-label", label);
  } else {
    root.setAttribute("aria-hidden", "true");
  }
  for (const [tag, attributes] of shapes) {
    const node = document.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    root.append(node);
  }
  return root;
}

const INK = "#1b1b1f";

export function passengerAvatar(color: string, className: string): SVGSVGElement {
  return svg(className, undefined, [
    ["circle", { cx: 32, cy: 32, r: 31, fill: "#ffe7a6" }],
    [
      "path",
      { d: "M8 64c2-13 11-17 24-17s22 4 24 17z", fill: color, stroke: INK, "stroke-width": 2 },
    ],
    [
      "rect",
      {
        x: 18,
        y: 14,
        width: 28,
        height: 28,
        rx: 8,
        fill: "#f2c39b",
        stroke: INK,
        "stroke-width": 2,
      },
    ],
    ["path", { d: "M17 24c0-8 6-11 15-11s15 3 15 11c-4-3-9-4-15-4s-11 1-15 4z", fill: "#5a3a24" }],
    ["circle", { cx: 26, cy: 29, r: 2.4, fill: INK }],
    ["circle", { cx: 38, cy: 29, r: 2.4, fill: INK }],
    [
      "path",
      {
        d: "M26 35c3 3 9 3 12 0",
        fill: "none",
        stroke: INK,
        "stroke-width": 2.2,
        "stroke-linecap": "round",
      },
    ],
  ]);
}

/** An `<img>` that stays hidden until the badge resolves; a failed badge leaves it hidden. */
export function personaImage(
  badge: Promise<string>,
  alt: string,
  className: string,
): HTMLImageElement {
  const image = el("img", { class: className, alt, hidden: true });
  badge.then(
    (src) => {
      image.src = src;
      image.hidden = false;
    },
    (error: unknown) => console.warn("Persona badge did not render", error),
  );
  return image;
}
