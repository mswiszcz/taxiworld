import { CUSTOMERS } from "./constants.ts";
import { realSecondsRemaining } from "./countdown.ts";
import type { Landmark, Vec2 } from "./city.ts";
import type { RoadGraph } from "./roadGraph.ts";

export interface FareDestinationOptions {
  position: Vec2;
  heading: number;
  landmarks: readonly Landmark[];
  dropoffs: readonly (Vec2 | null)[];
  graph: Pick<RoadGraph, "path">;
  preferredIndex?: number;
  preferredDestinations?: readonly number[];
  preferredGravity?: number;
  timeLeft?: number;
  carMaxSpeed?: number;
  random: () => number;
  minDistance?: number;
}

export interface FareDestinationChoice {
  landmark: Landmark;
  index: number;
  distance: number;
  routeLength: number;
}

interface CandidateEval {
  routeLength: number;
  departureDot: number;
}

interface Candidate {
  index: number;
  landmark: Landmark;
  dropoff: Vec2;
  distance: number;
  straightDot: number;
  evaluate: () => CandidateEval;
}

const DEPARTURE_LOOKAHEAD_M = 10;
const FALLBACK_DETOUR_FACTOR = 1.35;
const SAMPLE_CAP = 8;
const PREFERRED_TIE_TOLERANCE = 0.15;
const FINAL_RIDE_FORWARD_SHARE = 0.9;

function gap(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function pathLength(from: Vec2, to: Vec2, path: readonly Vec2[] | null): number {
  if (!path || path.length === 0) return gap(from, to) * FALLBACK_DETOUR_FACTOR;
  let total = gap(from, path[0]!) + gap(path.at(-1)!, to);
  for (let i = 1; i < path.length; i++) total += gap(path[i - 1]!, path[i]!);
  return total;
}

function straightAlignment(from: Vec2, heading: number, to: Vec2): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (len <= 1e-6) return 1;
  return (dx * Math.cos(heading) + dy * Math.sin(heading)) / len;
}

function departureAlignment(
  from: Vec2,
  heading: number,
  to: Vec2,
  path: readonly Vec2[] | null,
): number {
  if (path && path.length >= 2) {
    const origin = path[0]!;
    let target = path.at(-1)!;
    for (let i = 1; i < path.length; i++) {
      const vertex = path[i]!;
      if (gap(origin, vertex) >= DEPARTURE_LOOKAHEAD_M) {
        target = vertex;
        break;
      }
    }
    const dx = target[0] - origin[0];
    const dy = target[1] - origin[1];
    const len = Math.hypot(dx, dy);
    if (len > 1e-6) {
      return (dx * Math.cos(heading) + dy * Math.sin(heading)) / len;
    }
  }
  return straightAlignment(from, heading, to);
}

function isForward(straightDot: number, departureDot: number): boolean {
  return departureDot >= 0 && straightDot >= 0;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function pickRandom<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)]!;
}

function toChoice(candidate: Candidate): FareDestinationChoice {
  return {
    landmark: candidate.landmark,
    index: candidate.index,
    distance: candidate.distance,
    routeLength: candidate.evaluate().routeLength,
  };
}

export function lastMinuteCruiseSpeed(carMaxSpeed?: number): number {
  return carMaxSpeed !== undefined && carMaxSpeed > 0
    ? carMaxSpeed * CUSTOMERS.lastMinuteSpeedShare
    : CUSTOMERS.lastMinuteCruiseSpeed;
}

export function estimatedFinishSeconds(routeLength: number, carMaxSpeed?: number): number {
  return routeLength / lastMinuteCruiseSpeed(carMaxSpeed) + CUSTOMERS.lastMinuteOverheadSeconds;
}

export function lastMinuteMaxRoute(timeLeft: number, carMaxSpeed?: number): number {
  const realTimeLeft = realSecondsRemaining(timeLeft);
  return Math.max(
    0,
    (realTimeLeft + CUSTOMERS.lastMinuteBufferSeconds - CUSTOMERS.lastMinuteOverheadSeconds) *
      lastMinuteCruiseSpeed(carMaxSpeed),
  );
}

