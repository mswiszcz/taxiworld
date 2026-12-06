import type { ItemId, PassengerKind } from "@taxiworld/shared";
import type { BoardRow } from "../game/board.ts";
import { CAMERA_VIEWS, VIEW_LABELS, type CameraView } from "../game/cameraView.ts";
import {
  formatClock,
  formatCoins,
  formatDistance,
  formatMoney,
  formatRank,
  itemName,
  shortAttribution,
} from "../game/format.ts";
import { MENU_TAB_LABELS, MENU_TABS, tabForKey, type MenuTab } from "../game/menuTabs.ts";
import { NITRO_SEGMENTS, type NitroView } from "../game/nitro.ts";
import type { MinimapMode } from "../game/minimapMode.ts";
import type { Objective } from "../game/objective.ts";
import { tickToward } from "../game/presentation.ts";
import type { EdgePointer } from "../game/screenSpace.ts";
import { ComboMeter, TipStack, type TipEntry, type TipPanel } from "../game/tipStack.ts";
import type { MissionCard } from "../game/wallet.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { el, setText } from "./dom.ts";
import { howToPlay } from "./howToPlay.ts";
import { crownIcon, itemIcon } from "./icons.ts";
import { passengerAvatar, personaImage } from "./portrait.ts";
import {
  resultsView,
  type ResultsCard,
  type ResultsCues,
  type ResultsExtras,
} from "./resultsCard.ts";
import { TimedNotice } from "./notice.ts";
import { Speedometer } from "./speedometer.ts";

const TOAST_MS = 2600;
const NOTICE_SECONDS = 1.5;
const BURST_MS = 1600;
const LOW_TIME = 10;
const NO_FARE_COLOR = "#9aa0ab";

export type ToastTone = "good" | "bad" | "info";

export interface HudFrame {
  time: number;
  onShift: boolean;
  timeLeft: number;
  money: number;
  wallet: number;
  fares: number;
  poaches: number;
  mph: number;
  nitro: NitroView | undefined;
  mission: MissionCard | undefined;
  rank: number;
  ranked: number;
  fare:
    | {
        timeLeft: number;
        timeLimit: number;
        rating: string;
        passenger: PassengerKind;
        label: string;
        readout: string | undefined;
      }
    | undefined;
  objective: Objective;
  metresLeft: number | undefined;
  lastFare: boolean;
  passengerColor: string | undefined;
  passengerName: string | undefined;
  item: ItemId | null;
  board: readonly BoardRow[];
  boardShown: boolean;
  fogged: boolean;
  boost: boolean;
  speedLines: number;
}

export interface MenuActions {
  resume: () => void;
  exit: () => void;
}

export interface MenuSettings {
  view: CameraView;
  guideArrow: boolean;
  muted: boolean;
}

export interface PauseMenu extends MenuActions {
  settings: () => MenuSettings;
  setView: (view: CameraView) => void;
  setGuideArrow: (shown: boolean) => void;
  setMuted: (muted: boolean) => void;
}

export interface HudOptions {
  minimap: HTMLCanvasElement;
  tags: HTMLElement;
  attribution: string;
  badge: Promise<string>;
  onPrompt: () => void;
}

function outlined(className: string, text = ""): HTMLElement {
  return el("span", { class: `${className} ink` }, text);
}

function restart(node: HTMLElement, className: string): void {
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
}

