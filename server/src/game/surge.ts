import { SURGE, type CityData, type Vec2 } from "@taxiworld/shared";

export const FIRST_SURGE_SECONDS = 20;

export interface ActiveSurge {
  landmark: number;
  position: Vec2;
  remaining: number;
  mega: boolean;
  finale?: boolean;
}

interface SurgeZone {
  landmark: number;
  position: Vec2;
  endsAt: number;
  mega: boolean;
  finale?: boolean;
}

export interface SurgeOptions {
  finaleAtSeconds?: number;
  finaleDurationSeconds?: number;
  pickLandmark?: (kind: "normal" | "mega" | "finale") => number | null;
}

export class SurgeDirector {
  private readonly eligible: number[];
  private readonly dropoffs: readonly (Vec2 | null)[];
  private current: SurgeZone | null = null;
  private nextAt = FIRST_SURGE_SECONDS;
  private lastLandmark = -1;
  private megaFired = false;
  private finaleFired = false;
  private origin = 0;

  constructor(
    city: {
      data: Pick<CityData, "landmarks">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots: readonly string[];
    },
    private readonly enabled: boolean,
    private readonly random: () => number,
    private readonly options: SurgeOptions = {},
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

  reset(now: number): void {
    this.origin = now;
    this.current = null;
    this.nextAt = now + FIRST_SURGE_SECONDS;
    this.megaFired = false;
    this.finaleFired = false;
  }

  step(now: number): void {
    if (!this.enabled || this.eligible.length === 0) return;
    if (this.current && now >= this.current.endsAt) {
      this.current = null;
    }
    const elapsed = now - this.origin;
    const pool =
      this.eligible.length > 1
        ? this.eligible.filter((index) => index !== this.lastLandmark)
        : this.eligible;
    const finaleDue =
      !this.finaleFired &&
      this.options.finaleAtSeconds !== undefined &&
      elapsed >= this.options.finaleAtSeconds;
    if (finaleDue) {
      const preferred = this.options.pickLandmark?.("finale") ?? null;
      const landmark =
        preferred !== null && this.dropoffs[preferred]
          ? preferred
          : pool[Math.floor(this.random() * pool.length)]!;
      const position = this.dropoffs[landmark]!;
      this.finaleFired = true;
      const duration = this.options.finaleDurationSeconds ?? SURGE.durationSeconds;
      this.current = { landmark, position, endsAt: now + duration, mega: false, finale: true };
      this.lastLandmark = landmark;
      this.nextAt = now + duration + SURGE.intervalSeconds;
      return;
    }
    const megaDue = !this.megaFired && elapsed >= SURGE.megaAtSeconds && this.current === null;
    if (!megaDue && now < this.nextAt) return;
    if (this.current?.finale) return;
    const mega = !this.megaFired && elapsed >= SURGE.megaAtSeconds;
    if (mega) this.megaFired = true;
    const preferred = this.options.pickLandmark?.(mega ? "mega" : "normal") ?? null;
    const landmark =
      preferred !== null &&
      this.dropoffs[preferred] &&
      (pool.length <= 1 || preferred !== this.lastLandmark)
        ? preferred
        : pool[Math.floor(this.random() * pool.length)]!;
    const position = this.dropoffs[landmark]!;
    this.current = { landmark, position, endsAt: now + SURGE.durationSeconds, mega };
    this.lastLandmark = landmark;
    this.nextAt = now + SURGE.intervalSeconds;
  }

  active(now: number): ActiveSurge | null {
    if (!this.current || now >= this.current.endsAt) return null;
    return {
      landmark: this.current.landmark,
      position: this.current.position,
      remaining: Math.max(0, this.current.endsAt - now),
      mega: this.current.mega,
      ...(this.current.finale && { finale: true }),
    };
  }

  surgeAt(point: Vec2, now: number): ActiveSurge | null {
    const zone = this.active(now);
    if (!zone) return null;
    return Math.hypot(point[0] - zone.position[0], point[1] - zone.position[1]) <= SURGE.radius
      ? zone
      : null;
  }

  inSurge(point: Vec2, now: number): boolean {
    return this.surgeAt(point, now) !== null;
  }
}
