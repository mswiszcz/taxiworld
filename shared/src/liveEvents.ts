import type { CityData, Vec2 } from "./city.ts";
import type { ItemId } from "./constants.ts";

export const LIVE_EVENT_KINDS = [
  "royalWedding",
  "diplomaticDelegation",
  "redCarpet",
  "westEndGala",
  "museumHeist",
  "hotPotato",
  "touristFlood",
] as const;
export type LiveEventKind = (typeof LIVE_EVENT_KINDS)[number];

export const LIVE_EVENT_PHASES = ["telegraph", "active"] as const;
export type LiveEventPhase = (typeof LIVE_EVENT_PHASES)[number];

export const CUSTOMER_ROLES = ["eventVip", "robber", "hotPotato", "tourist"] as const;
export type CustomerRole = (typeof CUSTOMER_ROLES)[number];

export const FARE_ROLES = ["eventVip", "robber", "arrested", "hotPotato"] as const;
export type FareRole = (typeof FARE_ROLES)[number];

export const HOT_POTATO_ITEMS = ["minister", "briefcase"] as const;
export type HotPotatoItem = (typeof HOT_POTATO_ITEMS)[number];

export type LiveEventCategory = "vipGathering" | "heist" | "hotPotato" | "touristFlood";

export interface LiveEventSpec {
  id: LiveEventKind;
  category: LiveEventCategory;
  title: string;
  short: string;
  icon: string;
  color: string;
  weight: number;
  landmarks: readonly string[];
  calloutSub: string;
}

export const LIVE_EVENTS: Record<LiveEventKind, LiveEventSpec> = {
  royalWedding: {
    id: "royalWedding",
    category: "vipGathering",
    title: "Royal Wedding",
    short: "ROYAL WEDDING",
    icon: "💍",
    color: "#ffd60a",
    weight: 7,
    landmarks: [
      "westminster-abbey",
      "victoria-memorial",
      "st-martin-in-the-fields",
      "two-temple-place",
      "covent-garden-market",
      "burlington-arcade",
    ],
    calloutSub: "Wedding VIPs across London — 3× fares!",
  },
  diplomaticDelegation: {
    id: "diplomaticDelegation",
    category: "vipGathering",
    title: "Diplomatic Delegation",
    short: "VIP DELEGATION",
    icon: "🎩",
    color: "#f59e0b",
    weight: 6,
    landmarks: [
      "downing-street",
      "london-waterloo",
      "horse-guards",
      "piccadilly-circus",
      "two-temple-place",
      "victoria-memorial",
    ],
    calloutSub: "VIP delegates across London — 3× fares!",
  },
  redCarpet: {
    id: "redCarpet",
    category: "vipGathering",
    title: "Red Carpet Premiere",
    short: "RED CARPET",
    icon: "🎬",
    color: "#ec4899",
    weight: 6,
    landmarks: [
      "leicester-square",
      "bfi-imax",
      "royal-academy",
      "covent-garden-market",
      "westminster-bridge",
      "national-theatre",
    ],
    calloutSub: "A-list VIPs leaving venues — 3× fares!",
  },
  westEndGala: {
    id: "westEndGala",
    category: "vipGathering",
    title: "West End Gala",
    short: "WEST END GALA",
    icon: "🎭",
    color: "#a855f7",
    weight: 6,
    landmarks: [
      "covent-garden-market",
      "piccadilly-circus",
      "national-theatre",
      "parliament-square",
      "victoria-memorial",
      "two-temple-place",
    ],
    calloutSub: "Gala VIPs across London — 3× fares!",
  },
  museumHeist: {
    id: "museumHeist",
    category: "heist",
    title: "Museum Heist",
    short: "MUSEUM HEIST",
    icon: "🚨",
    color: "#ef4444",
    weight: 25,
    landmarks: [
      "national-gallery",
      "royal-academy",
      "london-transport-museum",
      "burlington-arcade",
      "two-temple-place",
      "victoria-memorial",
      "national-theatre",
      "westminster-abbey",
    ],
    calloutSub: "Simultaneous heists! Grab a Robber or Police Siren!",
  },
  hotPotato: {
    id: "hotPotato",
    category: "hotPotato",
    title: "Hot Potato",
    short: "HOT POTATO",
    icon: "🔥",
    color: "#ff5722",
    weight: 25,
    landmarks: [
      "parliament-square",
      "downing-street",
      "trafalgar-square",
      "piccadilly-circus",
      "leicester-square",
      "covent-garden-market",
      "charing-cross",
    ],
    calloutSub: "Minister & Red Briefcase — deliver one, or reunite BOTH for 2× Jackpot!",
  },
  touristFlood: {
    id: "touristFlood",
    category: "touristFlood",
    title: "Tourist Flood",
    short: "TOURIST FLOOD",
    icon: "🚌",
    color: "#ef4444",
    weight: 25,
    landmarks: [
      "big-ben",
      "trafalgar-square",
      "london-waterloo",
      "covent-garden-market",
      "victoria-memorial",
      "piccadilly-circus",
      "london-eye",
      "national-theatre",
      "somerset-house",
      "two-temple-place",
      "westminster-abbey",
      "royal-academy",
    ],
    calloutSub: "Hit a Red Bus Portal · Hop-On Tourists · Sweep Their Stops!",
  },
};

