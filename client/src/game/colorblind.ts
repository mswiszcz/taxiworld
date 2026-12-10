import type { PassengerKind } from "@taxiworld/shared";

export const COLORBLIND_NOTE = "Uses yellow/blue high-contrast cues instead of red/green.";

export interface MinimapPalette {
  carrying: string;
  eventShut: string;
  eventRoadworks: string;
  revenge: string;
  customerLegend: string;
}

export const MINIMAP_COLORS: Readonly<Record<"default" | "colorblind", MinimapPalette>> = {
  default: {
    carrying: "#3be37a",
    eventShut: "#e5484d",
    eventRoadworks: "#f5a524",
    revenge: "#ff3b30",
    customerLegend: "#22c55e",
  },
  colorblind: {
    carrying: "#ffc21a",
    eventShut: "#ff4db8",
    eventRoadworks: "#38bdf8",
    revenge: "#ff4db8",
    customerLegend: "#38bdf8",
  },
};

export function minimapColors(colorblind: boolean): MinimapPalette {
  return colorblind ? MINIMAP_COLORS.colorblind : MINIMAP_COLORS.default;
}

export const COLORBLIND_PASSENGER_HEX: Readonly<Record<PassengerKind, string>> = {
  regular: "#38bdf8",
  impatient: "#ff5a8a",
  thrill: "#ff9f1c",
  nervous: "#e0f2fe",
  group: "#c084fc",
  tourist: "#2dd4bf",
  vip: "#ffd60a",
};

export function passengerDotColor(
  kind: PassengerKind,
  fallback: string,
  colorblind: boolean,
): string {
  return colorblind ? COLORBLIND_PASSENGER_HEX[kind] : fallback;
}

export type CustomerMarkerShape = "circle" | "triangle" | "diamond" | "square";

export function customerMarkerShape(kind: PassengerKind): CustomerMarkerShape {
  if (kind === "regular") return "circle";
  if (kind === "impatient") return "triangle";
  if (kind === "vip") return "diamond";
  return "square";
}

export function applyColorblindClass(on: boolean): void {
  if (typeof document === "undefined") return;
  document.documentElement?.classList?.toggle("colorblind", on);
}