export class Hud {
  readonly root: HTMLElement;
  private readonly timer = outlined("hud-panel-value");
  private readonly timerLabel = outlined("hud-panel-label", "Time");
  private readonly timerPanel = el(
    "div",
    { class: "hud-panel hud-time", role: "timer", "aria-label": "Shift time left" },
    this.timerLabel,
    this.timer,
  );
  private lastFareShown = false;
  private readonly money = outlined("hud-panel-value");
  private readonly coins = outlined("hud-panel-value");
  private readonly nitro = el("div", { class: "hud-nitro", hidden: true });
  private readonly nitroFills: HTMLElement[] = [];
  private readonly nitroText = el("span", { class: "sr-only" });
  private nitroCharges = -1;
  private readonly mission = el("div", { class: "hud-mission", hidden: true });
  private readonly missionText = el("span", { class: "hud-mission-text ink" });
  private readonly missionCount = el("span", { class: "hud-mission-count ink" });
  private readonly missionReward = el("span", { class: "hud-mission-reward ink" });
  private readonly missionFill = el("span", { class: "hud-mission-fill" });
  private readonly missionSpoken = el("span", { class: "sr-only", "aria-live": "polite" });
  private missionProgress = -1;
  private readonly stats = el("div", { class: "hud-stats" });
  private readonly rank = el("span", { class: "hud-rank" });
  private readonly record = el("span", { class: "hud-record" });
  private readonly fareMeter = el("div", { class: "hud-fare", hidden: true });
  private readonly fareFill = el("span", { class: "hud-fare-fill" });
  private readonly fareTime = outlined("hud-fare-time");
  private readonly fareRating = outlined("hud-fare-rating");
  private readonly fareKind = el("span", { class: "hud-fare-kind", hidden: true });
  private readonly fareReadout = el("span", { class: "hud-fare-readout", hidden: true });
  private readonly objectiveChip = el("div", { class: "hud-objective", "aria-live": "polite" });
  private readonly passengerName = el("span", { class: "hud-passenger-name ink", hidden: true });
  private readonly objectiveTitle = el("span", { class: "hud-objective-title ink" });
  private readonly objectiveDetail = el("span", { class: "hud-objective-detail" });
  private readonly objectiveDistance = el("span", {
    class: "hud-objective-distance ink",
    "aria-hidden": "true",
    hidden: true,
  });
  private objectiveColor: string | undefined | null = null;
  private readonly objectiveAvatar = el("span", { class: "hud-objective-avatar" });
  private readonly board = el("ol", {
    class: "hud-board",
    id: "hud-board",
    "aria-label": "Live board",
  });
  private readonly boardToggle = el(
    "button",
    { type: "button", class: "hud-board-title", "aria-controls": "hud-board" },
    "Live board",
  );
  private readonly boardKey = { value: "" };
  private boardOpen = true;
  private readonly boardWrap = el("div", { class: "hud-board-wrap" }, this.boardToggle, this.board);
  private readonly speedometer: Speedometer;
  private readonly item = el("div", { class: "hud-item", "aria-live": "polite", hidden: true });
  private itemShown: ItemId | null | undefined;
  private readonly prompt = el("button", { type: "button", class: "hud-prompt", hidden: true });
  private readonly toasts = el("div", { class: "hud-toasts", "aria-live": "polite" });
  private readonly notice = new TimedNotice(NOTICE_SECONDS);
  private readonly tipList = el("div", { class: "hud-tips", "aria-live": "polite" });
  private readonly tipNodes = new Map<number, HTMLElement>();
  private readonly tips = new TipStack();
  private readonly comboMeter = new ComboMeter();
  private readonly combo = el("div", { class: "hud-combo", hidden: true, "aria-hidden": "true" });
  private readonly comboValue = el("span", { class: "hud-combo-value ink" });
  private shownCombo = 0;
  private readonly action = el("div", { class: "hud-action" }, this.combo, this.tipList);
  private readonly bursts = el("div", { class: "hud-bursts", "aria-live": "assertive" });
  private readonly banner = el("div", { class: "hud-banner", role: "status", hidden: true });
  private readonly fog = el("div", { class: "hud-fog", hidden: true });
  private readonly speedLines = el("div", { class: "hud-speedlines", "aria-hidden": "true" });
  private readonly crown = el("div", { class: "hud-crown-pointer", hidden: true });
  private readonly crownDistance = el("span", { class: "hud-crown-distance" });
  private readonly minimap: HTMLElement;
  private readonly modal = el("div", { class: "hud-modal", hidden: true });
  private readonly attribution: string;
  private closeView: (() => void) | undefined;
  private menuTab: MenuTab = "howTo";
  private syncSettings: ((settings: MenuSettings) => void) | undefined;
  private now = 0;
  private shownMoney = 0;
  private shownCoins = 0;

