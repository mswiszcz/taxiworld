import { CAMERA_VIEWS, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import {
  controlRows,
  menuSettings,
  type MenuContext,
  type MenuSetting,
} from "../game/menuContext.ts";
import { MENU_TAB_LABELS, MENU_TABS, tabForKey, type MenuTab } from "../game/menuTabs.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { el } from "./dom.ts";
import { howToPlay } from "./howToPlay.ts";

export interface MenuSettings {
  view: CameraView;
  guideArrow?: boolean;
  muted: boolean;
}

export interface PauseMenu {
  resume: () => void;
  exit: () => void;
  settings: () => MenuSettings;
  setView: (view: CameraView) => void;
  setGuideArrow?: (shown: boolean) => void;
  setMuted: (muted: boolean) => void;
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

  showMenu(menu: PauseMenu): void {
    const resume = el("button", { type: "button", class: "btn btn-primary" }, "Resume");
    const exit = el("button", { type: "button", class: "btn" }, this.context.exit);
    resume.addEventListener("click", menu.resume);
    exit.addEventListener("click", menu.exit);
    const settings = settingsForm(menu, menuSettings(this.context));
    const content: Record<MenuTab, HTMLElement> = {
      howTo: howToPlay(),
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
    };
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
        el("div", { class: "menu-actions" }, resume, exit),
        el("p", { class: "credits" }, this.attribution),
      ),
      resume,
    );
    this.syncSettings = settings.sync;
  }

  syncMenu(settings: MenuSettings): void {
    this.syncSettings?.(settings);
  }

  show(card: HTMLElement, focus: HTMLElement, dispose?: () => void): void {
    this.closeView?.();
    this.closeView = dispose;
    this.syncSettings = undefined;
    this.root.replaceChildren(card);
    this.root.hidden = false;
    focus.focus();
  }

  close(): void {
    this.closeView?.();
    this.closeView = undefined;
    this.syncSettings = undefined;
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
): ChoiceGroup<T> {
  const inputs = choices.map((choice) => {
    const input = el("input", { type: "radio", name, value: choice.value });
    input.addEventListener("change", () => onChoose(choice.value));
    return input;
  });
  const group = el(
    "fieldset",
    { class: "menu-choice" },
    el("legend", { class: "menu-choice-legend" }, legend),
    el(
      "div",
      { class: "menu-choice-options" },
      ...choices.map((choice, index) =>
        el("label", { class: "menu-option" }, inputs[index]!, el("span", {}, choice.label)),
      ),
    ),
  );
  const check = (value: T) => {
    choices.forEach((choice, index) => (inputs[index]!.checked = choice.value === value));
  };
  return { group, check };
}

function settingChoice(
  setting: MenuSetting,
  menu: PauseMenu,
): { group: HTMLElement; sync: (settings: MenuSettings) => void } {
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
    case "guideArrow": {
      const arrow = choiceGroup("menu-arrow", "Guide arrow", ON_OFF, (value) =>
        menu.setGuideArrow?.(value === "on"),
      );
      return {
        group: arrow.group,
        sync: (settings) => arrow.check(onOff(settings.guideArrow ?? false)),
      };
    }
    case "sound": {
      const sound = choiceGroup("menu-sound", "Sound", ON_OFF, (value) =>
        menu.setMuted(value === "off"),
      );
      return { group: sound.group, sync: (settings) => sound.check(onOff(!settings.muted)) };
    }
  }
}

function settingsForm(
  menu: PauseMenu,
  offered: readonly MenuSetting[],
): { form: HTMLElement; sync: (settings: MenuSettings) => void } {
  const choices = offered.map((setting) => settingChoice(setting, menu));
  const sync = (settings: MenuSettings) => {
    for (const choice of choices) choice.sync(settings);
  };
  sync(menu.settings());
  return {
    form: el("div", { class: "menu-settings" }, ...choices.map((choice) => choice.group)),
    sync,
  };
}