export const POLICE_PRECINCT_LANDMARKS = [
  "bow-street-police-museum",
  "horse-guards",
  "downing-street",
] as const;

export const HEIST_ESCAPE_LANDMARKS = [
  "embankment",
  "london-waterloo",
  "bfi-imax",
  "westminster-bridge",
  "big-ben",
  "london-eye",
  "victoria-memorial",
  "two-temple-place",
] as const;

export const TOUR_HUB_LANDMARKS = [
  "big-ben",
  "trafalgar-square",
  "london-waterloo",
  "covent-garden-market",
  "victoria-memorial",
  "piccadilly-circus",
  "london-eye",
  "national-theatre",
  "somerset-house",
  "two-temple-place",
  "westminster-abbey",
  "royal-academy",
] as const;

export const GETAWAY_GADGETS = [
  "oilSlick",
  "rocketSpring",
  "vault",
  "superBumper",
] as const satisfies readonly ItemId[];

export const LIVE_EVENT_CONFIG = {
  startAtSeconds: 60,
  telegraphSeconds: 8,
  vipDurationSeconds: 35,
  heistDurationSeconds: 35,
  vipCount: 5,
  vipRadius: 85,
  vipFareMultiplier: 3,
  vipRefillAfterSeconds: 15,
  vipRefillTargetPerSite: 3,
  robberCount: 3,
  robberRadius: 70,
  robberMinEscapeDistance: 600,
  robberFareMultiplier: 3.5,
  sirenCount: 4,
  sirenMinDistance: 25,
  sirenMaxDistance: 90,
  sirenPickupRadius: 5,
  sirenRespawnSeconds: 6,
  policeSirenSeconds: 35,
  arrestInstantTip: 20,
  bookingFareMultiplier: 3,
  bookingMinPayout: 90,
  siteMinSpacing: 450,
  botPullRadius: 420,
  botEventVipDelaySeconds: 4,
  botRobberDelaySeconds: 8,
  botRoleCapShare: 0.5,
  hotPotatoDurationSeconds: 40,
  hotPotatoMinDistance: 600,
  hotPotatoSiteMinSpacing: 320,
  hotPotatoFareMultiplier: 2.5,
  hotPotatoBaseBounty: 25,
  hotPotatoPassBonus: 25,
  hotPotatoMaxPasses: 8,
  hotPotatoPassTimeTopUp: 5,
  hotPotatoClosingFactor: 0.6,
  hotPotatoPickupImmunitySeconds: 2,
  hotPotatoCarrierShove: 14,
  hotPotatoReunionMinBonus: 100,
  botHotPotatoDelaySeconds: 6,
  botHotPotatoChaseRadius: 100,
  touristFloodDurationSeconds: 40,
  tourBusSeconds: 30,
  tourBusCapacity: 8,
  tourBusPortalRadius: 6,
  tourBusPortalMinSpacing: 260,
  tourBusScoopRadius: 14,
  tourBusScoopSpeed: 28,
  tourHopOffRadius: 18,
  tourHopOffSpeed: 32,
  tourSightRadius: 55,
  tourSightCooldownSeconds: 10,
  tourSightPayPerRider: 2,
  tourHubRadius: 18,
  tourHubMinSpacing: 280,
  tourUnloadPayPerRider: 10,
  tourCrowdBonusPerRider: 0.12,
  tourAutoUnloadPerRider: 5,
  tourStealMax: 2,
  tourBusSpillMoney: 25,
  touristsPerSite: 6,
  touristRadius: 95,
  touristRefillIntervalSeconds: 4,
  touristRefillMinPerSite: 3,
  touristRefillBusClearance: 30,
  touristRouteMinDistance: 350,
  touristRouteMaxDistance: 1000,
  botTouristDelaySeconds: 4,
  botTourBusCapShare: 0.3,
  botTourBusMax: 14,
  orbStaggerGapSeconds: 2,
} as const;

