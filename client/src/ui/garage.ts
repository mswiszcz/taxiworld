import {
  CAR_IDS,
  CARS,
  COSMETICS,
  DEFAULT_PLATE_BG,
  DEFAULT_PLATE_BORDER,
  EMPTY_PROGRESS,
  TUNING_PARTS,
  WALLET,
  isCar,
  isPartSlot,
  isTuningPart,
  nextTierForRep,
  tierForRep,
  type CabBody,
  type CarId,
  type CityId,
  type CosmeticId,
  type CosmeticLoadout,
  type RushPassClaimResponse,
  type RushPassTrack,
  type ShopState,
  type StyleKind,
} from "@taxiworld/shared";
import vinylAtlas from "../../../shared/src/vinylAtlas.json" with { type: "json" };
import { audioEngine } from "../audio/audioEngine.ts";
import type { Cue } from "../audio/sound.ts";
import {
  ApiError,
  buyItem,
  equipItem,
  fetchShop,
  unequipCosmetic,
  unequipPart,
  unequipTuning,
} from "../app/api.ts";
import type { Session } from "../app/storage.ts";
import type { CabPickerView } from "../game/cabPicker.ts";
import { formatCoins, partDeltas, shopCosmetics } from "../game/garage.ts";
import type { GarageFocus } from "../game/garageFocus.ts";
import {
  CATEGORIES,
  DONE_CUES,
  GARAGE_TABS,
  homeNotifications,
  homeState,
  menuView,
  step,
  type Chip,
  type GarageTab,
  type HomeEntry,
  type Intent,
  type MenuContext,
  type MenuState,
  type MenuView,
  type ScreenAction,
  type ShopRequest,
  type Tile,
} from "../game/garageMenu.ts";
import type { SafeArea } from "../render/showroomShots.ts";
import { GameAudio } from "../play/gameAudio.ts";
import { el, setText } from "./dom.ts";
import { videoIcon } from "./icons.ts";
import {
  ACTION_VERBS,
  CATEGORY_ICONS,
  CATEGORY_LABELS,
  CATEGORY_NOTES,
  GARAGE_TAB_ICONS,
  GARAGE_TAB_LABELS,
  HOME_ICONS,
  HOME_LABELS,
  KIND_GLYPHS,
  TUNING_NOTE,
  cabArt,
  chipLabel,
  hasPartArt,
  icon,
  itemName,
  lockIcon,
  partArt,
  statBars,
  tileName,
  tileState,
} from "./garageLabels.ts";
import { garagePanels } from "./garagePanels.ts";
import { safeInsets } from "./showroomLayout.ts";
import { prefersReducedMotion, springAnimate } from "./spring.ts";
import "./garage.css";

export interface GarageOptions {
  session: Session | undefined;
  city: CityId;
  body: () => CabBody;
  picker: () => CabPickerView;
  party: boolean;
  solo?: boolean;
  friends: boolean;
  school: boolean;
  leaderboard?: boolean;
  highlight: string | undefined;
  register: (() => void) | undefined;
  brand: HTMLElement;
  account: HTMLElement;
  profile: HTMLElement;
  footer: HTMLElement;
  preview: HTMLElement;
  onShopState: (shop: ShopState | null) => void;
  onTryOn: (cosmetics: CosmeticLoadout | undefined) => void;
  onAction: (action: ScreenAction) => void;
  onFocus: (focus: GarageFocus) => void;
  onSafeArea: (insets: SafeArea) => void;
  onResetCamera?: () => void;
  onWheelSpin?: (on: boolean) => void;
  personaDock?: HTMLElement;
  onClosePersona?: () => void;
  portalAds?: boolean;
  supportsIap?: boolean;
  onOpenWheel?: () => void;
  onOpenStreak?: () => void;
  onClaimRushPass?: (
    tier: number,
    track: RushPassTrack,
  ) => Promise<RushPassClaimResponse | undefined>;
  onUnlockPremium?: () => void;
  onClaimCoinBoost?: () => Promise<number | undefined>;
  onTestDrive?: (car: CarId) => Promise<void>;
}

export interface Garage {
  element: HTMLElement;
  /** Takes a shop state answered elsewhere (a persona item bought in the editor). */
  receive(state: ShopState): void;
  setPerks(perks: {
    wheelFree?: boolean;
    coinBoostShifts?: number;
    challengeReady?: boolean;
    streakClaimable?: boolean;
    passClaimable?: boolean;
  }): void;
  focus(): void;
  home(): void;
  setPersonaOpen(open: boolean): void;
  setPersonaDock(element: HTMLElement): void;
  starting(on: boolean): void;
  dispose(): void;
}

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

const HINTS: Record<"home" | "panel" | "browse" | "persona", [string, string][]> = {
  home: [
    ["↑↓", "Menu"],
    ["Enter", "Select"],
  ],
  panel: [
    ["←→", "Tabs"],
    ["Esc", "Back"],
  ],
  browse: [
    ["↑↓", "Menu"],
    ["←→", "Browse"],
    ["Q E", "Slot"],
    ["Enter", "Buy / fit"],
    ["Esc", "Back"],
  ],
  persona: [
    ["Drag", "Rotate"],
    ["Scroll", "Zoom"],
    ["Esc", "Close"],
  ],
};

const BALANCE_MS = 600;
const STAMP_MS = 1400;

function tileKey({ level, category, chip, tile }: MenuView): string {
  return `${level}/${category}/${chip}/${tile}`;
}

function perCar<T>(): Record<CarId, T> {
  return Object.fromEntries(CAR_IDS.map((car) => [car, {}])) as Record<CarId, T>;
}

const EMPTY_SHOP: ShopState = {
  balance: 0,
  owned: [],
  tuning: perCar(),
  cosmetics: perCar(),
  parts: perCar(),
  plate: null,
  persona: null,
  progress: EMPTY_PROGRESS,
};

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

