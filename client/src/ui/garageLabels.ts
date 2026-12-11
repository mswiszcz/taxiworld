import {
  CARS,
  COSMETICS,
  TUNING_PARTS,
  isCar,
  isTuningPart,
  type CabBody,
  type CosmeticId,
  type CosmeticKind,
  type ShopItemId,
  type TuningSlot,
} from "@taxiworld/shared";
import type { CarStats } from "../game/carStats.ts";
import type {
  Category,
  Chip,
  GarageTab,
  HomeEntry,
  PanelEntry,
  StatBar,
  Tile,
} from "../game/garageMenu.ts";
import { el } from "./dom.ts";

export const CATEGORY_LABELS: Record<Category, [long: string, short: string]> = {
  bodyKit: ["Body shop", "Body"],
  wheels: ["Wheels", "Wheels"],
  paint: ["Paint", "Paint"],
  decals: ["Vinyls", "Vinyls"],
  extras: ["Neon & extras", "Extras"],
  tuning: ["Performance", "Tune"],
};

export const CATEGORY_ICONS: Record<Category, string> = {
  bodyKit: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  wheels:
    "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM12 3v5M12 16v5M4.2 7.5l4.3 2.5M15.5 14l4.3 2.5M19.8 7.5l-4.3 2.5M8.5 14l-4.3 2.5",
  paint: "M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z",
  decals: "M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.1 6.6 19.2l1.3-6-4.5-4 6-.6z",
  extras: "M5 17h14M7 13h10l-1.5-5h-7zM9 17v2M15 17v2",
  tuning: "M4 17a8 8 0 1 1 16 0M12 17l4-6",
};

export const HOME_LABELS: Record<HomeEntry, string> = {
  drive: "Drive",
  solo: "Solo Practice",
  garage: "Garage",
  friends: "Play with friends",
  rewards: "Rewards & Goals",
};

export const HOME_ICONS: Partial<Record<HomeEntry, string>> = {
  solo: "M12 11a4 4 0 1 0 0-.1M4 21c0-4 4-6 8-6s8 2 8 6",
  garage: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  friends:
    "M8 11a3 3 0 1 0 0-.1M16 11a3 3 0 1 0 0-.1M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5",
  rewards: "M6 21V4M6 4h12l-2 4 2 4H6",
};

export const GARAGE_TAB_LABELS: Record<GarageTab, string> = {
  cabs: "Cabs",
  customise: "Customise",
  persona: "Driver Persona",
};

export const GARAGE_TAB_ICONS: Record<GarageTab, string> = {
  cabs: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  customise: "M14 4l6 6-9 9H5v-6zM12 6l6 6",
  persona: "M12 11a4 4 0 1 0 0-.1M4 21c0-4 4-6 8-6s8 2 8 6",
};

export const PANEL_LABELS: Record<PanelEntry, string> = {
  challenges: "Challenges",
  pass: "Rush Pass",
  hotShift: "Hot Shift",
  passport: "Passport",
  leaderboard: "Leaderboard",
};

export const PANEL_ICONS: Record<PanelEntry, string> = {
  challenges: "M6 21V4M6 4h12l-2 4 2 4H6",
  pass: "M12 2l3.1 6.3L22 9.3l-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z",
  hotShift: "M13 2L4 14h7l-1 8 9-12h-7z",
  passport: "M6 3h11v18H6zM12 9.5a2.5 2.5 0 1 0 0 .1M9 16h6",
  leaderboard: "M4 20V12h5v8M10 20V6h5v14M16 20v-6h5v6",
};

export const STREAK_ICON = "M7 4v3M17 4v3M4 9h16M5 6h14v14H5zM9 14l2 2 4-4";
export const SCHOOL_ICON = "M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5";
export const WHEEL_ICON =
  "M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20zm0 7a3 3 0 1 0 0 6a3 3 0 0 0 0-6zM12 2v5M12 17v5M2 12h5M17 12h5";

export const CATEGORY_NOTES: Partial<Record<Category, string>> = {
  bodyKit: "Aero bumpers, skirts, bonnets, wings and roof scoops fit per car.",
  wheels: "Rims, rim paint, stance and brake calipers fit per car.",
  paint: "Paint, finish and tints fit per car.",
  decals: "Vinyl wraps, colour, bands, stripes and graphics fit per car.",
  extras: "Underglow neon, roof sign, trail, horn and plate style fit per car.",
};

const SLOT_LABELS: Record<TuningSlot, string> = {
  engine: "Engine",
  suspension: "Suspension",
  tyres: "Tyres",
  body: "Body",
};

const KIND_LABELS: Record<CosmeticKind, string> = {
  paint: "Paint",
  roofSign: "Roof sign",
  trail: "Trail",
  horn: "Horn",
  finish: "Paint finish",
  windowTint: "Window tint",
  lightTint: "Lamp tint",
  underglow: "Underglow neon",
  rimPaint: "Rim paint",
  caliper: "Brake calipers",
  decalWrap: "Vinyl wraps",
  decalColor: "Vinyl colour",
  decalBand: "Chequer band",
  decalStripe: "Stripes",
  decalGraphic: "Graphics",
  frontBumper: "Front bumper",
  rearBumper: "Rear bumper",
  skirts: "Side skirts",
  hood: "Bonnet",
  spoiler: "Spoiler",
  roofScoop: "Roof scoop",
  rims: "Rims",
  tyres: "Tyre stance",
  mirrors: "Mirrors",
  exhaust: "Exhaust tips",
  plateBg: "Plate colour",
  plateBorder: "Plate border",
};

export const BODY_LABELS: Record<CabBody, string> = {
  hackney: "Hackney livery",
  london: "London black cab",
};