export function pickFareDestination(options: FareDestinationOptions): FareDestinationChoice | null {
  const {
    position,
    heading,
    landmarks,
    dropoffs,
    graph,
    preferredIndex,
    preferredDestinations,
    preferredGravity = 1,
    timeLeft,
    carMaxSpeed,
    random,
  } = options;
  const candidates: Candidate[] = [];
  for (let index = 0; index < landmarks.length; index++) {
    const dropoff = dropoffs[index];
    if (!dropoff) continue;
    const landmark = landmarks[index]!;
    const distance = gap(position, dropoff);
    const straightDot = straightAlignment(position, heading, dropoff);
    let cached: CandidateEval | undefined;
    candidates.push({
      index,
      landmark,
      dropoff,
      distance,
      straightDot,
      evaluate: () => {
        if (!cached) {
          const path = graph.path(position, dropoff);
          cached = {
            routeLength: pathLength(position, dropoff, path),
            departureDot: departureAlignment(position, heading, dropoff, path),
          };
        }
        return cached;
      },
    });
  }
  if (candidates.length === 0) return null;

  const lastMinute = timeLeft !== undefined && timeLeft <= CUSTOMERS.lastMinuteThresholdSeconds;
  const finalRide = timeLeft !== undefined && timeLeft <= CUSTOMERS.finalRideThresholdSeconds;
  const maxRoute = lastMinute ? lastMinuteMaxRoute(timeLeft, carMaxSpeed) : Infinity;
  const normalMin = options.minDistance ?? CUSTOMERS.minFareDistance;
  const lastMinuteMin = options.minDistance ?? CUSTOMERS.lastMinuteMinDistance;

  const preferred =
    preferredIndex !== undefined
      ? candidates.find((candidate) => candidate.index === preferredIndex)
      : undefined;
  if (preferred && !finalRide) {
    const preferredMin = lastMinute && maxRoute < normalMin ? lastMinuteMin : normalMin;
    if (
      preferred.distance >= preferredMin &&
      preferred.straightDot >= 0 &&
      (!lastMinute || preferred.distance <= maxRoute)
    ) {
      const evaluated = preferred.evaluate();
      if (
        isForward(preferred.straightDot, evaluated.departureDot) &&
        (!lastMinute || evaluated.routeLength <= maxRoute)
      ) {
        return toChoice(preferred);
      }
    }
  }

  const preferredSet =
    preferredDestinations && preferredDestinations.length > 0
      ? new Set(preferredDestinations)
      : null;
  const preferSubset = preferredSet !== null && random() < preferredGravity;

  if (!lastMinute) {
    if (preferSubset) {
      const subset = candidates.filter(
        (candidate) => preferredSet.has(candidate.index) && candidate.distance >= normalMin,
      );
      if (subset.length > 0) {
        return pickNormalDestination(subset, normalMin, preferred, random);
      }
    }
    return pickNormalDestination(candidates, normalMin, preferred, random);
  }
  if (preferSubset) {
    const subset = candidates.filter((candidate) => preferredSet.has(candidate.index));
    if (subset.length > 0) {
      const subsetChoice = pickLastMinuteDestination(
        subset,
        normalMin,
        lastMinuteMin,
        maxRoute,
        random,
        timeLeft,
        finalRide,
        carMaxSpeed,
        true,
      );
      if (subsetChoice) return subsetChoice;
    }
  }
  return pickLastMinuteDestination(
    candidates,
    normalMin,
    lastMinuteMin,
    maxRoute,
    random,
    timeLeft,
    finalRide,
    carMaxSpeed,
  )!;
}

function pickNormalDestination(
  candidates: readonly Candidate[],
  normalMin: number,
  preferred: Candidate | undefined,
  random: () => number,
): FareDestinationChoice {
  const filtered = candidates.filter((candidate) => candidate.distance >= normalMin);
  const pool = filtered.length > 0 ? filtered : candidates;

  const tierA = collectForwardSample(
    shuffle(
      pool.filter((candidate) => candidate.straightDot >= 0),
      random,
    ),
  );
  if (tierA.length > 0) return toChoice(pickRandom(tierA, random));

  const tierB = collectForwardSample(
    shuffle(
      pool.filter((candidate) => candidate.straightDot < 0),
      random,
    ),
  );
  if (tierB.length > 0) return toChoice(pickRandom(tierB, random));

  let best = pool[0]!;
  let maxDeparture = best.evaluate().departureDot;
  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i]!;
    const dot = candidate.evaluate().departureDot;
    if (dot > maxDeparture || (dot === maxDeparture && candidate.straightDot > best.straightDot)) {
      maxDeparture = dot;
      best = candidate;
    }
  }
  if (
    preferred &&
    pool.includes(preferred) &&
    preferred.evaluate().departureDot >= maxDeparture - PREFERRED_TIE_TOLERANCE
  ) {
    return toChoice(preferred);
  }
  return toChoice(best);
}

function collectForwardSample(shuffled: readonly Candidate[]): Candidate[] {
  const matches: Candidate[] = [];
  for (const candidate of shuffled) {
    if (candidate.evaluate().departureDot >= 0) {
      matches.push(candidate);
      if (matches.length >= SAMPLE_CAP) break;
    }
  }
  return matches;
}

