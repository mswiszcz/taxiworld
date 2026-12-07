import {
  PASSENGERS,
  baseFare,
  type FareRating,
  type GameEvent,
  type PassengerKind,
  type Vec2,
} from "@taxiworld/shared";
import { bonusLabel, knownPassenger } from "./passengerCopy.ts";

export function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

export function countUp(target: number, elapsed: number, seconds: number): number {
  if (seconds <= 0 || elapsed >= seconds) return target;
  return target * easeOut(elapsed / seconds);
}

const TICK_RATE = 10;
const MIN_TICK_PER_SECOND = 2;

export function tickToward(shown: number, target: number, dt: number): number {
  if (target <= shown) return target;
  const gap = target - shown;
  const step = Math.max(gap * Math.min(1, dt * TICK_RATE), MIN_TICK_PER_SECOND * dt);
  return Math.min(target, shown + step);
}

export function fareQuote(from: Vec2, to: Vec2, passenger: PassengerKind): number {
  const distance = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return baseFare(distance) * PASSENGERS[knownPassenger(passenger)].fareFactor;
}

export interface BreakdownRow {
  label: string;
  amount: number;
  unit: "money" | "seconds";
}

export interface DropoffBreakdown {
  rating: FareRating;
  rows: BreakdownRow[];
  total: number;
  comboMult?: number;
  surge?: boolean;
}

export type DropoffResult = Omit<Extract<GameEvent, { kind: "dropoff" }>, "kind" | "net">;

export function dropoffBreakdown({
  rating,
  earned,
  timeBonus,
  overtimeCut,
  passenger,
  tips,
  bonus,
  comboMult,
  surge,
}: DropoffResult): DropoffBreakdown {
  const gross = earned + overtimeCut;
  const tipped = Math.min(Math.max(0, tips), gross);
  const kindLabel = bonusLabel(passenger);
  const kindBonus = kindLabel === undefined ? 0 : Math.min(Math.max(0, bonus), gross - tipped);
  const rows: BreakdownRow[] = [
    { label: "Fare", amount: gross - tipped - kindBonus, unit: "money" },
  ];
  if (tipped > 0) rows.push({ label: "Style tips", amount: tipped, unit: "money" });
  if (kindBonus > 0 && kindLabel !== undefined)
    rows.push({ label: kindLabel, amount: kindBonus, unit: "money" });
  if (overtimeCut > 0) rows.push({ label: "Overtime", amount: -overtimeCut, unit: "money" });
  if (timeBonus > 0) rows.push({ label: "Time bonus", amount: timeBonus, unit: "seconds" });
  return {
    rating,
    rows,
    total: earned,
    ...(comboMult !== undefined && comboMult > 1 ? { comboMult } : {}),
    ...(surge ? { surge: true } : {}),
  };
}

export function clockBonusLabel(seconds: number): string | undefined {
  const shown = Math.round(seconds * 10) / 10;
  return shown > 0 ? `+${shown}s` : undefined;
}

export interface QueuedCallout {
  seconds: number;
  priority: number;
}

export interface ActiveCallout<T extends QueuedCallout> {
  id: number;
  callout: T;
  started: number;
}

const QUEUE_LIMIT = 2;

export class CalloutQueue<T extends QueuedCallout> {
  private active: ActiveCallout<T> | undefined;
  private readonly waiting: T[] = [];
  private nextId = 1;

  push(callout: T, now: number): void {
    if (this.active && now - this.active.started >= this.active.callout.seconds) {
      this.active = undefined;
    }
    if (!this.active || callout.priority > this.active.callout.priority) {
      this.start(callout, now);
      return;
    }
    this.waiting.push(callout);
    if (this.waiting.length > QUEUE_LIMIT) this.waiting.shift();
  }

  current(now: number): ActiveCallout<T> | undefined {
    if (this.active && now - this.active.started >= this.active.callout.seconds) {
      const next = this.waiting.shift();
      this.active = undefined;
      if (next) this.start(next, now);
    }
    return this.active;
  }

  clear(): void {
    this.active = undefined;
    this.waiting.length = 0;
  }

  private start(callout: T, now: number): void {
    this.active = { id: this.nextId++, callout, started: now };
  }
}

export type ResultsStage = "money" | "fares" | "poaches" | "grade" | "rank";

interface StageTiming {
  at: number;
  count: number;
}

export const RESULTS_STAGES: Readonly<Record<ResultsStage, StageTiming>> = {
  money: { at: 0.35, count: 1.1 },
  fares: { at: 0.95, count: 0.5 },
  poaches: { at: 1.3, count: 0.4 },
  grade: { at: 1.85, count: 0 },
  rank: { at: 2.25, count: 0 },
};

export interface StageReveal {
  shown: boolean;
  progress: number;
}

export function resultsReveal(stage: ResultsStage, elapsed: number): StageReveal {
  const { at, count } = RESULTS_STAGES[stage];
  if (elapsed < at) return { shown: false, progress: 0 };
  return { shown: true, progress: count > 0 ? Math.min(1, (elapsed - at) / count) : 1 };
}

export function resultsDone(elapsed: number): boolean {
  return Object.values(RESULTS_STAGES).every(({ at, count }) => elapsed >= at + count);
}
