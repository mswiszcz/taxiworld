import {
  CAB_PERKS,
  LIVE_EVENT_CONFIG,
  POACH,
  VIP,
  hasEffect,
  type CarBody,
  type CarState,
  type SweptCarContact,
} from "@taxiworld/shared";
import type { Cab, Fare } from "./cab.ts";

function normal(from: CarBody, to: CarBody): [number, number] {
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
  approach?: number;
}

export function ramImpact(attacker: CarState, victim: CarState): RamImpact {
  return {
    closing: closingSpeed(attacker, victim),
    relative: Math.hypot(attacker.vx - victim.vx, attacker.vy - victim.vy),
    attackerSpeed: Math.hypot(attacker.vx, attacker.vy),
  };
}

export function ramImpactAt(
  attackerPose: CarBody,
  attackerVel: Pick<CarState, "vx" | "vy">,
  victimPose: CarBody,
  victimVel: Pick<CarState, "vx" | "vy">,
  nx: number,
  ny: number,
): RamImpact {
  const dvx = attackerVel.vx - victimVel.vx;
  const dvy = attackerVel.vy - victimVel.vy;
  const normalClosing = dvx * nx + dvy * ny;
  const dx = victimPose.x - attackerPose.x;
  const dy = victimPose.y - attackerPose.y;
  const len = Math.hypot(dx, dy);
  const cx = len > 1e-6 ? dx / len : nx;
  const cy = len > 1e-6 ? dy / len : ny;
  const centreClosing = dvx * cx + dvy * cy;
  const approach = Math.max(
    attackerVel.vx * nx + attackerVel.vy * ny,
    attackerVel.vx * cx + attackerVel.vy * cy,
  );
  return {
    closing: Math.max(normalClosing, centreClosing),
    relative: Math.hypot(dvx, dvy),
    attackerSpeed: Math.hypot(attackerVel.vx, attackerVel.vy),
    approach,
  };
}

function fastEnoughForRam(
  attacker: Cab,
  impact: RamImpact,
  factor: number,
  bashing = false,
): boolean {
  const movingToward =
    impact.attackerSpeed > 0.5 && (impact.approach === undefined || impact.approach > 0);
  if (bashing) {
    return (
      impact.attackerSpeed > 0.5 &&
      (impact.approach === undefined || impact.approach > 0 || impact.relative >= 4)
    );
  }
  if (hasEffect(attacker.effects, "juggernaut") || hasEffect(attacker.effects, "kaiju")) {
    return movingToward;
  }
  if (movingToward && impact.closing >= POACH.minClosingSpeed * factor) return true;
  if (
    movingToward &&
    impact.attackerSpeed >= POACH.minChaseSpeed &&
    impact.closing >= POACH.minChaseClosing * factor
  ) {
    return true;
  }
  const swipeThreshold = POACH.minSideswipeSpeed * factor;
  return impact.attackerSpeed >= swipeThreshold && impact.relative >= swipeThreshold;
}

export function carriesVip(cab: Cab): boolean {
  return (
    (cab.fare?.passenger === "vip" && cab.fare.role !== "arrested") ||
    cab.fareQueue.some((fare) => fare.passenger === "vip" && fare.role !== "arrested")
  );
}

export function carriesRobber(cab: Cab): boolean {
  return cab.fare?.role === "robber" || cab.fareQueue.some((fare) => fare.role === "robber");
}

export function carriesArrested(cab: Cab): boolean {
  return cab.fare?.role === "arrested" || cab.fareQueue.some((fare) => fare.role === "arrested");
}

export function carriesHotPotato(cab: Cab): boolean {
  return cab.fare?.role === "hotPotato" || cab.fareQueue.some((fare) => fare.role === "hotPotato");
}

export function isPoliceCab(cab: Cab): boolean {
  return hasEffect(cab.effects, "policeSiren");
}

export function isTourBus(cab: Cab): boolean {
  return hasEffect(cab.effects, "tourBus");
}

export function carriesTourists(cab: Cab): boolean {
  return isTourBus(cab) && cab.tourDestinations.length > 0;
}

export function poachableFare(victim: Cab, isCrown: boolean): Fare | null {
  if (victim.fare?.role === "hotPotato") return victim.fare;
  for (let i = victim.fareQueue.length - 1; i >= 0; i--) {
    if (victim.fareQueue[i]!.role === "hotPotato") return victim.fareQueue[i]!;
  }
  if (victim.fare?.role === "robber") return victim.fare;
  for (let i = victim.fareQueue.length - 1; i >= 0; i--) {
    if (victim.fareQueue[i]!.role === "robber") return victim.fareQueue[i]!;
  }
  if (victim.fare?.passenger === "vip" && victim.fare.role !== "arrested") return victim.fare;
  for (let i = victim.fareQueue.length - 1; i >= 0; i--) {
    const f = victim.fareQueue[i]!;
    if (f.passenger === "vip" && f.role !== "arrested") return f;
  }
  if (!isCrown) return null;
  for (let i = victim.fareQueue.length - 1; i >= 0; i--) {
    if (victim.fareQueue[i]!.role !== "arrested") return victim.fareQueue[i]!;
  }
  return victim.fare && victim.fare.role !== "arrested" ? victim.fare : null;
}