  constructor(options: HudOptions) {
    this.attribution = options.attribution;
    this.speedometer = new Speedometer();
    this.buildNitro();
    this.mission.append(
      el(
        "div",
        { class: "hud-mission-card", "aria-hidden": "true" },
        el("span", { class: "hud-mission-kicker ink" }, "Mission"),
        el("span", { class: "hud-mission-row" }, this.missionText, this.missionCount),
        el("span", { class: "hud-mission-track" }, this.missionFill),
        this.missionReward,
      ),
      this.missionSpoken,
    );
    this.prompt.addEventListener("click", options.onPrompt);
    this.stats.append(this.rank, this.record);
    this.setBoardOpen(!isTouchMode());
    this.boardToggle.addEventListener("click", () => this.setBoardOpen(!this.boardOpen));
    this.fareMeter.append(
      el("span", { class: "hud-fare-track" }, this.fareFill),
      el("span", { class: "hud-fare-row" }, this.fareTime, this.fareRating),
      el("span", { class: "hud-fare-passenger" }, this.fareKind, this.fareReadout),
    );
    this.objectiveChip.append(
      this.objectiveAvatar,
      el(
        "span",
        { class: "hud-objective-text" },
        this.passengerName,
        this.objectiveTitle,
        this.objectiveDetail,
        this.objectiveDistance,
        this.fareMeter,
      ),
    );
    this.combo.append(
      el("span", { class: "hud-combo-label ink" }, "Combo"),
      this.comboValue,
      el("span", { class: "hud-combo-streaks" }),
    );
    this.crown.append(
      el("span", { class: "hud-crown-arrow" }),
      crownIcon("hud-crown-icon", "Crown holder"),
      this.crownDistance,
    );
    this.minimap = el(
      "div",
      { class: "hud-minimap" },
      options.minimap,
      el("span", { class: "hud-minimap-north", "aria-hidden": "true" }, "N"),
    );
    this.root = el(
      "div",
      { class: "hud" },
      this.speedLines,
      options.tags,
      this.fog,
      this.banner,
      this.action,
      el(
        "div",
        { class: "hud-top" },
        el(
          "div",
          { class: "hud-badge" },
          personaImage(options.badge, "Your persona", "persona-badge"),
        ),
        this.timerPanel,
        el(
          "div",
          { class: "hud-panel hud-money", "aria-label": "Money" },
          el("span", { class: "hud-panel-label ink" }, "Earned"),
          this.money,
        ),
        el(
          "div",
          { class: "hud-coins" },
          el("span", { class: "sr-only" }, "Cab Coins"),
          this.coins,
        ),
        this.stats,
      ),
      this.objectiveChip,
      el("div", { class: "hud-right" }, this.boardWrap, this.mission),
      this.speedometer.root,
      this.nitro,
      this.item,
      this.prompt,
      this.bursts,
      this.toasts,
      this.crown,
      this.minimap,
      el("p", { class: "hud-attribution" }, shortAttribution(this.attribution)),
      this.modal,
    );
  }