export interface EventSite {
  landmark: number;
  position: Vec2;
}

export interface LiveEventScalePlan {
  siteCount: number;
  countPerSite: number;
  sirenCount: number;
  maxPoliceCabs: number;
  busPortalCount: number;
  tourHubCount: number;
}

export function scaleLiveEvent(kind: LiveEventKind, cabCount: number): LiveEventScalePlan {
  const cabs = Math.max(1, cabCount);
  const category = LIVE_EVENTS[kind].category;
  if (category === "hotPotato") {
    return {
      siteCount: 2,
      countPerSite: 1,
      sirenCount: 0,
      maxPoliceCabs: 0,
      busPortalCount: 0,
      tourHubCount: 0,
    };
  }
  if (category === "touristFlood") {
    const siteCount = cabs >= 36 ? 8 : cabs >= 18 ? 5 : cabs >= 10 ? 4 : 3;
    const busPortalCount = cabs >= 36 ? 8 : cabs >= 18 ? 5 : cabs >= 10 ? 4 : 2;
    return {
      siteCount,
      countPerSite: LIVE_EVENT_CONFIG.touristsPerSite,
      sirenCount: 0,
      maxPoliceCabs: 0,
      busPortalCount,
      tourHubCount: siteCount,
    };
  }
  if (category === "heist") {
    const siteCount = cabs >= 36 ? 4 : cabs >= 18 ? 3 : cabs >= 10 ? 2 : 1;
    const countPerSite = cabs >= 36 ? 4 : LIVE_EVENT_CONFIG.robberCount;
    const totalRobbers = siteCount * countPerSite;
    const sirenCount = Math.min(10, Math.max(LIVE_EVENT_CONFIG.sirenCount, siteCount * 2));
    const maxPoliceCabs = Math.max(LIVE_EVENT_CONFIG.sirenCount, Math.ceil(totalRobbers * 1.25));
    return {
      siteCount,
      countPerSite,
      sirenCount,
      maxPoliceCabs,
      busPortalCount: 0,
      tourHubCount: 0,
    };
  }
  const siteCount = cabs >= 36 ? 4 : cabs >= 18 ? 3 : cabs >= 10 ? 2 : 1;
  const countPerSite = cabs >= 36 ? 5 : cabs >= 18 ? 4 : LIVE_EVENT_CONFIG.vipCount;
  return {
    siteCount,
    countPerSite,
    sirenCount: 0,
    maxPoliceCabs: 0,
    busPortalCount: 0,
    tourHubCount: 0,
  };
}

export function hotPotatoJackpot(passes: number): number {
  const clamped = Math.min(LIVE_EVENT_CONFIG.hotPotatoMaxPasses, Math.max(0, Math.floor(passes)));
  return LIVE_EVENT_CONFIG.hotPotatoBaseBounty + clamped * LIVE_EVENT_CONFIG.hotPotatoPassBonus;
}

export function hotPotatoReunionBonus(jackpotA: number, jackpotB: number): number {
  return Math.max(LIVE_EVENT_CONFIG.hotPotatoReunionMinBonus, jackpotA + jackpotB);
}