export function isBashing(cab: Cab, now: number): boolean {
  return now <= cab.bashActiveUntil;
}

export function isBoostAttacking(cab: Cab, now: number): boolean {
  return (
    isBashing(cab, now) ||
    now <= cab.boostAttackUntil ||
    cab.car.boosting ||
    hasEffect(cab.effects, "juggernaut") ||
    hasEffect(cab.effects, "kaiju") ||
    hasEffect(cab.effects, "sirenPlow") ||
    hasEffect(cab.effects, "overdrive") ||
    hasEffect(cab.effects, "pinball") ||
    hasEffect(cab.effects, "tubeExpress") ||
    hasEffect(cab.effects, "slingshot")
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
    targetFare.role === "hotPotato"
      ? LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds
      : targetFare.passenger === "vip"
        ? VIP.pickupImmunitySeconds
        : POACH.pickupImmunitySeconds;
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
  if (isTourBus(attacker)) return false;
  if (!isBoostAttacking(attacker, now)) return false;
  if (!carriesHotPotato(victim) && !carriesRobber(victim) && !carriesVip(victim) && !isCrown) {
    return false;
  }
  const roleFactor = carriesHotPotato(victim)
    ? LIVE_EVENT_CONFIG.hotPotatoClosingFactor
    : carriesVip(victim) || carriesRobber(victim)
      ? VIP.closingSpeedFactor
      : 1;
  const factor =
    (attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1) *
    roleFactor;
  const bashing = isBashing(attacker, now);
  return (
    fastEnoughForRam(attacker, impact, factor, bashing) &&
    canPoach(attacker, now) &&
    canBePoached(victim, now, isCrown)
  );
}

export function ramShoves(attacker: Cab, victim: Cab, impact: RamImpact, now: number): boolean {
  const bashing = isBashing(attacker, now);
  const eventRam =
    isBoostAttacking(attacker, now) && (carriesTourists(victim) || carriesHotPotato(attacker));
  if (!bashing && !eventRam) return false;
  if (!victim.onShift || victim.parked) return false;
  const factor =
    attacker.spec.perk?.id === "batteringRam" ? CAB_PERKS.batteringRamClosingFactor : 1;
  if (!fastEnoughForRam(attacker, impact, factor, bashing)) return false;
  if (!canPoach(attacker, now)) return false;
  if (
    hasEffect(victim.effects, "juggernaut") ||
    hasEffect(victim.effects, "kaiju") ||
    hasEffect(victim.effects, "tubeExpress")
  ) {
    return false;
  }
  if (isDropoffShielded(victim, now)) return false;
  if (!bashing) return now - victim.lastPoachedAt >= POACH.victimCooldownSeconds;
  return true;
}

export interface TakedownChoice {
  attacker: Cab;
  victim: Cab;
  kind: "poach" | "shove";
  impact: RamImpact;
}

function isUnstoppable(cab: Cab): boolean {
  return (
    hasEffect(cab.effects, "juggernaut") ||
    hasEffect(cab.effects, "kaiju") ||
    hasEffect(cab.effects, "tubeExpress")
  );
}

export function chooseTakedown(
  a: Cab,
  b: Cab,
  contact: Pick<SweptCarContact, "nx" | "ny" | "aAt" | "bAt">,
  aVel: Pick<CarState, "vx" | "vy">,
  bVel: Pick<CarState, "vx" | "vy">,
  now: number,
  crown: Cab | null,
): TakedownChoice | null {
  const impactAB = ramImpactAt(contact.aAt, aVel, contact.bAt, bVel, contact.nx, contact.ny);
  const impactBA = ramImpactAt(contact.bAt, bVel, contact.aAt, aVel, -contact.nx, -contact.ny);
  const aKind = ramPoaches(a, b, impactAB, now, crown === b)
    ? "poach"
    : ramShoves(a, b, impactAB, now)
      ? "shove"
      : null;
  const bKind = ramPoaches(b, a, impactBA, now, crown === a)
    ? "poach"
    : ramShoves(b, a, impactBA, now)
      ? "shove"
      : null;
  if (!aKind && !bKind) return null;
  const aChoice: TakedownChoice | null = aKind
    ? { attacker: a, victim: b, kind: aKind, impact: impactAB }
    : null;
  const bChoice: TakedownChoice | null = bKind
    ? { attacker: b, victim: a, kind: bKind, impact: impactBA }
    : null;
  if (!aChoice) return bChoice;
  if (!bChoice) return aChoice;

  const aUnstop = isUnstoppable(a);
  const bUnstop = isUnstoppable(b);
  if (aUnstop !== bUnstop) return aUnstop ? aChoice : bChoice;

  const aApproach = aVel.vx * contact.nx + aVel.vy * contact.ny;
  const bApproach = -(bVel.vx * contact.nx + bVel.vy * contact.ny);
  if (Math.abs(aApproach - bApproach) > 1e-6) return aApproach > bApproach ? aChoice : bChoice;

  if (aKind !== bKind) return aKind === "poach" ? aChoice : bChoice;
  if (Math.abs(impactAB.attackerSpeed - impactBA.attackerSpeed) > 1e-6) {
    return impactAB.attackerSpeed >= impactBA.attackerSpeed ? aChoice : bChoice;
  }
  return aChoice;
}
