import { CORRIDOR, CUSTOMERS, type CityData, type Vec2 } from "@taxiworld/shared";
import type { CorridorPickupZone } from "./customers.ts";

interface Hub {
  index: number;
  position: Vec2;
  landmarkIndices: number[];
}

export type CorridorAct = 1 | 2 | 3;

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function dedupeHubs(hubs: readonly Hub[]): Hub[] {
  const kept: Hub[] = [];
  for (const hub of hubs) {
    if (kept.every((other) => dist(other.position, hub.position) >= CORRIDOR.hubRadius * 0.75)) {
      kept.push(hub);
    }
  }
  return kept.length > 0 ? kept : [...hubs];
}

export class CorridorDirector {
  readonly enabled: boolean;
  private readonly hubs: Hub[];
  private readonly pair1: readonly [Hub, Hub] | null = null;
  private readonly pair2: readonly [Hub, Hub] | null = null;
  private readonly finale: Hub | null = null;
  private origin = 0;

  constructor(
    city: {
      data: Pick<CityData, "landmarks">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots: readonly string[];
    },
    enabled: boolean,
    private readonly random: () => number,
  ) {
    const validLandmarks = city.data.landmarks.flatMap((landmark, index) => {
      const dropoff = city.dropoffs[index];
      return dropoff ? [{ id: landmark.id, index, position: dropoff }] : [];
    });
    const hotspotSet = new Set(city.hotspots);
    const hotspotHubs = validLandmarks.filter((entry) => hotspotSet.has(entry.id));
    const seeds = hotspotHubs.length > 0 ? hotspotHubs : validLandmarks;

    const rawHubs: Hub[] = seeds.map((seed) => {
      const nearby = validLandmarks
        .filter((entry) => dist(entry.position, seed.position) <= CORRIDOR.hubRadius)
        .map((entry) => entry.index);
      return {
        index: seed.index,
        position: seed.position,
        landmarkIndices: nearby.length > 0 ? nearby : [seed.index],
      };
    });

    this.hubs = dedupeHubs(rawHubs);
    this.enabled = enabled && this.hubs.length >= 3;
    if (!this.enabled) return;

    const pairs = this.buildPairs();
    if (pairs.length > 0) {
      this.pair1 = pairs[0]!;
      const disjoint = pairs.filter(
        ([a, b]) =>
          a !== this.pair1![0] &&
          a !== this.pair1![1] &&
          b !== this.pair1![0] &&
          b !== this.pair1![1],
      );
      const distinctPair = pairs.filter(
        ([a, b]) =>
          !(
            (a === this.pair1![0] && b === this.pair1![1]) ||
            (a === this.pair1![1] && b === this.pair1![0])
          ),
      );
      this.pair2 = disjoint[0] ?? distinctPair[0] ?? this.pair1;
    } else {
      const only = this.hubs[0]!;
      this.pair1 = [only, only];
      this.pair2 = [only, only];
    }

    const usedInPairs = new Set([this.pair1[0], this.pair1[1], this.pair2[0], this.pair2[1]]);
    const unused = shuffled(
      this.hubs.filter((hub) => !usedInPairs.has(hub)),
      this.random,
    );
    this.finale = unused[0] ?? this.pair2[0];
  }

  private buildPairs(): [Hub, Hub][] {
    const inBand: [Hub, Hub][] = [];
    const fallback: { pair: [Hub, Hub]; gap: number }[] = [];
    for (let i = 0; i < this.hubs.length; i++) {
      for (let j = i + 1; j < this.hubs.length; j++) {
        const a = this.hubs[i]!;
        const b = this.hubs[j]!;
        const gap = dist(a.position, b.position);
        fallback.push({ pair: [a, b], gap });
        if (gap >= CORRIDOR.minPairDistance && gap <= CORRIDOR.maxPairDistance) {
          inBand.push([a, b]);
        }
      }
    }
    if (inBand.length > 0) return shuffled(inBand, this.random);
    fallback.sort((a, b) => b.gap - a.gap);
    return fallback.map((entry) => entry.pair);
  }

