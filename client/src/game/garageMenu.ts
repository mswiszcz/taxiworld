import {
  CARS,
  COSMETIC_IDS,
  COSMETICS,
  TUNING_PART_IDS,
  TUNING_PARTS,
  TUNING_SLOTS,
  fitsCar,
  tunedSpec,
  type CabBody,
  type CarId,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticLoadout,
  type ShopItemId,
  type ShopState,
  type TuningLoadout,
  type TuningPartId,
  type TuningSlot,
} from "@taxiworld/shared";
import type { Cue } from "../audio/sound.ts";
import { HORN_VARIANTS, type HornVariant } from "./cabLook.ts";
import { carStats, type CarStats } from "./carStats.ts";
import { itemView, shopCosmetics, STYLE_TABS, styleLock, tryOn, type ItemView } from "./garage.ts";
import type { GarageFocus } from "./garageFocus.ts";

export const CATEGORIES = [
  "tuning",
  "paint",
  "decals",
  "bodyKit",
  "extras",
  "challenges",
  "passport",
] as const;
export type Category = (typeof CATEGORIES)[number];

export type PanelCategory = "challenges" | "passport";

export type Chip =
  | { type: "tuning"; slot: TuningSlot }
  | { type: "cosmetic"; kind: CosmeticKind }
  | { type: "plate" };

export interface Tile {
  item: ShopItemId | undefined;
  view: ItemView | undefined;
  equipped: boolean;
  swatch: string | undefined;
}

export interface MenuContext {
  shop: ShopState;
  car: CarId;
  body: CabBody;
}

export type Level = "rail" | "strip";

export interface MenuState {
  category: Category;
  chip: number;
  tile: number;
  level: Level;
}

export type ShopRequest =
  { verb: "buy" | "equip" | "unequip"; item: ShopItemId } | { verb: "plate" };

export type MenuAction =
  ShopRequest | { verb: "short"; item: ShopItemId } | { verb: "enter" } | { verb: "none" };

export interface RailEntry {
  category: Category;
  locked: boolean;
  panel: boolean;
}

export interface StatBar {
  stat: keyof CarStats;
  now: number;
  next: number;
}

export interface MenuView {
  rail: RailEntry[];
  category: Category;
  level: Level;
  lock: string | undefined;
  chips: Chip[];
  chip: number;
  tiles: Tile[];
  tile: number;
  focused: Tile | undefined;
  tryOn: CosmeticLoadout | undefined;
  focus: GarageFocus;
  action: MenuAction;
  back: "rail" | "close";
  stats: StatBar[] | undefined;
  horn: HornVariant | undefined;
}

export type Intent =
  | "up"
  | "down"
  | "left"
  | "right"
  | "nextChip"
  | "prevChip"
  | "act"
  | "back"
  | { pick: "category"; category: Category }
  | { pick: "chip" | "tile"; index: number };

export interface Step {
  state: MenuState;
  request: ShopRequest | undefined;
  close: boolean;
  cues: Cue[];
}

const STYLE_CATEGORIES = ["paint", "decals", "bodyKit", "extras"] as const;
type StyleCategory = (typeof STYLE_CATEGORIES)[number];

const SWATCH_KINDS: ReadonlySet<CosmeticKind> = new Set([
  "paint",
  "windowTint",
  "lightTint",
  "roofSign",
  "trail",
]);

const KIND_FOCUS: Record<CosmeticKind, GarageFocus> = {
  paint: "whole",
  finish: "whole",
  trail: "whole",
  horn: "whole",
  frontBumper: "front",
  hood: "front",
  lightTint: "front",
  rearBumper: "rear",
  spoiler: "rear",
  exhaust: "rear",
  skirts: "side",
  mirrors: "side",
  windowTint: "side",
  decalBand: "side",
  decalStripe: "side",
  decalGraphic: "side",
  rims: "wheel",
  tyres: "wheel",
  roofSign: "roof",
};

export const DONE_CUES: Record<ShopRequest["verb"], Cue> = {
  buy: "kaching",
  equip: "slam",
  unequip: "slam",
  plate: "slam",
};

export function isPanel(category: Category): category is PanelCategory {
  return category === "challenges" || category === "passport";
}

function isStyle(category: Category): category is StyleCategory {
  return (STYLE_CATEGORIES as readonly Category[]).includes(category);
}

function lockOf({ car, body }: MenuContext, category: Category): string | undefined {
  return isStyle(category) ? styleLock(category, car, body) : undefined;
}

function cosmeticsOf(kind: CosmeticKind, car: CarId): CosmeticId[] {
  return COSMETIC_IDS.filter((id) => COSMETICS[id].kind === kind && fitsCar(id, car));
}

