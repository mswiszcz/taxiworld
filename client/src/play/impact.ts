export type ImpactSurface = "wall" | "bump" | "splash";

export const IMPACT_COOLDOWN = 0.25;
export const IMPACT_SHAKE = 0.6;
const JOLT_METRES = 0.5;
const FAINTEST = 0.3;
const FULL_SPEED: Record<ImpactSurface, number> = { wall: 25, bump: 18, splash: 30 };

export function impactStrength(surface: ImpactSurface, speed: number): number {
  if (!(speed >= 0)) return 0;
  return FAINTEST + (1 - FAINTEST) * Math.min(1, speed / FULL_SPEED[surface]);
}

export function impactJolt(awayX: number, awayY: number, strength: number): [number, number] {
  const length = Math.hypot(awayX, awayY);
  if (length < 1e-6) return [0, 0];
  const metres = (strength * JOLT_METRES) / length;
  return [awayX * metres, awayY * metres];
}

export class ImpactCooldown {
  private last = -Infinity;

  ready(time: number): boolean {
    if (time - this.last < IMPACT_COOLDOWN) return false;
    this.last = time;
    return true;
  }
}

const HITSTOP_MAX = 0.045;
const HITSTOP_COOLDOWN = 0.18;

export class Hitstop {
  private remaining = 0;
  private lastAt = -Infinity;

  trigger(seconds: number, time: number, reducedMotion: boolean): boolean {
    if (reducedMotion || seconds <= 0) return false;
    if (time - this.lastAt < HITSTOP_COOLDOWN) return false;
    this.lastAt = time;
    this.remaining = Math.min(HITSTOP_MAX, Math.max(this.remaining, seconds));
    return true;
  }

  step(dt: number): boolean {
    if (this.remaining <= 0) return false;
    this.remaining = Math.max(0, this.remaining - Math.max(0, dt));
    return this.remaining > 0;
  }

  reset(): void {
    this.remaining = 0;
    this.lastAt = -Infinity;
  }
}
