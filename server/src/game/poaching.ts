import { CAB_PERKS, POACH, VIP, hasEffect, type CarState } from "@taxiworld/shared";
import type { Cab } from "./cab.ts";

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

export function rammer(a: Cab, b: Cab): { attacker: Cab; victim: Cab } {
  return speedToward(a.car, b.car) >= speedToward(b.car, a.car)
    ? { attacker: a, victim: b }
    : { attacker: b, victim: a };
}

export function carriesVip(cab: Cab): boolean {
  return cab.fare?.passenger === "vip";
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

export function isImmune(cab: Cab, now: number): boolean {
  if (
    hasEffect(cab.effects, "juggernaut") ||
    hasEffect(cab.effects, "kaiju") ||
    hasEffect(cab.effects, "tubeExpress")
  )
    return true;
  if (now - cab.lastPoachedAt < POACH.victimCooldownSeconds) return true;
  if (!cab.fare) return false;
  if (isDropoffShielded(cab, now)) return true;
  const immunity = carriesVip(cab) ? VIP.pickupImmunitySeconds : POACH.pickupImmunitySeconds;
  return cab.fare.aboardSeconds < immunity;
}

export function canBePoached(victim: Cab, now: number): boolean {
  return victim.fare !== null && !isImmune(victim, now);
}

export function canPoach(attacker: Cab, now: number): boolean {
  if (!attacker.onShift || attacker.parked) return false;
  return !attacker.profile.bot || now - attacker.lastPoachAt >= POACH.botCooldownSeconds;
}

export function ramPoaches(
  attacker: Cab,
  victim: Cab,
  closing: number,
  now: number,
  isCrown = false,
): boolean {
  if (!isBoostAttacking(attacker, now)) return false;
  if (!carriesVip(victim) && !isCrown) return false;
  const perkFactor =
    attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1;
  const threshold =
    POACH.minClosingSpeed * perkFactor * (carriesVip(victim) ? VIP.closingSpeedFactor : 1);
  const hardEnough =
    closing >= threshold ||
    hasEffect(attacker.effects, "juggernaut") ||
    hasEffect(attacker.effects, "kaiju");
  return hardEnough && canPoach(attacker, now) && canBePoached(victim, now);
}

export function ramShakedowns(attacker: Cab, victim: Cab, closing: number, now: number): boolean {
  if (!isBoostAttacking(attacker, now)) return false;
  if (!victim.onShift || victim.parked) return false;
  const perkFactor =
    attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1;
  const threshold = POACH.minClosingSpeed * perkFactor;
  const hardEnough =
    closing >= threshold ||
    hasEffect(attacker.effects, "juggernaut") ||
    hasEffect(attacker.effects, "kaiju");
  if (!hardEnough) return false;
  if (!canPoach(attacker, now)) return false;
  if (hasEffect(victim.effects, "juggernaut") || hasEffect(victim.effects, "kaiju")) return false;
  if (isDropoffShielded(victim, now)) return false;
  return now - victim.lastPoachedAt >= POACH.shakedownCooldownSeconds;
}