  update(frame: HudFrame): void {
    const dt = Math.max(0, frame.time - this.now);
    this.now = frame.time;
    this.notice.tick(this.now);
    this.timerPanel.hidden = !frame.onShift;
    this.action.hidden = !frame.onShift;
    setText(this.timer, formatClock(frame.timeLeft));
    setText(this.timerLabel, frame.lastFare ? "Last fare" : "Time");
    this.timerPanel.classList.toggle("is-low", frame.onShift && frame.timeLeft <= LOW_TIME);
    this.timerPanel.classList.toggle("is-last-fare", frame.lastFare);
    if (frame.lastFare && !this.lastFareShown) this.toast("Time's up · finish this fare", "info");
    this.lastFareShown = frame.lastFare;
    this.shownMoney = tickToward(this.shownMoney, frame.money, dt);
    setText(this.money, formatMoney(this.shownMoney));
    this.money.classList.toggle("is-ticking", this.shownMoney < frame.money);
    this.shownCoins = tickToward(this.shownCoins, frame.wallet, dt);
    setText(this.coins, formatCoins(Math.floor(this.shownCoins)));
    this.coins.classList.toggle("is-ticking", this.shownCoins < frame.wallet);
    setText(this.rank, frame.onShift ? formatRank(frame.rank, frame.ranked) : "Off shift");
    setText(
      this.record,
      `${frame.fares} fare${frame.fares === 1 ? "" : "s"} · ${frame.poaches} poach${frame.poaches === 1 ? "" : "es"}`,
    );
    this.speedometer.update(frame.mph, frame.boost);
    this.renderNitro(frame.nitro);
    this.renderMission(frame.onShift ? frame.mission : undefined);
    this.renderFare(frame.fare);
    this.renderObjective(
      frame.objective,
      frame.passengerColor,
      frame.passengerName,
      frame.metresLeft,
    );
    this.renderItem(frame.item);
    this.boardWrap.hidden = !frame.boardShown;
    this.renderBoard(frame.board);
    this.renderTips();
    this.renderCombo();
    this.fog.hidden = !frame.fogged;
    this.minimap.hidden = frame.fogged;
    this.speedLines.style.setProperty("--lines", frame.speedLines.toFixed(2));
    this.speedLines.classList.toggle("is-boost", frame.boost);
  }

  setMaxMph(maxMph: number): void {
    this.speedometer.setMax(maxMph);
  }

  celebrateMission(): void {
    restart(this.mission, "is-celebrate");
  }

  layer(...nodes: HTMLElement[]): void {
    this.modal.before(...nodes);
  }

  anchor(x: number, y: number): void {
    this.bursts.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }

  pointCrown(pointer: EdgePointer | undefined, distance: number, width: number, height: number) {
    this.crown.hidden = !pointer || pointer.onScreen;
    if (!pointer || pointer.onScreen) return;
    this.crown.style.setProperty("--crown-x", `${(pointer.x * width).toFixed(0)}px`);
    this.crown.style.setProperty("--crown-y", `${(pointer.y * height).toFixed(0)}px`);
    this.crown.style.setProperty("--angle", `${pointer.angle}rad`);
    setText(this.crownDistance, `${Math.round(distance)} m`);
  }

  flashItem(): void {
    restart(this.item, "is-flash");
  }

  setPrompt(text: string | undefined): void {
    this.prompt.hidden = !text;
    if (text) setText(this.prompt, text);
  }

  setBanner(text: string | undefined): void {
    this.banner.hidden = !text;
    if (text) setText(this.banner, text);
  }

  toast(text: string, tone: ToastTone = "info"): void {
    const toast = this.pop(text, tone);
    setTimeout(() => toast.remove(), TOAST_MS);
  }

  setMapMode(mode: MinimapMode): void {
    this.root.dataset.map = mode;
  }

  flashNotice(text: string): void {
    this.notice.show(this.pop(text, "info"), this.now);
  }

  private pop(text: string, tone: ToastTone): HTMLElement {
    const toast = el("div", { class: `hud-toast tone-${tone}` }, el("span", {}, text));
    this.toasts.append(toast);
    return toast;
  }

  tip(panel: TipPanel): void {
    const entry = this.tips.push(panel, this.now);
    if (panel.combo > 0) this.comboMeter.record(panel.combo, this.now);
    const existing = this.tipNodes.get(entry.id);
    if (existing) {
      this.fillTip(existing, entry);
      existing.classList.remove("is-bump");
      void existing.offsetWidth;
      existing.classList.add("is-bump");
    }
    this.renderTips();
  }

