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
      kind: "pickup";
      quote: number;
      destination: string;
      passengerLine: string | undefined;
      seconds: number;
      priority: number;
    }
  | {
      kind: "dropoff";
      breakdown: DropoffBreakdown;
      stampLine: string | undefined;
      seconds: number;
      priority: number;
    }
  | { kind: "mission"; text: string; reward: number; seconds: number; priority: number };

const PICKUP_SECONDS = 1.9;
const DROPOFF_SECONDS = 3;
const MISSION_SECONDS = 2.2;
const ROW_START = 0.35;
const ROW_STEP = 0.28;
const ROW_COUNT = 0.45;
const TOTAL_COUNT = 0.6;

export function pickupCallout(
  quote: number,
  destination: string,
  passengerLine: string | undefined,
): Callout {
  return {
    kind: "pickup",
    quote,
    destination,
    passengerLine,
    seconds: PICKUP_SECONDS,
    priority: 1,
  };
}

export function dropoffCallout(breakdown: DropoffBreakdown, stampLine?: string): Callout {
  return { kind: "dropoff", breakdown, stampLine, seconds: DROPOFF_SECONDS, priority: 2 };
}

export function missionCallout(text: string, reward: number): Callout {
  return { kind: "mission", text, reward, seconds: MISSION_SECONDS, priority: 1 };
}

function rowValue(row: BreakdownRow, amount: number): string {
  const sign = amount < 0 ? "−" : "+";
  const size = Math.abs(amount);
  return row.unit === "money" ? `${sign}${formatMoney(size)}` : `${sign}${Math.round(size)} s`;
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
      if (this.shownId !== 0) this.stage.replaceChildren();
      this.shownId = 0;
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
  }

  clear(): void {
    this.queue.clear();
    this.beat(undefined, 0);
  }

  private render(callout: Callout): HTMLElement {
    this.counters = [];
    if (callout.kind === "pickup") {
      this.announce(`Pick up! ${formatMoney(callout.quote)} fare to ${callout.destination}`);
      return el(
        "div",
        { class: "callout callout-pickup" },
        el("div", { class: "callout-title ink" }, "PICK UP!"),
        el(
          "div",
          { class: "callout-sub" },
          el("span", { class: "callout-quote ink" }, `+${formatMoney(callout.quote)}`),
          el("span", { class: "callout-to ink" }, `to ${callout.destination}`),
        ),
        callout.passengerLine
          ? el("div", { class: "callout-passenger ink" }, callout.passengerLine)
          : undefined,
      );
    }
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
    const stampLine = callout.stampLine;
    this.announce(
      `Drop-off complete! ${rating}. Earned ${formatMoney(breakdown.total)}${stampLine ? `. ${stampLine}` : ""}`,
    );
    const rows = breakdown.rows.map((row, index) =>
      this.counterRow(row, ROW_START + index * ROW_STEP, ROW_COUNT, "callout-row"),
    );
    const total = this.counterRow(
      { label: "Total", amount: breakdown.total, unit: "money" },
      ROW_START + breakdown.rows.length * ROW_STEP,
      TOTAL_COUNT,
      "callout-row callout-total",
    );
    return el(
      "div",
      { class: `callout callout-dropoff rating-${breakdown.rating}` },
      el("div", { class: "callout-title ink" }, "DROP-OFF COMPLETE!"),
      el("div", { class: "callout-rating ink" }, `${rating}!`),
      el("div", { class: "callout-panel" }, ...rows, total),
      stampLine ? el("div", { class: "callout-passport ink" }, stampLine) : undefined,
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

  private announce(text: string): void {
    this.live.textContent = text;
  }
}
