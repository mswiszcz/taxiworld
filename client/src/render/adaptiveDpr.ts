export interface AdaptiveDprOptions {
  maxDpr: number;
  minDpr: number;
  targetMs: number;
  stepDown?: number;
  stepUp?: number;
  cooldownFrames?: number;
}

const WINDOW = 30;
const HOT_FACTOR = 1.15;
const COOL_FACTOR = 0.72;
const UP_STREAK = 2;

export class AdaptiveDpr {
  private readonly minDpr: number;
  private readonly targetMs: number;
  private readonly stepDown: number;
  private readonly stepUp: number;
  private readonly cooldownFrames: number;
  private maxDpr: number;
  private current: number;
  private readonly samples = new Array<number>(WINDOW).fill(0);
  private count = 0;
  private index = 0;
  private cooldown = 0;
  private coolStreak = 0;

  constructor(options: AdaptiveDprOptions) {
    this.maxDpr = options.maxDpr;
    this.minDpr = options.minDpr;
    this.targetMs = options.targetMs;
    this.stepDown = options.stepDown ?? 0.15;
    this.stepUp = options.stepUp ?? 0.05;
    this.cooldownFrames = options.cooldownFrames ?? 45;
    this.current = Math.max(this.minDpr, this.maxDpr);
  }

  get dpr(): number {
    return this.current;
  }

  sample(frameMs: number): number | undefined {
    if (!Number.isFinite(frameMs) || frameMs <= 0) return undefined;
    this.samples[this.index] = frameMs;
    this.index = (this.index + 1) % WINDOW;
    this.count = Math.min(WINDOW, this.count + 1);
    this.cooldown += 1;
    if (this.count < WINDOW || this.cooldown < this.cooldownFrames) return undefined;
    const p95 = this.p95();
    this.cooldown = 0;
    if (p95 > this.targetMs * HOT_FACTOR && this.current > this.minDpr) {
      this.coolStreak = 0;
      this.current = Math.max(this.minDpr, Number((this.current - this.stepDown).toFixed(2)));
      return this.current;
    }
    if (p95 < this.targetMs * COOL_FACTOR && this.current < this.maxDpr) {
      this.coolStreak += 1;
      if (this.coolStreak >= UP_STREAK) {
        this.coolStreak = 0;
        this.current = Math.min(this.maxDpr, Number((this.current + this.stepUp).toFixed(2)));
        return this.current;
      }
      return undefined;
    }
    this.coolStreak = 0;
    return undefined;
  }

  reset(maxDpr?: number): void {
    if (maxDpr !== undefined) this.maxDpr = maxDpr;
    this.current = Math.max(this.minDpr, this.maxDpr);
    this.samples.fill(0);
    this.count = 0;
    this.index = 0;
    this.cooldown = 0;
    this.coolStreak = 0;
  }

  private p95(): number {
    const sorted = this.samples.slice(0, this.count).sort((a, b) => a - b);
    return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
  }
}