  resetCombo(): void {
    this.comboMeter.reset();
  }

  burst(lines: readonly string[], tone: ToastTone): void {
    const burst = el(
      "div",
      { class: `hud-burst tone-${tone}` },
      ...lines.map((line, i) =>
        el("div", { class: `${i === 0 ? "burst-main" : "burst-sub"} ink` }, line),
      ),
    );
    this.bursts.replaceChildren(burst);
    setTimeout(() => burst.remove(), BURST_MS);
  }

  get modalOpen(): boolean {
    return !this.modal.hidden;
  }

  showMenu(menu: PauseMenu): void {
    const resume = el("button", { type: "button", class: "btn btn-primary" }, "Resume");
    const exit = el("button", { type: "button", class: "btn" }, "Back to garage");
    resume.addEventListener("click", menu.resume);
    exit.addEventListener("click", menu.exit);
    const settings = settingsForm(menu);
    const content: Record<MenuTab, HTMLElement> = {
      howTo: howToPlay(),
      controls: controlsTable(),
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
      this.menuTab = tab;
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
        const next = tabForKey(this.menuTab, event.key);
        if (!next) return;
        event.preventDefault();
        select(next);
        tabs[MENU_TABS.indexOf(next)]!.focus();
      });
    });
    select(this.menuTab);
    this.openModal(
      el(
        "div",
        {
          class: "panel modal-card menu-card",
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": "menu-title",
        },
        el("h2", { id: "menu-title", class: "ink" }, "Paused"),
        el("p", { class: "muted" }, "The meter keeps running for everyone else."),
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

  showResults(
    results: ResultsCard,
    actions: MenuActions,
    cues: ResultsCues,
    extras: ResultsExtras = {},
  ): void {
    const again = el(
      "button",
      { type: "button", class: "btn btn-primary" },
      isTouchMode() ? "Next shift" : "Next shift (Enter)",
    );
    const exit = el("button", { type: "button", class: "btn" }, "Back to garage");
    again.addEventListener("click", actions.resume);
    exit.addEventListener("click", actions.exit);
    const view = resultsView(results, [again, exit], cues, extras);
    this.openModal(view.card, view.focus);
    this.closeView = view.dispose;
  }

  closeModal(): void {
    this.closeView?.();
    this.closeView = undefined;
    this.syncSettings = undefined;
    this.modal.hidden = true;
    this.modal.replaceChildren();
  }

  private openModal(card: HTMLElement, focus: HTMLElement): void {
    this.closeView?.();
    this.closeView = undefined;
    this.syncSettings = undefined;
    this.modal.replaceChildren(card);
    this.modal.hidden = false;
    focus.focus();
  }

  private setBoardOpen(open: boolean): void {
    this.boardOpen = open;
    this.board.hidden = !open;
    this.boardToggle.setAttribute("aria-expanded", String(open));
  }

  private buildNitro(): void {
    const segments = Array.from({ length: NITRO_SEGMENTS }, () => {
      const fill = el("span", { class: "hud-nitro-fill" });
      this.nitroFills.push(fill);
      return el("span", { class: "hud-nitro-seg" }, fill);
    });
    this.nitro.append(
      el("span", { class: "hud-nitro-label ink", "aria-hidden": "true" }, "Nitro"),
      el("span", { class: "hud-nitro-track", "aria-hidden": "true" }, ...segments),
      this.nitroText,
    );
  }

  private renderNitro(nitro: NitroView | undefined): void {
    this.nitro.hidden = !nitro;
    if (!nitro) return;
    nitro.fills.forEach((fill, index) => {
      this.nitroFills[index]?.style.setProperty("transform", `scaleX(${fill.toFixed(3)})`);
    });
    this.nitro.classList.toggle("is-low", !nitro.ready);
    if (nitro.refilled) restart(this.nitro, "is-refill");
    if (nitro.charges === this.nitroCharges) return;
    this.nitroCharges = nitro.charges;
    setText(this.nitroText, `Nitro: ${nitro.charges} of ${NITRO_SEGMENTS} dash charges`);
  }

  private renderMission(mission: MissionCard | undefined): void {
    this.mission.hidden = !mission;
    if (!mission) {
      this.missionProgress = -1;
      return;
    }
    setText(this.missionText, mission.text);
    setText(this.missionCount, mission.count);
    setText(this.missionReward, mission.reward);
    setText(this.missionSpoken, mission.spoken);
    this.missionFill.style.transform = `scaleX(${mission.fraction.toFixed(3)})`;
    this.mission.classList.toggle("is-done", mission.done);
    if (this.missionProgress >= 0 && mission.progress > this.missionProgress) {
      restart(this.mission, "is-bump");
    }
    this.missionProgress = mission.progress;
  }

  private renderFare(fare: HudFrame["fare"]): void {
    this.fareMeter.hidden = !fare;
    if (!fare) {
      delete this.fareMeter.dataset.passenger;
      return;
    }
    const share = fare.timeLimit > 0 ? Math.max(0, fare.timeLeft / fare.timeLimit) : 0;
    this.fareFill.style.transform = `scaleX(${share.toFixed(3)})`;
    setText(this.fareTime, formatClock(fare.timeLeft));
    setText(this.fareRating, fare.rating);
    this.fareMeter.dataset.rating = fare.rating.toLowerCase();
    this.fareMeter.dataset.passenger = fare.passenger;
    setText(this.fareKind, fare.label);
    this.fareKind.hidden = fare.label === "";
    setText(this.fareReadout, fare.readout ?? "");
    this.fareReadout.hidden = fare.readout === undefined;
  }

  private renderObjective(
    objective: Objective,
    color: string | undefined,
    name: string | undefined,
    metres: number | undefined,
  ): void {
    setText(this.objectiveTitle, objective.title);
    setText(this.objectiveDetail, objective.detail);
    const distance =
      objective.kind === "deliver" && metres !== undefined
        ? `${formatDistance(metres)} left`
        : undefined;
    setText(this.objectiveDistance, distance ?? "");
    this.objectiveDistance.hidden = distance === undefined;
    this.objectiveDetail.hidden = distance !== undefined;
    const passenger = objective.kind === "deliver" ? name : undefined;
    setText(this.passengerName, passenger ?? "");
    this.passengerName.hidden = passenger === undefined;
    this.objectiveChip.dataset.kind = objective.kind;
    const avatarColor = objective.kind === "deliver" ? (color ?? NO_FARE_COLOR) : undefined;
    if (avatarColor === this.objectiveColor) return;
    this.objectiveColor = avatarColor;
    this.objectiveAvatar.replaceChildren(
      avatarColor
        ? passengerAvatar(avatarColor, "hud-objective-face")
        : el("span", { class: "hud-objective-flag", "aria-hidden": "true" }),
    );
  }

  private renderTips(): void {
    this.tips.prune(this.now);
    const live = new Set(this.tips.entries.map((entry) => entry.id));
    for (const [id, node] of this.tipNodes) {
      if (live.has(id)) continue;
      node.remove();
      this.tipNodes.delete(id);
    }
    for (const entry of this.tips.entries) {
      if (this.tipNodes.has(entry.id)) continue;
      const node = el("div", { class: "hud-tip" });
      this.fillTip(node, entry);
      this.tipNodes.set(entry.id, node);
      this.tipList.append(node);
    }
  }

  private fillTip(node: HTMLElement, entry: TipEntry): void {
    node.replaceChildren(
      el("span", { class: "hud-tip-title ink" }, entry.title),
      el(
        "span",
        { class: "hud-tip-value ink" },
        entry.value,
        entry.combo > 1 ? el("small", { class: "hud-tip-combo" }, ` ×${entry.combo}`) : "",
      ),
    );
  }

  private renderCombo(): void {
    const combo = this.comboMeter.shown(this.now);
    if (combo === this.shownCombo) return;
    this.shownCombo = combo;
    this.combo.hidden = combo === 0;
    if (combo === 0) return;
    setText(this.comboValue, `×${combo}`);
    this.combo.classList.remove("is-bump");
    void this.combo.offsetWidth;
    this.combo.classList.add("is-bump");
  }

  private renderItem(item: ItemId | null): void {
    if (item === this.itemShown) return;
    this.itemShown = item;
    this.item.hidden = !item;
    this.item.replaceChildren(
      ...(item
        ? [
            itemIcon(item, "hud-item-icon"),
            el("span", { class: "hud-item-name ink" }, itemName(item)),
            el("kbd", { class: "hud-item-key" }, "Q / Y"),
          ]
        : []),
    );
  }

  private renderBoard(rows: readonly BoardRow[]): void {
    const key = rows.map((row) => `${row.name}:${row.money}:${row.crown}`).join("|");
    if (key === this.boardKey.value) return;
    this.boardKey.value = key;
    this.board.replaceChildren(
      ...rows.map((row) =>
        el(
          "li",
          { class: `hud-board-row${row.me ? " is-me" : ""}${row.crown ? " has-crown" : ""}` },
          el("span", { class: "hud-board-pos" }, String(row.position)),
          row.crown
            ? crownIcon("hud-board-crown", "Crown")
            : el("span", { class: "hud-board-crown" }),
          el("span", { class: "hud-board-name" }, row.name),
          row.bot ? el("span", { class: "hud-board-bot" }, "BOT") : "",
          el("span", { class: "hud-board-money" }, row.money),
        ),
      ),
    );
  }
}

const TOUCH_CONTROLS: [string, string][] = [
  ["Drive", "Left thumb: drag anywhere on the left half"],
  ["Handbrake", "Hold DRIFT"],
  ["Crazy Dash", "Tap DASH"],
  ["Use item", "Tap ITEM"],
  ["Menu", "Pause button, top right"],
];

const CONTROLS: [string, string][] = [
  ["Drive", "W A S D / arrows · RT/LT + stick"],
  ["Handbrake", "Space · B"],
  ["Crazy Dash", "Shift · X"],
  ["Use item", "Q · Y"],
  ["Next shift", "Enter · Start"],
  ["Menu", "Esc / P"],
  ["Camera view", "C · View"],
  ["Guide arrow", "G"],
  ["Map size", "M"],
];

function controlsTable(): HTMLElement {
  return el(
    "table",
    { class: "controls" },
    el("caption", {}, "Controls"),
    el(
      "tbody",
      {},
      ...(isTouchMode() ? TOUCH_CONTROLS : CONTROLS).map(([action, keys]) =>
        el("tr", {}, el("th", { scope: "row" }, action), el("td", {}, keys)),
      ),
    ),
  );
}

interface Choice<T extends string> {
  value: T;
  label: string;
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
): { group: HTMLElement; check: (value: T) => void } {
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

function settingsForm(menu: PauseMenu): {
  form: HTMLElement;
  sync: (settings: MenuSettings) => void;
} {
  const onOff = (on: boolean) => (on ? "on" : "off");
  const view = choiceGroup(
    "menu-view",
    "Camera view",
    CAMERA_VIEWS.map((value) => ({ value, label: VIEW_LABELS[value] })),
    menu.setView,
  );
  const arrow = choiceGroup("menu-arrow", "Guide arrow", ON_OFF, (value) =>
    menu.setGuideArrow(value === "on"),
  );
  const sound = choiceGroup("menu-sound", "Sound", ON_OFF, (value) =>
    menu.setMuted(value === "off"),
  );
  const sync = (settings: MenuSettings) => {
    view.check(settings.view);
    arrow.check(onOff(settings.guideArrow));
    sound.check(onOff(!settings.muted));
  };
  sync(menu.settings());
  return {
    form: el("div", { class: "menu-settings" }, view.group, arrow.group, sound.group),
    sync,
  };
}