function pickLongest(list: readonly Candidate[]): Candidate {
  let best = list[0]!;
  for (let i = 1; i < list.length; i++) {
    const candidate = list[i]!;
    const aEval = candidate.evaluate();
    const bEval = best.evaluate();
    const lenDiff = aEval.routeLength - bEval.routeLength;
    if (lenDiff > 1e-6) {
      best = candidate;
    } else if (Math.abs(lenDiff) <= 1e-6) {
      const dotDiff = aEval.departureDot - bEval.departureDot;
      if (
        dotDiff > 1e-6 ||
        (Math.abs(dotDiff) <= 1e-6 && candidate.straightDot > best.straightDot)
      ) {
        best = candidate;
      }
    }
  }
  return best;
}

function fillsRemainingTime(
  candidate: Candidate,
  longestAny: Candidate,
  timeLeft: number,
  carMaxSpeed?: number,
): boolean {
  const route = candidate.evaluate().routeLength;
  const maxLen = longestAny.evaluate().routeLength;
  return (
    route >= maxLen * FINAL_RIDE_FORWARD_SHARE ||
    realSecondsRemaining(timeLeft) - estimatedFinishSeconds(route, carMaxSpeed) <=
      CUSTOMERS.pickupCutoffSeconds
  );
}

function pickLastMinuteDestination(
  candidates: readonly Candidate[],
  normalMin: number,
  lastMinuteMin: number,
  maxRoute: number,
  random: () => number,
  timeLeft: number,
  finalRide: boolean,
  carMaxSpeed?: number,
  strictFittingOnly = false,
): FareDestinationChoice | null {
  if (finalRide) {
    const fitting = candidates.filter(
      (candidate) =>
        candidate.distance >= lastMinuteMin &&
        candidate.distance <= maxRoute &&
        candidate.evaluate().routeLength <= maxRoute,
    );
    if (fitting.length > 0) {
      const longestAny = pickLongest(fitting);
      const tierA = fitting.filter((candidate) =>
        isForward(candidate.straightDot, candidate.evaluate().departureDot),
      );
      if (tierA.length > 0) {
        const bestA = pickLongest(tierA);
        if (fillsRemainingTime(bestA, longestAny, timeLeft, carMaxSpeed)) return toChoice(bestA);
      }
      const tierB = fitting.filter((candidate) => candidate.evaluate().departureDot >= 0);
      if (tierB.length > 0) {
        const bestB = pickLongest(tierB);
        if (fillsRemainingTime(bestB, longestAny, timeLeft, carMaxSpeed)) return toChoice(bestB);
      }
      return toChoice(longestAny);
    }
  }

  const bands = [
    candidates.filter(
      (candidate) => candidate.distance >= normalMin && candidate.distance <= maxRoute,
    ),
    candidates.filter(
      (candidate) =>
        candidate.distance >= lastMinuteMin &&
        candidate.distance < normalMin &&
        candidate.distance <= maxRoute,
    ),
  ];

  for (const band of bands) {
    const fitting = band.filter((candidate) => candidate.evaluate().routeLength <= maxRoute);
    if (fitting.length === 0) continue;
    const tierA = fitting.filter((candidate) =>
      isForward(candidate.straightDot, candidate.evaluate().departureDot),
    );
    if (tierA.length > 0) return toChoice(pickRandom(tierA, random));
    const tierB = fitting.filter((candidate) => candidate.evaluate().departureDot >= 0);
    if (tierB.length > 0) return toChoice(pickRandom(tierB, random));
    const best = [...fitting].sort((a, b) => {
      const dotDiff = b.evaluate().departureDot - a.evaluate().departureDot;
      if (Math.abs(dotDiff) > 1e-6) return dotDiff;
      return a.evaluate().routeLength - b.evaluate().routeLength;
    })[0]!;
    return toChoice(best);
  }

  if (strictFittingOnly) return null;

  const eligible = candidates.filter((candidate) => candidate.distance >= lastMinuteMin);
  const pool = [...(eligible.length > 0 ? eligible : candidates)]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, SAMPLE_CAP);
  let shortest = Infinity;
  for (const candidate of pool) {
    shortest = Math.min(shortest, candidate.evaluate().routeLength);
  }
  const forwardClose = pool
    .filter(
      (candidate) =>
        candidate.evaluate().departureDot >= 0 &&
        candidate.evaluate().routeLength <= shortest * FALLBACK_DETOUR_FACTOR,
    )
    .sort((a, b) => a.evaluate().routeLength - b.evaluate().routeLength);
  if (forwardClose.length > 0) return toChoice(forwardClose[0]!);

  const closest = [...pool].sort((a, b) => a.evaluate().routeLength - b.evaluate().routeLength)[0]!;
  return toChoice(closest);
}
