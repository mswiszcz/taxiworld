import {
  CARS,
  COSMETIC_IDS,
  COSMETICS,
  TUNING_PART_IDS,
  TUNING_PARTS,
  TUNING_SLOTS,
  fitsCar,
  isPartSlot,
  type CabBody,
  type CarId,
  type CarSpec,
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
  type TuningPartId,
  type TuningSlot,
} from "@taxiworld/shared";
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
import {
  challengeRow,
  endsIn,
  formatCoins,
  itemView,
  partDeltas,
  passportView,
  shopCosmetics,
  STAMP_STATE_TEXT,
  STYLE_TABS,
  styleLock,
  tryOn,
  type ItemView,
  type PassportTile,
  type StampState,
  type StyleTab,
} from "../game/garage.ts";
import { platform } from "../platform/index.ts";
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
  preview: HTMLElement | undefined;
}

export interface Garage {
  entry: HTMLButtonElement;
  dialog: HTMLDialogElement;
  /** Takes a shop state answered elsewhere (a persona item bought in the editor). */
  receive(state: ShopState): void;
}

const TABS = ["tuning", "paint", "decals", "bodyKit", "extras", "challenges", "passport"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  tuning: "Tuning",
  paint: "Paint",
  decals: "Decals",
  bodyKit: "Body kit",
  extras: "Extras",
  challenges: "Challenges",
  passport: "Passport",
};

const STAMP_MARKS: Record<StampState, string> = { empty: "○", stamped: "●", gold: "★" };

const STYLE_NOTES: Record<StyleTab, string> = {
  paint: "Paint, finish and tints show on every car you drive.",
  decals: "Decals layer in order: chequer band, then stripes, then a graphic.",
  bodyKit: "Body-kit parts are fitted per car and change looks only, never handling.",
  extras: "Roof sign, trail, horn and your plate show on every car, the London cab too.",
};

function isStyleTab(tab: Tab): tab is StyleTab {
  return tab in STYLE_TABS;
}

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

const KIND_GLYPHS: Partial<Record<CosmeticKind, string>> = {
  horn: "♪",
  finish: "◐",
  decalBand: "▦",
};

const ACTION_VERBS: Partial<Record<ItemView["action"], string>> = {
  buy: "Buy",
  short: "Buy",
  equip: "Equip",
  unequip: "Unequip",
};

const EMPTY_SHOP: ShopState = {
  balance: 0,
  owned: [],
  tuning: {
    cabbie: {},
    roadster: {},
    hatch: {},
    float: {},
    tuktuk: {},
    icecream: {},
    ebike: {},
    cabrio: {},
    limo: {},
    pickup: {},
  },
  cosmetics: {},
  parts: {
    cabbie: {},
    roadster: {},
    hatch: {},
    float: {},
    tuktuk: {},
    icecream: {},
    ebike: {},
    cabrio: {},
    limo: {},
    pickup: {},
  },
  plate: null,
  persona: null,
};

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
}

