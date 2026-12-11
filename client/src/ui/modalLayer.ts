import type { GarageTier } from "@taxiworld/shared";
import type { AudioSettingsControl } from "../audio/audioEngine.ts";
import { CAMERA_VIEWS, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import { COLORBLIND_NOTE } from "../game/colorblind.ts";
import {
  arrowHold,
  controlRows,
  menuSettings,
  PARTY_GPS_NOTE,
  type MenuContext,
  type MenuSetting,
  type MenuSettings,
} from "../game/menuContext.ts";
import { MENU_TAB_LABELS, MENU_TABS, tabForKey, type MenuTab } from "../game/menuTabs.ts";
import type { TouchLayout } from "../input/touchPad.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { createAudioSettings } from "./audioSettings.ts";
import { el } from "./dom.ts";
import { howToPlay } from "./howToPlay.ts";

export interface PauseMenu {
  resume: () => void;
  exit: () => void;
  extraButtons?: HTMLElement[];
  settings: () => MenuSettings;
  setView: (view: CameraView) => void;
  setGps?: (on: boolean) => void;
  setGuideArrow?: (shown: boolean) => void;
  setColorblind?: (on: boolean) => void;
  audio: AudioSettingsControl;
  setTouchLayout?: (layout: TouchLayout) => void;
  tier?: GarageTier;
}

type ScrollCue = "above" | "below" | "both" | undefined;

const CUE_SLACK = 2;

export function scrollCue(top: number, height: number, visible: number): ScrollCue {
  const above = top > CUE_SLACK;
  const below = top + visible < height - CUE_SLACK;
  if (above && below) return "both";
  if (above) return "above";
  return below ? "below" : undefined;
}

function showCue(panel: HTMLElement): void {
  const cue = scrollCue(panel.scrollTop, panel.scrollHeight, panel.clientHeight);
  if (cue) panel.dataset.more = cue;
  else delete panel.dataset.more;
}

export class ModalLayer {
  readonly root = el("div", { class: "hud-modal", hidden: true });
  private closeView: (() => void) | undefined;
  private syncSettings: ((settings: MenuSettings) => void) | undefined;
  private tab: MenuTab = "howTo";

  constructor(
    private readonly context: MenuContext,
    private readonly attribution: string,
  ) {}

  get open(): boolean {
    return !this.root.hidden;
  }

  get isPodium(): boolean {
    return this.open && this.root.classList.contains("is-podium");
  }

  showMenu(menu: PauseMenu): void {
    const resume = el("button", { type: "button", class: "btn btn-primary" }, "Resume");
    const exit = el("button", { type: "button", class: "btn" }, this.context.exit);
    resume.addEventListener("click", menu.resume);
    exit.addEventListener("click", menu.exit);
    const settings = settingsForm(menu, menuSettings(this.context, isTouchMode()));
    const content: Record<MenuTab, HTMLElement> = {
      howTo: howToPlay(menu.tier),
      controls: controlsTable(controlRows(this.context, isTouchMode())),
      settings: settings.form,
    };
    const tabs = MENU_TABS.map((tab) =>
      el(
        "button",
        {
          type: "button",
          role: "tab",
          class: "tab",
          id: `menu-tab-${tab}`,
          "aria-controls": `menu-panel-${tab}`,
        },
        MENU_TAB_LABELS[tab],
      ),
    );
    const panels = MENU_TABS.map((tab) =>
      el(
        "div",
        {
          class: "menu-panel",
          role: "tabpanel",
          id: `menu-panel-${tab}`,
          "aria-labelledby": `menu-tab-${tab}`,
          tabindex: 0,
        },
        content[tab],
      ),
    );
    const select = (tab: MenuTab) => {
      this.tab = tab;
      MENU_TABS.forEach((candidate, index) => {
        const selected = candidate === tab;
        tabs[index]!.setAttribute("aria-selected", String(selected));
        tabs[index]!.tabIndex = selected ? 0 : -1;
        panels[index]!.hidden = !selected;
      });
      showCue(panels[MENU_TABS.indexOf(tab)]!);
    };
    const resized =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver((entries) => {
            for (const { target } of entries) {
              const panel = target.closest<HTMLElement>(".menu-panel");
              if (panel) showCue(panel);
            }
          });
    for (const panel of panels) {
      panel.addEventListener("scroll", () => showCue(panel));
      resized?.observe(panel);
      if (panel.firstElementChild) resized?.observe(panel.firstElementChild);
    }
    tabs.forEach((button, index) => {
      button.addEventListener("click", () => select(MENU_TABS[index]!));
      button.addEventListener("keydown", (event) => {
        const next = tabForKey(this.tab, event.key);
        if (!next) return;
        event.preventDefault();
        select(next);
        tabs[MENU_TABS.indexOf(next)]!.focus();
      });
    });
    select(this.tab);
    this.show(
      el(
        "div",
        {
          class: "panel modal-card menu-card",
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": "menu-title",
        },
        el("h2", { id: "menu-title", class: "ink" }, "Paused"),
        el("p", { class: "muted" }, this.context.note),
        el("div", { class: "tabs menu-tabs", role: "tablist", "aria-label": "Menu" }, ...tabs),
        ...panels,
        el("div", { class: "menu-actions" }, resume, ...(menu.extraButtons ?? []), exit),
        el("p", { class: "credits" }, this.attribution),
      ),
      resume,
      () => {
        resized?.disconnect();
        settings.dispose();
      },
    );
    this.syncSettings = settings.sync;
  }

  syncMenu(settings: MenuSettings): void {
    this.syncSettings?.(settings);
  }

  show(
    card: HTMLElement,
    focus: HTMLElement,
    dispose?: () => void,
    options?: { podium?: boolean; results?: boolean },
  ): void {
    this.closeView?.();
    this.closeView = dispose;
    this.syncSettings = undefined;
    this.root.classList.toggle("is-podium", Boolean(options?.podium));
    this.root.classList.toggle("is-results", Boolean(options?.results));
    this.root.replaceChildren(card);
    this.root.hidden = false;
    focus.focus();
  }

  close(): void {
    this.closeView?.();
    this.closeView = undefined;
    this.syncSettings = undefined;
    this.root.classList.remove("is-podium");
    this.root.classList.remove("is-results");
    this.root.hidden = true;
    this.root.replaceChildren();
  }
}

function controlsTable(rows: readonly [string, string][]): HTMLElement {
  return el(
    "table",
    { class: "controls" },
    el("caption", {}, "Controls"),
    el(
      "tbody",
      {},
      ...rows.map(([action, keys]) =>
        el("tr", {}, el("th", { scope: "row" }, action), el("td", {}, keys)),
      ),
    ),
  );
}

interface Choice<T extends string> {
  value: T;
  label: string;
}

interface ChoiceGroup<T extends string> {
  group: HTMLElement;
  check: (value: T) => void;
  hold: (note: string | undefined) => void;
}

const ON_OFF: Choice<"on" | "off">[] = [
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

function choiceGroup<T extends string>(
  name: string,
  legend: string,
  choices: readonly Choice<T>[],
  onChoose: (value: T) => void,
  hint?: string,
): ChoiceGroup<T> {
  const inputs = choices.map((choice) => {
    const input = el("input", { type: "radio", name, value: choice.value });
    input.addEventListener("change", () => onChoose(choice.value));
    return input;
  });
  const options = el(
    "div",
    { class: "menu-choice-options" },
    ...choices.map((choice, index) =>
      el("label", { class: "menu-option" }, inputs[index]!, el("span", {}, choice.label)),
    ),
  );
  if (hint) {
    options.append(el("p", { id: `${name}-hint`, class: "menu-choice-note" }, hint));
  }
  const group = el(
    "fieldset",
    { class: "menu-choice", ...(hint ? { "aria-describedby": `${name}-hint` } : {}) },
    el("legend", { class: "menu-choice-legend" }, legend),
    options,
  );
  const check = (value: T) => {
    choices.forEach((choice, index) => (inputs[index]!.checked = choice.value === value));
  };
  let note: HTMLElement | undefined;
  const attachNote = (): HTMLElement => {
    const created = el("p", { id: `${name}-note`, class: "menu-choice-note", hidden: true });
    options.append(created);
    group.setAttribute("aria-describedby", created.id);
    return created;
  };
  const hold = (text: string | undefined) => {
    group.disabled = text !== undefined;
    if (text === undefined && !note) return;
    note ??= attachNote();
    note.textContent = text ?? "";
    note.hidden = text === undefined;
  };
  return { group, check, hold };
}

function settingChoice(
  setting: MenuSetting,
  menu: PauseMenu,
): { group: HTMLElement; sync: (settings: MenuSettings) => void; dispose?: () => void } {
  const onOff = (on: boolean) => (on ? "on" : "off");
  switch (setting) {
    case "view": {
      const view = choiceGroup(
        "menu-view",
        "Camera view",
        CAMERA_VIEWS.map((value) => ({ value, label: VIEW_LABELS[value] })),
        menu.setView,
      );
      return { group: view.group, sync: (settings) => view.check(settings.view) };
    }
    case "gps": {
      const gps = choiceGroup("menu-gps", "GPS", ON_OFF, (value) => menu.setGps?.(value === "on"));
      return {
        group: gps.group,
        sync: (settings) => {
          gps.check(onOff(settings.gps ?? true));
          gps.hold(settings.partyGpsOff ? PARTY_GPS_NOTE : undefined);
        },
      };
    }
    case "guideArrow": {
      const arrow = choiceGroup("menu-arrow", "Guide arrow", ON_OFF, (value) =>
        menu.setGuideArrow?.(value === "on"),
      );
      return {
        group: arrow.group,
        sync: (settings) => {
          arrow.check(onOff(settings.guideArrow ?? false));
          arrow.hold(arrowHold(settings));
        },
      };
    }
    case "colorblind": {
      const colorblind = choiceGroup(
        "menu-colorblind",
        "Colorblind mode",
        ON_OFF,
        (value) => menu.setColorblind?.(value === "on"),
        COLORBLIND_NOTE,
      );
      return {
        group: colorblind.group,
        sync: (settings) => colorblind.check(onOff(settings.colorblind ?? false)),
      };
    }
    case "touchLayout": {
      const layout = choiceGroup(
        "menu-touch-layout",
        "Touch controls",
        [
          { value: "arcade", label: "Arcade" },
          { value: "stick", label: "Floating stick" },
        ],
        (value) => menu.setTouchLayout?.(value),
      );
      return {
        group: layout.group,
        sync: (settings) => layout.check(settings.touchLayout ?? "arcade"),
      };
    }
    case "sound": {
      const audio = createAudioSettings(menu.audio);
      const group = el(
        "fieldset",
        { class: "menu-choice menu-choice-audio" },
        el("legend", { class: "menu-choice-legend" }, "Audio"),
        audio.element,
      );
      return { group, sync: () => {}, dispose: () => audio.dispose() };
    }
  }
}

function settingsForm(
  menu: PauseMenu,
  offered: readonly MenuSetting[],
): { form: HTMLElement; sync: (settings: MenuSettings) => void; dispose: () => void } {
  const choices = offered.map((setting) => settingChoice(setting, menu));
  const sync = (settings: MenuSettings) => {
    for (const choice of choices) choice.sync(settings);
  };
  sync(menu.settings());
  return {
    form: el("div", { class: "menu-settings" }, ...choices.map((choice) => choice.group)),
    sync,
    dispose() {
      for (const choice of choices) choice.dispose?.();
    },
  };
}
