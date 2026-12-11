import type { CityData, Vec2 } from "./city.ts";
import type { CityId } from "./constants.ts";

export const CHAOS_ORB_KINDS = [
  "pinballBomb",
  "rushHour",
  "hyperLondon",
  "soapStorm",
  "earthquake",
] as const;
export type ChaosOrbKind = (typeof CHAOS_ORB_KINDS)[number];

export const CHAOS_ORB_PHASES = ["telegraph", "active", "windup", "running"] as const;
export type ChaosOrbPhase = (typeof CHAOS_ORB_PHASES)[number];

export const CHAOS_ORB_CONFIG = {
  telegraphSeconds: 10,
  liveSeconds: 15,
  windupSeconds: 3,
  claimRadius: 6,
  claimBounty: 75,
  firstSpawnAtSeconds: 30,
  secondSpawnAtSeconds: 135,
  intervalSeconds: 65,
  rushHourTrafficScale: 2,
  rushHourTrafficSpeedScale: 2,
  rushHourMaxExtraCars: 120,
  soapStormFareMultiplier: 2,
  earthquakeTremorIntervalSeconds: 2,
  earthquakeTrafficHopSpeed: 7.5,
  earthquakeTrafficJolt: 3.5,
  earthquakeTrafficRadius: 180,
  earthquakeClaimerNitro: 0.35,
  earthquakeClaimerBoost: 5,
  earthquakeAirTipMultiplier: 2,
  botPullRadius: 1800,
} as const;

export interface ChaosOrbSpec {
  name: string;
  short: string;
  icon: string;
  color: string;
  durationSeconds: number;
  claimerPerk: string;
  globalLabel: string;
}

export const CHAOS_ORBS: Record<ChaosOrbKind, ChaosOrbSpec> = {
  pinballBomb: {
    name: "Pinball Bomb",
    short: "PINBALL",
    icon: "🎱",
    color: "#ec4899",
    durationSeconds: 10,
    claimerPerk: "Giant Cab",
    globalLabel: "PINBALL LONDON!",
  },
  rushHour: {
    name: "Rush Hour",
    short: "RUSH HOUR",
    icon: "🚦",
    color: "#f97316",
    durationSeconds: 12,
    claimerPerk: "Siren Plow",
    globalLabel: "RUNAWAY RUSH HOUR!",
  },
  hyperLondon: {
    name: "Hyper London",
    short: "HYPER",
    icon: "⚡",
    color: "#38bdf8",
    durationSeconds: 12,
    claimerPerk: "Hyper Grip + Phase",
    globalLabel: "HYPER LONDON!",
  },
  soapStorm: {
    name: "Soap Storm",
    short: "SOAP STORM",
    icon: "🫧",
    color: "#38bdf8",
    durationSeconds: 12,
    claimerPerk: "Spiked Grip + 2× Fares",
    globalLabel: "SOAP STORM!",
  },
  earthquake: {
    name: "Low-Grav Quake",
    short: "QUAKE",
    icon: "🌋",
    color: "#d97706",
    durationSeconds: 12,
    claimerPerk: "Heavy Shocks",
    globalLabel: "LOW-GRAV QUAKE!",
  },
};

export interface CustomChaosPedestal {
  name: string;
  position: Vec2;
  height?: number;
  claimRadius: number;
  airborne?: boolean;
}

export const CHAOS_CUSTOM_PEDESTALS: Record<string, CustomChaosPedestal> = {
  "london-eye": {
    name: "Jubilee Jump Bridge",
    position: [334.5, -195.9],
    height: 31.2,
    claimRadius: 8.5,
    airborne: true,
  },
  "national-gallery": {
    name: "National Gallery Plaza",
    position: [-155.0, 268.0],
    claimRadius: 6.5,
  },
  "big-ben": {
    name: "Big Ben Park",
    position: [56.6, -608.9],
    claimRadius: 6.5,
  },
};

export const CHAOS_PEDESTAL_LANDMARKS: Partial<Record<CityId, readonly string[]>> = {
  london: ["london-eye", "national-gallery", "big-ben"],
  "london-westminster": ["london-eye", "big-ben"],
  "london-covent-garden": ["national-gallery", "covent-garden-market", "leicester-square"],
  "london-soho": ["national-gallery", "piccadilly-circus", "leicester-square"],
};

export interface ChaosPedestal {
  landmark: number;
  name: string;
  position: Vec2;
  height?: number;
  claimRadius: number;
  airborne?: boolean;
}

const CUSTOM_PEDESTAL_MATCH_RADIUS = 350;
const ORB_CENTER_LIFT = 3.2;
const AIRBORNE_VERTICAL_TOLERANCE = 8.5;

