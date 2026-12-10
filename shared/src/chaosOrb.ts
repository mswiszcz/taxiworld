import type { CityData, Vec2 } from "./city.ts";
import type { CityId } from "./constants.ts";

export const CHAOS_ORB_KINDS = [
  "pinballBomb",
  "rushHour",
  "londonFog",
  "kaijuRc",
  "soapStorm",
  "runawayTraffic",
  "earthquake",
] as const;
export type ChaosOrbKind = (typeof CHAOS_ORB_KINDS)[number];

export const CHAOS_ORB_PHASES = ["telegraph", "active", "windup", "running"] as const;
export type ChaosOrbPhase = (typeof CHAOS_ORB_PHASES)[number];

export const CHAOS_ORB_CONFIG = {
  telegraphSeconds: 10,
  liveSeconds: 25,
  windupSeconds: 3,
  claimRadius: 6,
  claimBounty: 75,
  firstSpawnAtSeconds: 35,
  intervalSeconds: 65,
  rushHourTrafficScale: 2,
  rushHourMaxExtraCars: 120,
  soapStormFareMultiplier: 2,
  runawayTrafficSpeedScale: 2,
  earthquakeTremorIntervalSeconds: 2,
  earthquakeHopVz: 6.5,
  earthquakeLateralJolt: 2.5,
  earthquakeTrafficHopSpeed: 7.5,
  earthquakeTrafficJolt: 3.5,
  earthquakeTrafficRadius: 180,
  earthquakeClaimerNitro: 0.35,
  earthquakeClaimerBoost: 5,
  botPullRadius: 380,
  fogNear: 3,
  fogFar: 26,
  fogLightsNear: 14,
  fogLightsFar: 80,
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
    claimerPerk: "Heavy Grip",
    globalLabel: "PINBALL LONDON!",
  },
  rushHour: {
    name: "Rush Hour",
    short: "RUSH HOUR",
    icon: "🚦",
    color: "#f97316",
    durationSeconds: 12,
    claimerPerk: "Double-Decker Bus",
    globalLabel: "LONDON RUSH HOUR!",
  },
  londonFog: {
    name: "London Fog",
    short: "PEA-SOUPER",
    icon: "🌫️",
    color: "#94a3b8",
    durationSeconds: 12,
    claimerPerk: "Fog Lights",
    globalLabel: "LONDON FOG!",
  },
  kaijuRc: {
    name: "Kaiju vs RC",
    short: "KAIJU RC",
    icon: "🦖",
    color: "#22c55e",
    durationSeconds: 12,
    claimerPerk: "Kaiju Cab",
    globalLabel: "KAIJU VS RC!",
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
  runawayTraffic: {
    name: "Runaway Traffic",
    short: "RUNAWAY",
    icon: "🚨",
    color: "#ef4444",
    durationSeconds: 12,
    claimerPerk: "Siren Plow",
    globalLabel: "RUNAWAY TRAFFIC!",
  },
  earthquake: {
    name: "Earthquake",
    short: "QUAKE",
    icon: "🌋",
    color: "#d97706",
    durationSeconds: 12,
    claimerPerk: "Heavy Shocks",
    globalLabel: "LONDON QUAKE!",
  },
};

export const CHAOS_PEDESTAL_LANDMARKS: Partial<Record<CityId, readonly string[]>> = {
  london: [
    "trafalgar-square",
    "piccadilly-circus",
    "parliament-square",
    "covent-garden-market",
    "westminster-bridge",
    "leicester-square",
  ],
  "london-westminster": ["parliament-square", "westminster-bridge", "trafalgar-square"],
  "london-covent-garden": ["covent-garden-market", "trafalgar-square", "leicester-square"],
  "london-soho": ["piccadilly-circus", "leicester-square"],
};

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
}

const CLOCK_EPSILON = 1e-6;

function buildPedestals(city: {
  id: CityId;
  data: Pick<CityData, "landmarks">;
  dropoffs: readonly (Vec2 | null)[];
  hotspots?: readonly string[];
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
  const hotspotPedestals = (city.hotspots ?? [])
    .map((id) => byId.get(id))
    .filter((entry): entry is Pedestal => entry !== undefined);
  if (hotspotPedestals.length > 0) return hotspotPedestals;
  return [...byId.values()];
}

export class ChaosOrbDirector {
  private readonly pedestals: Pedestal[];
  private readonly botsCanClaim: boolean;
  private readonly enabled: boolean;
  private state: OrbState | null = null;
  private nextAt: number = CHAOS_ORB_CONFIG.firstSpawnAtSeconds;
  private lastLandmark = -1;
  private lastKind: ChaosOrbKind | null = null;

  constructor(
    city: {
      id: CityId;
      data: Pick<CityData, "landmarks">;
      dropoffs: readonly (Vec2 | null)[];
      hotspots?: readonly string[];
    },
    private readonly random: () => number,
    options: ChaosOrbDirectorOptions = {},
  ) {
    this.pedestals = buildPedestals(city);
    this.botsCanClaim = options.botsCanClaim ?? true;
    this.enabled = options.enabled ?? true;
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

  clear(now: number): void {
    this.state = null;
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
    if (!this.state || (this.state.phase !== "telegraph" && this.state.phase !== "active")) {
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
    if ((cab.bot && !this.botsCanClaim) || !cab.onShift || cab.parked) return null;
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

  private pickPedestalNear(near?: Vec2): Pedestal | null {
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
