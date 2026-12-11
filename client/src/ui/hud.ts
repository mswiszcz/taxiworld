import {
  FINAL_COUNTDOWN_SECONDS,
  LICENCE_GRADES,
  LIVE_EVENT_CONFIG,
  SLIPSTREAM,
  cabTierBonus,
  type CabTier,
  type ChaosOrbPhase,
  type FareRating,
  type HotPotatoItem,
  type ItemId,
  type LiveEventPhase,
  type PassengerKind,
} from "@taxiworld/shared";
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
import { MATCH_MENU, type MenuContext } from "../game/menuContext.ts";
import type { NitroView } from "../game/nitro.ts";
import type { MinimapMode } from "../game/minimapMode.ts";
import type { Objective } from "../game/objective.ts";
import { clockBonusLabel, tickToward } from "../game/presentation.ts";
import {
  comboTierOf,
  comboTierRank,
  ComboMeter,
  TipStack,
  type ComboTier,
  type TipEntry,
  type TipPanel,
} from "../game/tipStack.ts";
import type { MissionCard } from "../game/wallet.ts";
import { isTouchMode } from "../input/touchMode.ts";
import { el, setText } from "./dom.ts";
import { crownIcon, itemIcon } from "./icons.ts";
import { createMapLegend, updateMapLegend } from "./mapLegend.ts";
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
import { prefersReducedMotion, springAnimate } from "./spring.ts";

const TOAST_MS = 2600;
const NOTICE_SECONDS = 1.5;
const CLOCK_BONUS_SECONDS = 1.6;
const BURST_MS = 1600;
const NITRO_CELLS = 5;
const NO_FARE_COLOR = "#9aa0ab";
const REVERSED_GRADES = [...LICENCE_GRADES].reverse();
const COMBO_TIER_LABELS: Record<Exclude<ComboTier, "none">, string> = {
  warm: "Combo",
  fire: "On Fire!",
  overdrive: "Overdrive!",
  unstoppable: "Unstoppable!",
};

export type ToastTone = "good" | "bad" | "info";

export type HudShoutTone =
  "pickup" | "dropoff" | "item-common" | "item-uncommon" | "item-rare" | "bonus";

