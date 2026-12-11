import { LIVE_EVENTS, type FareRating } from "@taxiworld/shared";
import type { CeremonyBeat } from "../game/ceremony.ts";
import { formatMoney, ratingLabel, spokenCoins } from "../game/format.ts";
import {
  CalloutQueue,
  countUp,
  type BreakdownRow,
  type DropoffBreakdown,
} from "../game/presentation.ts";
import { el, setText } from "./dom.ts";

export type Callout =
  | {
      kind: "dropoff";
      breakdown: DropoffBreakdown;
      seconds: number;
      priority: number;
    }
  | { kind: "mission"; text: string; reward: number; seconds: number; priority: number };

const DROPOFF_SECONDS = 3;
const MISSION_SECONDS = 2.2;
const ROW_START = 0.35;
const ROW_STEP = 0.28;
const ROW_COUNT = 0.45;
const TOTAL_COUNT = 0.6;

export function dropoffCallout(breakdown: DropoffBreakdown): Callout {
  return { kind: "dropoff", breakdown, seconds: DROPOFF_SECONDS, priority: 2 };
}

export function missionCallout(text: string, reward: number): Callout {
  return { kind: "mission", text, reward, seconds: MISSION_SECONDS, priority: 1 };
}

function rowValue(row: BreakdownRow, amount: number): string {
  const sign = amount < 0 ? "−" : "+";
  const size = Math.abs(amount);
  return row.unit === "money" ? `${sign}${formatMoney(size)}` : `${sign}${Math.round(size)} s`;
}

function dropoffHeroTitle(rating: FareRating): string {
  if (rating === "speedy") return "SPEEDY DROP-OFF!";
  if (rating === "normal") return "GREAT DROP-OFF!";
  return "MADE IT!";
}

interface Counter {
  node: HTMLElement;
  row: BreakdownRow;
  at: number;
  seconds: number;
}

export class Callouts {
  readonly root = el("div", { class: "callouts", "aria-hidden": "true" });
  readonly live = el("div", { class: "sr-only", "aria-live": "assertive", role: "status" });
  private readonly queue = new CalloutQueue<Callout>();
  private readonly countdown = el("div", { class: "countdown" });
  private readonly stage = el("div", { class: "callout-stage" });
  private beatKey = "";
  private shownId = 0;
  private counters: Counter[] = [];
  private totalPanel: HTMLElement | undefined;
  private totalValue: HTMLElement | undefined;
  private totalDoneAt = 0;
  private totalSlammed = false;

  constructor() {
    this.root.append(this.countdown, this.stage);
  }

  push(callout: Callout, now: number): void {
    this.queue.push(callout, now);
  }

  beat(beat: CeremonyBeat | undefined, key: number): void {
    const next = beat ? `${key}:${beat.index}` : "";
    if (next === this.beatKey) return;
    this.beatKey = next;
    if (!beat) {
      this.countdown.replaceChildren();
      return;
    }
    this.countdown.replaceChildren(
      el("span", { class: `countdown-beat ink${beat.go ? " is-go" : ""}` }, beat.label),
    );
    this.announce(beat.go ? "Go!" : beat.label);
  }

  update(now: number): void {
    const active = this.queue.current(now);
    if (!active) {
      if (this.shownId !== 0) this.resetActive();
      return;
    }
    if (active.id !== this.shownId) {
      this.shownId = active.id;
      this.stage.replaceChildren(this.render(active.callout));
    }
    const elapsed = now - active.started;
    for (const counter of this.counters) {
      const amount = countUp(counter.row.amount, elapsed - counter.at, counter.seconds);
      setText(counter.node, rowValue(counter.row, amount));
      counter.node.parentElement?.classList.toggle("is-shown", elapsed >= counter.at);
    }
    if (!this.totalSlammed && this.totalValue && elapsed >= this.totalDoneAt) {
      this.totalSlammed = true;
      this.totalValue.classList.add("is-slammed");
      this.totalPanel?.classList.add("is-sheen");
    }
  }

  clear(): void {
    this.queue.clear();
    this.beat(undefined, 0);
    this.resetActive();
  }

  private resetActive(): void {
    this.stage.replaceChildren();
    this.shownId = 0;
    this.counters = [];
    this.totalPanel = undefined;
    this.totalValue = undefined;
    this.totalDoneAt = 0;
    this.totalSlammed = false;
  }

