import type { DriverSpec } from "@taxiworld/shared";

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

function hatShapes(spec: DriverSpec): Shape[] {
  if (spec.hat === "flatcap") {
    return [
      ["path", { d: "M14 24c2-10 34-12 37 0z", fill: "#6b5a45", stroke: INK, "stroke-width": 2 }],
      ["path", { d: "M44 23c6 0 11 2 11 4H40z", fill: "#56483a", stroke: INK, "stroke-width": 2 }],
    ];
  }
  if (spec.hat === "beanie") {
    return [
      ["path", { d: "M13 26c0-16 38-16 38 0z", fill: spec.jacket, stroke: INK, "stroke-width": 2 }],
      ["rect", { x: 12, y: 22, width: 40, height: 6, rx: 3, fill: "#f4f1ea", stroke: INK }],
      ["circle", { cx: 32, cy: 9, r: 4, fill: "#f4f1ea", stroke: INK, "stroke-width": 2 }],
    ];
  }
  return [
    [
      "path",
      {
        d: "M14 30c-2-14 10-20 20-19 12 1 18 8 16 19-4-6-10-8-18-8s-14 2-18 8z",
        fill: spec.hair,
        stroke: INK,
        "stroke-width": 2,
      },
    ],
  ];
}

export function driverPortrait(spec: DriverSpec, className: string): SVGSVGElement {
  return svg(className, `${spec.name} portrait`, [
    ["circle", { cx: 32, cy: 32, r: 31, fill: "#7fd0ff" }],
    [
      "path",
      {
        d: "M6 64c2-14 12-18 26-18s24 4 26 18z",
        fill: spec.jacket,
        stroke: INK,
        "stroke-width": 2,
      },
    ],
    ["rect", { x: 27, y: 38, width: 10, height: 9, fill: spec.skin }],
    [
      "rect",
      {
        x: 15,
        y: 16,
        width: 34,
        height: 30,
        rx: 9,
        fill: spec.skin,
        stroke: INK,
        "stroke-width": 2,
      },
    ],
    ["path", { d: "M15 26c0-8 6-11 17-11s17 3 17 11c-5-3-11-4-17-4s-12 1-17 4z", fill: spec.hair }],
    ["rect", { x: 18, y: 28, width: 12, height: 6, rx: 2, fill: INK }],
    ["rect", { x: 34, y: 28, width: 12, height: 6, rx: 2, fill: INK }],
    ["rect", { x: 29, y: 29, width: 6, height: 2, fill: INK }],
    ["rect", { x: 20, y: 29, width: 4, height: 1.5, fill: "#9ad7ff" }],
    ["rect", { x: 36, y: 29, width: 4, height: 1.5, fill: "#9ad7ff" }],
    [
      "path",
      {
        d: "M26 39c3 3 9 3 12 0",
        fill: "none",
        stroke: INK,
        "stroke-width": 2.2,
        "stroke-linecap": "round",
      },
    ],
    ...hatShapes(spec),
  ]);
}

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
