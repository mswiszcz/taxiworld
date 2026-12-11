import { FARE_COMBO, TIPS, type CarState, type TipKind } from "@taxiworld/shared";

export const COMBO_WINDOW_SECONDS = 5;
export const COMBO_STEP = 0.25;
export const MAX_COMBO_MULTIPLIER = 3;
export const NEAR_MISS_COOLDOWN_SECONDS = 2;

export interface TipAward {
  tip: TipKind;
  amount: number;
  combo: number;
}

export interface TipObservations {
  style: TipKind[];
  awards: TipAward[];
}

export interface TipObservation {
  now: number;
  dt: number;
  car: CarState;
  speed: number;
  launched: boolean;
  landed: boolean;
  airTime: number;
  stuntsLanded?: number;
  carryingFare: boolean;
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

export function fareComboMultiplier(combo: number): number {
  if (combo <= 1) return 1;
  return Math.min(FARE_COMBO.maxMultiplier, 1 + FARE_COMBO.step * (combo - 1));
}

export class TipTracker {
  private driftSeconds = 0;
  private launchedFlight = false;
  private combo = 0;
  private lastTipAt = -Infinity;
  private readonly passes = new Map<string, Pass>();
  private readonly lastNearMissAt = new Map<string, number>();

  constructor(private readonly comboWindowSeconds: number = COMBO_WINDOW_SECONDS) {}

  observe(observation: TipObservation): TipObservations {
    const style = [
      ...this.observeDrift(observation),
      ...this.observeJump(observation),
      ...this.observePasses(observation),
    ];
    const awards = observation.carryingFare
      ? style.map((tip) => this.pay(tip, observation.now))
      : [];
    return { style, awards };
  }

  resetCombo(): void {
    this.combo = 0;
    this.lastTipAt = -Infinity;
  }

  holdCombo(now: number): void {
    if (this.combo > 0) this.lastTipAt = Math.max(this.lastTipAt, now);
  }

  currentCombo(now: number): number {
    return now - this.lastTipAt <= this.comboWindowSeconds ? this.combo : 0;
  }

  advanceCombo(now: number): number {
    this.combo = now - this.lastTipAt <= this.comboWindowSeconds ? this.combo + 1 : 1;
    this.lastTipAt = now;
    return this.combo;
  }

  private observeDrift({ car, dt }: TipObservation): TipKind[] {
    if (car.drifting) {
      this.driftSeconds += dt;
      const earned: TipKind[] = [];
      while (this.driftSeconds >= TIPS.drift.tickSeconds) {
        this.driftSeconds -= TIPS.drift.tickSeconds;
        earned.push("drift");
      }
      return earned;
    }
    const held = this.driftSeconds;
    this.driftSeconds = 0;
    return held >= TIPS.drift.minSeconds ? ["drift"] : [];
  }

  private observeJump({ launched, landed, airTime, stuntsLanded = 0 }: TipObservation): TipKind[] {
    this.launchedFlight ||= launched;
    if (!landed) return [];
    const earnedAir = this.launchedFlight && airTime >= TIPS.air.minAirSeconds;
    this.launchedFlight = false;
    const tips: TipKind[] = [];
    if (earnedAir) tips.push("air");
    if (stuntsLanded > 0) tips.push("stunt");
    return tips;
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
    const combo = this.advanceCombo(now);
    const amount = Math.round(TIPS[tip].amount * comboMultiplier(combo) * 100) / 100;
    return { tip, amount, combo };
  }
}