  reset(now: number): void {
    this.origin = now;
  }

  actAt(now: number): CorridorAct {
    const elapsed = now - this.origin;
    if (elapsed >= CORRIDOR.finaleAtSeconds) return 3;
    if (elapsed >= CORRIDOR.act2AtSeconds) return 2;
    return 1;
  }

  private activePair(now: number): readonly [Hub, Hub] | null {
    if (!this.enabled) return null;
    return this.actAt(now) === 2 ? this.pair2 : this.pair1;
  }

  activeHubPositions(now: number): Vec2[] {
    if (!this.enabled || this.hubs.length === 0) return [];
    if (this.actAt(now) === 3 && this.finale) return [this.finale.position];
    const pair = this.activePair(now);
    if (!pair) return [];
    return pair[0] === pair[1] ? [pair[0].position] : [pair[0].position, pair[1].position];
  }

  clusterHubPositions(): Vec2[] {
    if (!this.enabled || this.hubs.length === 0) return [];
    const ordered: Hub[] = [];
    const seen = new Set<Hub>();
    const push = (hub: Hub | undefined) => {
      if (hub && !seen.has(hub)) {
        seen.add(hub);
        ordered.push(hub);
      }
    };
    push(this.pair1?.[0]);
    push(this.pair1?.[1]);
    push(this.pair2?.[0]);
    push(this.pair2?.[1]);
    push(this.finale ?? undefined);
    for (const hub of shuffled(this.hubs, this.random)) push(hub);
    return ordered.map((hub) => hub.position);
  }

  preferredDestinationsFor(
    origin: Vec2,
    now: number,
  ): { indices: number[]; gravity: number } | null {
    if (!this.enabled || this.hubs.length === 0) return null;
    if (this.actAt(now) === 3 && this.finale) {
      return {
        indices: [...this.finale.landmarkIndices],
        gravity: CORRIDOR.finaleGravity,
      };
    }
    const pair = this.activePair(now);
    if (!pair || pair[0] === pair[1]) return null;
    const [a, b] = pair;
    const distA = dist(origin, a.position);
    const distB = dist(origin, b.position);
    const nearRadius = CORRIDOR.hubRadius * 1.25;
    if (distA <= nearRadius && distB >= CUSTOMERS.minFareDistance) {
      return { indices: [...b.landmarkIndices], gravity: CORRIDOR.destinationGravity };
    }
    if (distB <= nearRadius && distA >= CUSTOMERS.minFareDistance) {
      return { indices: [...a.landmarkIndices], gravity: CORRIDOR.destinationGravity };
    }
    const combined = new Set<number>();
    if (distA >= CUSTOMERS.minFareDistance) {
      for (const idx of a.landmarkIndices) combined.add(idx);
    }
    if (distB >= CUSTOMERS.minFareDistance) {
      for (const idx of b.landmarkIndices) combined.add(idx);
    }
    if (combined.size === 0) return null;
    return { indices: [...combined], gravity: CORRIDOR.destinationGravity };
  }

  pickupZones(now: number): CorridorPickupZone | null {
    if (!this.enabled || this.hubs.length === 0) return null;
    if (this.actAt(now) === 3 && this.finale) {
      return {
        kind: "ring",
        center: this.finale.position,
        minRadius: CORRIDOR.finalePickupMinDistance,
        maxRadius: CORRIDOR.finalePickupMaxDistance,
      };
    }
    const centers = this.activeHubPositions(now);
    if (centers.length === 0) return null;
    return {
      kind: "hubs",
      centers,
      radius: CORRIDOR.hubRadius,
    };
  }

  surgeLandmarkFor(kind: "normal" | "mega" | "finale"): number | null {
    if (!this.enabled || this.hubs.length === 0) return null;
    if (kind === "finale") return this.finale?.index ?? null;
    const pair = kind === "mega" ? this.pair2 : this.pair1;
    if (!pair) return null;
    return pair[Math.floor(this.random() * 2)]!.index;
  }
}
