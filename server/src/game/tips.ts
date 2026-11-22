import { TIPS, type CarState, type TipKind } from "@taxiworld/shared";

export const COMBO_WINDOW_SECONDS = 3;
export const COMBO_STEP = 0.25;
export const MAX_COMBO_MULTIPLIER = 3;
export const NEAR_MISS_COOLDOWN_SECONDS = 2;
export const HOP_CLEARANCE = 1;

export interface TipAward {
  tip: TipKind;
  amount: number;
  combo: number;
}

export interface TipObservation {
  now: number;
  dt: number;
  car: CarState;
  speed: number;
  launched: boolean;
  landed: boolean;
  airTime: number;
  airborne: boolean;
  carryingFare: boolean;
  clearedObstacle: boolean;
  nearObstacles: ReadonlySet<string>;
  collidedObstacles: ReadonlySet<string>;
}

interface Pass {
  fast: boolean;
  collided: boolean;
}

export function comboMultiplier(combo: number): number {
  return Math.min(MAX_COMBO_MULTIPLIER, 1 + COMBO_STEP * (combo - 1));
}

export class TipTracker {
  private driftSeconds = 0;
  private airSeconds = 0;
  private clearedObstacle = false;
  private launchedFlight = false;
  private combo = 0;
  private lastTipAt = -Infinity;
  private readonly passes = new Map<string, Pass>();
  private readonly lastNearMissAt = new Map<string, number>();

  observe(observation: TipObservation): TipAward[] {
    const earned = [
      ...this.observeDrift(observation),
      ...this.observeJump(observation),
      ...this.observeHop(observation),
      ...this.observePasses(observation),
    ];
    if (!observation.carryingFare) return [];
    return earned.map((tip) => this.pay(tip, observation.now));
  }

  resetCombo(): void {
    this.combo = 0;
    this.lastTipAt = -Infinity;
  }

  private observeDrift({ car, dt }: TipObservation): TipKind[] {
    if (car.drifting) {
      this.driftSeconds += dt;
      return [];
    }
    const held = this.driftSeconds;
    this.driftSeconds = 0;
    return held >= TIPS.drift.minSeconds ? ["drift"] : [];
  }

  private observeJump({ launched, landed, airTime }: TipObservation): TipKind[] {
    this.launchedFlight ||= launched;
    if (!landed) return [];
    const earned = this.launchedFlight && airTime >= TIPS.air.minAirSeconds;
    this.launchedFlight = false;
    return earned ? ["air"] : [];
  }

  private observeHop({ dt, landed, airborne, clearedObstacle }: TipObservation): TipKind[] {
    if (airborne) this.airSeconds += dt;
    this.clearedObstacle ||= clearedObstacle;
    if (!landed) return [];
    const earned = this.clearedObstacle && this.airSeconds >= TIPS.hop.minAirSeconds;
    this.airSeconds = 0;
    this.clearedObstacle = false;
    return earned ? ["hop"] : [];
  }

  private observePasses({
    now,
    speed,
    nearObstacles,
    collidedObstacles,
  }: TipObservation): TipKind[] {
    for (const key of nearObstacles) {
      const pass = this.passes.get(key) ?? { fast: false, collided: false };
      pass.fast ||= speed >= TIPS.nearMiss.minSpeed;
      pass.collided ||= collidedObstacles.has(key);
      this.passes.set(key, pass);
    }
    const earned: TipKind[] = [];
    for (const [key, pass] of this.passes) {
      if (nearObstacles.has(key)) continue;
      this.passes.delete(key);
      const cooledDown =
        now - (this.lastNearMissAt.get(key) ?? -Infinity) >= NEAR_MISS_COOLDOWN_SECONDS;
      if (pass.fast && !pass.collided && cooledDown) {
        this.lastNearMissAt.set(key, now);
        earned.push("nearMiss");
      }
    }
    return earned;
  }

  pay(tip: TipKind, now: number): TipAward {
    this.combo = now - this.lastTipAt <= COMBO_WINDOW_SECONDS ? this.combo + 1 : 1;
    this.lastTipAt = now;
    const amount = Math.round(TIPS[tip].amount * comboMultiplier(this.combo) * 100) / 100;
    return { tip, amount, combo: this.combo };
  }
}