export function resolveChaosPedestal(
  city: {
    id: CityId;
    data: Pick<CityData, "landmarks"> & Partial<Pick<CityData, "orbSpawns">>;
    dropoffs?: readonly (Vec2 | null)[];
  },
  landmarkIndex: number,
): ChaosPedestal | null {
  if (city.data.orbSpawns && city.data.orbSpawns.length > 0) {
    const custom = city.data.orbSpawns[landmarkIndex];
    if (!custom) return null;
    return {
      landmark: landmarkIndex,
      name: custom.name,
      position: custom.position,
      ...(custom.height !== undefined && { height: custom.height }),
      claimRadius: custom.claimRadius ?? CHAOS_ORB_CONFIG.claimRadius,
      ...(custom.airborne && { airborne: true }),
    };
  }
  const landmark = city.data.landmarks[landmarkIndex];
  if (!landmark) return null;
  const custom = city.id.startsWith("london") ? CHAOS_CUSTOM_PEDESTALS[landmark.id] : undefined;
  if (
    custom &&
    Math.hypot(
      landmark.position[0] - custom.position[0],
      landmark.position[1] - custom.position[1],
    ) <= CUSTOM_PEDESTAL_MATCH_RADIUS
  ) {
    return {
      landmark: landmarkIndex,
      name: custom.name,
      position: custom.position,
      ...(custom.height !== undefined && { height: custom.height }),
      claimRadius: custom.claimRadius,
      ...(custom.airborne && { airborne: true }),
    };
  }
  const position = city.dropoffs ? city.dropoffs[landmarkIndex] : landmark.position;
  if (!position) return null;
  return {
    landmark: landmarkIndex,
    name: landmark.name,
    position,
    claimRadius: CHAOS_ORB_CONFIG.claimRadius,
  };
}

interface OrbState {
  phase: ChaosOrbPhase;
  kind: ChaosOrbKind;
  landmark: number;
  position: Vec2;
  height?: number;
  claimRadius: number;
  airborne?: boolean;
  phaseEndsAt: number;
  claimerNet?: number;
  claimerName?: string;
}

export interface ChaosOrbSnapshot {
  kind: ChaosOrbKind;
  phase: ChaosOrbPhase;
  landmark: number;
  remaining: number;
  claimerNet?: number;
  claimerName?: string;
}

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

export interface ChaosOrbDirectorOptions {
  botsCanClaim?: boolean;
  enabled?: boolean;
  scheduleSeconds?: readonly number[];
}

const CLOCK_EPSILON = 1e-6;

function buildPedestals(city: {
  id: CityId;
  data: Pick<CityData, "landmarks"> & Partial<Pick<CityData, "orbSpawns">>;
  dropoffs: readonly (Vec2 | null)[];
  hotspots?: readonly string[];
}): ChaosPedestal[] {
  if (city.data.orbSpawns && city.data.orbSpawns.length > 0) {
    return city.data.orbSpawns
      .map((_, index) => resolveChaosPedestal(city, index))
      .filter((entry): entry is ChaosPedestal => entry !== null);
  }
  const byId = new Map<string, ChaosPedestal>();
  city.data.landmarks.forEach((landmark, index) => {
    const resolved = resolveChaosPedestal(city, index);
    if (resolved) byId.set(landmark.id, resolved);
  });
  const preferred = (CHAOS_PEDESTAL_LANDMARKS[city.id] ?? [])
    .map((id) => byId.get(id))
    .filter((entry): entry is ChaosPedestal => entry !== undefined);
  if (preferred.length > 0) return preferred;
  const hotspotPedestals = (city.hotspots ?? [])
    .map((id) => byId.get(id))
    .filter((entry): entry is ChaosPedestal => entry !== undefined);
  if (hotspotPedestals.length > 0) return hotspotPedestals;
  return [...byId.values()];
}

export class ChaosOrbDirector {
  private readonly pedestals: ChaosPedestal[];
  private readonly botsCanClaim: boolean;
  private readonly enabled: boolean;
  private readonly scheduleSeconds: readonly number[] | undefined;
  private scheduleIndex = 0;
  private waveStart = 0;
  private state: OrbState | null = null;
  private nextAt: number = CHAOS_ORB_CONFIG.firstSpawnAtSeconds;
  private lastLandmark = -1;
  private lastKind: ChaosOrbKind | null = null;

  constructor(
    city: {
      id: CityId;
      data: Pick<CityData, "landmarks"> & Partial<Pick<CityData, "orbSpawns">>;
      dropoffs: readonly (Vec2 | null)[];
      hotspots?: readonly string[];
    },
    private readonly random: () => number,
    options: ChaosOrbDirectorOptions = {},
  ) {
    this.pedestals = buildPedestals(city);
    this.botsCanClaim = options.botsCanClaim ?? true;
    this.enabled = options.enabled ?? true;
    this.scheduleSeconds = options.scheduleSeconds;
    this.nextAt = this.scheduleSeconds?.[0] ?? CHAOS_ORB_CONFIG.firstSpawnAtSeconds;
  }

