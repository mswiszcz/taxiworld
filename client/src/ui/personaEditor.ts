import {
  PERSONA_BODIES,
  PERSONA_ITEMS,
  REQUIRED_SLOTS,
  SKIN_TONES,
  randomPersona,
  type Persona,
  type PersonaBody,
  type PersonaItemId,
  type PersonaSlot,
} from "@taxiworld/shared";
import type { PersonaFocus } from "../game/garageFocus.ts";
import {
  EDITOR_TABS,
  TAB_LABELS,
  colourPalette,
  colourTrait,
  lockedItems,
  setBody,
  setTrait,
  slotFocus,
  slotItems,
  tabFocus,
  tabSlots,
  takeOff,
  wear,
  type EditorItem,
  type EditorTab,
} from "../game/personaEditor.ts";
import { el, setText } from "./dom.ts";
import "./personaEditor.css";

export interface PersonaEditorOptions {
  owned(): ReadonlySet<string>;
  balance(): number | undefined;
  guest: boolean;
  buy(item: PersonaItemId): Promise<void>;
  register?: () => void;
  done(persona: Persona): void;
  onOpen(focus: PersonaFocus): void;
  onPreview(persona: Persona): void;
  onFocus(focus: PersonaFocus): void;
  onClose(): void;
}

export interface PersonaEditor {
  element: HTMLElement;
  open(persona: Persona): void;
  close(): void;
  refresh(): void;
  isOpen(): boolean;
}

type Attributes = Record<string, string | boolean | undefined>;
type Content = Node | string | undefined;

const BODY_LABELS: Record<PersonaBody, string> = { male: "Body A", female: "Body B" };

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function button(
  attributes: Attributes,
  onClick: () => void,
  ...content: Content[]
): HTMLButtonElement {
  const classes = ["persona-button", attributes.class].filter(Boolean).join(" ");
  const node = el("button", { type: "button", ...attributes, class: classes }, ...content);
  node.addEventListener("click", onClick);
  return node;
}

function group(title: string, ...children: (Node | undefined)[]): HTMLElement {
  return el(
    "section",
    { class: "persona-group" },
    el("h3", { class: "persona-group-title" }, title),
    ...children,
  );
}

function swatches(
  palette: readonly string[],
  selected: number,
  key: string,
  pick: (index: number) => void,
): HTMLElement {
  return el(
    "div",
    { class: "persona-swatches" },
    ...palette.map((colour, index) => {
      const node = button(
        {
          class: "persona-swatch",
          "data-key": `${key}:${index}`,
          "aria-label": `Colour ${index + 1}`,
          "aria-pressed": String(index === selected),
        },
        () => pick(index),
      );
      node.style.background = colour;
      return node;
    }),
  );
}

