import {
  CAR_IDS,
  CARS,
  COSMETICS,
  TUNING_PARTS,
  WALLET,
  isPartSlot,
  isTuningPart,
  type CabBody,
  type CarId,
  type ChallengeBoard,
  type ChallengesResponse,
  type CityId,
  type CosmeticId,
  type CosmeticKind,
  type CosmeticLoadout,
  type PassportResponse,
  type ShopItemId,
  type ShopState,
  type StyleKind,
  type TuningSlot,
} from "@taxiworld/shared";
import type { Cue } from "../audio/sound.ts";
import {
  ApiError,
  buyItem,
  equipItem,
  fetchChallenges,
  fetchPassport,
  fetchShop,
  savePlate,
  unequipCosmetic,
  unequipPart,
  unequipTuning,
} from "../app/api.ts";
import type { Session } from "../app/storage.ts";
import type { CarStats } from "../game/carStats.ts";
import {
  challengeRow,
  endsIn,
  formatCoins,
  partDeltas,
  passportView,
  STAMP_STATE_TEXT,
  type PassportTile,
  type StampState,
} from "../game/garage.ts";
import type { GarageFocus } from "../game/garageFocus.ts";
import {
  CATEGORIES,
  DONE_CUES,
  isPanel,
  menuView,
  enterCategory,
  plateDraft,
  step,
  type Category,
  type Chip,
  type Intent,
  type MenuState,
  type MenuView,
  type PanelCategory,
  type ShopRequest,
  type Tile,
} from "../game/garageMenu.ts";
import { platform } from "../platform/index.ts";
import type { SafeArea } from "../render/showroomShots.ts";
import { GameAudio } from "../play/gameAudio.ts";
import { el, setText } from "./dom.ts";
import "./garage.css";

export interface GarageOptions {
  session: Session | undefined;
  city: CityId;
  car: () => CarId;
  body: () => CabBody;
  register: (() => void) | undefined;
  onShopState: (shop: ShopState | null) => void;
  onTryOn: (cosmetics: CosmeticLoadout | undefined) => void;
  onShowroom: (open: boolean) => void;
  onFocus: (focus: GarageFocus) => void;
  onSafeArea: (insets: SafeArea) => void;
  preview: HTMLElement | undefined;
}

export interface Garage {
  entry: HTMLButtonElement;
  dialog: HTMLDialogElement;
  /** Takes a shop state answered elsewhere (a persona item bought in the editor). */
  receive(state: ShopState): void;
}

const CATEGORY_LABELS: Record<Category, [long: string, short: string]> = {
  tuning: ["Tuning", "Tune"],
  paint: ["Paint", "Paint"],
  decals: ["Decals", "Decals"],
  bodyKit: ["Body kit", "Kit"],
  extras: ["Extras", "Extras"],
  challenges: ["Challenges", "Goals"],
  passport: ["Passport", "Stamps"],
};

const CATEGORY_ICONS: Record<Category, string> = {
  tuning: "M4 17a8 8 0 1 1 16 0M12 17l4-6",
  paint: "M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z",
  decals: "M12 3l2.6 5.6 6 .6-4.5 4 1.3 6L12 16.1 6.6 19.2l1.3-6-4.5-4 6-.6z",
  bodyKit: "M3 15l3-6h12l3 6v3H3zM7 18v2M17 18v2",
  extras: "M8 5h8l2 4H6zM4 9h16v7H4zM8 12h8",
  challenges: "M6 21V4M6 4h12l-2 4 2 4H6",
  passport: "M6 3h11v18H6zM12 9.5a2.5 2.5 0 1 0 0 .1M9 16h6",
};

const CATEGORY_NOTES: Partial<Record<Category, string>> = {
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

const NONE_KINDS: ReadonlySet<CosmeticKind> = new Set([
  "decalBand",
  "decalStripe",
  "decalGraphic",
  "trail",
]);

const KIND_GLYPHS: Partial<Record<CosmeticKind, string>> = {
  horn: "♪",
  finish: "◐",
  decalBand: "▦",
};

const STAT_LABELS: Record<keyof CarStats, string> = {
  speed: "Speed",
  acceleration: "Acceleration",
  handling: "Handling",
};

const STAMP_MARKS: Record<StampState, string> = { empty: "○", stamped: "●", gold: "★" };

const ACTION_VERBS = { buy: "Buy", equip: "Equip", unequip: "Unequip" } as const;

const TUNING_NOTE = (name: string) =>
  `Tuning the ${name}. Parts fit every car and are equipped per car; pick another car on the main screen to tune it.`;

const KEY_INTENTS: Record<string, Intent> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  q: "prevChip",
  Q: "prevChip",
  e: "nextChip",
  E: "nextChip",
};