  get pedestalCount(): number {
    return this.pedestals.length;
  }

  isBusy(): boolean {
    return this.state !== null;
  }

  reset(now: number): void {
    this.state = null;
    this.waveStart = now;
    this.scheduleIndex = 0;
    this.nextAt = now + (this.scheduleSeconds?.[0] ?? CHAOS_ORB_CONFIG.firstSpawnAtSeconds);
    this.lastLandmark = -1;
    this.lastKind = null;
  }

  clear(now: number): void {
    this.state = null;
    this.advanceNextAt(now);
  }

  private advanceNextAt(now: number): void {
    if (this.scheduleSeconds) {
      this.scheduleIndex += 1;
      const scheduled = this.scheduleSeconds[this.scheduleIndex];
      this.nextAt = scheduled !== undefined ? Math.max(now, this.waveStart + scheduled) : Infinity;
      return;
    }
    this.nextAt = now + CHAOS_ORB_CONFIG.intervalSeconds;
  }

  forceSpawn(
    kind: ChaosOrbKind,
    now: number,
    near?: Vec2,
  ): { orb: ChaosOrbKind; landmark: number } | null {
    const pedestal = this.pickPedestalNear(near);
    if (!pedestal) return null;
    this.lastLandmark = pedestal.landmark;
    this.lastKind = kind;
    this.state = {
      phase: "active",
      kind,
      landmark: pedestal.landmark,
      position: pedestal.position,
      ...(pedestal.height !== undefined && { height: pedestal.height }),
      claimRadius: pedestal.claimRadius,
      ...(pedestal.airborne && { airborne: true }),
      phaseEndsAt: now + CHAOS_ORB_CONFIG.liveSeconds,
    };
    return { orb: kind, landmark: pedestal.landmark };
  }

  forceClaim(
    kind: ChaosOrbKind,
    cab: { net: number; name: string; x: number; y: number },
    now: number,
  ): ChaosOrbClaim | null {
    const pedestal = this.pickPedestalNear([cab.x, cab.y]);
    const landmark = pedestal?.landmark ?? 0;
    const position: Vec2 = pedestal?.position ?? [cab.x, cab.y];
    this.lastLandmark = landmark;
    this.lastKind = kind;
    this.state = {
      phase: "windup",
      kind,
      landmark,
      position,
      ...(pedestal?.height !== undefined && { height: pedestal.height }),
      claimRadius: pedestal?.claimRadius ?? CHAOS_ORB_CONFIG.claimRadius,
      ...(pedestal?.airborne && { airborne: true }),
      phaseEndsAt: now + CHAOS_ORB_CONFIG.windupSeconds,
      claimerNet: cab.net,
      claimerName: cab.name,
    };
    return {
      orb: kind,
      landmark,
      bounty: CHAOS_ORB_CONFIG.claimBounty,
      windup: CHAOS_ORB_CONFIG.windupSeconds,
    };
  }

  raceTarget(_now: number): { position: Vec2; live: boolean } | null {
    if (
      !this.state ||
      this.state.airborne ||
      (this.state.phase !== "telegraph" && this.state.phase !== "active")
    ) {
      return null;
    }
    return { position: this.state.position, live: this.state.phase === "active" };
  }

  step(now: number): ChaosOrbStepOutcome | null {
    if (!this.state) {
      if (!this.enabled || this.pedestals.length === 0) return null;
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
        ...(pedestal.height !== undefined && { height: pedestal.height }),
        claimRadius: pedestal.claimRadius,
        ...(pedestal.airborne && { airborne: true }),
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
        this.advanceNextAt(now);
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
        this.advanceNextAt(now);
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
      z?: number;
      name: string;
    },
    now: number,
  ): ChaosOrbClaim | null {
    if (!this.state || this.state.phase !== "active") return null;
    if ((cab.bot && !this.botsCanClaim) || !cab.onShift || cab.parked) return null;
    const distance = Math.hypot(cab.x - this.state.position[0], cab.y - this.state.position[1]);
    if (distance > this.state.claimRadius) return null;
    if (
      this.state.height !== undefined &&
      cab.z !== undefined &&
      Math.abs(cab.z - (this.state.height + ORB_CENTER_LIFT)) > AIRBORNE_VERTICAL_TOLERANCE
    ) {
      return null;
    }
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

  view(now: number): ChaosOrbSnapshot | null {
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

  private pickPedestalNear(near?: Vec2): ChaosPedestal | null {
    if (this.pedestals.length === 0) return null;
    if (!near) return this.pedestals[0]!;
    let best = this.pedestals[0]!;
    let bestDist = Infinity;
    for (const pedestal of this.pedestals) {
      const d = Math.hypot(pedestal.position[0] - near[0], pedestal.position[1] - near[1]);
      if (d < bestDist) {
        bestDist = d;
        best = pedestal;
      }
    }
    return best;
  }
}