export function personaEditor(options: PersonaEditorOptions): PersonaEditor {
  let draft: Persona;
  let tab: EditorTab = "body";
  let busy: PersonaItemId | undefined;
  let error = "";

  const balanceLine = el("span", { class: "persona-balance" });
  const lockedBox = el("div", { class: "persona-locked" });
  const alertLine = el("p", { class: "persona-alert", role: "alert" });
  const panel = el("div", { class: "persona-panel", role: "tabpanel", tabindex: 0 });

  function update(next: Persona, focus: PersonaFocus): void {
    draft = next;
    options.onPreview(draft);
    options.onFocus(focus);
    render();
  }

  function select(next: EditorTab): void {
    tab = next;
    render();
    options.onFocus(tabFocus(next));
    tabs[EDITOR_TABS.indexOf(next)]!.focus();
  }

  const tabs = EDITOR_TABS.map((name) =>
    button(
      { id: `persona-tab-${name}`, role: "tab", class: "persona-tab" },
      () => select(name),
      TAB_LABELS[name],
    ),
  );
  tabs.forEach((node, index) => {
    node.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      select(EDITOR_TABS[(index + step + EDITOR_TABS.length) % EDITOR_TABS.length]!);
    });
  });
  const tabList = el(
    "div",
    { class: "persona-tabs", role: "tablist", "aria-label": "Persona parts" },
    ...tabs,
  );

  function itemButton(slot: PersonaSlot, item: EditorItem): HTMLButtonElement {
    const badge = item.owned
      ? undefined
      : el("span", { class: "persona-price" }, `🔒 ${item.price}`);
    return button(
      { class: "persona-piece", "data-key": `item:${item.id}`, "aria-pressed": String(item.worn) },
      () => update(wear(draft, item.id), slotFocus(slot)),
      item.name,
      badge,
    );
  }

  function itemRow(slot: PersonaSlot): HTMLElement {
    const none = REQUIRED_SLOTS.includes(slot)
      ? []
      : [
          button(
            {
              class: "persona-piece",
              "data-key": `none:${slot}`,
              "aria-pressed": String(!draft.wear[slot]),
            },
            () => update(takeOff(draft, slot), slotFocus(slot)),
            "None",
          ),
        ];
    const items = slotItems(draft, slot, options.owned()).map((item) => itemButton(slot, item));
    return el("div", { class: "persona-pieces" }, ...none, ...items);
  }

  function slotGroup(slot: PersonaSlot): HTMLElement {
    const trait = colourTrait(draft, slot);
    const colours = trait
      ? swatches(colourPalette(slot), draft[trait], `trait:${trait}`, (index) =>
          update(setTrait(draft, trait, index), slotFocus(slot)),
        )
      : undefined;
    return group(capitalise(slot), itemRow(slot), colours);
  }

  function bodyContent(): HTMLElement[] {
    const choices = PERSONA_BODIES.map((body) =>
      button(
        { "data-key": `body:${body}`, "aria-pressed": String(draft.body === body) },
        () => update(setBody(draft, body), "persona"),
        BODY_LABELS[body],
      ),
    );
    return [
      group("Body", el("div", { class: "persona-pieces" }, ...choices)),
      group(
        "Skin tone",
        swatches(SKIN_TONES, draft.skin, "trait:skin", (index) =>
          update(setTrait(draft, "skin", index), "persona"),
        ),
      ),
    ];
  }

  function tabContent(): HTMLElement[] {
    if (tab === "body") return bodyContent();
    return tabSlots(tab, draft.body).map(slotGroup);
  }

  async function buy(item: PersonaItemId): Promise<void> {
    if (busy !== undefined) return;
    busy = item;
    error = "";
    render();
    try {
      await options.buy(item);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    busy = undefined;
    render();
  }

  function buyButton(id: PersonaItemId): HTMLButtonElement {
    const { name, price } = PERSONA_ITEMS[id];
    const coins = options.balance();
    const short = typeof coins === "number" && coins < price;
    return button(
      {
        class: "persona-buy",
        "data-key": `buy:${id}`,
        disabled: busy !== undefined || short,
        title: short ? "Not enough cabcoins" : undefined,
      },
      () => void buy(id),
      `Buy ${name} · ${price}`,
    );
  }

  function lockedContent(locked: PersonaItemId[]): Node[] {
    if (locked.length === 0) return [];
    const names = locked.map((id) => PERSONA_ITEMS[id].name).join(", ");
    return [
      el("p", { class: "persona-locked-line" }, `Locked: ${names}.`),
      el("div", { class: "persona-buy-row" }, ...locked.map(buyButton)),
    ];
  }

  const randomise = button(
    { class: "persona-randomise" },
    () => update(randomPersona(Math.random), "persona"),
    "Randomise",
  );
  const registerCta =
    options.guest && options.register
      ? el(
          "div",
          {},
          el(
            "p",
            { class: "persona-locked-line" },
            "Register to keep your cabs on any device and join the leaderboard.",
          ),
          button(
            { class: "persona-buy", "data-key": "register" },
            () => options.register?.(),
            "Register",
          ),
        )
      : null;
  const done = button(
    { class: "persona-done" },
    () => {
      options.done(draft);
      close();
    },
    "Done",
  );

  function renderBalance(): void {
    const amount = options.balance();
    setText(balanceLine, amount === undefined ? "…" : `${amount} cabcoins`);
  }

  function renderTabs(): void {
    EDITOR_TABS.forEach((name, index) => {
      const selected = name === tab;
      tabs[index]!.setAttribute("aria-selected", String(selected));
      tabs[index]!.tabIndex = selected ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", `persona-tab-${tab}`);
  }

  function renderFooter(): void {
    const locked = lockedItems(draft, options.owned());
    done.disabled = locked.length > 0;
    lockedBox.replaceChildren(...lockedContent(locked));
    setText(alertLine, error);
  }

  function focusedKey(): string | undefined {
    const active = document.activeElement;
    return active instanceof HTMLElement && element.contains(active)
      ? active.dataset.key
      : undefined;
  }

  function restoreFocus(key: string | undefined): void {
    if (key === undefined) return;
    const target = Array.from(element.querySelectorAll<HTMLElement>("[data-key]")).find(
      (node) => node.dataset.key === key,
    );
    if (target && !(target as HTMLButtonElement).disabled) target.focus();
  }

  function render(): void {
    const key = focusedKey();
    renderBalance();
    renderTabs();
    panel.replaceChildren(...tabContent());
    renderFooter();
    restoreFocus(key);
  }

  function close(): void {
    if (element.hidden) return;
    element.hidden = true;
    options.onClose();
  }

  const element = el(
    "aside",
    { class: "persona-dock", hidden: true, "aria-labelledby": "persona-title" },
    el(
      "header",
      { class: "persona-header" },
      el("h2", { id: "persona-title", class: "persona-title" }, "Persona"),
      balanceLine,
      randomise,
      button({ class: "persona-close", "aria-label": "Close" }, close, "×"),
    ),
    el("div", { class: "persona-controls" }, tabList, panel),
    el(
      "footer",
      { class: "persona-footer" },
      lockedBox,
      alertLine,
      done,
      ...(registerCta ? [registerCta] : []),
    ),
  );

  function open(persona: Persona): void {
    draft = persona;
    tab = "body";
    error = "";
    element.hidden = false;
    render();
    options.onOpen(tabFocus(tab));
    tabs[EDITOR_TABS.indexOf(tab)]!.focus();
  }

  function refresh(): void {
    if (!element.hidden) render();
  }

  return { element, open, close, refresh, isOpen: () => !element.hidden };
}
