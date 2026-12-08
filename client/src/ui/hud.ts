import type { ItemId, PassengerKind } from "@taxiworld/shared";
import { PANIC_ENTER_SECONDS } from "../audio/musicDirector.ts";
import type { BoardRow } from "../game/board.ts";
import {
  formatClock,
  formatCoins,
  formatMoney,
  formatRank,
  itemName,
  shortAttribution,
} from "../game/format.ts";
import { MATCH_MENU } from "../game/menuContext.ts";
import type { NitroView } from "../game/nitro.ts";
import type { MinimapMode } from "../game/minimapMode.ts";
import type { Objective } from "../game/objective.ts";
import { clockBonusLabel, tickToward } from "../game/presentation.ts";
import { ComboMeter, TipStack, type TipEntry, type TipPanel } from "../game/tipStack.ts";
import type { MissionCard } from "../game/wallet.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { el, setText } from "./dom.ts";
import { crownIcon, itemIcon } from "./icons.ts";
import { ModalLayer } from "./modalLayer.ts";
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
const CLOCK_BONUS_SECONDS = 1.6;
const BURST_MS = 1600;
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
  lastFare: boolean;
  passengerColor: string | undefined;
  passengerName: string | undefined;
  item: ItemId | null;
  board: readonly BoardRow[];
  boardShown: boolean;
  fogged: boolean;
  boost: boolean;
  speedLines: number;
  surge?: { landmark: string; timeLeft: number } | undefined;
  coinBoost?: number | undefined;
}

export interface MenuActions {
  resume: () => void;
  exit: () => void;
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
  private readonly nitroFill = el("span", { class: "hud-nitro-fill" });
  private readonly nitroText = el("span", { class: "sr-only" });
  private nitroPercent = -1;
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
  private readonly clockBonus = new TimedNotice(CLOCK_BONUS_SECONDS);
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
  private readonly surgeBanner = el("div", { class: "hud-surge", role: "status", hidden: true });
  private readonly boostBadge = el("span", { class: "hud-boost-badge ink", hidden: true });
  private readonly fog = el("div", { class: "hud-fog", hidden: true });
  private readonly speedLines = el("div", {
    class: "hud-speedlines",
    "aria-hidden": "true",
    hidden: true,
  });
  private readonly minimap: HTMLElement;
  readonly modal: ModalLayer;
  private now = 0;
  private shownMoney = 0;
  private shownCoins = 0;
  private lastSpeedLines = "";
  private lastNitroTransform = "";
  private lastMissionTransform = "";
  private lastFareTransform = "";
  private lastFareRating = "";
  private lastFarePassenger: string | undefined;
  private lastObjectiveKind = "";
  private anchorX = 0;
  private anchorY = 0;
  private lastBurstTransform = "";