const BALANCE_MS = 600;
const STAMP_MS = 1400;
const SVG = "http://www.w3.org/2000/svg";

function tileKey({ category, chip, tile }: Pick<MenuState, "category" | "chip" | "tile">): string {
  return `${category}/${chip}/${tile}`;
}

function perCar<T>(): Record<CarId, T> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, T>;
}

const EMPTY_SHOP: ShopState = {
  balance: 0,
  owned: [],
  tuning: perCar(),
  cosmetics: {},
  parts: perCar(),
  plate: null,
  persona: null,
};

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

function itemName(item: ShopItemId): string {
  return isTuningPart(item) ? TUNING_PARTS[item].name : COSMETICS[item as CosmeticId].name;
}

function chipLabel(chip: Chip): string {
  if (chip.type === "tuning") return SLOT_LABELS[chip.slot];
  if (chip.type === "cosmetic") return KIND_LABELS[chip.kind];
  return "Plate";
}

function stockName(chip: Chip | undefined): string {
  return chip?.type === "cosmetic" && NONE_KINDS.has(chip.kind) ? "None" : "Stock";
}

function tileName(tile: Tile, chip: Chip | undefined): string {
  return tile.item ? itemName(tile.item) : stockName(chip);
}

function tileState(tile: Tile): string {
  if (tile.equipped) return "Equipped";
  if (!tile.view) return "";
  if (tile.view.action === "equip") return tile.view.status;
  if (tile.view.action === "short") return `${tile.view.price}, ${tile.view.status}`;
  return tile.view.price;
}

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("garage-icon");
  const line = document.createElementNS(SVG, "path");
  line.setAttribute("d", path);
  svg.append(line);
  return svg;
}

