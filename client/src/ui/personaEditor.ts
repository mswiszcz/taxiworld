import {
  CLOTH_COLORS,
  EYE_COLORS,
  FACE_FEATURES,
  FACE_PRESETS,
  HAIR_COLORS,
  PERSONA_BODIES,
  PERSONA_PIECES,
  REQUIRED_SLOTS,
  SKIN_TONES,
  randomPersona,
  type Persona,
  type PersonaBody,
  type PersonaPieceId,
  type PersonaSlot,
} from "@taxiworld/shared";
import {
  EDITOR_TABS,
  TAB_LABELS,
  TAB_SLOTS,
  lockedPieces,
  setBody,
  setColor,
  setTrait,
  slotItems,
  takeOff,
  wear,
  type EditorItem,
  type EditorTab,
} from "../game/personaEditor.ts";
import { el, setText } from "./dom.ts";
import "./personaEditor.css";

export interface PersonaPreview {
  canvas: HTMLCanvasElement;
  show(persona: Persona): void;
  dispose(): void;
}

export interface PersonaEditorOptions {
  owned(): ReadonlySet<string>;
  balance(): number | undefined;
  guest: boolean;
  /** Builds the preview when the dialog opens; it is disposed when the dialog closes. */
  preview(): PersonaPreview;
  buy(piece: PersonaPieceId): Promise<void>;
  register(): void;
  done(persona: Persona): void;
}

export interface PersonaEditor {
  dialog: HTMLDialogElement;
  open(persona: Persona): void;
}

type Attributes = Record<string, string | boolean | undefined>;
type Content = Node | string | undefined;