export function chipsFor(context: MenuContext, category: Category): Chip[] {
  if (category === "tuning") return TUNING_SLOTS.map((slot) => ({ type: "tuning", slot }));
  if (!isStyle(category) || lockOf(context, category)) return [];
  const kinds: readonly CosmeticKind[] = STYLE_TABS[category];
  const chips: Chip[] = kinds
    .filter((kind) => cosmeticsOf(kind, context.car).length > 0)
    .map((kind) => ({ type: "cosmetic", kind }));
  return category === "extras" ? [...chips, { type: "plate" }] : chips;
}

function equippedIn({ shop, car }: MenuContext, chip: Chip): ShopItemId | undefined {
  if (chip.type === "tuning") return shop.tuning[car]?.[chip.slot];
  if (chip.type === "cosmetic") return shopCosmetics(shop, car)[chip.kind];
  return undefined;
}

function swatchOf(id: CosmeticId): string | undefined {
  const cosmetic = COSMETICS[id];
  if (!SWATCH_KINDS.has(cosmetic.kind)) return undefined;
  return /#[0-9a-f]{6}$/i.exec(cosmetic.value)?.[0];
}

function tilesFor(context: MenuContext, chip: Chip | undefined): Tile[] {
  if (!chip || chip.type === "plate") return [];
  const equipped = equippedIn(context, chip);
  const items: ShopItemId[] =
    chip.type === "tuning"
      ? TUNING_PART_IDS.filter((id) => TUNING_PARTS[id].slot === chip.slot)
      : cosmeticsOf(chip.kind, context.car);
  return [
    { item: undefined, view: undefined, equipped: equipped === undefined, swatch: undefined },
    ...items.map((item) => ({
      item,
      view: itemView(context.shop, item, context.car),
      equipped: item === equipped,
      swatch: chip.type === "cosmetic" ? swatchOf(item as CosmeticId) : undefined,
    })),
  ];
}

function equippedTile(tiles: Tile[]): number {
  return Math.max(
    0,
    tiles.findIndex((tile) => tile.equipped),
  );
}

export function enterCategory(context: MenuContext, category: Category = "tuning"): MenuState {
  const tiles = tilesFor(context, chipsFor(context, category)[0]);
  return { category, chip: 0, tile: equippedTile(tiles), level: "rail" };
}

function chipFocus(chip: Chip | undefined): GarageFocus {
  if (chip?.type === "cosmetic") return KIND_FOCUS[chip.kind];
  if (chip?.type === "plate") return "plate";
  return "whole";
}

function withoutKind(loadout: CosmeticLoadout, kind: CosmeticKind): CosmeticLoadout {
  return Object.fromEntries(Object.entries(loadout).filter(([key]) => key !== kind));
}

function tryOnFor(context: MenuContext, chip: Chip | undefined, tile: Tile | undefined) {
  if (chip?.type !== "cosmetic" || !tile) return undefined;
  if (tile.item) return tryOn(context.shop, context.car, tile.item as CosmeticId);
  return withoutKind(shopCosmetics(context.shop, context.car), chip.kind);
}

function statsFor({ shop, car }: MenuContext, chip: Chip | undefined, tile: Tile | undefined) {
  if (chip?.type !== "tuning" || !tile) return undefined;
  const stock = CARS[car];
  const tuning: TuningLoadout = { ...shop.tuning[car] };
  const now = carStats(tunedSpec(stock, tuning));
  if (tile.item) tuning[chip.slot] = tile.item as TuningPartId;
  else delete tuning[chip.slot];
  const next = carStats(tunedSpec(stock, tuning));
  return (Object.keys(now) as (keyof CarStats)[]).map((stat) => ({
    stat,
    now: now[stat],
    next: next[stat],
  }));
}

function actionFor(
  context: MenuContext,
  state: MenuState,
  chip: Chip | undefined,
  tile: Tile | undefined,
  lock: string | undefined,
): MenuAction {
  if (state.level === "rail") {
    return chipsFor(context, state.category).length > 0 && !lock
      ? { verb: "enter" }
      : { verb: "none" };
  }
  if (chip?.type === "plate") return { verb: "plate" };
  if (!tile) return { verb: "none" };
  if (!tile.item) {
    const equipped = chip && equippedIn(context, chip);
    return equipped ? { verb: "unequip", item: equipped } : { verb: "none" };
  }
  const action = tile.view!.action;
  return { verb: action, item: tile.item };
}