export function garage(options: GarageOptions): Garage {
  const { session, picker, body } = options;
  let token = session?.token;
  const guest = !session || session.user.guest;
  let shop: ShopState = EMPTY_SHOP;
  let loaded = false;
  let busy = false;
  let launching = false;
  let personaOpen = false;
  let menu: MenuState = homeState();
  let audio: GameAudio | undefined;
  let lastTryOn: string | undefined;
  let lastFocus: GarageFocus | undefined;
  let lastInsets = "";
  let shownBalance = 0;
  let balanceFrame = 0;
  let measureFrame = 0;
  let stamp: { key: string; word: string } | undefined;
  let stampTimer = 0;
  let lastLevel: MenuView["level"] | undefined;
  let lastCardKey = "";

  const repTierBadge = el("span", { class: "garage-rep-tier" });
  const repCount = el("span", { class: "garage-rep-count" });
  const repFill = el("span", { class: "garage-rep-fill" });
  const repHud = el(
    "div",
    { class: "garage-rep", "aria-label": "Street Rep tier" },
    el("div", { class: "garage-rep-head" }, repTierBadge, repCount),
    el("div", { class: "garage-rep-track" }, repFill),
  );
  const balance = el("p", { class: "garage-balance" });
  const balanceLive = el("span", { class: "sr-only", "aria-live": "polite" });
  const top = el(
    "header",
    { class: "showroom-top" },
    options.brand,
    el("div", { class: "showroom-wallet" }, repHud, balance, balanceLive, options.account),
  );
  const cta = guest && options.register ? registerCta(options.register) : null;
  const status = el("p", { class: "garage-status", role: "status", "aria-live": "polite" });
  const back = el(
    "button",
    { type: "button", class: "btn showroom-back", "aria-label": "Back" },
    el("span", { "aria-hidden": "true" }, "B"),
    el("span", { class: "showroom-back-label" }, "Back"),
  );

  const homeButtons = new Map<HomeEntry, HTMLButtonElement>();
  const homeDots = new Map<HomeEntry, HTMLElement>();
  const homeMenu = el("nav", {
    class: "showroom-home",
    role: "menu",
    "aria-label": "Main menu",
    "aria-orientation": "vertical",
  });

  function homeButton(entry: HomeEntry): HTMLButtonElement {
    const path = HOME_ICONS[entry];
    const hasDot = entry === "garage" || entry === "rewards";
    const dot = hasDot
      ? el("span", { class: "showroom-entry-dot", "aria-hidden": "true", hidden: true })
      : null;
    if (dot) homeDots.set(entry, dot);
    const badge =
      entry === "solo" ? el("span", { class: "showroom-entry-badge" }, "No coins") : null;
    const button = el(
      "button",
      {
        type: "button",
        role: "menuitem",
        class: `showroom-entry showroom-entry-${entry}`,
        id: `showroom-${entry}`,
      },
      path ? icon(path) : null,
      el("span", { class: "showroom-entry-label" }, HOME_LABELS[entry]),
      badge,
      dot,
    );
    button.addEventListener("click", () => apply({ pick: "entry", entry }));
    return button;
  }

  const subtabButtons = new Map<GarageTab, HTMLButtonElement>();
  const cabSubtabDot = el("span", { class: "garage-tab-dot", "aria-hidden": "true", hidden: true });
  for (const tab of GARAGE_TABS) {
    const button = el(
      "button",
      {
        type: "button",
        role: "tab",
        id: `garage-subtab-${tab}`,
        class: "garage-subtab",
      },
      icon(GARAGE_TAB_ICONS[tab]),
      el("span", {}, GARAGE_TAB_LABELS[tab]),
      tab === "cabs" ? cabSubtabDot : null,
    );
    button.addEventListener("click", () => apply({ pick: "garageTab", tab }));
    subtabButtons.set(tab, button);
  }
  const subtabsRow = el(
    "div",
    {
      class: "garage-subtabs",
      role: "tablist",
      "aria-label": "Garage",
      "aria-orientation": "horizontal",
    },
    ...subtabButtons.values(),
  );
  const topStrip = el("div", { class: "garage-top-strip" }, subtabsRow, cta);

  const railTabs = CATEGORIES.map((category) => {
    const [long, short] = CATEGORY_LABELS[category];
    const tab = el(
      "button",
      {
        type: "button",
        role: "tab",
        class: "garage-rail-tab",
        id: `garage-tab-${category}`,
        "aria-label": long,
        "aria-controls": "garage-shop",
      },
      icon(CATEGORY_ICONS[category]),
      el("span", { class: "garage-rail-long" }, long),
      el("span", { class: "garage-rail-short", "aria-hidden": "true" }, short),
    );
    tab.addEventListener("click", () => apply({ pick: "category", category }));
    return tab;
  });
  const rail = el(
    "nav",
    {
      class: "garage-rail",
      role: "tablist",
      "aria-label": "Customise",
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
  const cardPerk = el("p", { class: "garage-card-perk", hidden: true });
  const cardStats = el("div", { class: "garage-stats" });
  const cardDeltas = el("ul", { class: "garage-deltas", "aria-label": "Stat changes" });
  const cardUnlock = el("div", { class: "garage-unlock", hidden: true });
  const cardPrice = el("span", { class: "garage-price" });
  const cardState = el("span", { class: "garage-state" });
  const action = el("button", { type: "button", class: "btn btn-primary garage-action" });
  const testDriveBtn = el(
    "button",
    { type: "button", class: "btn btn-reward garage-testdrive", hidden: true },
    videoIcon("results-double-icon"),
    "Test Drive (1 shift)",
  );
  const lockNote = el("p", { class: "garage-lock", role: "note" });
  const cardItem = el(
    "div",
    { class: "garage-card-item" },
    cardName,
    cardNote,
    cardPerk,
    cardStats,
    cardDeltas,
    cardUnlock,
    el(
      "div",
      { class: "garage-card-foot" },
      el("p", { class: "garage-card-price" }, cardPrice, cardState),
      action,
      testDriveBtn,
    ),
  );
  const card = el(
    "aside",
    { class: "garage-card", "aria-label": "Selected item" },
    cardItem,
    lockNote,
  );
  const shopRegion = el(
    "div",
    { class: "garage-shop", id: "garage-shop", role: "tabpanel" },
    chipRow,
    strip,
    card,
  );
  const panels = garagePanels({
    token: () => token,
    city: options.city,
    highlight: options.highlight,
    message: errorMessage,
    party: options.party,
    school: options.school,
    portalAds: options.portalAds,
    supportsIap: options.supportsIap,
    onPickTab: (panel) => apply({ pick: "panel", panel }),
    onOpenWheel: options.onOpenWheel,
    onOpenStreak: options.onOpenStreak,
    onClaimRushPass: options.onClaimRushPass,
    onUnlockPremium: options.onUnlockPremium,
    onPlayHotShift: () => apply({ pick: "hotShift" }),
    onClaimCoinBoost: options.onClaimCoinBoost
      ? async () => {
          if (busy || !options.onClaimCoinBoost) return;
          const shifts = await options.onClaimCoinBoost();
          if (shifts !== undefined) {
            coinBoostShifts = shifts;
            renderPerks();
          } else {
            setStatus("No ad available right now.");
          }
        }
      : undefined,
    onStartSchool: options.school ? () => apply({ pick: "school" }) : undefined,
  });
  const homeName = el("h2", { class: "home-card-name" });
  const homeTagline = el("p", { class: "home-card-tagline" });
  const homePerk = el("p", { class: "home-card-perk", hidden: true });
  const homeStats = el("div", { class: "garage-stats home-card-stats" });
  const homeCoins = el("span", { class: "home-card-coins", "aria-hidden": "true" });
  let wheelFree = false;
  let coinBoostShifts = 0;
  let challengeReady = false;
  let streakClaimable = false;
  let passClaimable = false;
  let testDriveCar: CarId | undefined;
  const boostBadge = el("span", { class: "perk-active-badge", hidden: true });
  const homePerks = el("div", { class: "home-card-perks", hidden: true }, boostBadge);
  const homeCard = el(
    "aside",
    { class: "home-card", "aria-label": "Your cab" },
    el("div", { class: "home-card-cab" }, homeName, homeTagline, homePerk, homeStats),
    options.profile,
    homeCoins,
    homePerks,
  );
  let wheelSpinning = false;
  const resetViewBtn = el(
    "button",
    { type: "button", class: "btn showroom-tool-btn", "aria-label": "Reset camera view" },
    "Reset view",
  );
  const spinWheelsBtn = el(
    "button",
    {
      type: "button",
      class: "btn showroom-tool-btn",
      "aria-pressed": "false",
      "aria-label": "Spin wheels",
    },
    "Spin wheels",
  );
  const showroomTools = el(
    "div",
    {
      class: "showroom-tools",
      hidden: !options.onResetCamera && !options.onWheelSpin,
    },
    options.onResetCamera ? resetViewBtn : null,
    options.onWheelSpin ? spinWheelsBtn : null,
  );
  const hints = el("p", { class: "garage-hints", "aria-hidden": "true" });
  const stage = el("div", { class: "garage-stage", "aria-label": "Live preview" }, options.preview);

  const element = el(
    "main",
    {
      class: `screen showroom-screen${options.party ? " is-party" : ""}`,
    },
    stage,
    top,
    homeMenu,
    rail,
    status,
    shopRegion,
    panels.element,
    homeCard,
    topStrip,
    showroomTools,
    options.personaDock ?? null,
    el("div", { class: "showroom-foot" }, back, options.footer, hints),
  );

  let personaDockEl = options.personaDock;
  const regions = [
    top,
    subtabsRow,
    cta,
    homeMenu,
    rail,
    chipRow,
    strip,
    card,
    panels.element,
    homeCard,
    options.personaDock ?? null,
    element.querySelector<HTMLElement>(".showroom-foot"),
  ].filter((region) => region !== null && region !== undefined);

  function context(): MenuContext {
    const view = picker();
    return {
      shop,
      car: view.driving,
      body: body(),
      picker: view,
      party: options.party,
      solo: options.solo,
      friends: options.friends,
      school: options.school,
      leaderboard: options.leaderboard,
      busy,
      launching,
    };
  }

  function registerCta(register: () => void): HTMLElement {
    const button = el("button", { type: "button", class: "btn btn-primary" }, "Register");
    button.addEventListener("click", register);
    return el(
      "div",
      { class: "garage-cta" },
      el("p", {}, "Register to keep your cabs on any device and join the leaderboard."),
      button,
    );
  }

  function play(cues: readonly Cue[]): void {
    for (const cue of cues) audio?.sound.cue(cue);
  }

  function wake(): void {
    if (audio) return;
    audio = new GameAudio();
    audioEngine.unlock();
    window.removeEventListener("keydown", wake, true);
    window.removeEventListener("pointerdown", wake, true);
  }

  function balanceText(amount: number): string {
    return loaded || !token ? formatCoins(amount) : "…";
  }

  function countTo(target: number): void {
    cancelAnimationFrame(balanceFrame);
    const from = shownBalance;
    if (from !== target && loaded && !prefersReducedMotion()) {
      springAnimate(
        balance,
        (s) => ({
          transform: `skewX(var(--slant)) scale(${(1 + (1 - Math.abs(1 - s)) * 0.16).toFixed(3)})`,
        }),
        { duration: 320, stiffness: 380, damping: 14 },
      );
    }
    if (from === target || prefersReducedMotion() || !loaded) {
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

  function setStatus(text: string): void {
    setText(status, text);
    if (text === "") return;
    springAnimate(
      status,
      (s) => ({
        opacity: Math.min(1, s * 2.4),
        transform: `skewX(var(--slant)) translateY(${((1 - s) * 10).toFixed(1)}px) scale(${(0.9 + s * 0.1).toFixed(3)})`,
      }),
      { duration: 280, stiffness: 360, damping: 16 },
    );
  }

  function renderRepHud(): void {
    const progress = shop.progress ?? EMPTY_PROGRESS;
    const current = tierForRep(progress.rep);
    const next = nextTierForRep(progress.rep);
    setText(repTierBadge, `${current.badge} ${current.name}`);
    const pct = next
      ? Math.min(
          100,
          Math.max(
            0,
            ((progress.rep - current.minRep) / Math.max(1, next.minRep - current.minRep)) * 100,
          ),
        )
      : 100;
    setText(repCount, next ? `${progress.rep} / ${next.minRep} REP` : `${progress.rep} MAX REP`);
    repFill.style.width = `${pct.toFixed(1)}%`;
  }

  function showBalance(): void {
    const text = balanceText(shop.balance);
    setText(homeCoins, text);
    if (loaded && shownBalance !== shop.balance) setText(balanceLive, text);
    countTo(shop.balance);
    renderRepHud();
  }

  function accept(state: ShopState): void {
    shop = state;
    loaded = true;
    onShop(shop);
  }

  function onShop(state: ShopState | null): void {
    options.onShopState(state);
  }

  async function loadShop(): Promise<void> {
    if (!token) {
      onShop(null);
      showBalance();
      return void render();
    }
    try {
      accept(await fetchShop(token));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) token = undefined;
      else setStatus(errorMessage(error));
      onShop(null);
    }
    showBalance();
    render();
  }

  function setBusy(on: boolean): void {
    busy = on;
    if (on) shopRegion.setAttribute("aria-busy", "true");
    else shopRegion.removeAttribute("aria-busy");
  }

  function stampResult(key: string, word: string | undefined): void {
    clearStamp();
    if (!word) return;
    stamp = { key, word };
    void card.offsetWidth;
    card.classList.add("is-flash");
    springAnimate(card, (s) => ({ transform: `scale(${(0.97 + s * 0.03).toFixed(3)})` }), {
      duration: 300,
      stiffness: 360,
      damping: 14,
    });
    stampTimer = window.setTimeout(() => {
      clearStamp();
      render();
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
    after?: () => void,
  ): Promise<void> {
    if (busy) return;
    const key = tileKey(menuView(context(), menu));
    setBusy(true);
    render();
    setStatus("Working…");
    try {
      accept(await request());
      after?.();
      setStatus(done);
      play([cue]);
      stampResult(key, word);
    } catch (error) {
      setStatus(errorMessage(error));
      play(["fail"]);
    } finally {
      setBusy(false);
      showBalance();
      render();
    }
  }

  function perform(request: ShopRequest): void {
    if (!token) return;
    const auth = token;
    const target = context().car;
    const { item } = request;
    const name = itemName(item);
    const cue = DONE_CUES[request.verb];
    if (request.verb === "buy" && isCar(item)) {
      const drive = () => {
        if (menu.level === "cabs") options.onAction({ kind: "show", car: item, select: true });
      };
      void run(() => buyItem(auth, item), `Bought ${name}.`, cue, "Bought", drive);
      return;
    }
    const part = isTuningPart(item) ? TUNING_PARTS[item] : undefined;
    const kind = part ? undefined : COSMETICS[item as CosmeticId].kind;
    if (request.verb === "buy") {
      void run(
        async () => {
          await buyItem(auth, item);
          return equipItem(auth, item, target);
        },
        `Bought & fitted ${name}.`,
        cue,
        "Fitted",
      );
      return;
    }
    if (request.verb === "equip") {
      void run(() => equipItem(auth, item, target), `${name} equipped.`, cue, "Fitted");
      return;
    }
    const unequip = part
      ? () => unequipTuning(auth, part.slot, target)
      : kind && isPartSlot(kind)
        ? () => unequipPart(auth, kind, target)
        : () => unequipCosmetic(auth, kind as StyleKind, target);
    void run(unequip, `${name} taken off.`, cue, "Off");
  }

  function navigationOwner(view: MenuView): HTMLElement {
    if (view.level === "home") return homeButtons.get(view.entry)!;
    if (view.level === "panel") return panels.focusOwner();
    if (view.level === "rail") return railTabs[CATEGORIES.indexOf(view.category)]!;
    if (view.tiles.length > 0) return strip;
    return (chipRow.children[view.chip] as HTMLElement | undefined) ?? back;
  }

  function isNavigation(target: Element | null): boolean {
    return (
      !target ||
      target === document.body ||
      target === element ||
      target === strip ||
      railTabs.includes(target as HTMLButtonElement) ||
      homeMenu.contains(target) ||
      subtabsRow.contains(target) ||
      panels.containsNav(target) ||
      chipRow.contains(target)
    );
  }

  function apply(intent: Intent): void {
    const result = step(context(), menu, intent);
    const active = document.activeElement;
    const keep = isNavigation(active) || active === back || panels.element.contains(active);
    if (result.state.category !== menu.category || result.state.level !== menu.level) {
      setStatus("");
    }
    menu = result.state;
    const early = result.action?.kind === "show" || result.action?.kind === "body";
    if (early) options.onAction(result.action!);
    if (result.cues.includes("fail")) setStatus(action.textContent ?? "");
    const view = render();
    if (view.horn) audio?.sound.setHorn(view.horn);
    play(result.cues);
    if (keep) navigationOwner(view).focus({ preventScroll: true });
    if (result.request) perform(result.request);
    if (result.action && !early) options.onAction(result.action);
  }

  function actOnCard(): void {
    if (menu.level === "rail") menu = { ...menu, level: "strip" };
    apply("act");
  }

  function renderHome(view: MenuView): void {
    if (homeButtons.size === 0) {
      for (const entry of view.home) homeButtons.set(entry, homeButton(entry));
      homeMenu.append(...homeButtons.values());
    }
    const cab = picker();
    const drive = homeButtons.get("drive")!;
    const label = drive.querySelector(".showroom-entry-label") as HTMLElement;
    setText(label, options.party ? "Join party" : cab.driveLabel);
    drive.classList.toggle("is-standin", !options.party && cab.selected !== cab.driving);
    for (const [entry, button] of homeButtons) {
      const current = entry === view.entry;
      button.tabIndex = current ? 0 : -1;
      button.classList.toggle("is-current", current && view.level !== "home");
      button.classList.toggle("is-focused", current);
      if (launching) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
    }
    if (launching) homeMenu.setAttribute("aria-busy", "true");
    else homeMenu.removeAttribute("aria-busy");
    const spec = CARS[cab.selected];
    setText(homeName, spec.name);
    setText(homeTagline, spec.tagline);
    setText(homePerk, spec.perk ? `★ ${spec.perk.name} — ${spec.perk.description}` : "");
    homePerk.hidden = !spec.perk;
    homeStats.replaceChildren(...statBars(view.level === "home" ? (view.stats ?? []) : []));
    renderPerks();
  }

  function renderPerks(): void {
    const showBoostBadge = coinBoostShifts > 0;
    boostBadge.hidden = !showBoostBadge;
    if (showBoostBadge) {
      setText(
        boostBadge,
        `⚡ 2× Coins (${coinBoostShifts} shift${coinBoostShifts === 1 ? "" : "s"} left)`,
      );
    }
    homePerks.hidden = !showBoostBadge;

    const notes = homeNotifications({
      shop,
      wheelFree,
      challengeReady,
      streakClaimable,
      passClaimable,
    });
    const garageDot = homeDots.get("garage");
    if (garageDot) garageDot.hidden = !notes.garage;
    const rewardsDot = homeDots.get("rewards");
    if (rewardsDot) rewardsDot.hidden = !notes.rewards;
    cabSubtabDot.hidden = !notes.garage;

    const garageBtn = homeButtons.get("garage");
    if (garageBtn) {
      garageBtn.setAttribute(
        "aria-label",
        notes.garage ? `${HOME_LABELS.garage}, cab ready to buy` : HOME_LABELS.garage,
      );
    }
    const rewardsBtn = homeButtons.get("rewards");
    if (rewardsBtn) {
      rewardsBtn.setAttribute(
        "aria-label",
        notes.rewards ? `${HOME_LABELS.rewards}, reward ready` : HOME_LABELS.rewards,
      );
    }

    panels.setPerks({
      wheelFree,
      coinBoostShifts,
      challengeReady,
      streakClaimable,
      passClaimable,
      busy: busy || launching,
    });
  }

  function renderSubtabs(view: MenuView): void {
    for (const [tab, button] of subtabButtons) {
      const selected = personaOpen
        ? tab === "persona"
        : view.level === "cabs"
          ? tab === "cabs"
          : (view.level === "rail" || view.level === "strip") && tab === "customise";
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      button.disabled = launching;
    }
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
    if (view.level === "rail" || view.level === "strip") {
      scrollInto(rail, railTabs[CATEGORIES.indexOf(view.category)]!);
    }
    shopRegion.setAttribute(
      "aria-labelledby",
      view.level === "cabs" ? "garage-subtab-cabs" : `garage-tab-${view.category}`,
    );
  }

  function renderChips(view: MenuView): void {
    chipRow.setAttribute("aria-label", view.level === "cabs" ? "Body" : "Slots");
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
    chipRow.hidden = view.chips.length === 0;
    const current = chipRow.children[view.chip] as HTMLElement | undefined;
    if (current) scrollInto(chipRow, current);
  }

  function tileFace(view: MenuView, tile: Tile, chip: Chip | undefined): Element {
    if (view.level === "cabs") return cabArt(tile.swatch ?? "#ffffff");
    if (chip?.type === "cosmetic" && chip.kind === "decalWrap" && tile.item) {
      const [design] = COSMETICS[tile.item as CosmeticId].value.split(":");
      const colorId = view.tryOn?.decalColor ?? shopCosmetics(shop, context().car).decalColor;
      const color = (colorId && COSMETICS[colorId]?.value) || "#f5f7fa";
      const cells = vinylAtlas.cells as Record<string, { col: number; row: number }>;
      const cell = design ? cells[design] : undefined;
      if (cell) {
        const posX = vinylAtlas.cols > 1 ? (cell.col / (vinylAtlas.cols - 1)) * 100 : 0;
        const posY = vinylAtlas.rows > 1 ? (cell.row / (vinylAtlas.rows - 1)) * 100 : 0;
        const url = `url(${import.meta.env.BASE_URL}vinyls/vinyl_atlas.webp)`;
        return el(
          "span",
          { class: "garage-swatch garage-swatch-wrap" },
          el("span", {
            class: "garage-wrap-preview",
            style: `background-color:${color};mask-image:${url};-webkit-mask-image:${url};mask-position:${posX}% ${posY}%;-webkit-mask-position:${posX}% ${posY}%`,
          }),
        );
      }
    }
    if (chip?.type === "cosmetic" && chip.kind === "finish" && tile.item) {
      const finish = COSMETICS[tile.item as CosmeticId].value;
      return el("span", { class: `garage-swatch garage-swatch-finish is-finish-${finish}` });
    }
    if (chip?.type === "cosmetic" && chip.kind === "underglow" && tile.item) {
      return tile.swatch
        ? el("span", {
            class: "garage-swatch garage-swatch-neon",
            style: `--swatch:${tile.swatch}`,
          })
        : el("span", { class: "garage-swatch garage-swatch-neon is-spectrum" });
    }
    if (chip?.type === "cosmetic" && (chip.kind === "plateBg" || chip.kind === "plateBorder")) {
      const equipped = shopCosmetics(shop, context().car);
      const activeBg = (equipped.plateBg && COSMETICS[equipped.plateBg]?.value) || DEFAULT_PLATE_BG;
      const activeBorder =
        (equipped.plateBorder && COSMETICS[equipped.plateBorder]?.value) || DEFAULT_PLATE_BORDER;
      const bg = chip.kind === "plateBg" ? (tile.swatch ?? DEFAULT_PLATE_BG) : activeBg;
      const border =
        chip.kind === "plateBorder" ? (tile.swatch ?? DEFAULT_PLATE_BORDER) : activeBorder;
      return el("span", {
        class: "garage-swatch garage-swatch-plate",
        style: `--plate-bg:${bg};--plate-border:${border}`,
      });
    }
    if (tile.swatch) {
      return el("span", { class: "garage-swatch", style: `--swatch:${tile.swatch}` });
    }
    if (tile.item && chip?.type === "cosmetic" && hasPartArt(chip.kind)) {
      return el("span", { class: "garage-swatch garage-swatch-part" }, partArt(chip.kind));
    }
    const glyph = !tile.item
      ? "—"
      : chip?.type === "cosmetic"
        ? (KIND_GLYPHS[chip.kind] ?? "★")
        : "▲";
    return el("span", { class: "garage-swatch garage-swatch-glyph" }, glyph);
  }

  function tileFoot(view: MenuView, tile: Tile, locked: boolean, tierLocked: boolean): string {
    if (tile.equipped) return view.level === "cabs" ? "Driving" : "Fitted";
    if (tierLocked || locked) {
      return tile.view ? tile.view.price.replace(` ${WALLET.currency}`, "") : "Locked";
    }
    return tile.view?.status ?? "";
  }

  function renderStrip(view: MenuView): void {
    const chip = view.level === "cabs" ? undefined : view.chips[view.chip];
    strip.setAttribute(
      "aria-label",
      view.level === "cabs" ? GARAGE_TAB_LABELS.cabs : chip ? chipLabel(chip) : "Items",
    );
    strip.replaceChildren(
      ...view.tiles.map((tile, index) => {
        const focused = index === view.tile;
        const stamped = stamp?.key === tileKey({ ...view, tile: index });
        const name = tileName(tile, chip);
        const state = tileState(tile, view.level === "cabs" ? "Driving" : "Equipped");
        const tierLocked = tile.view?.action === "locked";
        const locked = tierLocked || tile.view?.action === "buy" || tile.view?.action === "short";
        const badge = tierLocked
          ? el(
              "span",
              { class: "garage-tile-badge", "aria-hidden": "true" },
              lockIcon(),
              tile.view!.status,
            )
          : null;
        const li = el(
          "li",
          {
            id: `garage-tile-${index}`,
            role: "option",
            class: `garage-tile${focused ? " is-focused" : ""}${tile.equipped ? " is-equipped" : ""}${locked ? " is-locked" : ""}${tierLocked ? " is-tier-locked" : ""}${stamped ? " is-stamped" : ""}`,
            "data-stamp": stamped ? stamp?.word : undefined,
            "aria-selected": String(focused),
            "aria-label": state ? `${name}, ${state}` : name,
          },
          badge,
          tileFace(view, tile, chip),
          el("span", { class: "garage-tile-name" }, name),
          el(
            "span",
            { class: "garage-tile-foot", "aria-hidden": "true" },
            tileFoot(view, tile, locked, tierLocked),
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

  function scrollInto(container: HTMLElement, child: HTMLElement): void {
    const left = child.offsetLeft;
    const right = left + child.offsetWidth;
    const pad = 24;
    if (left - pad < container.scrollLeft) container.scrollLeft = Math.max(0, left - pad);
    else if (right + pad > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = right + pad - container.clientWidth;
    }
  }

  function renderCard(view: MenuView): void {
    const cabs = view.level === "cabs";
    const chip = cabs ? undefined : view.chips[view.chip];
    const tile = view.focused;
    lockNote.hidden = !view.lock;
    setText(lockNote, view.lock ?? "");
    cardItem.hidden = Boolean(view.lock) || !tile;
    if (!tile || view.lock) return;
    const name = tileName(tile, chip);
    setText(cardName, name);
    setText(cardNote, cardNoteText(view, tile));
    const cabPerk =
      view.level === "cabs" && tile.item && isCar(tile.item) ? CARS[tile.item].perk : undefined;
    setText(cardPerk, cabPerk ? `★ ${cabPerk.name} — ${cabPerk.description}` : "");
    cardPerk.hidden = !cabPerk;
    cardStats.replaceChildren(...statBars(view.stats ?? []));
    cardStats.hidden = !view.stats;
    const deltas =
      tile.item && isTuningPart(tile.item) ? partDeltas(CARS[context().car], tile.item) : [];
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
    const unlock = tile.view?.action === "locked" ? tile.view.unlock : undefined;
    if (unlock && unlock.requirements.length > 0) {
      cardUnlock.replaceChildren(
        el("p", { class: "garage-unlock-title" }, lockIcon(), "Locked — Play shifts to unlock"),
        ...unlock.requirements.map((req) => {
          const pct =
            req.target > 0 ? Math.min(100, Math.max(0, (req.current / req.target) * 100)) : 0;
          return el(
            "div",
            { class: `garage-unlock-req${req.met ? " is-met" : ""}` },
            el(
              "div",
              { class: "garage-unlock-row" },
              el("span", {}, req.label),
              el("span", { class: "garage-unlock-count" }, `${req.current} / ${req.target}`),
            ),
            el(
              "div",
              { class: "garage-unlock-track" },
              el("span", { class: "garage-unlock-fill", style: `width:${pct.toFixed(1)}%` }),
            ),
          );
        }),
      );
      cardUnlock.hidden = false;
    } else {
      cardUnlock.replaceChildren();
      cardUnlock.hidden = true;
    }
    setText(cardPrice, tile.view?.price ?? "");
    const equipped = cabs ? "Driving" : "Equipped";
    const short = tile.view?.action === "short";
    const lockedReq = tile.view?.action === "locked";
    setText(
      cardState,
      tile.equipped ? equipped : short || lockedReq ? "" : (tile.view?.status ?? ""),
    );
    cardState.className = `garage-state garage-state-${tile.equipped ? "unequip" : (tile.view?.action ?? "stock")}`;
    renderAction(view, name);
  }

  function cardNoteText(view: MenuView, tile: Tile): string {
    if (view.level === "cabs" && tile.item && isCar(tile.item)) return CARS[tile.item].tagline;
    if (tile.item && isTuningPart(tile.item)) return TUNING_PARTS[tile.item].blurb;
    if (view.category === "tuning") return TUNING_NOTE(CARS[context().car].name);
    return CATEGORY_NOTES[view.category] ?? "";
  }

  function holdAction(on: boolean): void {
    if (on) action.setAttribute("aria-disabled", "true");
    else action.removeAttribute("aria-disabled");
  }

  function renderAction(view: MenuView, name: string): void {
    const verb = view.action.verb;
    action.hidden = verb === "none" || verb === "enter";
    action.classList.toggle("is-short", verb === "short");
    action.classList.toggle("is-locked-cta", verb === "locked");
    if (verb === "choose") {
      action.textContent = "Use this cab";
      action.setAttribute("aria-label", `Use the ${name}`);
      holdAction(busy);
    } else if (verb === "buy" || verb === "equip" || verb === "unequip") {
      action.textContent = ACTION_VERBS[verb];
      action.setAttribute("aria-label", `${ACTION_VERBS[verb]} ${itemName(view.action.item)}`);
      holdAction(busy);
    } else if (verb === "locked") {
      const summary = view.focused?.view?.unlock?.summary || "Play shifts to unlock";
      action.textContent = `Locked · ${summary}`;
      action.setAttribute("aria-label", `${name} locked: ${summary}`);
      holdAction(true);
    } else if (verb === "short") {
      const text = `${view.focused!.view!.status} ${WALLET.currency}`;
      action.textContent = text;
      action.setAttribute("aria-label", `Buy ${name}: ${text}`);
      holdAction(true);
    }
    const focusedCar =
      view.focused?.item && isCar(view.focused.item) ? view.focused.item : undefined;
    const canTestDrive =
      view.level === "cabs" &&
      (verb === "buy" || verb === "short") &&
      focusedCar !== undefined &&
      Boolean(token && options.portalAds && options.onTestDrive);
    testDriveCar = canTestDrive ? focusedCar : undefined;
    testDriveBtn.hidden = !canTestDrive;
    testDriveBtn.disabled = busy || launching;
  }

  function renderHints(view: MenuView): void {
    const mode = personaOpen
      ? "persona"
      : view.level === "home"
        ? "home"
        : view.level === "panel"
          ? "panel"
          : "browse";
    const set = HINTS[mode];
    hints.replaceChildren(
      ...set.map(([key, label]) => el("span", {}, el("kbd", {}, key), ` ${label}`)),
    );
  }

  function emit(view: MenuView): void {
    const tried = JSON.stringify(view.tryOn ?? null);
    if (tried !== lastTryOn) {
      lastTryOn = tried;
      options.onTryOn(view.tryOn);
    }
    if (view.focus !== lastFocus) {
      lastFocus = view.focus;
      options.onFocus(view.focus);
    }
  }

  function animateTransition(view: MenuView, shopping: boolean): void {
    const slideX = (node: HTMLElement, fromX: number) =>
      springAnimate(
        node,
        (s) => ({
          opacity: Math.min(1, s * 2),
          transform: `translateX(${((1 - s) * fromX).toFixed(1)}px)`,
        }),
        { duration: 300, stiffness: 320, damping: 20 },
      );

    if (view.level !== lastLevel) {
      if (view.level === "home") {
        slideX(homeMenu, -28);
        slideX(homeCard, 28);
      } else if (shopping) {
        if (view.level === "rail" || view.level === "strip") slideX(rail, -28);
        slideX(card, 28);
        springAnimate(
          strip,
          (s) => ({
            opacity: Math.min(1, s * 2),
            transform: `translateY(${((1 - s) * 22).toFixed(1)}px)`,
          }),
          { duration: 300, stiffness: 320, damping: 20 },
        );
      } else if (view.level === "panel") {
        slideX(panels.element, 28);
      }
      lastLevel = view.level;
      lastCardKey = shopping ? tileKey(view) : "";
      return;
    }

    if (shopping) {
      const nextKey = tileKey(view);
      if (nextKey !== lastCardKey) {
        lastCardKey = nextKey;
        springAnimate(
          cardItem,
          (s) => ({
            opacity: Math.min(1, 0.4 + s * 0.6),
            transform: `translateY(${((1 - s) * 6).toFixed(1)}px) scale(${(0.98 + s * 0.02).toFixed(3)})`,
          }),
          { duration: 240, stiffness: 360, damping: 18 },
        );
      }
    }
  }

  function render(): MenuView {
    const held = document.activeElement;
    const heldChip = [...chipRow.children].indexOf(held as Element);
    const ctx = context();
    const view = menuView(ctx, menu);
    const shopping = view.level === "rail" || view.level === "strip" || view.level === "cabs";
    element.dataset.level = view.level;
    renderHome(view);
    renderSubtabs(view);
    renderRail(view);
    panels.show(view.panel, view.rewardTabs);
    shopRegion.hidden = !shopping;
    showroomTools.hidden =
      (!options.onResetCamera && !options.onWheelSpin) || view.level === "panel" || personaOpen;
    renderChips(view);
    renderStrip(view);
    renderCard(view.level === "rail" ? menuView(ctx, { ...menu, level: "strip" }) : view);
    renderHints(view);
    animateTransition(view, shopping);
    emit(view);
    scheduleMeasure();
    keepFocus(held, chipRow.children[heldChip] as HTMLElement | undefined, view);
    return view;
  }

  function keepFocus(held: Element | null, chip: HTMLElement | undefined, view: MenuView): void {
    if (!element.isConnected || element.contains(document.activeElement)) return;
    if (held && held !== document.body && !element.contains(held) && held.isConnected) return;
    (chip ?? (held instanceof HTMLElement ? held : undefined))?.focus({ preventScroll: true });
    if (!element.contains(document.activeElement))
      navigationOwner(view).focus({ preventScroll: true });
  }

  function scheduleMeasure(): void {
    cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(measure);
  }

  function measure(): void {
    if (!element.isConnected) return;
    const insets = safeInsets(element, regions);
    const key = JSON.stringify(insets);
    if (key === lastInsets) return;
    lastInsets = key;
    options.onSafeArea(insets);
  }

  function onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    if (!element.isConnected || target.closest("dialog")) return;
    if (personaOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        options.onClosePersona?.();
      }
      return;
    }
    const typing = target instanceof HTMLInputElement;
    if (event.key === "Escape") {
      event.preventDefault();
      if (typing) return navigationOwner(menuView(context(), menu)).focus();
      return apply("back");
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (typing) {
      if (event.key === "Enter" && homeCard.contains(target)) {
        event.preventDefault();
        apply({ pick: "entry", entry: "drive" });
      }
      return;
    }
    if (event.key === "Enter" && isNavigation(target)) {
      event.preventDefault();
      return apply("act");
    }
    const intent = KEY_INTENTS[event.key];
    if (!intent || !isNavigation(target)) return;
    event.preventDefault();
    apply(intent);
  }

  homeMenu.addEventListener("focusin", (event) => {
    const entry = [...homeButtons].find(([, button]) => button === event.target)?.[0];
    if (!entry || entry === menu.entry || menu.level !== "home") return;
    menu = { ...menu, entry };
    render();
  });
  action.addEventListener("click", actOnCard);
  resetViewBtn.addEventListener("click", () => options.onResetCamera?.());
  spinWheelsBtn.addEventListener("click", () => {
    wheelSpinning = !wheelSpinning;
    spinWheelsBtn.setAttribute("aria-pressed", String(wheelSpinning));
    options.onWheelSpin?.(wheelSpinning);
  });
  testDriveBtn.addEventListener("click", () => {
    if (busy || !testDriveCar || !options.onTestDrive) return;
    const car = testDriveCar;
    testDriveBtn.disabled = true;
    void options.onTestDrive(car).finally(() => {
      testDriveBtn.disabled = busy || launching;
    });
  });
  back.addEventListener("click", () => {
    if (personaOpen) options.onClosePersona?.();
    else apply("back");
  });
  window.addEventListener("keydown", onKey);
  window.addEventListener("keydown", wake, true);
  window.addEventListener("pointerdown", wake, true);
  window.addEventListener("resize", scheduleMeasure);
  const resizes = new ResizeObserver(scheduleMeasure);
  for (const region of [element, ...regions]) resizes.observe(region);

  shownBalance = shop.balance;
  showBalance();
  render();
  void loadShop();
  return {
    element,
    receive(state) {
      accept(state);
      showBalance();
      render();
    },
    setPerks(perks) {
      if (perks.wheelFree !== undefined) wheelFree = perks.wheelFree;
      if (perks.coinBoostShifts !== undefined) coinBoostShifts = perks.coinBoostShifts;
      if (perks.challengeReady !== undefined) challengeReady = perks.challengeReady;
      if (perks.streakClaimable !== undefined) streakClaimable = perks.streakClaimable;
      if (perks.passClaimable !== undefined) passClaimable = perks.passClaimable;
      renderPerks();
    },
    focus() {
      navigationOwner(menuView(context(), menu)).focus();
      scheduleMeasure();
    },
    home() {
      menu = { ...menu, level: "home", entry: "drive" };
      render();
    },
    setPersonaDock(element) {
      if (personaDockEl === element) return;
      const previous = personaDockEl;
      personaDockEl = element;
      const index = previous ? regions.indexOf(previous) : -1;
      if (index >= 0) regions[index] = element;
      else regions.push(element);
      if (previous?.isConnected) previous.replaceWith(element);
      if (previous) resizes.unobserve(previous);
      resizes.observe(element);
      scheduleMeasure();
    },
    setPersonaOpen(open) {
      personaOpen = open;
      if (open) element.dataset.persona = "open";
      else delete element.dataset.persona;
      const view = menuView(context(), menu);
      renderSubtabs(view);
      renderHints(view);
      measure();
      scheduleMeasure();
      if (!open) {
        (menu.level === "cabs" || menu.level === "rail" || menu.level === "strip"
          ? (subtabButtons.get("persona") ?? navigationOwner(view))
          : navigationOwner(view)
        ).focus();
      }
    },
    starting(on) {
      launching = on;
      render();
    },
    dispose() {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", wake, true);
      window.removeEventListener("pointerdown", wake, true);
      window.removeEventListener("resize", scheduleMeasure);
      resizes.disconnect();
      cancelAnimationFrame(balanceFrame);
      cancelAnimationFrame(measureFrame);
      clearStamp();
      audio?.dispose();
      audio = undefined;
    },
  };
}