function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function garage({
  session,
  city,
  car,
  body,
  register,
  onShopState,
  onTryOn,
  onShowroom,
  onFocus,
  onSafeArea,
  preview,
}: GarageOptions): Garage {
  let token = session?.token;
  const guest = !session || session.user.guest;
  let shop: ShopState = EMPTY_SHOP;
  let loaded = false;
  let busy = false;
  let menu: MenuState = enterCategory(context());
  let shownPanel: PanelCategory | undefined;
  let challenges: Promise<ChallengesResponse> | undefined;
  let passport: Promise<PassportResponse> | undefined;
  let audio: GameAudio | undefined;
  let lastTryOn: string | undefined;
  let lastFocus: GarageFocus | undefined;
  let lastInsets = "";
  let shownPlate: string | null | undefined;
  let shownBalance = 0;
  let balanceFrame = 0;
  let stamp: { key: string; word: string } | undefined;
  let stampTimer = 0;

  const entryBalance = el("span", { class: "garage-entry-balance" }, "…");
  const entry = el(
    "button",
    { type: "button", class: "btn garage-entry", "aria-haspopup": "dialog" },
    el("span", { class: "garage-entry-label" }, "Garage"),
    entryBalance,
  );

  const cabName = el("span", { class: "garage-cab" });
  const balance = el("p", { class: "garage-balance" });
  const balanceLive = el("span", { class: "sr-only", "aria-live": "polite" });
  const close = el(
    "button",
    { type: "button", class: "btn garage-close", "aria-label": "Close" },
    el("span", { "aria-hidden": "true" }, "✕"),
  );
  const top = el(
    "header",
    { class: "garage-top" },
    el(
      "h2",
      { id: "garage-title", class: "garage-title ink" },
      "Garage",
      el("span", { class: "garage-dot" }, " · "),
      cabName,
    ),
    balance,
    balanceLive,
    close,
  );
  const cta = guest && register ? registerCta(register) : null;
  const status = el("p", { class: "garage-status", role: "status", "aria-live": "polite" });

  const railTabs = CATEGORIES.map((category) => {
    const [long, short] = CATEGORY_LABELS[category];
    return el(
      "button",
      {
        type: "button",
        role: "tab",
        class: `garage-rail-tab${isPanel(category) ? " is-panel-tab" : ""}`,
        id: `garage-tab-${category}`,
        "aria-label": long,
        "aria-controls": isPanel(category) ? "garage-panel" : "garage-shop",
      },
      icon(CATEGORY_ICONS[category]),
      el("span", { class: "garage-rail-long" }, long),
      el("span", { class: "garage-rail-short", "aria-hidden": "true" }, short),
    );
  });
  const rail = el(
    "nav",
    {
      class: "garage-rail",
      role: "tablist",
      "aria-label": "Garage",
      "aria-orientation": "vertical",
    },
    ...railTabs,
  );

  const chipRow = el("div", { class: "garage-chips", role: "group", "aria-label": "Slots" });
  const strip = el("ul", {
    class: "garage-strip",
    role: "listbox",
    "aria-orientation": "horizontal",
    tabindex: 0,
  });

  const cardName = el("h3", { class: "garage-card-name" });
  const cardNote = el("p", { class: "garage-card-note" });
  const cardStats = el("div", { class: "garage-stats" });
  const cardDeltas = el("ul", { class: "garage-deltas", "aria-label": "Stat changes" });
  const cardPrice = el("span", { class: "garage-price" });
  const cardState = el("span", { class: "garage-state" });
  const action = el("button", { type: "button", class: "btn btn-primary garage-action" });
  const lockNote = el("p", { class: "garage-lock", role: "note" });
  const plateInput = el("input", {
    id: "garage-plate",
    name: "plate",
    maxlength: 8,
    size: 8,
    autocomplete: "off",
    spellcheck: "false",
    "aria-describedby": "garage-plate-hint",
  });
  const plateSave = el(
    "button",
    { type: "submit", class: "btn btn-primary garage-plate-save" },
    "Save plate",
  );
  const plateHint = el("p", { class: "field-hint", id: "garage-plate-hint" });
  const plateForm = el(
    "form",
    { class: "garage-plate" },
    el("label", { for: "garage-plate" }, "Number plate"),
    el("div", { class: "garage-plate-row" }, plateInput, plateSave),
    plateHint,
  );
  const cardItem = el(
    "div",
    { class: "garage-card-item" },
    cardName,
    cardNote,
    cardStats,
    cardDeltas,
    el(
      "div",
      { class: "garage-card-foot" },
      el("p", { class: "garage-card-price" }, cardPrice, cardState),
      action,
    ),
  );
  const card = el(
    "aside",
    { class: "garage-card", "aria-label": "Selected item" },
    cardItem,
    lockNote,
    plateForm,
  );
  const shopRegion = el(
    "div",
    { class: "garage-shop", id: "garage-shop", role: "tabpanel" },
    chipRow,
    strip,
    card,
  );
  const panelTitle = el("h3", { class: "garage-panel-title" });
  const panelBody = el("div", { class: "garage-panel-body" });
  const panel = el(
    "section",
    { class: "garage-panel", id: "garage-panel", role: "tabpanel", tabindex: 0 },
    panelTitle,
    panelBody,
  );
  const hints = el(
    "p",
    { class: "garage-hints", "aria-hidden": "true" },
    ...[
      ["↑↓", "Menu"],
      ["←→", "Browse"],
      ["Q E", "Slot"],
      ["Enter", "Buy / fit"],
      ["Esc", "Back"],
    ].map(([key, label]) => el("span", {}, el("kbd", {}, key!), ` ${label}`)),
  );
  const stage = el("div", { class: "garage-stage", "aria-label": "Live preview" });
  let previewHome: { parent: Node; next: Node | null } | undefined;

  const dialog = el(
    "dialog",
    { class: "garage-dialog", "aria-labelledby": "garage-title" },
    stage,
    rail,
    status,
    shopRegion,
    panel,
    cta,
    top,
    hints,
  );

  function context() {
    return { shop, car: car(), body: body() };
  }

  function ctaPrompt(): string {
    if (!platform.allowsOwnAccounts)
      return "Log in with CrazyGames to keep your cabs on any device and join the leaderboard.";
    return "Register to keep your cabs on any device and join the leaderboard.";
  }

  function registerCta(register: () => void): HTMLElement {
    const button = el(
      "button",
      { type: "button", class: "btn btn-primary" },
      platform.allowsOwnAccounts ? "Register" : "Log in",
    );
    button.addEventListener("click", () => {
      dialog.close("register");
      register();
    });
    return el("div", { class: "garage-cta" }, el("p", {}, ctaPrompt()), button);
  }

  function play(cues: readonly Cue[]): void {
    for (const cue of cues) audio?.sound.cue(cue);
  }

  function balanceText(amount: number): string {
    return loaded || !token ? formatCoins(amount) : "…";
  }

  function countTo(target: number): void {
    cancelAnimationFrame(balanceFrame);
    const from = shownBalance;
    if (!dialog.open || from === target || reducedMotion()) {
      shownBalance = target;
      return setText(balance, balanceText(target));
    }
    const start = performance.now();
    balance.classList.add("is-counting");
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / BALANCE_MS);
      shownBalance = Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      setText(balance, balanceText(shownBalance));
      if (t < 1) balanceFrame = requestAnimationFrame(frame);
      else balance.classList.remove("is-counting");
    };
    balanceFrame = requestAnimationFrame(frame);
  }

  function showBalance(): void {
    const text = balanceText(shop.balance);
    setText(entryBalance, text);
    entry.setAttribute("aria-label", `Garage, ${text}`);
    if (dialog.open && loaded && shownBalance !== shop.balance) setText(balanceLive, text);
    countTo(shop.balance);
  }

  function accept(state: ShopState): void {
    shop = state;
    loaded = true;
    onShopState(shop);
  }

  async function loadShop(): Promise<void> {
    if (!token) {
      onShopState(null);
      return showBalance();
    }
    try {
      accept(await fetchShop(token));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) token = undefined;
      else setText(status, errorMessage(error));
      onShopState(null);
    }
    showBalance();
    if (dialog.open) render();
  }

  function setBusy(on: boolean): void {
    busy = on;
    if (on) dialog.setAttribute("aria-busy", "true");
    else dialog.removeAttribute("aria-busy");
  }

  function stampResult(key: string, word: string | undefined): void {
    clearStamp();
    if (!word) return;
    stamp = { key, word };
    void card.offsetWidth;
    card.classList.add("is-flash");
    stampTimer = window.setTimeout(() => {
      clearStamp();
      if (dialog.open) render();
    }, STAMP_MS);
  }

  function clearStamp(): void {
    clearTimeout(stampTimer);
    stamp = undefined;
    card.classList.remove("is-flash");
  }

  async function run(
    request: () => Promise<ShopState>,
    done: string,
    cue: Cue,
    word?: string,
  ): Promise<void> {
    if (busy) return;
    const key = tileKey(menu);
    setBusy(true);
    render();
    setText(status, "Working…");
    try {
      accept(await request());
      setText(status, done);
      play([cue]);
      stampResult(key, word);
    } catch (error) {
      setText(status, errorMessage(error));
      play(["fail"]);
    } finally {
      setBusy(false);
      showBalance();
      if (dialog.open) render();
    }
  }

  function perform(request: ShopRequest): void {
    if (request.verb === "plate") return plateInput.focus();
    if (!token) return;
    const auth = token;
    const target = car();
    const { item } = request;
    const name = itemName(item);
    const cue = DONE_CUES[request.verb];
    if (request.verb === "buy") {
      void run(() => buyItem(auth, item), `Bought ${name}. Equip it to use it.`, cue, "Bought");
      return;
    }
    const part = isTuningPart(item) ? TUNING_PARTS[item] : undefined;
    const kind = part ? undefined : COSMETICS[item as CosmeticId].kind;
    const perCarItem = part || (kind && isPartSlot(kind));
    if (request.verb === "equip") {
      void run(
        () => equipItem(auth, item, perCarItem ? target : undefined),
        `${name} equipped.`,
        cue,
        "Fitted",
      );
      return;
    }
    const unequip = part
      ? () => unequipTuning(auth, part.slot, target)
      : kind && isPartSlot(kind)
        ? () => unequipPart(auth, kind, target)
        : () => unequipCosmetic(auth, kind as StyleKind);
    void run(unequip, `${name} taken off.`, cue, "Off");
  }

  function navigationOwner(view: MenuView): HTMLElement {
    if (view.level === "rail") return railTabs[CATEGORIES.indexOf(view.category)]!;
    if (view.tiles.length > 0) return strip;
    return chipRow.children[view.chip] as HTMLElement;
  }

  function isNavigation(target: Element | null): boolean {
    return (
      !target ||
      target === document.body ||
      target === dialog ||
      target === strip ||
      railTabs.includes(target as HTMLButtonElement) ||
      chipRow.contains(target)
    );
  }

  function apply(intent: Intent): void {
    if (busy && intent === "act") return;
    const result = step(context(), menu, intent);
    if (result.close) return dialog.close();
    const keep = isNavigation(document.activeElement);
    if (result.state.category !== menu.category) setText(status, "");
    menu = result.state;
    if (result.cues.includes("fail")) setText(status, action.textContent ?? "");
    const view = render();
    onFocus(view.focus);
    if (view.horn) audio?.sound.setHorn(view.horn);
    play(result.cues);
    if (keep) navigationOwner(view).focus({ preventScroll: true });
    if (result.request) perform(result.request);
  }

  function actOnCard(): void {
    menu = { ...menu, level: "strip" };
    apply("act");
  }

  function renderRail(view: MenuView): void {
    railTabs.forEach((tab, index) => {
      const entry = view.rail[index]!;
      const selected = entry.category === view.category;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      tab.classList.toggle("is-locked", entry.locked);
      tab.classList.toggle("is-active", selected && view.level === "rail");
    });
    scrollInto(rail, railTabs[CATEGORIES.indexOf(view.category)]!);
    const label = `garage-tab-${view.category}`;
    shopRegion.setAttribute("aria-labelledby", label);
    panel.setAttribute("aria-labelledby", label);
  }

  function renderChips(view: MenuView): void {
    chipRow.replaceChildren(
      ...view.chips.map((chip, index) => {
        const button = el(
          "button",
          {
            type: "button",
            class: "garage-chip",
            "aria-pressed": String(index === view.chip),
            tabindex: index === view.chip ? 0 : -1,
          },
          chipLabel(chip),
        );
        button.addEventListener("click", () => apply({ pick: "chip", index }));
        return button;
      }),
    );
    const current = chipRow.children[view.chip] as HTMLElement | undefined;
    if (current) scrollInto(chipRow, current);
  }

  function tileFace(tile: Tile, chip: Chip | undefined): HTMLElement {
    if (tile.swatch) {
      return el("span", { class: "garage-swatch", style: `--swatch:${tile.swatch}` });
    }
    const glyph = !tile.item
      ? "—"
      : chip?.type === "cosmetic"
        ? (KIND_GLYPHS[chip.kind] ?? "✦")
        : "▲";
    return el("span", { class: "garage-swatch garage-swatch-glyph" }, glyph);
  }

  function renderStrip(view: MenuView): void {
    const chip = view.chips[view.chip];
    strip.setAttribute("aria-label", chip ? chipLabel(chip) : "Items");
    strip.replaceChildren(
      ...view.tiles.map((tile, index) => {
        const focused = index === view.tile;
        const stamped = stamp?.key === tileKey({ ...view, tile: index });
        const name = tileName(tile, chip);
        const state = tileState(tile);
        const locked = tile.view?.action === "buy" || tile.view?.action === "short";
        const li = el(
          "li",
          {
            id: `garage-tile-${index}`,
            role: "option",
            class: `garage-tile${focused ? " is-focused" : ""}${tile.equipped ? " is-equipped" : ""}${locked ? " is-locked" : ""}${stamped ? " is-stamped" : ""}`,
            "data-stamp": stamped ? stamp?.word : undefined,
            "aria-selected": String(focused),
            "aria-label": state ? `${name}, ${state}` : name,
          },
          tileFace(tile, chip),
          el("span", { class: "garage-tile-name" }, name),
          el(
            "span",
            { class: "garage-tile-foot", "aria-hidden": "true" },
            tile.equipped
              ? "✔ Fitted"
              : locked
                ? `🔒 ${shopPriceText(tile)}`
                : tile.view
                  ? tile.view.status
                  : "",
          ),
        );
        li.addEventListener("click", () => apply({ pick: "tile", index }));
        return li;
      }),
    );
    strip.hidden = view.tiles.length === 0;
    const current = strip.children[view.tile] as HTMLElement | undefined;
    if (current) {
      strip.setAttribute("aria-activedescendant", current.id);
      scrollInto(strip, current);
    } else strip.removeAttribute("aria-activedescendant");
  }

  function shopPriceText(tile: Tile): string {
    return tile.view ? tile.view.price.replace(` ${WALLET.currency}`, "") : "";
  }

  function scrollInto(container: HTMLElement, child: HTMLElement): void {
    const left = child.offsetLeft;
    const right = left + child.offsetWidth;
    const pad = 24;
    if (left - pad < container.scrollLeft) container.scrollLeft = Math.max(0, left - pad);
    else if (right + pad > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = right + pad - container.clientWidth;
    }
  }

  function statBars(view: MenuView): HTMLElement[] {
    return (view.stats ?? []).map(({ stat, now, next }) => {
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

  function renderCard(view: MenuView): void {
    const chip = view.chips[view.chip];
    const tile = view.focused;
    const plate = chip?.type === "plate";
    lockNote.hidden = !view.lock;
    setText(lockNote, view.lock ?? "");
    plateForm.hidden = !plate;
    cardItem.hidden = Boolean(view.lock) || plate || !tile;
    card.classList.toggle("is-plate", plate);
    if (plate) renderPlate();
    if (!tile || view.lock || plate) return;
    const name = tileName(tile, chip);
    setText(cardName, name);
    setText(cardNote, cardNoteText(view, tile));
    cardStats.replaceChildren(...statBars(view));
    cardStats.hidden = !view.stats;
    const deltas = tile.item && isTuningPart(tile.item) ? partDeltas(CARS[car()], tile.item) : [];
    cardDeltas.replaceChildren(
      ...deltas.map((delta) =>
        el(
          "li",
          { class: delta.percent > 0 ? "delta-up" : "delta-down" },
          `${delta.label} ${delta.text}`,
        ),
      ),
    );
    cardDeltas.hidden = deltas.length === 0;
    setText(cardPrice, tile.view?.price ?? "");
    setText(cardState, tile.equipped ? "Equipped" : (tile.view?.status ?? ""));
    cardState.className = `garage-state garage-state-${tile.equipped ? "unequip" : (tile.view?.action ?? "stock")}`;
    renderAction(view, name);
  }

  function cardNoteText(view: MenuView, tile: Tile): string {
    if (tile.item && isTuningPart(tile.item)) return TUNING_PARTS[tile.item].blurb;
    if (view.category === "tuning") return TUNING_NOTE(CARS[car()].name);
    return CATEGORY_NOTES[view.category] ?? "";
  }

  function renderAction(view: MenuView, name: string): void {
    const verb = view.action.verb;
    if (verb === "buy" || verb === "equip" || verb === "unequip") {
      const target = itemName(view.action.item);
      action.hidden = false;
      action.textContent = ACTION_VERBS[verb];
      action.setAttribute("aria-label", `${ACTION_VERBS[verb]} ${target}`);
      action.classList.toggle("is-short", false);
      if (busy) action.setAttribute("aria-disabled", "true");
      else action.removeAttribute("aria-disabled");
    } else if (verb === "short") {
      const tile = view.focused!;
      action.hidden = false;
      action.textContent = `${tile.view!.status} ${WALLET.currency}`;
      action.setAttribute("aria-label", `Buy ${name}: ${tile.view!.status} ${WALLET.currency}`);
      action.classList.toggle("is-short", true);
      action.setAttribute("aria-disabled", "true");
    } else {
      action.hidden = true;
    }
  }

  function renderPlate(): void {
    plateInput.value = plateDraft(plateInput.value, shop.plate, shownPlate);
    shownPlate = shop.plate;
    plateInput.disabled = !token;
    plateSave.disabled = !token;
    if (busy) plateSave.setAttribute("aria-disabled", "true");
    else plateSave.removeAttribute("aria-disabled");
    setText(
      plateHint,
      !token
        ? "Drive once to set your own plate."
        : "2–8 letters, digits, spaces or hyphens. Free. The current UK plate format is refused.",
    );
  }

  function board(title: string, data: ChallengeBoard): HTMLElement {
    const rows = data.goals.map((goal) => {
      const row = challengeRow(goal);
      const percent = Math.round(row.fraction * 100);
      return el(
        "li",
        { class: `garage-challenge${row.done ? " is-done" : ""}` },
        el("span", { class: "garage-challenge-text" }, row.text),
        el(
          "span",
          {
            class: "garage-progress",
            role: "progressbar",
            "aria-label": row.text,
            "aria-valuemin": 0,
            "aria-valuemax": 100,
            "aria-valuenow": percent,
            "aria-valuetext": row.progress,
          },
          el("span", { class: "garage-progress-fill", style: `width:${percent}%` }),
        ),
        el(
          "span",
          { class: "garage-challenge-meta" },
          el("span", {}, row.progress),
          el("span", { class: "garage-reward" }, row.done ? "Done · paid" : row.reward),
        ),
      );
    });
    return el(
      "section",
      { class: "garage-group" },
      el(
        "h3",
        {},
        title,
        el("span", { class: "garage-ends" }, ` · ${endsIn(data.endsAt, new Date())}`),
      ),
      el("ol", { class: "garage-challenges" }, ...rows),
    );
  }

  function stampTile(tile: PassportTile): HTMLElement {
    return el(
      "li",
      { class: `garage-stamp is-${tile.state}`, title: tile.label },
      el("span", { class: "garage-stamp-mark", "aria-hidden": "true" }, STAMP_MARKS[tile.state]),
      el("span", { class: "garage-stamp-name" }, tile.name),
      el("span", { class: "sr-only" }, `: ${STAMP_STATE_TEXT[tile.state]}`),
    );
  }

  function renderPassportPage(response: PassportResponse): HTMLElement[] {
    const page = passportView(response);
    return [
      el("p", { class: "muted garage-note" }, page.rewards),
      el(
        "section",
        { class: "garage-group" },
        el(
          "h3",
          {},
          "London",
          el("span", { class: "garage-ends" }, ` · ${page.progress} · ${page.gold} gold`),
        ),
        el("ol", { class: "garage-passport" }, ...page.tiles.map(stampTile)),
      ),
    ];
  }

  function renderPassport(): HTMLElement[] {
    if (!token) {
      return [el("p", { class: "muted" }, "Drive a shift to start your passport.")];
    }
    passport ??= fetchPassport(token, city);
    const pending = passport;
    pending
      .then((response) => {
        if (shownPanel !== "passport" || pending !== passport) return;
        panelBody.replaceChildren(...renderPassportPage(response));
      })
      .catch((error: unknown) => {
        if (shownPanel !== "passport" || pending !== passport) return;
        passport = undefined;
        panelBody.replaceChildren(el("p", { class: "muted" }, errorMessage(error)));
      });
    return [el("p", { class: "muted" }, "Loading passport…")];
  }

  function renderChallenges(): HTMLElement[] {
    if (!token) {
      return [el("p", { class: "muted" }, "Drive a shift to start tracking challenges.")];
    }
    challenges ??= fetchChallenges(token);
    const pending = challenges;
    pending
      .then((response) => {
        if (shownPanel !== "challenges" || pending !== challenges) return;
        panelBody.replaceChildren(
          el(
            "p",
            { class: "muted garage-note" },
            "Same goals for every driver. Paid on completion.",
          ),
          board("Daily", response.daily),
          board("Weekly", response.weekly),
        );
      })
      .catch((error: unknown) => {
        if (shownPanel !== "challenges" || pending !== challenges) return;
        challenges = undefined;
        panelBody.replaceChildren(el("p", { class: "muted" }, errorMessage(error)));
      });
    return [el("p", { class: "muted" }, "Loading challenges…")];
  }

  function renderPanel(view: MenuView): void {
    const category = isPanel(view.category) ? view.category : undefined;
    panel.hidden = !category;
    shopRegion.hidden = Boolean(category);
    if (category === shownPanel) return;
    shownPanel = category;
    if (!category) return panelBody.replaceChildren();
    setText(panelTitle, CATEGORY_LABELS[category][0]);
    panelBody.replaceChildren(...(category === "passport" ? renderPassport() : renderChallenges()));
  }

  function emit(view: MenuView): void {
    const tried = JSON.stringify(view.tryOn ?? null);
    if (tried !== lastTryOn) {
      lastTryOn = tried;
      onTryOn(view.tryOn);
    }
    if (view.focus !== lastFocus) {
      lastFocus = view.focus;
      onFocus(view.focus);
    }
  }

  function render(): MenuView {
    const held = document.activeElement;
    const heldChip = [...chipRow.children].indexOf(held as Element);
    const ctx = context();
    const view = menuView(ctx, menu);
    setText(cabName, CARS[ctx.car].name);
    dialog.dataset.level = view.level;
    renderRail(view);
    renderPanel(view);
    renderChips(view);
    renderStrip(view);
    renderCard(view.level === "strip" ? view : menuView(ctx, { ...menu, level: "strip" }));
    emit(view);
    requestAnimationFrame(measure);
    keepFocus(held, chipRow.children[heldChip] as HTMLElement | undefined, view);
    return view;
  }

  function keepFocus(held: Element | null, chip: HTMLElement | undefined, view: MenuView): void {
    if (!dialog.open || dialog.contains(document.activeElement)) return;
    (chip ?? (held instanceof HTMLElement ? held : undefined))?.focus({ preventScroll: true });
    if (!dialog.contains(document.activeElement))
      navigationOwner(view).focus({ preventScroll: true });
  }

  function visibleRect(element: HTMLElement): DOMRect | undefined {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? rect : undefined;
  }

  function measure(): void {
    if (!dialog.open || dialog.classList.contains("is-entering")) return;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const railRect = visibleRect(rail);
    const vertical = railRect !== undefined && railRect.height > railRect.width;
    const bottomRects = [chipRow, strip, hints, ...(vertical ? [] : [rail])]
      .map(visibleRect)
      .filter((rect) => rect !== undefined);
    const bottomTop = Math.min(height, ...bottomRects.map((rect) => rect.top));
    const sides = [card, panel].map(visibleRect).filter((rect) => rect !== undefined);
    const side = sides.filter((rect) => rect.left > width / 2 && rect.bottom <= bottomTop + 1);
    const below = sides.filter((rect) => !side.includes(rect)).map((rect) => rect.top);
    const topRects = [top, cta].map((element) => element && visibleRect(element));
    const fraction = (value: number, total: number) =>
      Math.round(Math.min(1, Math.max(0, value / total)) * 100) / 100;
    const insets: SafeArea = {
      left: fraction(vertical ? railRect.right : 0, width),
      right: fraction(
        side.length > 0 ? width - Math.min(...side.map((rect) => rect.left)) : 0,
        width,
      ),
      top: fraction(Math.max(0, ...topRects.map((rect) => rect?.bottom ?? 0)), height),
      bottom: fraction(height - Math.min(bottomTop, ...below), height),
    };
    const key = JSON.stringify(insets);
    if (key === lastInsets) return;
    lastInsets = key;
    onSafeArea(insets);
  }

  railTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => apply({ pick: "category", category: CATEGORIES[index]! }));
  });
  action.addEventListener("click", actOnCard);
  plateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!token) return;
    const auth = token;
    const plate = plateInput.value;
    void run(() => savePlate(auth, plate), "Plate saved.", DONE_CUES.plate);
  });

  dialog.addEventListener("keydown", (event) => {
    const target = event.target as HTMLElement;
    const typing = target instanceof HTMLInputElement;
    if (event.key === "Escape") {
      event.preventDefault();
      if (typing) return navigationOwner(menuView(context(), menu)).focus();
      return apply("back");
    }
    if (typing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" && target !== dialog && isNavigation(target)) {
      event.preventDefault();
      return apply("act");
    }
    const intent = KEY_INTENTS[event.key];
    if (!intent || panel.contains(target)) return;
    event.preventDefault();
    apply(intent);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    apply("back");
  });

  entry.addEventListener("click", () => {
    challenges = undefined;
    passport = undefined;
    shownPanel = undefined;
    lastTryOn = undefined;
    lastFocus = undefined;
    lastInsets = "";
    shownPlate = undefined;
    setText(status, "");
    dialog.returnValue = "";
    audio = new GameAudio();
    audio.start();
    menu = enterCategory(context(), menu.category);
    shownBalance = shop.balance;
    setText(balance, balanceText(shop.balance));
    if (preview?.parentNode) {
      previewHome = { parent: preview.parentNode, next: preview.nextSibling };
      stage.append(preview);
    }
    dialog.classList.toggle("is-entering", !reducedMotion());
    const view = render();
    dialog.showModal();
    if (previewHome) onShowroom(true);
    navigationOwner(view).focus();
    window.addEventListener("resize", measure);
  });
  dialog.addEventListener("animationend", (event) => {
    if (event.target !== rail) return;
    dialog.classList.remove("is-entering");
    measure();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    window.removeEventListener("resize", measure);
    cancelAnimationFrame(balanceFrame);
    clearStamp();
    onTryOn(undefined);
    if (preview && previewHome) {
      previewHome.parent.insertBefore(preview, previewHome.next);
      previewHome = undefined;
      onShowroom(false);
    }
    audio?.dispose();
    audio = undefined;
    if (dialog.returnValue !== "register") entry.focus();
  });

  showBalance();
  void loadShop();
  return {
    entry,
    dialog,
    receive(state) {
      accept(state);
      showBalance();
      if (dialog.open) render();
    },
  };
}