  constructor(options: HudOptions) {
    this.modal = new ModalLayer(MATCH_MENU, options.attribution);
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
        this.fareMeter,
      ),
    );
    this.combo.append(
      el("span", { class: "hud-combo-label ink" }, "Combo"),
      this.comboValue,
      el("span", { class: "hud-combo-streaks" }),
    );
    this.minimap = el(
      "div",
      { class: "hud-minimap" },
      options.minimap,
      el(
        "span",
        { class: "hud-minimap-compass", "aria-hidden": "true" },
        el("span", { class: "hud-minimap-north" }, "N"),
      ),
    );
    this.root = el(
      "div",
      { class: "hud" },
      this.speedLines,
      options.tags,
      this.fog,
      this.banner,
      this.surgeBanner,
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
          this.boostBadge,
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
      this.minimap,
      el("p", { class: "hud-attribution" }, shortAttribution(options.attribution)),
      this.modal.root,
    );
  }

  update(frame: HudFrame): void {
    const dt = Math.max(0, frame.time - this.now);
    this.now = frame.time;
    this.notice.tick(this.now);
    this.clockBonus.tick(this.now);
    this.timerPanel.hidden = !frame.onShift;
    this.action.hidden = !frame.onShift;
    setText(this.timer, formatClock(frame.timeLeft));
    setText(this.timerLabel, frame.lastFare ? "Last fare" : "Time");
    this.timerPanel.classList.toggle(
      "is-low",
      frame.onShift && frame.timeLeft <= PANIC_ENTER_SECONDS,
    );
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
    this.renderObjective(frame.objective, frame.passengerColor, frame.passengerName);
    this.renderItem(frame.item);
    this.boardWrap.hidden = !frame.boardShown;
    this.renderBoard(frame.board);
    this.renderTips();
    this.renderCombo();
    this.fog.hidden = !frame.fogged;
    this.minimap.hidden = frame.fogged;
    const speedLinesShown = frame.speedLines > 0;
    this.speedLines.hidden = !speedLinesShown;
    if (speedLinesShown) {
      const lines = frame.speedLines.toFixed(2);
      if (lines !== this.lastSpeedLines) {
        this.lastSpeedLines = lines;
        this.speedLines.style.setProperty("--lines", lines);
      }
      this.speedLines.classList.toggle("is-boost", frame.boost);
    }
    this.surgeBanner.hidden = !frame.surge;
    if (frame.surge) {
      setText(
        this.surgeBanner,
        `⚡ 2× SURGE · ${frame.surge.landmark} · ${Math.max(1, Math.ceil(frame.surge.timeLeft))}s`,
      );
    }
    const boostShifts = frame.coinBoost ?? 0;
    this.boostBadge.hidden = boostShifts <= 0;
    if (boostShifts > 0) setText(this.boostBadge, `2× (${boostShifts})`);
  }

  setMaxMph(maxMph: number): void {
    this.speedometer.setMax(maxMph);
  }

  gainTime(seconds: number): void {
    const label = clockBonusLabel(seconds);
    if (!label) return;
    const chip = el("span", { class: "hud-time-bonus ink", "aria-hidden": "true" }, label);
    this.timerPanel.append(chip);
    this.clockBonus.show(chip, this.now);
    restart(this.timer, "is-bonus");
  }

  celebrateMission(): void {
    restart(this.mission, "is-celebrate");
  }

  layer(...nodes: HTMLElement[]): void {
    this.modal.root.before(...nodes);
  }

  anchor(x: number, y: number): void {
    this.anchorX = x;
    this.anchorY = y;
    if (this.bursts.childElementCount === 0) return;
    const transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
    if (transform === this.lastBurstTransform) return;
    this.lastBurstTransform = transform;
    this.bursts.style.transform = transform;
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
    const transform = `translate(${this.anchorX.toFixed(0)}px, ${this.anchorY.toFixed(0)}px)`;
    if (transform !== this.lastBurstTransform) {
      this.lastBurstTransform = transform;
      this.bursts.style.transform = transform;
    }
    setTimeout(() => burst.remove(), BURST_MS);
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
    this.modal.show(view.card, view.focus, view.dispose);
  }

  private setBoardOpen(open: boolean): void {
    this.boardOpen = open;
    this.board.hidden = !open;
    this.boardToggle.setAttribute("aria-expanded", String(open));
  }

  private buildNitro(): void {
    this.nitro.append(
      el("span", { class: "hud-nitro-label ink", "aria-hidden": "true" }, "Nitro"),
      el("span", { class: "hud-nitro-track", "aria-hidden": "true" }, this.nitroFill),
      this.nitroText,
    );
  }

  private renderNitro(nitro: NitroView | undefined): void {
    this.nitro.hidden = !nitro;
    if (!nitro) return;
    const transform = `scaleX(${nitro.shown.toFixed(3)})`;
    if (transform !== this.lastNitroTransform) {
      this.lastNitroTransform = transform;
      this.nitroFill.style.setProperty("transform", transform);
    }
    this.nitro.classList.toggle("is-low", !nitro.ready);
    this.nitro.classList.toggle("is-burning", nitro.boosting);
    if (nitro.refilled) restart(this.nitro, "is-refill");
    const percent = Math.round(nitro.shown * 10) * 10;
    if (percent === this.nitroPercent) return;
    this.nitroPercent = percent;
    setText(this.nitroText, `Nitro: ${percent}%`);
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
    const transform = `scaleX(${mission.fraction.toFixed(3)})`;
    if (transform !== this.lastMissionTransform) {
      this.lastMissionTransform = transform;
      this.missionFill.style.transform = transform;
    }
    this.mission.classList.toggle("is-done", mission.done);
    if (this.missionProgress >= 0 && mission.progress > this.missionProgress) {
      restart(this.mission, "is-bump");
    }
    this.missionProgress = mission.progress;
  }

  private renderFare(fare: HudFrame["fare"]): void {
    this.fareMeter.hidden = !fare;
    if (!fare) {
      if (this.lastFarePassenger !== undefined) {
        this.lastFarePassenger = undefined;
        delete this.fareMeter.dataset.passenger;
      }
      return;
    }
    const share = fare.timeLimit > 0 ? Math.max(0, fare.timeLeft / fare.timeLimit) : 0;
    const transform = `scaleX(${share.toFixed(3)})`;
    if (transform !== this.lastFareTransform) {
      this.lastFareTransform = transform;
      this.fareFill.style.transform = transform;
    }
    setText(this.fareTime, formatClock(fare.timeLeft));
    setText(this.fareRating, fare.rating);
    const rating = fare.rating.toLowerCase();
    if (rating !== this.lastFareRating) {
      this.lastFareRating = rating;
      this.fareMeter.dataset.rating = rating;
    }
    if (fare.passenger !== this.lastFarePassenger) {
      this.lastFarePassenger = fare.passenger;
      this.fareMeter.dataset.passenger = fare.passenger;
    }
    setText(this.fareKind, fare.label);
    this.fareKind.hidden = fare.label === "";
    setText(this.fareReadout, fare.readout ?? "");
    this.fareReadout.hidden = fare.readout === undefined;
  }

  private renderObjective(
    objective: Objective,
    color: string | undefined,
    name: string | undefined,
  ): void {
    setText(this.objectiveTitle, objective.title);
    setText(this.objectiveDetail, objective.detail);
    const passenger = objective.kind === "deliver" ? name : undefined;
    setText(this.passengerName, passenger ?? "");
    this.passengerName.hidden = passenger === undefined;
    if (objective.kind !== this.lastObjectiveKind) {
      this.lastObjectiveKind = objective.kind;
      this.objectiveChip.dataset.kind = objective.kind;
    }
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