export function tourHopOffPayout(
  ridersDropped: number,
  totalAboardBeforeDrop: number,
): { earned: number; crowdMult: number } {
  const dropped = Math.max(0, Math.floor(ridersDropped));
  if (dropped === 0) return { earned: 0, crowdMult: 1 };
  const aboard = Math.max(dropped, Math.floor(totalAboardBeforeDrop));
  const crowdMult =
    Math.round((1 + LIVE_EVENT_CONFIG.tourCrowdBonusPerRider * Math.max(0, aboard - 1)) * 100) /
    100;
  const earned = Math.round(dropped * LIVE_EVENT_CONFIG.tourUnloadPayPerRider * crowdMult);
  return { earned, crowdMult };
}

export function pickTourSiteRoutes(
  sites: readonly EventSite[],
  random: () => number,
): Map<number, number[]> {
  const routes = new Map<number, number[]>();
  if (sites.length < 2) {
    for (const site of sites) routes.set(site.landmark, []);
    return routes;
  }
  const minDist = LIVE_EVENT_CONFIG.touristRouteMinDistance;
  const maxDist = LIVE_EVENT_CONFIG.touristRouteMaxDistance;
  for (const site of sites) {
    const others = sites
      .filter((other) => other.landmark !== site.landmark)
      .map((other) => ({
        landmark: other.landmark,
        dist: Math.hypot(
          other.position[0] - site.position[0],
          other.position[1] - site.position[1],
        ),
      }));
    const desired = others.length >= 5 ? 3 : Math.min(2, others.length);
    const inBand = others.filter((o) => o.dist >= minDist && o.dist <= maxDist);
    const farEnough = others.filter((o) => o.dist > maxDist);
    const closer = others.filter((o) => o.dist < minDist).sort((a, b) => b.dist - a.dist);
    const picked: number[] = [];
    const drawFrom = (bucket: { landmark: number; dist: number }[]) => {
      const pool = [...bucket];
      while (picked.length < desired && pool.length > 0) {
        const idx = Math.floor(random() * pool.length);
        const entry = pool.splice(idx, 1)[0]!;
        if (!picked.includes(entry.landmark)) picked.push(entry.landmark);
      }
    };
    drawFrom(inBand);
    drawFrom(farEnough);
    drawFrom(closer);
    routes.set(site.landmark, picked);
  }
  return routes;
}

export function pickLiveEventKind(roll: number, exclude?: LiveEventKind | null): LiveEventKind {
  const pool: readonly LiveEventKind[] = exclude
    ? LIVE_EVENT_KINDS.filter((kind) => kind !== exclude)
    : LIVE_EVENT_KINDS;
  let total = 0;
  for (const kind of pool) total += LIVE_EVENTS[kind].weight;
  if (!(roll >= 0 && roll < 1) || total <= 0) return pool[0]!;
  let cumulative = 0;
  for (const kind of pool) {
    cumulative += LIVE_EVENTS[kind].weight;
    if (roll * total < cumulative) return kind;
  }
  return pool[pool.length - 1]!;
}

function pickSpacedSites(
  candidates: readonly EventSite[],
  count: number,
  minSpacing: number,
  random: () => number,
): EventSite[] {
  if (candidates.length === 0 || count <= 0) return [];
  const pool = [...candidates];
  const firstIdx = Math.floor(random() * pool.length);
  const chosen: EventSite[] = [pool.splice(firstIdx, 1)[0]!];
  while (chosen.length < count && pool.length > 0) {
    const spaced = pool.filter((entry) =>
      chosen.every(
        (picked) =>
          Math.hypot(
            entry.position[0] - picked.position[0],
            entry.position[1] - picked.position[1],
          ) >= minSpacing,
      ),
    );
    if (spaced.length === 0) break;
    const pick = spaced[Math.floor(random() * spaced.length)]!;
    chosen.push(pick);
    const idx = pool.indexOf(pick);
    if (idx !== -1) pool.splice(idx, 1);
  }
  return chosen;
}

