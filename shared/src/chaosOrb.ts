import type { CityId } from "./constants.ts";

export const CHAOS_ORB_KINDS = [
  "pinballBomb",
  "rushHour",
  "coinShower",
  "londonFog",
  "driftStorm",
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
  rushHourMaxExtraCars: 35,
  coinShowerExtraParcels: 12,
  coinShowerExtraCoins: 35,
  driftStormFareMultiplier: 2,
  fogNear: 8,
  fogFar: 42,
  fogLightsNear: 28,
  fogLightsFar: 135,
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
  coinShower: {
    name: "Coin Shower",
    short: "COINS",
    icon: "🪙",
    color: "#facc15",
    durationSeconds: 12,
    claimerPerk: "Giant Magnet",
    globalLabel: "COIN SHOWER!",
  },
  londonFog: {
    name: "London Fog",
    short: "PEA-SOUPER",
    icon: "🌫️",
    color: "#94a3b8",
    durationSeconds: 12,
    claimerPerk: "Fog Lights",
    globalLabel: "PEA-SOUPER FOG!",
  },
  driftStorm: {
    name: "Drift Storm",
    short: "DRIFT STORM",
    icon: "⚡",
    color: "#22d3ee",
    durationSeconds: 12,
    claimerPerk: "2× Fare Payout",
    globalLabel: "DRIFT STORM!",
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
