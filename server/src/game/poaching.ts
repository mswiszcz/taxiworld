import { POACH, VIP, hasEffect, type CarState } from "@taxiworld/shared";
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

function carriesVip(cab: Cab): boolean {
  return cab.fare?.passenger === "vip";
}

export function canBePoached(victim: Cab, now: number): boolean {
  const immunity = carriesVip(victim) ? VIP.pickupImmunitySeconds : POACH.pickupImmunitySeconds;
  return (
    victim.fare !== null &&
    victim.fare.aboardSeconds >= immunity &&
    !hasEffect(victim.effects, "shield") &&
    !hasEffect(victim.effects, "doubleDecker") &&
    now - victim.lastPoachedAt >= POACH.victimCooldownSeconds
  );
}

export function canPoach(attacker: Cab, now: number): boolean {
  if (!attacker.onShift || attacker.parked) return false;
  return !attacker.profile.bot || now - attacker.lastPoachAt >= POACH.botCooldownSeconds;
}

export function ramPoaches(attacker: Cab, victim: Cab, closing: number, now: number): boolean {
  const threshold = POACH.minClosingSpeed * (carriesVip(victim) ? VIP.closingSpeedFactor : 1);
  const hardEnough = closing >= threshold || hasEffect(attacker.effects, "doubleDecker");
  return hardEnough && canPoach(attacker, now) && canBePoached(victim, now);
}
