import {
  CHAOS_ORBS,
  CHAOS_ORB_CONFIG,
  CHAOS_ORB_KINDS,
  CHAOS_PEDESTAL_LANDMARKS,
  type ChaosOrbKind,
  type ChaosOrbPhase,
  type ChaosOrbView,
  type CityData,
  type CityId,
  type Vec2,
} from "@taxiworld/shared";

interface Pedestal {
  landmark: number;
  position: Vec2;
}

interface OrbState {
  phase: ChaosOrbPhase;
  kind: ChaosOrbKind;
  landmark: number;
  position: Vec2;
  phaseEndsAt: number;
  claimerNet?: number;
  claimerName?: string;
}

const CLOCK_EPSILON = 1e-6;

export type ChaosOrbStepOutcome =
  | { kind: "spawned"; orb: ChaosOrbKind; landmark: number }
  | { kind: "started"; orb: ChaosOrbKind; claimerNet: number; duration: number }
  | { kind: "ended"; orb: ChaosOrbKind };

export interface ChaosOrbClaim {
  orb: ChaosOrbKind;
  landmark: number;
  bounty: number;
  windup: number;
}

function buildPedestals(city: {
  id: CityId;
  data: Pick<CityData, "landmarks">;
  dropoffs: readonly (Vec2 | null)[];
  hotspots: readonly string[];
}): Pedestal[] {
  const byId = new Map<string, Pedestal>();
  city.data.landmarks.forEach((landmark, index) => {
    const position = city.dropoffs[index];
    if (position) byId.set(landmark.id, { landmark: index, position });
  });
  const preferred = (CHAOS_PEDESTAL_LANDMARKS[city.id] ?? [])
    .map((id) => byId.get(id))
    .filter((entry): entry is Pedestal => entry !== undefined);
  if (preferred.length > 0) return preferred;
  const hotspotPedestals = city.hotspots
    .map((id) => byId.get(id))
    .filter((entry): entry is Pedestal => entry !== undefined);
  if (hotspotPedestals.length > 0) return hotspotPedestals;
  return [...byId.values()];
}

export class ChaosOrbDirector {
  private readonly pedestals: Pedestal[];
  private state: OrbState | null = null;
  private nextAt: number = CHAOS_ORB_CONFIG.firstSpawnAtSeconds;
  private lastLandmark = -1;
  private lastKind: ChaosOrbKind | null = null;

  constructor(
    city: {
      id: CityId;
      data: Pick<CityData, "landmarks">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots: readonly string[];
    },
    private readonly random: () => number,
  ) {
    this.pedestals = buildPedestals(city);
  }

  get pedestalCount(): number {
    return this.pedestals.length;
  }

  reset(now: number): void {
    this.state = null;
    this.nextAt = now + CHAOS_ORB_CONFIG.firstSpawnAtSeconds;
    this.lastLandmark = -1;
    this.lastKind = null;
  }

  step(now: number): ChaosOrbStepOutcome | null {
    if (this.pedestals.length === 0) return null;

    if (!this.state) {
      if (now + CLOCK_EPSILON < this.nextAt) return null;
      const pedestalPool =
        this.pedestals.length > 1
          ? this.pedestals.filter((entry) => entry.landmark !== this.lastLandmark)
          : this.pedestals;
      const pedestal = pedestalPool[Math.floor(this.random() * pedestalPool.length)]!;
      const kindPool = CHAOS_ORB_KINDS.filter((kind) => kind !== this.lastKind);
      const kind = kindPool[Math.floor(this.random() * kindPool.length)]!;
      this.lastLandmark = pedestal.landmark;
      this.lastKind = kind;
      this.state = {
        phase: "telegraph",
        kind,
        landmark: pedestal.landmark,
        position: pedestal.position,
        phaseEndsAt: now + CHAOS_ORB_CONFIG.telegraphSeconds,
      };
      return null;
    }

    if (now + CLOCK_EPSILON < this.state.phaseEndsAt) return null;

    switch (this.state.phase) {
      case "telegraph":
        this.state.phase = "active";
        this.state.phaseEndsAt = now + CHAOS_ORB_CONFIG.liveSeconds;
        return { kind: "spawned", orb: this.state.kind, landmark: this.state.landmark };
      case "active":
        this.state = null;
        this.nextAt = now + CHAOS_ORB_CONFIG.intervalSeconds;
        return null;
      case "windup": {
        const duration = CHAOS_ORBS[this.state.kind].durationSeconds;
        this.state.phase = "running";
        this.state.phaseEndsAt = now + duration;
        return {
          kind: "started",
          orb: this.state.kind,
          claimerNet: this.state.claimerNet!,
          duration,
        };
      }
      case "running": {
        const ended = this.state.kind;
        this.state = null;
        this.nextAt = now + CHAOS_ORB_CONFIG.intervalSeconds;
        return { kind: "ended", orb: ended };
      }
    }
  }

  tryClaim(
    cab: {
      net: number;
      bot: boolean;
      onShift: boolean;
      parked: boolean;
      x: number;
      y: number;
      name: string;
    },
    now: number,
  ): ChaosOrbClaim | null {
    if (!this.state || this.state.phase !== "active") return null;
    if (cab.bot || !cab.onShift || cab.parked) return null;
    const distance = Math.hypot(cab.x - this.state.position[0], cab.y - this.state.position[1]);
    if (distance > CHAOS_ORB_CONFIG.claimRadius) return null;
    this.state.phase = "windup";
    this.state.phaseEndsAt = now + CHAOS_ORB_CONFIG.windupSeconds;
    this.state.claimerNet = cab.net;
    this.state.claimerName = cab.name;
    return {
      orb: this.state.kind,
      landmark: this.state.landmark,
      bounty: CHAOS_ORB_CONFIG.claimBounty,
      windup: CHAOS_ORB_CONFIG.windupSeconds,
    };
  }

  view(now: number): ChaosOrbView | null {
    if (!this.state) return null;
    return {
      kind: this.state.kind,
      phase: this.state.phase,
      landmark: this.state.landmark,
      remaining: Math.max(0, this.state.phaseEndsAt - now),
      ...(this.state.claimerNet !== undefined && { claimerNet: this.state.claimerNet }),
      ...(this.state.claimerName !== undefined && { claimerName: this.state.claimerName }),
    };
  }

  runningEffect(): { kind: ChaosOrbKind; claimerNet: number } | null {
    if (!this.state || this.state.phase !== "running" || this.state.claimerNet === undefined) {
      return null;
    }
    return { kind: this.state.kind, claimerNet: this.state.claimerNet };
  }
}
