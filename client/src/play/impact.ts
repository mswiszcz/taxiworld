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
