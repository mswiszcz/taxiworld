import type { ItemId, PassengerKind } from "@taxiworld/shared";

const SVG = "http://www.w3.org/2000/svg";

const CROWN = "M3 18h18l-1.5-10-4.5 4-3-7-3 7-4.5-4z M3 20h18v2H3z";
const VIDEO =
  "M3 6h12a1 1 0 0 1 1 1v3l5-3v10l-5-3v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z";
const STAR =
  "M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.86L12 17.77 5.82 21 7 14.14 2 9.27l7.1-1.01L12 2z";
const ZOOM =
  "M10.5 3a7.5 7.5 0 1 0 4.65 13.38l4.23 4.24 1.77-1.77-4.24-4.23A7.5 7.5 0 0 0 10.5 3zm0 2.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10z";
const SHARE =
  "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92-1.31-2.92-2.92-2.92z";
const COPY =
  "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z";
const DOWNLOAD = "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z";

const ITEM_PATHS: Record<ItemId, string> = {
  juggernaut:
    "M4 3h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-1v2h-3v-2H8v2H5v-2H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M5 5v4h14V5z M5 11v4h14v-4z",
  magnet: "M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z M6 3h4v4H6z M14 3h4v4h-4z",
  shockwave:
    "M12 12h2v10h-2z M12 12H2V10h10z M11 11L4 4l1.4-1.4L12 9.2z M13 11l7-7 1.4 1.4L14 12.4z M11 13l-6.6 6.6L3 18.2l6.6-6.6z M13 13l6.6 6.6-1.4 1.4L11.6 14.4z",
  overdrive: "M13 2L4 14h6l-1 8 9-12h-6z",
  vault: "M12 2l6 7h-4v7h-4V9H6z M5 19h14v3H5z",
  midas:
    "M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 4l2.2 3.8L18 9l-1.5 5H7.5L6 9l3.8.8z M8 15.5h8v2H8z",
  tubeExpress: "M4 6h12l5 6-5 6H4l3.5-6z M9 9l3 3-3 3h3l3-3-3-3z",
  royalEscort:
    "M12 2l3 6-3-1.5L9 8z M6 10h12v2H6z M6 13l3.5 7L6 18.5 2.5 20z M18 13l3.5 7-3.5-1.5L14.5 20z",
  driftStorm: "M13 2L5 13h5l-1 9 8-11h-5z M3 17c2 3 6 4 10 3",
  rc: "M3 3h6L6.8 5.2 9 7.4 7.4 9 5.2 6.8 3 9z M21 3v6l-2.2-2.2-2.2 2.2L15 7.4l2.2-2.2L15 3z M3 21v-6l2.2 2.2 2.2-2.2L9 16.6l-2.2 2.2L9 21z M21 21h-6l2.2-2.2-2.2-2.2 1.6-1.6 2.2 2.2L21 15z M9.5 9.5h5v5h-5z",
  oilSlick:
    "M12 3c3.5 4.2 6 7.4 6 10.5a6 6 0 1 1-12 0C6 10.4 8.5 7.2 12 3z M9 14a3 3 0 0 0 3 3v-1.5a1.5 1.5 0 0 1-1.5-1.5z",
  rocketSpring: "M12 2l6 6h-4v3H10V8H6z M6 13h12v2H6z M7 16.5h10v2H7z M5 20h14v2H5z",
};

const CONTROL_PATHS = {
  drift: "M4 18c0-7 5-12 12-12h2V3l4 4.5L18 12V9h-2c-5 0-9 4-9 9z",
  nitro: "M3 5l7 7-7 7V5z M12 5l7 7-7 7V5z",
  bash: "M13 2l2 5h5l-4 3.5L18 16l-5-2.5L8 16l2-5.5L6 7h5z",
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

const PASSENGER_PATHS: Record<PassengerKind, string> = {
  regular: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21a7 7 0 0 1 14 0z",
  impatient: "M9 2h6v2H9z M12 5a8 8 0 1 0 8 8 8 8 0 0 0-8-8zm1 4v4.2l3.4 2-.9 1.6L11 14V9z",
  thrill: "M13 2L4 14h6l-1 8 9-12h-6z",
  tourist:
    "M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zm8 3a4 4 0 1 0 4 4 4 4 0 0 0-4-4z",
  group:
    "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M16 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z M3 20a6 6 0 0 1 12 0z M15.5 20a4.5 4.5 0 0 1 5.5-4.3V20z",
  nervous:
    "M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z",
  vip: CROWN,
};

export function videoIcon(className: string): SVGSVGElement {
  return icon(VIDEO, className);
}

export function starIcon(className: string): SVGSVGElement {
  return icon(STAR, className);
}

export function zoomIcon(className: string): SVGSVGElement {
  return icon(ZOOM, className);
}

export function shareIcon(className: string): SVGSVGElement {
  return icon(SHARE, className);
}

export function copyIcon(className: string): SVGSVGElement {
  return icon(COPY, className);
}

export function downloadIcon(className: string): SVGSVGElement {
  return icon(DOWNLOAD, className);
}

export function coinIcon(className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const outer = document.createElementNS(SVG, "circle");
  outer.setAttribute("cx", "12");
  outer.setAttribute("cy", "12");
  outer.setAttribute("r", "10");
  outer.setAttribute("fill", "#ffc42e");
  outer.setAttribute("stroke", "#161518");
  outer.setAttribute("stroke-width", "2.5");
  const inner = document.createElementNS(SVG, "circle");
  inner.setAttribute("cx", "12");
  inner.setAttribute("cy", "12");
  inner.setAttribute("r", "5");
  inner.setAttribute("fill", "#ffe169");
  svg.append(outer, inner);
  return svg;
}

export function passengerIcon(kind: PassengerKind, className: string): SVGSVGElement {
  return icon(PASSENGER_PATHS[kind], className);
}
