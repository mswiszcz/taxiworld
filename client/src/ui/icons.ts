import type { ItemId } from "@taxiworld/shared";

const SVG = "http://www.w3.org/2000/svg";

const CROWN = "M3 18h18l-1.5-10-4.5 4-3-7-3 7-4.5-4z M3 20h18v2H3z";
const VIDEO =
  "M3 6h12a1 1 0 0 1 1 1v3l5-3v10l-5-3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z";

const ITEM_PATHS: Record<ItemId, string> = {
  turboTea:
    "M4 8h13v6a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z M17 9h1.5a2.5 2.5 0 0 1 0 5H17v-2h1.5a.5.5 0 0 0 0-1H17z M8 2c1 1.5-1 2.5 0 4 M12 2c1 1.5-1 2.5 0 4",
  oilSlick: "M12 2c4 6 7 9.5 7 13a7 7 0 0 1-14 0c0-3.5 3-7 7-13z",
  hailHorn: "M3 10h3l9-6v16l-9-6H3z M17 8a5 5 0 0 1 0 8 M19.5 5.5a9 9 0 0 1 0 13",
  brollyShield:
    "M12 2a10 10 0 0 1 10 10H2A10 10 0 0 1 12 2z M11 12h2v7a3 3 0 0 1-6 0h2a1 1 0 0 0 2 0z",
  peaSouper: "M6 19a4 4 0 0 1-.5-8A6 6 0 0 1 17 9.5 4.5 4.5 0 0 1 18 19z M2 21h20v1.5H2z",
  pigeonStrike: "M2 12c4-1 6-5 9-5 2 0 3 1 4 2l5-1-3 3c0 4-4 7-9 7H5l2-2c-3 0-5-2-5-4z",
  doubleDecker:
    "M4 3h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-1v2h-3v-2H8v2H5v-2H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M5 5v4h14V5z M5 11v4h14v-4z",
};

const CONTROL_PATHS = {
  drift: "M4 18c0-7 5-12 12-12h2V3l4 4.5L18 12V9h-2c-5 0-9 4-9 9z",
  hop: "M12 3l7 8h-4.5v5h-5v-5H5z M5 19h14v2H5z",
  dash: "M3 5l7 7-7 7V5z M12 5l7 7-7 7V5z",
  pause: "M6 4h4v16H6z M14 4h4v16h-4z",
} as const;

export type ControlIcon = keyof typeof CONTROL_PATHS;

function icon(path: string, className: string, label?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
  }
  const shape = document.createElementNS(SVG, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

export function crownIcon(className: string, label?: string): SVGSVGElement {
  return icon(CROWN, className, label);
}

export function itemIcon(item: ItemId, className: string): SVGSVGElement {
  return icon(ITEM_PATHS[item], className);
}

export function controlIcon(control: ControlIcon, className: string): SVGSVGElement {
  return icon(CONTROL_PATHS[control], className);
}

export function videoIcon(className: string): SVGSVGElement {
  return icon(VIDEO, className);
}
