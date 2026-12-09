const activeAnims = new WeakMap<Element, Animation>();

/**
 * Semi-implicit 1D damped spring for smooth gauge needles and continuous UI physics.
 */
export class Spring1D {
  vel = 0;

  constructor(
    public value = 0,
    private readonly stiffness = 220,
    private readonly damping = 18,
  ) {}

  impulse(v: number): void {
    this.vel += v;
  }

  step(target: number, dt: number): number {
    const sub = 2;
    const h = Math.min(0.03, Math.max(0, dt)) / sub;
    for (let i = 0; i < sub; i++) {
      const force = (target - this.value) * this.stiffness - this.vel * this.damping;
      this.vel += force * h;
      this.value += this.vel * h;
    }
    return this.value;
  }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Pre-samples an underdamped spring curve (0 -> 1) into WAAPI Keyframes.
 */
export function springFrames(
  steps: number,
  stiffness: number,
  damping: number,
  mapper: (x: number, progress: number) => Keyframe,
): Keyframe[] {
  let x = 0;
  let v = 0;
  const frames: Keyframe[] = [];
  const dt = 0.022;
  for (let i = 0; i <= steps; i++) {
    const force = (1 - x) * stiffness - v * damping;
    v += force * dt;
    x += v * dt;
    frames.push(mapper(i === steps ? 1 : x, steps > 0 ? i / steps : 1));
  }
  return frames;
}

export interface SpringAnimateOptions {
  duration?: number;
  stiffness?: number;
  damping?: number;
}

/**
 * Runs a pre-sampled WAAPI spring animation on an element, cancelling any active spring on it.
 */
export function springAnimate(
  el: Element | null | undefined,
  mapper: (x: number, progress: number) => Keyframe,
  { duration = 440, stiffness = 280, damping = 15 }: SpringAnimateOptions = {},
): Animation | undefined {
  if (!el || prefersReducedMotion() || typeof el.animate !== "function") return undefined;
  activeAnims.get(el)?.cancel();
  const frames = springFrames(18, stiffness, damping, mapper);
  const anim = el.animate(frames, { duration, easing: "linear", fill: "none" });
  activeAnims.set(el, anim);
  return anim;
}