const BODY_LABELS: Record<PersonaBody, string> = { male: "Body A", female: "Body B" };
const FACE_PRESET_NAMES: Record<(typeof FACE_FEATURES)[number], readonly string[]> = FACE_PRESETS;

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
  let busy: PersonaPieceId | undefined;
  let error = "";
  let preview: PersonaPreview | undefined;

  const balanceLine = el("span", { class: "persona-balance" });
  const lockedBox = el("div", { class: "persona-locked" });
  const alertLine = el("p", { class: "persona-alert", role: "alert" });
  const stage = el("div", { class: "persona-stage" });
  const panel = el("div", { class: "persona-panel", role: "tabpanel", tabindex: 0 });

  function update(next: Persona): void {
    draft = next;
    preview?.show(draft);
    render();
  }

  function select(next: EditorTab): void {
    tab = next;
    render();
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
      select(EDITOR_TABS[(index + step + EDITOR_TABS.length) % EDITOR_TABS.length]!);
    });
  });
  const tabList = el(
    "div",
    { class: "persona-tabs", role: "tablist", "aria-label": "Persona parts" },
    ...tabs,
  );

  function pieceButton(item: EditorItem): HTMLButtonElement {
    const badge = item.owned
      ? undefined
      : el("span", { class: "persona-price" }, `🔒 ${item.price}`);
    return button(
      { class: "persona-piece", "data-key": `piece:${item.id}`, "aria-pressed": String(item.worn) },
      () => update(wear(draft, item.id)),
      item.name,
      badge,
    );
  }

  function pieceRow(slot: PersonaSlot): HTMLElement {
    const none = REQUIRED_SLOTS.includes(slot)
      ? []
      : [
          button(
            {
              class: "persona-piece",
              "data-key": `none:${slot}`,
              "aria-pressed": String(!draft.wear[slot]),
            },
            () => update(takeOff(draft, slot)),
            "None",
          ),
        ];
    const items = slotItems(draft, slot, options.owned()).map(pieceButton);
    return el("div", { class: "persona-pieces" }, ...none, ...items);
  }

  function slotGroup(slot: PersonaSlot): HTMLElement {
    const worn = draft.wear[slot];
    let colours: HTMLElement | undefined;
    if (slot === "hair") {
      colours = swatches(HAIR_COLORS, draft.hairColor, "trait:hairColor", (index) =>
        update(setTrait(draft, "hairColor", index)),
      );
    } else if (worn) {
      colours = swatches(CLOTH_COLORS, worn.color, `colour:${slot}`, (index) =>
        update(setColor(draft, slot, index)),
      );
    }
    return group(capitalise(slot), pieceRow(slot), colours);
  }

  function bodyContent(): HTMLElement[] {
    const choices = PERSONA_BODIES.map((body) =>
      button(
        { "data-key": `body:${body}`, "aria-pressed": String(draft.body === body) },
        () => update(setBody(draft, body)),
        BODY_LABELS[body],
      ),
    );
    return [
      group("Body", el("div", { class: "persona-pieces" }, ...choices)),
      group(
        "Skin tone",
        swatches(SKIN_TONES, draft.skin, "trait:skin", (index) =>
          update(setTrait(draft, "skin", index)),
        ),
      ),
    ];
  }

  function faceContent(): HTMLElement[] {
    const features = FACE_FEATURES.map((feature) =>
      group(
        capitalise(feature),
        el(
          "div",
          { class: "persona-pieces" },
          ...FACE_PRESET_NAMES[feature].map((preset, index) =>
            button(
              {
                "data-key": `trait:${feature}:${index}`,
                "aria-pressed": String(draft[feature] === index),
              },
              () => update(setTrait(draft, feature, index)),
              capitalise(preset),
            ),
          ),
        ),
      ),
    );
    return [
      ...features,
      group(
        "Eye colour",
        swatches(EYE_COLORS, draft.eyeColor, "trait:eyeColor", (index) =>
          update(setTrait(draft, "eyeColor", index)),
        ),
      ),
    ];
  }

  function tabContent(): HTMLElement[] {
    if (tab === "body") return bodyContent();
    if (tab === "face") return faceContent();
    return TAB_SLOTS[tab].map(slotGroup);
  }

  async function buy(piece: PersonaPieceId): Promise<void> {
    if (busy !== undefined) return;
    busy = piece;
    error = "";
    render();
    try {
      await options.buy(piece);
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    busy = undefined;
    render();
  }

  function buyButton(id: PersonaPieceId): HTMLButtonElement {
    const { name, price } = PERSONA_PIECES[id];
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

  function lockedContent(locked: PersonaPieceId[]): Node[] {
    if (locked.length === 0) return [];
    const names = locked.map((id) => PERSONA_PIECES[id].name).join(", ");
    return [
      el("p", { class: "persona-locked-line" }, `Locked: ${names}.`),
      el("div", { class: "persona-buy-row" }, ...locked.map(buyButton)),
    ];
  }

  const randomise = button({}, () => update(randomPersona(Math.random)), "Randomise");
  const registerCta = el(
    "div",
    {},
    el(
      "p",
      { class: "persona-locked-line" },
      "Register to keep your cabs on any device and join the leaderboard.",
    ),
    button({ class: "persona-buy", "data-key": "register" }, () => options.register(), "Register"),
  );
  const done = button(
    { class: "persona-done" },
    () => {
      options.done(draft);
      dialog.close("done");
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
    const locked = lockedPieces(draft, options.owned());
    done.disabled = locked.length > 0;
    lockedBox.replaceChildren(...lockedContent(locked));
    setText(alertLine, error);
  }

  function focusedKey(): string | undefined {
    const active = document.activeElement;
    return active instanceof HTMLElement && dialog.contains(active)
      ? active.dataset.key
      : undefined;
  }

  function restoreFocus(key: string | undefined): void {
    if (key === undefined) return;
    const target = Array.from(dialog.querySelectorAll<HTMLElement>("[data-key]")).find(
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

  const dialog = el(
    "dialog",
    { class: "persona-dialog", "aria-labelledby": "persona-title" },
    el(
      "header",
      { class: "persona-header" },
      el("h2", { id: "persona-title", class: "persona-title" }, "Persona"),
      balanceLine,
      button({ class: "persona-close", "aria-label": "Close" }, () => dialog.close(), "×"),
    ),
    el(
      "div",
      { class: "persona-layout" },
      stage,
      el("div", { class: "persona-controls" }, tabList, panel),
    ),
    el(
      "footer",
      { class: "persona-footer" },
      lockedBox,
      alertLine,
      randomise,
      done,
      ...(options.guest ? [registerCta] : []),
    ),
  );

  function mountPreview(): void {
    try {
      preview = options.preview();
      stage.replaceChildren(preview.canvas);
      preview.show(draft);
    } catch (failure) {
      console.error("WebGL preview unavailable", failure);
      stage.replaceChildren(el("p", { class: "muted" }, "3D preview needs WebGL."));
    }
  }

  dialog.addEventListener("close", () => {
    preview?.dispose();
    preview = undefined;
    stage.replaceChildren();
  });

  function open(persona: Persona): void {
    draft = persona;
    error = "";
    dialog.returnValue = "";
    mountPreview();
    render();
    dialog.showModal();
    tabs[EDITOR_TABS.indexOf(tab)]!.focus();
  }

  return { dialog, open };
}
