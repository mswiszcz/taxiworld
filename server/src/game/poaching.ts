import { CAB_PERKS, POACH, VIP, hasEffect, type CarState } from "@taxiworld/shared";
import type { Cab, Fare } from "./cab.ts";

function normal(from: CarState, to: CarState): [number, number] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return length > 1e-6 ? [dx / length, dy / length] : [1, 0];
}

export function speedToward(car: CarState, other: CarState): number {
  const [nx, ny] = normal(car, other);
  return car.vx * nx + car.vy * ny;
}

export function closingSpeed(a: CarState, b: CarState): number {
  return speedToward(a, b) + speedToward(b, a);
}

export function rammer(a: Cab, b: Cab, now?: number): { attacker: Cab; victim: Cab } {
  if (now !== undefined) {
    const minSpeed = POACH.minSideswipeSpeed * 0.5;
    const aBoost = isBoostAttacking(a, now) && Math.hypot(a.car.vx, a.car.vy) >= minSpeed;
    const bBoost = isBoostAttacking(b, now) && Math.hypot(b.car.vx, b.car.vy) >= minSpeed;
    if (aBoost !== bBoost) {
      return aBoost ? { attacker: a, victim: b } : { attacker: b, victim: a };
    }
  }
  return speedToward(a.car, b.car) >= speedToward(b.car, a.car)
    ? { attacker: a, victim: b }
    : { attacker: b, victim: a };
}

export interface RamImpact {
  closing: number;
  relative: number;
  attackerSpeed: number;
}

export function ramImpact(attacker: CarState, victim: CarState): RamImpact {
  return {
    closing: closingSpeed(attacker, victim),
    relative: Math.hypot(attacker.vx - victim.vx, attacker.vy - victim.vy),
    attackerSpeed: Math.hypot(attacker.vx, attacker.vy),
  };
}

function fastEnoughForRam(attacker: Cab, impact: RamImpact, factor: number): boolean {
  if (hasEffect(attacker.effects, "juggernaut") || hasEffect(attacker.effects, "kaiju")) {
    return true;
  }
  if (impact.closing >= POACH.minClosingSpeed * factor) return true;
  const swipeThreshold = POACH.minSideswipeSpeed * factor;
  return impact.attackerSpeed >= swipeThreshold && impact.relative >= swipeThreshold;
}

export function carriesVip(cab: Cab): boolean {
  return cab.fare?.passenger === "vip" || cab.fareQueue.some((fare) => fare.passenger === "vip");
}

export function poachableFare(victim: Cab, isCrown: boolean): Fare | null {
  if (victim.fare?.passenger === "vip") return victim.fare;
  for (let i = victim.fareQueue.length - 1; i >= 0; i--) {
    if (victim.fareQueue[i]!.passenger === "vip") return victim.fareQueue[i]!;
  }
  if (!isCrown) return null;
  return victim.fareQueue.at(-1) ?? victim.fare;
}

export function isBoostAttacking(cab: Cab, now: number): boolean {
  return (
    now <= cab.boostAttackUntil ||
    cab.car.boosting ||
    hasEffect(cab.effects, "juggernaut") ||
    hasEffect(cab.effects, "kaiju") ||
    hasEffect(cab.effects, "sirenPlow") ||
    hasEffect(cab.effects, "overdrive") ||
    hasEffect(cab.effects, "pinball") ||
    hasEffect(cab.effects, "tubeExpress")
  );
}

// Open question in docs/gdd/Improvement Loop.md: keep universal or gate behind a Tier-X perk / car upgrade.
export function hasDropoffShield(_cab: Cab): boolean {
  return true;
}

export function isDropoffShielded(cab: Cab, now: number): boolean {
  return cab.fare !== null && now < cab.fare.dropoffShieldUntil;
}

export function isImmune(
  cab: Cab,
  now: number,
  targetFare: Fare | null = poachableFare(cab, true) ?? cab.fare,
): boolean {
  if (
    hasEffect(cab.effects, "juggernaut") ||
    hasEffect(cab.effects, "kaiju") ||
    hasEffect(cab.effects, "tubeExpress")
  )
    return true;
  if (now - cab.lastPoachedAt < POACH.victimCooldownSeconds) return true;
  if (!targetFare) return false;
  if (isDropoffShielded(cab, now)) return true;
  const immunity =
    targetFare.passenger === "vip" ? VIP.pickupImmunitySeconds : POACH.pickupImmunitySeconds;
  return targetFare.aboardSeconds < immunity;
}

export function canBePoached(victim: Cab, now: number, isCrown = true): boolean {
  const target = poachableFare(victim, isCrown);
  return target !== null && !isImmune(victim, now, target);
}

export function canPoach(attacker: Cab, now: number): boolean {
  if (!attacker.onShift || attacker.parked) return false;
  return !attacker.profile.bot || now - attacker.lastPoachAt >= POACH.botCooldownSeconds;
}

export function ramPoaches(
  attacker: Cab,
  victim: Cab,
  impact: RamImpact,
  now: number,
  isCrown = false,
): boolean {
  if (!isBoostAttacking(attacker, now)) return false;
  if (!carriesVip(victim) && !isCrown) return false;
  const factor =
    (attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1) *
    (carriesVip(victim) ? VIP.closingSpeedFactor : 1);
  return (
    fastEnoughForRam(attacker, impact, factor) &&
    canPoach(attacker, now) &&
    canBePoached(victim, now, isCrown)
  );
}

export function ramShakedowns(attacker: Cab, victim: Cab, impact: RamImpact, now: number): boolean {
  if (!isBoostAttacking(attacker, now)) return false;
  if (!victim.onShift || victim.parked) return false;
  const factor =
    attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1;
  if (!fastEnoughForRam(attacker, impact, factor)) return false;
  if (!canPoach(attacker, now)) return false;
  if (hasEffect(victim.effects, "juggernaut") || hasEffect(victim.effects, "kaiju")) return false;
  if (isDropoffShielded(victim, now)) return false;
  return now - victim.lastPoachedAt >= POACH.shakedownCooldownSeconds;
}