export function resolveEventSites(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
    hotspots?: readonly string[];
  },
  kind: LiveEventKind,
  count: number,
  random: () => number,
  minSpacing = kind === "hotPotato"
    ? LIVE_EVENT_CONFIG.hotPotatoSiteMinSpacing
    : LIVE_EVENT_CONFIG.siteMinSpacing,
): EventSite[] {
  const preferred: EventSite[] = [];
  const seen = new Set<number>();
  for (const id of LIVE_EVENTS[kind].landmarks) {
    const index = city.data.landmarks.findIndex((l) => l.id === id);
    if (index !== -1 && !seen.has(index) && city.dropoffs[index]) {
      seen.add(index);
      preferred.push({ landmark: index, position: city.dropoffs[index]! });
    }
  }
  const hotspotSet = new Set(city.hotspots ?? []);
  const hotspots: EventSite[] = [];
  const allValid: EventSite[] = [];
  city.data.landmarks.forEach((l, index) => {
    const point = city.dropoffs[index];
    if (!point) return;
    const entry = { landmark: index, position: point };
    allValid.push(entry);
    if (hotspotSet.has(l.id) && !seen.has(index)) hotspots.push(entry);
  });

  const primaryPool = preferred.length > 0 ? preferred : hotspots.length > 0 ? hotspots : allValid;
  const chosen = pickSpacedSites(primaryPool, count, minSpacing, random);
  if (chosen.length < count) {
    const pickedIds = new Set(chosen.map((s) => s.landmark));
    const extraPool = [...hotspots, ...allValid].filter((s) => !pickedIds.has(s.landmark));
    while (chosen.length < count && extraPool.length > 0) {
      const spaced = extraPool.filter((entry) =>
        chosen.every(
          (picked) =>
            Math.hypot(
              entry.position[0] - picked.position[0],
              entry.position[1] - picked.position[1],
            ) >= minSpacing,
        ),
      );
      if (spaced.length === 0) break;
      const pick = spaced[Math.floor(random() * spaced.length)]!;
      chosen.push(pick);
      pickedIds.add(pick.landmark);
      for (let i = extraPool.length - 1; i >= 0; i--) {
        if (extraPool[i]!.landmark === pick.landmark) extraPool.splice(i, 1);
      }
    }
  }
  return chosen;
}

export function resolveEventLandmark(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
    hotspots?: readonly string[];
  },
  kind: LiveEventKind,
  random: () => number,
): EventSite | null {
  return resolveEventSites(city, kind, 1, random)[0] ?? null;
}

export function resolveTourHubs(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
    hotspots?: readonly string[];
  },
  count: number,
  random: () => number,
): EventSite[] {
  const preferred: EventSite[] = [];
  const seen = new Set<number>();
  for (const id of TOUR_HUB_LANDMARKS) {
    const index = city.data.landmarks.findIndex((l) => l.id === id);
    if (index !== -1 && !seen.has(index) && city.dropoffs[index]) {
      seen.add(index);
      preferred.push({ landmark: index, position: city.dropoffs[index]! });
    }
  }
  const fallback: EventSite[] = [];
  city.data.landmarks.forEach((_l, index) => {
    const point = city.dropoffs[index];
    if (point && !seen.has(index)) fallback.push({ landmark: index, position: point });
  });
  const chosen: EventSite[] = [];
  const pickedIds = new Set<number>();
  const fillFrom = (candidates: readonly EventSite[], minSpacing: number) => {
    const pool = candidates.filter((c) => !pickedIds.has(c.landmark));
    if (chosen.length === 0 && pool.length > 0 && count > 0) {
      const first = pool.splice(Math.floor(random() * pool.length), 1)[0]!;
      chosen.push(first);
      pickedIds.add(first.landmark);
    }
    while (chosen.length < count && pool.length > 0) {
      const spaced =
        minSpacing > 0
          ? pool.filter((entry) =>
              chosen.every(
                (picked) =>
                  Math.hypot(
                    entry.position[0] - picked.position[0],
                    entry.position[1] - picked.position[1],
                  ) >= minSpacing,
              ),
            )
          : pool;
      if (spaced.length === 0) break;
      const pick = spaced[Math.floor(random() * spaced.length)]!;
      chosen.push(pick);
      pickedIds.add(pick.landmark);
      const idx = pool.indexOf(pick);
      if (idx !== -1) pool.splice(idx, 1);
    }
  };
  const primary = preferred.length > 0 ? preferred : fallback;
  const secondary = preferred.length > 0 ? fallback : [];
  for (const spacing of [LIVE_EVENT_CONFIG.tourHubMinSpacing, 160, 0]) {
    fillFrom(primary, spacing);
    if (secondary.length > 0) fillFrom(secondary, spacing);
    if (chosen.length >= count) break;
  }
  return chosen;
}

