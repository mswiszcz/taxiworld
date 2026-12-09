import type { ItemId } from "@taxiworld/shared";

const SVG = "http://www.w3.org/2000/svg";

const CROWN = "M3 18h18l-1.5-10-4.5 4-3-7-3 7-4.5-4z M3 20h18v2H3z";
const VIDEO =
  "M3 6h12a1 1 0 0 1 1 1v3l5-3v10l-5-3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z";

const ITEM_PATHS: Record<ItemId, string> = {
  juggernaut:
    "M4 3h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-1v2h-3v-2H8v2H5v-2H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M5 5v4h14V5z M5 11v4h14v-4z",
  magnet: "M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z M6 3h4v4H6z M14 3h4v4h-4z",
  shockwave:
    "M12 12h2v10h-2z M12 12H2V10h10z M11 11L4 4l1.4-1.4L12 9.2z M13 11l7-7 1.4 1.4L14 12.4z M11 13l-6.6 6.6L3 18.2l6.6-6.6z M13 13l6.6 6.6-1.4 1.4L11.6 14.4z",
  overdrive: "M13 2L4 14h6l-1 8 9-12h-6z",
  freezeClock: "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm1 5h-2v6l5 3 1-1.7-4-2.4z M9 1h6v2H9z",
};

const CONTROL_PATHS = {
  drift: "M4 18c0-7 5-12 12-12h2V3l4 4.5L18 12V9h-2c-5 0-9 4-9 9z",
  nitro: "M3 5l7 7-7 7V5z M12 5l7 7-7 7V5z",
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
