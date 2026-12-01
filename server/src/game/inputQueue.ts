import { TICK_DT, type DriveInput, type InputMessage } from "@taxiworld/shared";

export const INPUT_QUEUE = {
  cap: 6,
  graceTicks: 4,
  maxExtraSteps: 2,
  target: 1,
  standingTicks: 15,
} as const;

const TICK_MS = TICK_DT * 1000;

export interface QueuedInput {
  seq: number;
  input: DriveInput;
}

export class InputQueue {
  private queued: QueuedInput[] = [];
  private newest = 0;
  private debt = 0;
  private started = false;
  private credit = 0;
  private clockAt = 0;
  private standing = 0;
  private held = 0;

  push({ seq, throttle, steer, handbrake, hop, dash }: InputMessage): void {
    if (seq <= this.newest) return;
    this.newest = seq;
    this.queued.push({ seq, input: { throttle, steer, handbrake, hop, dash } });
    if (this.queued.length > INPUT_QUEUE.cap) this.drop(0, 1);
  }

  take(): QueuedInput[] | null {
    this.earn();
    if (this.queued.length === 0) {
      this.standing = 0;
      if (!this.started) return null;
      if (this.debt < INPUT_QUEUE.graceTicks) {
        this.debt++;
        return [];
      }
      this.credit--;
      this.held++;
      return null;
    }
    this.started = true;
    this.shedHeld();
    this.standing = this.queued.length > INPUT_QUEUE.target ? this.standing + 1 : 0;
    const extra = Math.min(this.debt, INPUT_QUEUE.maxExtraSteps, this.queued.length - 1);
    this.debt -= extra;
    const steps = 1 + extra + (this.draining(1 + extra) ? 1 : 0);
    this.credit -= steps;
    return this.queued.splice(0, steps);
  }

  clear(): void {
    this.queued = [];
    this.newest = 0;
    this.debt = 0;
    this.started = false;
    this.credit = 0;
    this.standing = 0;
    this.held = 0;
  }

  private shedHeld(): void {
    const start = Math.min(this.debt, this.queued.length - 1);
    this.drop(start, Math.min(this.held, this.queued.length - 1 - start));
    this.held = 0;
  }

  private drop(start: number, count: number): void {
    if (count <= 0) return;
    const dropped = this.queued.splice(start, count);
    const next = this.queued[start]!.input;
    next.hop ||= dropped.some(({ input }) => input.hop);
    next.dash ||= dropped.some(({ input }) => input.dash);
  }

  private earn(): void {
    const now = performance.now();
    if (this.started) {
      const credit = this.credit + (now - this.clockAt) / TICK_MS;
      this.credit = Math.max(-INPUT_QUEUE.cap, Math.min(INPUT_QUEUE.cap, credit));
    }
    this.clockAt = now;
  }

  private draining(steps: number): boolean {
    return (
      this.standing >= INPUT_QUEUE.standingTicks &&
      this.queued.length - steps >= INPUT_QUEUE.target &&
      this.credit - steps >= 1
    );
  }
}