export function resolvePolicePrecinct(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
  },
  heistLandmark: number,
): EventSite | null {
  for (const id of POLICE_PRECINCT_LANDMARKS) {
    const index = city.data.landmarks.findIndex((l) => l.id === id);
    if (index !== -1 && index !== heistLandmark && city.dropoffs[index]) {
      return { landmark: index, position: city.dropoffs[index]! };
    }
  }
  const heistPos = city.dropoffs[heistLandmark];
  let bestIndex = -1;
  let bestDist = -1;
  city.dropoffs.forEach((point, index) => {
    if (!point || index === heistLandmark) return;
    const dist = heistPos ? Math.hypot(point[0] - heistPos[0], point[1] - heistPos[1]) : 0;
    if (dist > bestDist) {
      bestDist = dist;
      bestIndex = index;
    }
  });
  return bestIndex !== -1 ? { landmark: bestIndex, position: city.dropoffs[bestIndex]! } : null;
}

export function pickHotPotatoDestination(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
  },
  origins: Vec2 | readonly Vec2[],
  exclude: number | readonly number[],
  random: () => number,
): { landmark: number; position: Vec2; distance: number } | null {
  const originList: readonly Vec2[] =
    Array.isArray(origins) && typeof origins[0] === "number"
      ? [origins as Vec2]
      : (origins as readonly Vec2[]);
  const excludeSet = new Set(Array.isArray(exclude) ? exclude : [exclude]);
  const candidates: { landmark: number; position: Vec2; distance: number }[] = [];
  city.data.landmarks.forEach((_lm, index) => {
    const point = city.dropoffs[index];
    if (!point || excludeSet.has(index)) return;
    let minDist = Infinity;
    for (const origin of originList) {
      const d = Math.hypot(point[0] - origin[0], point[1] - origin[1]);
      if (d < minDist) minDist = d;
    }
    if (Number.isFinite(minDist)) {
      candidates.push({ landmark: index, position: point, distance: minDist });
    }
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.distance - a.distance);
  // Always pick from the top 3 farthest cross-city destinations so Hot Potato is the longest run
  const topPool = candidates.slice(0, Math.min(3, candidates.length));
  return topPool[Math.floor(random() * topPool.length)]!;
}

export function pickHeistEscapeLandmark(
  city: {
    data: Pick<CityData, "landmarks">;
    dropoffs: readonly (Vec2 | null)[];
  },
  origin: Vec2,
  excludeIndex: number,
  random: () => number,
): { landmark: number; position: Vec2; distance: number } | null {
  const candidates: { landmark: number; position: Vec2; distance: number }[] = [];
  const preferredSet = new Set<string>(HEIST_ESCAPE_LANDMARKS);
  const preferred: { landmark: number; position: Vec2; distance: number }[] = [];
  city.data.landmarks.forEach((lm, index) => {
    const point = city.dropoffs[index];
    if (!point || index === excludeIndex) return;
    const distance = Math.hypot(point[0] - origin[0], point[1] - origin[1]);
    const entry = { landmark: index, position: point, distance };
    candidates.push(entry);
    if (preferredSet.has(lm.id) && distance >= LIVE_EVENT_CONFIG.robberMinEscapeDistance) {
      preferred.push(entry);
    }
  });
  if (preferred.length > 0) {
    return preferred[Math.floor(random() * preferred.length)]!;
  }
  const far = candidates.filter((c) => c.distance >= LIVE_EVENT_CONFIG.robberMinEscapeDistance);
  if (far.length > 0) return far[Math.floor(random() * far.length)]!;
  candidates.sort((a, b) => b.distance - a.distance);
  return candidates[0] ?? null;
}
