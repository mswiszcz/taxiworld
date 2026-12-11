import {
  CAB_BODIES,
  CAR_IDS,
  CARS,
  COSMETIC_IDS,
  COSMETICS,
  EMPTY_PROGRESS,
  TUNING_PART_IDS,
  TUNING_PARTS,
  TUNING_SLOTS,
  fitsCar,
  isCar,
  tunedSpec,
  unlockStatus,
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
import type { CabPickerView } from "./cabPicker.ts";
import { HORN_VARIANTS, type HornVariant } from "./cabLook.ts";
import { carStats, type CarStats } from "./carStats.ts";
import {
  formatCoins,
  itemView,
  shopCosmetics,
  shortStatus,
  STYLE_TABS,
  styleLock,
  tryOn,
  type ItemView,
} from "./garage.ts";
import type { GarageFocus } from "./garageFocus.ts";
import type { LandingChoice } from "./landingChoice.ts";
import { nextCab } from "./nextCab.ts";

export const HOME_ENTRIES = ["drive", "solo", "garage", "friends", "rewards"] as const;
export type HomeEntry = (typeof HOME_ENTRIES)[number];

export const GARAGE_TABS = ["cabs", "customise", "persona"] as const;
export type GarageTab = (typeof GARAGE_TABS)[number];

export const REWARD_TABS = ["challenges", "pass", "hotShift", "passport", "leaderboard"] as const;
export type PanelEntry = (typeof REWARD_TABS)[number];

export const CATEGORIES = ["bodyKit", "wheels", "paint", "decals", "extras", "tuning"] as const;
export type Category = (typeof CATEGORIES)[number];

export type Chip =
  | { type: "tuning"; slot: TuningSlot }
  | { type: "cosmetic"; kind: CosmeticKind }
  | { type: "body"; body: CabBody };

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
  picker: CabPickerView;
  party: boolean;
  solo?: boolean;
  friends: boolean;
  school: boolean;
  leaderboard?: boolean;
  busy: boolean;
  launching: boolean;
}

export type Level = "home" | "cabs" | "panel" | "rail" | "strip";

export interface MenuState {
  level: Level;
  entry: HomeEntry;
  garageTab: Exclude<GarageTab, "persona">;
  panel: PanelEntry;
  category: Category;
  chip: number;
  tile: number;
}

export type ShopRequest = { verb: "buy" | "equip" | "unequip"; item: ShopItemId };

export type MenuAction =
  | ShopRequest
  | { verb: "short"; item: ShopItemId }
  | { verb: "locked"; item: ShopItemId }
  | { verb: "enter" }
  | { verb: "choose"; car: CarId }
  | { verb: "none" };

export type ScreenAction =
  | { kind: "start"; mode: LandingChoice }
  | { kind: "persona" }
  | { kind: "show"; car: CarId; select: boolean }
  | { kind: "body"; body: CabBody };

export interface RailEntry {
  category: Category;
  locked: boolean;
}

export interface StatBar {
  stat: keyof CarStats;
  now: number;
  next: number;
}

export interface MenuView {
  home: HomeEntry[];
  entry: HomeEntry;
  garageTab: Exclude<GarageTab, "persona">;
  panel: PanelEntry | undefined;
  rewardTabs: PanelEntry[];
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
  stats: StatBar[] | undefined;
  horn: HornVariant | undefined;
}

