import { BASH, SLIPSTREAM } from "./constants.ts";
import { VERTICAL_CLEARANCE, type CarState } from "./physics.ts";
import type { CarSpec } from "./roster.ts";

export interface BashCandidate {
  net: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vip: boolean;
  crown: boolean;
  revenge: boolean;
  immune: boolean;
  canPoach: boolean;
  canShove: boolean;
}

/** Whether the cab is grounded and moving faster than the minimum Bash speed (> 20 mph). */
export function canStartBash(car: Pick<CarState, "vx" | "vy" | "airborne">): boolean {
  return !car.airborne && Math.hypot(car.vx, car.vy) >= BASH.minSpeed;
}

/** Max Bash lock-on distance for a cab, accounting for Big Tex perk and Slingshot bonus. */
export function bashLockRange(spec: Pick<CarSpec, "perk">, slingshot = false): number {
  return (
    BASH.lockRange +
    (spec.perk?.id === "batteringRam" ? BASH.batteringRamRangeBonus : 0) +
    (slingshot ? SLIPSTREAM.slingshotBashRangeBonus : 0)
  );
}

/**
 * Picks the best vulnerable rival in range (ahead, left, right, or door-to-door),
 * prioritizing poachable VIP/Crown rivals and revenge targets while ignoring walls.
 */
export function selectBashTarget(
  self: { x: number; y: number; z: number; heading: number },
  candidates: readonly BashCandidate[],
  maxRange: number,
  sightBlocked?: (ax: number, ay: number, bx: number, by: number) => boolean,
): BashCandidate | null {
  const fx = Math.cos(self.heading);
  const fy = Math.sin(self.heading);
  let best: BashCandidate | null = null;
  let bestScore = -Infinity;

  for (const cand of candidates) {
    if (cand.immune || (!cand.canPoach && !cand.canShove)) continue;
    if (Math.abs(cand.z - self.z) > VERTICAL_CLEARANCE) continue;
    const dx = cand.x - self.x;
    const dy = cand.y - self.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-4 || dist > maxRange) continue;
    const forwardDot = (dx * fx + dy * fy) / dist;
    if (forwardDot < BASH.minTargetCos) continue;
    if (sightBlocked?.(self.x, self.y, cand.x, cand.y)) continue;

    const score =
      (cand.canPoach ? 1000 : 0) +
      (cand.revenge ? 200 : 0) +
      (cand.vip || cand.crown ? 100 : 0) -
      dist * 10 +
      forwardDot * 25;

    if (score > bestScore || (score === bestScore && best !== null && cand.net < best.net)) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

/**
 * Computes the committed unit direction of a Bash lunge, leading a locked target slightly or
 * shunting in the player's current steer direction if no rival is locked.
 */
export function bashLungeDirection(
  self: { x: number; y: number; heading: number; steer?: number },
  target: Pick<BashCandidate, "x" | "y" | "vx" | "vy"> | null,
): [number, number] {
  if (target !== null) {
    const leadX = target.x + target.vx * BASH.aimLeadSeconds - self.x;
    const leadY = target.y + target.vy * BASH.aimLeadSeconds - self.y;
    const leadLen = Math.hypot(leadX, leadY);
    if (leadLen > 1e-4) return [leadX / leadLen, leadY / leadLen];

    const dx = target.x - self.x;
    const dy = target.y - self.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) return [dx / len, dy / len];
  }

  const steer = self.steer ?? 0;
  const angle =
    Math.abs(steer) > 0.25 ? self.heading + Math.sign(steer) * (Math.PI / 3) : self.heading;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Applies an immediate planar Bash lunge impulse along `(dirX, dirY)`. */
export function applyBashImpulse(
  car: CarState,
  spec: CarSpec,
  dirX: number,
  dirY: number,
  slingshot = false,
): void {
  const len = Math.hypot(dirX, dirY);
  const nx = len > 1e-4 ? dirX / len : Math.cos(car.heading);
  const ny = len > 1e-4 ? dirY / len : Math.sin(car.heading);

  const impulse = BASH.lungeImpulse * (slingshot ? SLIPSTREAM.slingshotBashImpulseFactor : 1);
  let vx = car.vx + nx * impulse;
  let vy = car.vy + ny * impulse;
  const along = vx * nx + vy * ny;
  if (along < BASH.minLungeSpeed) {
    const boost = BASH.minLungeSpeed - along;
    vx += nx * boost;
    vy += ny * boost;
  }

  const maxSpeed =
    spec.maxSpeed *
    (BASH.maxLungeSpeedFactor + (slingshot ? SLIPSTREAM.slingshotBashMaxSpeedBonus : 0));
  const speed = Math.hypot(vx, vy);
  if (speed > maxSpeed && speed > 1e-6) {
    const scale = maxSpeed / speed;
    vx *= scale;
    vy *= scale;
  }

  car.vx = vx;
  car.vy = vy;
}
