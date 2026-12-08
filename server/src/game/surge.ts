import { SURGE, type CityData, type Vec2 } from "@taxiworld/shared";

export const FIRST_SURGE_SECONDS = 20;

export interface ActiveSurge {
  landmark: number;
  position: Vec2;
  remaining: number;
}

interface SurgeZone {
  landmark: number;
  position: Vec2;
  endsAt: number;
}

export class SurgeDirector {
  private readonly eligible: number[];
  private readonly dropoffs: readonly (Vec2 | null)[];
  private current: SurgeZone | null = null;
  private nextAt = FIRST_SURGE_SECONDS;
  private lastLandmark = -1;

  constructor(
    city: {
      data: Pick<CityData, "landmarks">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots: readonly string[];
    },
    private readonly enabled: boolean,
    private readonly random: () => number,
  ) {
    this.dropoffs = city.dropoffs;
    const hotspotSet = new Set(city.hotspots);
    const hotspots = city.data.landmarks.flatMap((landmark, index) =>
      hotspotSet.has(landmark.id) && city.dropoffs[index] ? [index] : [],
    );
    const fallback = city.data.landmarks.flatMap((_, index) =>
      city.dropoffs[index] ? [index] : [],
    );
    this.eligible = hotspots.length > 0 ? hotspots : fallback;
  }

  step(now: number): void {
    if (!this.enabled || this.eligible.length === 0) return;
    if (this.current && now >= this.current.endsAt) {
      this.current = null;
    }
    if (now < this.nextAt) return;
    const pool =
      this.eligible.length > 1
        ? this.eligible.filter((index) => index !== this.lastLandmark)
        : this.eligible;
    const landmark = pool[Math.floor(this.random() * pool.length)]!;
    const position = this.dropoffs[landmark]!;
    this.current = { landmark, position, endsAt: now + SURGE.durationSeconds };
    this.lastLandmark = landmark;
    this.nextAt = now + SURGE.intervalSeconds;
  }

  active(now: number): ActiveSurge | null {
    if (!this.current || now >= this.current.endsAt) return null;
    return {
      landmark: this.current.landmark,
      position: this.current.position,
      remaining: Math.max(0, this.current.endsAt - now),
    };
  }

  inSurge(point: Vec2, now: number): boolean {
    const zone = this.active(now);
    if (!zone) return false;
    return Math.hypot(point[0] - zone.position[0], point[1] - zone.position[1]) <= SURGE.radius;
  }
}