export interface HomeNotifications {
  garage: boolean;
  rewards: boolean;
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
  | { pick: "entry"; entry: HomeEntry }
  | { pick: "garageTab"; tab: GarageTab }
  | { pick: "panel"; panel: PanelEntry }
  | { pick: "school" }
  | { pick: "hotShift" }
  | { pick: "category"; category: Category }
  | { pick: "chip" | "tile"; index: number };

export interface Step {
  state: MenuState;
  request: ShopRequest | undefined;
  action: ScreenAction | undefined;
  cues: Cue[];
}

const SWATCH_KINDS: ReadonlySet<CosmeticKind> = new Set([
  "paint",
  "windowTint",
  "lightTint",
  "roofSign",
  "trail",
  "underglow",
  "rimPaint",
  "caliper",
  "decalColor",
  "plateBg",
  "plateBorder",
]);

const KIND_FOCUS: Record<CosmeticKind, GarageFocus> = {
  paint: "whole",
  finish: "whole",
  trail: "whole",
  horn: "whole",
  frontBumper: "front",
  hood: "hood",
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
  decalWrap: "side",
  decalColor: "side",
  rims: "wheel",
  tyres: "wheel",
  rimPaint: "wheel",
  caliper: "wheel",
  roofSign: "roof",
  roofScoop: "roof",
  underglow: "underglow",
  plateBg: "plate",
  plateBorder: "plate",
};

const START_ENTRIES: Partial<Record<HomeEntry, LandingChoice>> = {
  drive: "drive",
  solo: "solo",
  friends: "friends",
};

const SUBLEVELS: Partial<Record<HomeEntry, Level>> = {
  garage: "cabs",
  rewards: "panel",
};

export const DONE_CUES: Record<ShopRequest["verb"], Cue> = {
  buy: "kaching",
  equip: "slam",
  unequip: "slam",
};

export function homeNotifications(input: {
  shop: ShopState;
  wheelFree: boolean;
  challengeReady: boolean;
  streakClaimable?: boolean;
  passClaimable?: boolean;
}): HomeNotifications {
  const owned = new Set(input.shop.owned);
  const next = nextCab(input.shop.balance, owned, input.shop.progress);
  return {
    garage: next?.short === 0,
    rewards: Boolean(
      input.wheelFree || input.challengeReady || input.streakClaimable || input.passClaimable,
    ),
  };
}

function homeEntries({ party, solo, friends }: MenuContext): HomeEntry[] {
  const absent = new Set<HomeEntry>();
  if (party || solo === false) absent.add("solo");
  if (party || !friends) absent.add("friends");
  return HOME_ENTRIES.filter((entry) => !absent.has(entry));
}

function rewardTabs({ party, leaderboard }: MenuContext): PanelEntry[] {
  const absent = new Set<PanelEntry>();
  if (party) absent.add("hotShift");
  if (party || leaderboard === false) absent.add("leaderboard");
  return REWARD_TABS.filter((tab) => !absent.has(tab));
}

function lockOf({ car, body }: MenuContext, category: Category): string | undefined {
  return category === "tuning" ? undefined : styleLock(category, car, body);
}

function cosmeticsOf(kind: CosmeticKind, car: CarId): CosmeticId[] {
  return COSMETIC_IDS.filter((id) => COSMETICS[id].kind === kind && fitsCar(id, car));
}

export function chipsFor(context: MenuContext, category: Category): Chip[] {
  if (category === "tuning") return TUNING_SLOTS.map((slot) => ({ type: "tuning", slot }));
  if (lockOf(context, category)) return [];
  const kinds: readonly CosmeticKind[] = STYLE_TABS[category];
  return kinds
    .filter((kind) => cosmeticsOf(kind, context.car).length > 0)
    .map((kind) => ({ type: "cosmetic", kind }));
}

function bodyChips({ picker }: MenuContext): Chip[] {
  return picker.selected === "cabbie" ? CAB_BODIES.map((body) => ({ type: "body", body })) : [];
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
  if (!chip || chip.type === "body") return [];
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

function cabTiles({ picker, shop }: MenuContext): Tile[] {
  const ownedSet = new Set(shop.owned);
  const progress = shop.progress ?? EMPTY_PROGRESS;
  return picker.options.map(({ car, owned, price }) => {
    const unlock = unlockStatus(car, progress, ownedSet);
    const short = !owned && unlock.unlocked && shop.balance < price;
    return {
      item: car,
      view: {
        action: owned ? "equip" : !unlock.unlocked ? "locked" : short ? "short" : "buy",
        status: owned
          ? "Owned"
          : !unlock.unlocked
            ? unlock.badge
            : short
              ? shortStatus(price, shop.balance)
              : "",
        price: owned ? "" : formatCoins(price),
        unlock,
      },
      equipped: car === picker.driving,
      swatch: CARS[car].color,
    };
  });
}

function equippedTile(tiles: Tile[]): number {
  return Math.max(
    0,
    tiles.findIndex((tile) => tile.equipped),
  );
}

export function enterCategory(
  context: MenuContext,
  category: Category = "bodyKit",
  panel: PanelEntry = "challenges",
): MenuState {
  const tiles = tilesFor(context, chipsFor(context, category)[0]);
  return {
    level: "rail",
    entry: "garage",
    garageTab: "customise",
    panel,
    category,
    chip: 0,
    tile: equippedTile(tiles),
  };
}

export function homeState(entry: HomeEntry = "drive"): MenuState {
  return {
    level: "home",
    entry,
    garageTab: "cabs",
    panel: "challenges",
    category: "bodyKit",
    chip: 0,
    tile: 0,
  };
}

function chipFocus(chip: Chip | undefined): GarageFocus {
  if (chip?.type === "cosmetic") return KIND_FOCUS[chip.kind];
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

function bars(now: CarStats, next: CarStats): StatBar[] {
  return (Object.keys(now) as (keyof CarStats)[]).map((stat) => ({
    stat,
    now: now[stat],
    next: next[stat],
  }));
}

function statsFor(context: MenuContext, state: MenuState, chip: Chip | undefined, tile?: Tile) {
  if (state.level === "home" || state.level === "cabs") {
    const stock = carStats(CARS[context.picker.selected]);
    return bars(stock, stock);
  }
  if (chip?.type !== "tuning" || !tile) return undefined;
  const { shop, car } = context;
  const tuning: TuningLoadout = { ...shop.tuning[car] };
  const now = carStats(tunedSpec(CARS[car], tuning));
  if (tile.item) tuning[chip.slot] = tile.item as TuningPartId;
  else delete tuning[chip.slot];
  return bars(now, carStats(tunedSpec(CARS[car], tuning)));
}

function cabAction(tile: Tile | undefined): MenuAction {
  if (!tile?.item || !isCar(tile.item) || tile.equipped) return { verb: "none" };
  const { action } = tile.view!;
  if (action === "equip") return { verb: "choose", car: tile.item };
  if (action === "locked") return { verb: "locked", item: tile.item };
  return { verb: action === "buy" ? "buy" : "short", item: tile.item };
}

function homeAction(entry: HomeEntry): MenuAction {
  return SUBLEVELS[entry] ? { verb: "enter" } : { verb: "none" };
}

function actionFor(
  context: MenuContext,
  state: MenuState,
  chip: Chip | undefined,
  tile: Tile | undefined,
  lock: string | undefined,
): MenuAction {
  if (state.level === "home") return homeAction(state.entry);
  if (state.level === "cabs") return cabAction(tile);
  if (state.level === "panel") return { verb: "none" };
  if (state.level === "rail") {
    return chipsFor(context, state.category).length > 0 && !lock
      ? { verb: "enter" }
      : { verb: "none" };
  }
  if (!tile) return { verb: "none" };
  if (!tile.item) {
    const equipped = chip && equippedIn(context, chip);
    return equipped ? { verb: "unequip", item: equipped } : { verb: "none" };
  }
  const action = tile.view!.action;
  return { verb: action, item: tile.item };
}

function stripOf(context: MenuContext, state: MenuState) {
  if (state.level === "cabs") {
    const chips = bodyChips(context);
    return {
      chips,
      chip: Math.max(0, CAB_BODIES.indexOf(context.body)) % Math.max(1, chips.length),
      tiles: cabTiles(context),
      tile: CAR_IDS.indexOf(context.picker.selected),
    };
  }
  if (state.level === "home" || state.level === "panel") {
    return { chips: [], chip: 0, tiles: [], tile: 0 };
  }
  const chips = chipsFor(context, state.category);
  const chip = Math.min(state.chip, Math.max(0, chips.length - 1));
  const tiles = tilesFor(context, chips[chip]);
  return { chips, chip, tiles, tile: Math.min(state.tile, Math.max(0, tiles.length - 1)) };
}

export function menuView(context: MenuContext, state: MenuState): MenuView {
  const home = homeEntries(context);
  const entry = home.includes(state.entry) ? state.entry : home[0]!;
  const tabs = rewardTabs(context);
  const activePanel = tabs.includes(state.panel) ? state.panel : tabs[0]!;
  const level = state.level === "panel" && entry !== "rewards" ? "home" : state.level;
  const garageTab: Exclude<GarageTab, "persona"> =
    level === "rail" || level === "strip"
      ? "customise"
      : level === "cabs"
        ? "cabs"
        : state.garageTab;
  const at = { ...state, entry, garageTab, panel: activePanel, level };
  const lock = level === "rail" || level === "strip" ? lockOf(context, state.category) : undefined;
  const { chips, chip, tiles, tile } = stripOf(context, at);
  const focused = tiles[tile];
  const browsing = level === "strip";
  return {
    home,
    entry,
    garageTab,
    panel: level === "panel" ? activePanel : undefined,
    rewardTabs: tabs,
    rail: CATEGORIES.map((category) => ({
      category,
      locked: Boolean(lockOf(context, category)),
    })),
    category: state.category,
    level,
    lock,
    chips,
    chip,
    tiles,
    tile,
    focused,
    tryOn: browsing ? tryOnFor(context, chips[chip], focused) : undefined,
    focus: browsing ? chipFocus(chips[chip]) : "whole",
    action: actionFor(context, { ...at, chip, tile }, chips[chip], focused, lock),
    stats: statsFor(context, at, chips[chip], focused),
    horn: browsing ? hornOf(chips[chip], focused) : undefined,
  };
}

function wrap(index: number, length: number): number {
  return (index + length) % length;
}

function moveEntry(view: MenuView, state: MenuState, step: number): MenuState {
  const index = wrap(view.home.indexOf(view.entry) + step, view.home.length);
  return { ...state, level: "home", entry: view.home[index]! };
}

function moveCategory(context: MenuContext, state: MenuState, step: number): MenuState {
  const index = wrap(CATEGORIES.indexOf(state.category) + step, CATEGORIES.length);
  return enterCategory(context, CATEGORIES[index]!, state.panel);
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

function enterEntry(context: MenuContext, view: MenuView, state: MenuState): MenuState {
  if (view.entry === "garage") {
    return state.garageTab === "customise"
      ? enterCategory(context, state.category, state.panel)
      : { ...state, entry: "garage", garageTab: "cabs", level: "cabs" };
  }
  if (view.entry === "rewards") {
    const tabs = rewardTabs(context);
    const panel = tabs.includes(state.panel) ? state.panel : tabs[0]!;
    return { ...state, entry: "rewards", panel, level: "panel" };
  }
  return state;
}

function movePanel(view: MenuView, state: MenuState, step: number): MenuState {
  if (view.rewardTabs.length === 0) return state;
  const current = view.panel ?? view.rewardTabs[0]!;
  const index = wrap(view.rewardTabs.indexOf(current) + step, view.rewardTabs.length);
  return { ...state, entry: "rewards", level: "panel", panel: view.rewardTabs[index]! };
}

function homeNext(
  context: MenuContext,
  view: MenuView,
  state: MenuState,
  intent: Intent,
): MenuState {
  if (view.level === "panel") {
    switch (intent) {
      case "left":
      case "prevChip":
        return movePanel(view, state, -1);
      case "right":
      case "nextChip":
        return movePanel(view, state, 1);
      case "back":
        return { ...state, level: "home", entry: "rewards" };
      default:
        return state;
    }
  }
  switch (intent) {
    case "up":
      return view.level === "home" ? moveEntry(view, state, -1) : state;
    case "down":
      return view.level === "home" ? moveEntry(view, state, 1) : state;
    case "right":
    case "act":
      return view.level === "home" ? enterEntry(context, view, state) : state;
    case "back":
      return { ...state, level: "home", entry: view.level === "cabs" ? "garage" : state.entry };
    default:
      return state;
  }
}

function pickGarageTab(context: MenuContext, state: MenuState, tab: GarageTab): MenuState {
  if (tab === "customise") return enterCategory(context, state.category, state.panel);
  if (tab === "cabs") return { ...state, entry: "garage", garageTab: "cabs", level: "cabs" };
  return state;
}

function next(context: MenuContext, state: MenuState, intent: Intent): MenuState {
  const view = menuView(context, state);
  if (typeof intent === "object") {
    if (intent.pick === "entry") {
      const picked = {
        ...homeState(intent.entry),
        garageTab: state.garageTab,
        panel: state.panel,
        category: state.category,
      };
      return enterEntry(context, menuView(context, picked), picked);
    }
    if (intent.pick === "garageTab") return pickGarageTab(context, state, intent.tab);
    if (intent.pick === "panel") {
      const panel = view.rewardTabs.includes(intent.panel) ? intent.panel : view.rewardTabs[0]!;
      return { ...state, entry: "rewards", level: "panel", panel };
    }
    if (intent.pick === "school" || intent.pick === "hotShift") return state;
    if (intent.pick === "category") {
      return intent.category === state.category && state.level === "rail"
        ? state
        : enterCategory(context, intent.category, state.panel);
    }
    if (view.level === "cabs" || view.level === "home" || view.level === "panel") return state;
    if (intent.pick === "chip") return moveChip(context, state, intent.index);
    return moveTile(context, state, intent.index);
  }
  if (view.level === "home" || view.level === "panel" || view.level === "cabs") {
    const at: MenuState = { ...state, entry: view.entry, level: view.level };
    return homeNext(context, view, at, intent);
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
      return view.level === "rail"
        ? { ...state, level: "home", entry: "garage" }
        : { ...state, level: "rail" };
  }
}

function hornOf(chip: Chip | undefined, tile: Tile | undefined): HornVariant | undefined {
  if (chip?.type !== "cosmetic" || chip.kind !== "horn" || !tile) return undefined;
  const value = tile.item && COSMETICS[tile.item as CosmeticId].value;
  return HORN_VARIANTS.find((variant) => variant === value) ?? "classic";
}

function moveCue(before: MenuView, after: MenuView): Cue | undefined {
  if (
    before.entry !== after.entry ||
    before.level !== after.level ||
    before.panel !== after.panel
  ) {
    return "click";
  }
  if (before.category !== after.category || before.chip !== after.chip) return "click";
  if (before.tile !== after.tile) return "tick";
  return undefined;
}

function cabStep(context: MenuContext, view: MenuView, intent: Intent): ScreenAction | undefined {
  const pick = typeof intent === "object" ? intent : undefined;
  const move = intent === "left" ? -1 : intent === "right" ? 1 : 0;
  const tile = pick?.pick === "tile" ? pick.index : move === 0 ? undefined : view.tile + move;
  if (tile !== undefined) {
    const option = context.picker.options[tile];
    return option && tile !== view.tile
      ? { kind: "show", car: option.car, select: option.owned }
      : undefined;
  }
  const turn = intent === "nextChip" ? 1 : intent === "prevChip" ? -1 : 0;
  const index = pick?.pick === "chip" ? pick.index : turn === 0 ? undefined : view.chip + turn;
  const chip = index === undefined ? undefined : wrap(index, view.chips.length || 1);
  const target = chip === undefined ? undefined : view.chips[chip];
  return target?.type === "body" && chip !== view.chip
    ? { kind: "body", body: target.body }
    : undefined;
}

function screenAction(
  context: MenuContext,
  before: MenuView,
  after: MenuView,
): ScreenAction | undefined {
  const { picker } = context;
  if (after.level === "rail" && before.level !== "rail" && before.level !== "strip") {
    return picker.selected === picker.driving
      ? undefined
      : { kind: "show", car: picker.driving, select: false };
  }
  return undefined;
}

function acted(view: MenuView, state: MenuState): Step | undefined {
  const empty = { state, request: undefined, action: undefined, cues: [] };
  const { action } = view;
  if (view.level === "home") {
    const mode = START_ENTRIES[view.entry];
    if (mode) return { ...empty, action: { kind: "start", mode } };
    return undefined;
  }
  if (view.level !== "strip" && view.level !== "cabs") return undefined;
  if (action.verb === "short" || action.verb === "locked") return { ...empty, cues: ["fail"] };
  if (action.verb === "choose") {
    return { ...empty, action: { kind: "show", car: action.car, select: true }, cues: ["click"] };
  }
  if (action.verb === "none" || action.verb === "enter") return empty;
  return { ...empty, request: action };
}

function idle(state: MenuState): Step {
  return { state, request: undefined, action: undefined, cues: [] };
}

export function step(context: MenuContext, state: MenuState, intent: Intent): Step {
  if (context.launching) return idle(state);
  const result = move(context, state, intent);
  const starts = result.request !== undefined || result.action?.kind === "start";
  return context.busy && starts ? idle(state) : result;
}

function move(context: MenuContext, state: MenuState, intent: Intent): Step {
  const before = menuView(context, state);
  if (intent === "act") {
    const done = acted(before, state);
    if (done) return done;
  }
  if (typeof intent === "object") {
    if (intent.pick === "entry" && !SUBLEVELS[intent.entry]) {
      const picked = homeState(intent.entry);
      const done = acted(menuView(context, picked), picked);
      if (done) return { ...done, cues: [...new Set<Cue>(["click", ...done.cues])] };
    }
    if (intent.pick === "garageTab" && intent.tab === "persona") {
      return { state, request: undefined, action: { kind: "persona" }, cues: ["click"] };
    }
    if (intent.pick === "school") {
      return !context.party && context.school
        ? { state, request: undefined, action: { kind: "start", mode: "school" }, cues: ["click"] }
        : idle(state);
    }
    if (intent.pick === "hotShift") {
      return !context.party
        ? {
            state,
            request: undefined,
            action: { kind: "start", mode: "hotShift" },
            cues: ["click"],
          }
        : idle(state);
    }
  }
  const shown = before.level === "cabs" ? cabStep(context, before, intent) : undefined;
  const after = next(context, state, intent);
  const view = menuView(context, after);
  const focusChanged = view.focus !== before.focus;
  const honk =
    view.horn !== undefined &&
    (before.horn === undefined || view.tile !== before.tile || view.chip !== before.chip);
  const cues = [
    shown?.kind === "show" ? "tick" : shown ? "click" : moveCue(before, view),
    focusChanged ? "whoosh" : undefined,
    honk ? "horn" : undefined,
  ].filter((cue): cue is Cue => cue !== undefined);
  return {
    state: after,
    request: undefined,
    action: shown ?? screenAction(context, before, view),
    cues,
  };
}