const NONE_KINDS: ReadonlySet<CosmeticKind> = new Set([
  "decalWrap",
  "decalColor",
  "decalBand",
  "decalStripe",
  "decalGraphic",
  "underglow",
  "rimPaint",
  "caliper",
  "roofScoop",
  "trail",
]);

export const KIND_GLYPHS: Partial<Record<CosmeticKind, string>> = {
  horn: "H",
  finish: "F",
  decalBand: "B",
};

const PART_SVG_PATHS: Partial<Record<CosmeticKind, string>> = {
  frontBumper: "M5 24h54l-4 10H9l-4-10zm8 4h38",
  rearBumper: "M6 20h52l-3 14H9l-3-14zm8 8h10m20 0h10",
  skirts: "M4 26h56l-6 6H10l-6-6zm12 6v-6m32 6v-6",
  hood: "M10 14h44l6 18H4l6-18zm14 4h16v6H24z",
  spoiler: "M6 18h52v5H6zm14 5v10m24-10v10",
  roofScoop: "M12 28h40l-4-12H16l-4 12zm14-12v12",
  mirrors: "M10 28l10-12h18l8 12H10zm28-4h14",
  exhaust: "M8 22a6 6 0 1 0 12 0a6 6 0 1 0-12 0m24 0a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  rims: "M32 8a14 14 0 1 0 0 28a14 14 0 0 0 0-28zm0 9a5 5 0 1 0 0 10a5 5 0 0 0 0-10zM32 8v9m0 10v9M20 15l7 5m10 4l7 5m0-14l-7 5m-10 4l-7 5",
  tyres: "M14 28h36M18 16h28l6 12H12zM18 28a6 6 0 1 0 0 .1M46 28a6 6 0 1 0 0 .1",
  decalStripe: "M8 14h48v4H8zm0 10h48v4H8z",
  decalGraphic: "M32 8l6 10 12 2-9 8 2 11-11-5-11 5 2-11-9-8 12-2z",
};

export function hasPartArt(kind: CosmeticKind): boolean {
  return kind in PART_SVG_PATHS;
}

export function partArt(kind: CosmeticKind): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 64 40");
  svg.setAttribute("class", "garage-part-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", PART_SVG_PATHS[kind] ?? "M12 20h40M32 10v20");
  svg.append(path);
  return svg;
}

export function lockIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "garage-lock-svg");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG, "path");
  path.setAttribute("d", "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z");
  svg.append(path);
  return svg;
}

const STAT_LABELS: Record<keyof CarStats, string> = {
  speed: "Speed",
  acceleration: "Acceleration",
  handling: "Handling",
};

export const ACTION_VERBS = { buy: "Buy", equip: "Equip", unequip: "Unequip" } as const;

export const TUNING_NOTE = (name: string) =>
  `Tuning the ${name}. Parts fit every car and are equipped per car; pick another cab in Cabs to tune it.`;

const SVG = "http://www.w3.org/2000/svg";

export function itemName(item: ShopItemId): string {
  if (isCar(item)) return CARS[item].name;
  return isTuningPart(item) ? TUNING_PARTS[item].name : COSMETICS[item as CosmeticId].name;
}

export function chipLabel(chip: Chip): string {
  if (chip.type === "tuning") return SLOT_LABELS[chip.slot];
  if (chip.type === "cosmetic") return KIND_LABELS[chip.kind];
  return BODY_LABELS[chip.body];
}

function stockName(chip: Chip | undefined): string {
  return chip?.type === "cosmetic" && NONE_KINDS.has(chip.kind) ? "None" : "Stock";
}

export function tileName(tile: Tile, chip: Chip | undefined): string {
  return tile.item ? itemName(tile.item) : stockName(chip);
}

export function tileState(tile: Tile, equippedText = "Equipped"): string {
  if (tile.equipped) return equippedText;
  if (!tile.view) return "";
  if (tile.view.action === "equip") return tile.view.status;
  if (tile.view.action === "locked") return tile.view.unlock?.summary || tile.view.status;
  if (tile.view.action === "short") return `${tile.view.price}, ${tile.view.status}`;
  return tile.view.price;
}

export function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("garage-icon");
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}

export function cabArt(color: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 64 40");
  svg.setAttribute("class", "garage-cab-art");
  svg.setAttribute("aria-hidden", "true");
  const shapes: [string, string][] = [
    ["M4 30V22l8-2 8-10h22l10 10 8 2v8z", color],
    ["M22 13h9v7H16zM34 13h7l7 7H34z", "#9ed8ff"],
    ["M10 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0M42 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0", "#1b1b1f"],
  ];
  for (const [d, fill] of shapes) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", fill);
    svg.append(path);
  }
  return svg;
}

export function statBars(stats: readonly StatBar[]): HTMLElement[] {
  return stats.map(({ stat, now, next }) => {
    const base = Math.min(now, next);
    const change = Math.abs(next - now);
    const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
    const label = STAT_LABELS[stat];
    const text =
      change === 0
        ? `${label} ${Math.round(now * 100)}%`
        : `${label} ${Math.round(now * 100)}% to ${Math.round(next * 100)}%`;
    return el(
      "div",
      { class: "garage-stat", role: "img", "aria-label": text },
      el("span", { class: "garage-stat-label" }, label),
      el(
        "span",
        { class: "garage-stat-track" },
        el("span", { class: "garage-stat-fill", style: `width:${percent(base)}` }),
        change > 0
          ? el("span", {
              class: `garage-stat-change ${next > now ? "is-gain" : "is-loss"}`,
              style: `left:${percent(base)};width:${percent(change)}`,
            })
          : null,
      ),
    );
  });
}
