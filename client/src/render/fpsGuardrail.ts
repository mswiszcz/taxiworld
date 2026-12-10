export type GuardrailAction = "disablePost" | "disableShadows";

export interface FpsGuardrailOptions {
  hasPost: boolean;
  hasShadows: boolean;
  thresholdMs?: number;
  sustainMs?: number;
}

const WINDOW = 30;
const DEFAULT_THRESHOLD_MS = 28;
const DEFAULT_SUSTAIN_MS = 5000;

export class FpsGuardrail {
  private readonly thresholdMs: number;
  private readonly sustainMs: number;
  private readonly samples = new Array<number>(WINDOW).fill(0);
  private hasPost: boolean;
  private hasShadows: boolean;
  private count = 0;
  private index = 0;
  private hotMs = 0;

  constructor(options: FpsGuardrailOptions) {
    this.hasPost = options.hasPost;
    this.hasShadows = options.hasShadows;
    this.thresholdMs = options.thresholdMs ?? DEFAULT_THRESHOLD_MS;
    this.sustainMs = options.sustainMs ?? DEFAULT_SUSTAIN_MS;
  }

  sample(frameMs: number): GuardrailAction | undefined {
    if ((!this.hasPost && !this.hasShadows) || !Number.isFinite(frameMs) || frameMs <= 0) {
      return undefined;
    }
    this.samples[this.index] = frameMs;
    this.index = (this.index + 1) % WINDOW;
    this.count = Math.min(WINDOW, this.count + 1);
    if (this.count < WINDOW) return undefined;

    if (this.p95() > this.thresholdMs) {
      this.hotMs += frameMs;
      if (this.hotMs < this.sustainMs) return undefined;
      this.hotMs = 0;
      if (this.hasPost) {
        this.hasPost = false;
        return "disablePost";
      }
      if (this.hasShadows) {
        this.hasShadows = false;
        return "disableShadows";
      }
    } else {
      this.hotMs = 0;
    }
    return undefined;
  }

  private p95(): number {
    const sorted = this.samples.slice(0, this.count).sort((a, b) => a - b);
    return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
  }
}
