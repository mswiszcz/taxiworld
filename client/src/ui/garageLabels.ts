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
import type { Category, Chip, HomeEntry, StatBar, Tile } from "../game/garageMenu.ts";
import { el } from "./dom.ts";

export const CATEGORY_LABELS: Record<Category, [long: string, short: string]> = {
  tuning: ["Tuning", "Tune"],
  paint: ["Paint", "Paint"],
  decals: ["Decals", "Decals"],
  bodyKit: ["Body kit", "Kit"],
  extras: ["Extras", "Extras"],
};

export const CATEGORY_ICONS: Record<Category, string> = {
  tuning: "M4 17a8 8 0 1 1 16 0M12 17l4-6",
  paint: "M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z",
  decals: "M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.1 6.6 19.2l1.3-6-4.5-4 6-.6z",
  bodyKit: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  extras: "M8 5h8l2 4H6zM4 9h16v7H4zM8 12h8",
};

export const HOME_LABELS: Record<HomeEntry, string> = {
  drive: "Drive",
  friends: "Play with friends",
  school: "Driving School",
  cabs: "Cabs",
  customise: "Customise",
  persona: "Persona",
  challenges: "Challenges",
  passport: "Passport",
  leaderboard: "Leaderboard",
};

export const HOME_ICONS: Partial<Record<HomeEntry, string>> = {
  friends:
    "M8 11a3 3 0 1 0 0-.1M16 11a3 3 0 1 0 0-.1M3 20c0-3 2.5-5 5-5s5 2 5 5M11 20c0-3 2.5-5 5-5s5 2 5 5",
  school: "M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5",
  cabs: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  customise: "M14 4l6 6-9 9H5v-6zM12 6l6 6",
  persona: "M12 11a4 4 0 1 0 0-.1M4 21c0-4 4-6 8-6s8 2 8 6",
  challenges: "M6 21V4M6 4h12l-2 4 2 4H6",
  passport: "M6 3h11v18H6zM12 9.5a2.5 2.5 0 1 0 0 .1M9 16h6",
  leaderboard: "M4 20V12h5v8M10 20V6h5v14M16 20v-6h5v6",
};

export const CATEGORY_NOTES: Partial<Record<Category, string>> = {
  paint: "Paint, finish and tints show on every car you drive.",
  decals: "Decals layer in order: chequer band, then stripes, then a graphic.",
  bodyKit: "Body-kit parts are fitted per car and change looks only, never handling.",
  extras: "Roof sign, trail, horn and your plate show on every car, the London cab too.",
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
  decalBand: "Chequer band",
  decalStripe: "Stripes",
  decalGraphic: "Graphics",
  frontBumper: "Front bumper",
  rearBumper: "Rear bumper",
  skirts: "Side skirts",
  hood: "Bonnet",
  spoiler: "Spoiler",
  rims: "Rims",
  tyres: "Tyre profile",
  mirrors: "Mirrors",
  exhaust: "Exhaust tips",
};

export const BODY_LABELS: Record<CabBody, string> = {
  hackney: "Hackney livery",
  london: "London black cab",
};

const NONE_KINDS: ReadonlySet<CosmeticKind> = new Set([
  "decalBand",
  "decalStripe",
  "decalGraphic",
  "trail",
]);

export const KIND_GLYPHS: Partial<Record<CosmeticKind, string>> = {
  horn: "♪",
  finish: "◐",
  decalBand: "▦",
};

const STAT_LABELS: Record<keyof CarStats, string> = {
  speed: "Speed",
  acceleration: "Acceleration",
  handling: "Handling",
};

export const ACTION_VERBS = { buy: "Buy", equip: "Equip", unequip: "Unequip" } as const;

export const TUNING_NOTE = (name: string) =>
  `Tuning the ${name}. Parts fit every car and are equipped per car; pick another car on the main screen to tune it.`;

const SVG = "http://www.w3.org/2000/svg";

export function itemName(item: ShopItemId): string {
  if (isCar(item)) return CARS[item].name;
  return isTuningPart(item) ? TUNING_PARTS[item].name : COSMETICS[item as CosmeticId].name;
}

export function chipLabel(chip: Chip): string {
  if (chip.type === "tuning") return SLOT_LABELS[chip.slot];
  if (chip.type === "cosmetic") return KIND_LABELS[chip.kind];
  if (chip.type === "body") return BODY_LABELS[chip.body];
  return "Plate";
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