  private render(callout: Callout): HTMLElement {
    this.counters = [];
    this.totalPanel = undefined;
    this.totalValue = undefined;
    this.totalDoneAt = 0;
    this.totalSlammed = false;

    if (callout.kind === "mission") {
      this.announce(`Mission complete! ${callout.text}. Plus ${spokenCoins(callout.reward)}`);
      return el(
        "div",
        { class: "callout callout-mission" },
        el("div", { class: "callout-title ink" }, "MISSION"),
        el(
          "div",
          { class: "callout-sub" },
          el("span", { class: "callout-quote ink" }, `+${spokenCoins(callout.reward)}`),
          el("span", { class: "callout-to ink" }, callout.text),
        ),
      );
    }
    const { breakdown } = callout;
    const rating = ratingLabel(breakdown.rating);
    const badges: HTMLElement[] = [];
    let eventSpeech = "";
    if (breakdown.role === "arrested") {
      badges.push(
        el("span", { class: "callout-badge callout-badge-police ink" }, "🚔 BOOKING BOUNTY!"),
      );
      eventSpeech = ". Booking bounty!";
    } else if (breakdown.role === "hotPotato") {
      badges.push(
        el(
          "span",
          { class: "callout-badge callout-badge-hot-potato ink" },
          breakdown.reunionBonus && breakdown.reunionBonus > 0
            ? "🔥🔥 REUNION JACKPOT!"
            : "🔥 HOT POTATO!",
        ),
      );
      eventSpeech =
        breakdown.reunionBonus && breakdown.reunionBonus > 0
          ? ". Reunion jackpot!"
          : ". Hot Potato jackpot!";
    } else if (breakdown.role === "robber") {
      badges.push(
        el("span", { class: "callout-badge callout-badge-heist ink" }, "🚨 3.5× GETAWAY!"),
      );
      eventSpeech = ". 3.5 times getaway payday!";
    } else if (breakdown.event) {
      const spec = LIVE_EVENTS[breakdown.event];
      badges.push(
        el(
          "span",
          { class: "callout-badge callout-badge-event ink" },
          `${spec.icon} 3× ${spec.short}!`,
        ),
      );
      eventSpeech = `. 3 times ${spec.title}!`;
    }
    if (breakdown.comboMult && breakdown.comboMult > 1) {
      const shown = Number(breakdown.comboMult.toFixed(2));
      badges.push(
        el("span", { class: "callout-badge callout-badge-combo ink" }, `×${shown} COMBO!`),
      );
    }
    this.announce(
      `Drop-off complete! ${rating}. Earned ${formatMoney(breakdown.total)}${eventSpeech}`,
    );
    const rows = breakdown.rows.map((row, index) =>
      this.counterRow(row, ROW_START + index * ROW_STEP, ROW_COUNT, "callout-row"),
    );
    const totalAt = ROW_START + breakdown.rows.length * ROW_STEP;
    const total = this.counterRow(
      { label: "Total", amount: breakdown.total, unit: "money" },
      totalAt,
      TOTAL_COUNT,
      "callout-row callout-total",
    );
    this.totalDoneAt = totalAt + TOTAL_COUNT;
    this.totalValue = this.counters[this.counters.length - 1]?.node;
    const panel = el("div", { class: "callout-panel" }, ...rows, total);
    this.totalPanel = panel;

    const timeRow = breakdown.rows.find((row) => row.unit === "seconds");
    const stampText =
      timeRow && timeRow.amount > 0 ? `${rating} · +${Math.round(timeRow.amount)}s` : rating;

    return el(
      "div",
      { class: `callout callout-dropoff rating-${breakdown.rating}` },
      el(
        "div",
        { class: "dropoff-hero" },
        el("span", { class: "dropoff-sunburst", "aria-hidden": "true" }),
        el("span", { class: "dropoff-shockwave", "aria-hidden": "true" }),
        el("div", { class: "dropoff-hero-title ink" }, dropoffHeroTitle(breakdown.rating)),
        el("div", { class: "dropoff-rating-stamp ink" }, stampText),
      ),
      badges.length > 0 ? el("div", { class: "callout-badges" }, ...badges) : undefined,
      panel,
    );
  }

  private counterRow(row: BreakdownRow, at: number, seconds: number, className: string) {
    const value = el("span", { class: "callout-row-value ink" }, rowValue(row, 0));
    this.counters.push({ node: value, row, at, seconds });
    return el(
      "div",
      { class: className },
      el("span", { class: "callout-row-label ink" }, row.label),
      value,
    );
  }

  announce(text: string): void {
    this.live.textContent = text;
  }
}