export interface HudShout {
  main: string;
  value?: string;
  tag?: string;
  sub?: string;
  icon?: SVGSVGElement;
  tone: HudShoutTone;
  durationMs?: number;
}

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
  slipstream?: { charge: number; active: boolean; remaining: number };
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
  passengerColor: string | undefined;
  passengerName: string | undefined;
  item: ItemId | null;
  board: readonly BoardRow[];
  boardShown: boolean;
  frozen?: boolean;
  boost: boolean;
  speedLines: number;
  tier?: CabTier | undefined;
  rushHour?: boolean | undefined;
  liveEvent?:
    | {
        icon: string;
        title: string;
        phase: LiveEventPhase;
        landmark: string;
        siteCount?: number;
        timeLeft: number;
        isHeist: boolean;
        isHotPotato?: boolean;
        hotPotatoJackpot?: number;
        hotPotatoes?: readonly { item: HotPotatoItem; jackpot: number }[];
        isTouristFlood?: boolean;
        isTourBus?: boolean;
        tourists?: number;
        nextTourStop?: { name: string; count: number; stopCount: number };
        fugitiveCount: number;
        color: string;
      }
    | undefined;
  chaosOrb?:
    | {
        icon: string;
        name: string;
        phase: ChaosOrbPhase;
        landmark: string;
        timeLeft: number;
        claimerName?: string;
        isClaimer?: boolean;
        claimerPerk: string;
        color: string;
      }
    | undefined;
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
  menu?: MenuContext;
  colorblind?: boolean;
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
  private readonly money = outlined("hud-panel-value");
  private readonly gradeLabel = el("span", { class: "hud-grade-pill" }, "D £75");
  private readonly gradeFill = el("span", { class: "hud-grade-fill" });
  private readonly coins = outlined("hud-panel-value");
  private readonly nitro = el("div", { class: "hud-nitro", hidden: true });
  private readonly nitroFills: HTMLElement[] = [];
  private readonly lastNitroCellTransforms = Array.from({ length: NITRO_CELLS }, () => "");
  private readonly nitroText = el("span", { class: "sr-only" });
  private nitroPercent = -1;
  private wasBoosting = false;
  private readonly slipstream = el("div", { class: "hud-slipstream", hidden: true });
  private readonly slipstreamLabel = el(
    "span",
    { class: "hud-slipstream-label ink" },
    "SLIPSTREAM",
  );
  private readonly slipstreamFill = el("span", { class: "hud-slipstream-fill" });
  private lastSlipstreamTransform = "";
  private lastSlipstreamLabel = "SLIPSTREAM";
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
  private readonly shoutIconSlot = el("span", { class: "hud-shout-icon-slot", hidden: true });
  private readonly shoutMain = el("span", { class: "hud-shout-main ink" });
  private readonly shoutValue = el("span", { class: "hud-shout-value ink", hidden: true });
  private readonly shoutTag = el("span", { class: "hud-shout-tag", hidden: true });
  private readonly shoutSub = el("span", { class: "hud-shout-sub ink", hidden: true });
  private readonly shoutNode = el(
    "div",
    { class: "hud-shout", hidden: true, "aria-hidden": "true" },
    el("div", { class: "hud-shout-head" }, this.shoutIconSlot, this.shoutMain, this.shoutValue),
    el("div", { class: "hud-shout-meta" }, this.shoutTag, this.shoutSub),
    el("span", { class: "hud-shout-streaks" }),
  );
  private shoutExitTimer: number | undefined;
  private shoutHideTimer: number | undefined;
  private readonly tipList = el("div", { class: "hud-tips", "aria-live": "polite" });
  private readonly tipNodes = new Map<number, HTMLElement>();
  private readonly tips = new TipStack();
  private readonly comboMeter = new ComboMeter();
  private readonly comboLabel = el(
    "span",
    { class: "hud-combo-label ink" },
    COMBO_TIER_LABELS.warm,
  );
  private readonly comboValue = el("span", { class: "hud-combo-value ink" });
  private readonly comboBurst = el("span", { class: "hud-combo-burst", "aria-hidden": "true" });
  private readonly comboFx = el(
    "span",
    { class: "hud-combo-fx", "aria-hidden": "true" },
    el("span", { class: "hud-combo-arc" }),
    ...Array.from({ length: 6 }, (_, i) =>
      el("span", { class: "hud-combo-mote", style: `--i:${i}` }),
    ),
  );
  private readonly comboFuseFill = el("span", { class: "hud-combo-fuse-fill" });
  private readonly combo = el(
    "div",
    { class: "hud-combo", hidden: true, "aria-hidden": "true" },
    this.comboBurst,
    el("div", { class: "hud-combo-main" }, this.comboLabel, this.comboValue, this.comboFx),
    el("span", { class: "hud-combo-fuse-track" }, this.comboFuseFill),
    el("span", { class: "hud-combo-streaks" }),
  );
  private shownCombo = 0;
  private shownComboTier: ComboTier = "none";
  private comboGen = 0;
  private lastFuseTransform = "";
  private readonly action = el(
    "div",
    { class: "hud-action" },
    this.shoutNode,
    this.combo,
    this.tipList,
  );
  private readonly bursts = el("div", { class: "hud-bursts", "aria-live": "assertive" });
  private readonly flightLayer = el("div", { class: "hud-flight-layer", "aria-hidden": "true" });
  private readonly banner = el("div", { class: "hud-banner", role: "status", hidden: true });
  private readonly eventBanner = el("div", { class: "hud-event", role: "status", hidden: true });
  private readonly chaosBanner = el("div", { class: "hud-chaos", role: "status", hidden: true });
  private readonly boostBadge = el("span", { class: "hud-boost-badge ink", hidden: true });
  private readonly streakBadge = el("span", { class: "hud-streak-badge ink", hidden: true });
  private readonly speedLines = el("div", {
    class: "hud-speedlines",
    "aria-hidden": "true",
    hidden: true,
  });
  private readonly cameraFlashNode = el("div", {
    class: "hud-camera-flash",
    "aria-hidden": "true",
    hidden: true,
  });
  private cameraFlashTimer: number | undefined;
  private readonly endPulse = el("div", {
    class: "hud-end-pulse",
    "aria-hidden": "true",
    hidden: true,
  });
  private readonly endCountdownKicker = el("span", { class: "hud-end-countdown-kicker ink" });
  private readonly endCountdownDigit = el("span", { class: "hud-end-countdown-digit ink" });
  private readonly endCountdown = el(
    "div",
    { class: "hud-end-countdown", "aria-hidden": "true", hidden: true },
    this.endCountdownKicker,
    this.endCountdownDigit,
  );
  private readonly flightPill = el("div", {
    class: "hud-flight-pill ink",
    "aria-hidden": "true",
    hidden: true,
  });
  private endCountdownStep = -1;
  private timeUpUntil = 0;
  private readonly minimap: HTMLElement;
  private readonly mapLegend: HTMLElement;
  readonly modal: ModalLayer;
  private readonly timers = new Set<number>();
  private now = 0;
  private shownMoney = 0;
  private shownCoins = 0;
  private lastGradeText = "";
  private lastGradeTransform = "";
  private lastSpeedLines = "";
  private lastMissionTransform = "";
  private lastFareTransform = "";
  private lastFareRating = "";
  private lastFarePassenger: string | undefined;
  private lastObjectiveKind = "";
  private lastStreakTier: CabTier = "plain";
  private anchorX = 0;
  private anchorY = 0;
  private lastBurstTransform = "";

  constructor(options: HudOptions) {
    this.modal = new ModalLayer(options.menu ?? MATCH_MENU, options.attribution);
    this.mapLegend = createMapLegend(options.colorblind ?? false);
    this.speedometer = new Speedometer();
    this.buildNitro();
    this.slipstream.append(
      this.slipstreamLabel,
      el("span", { class: "hud-slipstream-track" }, this.slipstreamFill),
    );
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
    this.minimap = el(
      "div",
      { class: "hud-minimap" },
      options.minimap,
      el(
        "span",
        { class: "hud-minimap-compass", "aria-hidden": "true" },
        el("span", { class: "hud-minimap-north" }, "N"),
      ),
      this.mapLegend,
    );
    this.root = el(
      "div",
      { class: "hud" },
      this.speedLines,
      this.cameraFlashNode,
      this.endPulse,
      options.tags,
      this.banner,
      this.endCountdown,
      el("div", { class: "hud-banners" }, this.eventBanner, this.chaosBanner),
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
        this.streakBadge,
        el(
          "div",
          { class: "hud-panel hud-money", "aria-label": "Money" },
          el("span", { class: "hud-panel-label ink" }, "Earned"),
          this.money,
          el(
            "div",
            { class: "hud-grade-mini", title: "Progress toward next Licence Grade" },
            this.gradeLabel,
            el("span", { class: "hud-grade-track" }, this.gradeFill),
          ),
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
      this.slipstream,
      this.item,
      this.prompt,
      this.flightPill,
      this.bursts,
      this.toasts,
      this.minimap,
      el("p", { class: "hud-attribution" }, shortAttribution(options.attribution)),
      this.flightLayer,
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
    this.timerPanel.classList.toggle(
      "is-low",
      frame.onShift && frame.timeLeft <= PANIC_ENTER_SECONDS,
    );
    this.timerPanel.classList.toggle("is-frozen", frame.frozen);
    if (frame.onShift && frame.timeLeft > 0 && frame.timeLeft <= FINAL_COUNTDOWN_SECONDS) {
      const digit = Math.min(FINAL_COUNTDOWN_SECONDS, Math.max(1, Math.ceil(frame.timeLeft)));
      this.timeUpUntil = 0;
      this.renderEndCountdown(digit, "FINAL SECONDS", String(digit));
    } else if (this.now < this.timeUpUntil) {
      this.endPulse.hidden = true;
    } else {
      this.clearEndCountdown();
    }
    this.shownMoney = tickToward(this.shownMoney, frame.money, dt);
    setText(this.money, formatMoney(this.shownMoney));
    this.money.classList.toggle("is-ticking", this.shownMoney < frame.money);
    this.renderGradeProgress(frame.money);
    this.shownCoins = tickToward(this.shownCoins, frame.wallet, dt);
    setText(this.coins, formatCoins(Math.floor(this.shownCoins)));
    this.coins.classList.toggle("is-ticking", this.shownCoins < frame.wallet);
    setText(this.rank, frame.onShift ? formatRank(frame.rank, frame.ranked) : "Off shift");
    setText(
      this.record,
      `${frame.fares} fare${frame.fares === 1 ? "" : "s"} · ${frame.poaches} poach${frame.poaches === 1 ? "" : "es"}`,
    );
    this.speedometer.update(frame.mph, frame.boost, dt);
    this.renderNitro(frame.nitro);
    this.renderSlipstream(frame.onShift ? frame.slipstream : undefined);
    this.renderMission(frame.onShift ? frame.mission : undefined);
    this.renderFare(frame.fare);
    this.renderObjective(frame.objective, frame.passengerColor, frame.passengerName);
    this.renderItem(frame.item);
    this.boardWrap.hidden = !frame.boardShown;
    this.renderBoard(frame.board);
    this.renderTips();
    this.renderCombo();
    this.applySpeedLines(frame.speedLines, frame.boost);
    this.root.classList.toggle("is-rush-hour", Boolean(frame.rushHour));
    const tier = frame.tier ?? "plain";
    const bonus = cabTierBonus(tier);
    this.streakBadge.hidden = !frame.onShift || bonus <= 0;
    if (frame.onShift && bonus > 0) {
      setText(this.streakBadge, `${tier.toUpperCase()} +${Math.round(bonus * 100)}%`);
      this.streakBadge.dataset.tier = tier;
      if (tier !== this.lastStreakTier) {
        springAnimate(
          this.streakBadge,
          (s) => ({
            transform: `skewX(var(--slant)) scale(${(0.75 + s * 0.25).toFixed(3)})`,
          }),
          { duration: 340, stiffness: 380, damping: 14 },
        );
      }
    }
    this.lastStreakTier = tier;
    this.eventBanner.hidden = !frame.liveEvent;
    if (frame.liveEvent) {
      const ev = frame.liveEvent;
      const secs = Math.max(1, Math.ceil(ev.timeLeft));
      const where = (ev.siteCount ?? 1) > 1 ? `${ev.siteCount} SITES` : ev.landmark;
      this.eventBanner.classList.toggle("is-heist", ev.isHeist);
      this.eventBanner.classList.toggle("is-hot-potato", Boolean(ev.isHotPotato));
      this.eventBanner.classList.toggle("is-tourist-flood", Boolean(ev.isTouristFlood));
      this.eventBanner.style.borderColor = ev.color;
      let text: string;
      if (ev.phase === "telegraph") {
        text = `${ev.icon} ${ev.title.toUpperCase()} · ${where} · IN ${secs}s`;
      } else if (ev.isTouristFlood) {
        if (ev.isTourBus) {
          const load = ev.tourists ?? 0;
          const cap = LIVE_EVENT_CONFIG.tourBusCapacity;
          if (ev.nextTourStop) {
            text = `🚌 TOUR BUS · ${load}/${cap} ABOARD · NEXT: ${ev.nextTourStop.name.toUpperCase()} (×${ev.nextTourStop.count})`;
          } else {
            text = `🚌 TOUR BUS · ${load}/${cap} ABOARD · SWEEP PAST CYAN TOURISTS!`;
          }
        } else if (ev.timeLeft > 0) {
          text = `🚌 TOURIST FLOOD · HIT A RED BUS PORTAL · ${secs}s`;
        } else {
          text = `🚌 TOURIST FLOOD · DOUBLE-DECKERS ON ROUTE!`;
        }
      } else if (ev.isHotPotato && ev.hotPotatoes && ev.hotPotatoes.length >= 2) {
        const minister = ev.hotPotatoes.find((hp) => hp.item === "minister");
        const briefcase = ev.hotPotatoes.find((hp) => hp.item === "briefcase");
        const m = minister?.jackpot ?? ev.hotPotatoes[0]!.jackpot;
        const b = briefcase?.jackpot ?? ev.hotPotatoes[1]!.jackpot;
        text = `🔥 MINISTER £${m} · BRIEFCASE £${b} · REUNITE BOTH!`;
      } else if (ev.isHotPotato && ev.hotPotatoes && ev.hotPotatoes.length === 1) {
        const only = ev.hotPotatoes[0]!;
        const tag = only.item === "briefcase" ? "💼 BRIEFCASE" : "🎩 MINISTER";
        text = `${tag} LIVE · £${only.jackpot} JACKPOT!`;
      } else if (ev.isHotPotato && ev.hotPotatoJackpot !== undefined) {
        text = `${ev.icon} HOT POTATO LIVE · £${ev.hotPotatoJackpot} JACKPOT!`;
      } else if (ev.isHotPotato) {
        text = `${ev.icon} MINISTER & BRIEFCASE · ${where} · ${secs}s`;
      } else if (ev.isHeist && ev.timeLeft <= 0 && ev.fugitiveCount > 0) {
        const noun = ev.fugitiveCount === 1 ? "FUGITIVE" : "FUGITIVES";
        text = `${ev.icon} HEIST CHASE LIVE · ${ev.fugitiveCount} ${noun} WANTED!`;
      } else if (ev.isHeist) {
        const wanted = ev.fugitiveCount > 0 ? ` · ${ev.fugitiveCount} WANTED` : "";
        text = `${ev.icon} ${ev.title.toUpperCase()} · ${where} · ${secs}s${wanted}`;
      } else {
        text = `${ev.icon} ${ev.title.toUpperCase()} · ${where} · 3× FARES · ${secs}s`;
      }
      setText(this.eventBanner, text);
    }
    this.chaosBanner.hidden = !frame.chaosOrb;
    if (frame.chaosOrb) {
      const orb = frame.chaosOrb;
      const secs = Math.max(1, Math.ceil(orb.timeLeft));
      this.chaosBanner.classList.toggle("is-windup", orb.phase === "windup");
      this.chaosBanner.style.borderColor = orb.color;
      let text: string;
      if (orb.phase === "telegraph") {
        text = `${orb.icon} ${orb.name.toUpperCase()} at ${orb.landmark} in ${secs}s`;
      } else if (orb.phase === "active") {
        text = `${orb.icon} ${orb.name.toUpperCase()} LIVE at ${orb.landmark} · ${secs}s`;
      } else if (orb.phase === "windup") {
        const who = orb.isClaimer ? "YOU" : (orb.claimerName ?? "Rival");
        text = `${orb.icon} ${who} GRABBED ${orb.name.toUpperCase()} — BRACE IN ${secs}s!`;
      } else {
        text = orb.isClaimer
          ? `${orb.icon} ${orb.name.toUpperCase()} · ${orb.claimerPerk} active · ${secs}s`
          : `${orb.icon} ${orb.name.toUpperCase()} ACTIVE · ${secs}s`;
      }
      setText(this.chaosBanner, text);
    }
    const boostShifts = frame.coinBoost ?? 0;
    this.boostBadge.hidden = boostShifts <= 0;
    if (boostShifts > 0) setText(this.boostBadge, `2× (${boostShifts})`);
  }

  setMaxMph(maxMph: number): void {
    this.speedometer.setMax(maxMph);
  }

  impulseSpeedo(velocity: number): void {
    this.speedometer.impulse(velocity);
  }

  shout(spec: HudShout): void {
    this.clearTimer(this.shoutExitTimer);
    this.clearTimer(this.shoutHideTimer);
    this.shoutExitTimer = undefined;
    this.shoutHideTimer = undefined;

    this.shoutNode.classList.remove("is-exit");
    this.shoutNode.dataset.tone = spec.tone;
    setText(this.shoutMain, spec.main);
    const val = spec.value ?? "";
    setText(this.shoutValue, val);
    this.shoutValue.hidden = val === "";
    const tag = spec.tag ?? "";
    setText(this.shoutTag, tag);
    this.shoutTag.hidden = tag === "";
    const sub = spec.sub ?? "";
    setText(this.shoutSub, sub);
    this.shoutSub.hidden = sub === "";
    if (spec.icon) {
      this.shoutIconSlot.replaceChildren(spec.icon);
      this.shoutIconSlot.hidden = false;
    } else {
      this.shoutIconSlot.replaceChildren();
      this.shoutIconSlot.hidden = true;
    }
    this.shoutNode.hidden = false;

    springAnimate(
      this.shoutNode,
      (s) => ({
        opacity: Math.min(1, s * 2.4),
        transform: `rotate(${(-8 + s * 3).toFixed(2)}deg) translateX(${((1 - s) * -36).toFixed(1)}px) scale(${(0.75 + s * 0.25).toFixed(3)})`,
      }),
      { duration: 420, stiffness: 320, damping: 16 },
    );

    this.shoutExitTimer = this.schedule(() => {
      this.shoutNode.classList.add("is-exit");
      this.shoutHideTimer = this.schedule(() => {
        this.shoutNode.hidden = true;
        this.shoutNode.classList.remove("is-exit");
      }, 240);
    }, spec.durationMs ?? 2300);
  }

  flyDropoffRewards(
    rating: FareRating,
    timeBonus: number,
    onCoinArrive?: (step: number) => void,
    onTimeArrive?: () => void,
  ): void {
    if (prefersReducedMotion() || typeof this.flightLayer.animate !== "function") {
      onCoinArrive?.(0);
      if (timeBonus > 0) onTimeArrive?.();
      return;
    }
    const coinCount = rating === "speedy" ? 10 : rating === "normal" ? 6 : 3;
    for (let i = 0; i < coinCount; i++) {
      this.flyChip("coin", "£", this.money, 90 + i * 48, () => {
        springAnimate(
          this.money,
          (s) => ({
            transform: `scale(${(1 + (1 - Math.abs(1 - s)) * 0.24).toFixed(3)})`,
          }),
          { duration: 280, stiffness: 380, damping: 14 },
        );
        onCoinArrive?.(i);
      });
    }
    if (timeBonus > 0) {
      this.flyChip("time", `+${Math.round(timeBonus)}s`, this.timerPanel, 200, () => {
        restart(this.timerPanel, "is-impact");
        onTimeArrive?.();
      });
    }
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

  cameraFlash(): void {
    this.clearTimer(this.cameraFlashTimer);
    this.cameraFlashNode.hidden = false;
    restart(this.cameraFlashNode, "is-flashing");
    this.cameraFlashTimer = this.schedule(() => {
      this.cameraFlashNode.hidden = true;
      this.cameraFlashNode.classList.remove("is-flashing");
      this.cameraFlashTimer = undefined;
    }, 340);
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
    this.schedule(() => toast.remove(), TOAST_MS);
  }

  setMapMode(mode: MinimapMode): void {
    this.root.dataset.map = mode;
    this.mapLegend.hidden = mode !== "full";
  }

  setColorblind(on: boolean): void {
    updateMapLegend(this.mapLegend, on);
  }

  setPodiumMode(active: boolean, flying = false): void {
    this.root.classList.toggle("is-podium", active);
    this.root.classList.toggle("is-podium-flight", active && flying);
  }

  showTimeUp(now: number, durationSeconds = 0.85): void {
    this.now = Math.max(this.now, now);
    this.timeUpUntil = this.now + durationSeconds;
    this.renderEndCountdown(0, "TIME'S UP!", "0");
  }

  tickPodium(now: number): void {
    this.now = Math.max(this.now, now);
    if (!this.endCountdown.hidden && this.now >= this.timeUpUntil) {
      this.clearEndCountdown();
    }
  }

  clearEndCountdown(): void {
    this.timeUpUntil = 0;
    this.endCountdownStep = -1;
    this.endCountdown.hidden = true;
    this.endCountdown.classList.remove("is-pop");
    this.endPulse.hidden = true;
    this.endPulse.classList.remove("is-beat");
  }

  setFlightPill(text: string | undefined): void {
    this.flightPill.hidden = !text;
    if (text) setText(this.flightPill, text);
  }

  setFlightSpeedLines(level: number, boost: boolean): void {
    this.applySpeedLines(level, boost);
  }

  clearSpeedLines(): void {
    this.applySpeedLines(0, false);
  }

  private renderEndCountdown(step: number, kicker: string, digit: string): void {
    this.endCountdown.hidden = false;
    this.endCountdown.dataset.step = String(step);
    if (step === this.endCountdownStep) return;
    this.endCountdownStep = step;
    setText(this.endCountdownKicker, kicker);
    setText(this.endCountdownDigit, digit);
    if (!prefersReducedMotion()) restart(this.endCountdown, "is-pop");
    if (step > 0) {
      this.endPulse.hidden = false;
      this.endPulse.style.setProperty(
        "--urgency",
        ((FINAL_COUNTDOWN_SECONDS + 1 - step) / FINAL_COUNTDOWN_SECONDS).toFixed(2),
      );
      if (!prefersReducedMotion()) restart(this.endPulse, "is-beat");
    } else {
      this.endPulse.hidden = true;
      this.endPulse.classList.remove("is-beat");
    }
  }

  private applySpeedLines(level: number, boost: boolean): void {
    const clamped = Math.max(0, Math.min(1, level));
    const shown = clamped > 0;
    this.speedLines.hidden = !shown;
    if (!shown) {
      if (this.lastSpeedLines !== "") {
        this.lastSpeedLines = "";
        this.speedLines.style.setProperty("--lines", "0");
      }
      this.speedLines.classList.remove("is-boost");
      return;
    }
    const lines = clamped.toFixed(2);
    if (lines !== this.lastSpeedLines) {
      this.lastSpeedLines = lines;
      this.speedLines.style.setProperty("--lines", lines);
    }
    this.speedLines.classList.toggle("is-boost", boost);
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
    if (panel.combo > 0) {
      this.comboGen += 1;
      this.comboMeter.record(panel.combo, this.now);
    }
    const existing = this.tipNodes.get(entry.id);
    if (existing) {
      this.fillTip(existing, entry);
      restart(existing, "is-bump");
      springAnimate(
        existing,
        (s) => ({
          transform: `rotate(-5deg) translateX(${((1 - s) * -28).toFixed(1)}px) scale(${(0.85 + s * 0.15).toFixed(3)})`,
        }),
        { duration: 320, stiffness: 340, damping: 15 },
      );
    }
    this.renderTips();
    this.renderCombo();
  }

  resetCombo(shatter = false): void {
    this.comboGen += 1;
    const gen = this.comboGen;
    if (
      shatter &&
      this.shownCombo > 1 &&
      !prefersReducedMotion() &&
      typeof this.comboLabel.animate === "function"
    ) {
      this.comboLabel.animate(
        [
          { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
          { transform: "translate(-22px, 18px) rotate(-18deg)", opacity: 0 },
        ],
        { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)", fill: "none" },
      );
      this.comboValue.animate(
        [
          { transform: "translate(0,0) rotate(0deg) scale(1)", opacity: 1 },
          { transform: "translate(24px, 28px) rotate(22deg) scale(0.7)", opacity: 0 },
        ],
        { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.4, 1)", fill: "none" },
      );
      this.schedule(() => {
        if (gen !== this.comboGen) return;
        this.clearShownCombo();
      }, 390);
      return;
    }
    this.clearShownCombo();
  }

  private clearShownCombo(): void {
    this.comboMeter.reset();
    this.shownCombo = 0;
    this.shownComboTier = "none";
    this.combo.hidden = true;
    this.combo.classList.remove("is-tier-up", "is-bump");
    delete this.combo.dataset.heat;
    setText(this.comboLabel, COMBO_TIER_LABELS.warm);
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
    this.schedule(() => burst.remove(), BURST_MS);
  }

  showResults(
    results: ResultsCard,
    actions: MenuActions,
    cues: ResultsCues,
    extras: ResultsExtras = {},
    buttons?: HTMLElement[],
  ): void {
    const touch = isTouchMode();
    const againText = results.hotShift ? "Retry Hot Shift" : "Next round!";
    const again = el(
      "button",
      { type: "button", class: "btn btn-primary" },
      el("span", {}, againText),
      !touch && el("span", { class: "results-keycap", "aria-hidden": "true" }, "ENTER"),
    );
    const exit = el("button", { type: "button", class: "btn" }, "Garage");
    again.addEventListener("click", actions.resume);
    exit.addEventListener("click", actions.exit);
    const view = resultsView(results, buttons ?? [again, exit], cues, extras);
    this.modal.show(view.card, view.focus, view.dispose, {
      podium: Boolean(results.podium && results.podium.length > 0),
      results: true,
    });
  }

  dispose(): void {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.flightLayer.replaceChildren();
  }

  private schedule(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private clearTimer(id: number | undefined): void {
    if (id === undefined) return;
    clearTimeout(id);
    this.timers.delete(id);
  }

  private flyChip(
    kind: "coin" | "time",
    text: string,
    targetNode: HTMLElement,
    delayMs: number,
    onArrive: () => void,
  ): void {
    const stageRect = this.root.getBoundingClientRect();
    const targetRect = targetNode.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height || !targetRect.width) {
      this.schedule(onArrive, delayMs);
      return;
    }
    const anchorInBounds =
      this.anchorX > 40 &&
      this.anchorX < stageRect.width - 40 &&
      this.anchorY > 60 &&
      this.anchorY < stageRect.height - 40;
    const baseStartX = anchorInBounds ? this.anchorX : stageRect.width * 0.48;
    const baseStartY = anchorInBounds ? this.anchorY : stageRect.height * 0.64;
    const startX = baseStartX + (Math.random() - 0.5) * stageRect.width * 0.1;
    const startY = baseStartY + (Math.random() - 0.5) * stageRect.height * 0.06;
    const endX = targetRect.left - stageRect.left + targetRect.width * 0.5;
    const endY = targetRect.top - stageRect.top + targetRect.height * 0.5;
    const ctrlX = (startX + endX) * 0.5 - (80 + Math.random() * 90);
    const ctrlY = Math.min(startY, endY) - (45 + Math.random() * 65);

    this.schedule(() => {
      const chip = el(
        "div",
        { class: `fly-chip ${kind === "coin" ? "fly-coin" : "fly-time ink"}` },
        text,
      );
      this.flightLayer.append(chip);
      if (typeof chip.animate !== "function") {
        chip.remove();
        onArrive();
        return;
      }
      const samples = 16;
      const frames: Keyframe[] = [];
      for (let i = 0; i <= samples; i++) {
        const raw = i / samples;
        const t = 1 - Math.pow(1 - raw, 2.2);
        const inv = 1 - t;
        const x = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
        const y = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;
        const scale = raw < 0.25 ? 0.55 + (raw / 0.25) * 0.6 : 1.15 - raw * 0.35;
        const rot = (1 - raw) * (kind === "coin" ? 280 : -18);
        frames.push({
          transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${scale.toFixed(2)}) rotate(${rot.toFixed(0)}deg)`,
          opacity: raw > 0.85 ? (1 - raw) / 0.15 : 1,
        });
      }
      const anim = chip.animate(frames, { duration: 540, easing: "linear", fill: "forwards" });
      anim.onfinish = () => {
        chip.remove();
        onArrive();
      };
      anim.oncancel = () => {
        chip.remove();
      };
    }, delayMs);
  }

  private setBoardOpen(open: boolean): void {
    this.boardOpen = open;
    this.board.hidden = !open;
    this.boardToggle.setAttribute("aria-expanded", String(open));
  }

  private buildNitro(): void {
    const cells = el("div", { class: "hud-nitro-cells", "aria-hidden": "true" });
    for (let i = 0; i < NITRO_CELLS; i++) {
      const fill = el("span", { class: "hud-nitro-cell-fill" });
      this.nitroFills.push(fill);
      cells.append(el("span", { class: "hud-nitro-cell" }, fill));
    }
    this.nitro.append(
      el("span", { class: "hud-nitro-label ink", "aria-hidden": "true" }, "Nitro"),
      cells,
      this.nitroText,
    );
  }

  private renderGradeProgress(money: number): void {
    const nextIdx = REVERSED_GRADES.findIndex((g) => money < g.minMoney);
    let label: string;
    let pct: number;
    if (nextIdx >= 0) {
      const next = REVERSED_GRADES[nextIdx]!;
      const floor = REVERSED_GRADES[nextIdx - 1]?.minMoney ?? 0;
      const span = Math.max(1, next.minMoney - floor);
      pct = Math.max(0, Math.min(1, (money - floor) / span));
      label = `${next.grade} £${next.minMoney}`;
    } else {
      pct = 1;
      label = "GRADE S!";
    }
    if (label !== this.lastGradeText) {
      this.lastGradeText = label;
      setText(this.gradeLabel, label);
    }
    const transform = `scaleX(${pct.toFixed(3)})`;
    if (transform !== this.lastGradeTransform) {
      this.lastGradeTransform = transform;
      this.gradeFill.style.transform = transform;
    }
  }

  private renderNitro(nitro: NitroView | undefined): void {
    this.nitro.hidden = !nitro;
    if (!nitro) {
      this.wasBoosting = false;
      return;
    }
    if (!this.wasBoosting && nitro.boosting) {
      this.speedometer.impulse(28);
    }
    this.wasBoosting = nitro.boosting;

    for (let i = 0; i < NITRO_CELLS; i++) {
      const fill = Math.max(0, Math.min(1, nitro.shown * NITRO_CELLS - i));
      const transform = `scaleX(${fill.toFixed(3)})`;
      if (transform !== this.lastNitroCellTransforms[i]) {
        this.lastNitroCellTransforms[i] = transform;
        this.nitroFills[i]!.style.setProperty("transform", transform);
      }
    }
    this.nitro.classList.toggle("is-low", !nitro.ready);
    this.nitro.classList.toggle("is-burning", nitro.boosting);
    if (nitro.refilled) restart(this.nitro, "is-refill");
    const percent = Math.round(nitro.shown * 10) * 10;
    if (percent === this.nitroPercent) return;
    this.nitroPercent = percent;
    setText(this.nitroText, `Nitro: ${percent}%`);
  }

  private renderSlipstream(
    slip: { charge: number; active: boolean; remaining: number } | undefined,
  ): void {
    const shown = Boolean(slip && (slip.active || slip.charge > 0.02));
    this.slipstream.hidden = !shown;
    if (!shown || !slip) return;
    const pct = slip.active
      ? Math.max(0, Math.min(1, slip.remaining / SLIPSTREAM.slingshotSeconds))
      : Math.max(0, Math.min(1, slip.charge));
    const label = slip.active ? "SLINGSHOT +20%" : "SLIPSTREAM";
    if (label !== this.lastSlipstreamLabel) {
      this.lastSlipstreamLabel = label;
      setText(this.slipstreamLabel, label);
    }
    const transform = `scaleX(${pct.toFixed(3)})`;
    if (transform !== this.lastSlipstreamTransform) {
      this.lastSlipstreamTransform = transform;
      this.slipstreamFill.style.setProperty("transform", transform);
    }
    this.slipstream.classList.toggle("is-slingshot", slip.active);
    this.slipstream.classList.toggle("is-peaking", !slip.active && pct >= 0.72);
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
      springAnimate(
        node,
        (s) => ({
          transform: `rotate(-5deg) translateX(${((1 - s) * -28).toFixed(1)}px) scale(${(0.85 + s * 0.15).toFixed(3)})`,
        }),
        { duration: 320, stiffness: 340, damping: 15 },
      );
    }
  }

  private fillTip(node: HTMLElement, entry: TipEntry): void {
    node.dataset.kind = entry.key;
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
    if (combo !== this.shownCombo) {
      const prev = this.shownCombo;
      const prevTier = this.shownComboTier;
      const tier = comboTierOf(combo);
      this.shownCombo = combo;
      this.shownComboTier = tier;
      this.combo.hidden = combo === 0;
      if (combo > 0 && tier !== "none") {
        this.combo.dataset.heat = tier;
        setText(this.comboLabel, COMBO_TIER_LABELS[tier]);
        setText(this.comboValue, `×${combo}`);
        const tieredUp = comboTierRank(tier) > comboTierRank(prevTier) && tier !== "warm";
        if (tieredUp) {
          springAnimate(
            this.combo,
            (s) => ({
              transform: `rotate(-5deg) scale(${(0.62 + s * 0.38).toFixed(3)})`,
            }),
            { duration: 460, stiffness: 390, damping: 12 },
          );
          restart(this.combo, "is-tier-up");
          restart(this.combo, "is-bump");
        } else if (combo > prev) {
          springAnimate(
            this.combo,
            (s) => ({
              transform: `rotate(-5deg) scale(${(0.75 + s * 0.25).toFixed(3)})`,
            }),
            { duration: 360, stiffness: 360, damping: 14 },
          );
          restart(this.combo, "is-bump");
        }
      } else {
        this.combo.classList.remove("is-tier-up", "is-bump");
        delete this.combo.dataset.heat;
        setText(this.comboLabel, COMBO_TIER_LABELS.warm);
      }
    }
    if (combo === 0) return;
    const frac = this.comboMeter.remaining(this.now);
    const fuseTransform = `scaleX(${frac.toFixed(3)})`;
    if (fuseTransform !== this.lastFuseTransform) {
      this.lastFuseTransform = fuseTransform;
      this.comboFuseFill.style.transform = fuseTransform;
    }
    this.combo.classList.toggle("is-fuse-low", frac < 0.3);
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
            el("kbd", { class: "hud-item-key" }, "E / Y"),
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