export function menuView(context: MenuContext, state: MenuState): MenuView {
  const lock = lockOf(context, state.category);
  const chips = chipsFor(context, state.category);
  const chip = Math.min(state.chip, Math.max(0, chips.length - 1));
  const tiles = tilesFor(context, chips[chip]);
  const tile = Math.min(state.tile, Math.max(0, tiles.length - 1));
  const focused = tiles[tile];
  const browsing = state.level === "strip";
  return {
    rail: CATEGORIES.map((category) => ({
      category,
      locked: Boolean(lockOf(context, category)),
      panel: isPanel(category),
    })),
    category: state.category,
    level: state.level,
    lock,
    chips,
    chip,
    tiles,
    tile,
    focused,
    tryOn: browsing ? tryOnFor(context, chips[chip], focused) : undefined,
    focus: browsing ? chipFocus(chips[chip]) : "whole",
    action: actionFor(context, { ...state, chip, tile }, chips[chip], focused, lock),
    back: browsing ? "rail" : "close",
    stats: statsFor(context, chips[chip], focused),
    horn: browsing ? hornOf(chips[chip], focused) : undefined,
  };
}

function wrap(index: number, length: number): number {
  return (index + length) % length;
}

function moveCategory(context: MenuContext, state: MenuState, step: number): MenuState {
  const index = wrap(CATEGORIES.indexOf(state.category) + step, CATEGORIES.length);
  return enterCategory(context, CATEGORIES[index]!);
}

function moveChip(context: MenuContext, state: MenuState, index: number): MenuState {
  const chips = chipsFor(context, state.category);
  if (chips.length === 0) return state;
  const chip = wrap(index, chips.length);
  const tiles = tilesFor(context, chips[chip]);
  return { ...state, chip, tile: equippedTile(tiles), level: "strip" };
}

function moveTile(context: MenuContext, state: MenuState, index: number): MenuState {
  const view = menuView(context, state);
  if (view.tiles.length === 0 || index < 0 || index >= view.tiles.length) return state;
  return { ...state, chip: view.chip, tile: index, level: "strip" };
}

function enterStrip(context: MenuContext, state: MenuState): MenuState {
  return menuView(context, state).action.verb === "enter" ? { ...state, level: "strip" } : state;
}

function next(context: MenuContext, state: MenuState, intent: Intent): MenuState {
  const view = menuView(context, state);
  if (typeof intent === "object") {
    if (intent.pick === "category") {
      return intent.category === state.category && state.level === "rail"
        ? state
        : enterCategory(context, intent.category);
    }
    if (intent.pick === "chip") return moveChip(context, state, intent.index);
    return moveTile(context, state, intent.index);
  }
  switch (intent) {
    case "up":
      return moveCategory(context, state, -1);
    case "down":
      return moveCategory(context, state, 1);
    case "right":
      return view.level === "rail"
        ? enterStrip(context, state)
        : moveTile(context, state, view.tile + 1);
    case "left":
      return view.level === "rail" ? state : moveTile(context, state, view.tile - 1);
    case "nextChip":
      return moveChip(context, state, view.chip + 1);
    case "prevChip":
      return moveChip(context, state, view.chip - 1);
    case "act":
      return view.level === "rail" ? enterStrip(context, state) : state;
    case "back":
      return { ...state, level: "rail" };
  }
}

export function plateDraft(
  draft: string,
  saved: string | null,
  shown: string | null | undefined,
): string {
  return saved === shown ? draft : (saved ?? "");
}

function hornOf(chip: Chip | undefined, tile: Tile | undefined): HornVariant | undefined {
  if (chip?.type !== "cosmetic" || chip.kind !== "horn" || !tile) return undefined;
  const value = tile.item && COSMETICS[tile.item as CosmeticId].value;
  return HORN_VARIANTS.find((variant) => variant === value) ?? "classic";
}

function moveCue(before: MenuState, after: MenuState): Cue | undefined {
  if (before.category !== after.category || before.chip !== after.chip) return "click";
  if (before.level !== after.level) return "click";
  if (before.tile !== after.tile) return "tick";
  return undefined;
}

export function step(context: MenuContext, state: MenuState, intent: Intent): Step {
  const before = menuView(context, state);
  if (intent === "back" && before.back === "close") {
    return { state, request: undefined, close: true, cues: [] };
  }
  if (intent === "act" && before.level === "strip") {
    const { action } = before;
    if (action.verb === "short") return { state, request: undefined, close: false, cues: ["fail"] };
    if (action.verb === "none" || action.verb === "enter") {
      return { state, request: undefined, close: false, cues: [] };
    }
    return { state, request: action, close: false, cues: [] };
  }
  const after = next(context, state, intent);
  const view = menuView(context, after);
  const focusChanged = view.focus !== before.focus;
  const honk =
    view.horn !== undefined &&
    (before.horn === undefined || view.tile !== before.tile || view.chip !== before.chip);
  const cues = [
    moveCue(state, after),
    focusChanged ? "whoosh" : undefined,
    honk ? "horn" : undefined,
  ].filter((cue): cue is Cue => cue !== undefined);
  return { state: after, request: undefined, close: false, cues };
}
