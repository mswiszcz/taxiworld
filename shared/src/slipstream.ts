import { SLIPSTREAM } from "./constants.ts";
import { VERTICAL_CLEARANCE, forwardSpeedOf, type CarState } from "./physics.ts";
import type { CarSpec } from "./roster.ts";

export interface DraftCandidate {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  airborne?: boolean;
  parked?: boolean;
  onShift?: boolean;
}

export interface DraftLock {
  net: number;
  behind: number;
  lateral: number;
  x: number;
  y: number;
  z: number;
  heading: number;
}

/**
 * Finds the best moving cab ahead whose wake cone contains `self`.
 * Rejects slow, airborne, parked, vertical-deck-mismatched, misaligned, or wall-occluded leaders.
 */
export function findDraftLeader(
  self: Pick<CarState, "x" | "y" | "z" | "heading" | "vx" | "vy" | "airborne">,
  candidates: readonly DraftCandidate[],
  sightBlocked?: (ax: number, ay: number, bx: number, by: number) => boolean,
): DraftLock | null {
  if (self.airborne || forwardSpeedOf(self) < SLIPSTREAM.minSpeed) return null;
  const sfx = Math.cos(self.heading);
  const sfy = Math.sin(self.heading);
  const span = SLIPSTREAM.maxDistance - SLIPSTREAM.minDistance;

  let best: DraftLock | null = null;
  for (const cand of candidates) {
    if (cand.airborne || cand.parked || cand.onShift === false) continue;
    if (Math.abs(cand.z - self.z) > VERTICAL_CLEARANCE) continue;

    const ls = Math.hypot(cand.vx, cand.vy);
    if (ls < SLIPSTREAM.leaderMinSpeed) continue;
    const lfx = cand.vx / ls;
    const lfy = cand.vy / ls;
    if (sfx * lfx + sfy * lfy < SLIPSTREAM.minHeadingCos) continue;

    const rx = self.x - cand.x;
    const ry = self.y - cand.y;
    const behind = -(rx * lfx + ry * lfy);
    if (behind < SLIPSTREAM.minDistance || behind > SLIPSTREAM.maxDistance) continue;

    const lateral = Math.abs(-rx * lfy + ry * lfx);
    const t = span > 0 ? (behind - SLIPSTREAM.minDistance) / span : 0;
    const maxLateral =
      SLIPSTREAM.nearHalfWidth + t * (SLIPSTREAM.farHalfWidth - SLIPSTREAM.nearHalfWidth);
    if (lateral > maxLateral) continue;
    if (sightBlocked?.(self.x, self.y, cand.x, cand.y)) continue;

    if (
      best === null ||
      behind < best.behind - 1e-6 ||
      (Math.abs(behind - best.behind) <= 1e-6 &&
        (lateral < best.lateral - 1e-6 ||
          (Math.abs(lateral - best.lateral) <= 1e-6 && cand.net < best.net)))
    ) {
      best = {
        net: cand.net,
        behind,
        lateral,
        x: cand.x,
        y: cand.y,
        z: cand.z,
        heading: cand.heading,
      };
    }
  }
  return best;
}

/**
 * Advances slipstream draft charge in `[0, 1]` and reports when a full charge triggers Slingshot.
 */
export function stepDraftCharge(
  charge: number,
  drafting: boolean,
  dt: number,
  reset = false,
): { charge: number; triggered: boolean } {
  if (reset) return { charge: 0, triggered: false };
  if (drafting) {
    const next = charge + dt / SLIPSTREAM.chargeSeconds;
    if (next >= 1) return { charge: 0, triggered: true };
    return { charge: next, triggered: false };
  }
  return { charge: Math.max(0, charge - dt * SLIPSTREAM.decayPerSecond), triggered: false };
}

/**
 * Applies the Slingshot launch velocity surge (+20% top speed cap) and instant Nitro boost.
 */
export function applySlingshotImpulse(car: CarState, spec: CarSpec): void {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const forward = car.vx * fx + car.vy * fy;
  const lateral = -car.vx * fy + car.vy * fx;
  const cap = spec.maxSpeed * SLIPSTREAM.slingshotSpeedFactor;
  const nextForward = Math.max(forward, Math.min(cap, forward + SLIPSTREAM.slingshotImpulse));
  car.vx = nextForward * fx - lateral * fy;
  car.vy = nextForward * fy + lateral * fx;
  car.nitro = Math.min(1, car.nitro + SLIPSTREAM.slingshotNitroBonus);
}