export function garage({
  session,
  city,
  car,
  body,
  register,
  onShopState,
  onTryOn,
  preview,
}: GarageOptions): Garage {
  let token = session?.token;
  const guest = !session || session.user.guest;
  let shop: ShopState = EMPTY_SHOP;
  let loaded = false;
  let busy = false;
  let tab: Tab = "tuning";
  let challenges: Promise<ChallengesResponse> | undefined;
  let passport: Promise<PassportResponse> | undefined;

  const entryBalance = el("span", { class: "garage-entry-balance" }, "…");
  const entry = el(
    "button",
    { type: "button", class: "btn garage-entry", "aria-haspopup": "dialog" },
    el("span", { class: "garage-entry-label" }, "Garage"),
    entryBalance,
  );
  const balance = el("p", { class: "garage-balance ink" });
  const status = el("p", { class: "garage-status", role: "status", "aria-live": "polite" });
  const panel = el("div", { class: "garage-panel", role: "tabpanel", tabindex: 0 });
  const stage = el("div", { class: "garage-stage", "aria-label": "Live preview" });
  const previewHome = preview?.parentElement;
  const close = el("button", { type: "button", class: "btn garage-close" }, "Close");
  const cta = guest && register ? registerCta(register) : null;

  const tabs = TABS.map((id) =>
    el(
      "button",
      {
        type: "button",
        role: "tab",
        class: "tab garage-tab",
        id: `garage-tab-${id}`,
        "aria-controls": "garage-panel",
      },
      TAB_LABELS[id],
    ),
  );
  panel.id = "garage-panel";

  const dialog = el(
    "dialog",
    { class: "panel garage-dialog", "aria-labelledby": "garage-title" },
    el(
      "header",
      { class: "garage-top" },
      el("h2", { id: "garage-title", class: "ink" }, "Garage"),
      balance,
      close,
    ),
    cta,
    el("div", { class: "tabs garage-tabs", role: "tablist", "aria-label": "Garage" }, ...tabs),
    status,
    el("div", { class: "garage-body" }, stage, panel),
  );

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

  function showBalance(): void {
    const text = loaded || !token ? formatCoins(shop.balance) : "…";
    setText(entryBalance, text);
    setText(balance, text);
    entry.setAttribute("aria-label", `Garage, ${text}`);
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
    if (dialog.open && tab !== "challenges" && tab !== "passport") render();
  }

  async function run(focus: string, request: () => Promise<ShopState>, done: string) {
    if (busy) return;
    busy = true;
    dialog.setAttribute("aria-busy", "true");
    for (const button of panel.querySelectorAll<HTMLButtonElement>(".garage-action")) {
      button.disabled = true;
    }
    setText(status, "Working…");
    try {
      accept(await request());
      setText(status, done);
    } catch (error) {
      setText(status, errorMessage(error));
    } finally {
      busy = false;
      dialog.removeAttribute("aria-busy");
      showBalance();
      render();
      panel.querySelector<HTMLElement>(focus)?.focus();
    }
  }

  function act(item: ShopItemId, view: ItemView, name: string): void {
    if (!token) return;
    const auth = token;
    const target = car();
    const part = item in TUNING_PARTS ? TUNING_PARTS[item as TuningPartId] : undefined;
    const kind = part ? undefined : COSMETICS[item as CosmeticId].kind;
    const perCar = part || (kind && isPartSlot(kind));
    const focus = `[data-item="${item}"]`;
    if (view.action === "buy") {
      void run(focus, () => buyItem(auth, item), `Bought ${name}. Equip it to use it.`);
    } else if (view.action === "equip") {
      void run(
        focus,
        () => equipItem(auth, item, perCar ? target : undefined),
        `${name} equipped.`,
      );
    } else if (view.action === "unequip") {
      const request = part
        ? () => unequipTuning(auth, part.slot, target)
        : kind && isPartSlot(kind)
          ? () => unequipPart(auth, kind, target)
          : () => unequipCosmetic(auth, kind as StyleKind);
      void run(focus, request, `${name} taken off.`);
    }
  }

  function itemFooter(item: ShopItemId, name: string): HTMLElement {
    const view = itemView(shop, item, car());
    const verb = ACTION_VERBS[view.action];
    const button = verb
      ? el(
          "button",
          {
            type: "button",
            class: `btn garage-action${view.action === "buy" ? " btn-primary" : ""}`,
            "data-item": item,
            "aria-label": `${verb} ${name}`,
            disabled: busy || view.action === "short",
          },
          verb,
        )
      : null;
    button?.addEventListener("click", () => act(item, view, name));
    return el(
      "div",
      { class: "garage-item-foot" },
      el("span", { class: "garage-price" }, view.price),
      view.status
        ? el("span", { class: `garage-state garage-state-${view.action}` }, view.status)
        : null,
      button,
    );
  }

  function partCard(id: TuningPartId, stock: CarSpec): HTMLElement {
    const part = TUNING_PARTS[id];
    const equipped = shop.tuning[car()]?.[part.slot] === id;
    return el(
      "li",
      { class: `garage-item${equipped ? " is-equipped" : ""}` },
      el("h4", { class: "garage-item-name" }, part.name),
      el("p", { class: "garage-blurb" }, part.blurb),
      el(
        "ul",
        { class: "garage-deltas", "aria-label": "Stat changes" },
        ...partDeltas(stock, id).map((delta) =>
          el(
            "li",
            { class: delta.percent > 0 ? "delta-up" : "delta-down" },
            `${delta.label} ${delta.text}`,
          ),
        ),
      ),
      itemFooter(id, part.name),
    );
  }

  function cosmeticCard(id: CosmeticId): HTMLElement {
    const cosmetic = COSMETICS[id];
    const equipped = shopCosmetics(shop, car())[cosmetic.kind] === id;
    const color = /#[0-9a-f]{6}$/i.exec(cosmetic.value)?.[0];
    const swatch = color
      ? el("span", { class: "garage-swatch", style: `--swatch:${color}` })
      : el(
          "span",
          { class: "garage-swatch garage-swatch-horn" },
          KIND_GLYPHS[cosmetic.kind] ?? "✦",
        );
    swatch.setAttribute("aria-hidden", "true");
    const card = el(
      "li",
      {
        class: `garage-item garage-cosmetic${equipped ? " is-equipped" : ""}`,
        tabindex: 0,
        "aria-label": `${cosmetic.name}, ${KIND_LABELS[cosmetic.kind]}. Focus to preview.`,
      },
      swatch,
      el("h4", { class: "garage-item-name" }, cosmetic.name),
      itemFooter(id, cosmetic.name),
    );
    const show = () => onTryOn(tryOn(shop, car(), id));
    const hide = (event: Event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (!(next instanceof Node && card.contains(next))) onTryOn(undefined);
    };
    card.addEventListener("mouseenter", show);
    card.addEventListener("focusin", show);
    card.addEventListener("mouseleave", hide);
    card.addEventListener("focusout", hide);
    return card;
  }

  function plateForm(): HTMLElement {
    const input = el("input", {
      id: "garage-plate",
      name: "plate",
      maxlength: 8,
      value: shop.plate ?? "",
      autocomplete: "off",
      spellcheck: "false",
      "aria-describedby": "garage-plate-hint",
      disabled: !token,
    });
    const save = el(
      "button",
      { type: "submit", class: "btn garage-action", disabled: busy || !token },
      "Save plate",
    );
    const form = el(
      "form",
      { class: "garage-plate" },
      el("label", { for: "garage-plate" }, "Number plate"),
      el("div", { class: "garage-plate-row" }, input, save),
      el(
        "p",
        { class: "field-hint", id: "garage-plate-hint" },
        !token
          ? "Drive once to set your own plate."
          : "2–8 letters, digits, spaces or hyphens. Free. The current UK plate format is refused.",
      ),
    );
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!token) return;
      const auth = token;
      void run("#garage-plate", () => savePlate(auth, input.value), "Plate saved.");
    });
    return el("section", { class: "garage-group" }, form);
  }

  function group(title: string, cards: HTMLElement[]): HTMLElement {
    return el(
      "section",
      { class: "garage-group" },
      el("h3", {}, title),
      el("ul", { class: "garage-items" }, ...cards),
    );
  }

  function renderTuning(): HTMLElement[] {
    const spec = CARS[car()];
    return [
      el(
        "p",
        { class: "muted garage-note" },
        `Tuning the ${spec.name}. Parts fit every car and are equipped per car; pick another car on the main screen to tune it.`,
      ),
      ...TUNING_SLOTS.map((slot) =>
        group(
          SLOT_LABELS[slot],
          TUNING_PART_IDS.filter((id) => TUNING_PARTS[id].slot === slot).map((id) =>
            partCard(id, spec),
          ),
        ),
      ),
    ];
  }

  function renderStyle(style: StyleTab): HTMLElement[] {
    const lock = styleLock(style, car(), body());
    if (lock) return [el("p", { class: "garage-note garage-lock", role: "note" }, lock)];
    const kinds: readonly CosmeticKind[] = STYLE_TABS[style];
    return [
      el("p", { class: "muted garage-note" }, STYLE_NOTES[style]),
      ...kinds.flatMap((kind) => {
        const ids = COSMETIC_IDS.filter((id) => COSMETICS[id].kind === kind && fitsCar(id, car()));
        return ids.length > 0 ? [group(KIND_LABELS[kind], ids.map(cosmeticCard))] : [];
      }),
      ...(style === "extras" ? [plateForm()] : []),
    ];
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
        if (tab !== "passport" || pending !== passport) return;
        panel.replaceChildren(...renderPassportPage(response));
      })
      .catch((error: unknown) => {
        if (tab !== "passport" || pending !== passport) return;
        passport = undefined;
        panel.replaceChildren(el("p", { class: "muted" }, errorMessage(error)));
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
        if (tab !== "challenges" || pending !== challenges) return;
        panel.replaceChildren(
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
        if (tab !== "challenges" || pending !== challenges) return;
        challenges = undefined;
        panel.replaceChildren(el("p", { class: "muted" }, errorMessage(error)));
      });
    return [el("p", { class: "muted" }, "Loading challenges…")];
  }

  function render(): void {
    const content =
      tab === "tuning"
        ? renderTuning()
        : isStyleTab(tab)
          ? renderStyle(tab)
          : tab === "passport"
            ? renderPassport()
            : renderChallenges();
    panel.replaceChildren(...content);
  }

  function select(next: Tab): void {
    tab = next;
    tabs.forEach((button, index) => {
      const id = TABS[index]!;
      const selected = id === next;
      button.setAttribute("aria-selected", String(selected));
      button.classList.toggle("is-locked", isStyleTab(id) && !!styleLock(id, car(), body()));
      button.tabIndex = selected ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", `garage-tab-${next}`);
    render();
  }

  tabs.forEach((button, index) => {
    button.addEventListener("click", () => select(TABS[index]!));
    button.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step === 0) return;
      const next = (index + step + TABS.length) % TABS.length;
      select(TABS[next]!);
      tabs[next]!.focus();
    });
  });

  entry.addEventListener("click", () => {
    challenges = undefined;
    passport = undefined;
    setText(status, "");
    dialog.returnValue = "";
    if (preview) stage.append(preview);
    select(tab);
    dialog.showModal();
    tabs[TABS.indexOf(tab)]!.focus();
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    onTryOn(undefined);
    if (preview && previewHome) previewHome.append(preview);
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
      if (dialog.open && tab !== "challenges") render();
    },
  };
}
