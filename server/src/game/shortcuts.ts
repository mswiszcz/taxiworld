import { crossesGate, type CarState, type Shortcut, type ShortcutGate } from "@taxiworld/shared";
import type { Fare } from "./cab.ts";

type Point = Pick<CarState, "x" | "y">;

export interface ShortcutStep {
  previous: Point;
  car: CarState;
  now: number;
  splashed: boolean;
  smashed: boolean;
}

interface Run {
  next: number;
  direction: 1 | -1;
  startedAt: number;
  car: CarState;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const GATE_MARGIN = 5;
const SHORTCUT_COOLDOWN_SECONDS = 60;

export class ShortcutTracker {
  private readonly runs: (Run | null)[];
  private readonly boxes: Box[];
  private paidCustomer: number | null = null;
  private readonly paid = new Set<string>();
  private readonly lastPaid = new Map<string, number>();

  constructor(private readonly shortcuts: readonly Shortcut[]) {
    this.runs = shortcuts.map(() => null);
    this.boxes = shortcuts.map(gateBox);
  }

  step(step: ShortcutStep): string[] {
    return this.shortcuts.flatMap((shortcut, index) =>
      this.advance(index, shortcut, step) ? [shortcut.id] : [],
    );
  }

  claim(fare: Fare, id: string, now: number): boolean {
    if (fare.customerId !== this.paidCustomer) {
      this.paidCustomer = fare.customerId;
      this.paid.clear();
    }
    if (this.paid.has(id)) return false;
    const last = this.lastPaid.get(id);
    if (last !== undefined && now - last < SHORTCUT_COOLDOWN_SECONDS) return false;
    this.paid.add(id);
    this.lastPaid.set(id, now);
    return true;
  }

  private advance(index: number, shortcut: Shortcut, step: ShortcutStep): boolean {
    const last = shortcut.gates.length - 1;
    let run = live(this.runs[index] ?? null, shortcut, step);
    if (!run && !overlaps(this.boxes[index]!, stepBox(step))) return false;
    let completed = false;
    for (const gate of crossedGates(shortcut.gates, step)) {
      if (run && gate === run.next) {
        const end = run.direction === 1 ? last : 0;
        completed ||= gate === end;
        run = gate === end ? null : { ...run, next: gate + run.direction };
      } else if (gate === 0 || (!shortcut.oneWay && gate === last)) {
        const direction = gate === 0 ? 1 : -1;
        run = { next: gate + direction, direction, startedAt: step.now, car: step.car };
      }
    }
    const voided = step.splashed || (shortcut.noSmash === true && step.smashed);
    this.runs[index] = voided ? null : run;
    return completed && !voided;
  }
}

function live(run: Run | null, shortcut: Shortcut, { car, now }: ShortcutStep): Run | null {
  if (!run || run.car !== car || now - run.startedAt > shortcut.maxSeconds) return null;
  return run;
}

function gateBox(shortcut: Shortcut): Box {
  const points = shortcut.gates.flatMap((gate) => [gate.left, gate.right]);
  return {
    minX: Math.min(...points.map(([x]) => x)) - GATE_MARGIN,
    minY: Math.min(...points.map(([, y]) => y)) - GATE_MARGIN,
    maxX: Math.max(...points.map(([x]) => x)) + GATE_MARGIN,
    maxY: Math.max(...points.map(([, y]) => y)) + GATE_MARGIN,
  };
}

function stepBox({ previous, car }: ShortcutStep): Box {
  return {
    minX: Math.min(previous.x, car.x),
    minY: Math.min(previous.y, car.y),
    maxX: Math.max(previous.x, car.x),
    maxY: Math.max(previous.y, car.y),
  };
}

function overlaps(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

function crossedGates(gates: readonly ShortcutGate[], { previous, car }: ShortcutStep): number[] {
  const distance = (gate: ShortcutGate) =>
    Math.hypot(
      (gate.left[0] + gate.right[0]) / 2 - previous.x,
      (gate.left[1] + gate.right[1]) / 2 - previous.y,
    );
  return gates
    .flatMap((gate, index) => (crossesGate(previous, car, gate) ? [index] : []))
    .sort((a, b) => distance(gates[a]!) - distance(gates[b]!));
}
