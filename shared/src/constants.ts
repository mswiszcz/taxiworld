export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
export const SNAPSHOT_RATE = 15;
export const MAX_MESSAGE_BYTES = 1024;

export const MAX_PLAYERS_PER_WORLD = 60;
export const WORLD_BOT_FILL = MAX_PLAYERS_PER_WORLD;
export const RECONNECT_GRACE_SECONDS = 10;
export const INTEREST_RADIUS = 250;
export const LIVE_BOARD_SIZE = 5;

export const PUBLIC_ROUND = {
  seconds: 180,
  joinWindowSeconds: 15,
  hotDropThresholdSeconds: 3,
} as const;

export const FIRST_SHIFT_SECONDS = PUBLIC_ROUND.seconds;
export const NEXT_SHIFT_SECONDS = PUBLIC_ROUND.seconds;
export const SPLASH_PENALTY_SECONDS = 3;
export const DEEP_WATER_M2 = 2000;
export const TRAFFIC_MAX_CARS = 800;
export const TRAFFIC_METRES_PER_CAR = { major: 75, minor: 225 } as const;
export type TrafficRoadKind = keyof typeof TRAFFIC_METRES_PER_CAR;
export const TRAFFIC_CONTACT_BODY = {
  heavy: { radius: 2.2, mass: 1000 },
  knocked: { radius: 2.2, mass: 0.8 },
  bus: { radius: 4.2, halfWidth: 1.3 },
  minKick: 1.5,
  airborne: 1.2,
} as const;
export const CAR_WIDTH_SHARE = 0.46;
export const TRAFFIC_FLING = { base: 1.3, perKick: 0.06, maxSpeed: 45 } as const;

export const CAB_SEATS = 3;
export const PICKUP_RADIUS = 9;
export const PICKUP_VISUAL_RADIUS = 5;
export const DROPOFF_RADIUS = 14;
export const STOPPED_SPEED = 4.5;
export const DRIFT_STOP_SPEED = 7.5;
export const STOP_ZONE = {
  brakeMultiplier: 1.25,
  handbrakeDrag: 1.6,
  antiReverseHoldSeconds: 0.4,
} as const;

export const FARE_BASE = 5;
export const FARE_PER_METER = 0.02;

export const TIME_BONUS = { speedy: 12, normal: 6, slow: 2 } as const;
export type FareRating = keyof typeof TIME_BONUS;
export const SPEED_BONUS: Record<FareRating, number> = {
  speedy: 0.3,
  normal: 0.1,
  slow: 0,
};
export const RUSH_HOUR = { seconds: 30, fareBonus: 0.5, tipMultiplier: 1.5 } as const;
export const BONUS_POOL = { maxMultiplier: 3.5 } as const;

export const CUSTOMERS = {
  base: 12,
  perCab: 0.6,
  min: 12,
  max: 120,
  minFareDistance: 200,
  hotspotShare: 0.5,
  approachShare: 0.15,
  hotspotRadius: 80,
  aroundEmptyCab: 4,
  aroundMin: 40,
  aroundMax: 200,
  lifetimeMin: 20,
  lifetimeMax: 40,
  viewHalfAngle: Math.PI / 3,
  pickupCutoffSeconds: 3,
  lastMinuteThresholdSeconds: 60,
  finalRideThresholdSeconds: 30,
  lastMinuteBufferSeconds: 0,
  lastMinuteOverheadSeconds: 2,
  lastMinuteCruiseSpeed: 30,
  lastMinuteSpeedShare: 0.66,
  lastMinuteMinDistance: 200,
} as const;

export const TIPS = {
  drift: { label: "Drift", amount: 1.5, minSeconds: 0.8, tickSeconds: 1.5 },
  nearMiss: { label: "Close Shave", amount: 2, distance: 1.5, minSpeed: 15 },
  air: { label: "Air Time", amount: 1.5, minAirSeconds: 0.5 },
  stunt: { label: "Air Stunt", amount: 2 },
  smash: { label: "Smash", amount: 0.5 },
  poach: { label: "Poach", amount: 10 },
  shortcut: { label: "Shortcut", amount: 4 },
  pinball: { label: "Pinball", amount: 2 },
  slingshot: { label: "Slingshot", amount: 2 },
} as const;
export type TipKind = keyof typeof TIPS;

export const FARE_COMBO = {
  step: 0.15,
  maxMultiplier: 2.5,
} as const;

export const CORRIDOR = {
  act2AtSeconds: 75,
  finaleAtSeconds: PUBLIC_ROUND.seconds - RUSH_HOUR.seconds,
  minPairDistance: 600,
  maxPairDistance: 1500,
  hubRadius: 240,
  pickupShare: 0.55,
  destinationGravity: 0.7,
  finaleGravity: 0.85,
  finalePickupMinDistance: 350,
  finalePickupMaxDistance: 950,
} as const;

export const PACK_START = {
  minClusters: 4,
  maxClusters: 5,
  minClusterSpacing: 400,
  clusterRadius: 170,
  minCabSpacing: 10,
} as const;

export const RIVAL_DIRECTOR = {
  relocateIntervalSeconds: 3,
  relocateBeyondMeters: 650,
  relocateMinFromHuman: INTEREST_RADIUS + 40,
  relocateMaxFromHuman: 540,
  relocateMaxPerPulse: 2,
  relocateCooldownSeconds: 20,
  matchWindowSeconds: 20,
  matchMaxBots: 2,
  matchMinDistance: 100,
  matchMaxDistance: 420,
  globalEventNearRadius: 450,
  surgeFarShare: 0.55,
  chaosOrbFarShare: 0.5,
  hunterShare: 0.25,
  hunterChaseRadius: 160,
  hunterChaseRestSeconds: 5,
} as const;
export const POACH = {
  minClosingSpeed: 12,
  minSideswipeSpeed: 18,
  minChaseSpeed: 28,
  minChaseClosing: 4,
  attackHitboxSlack: 0.25,
  maxLagCompSeconds: 0.25,
  pickupImmunitySeconds: 3,
  victimCooldownSeconds: 6,
  jumpOutDistance: 4,
  prioritySeconds: 1.5,
  crownBounty: 10,
  revengeBounty: 25,
  revengeWindowSeconds: 45,
  botCooldownSeconds: 30,
  boostGraceSeconds: 0.75,
  dropoffShieldRadius: 100,
  dropoffShieldSeconds: 3,
  attackerSpeedRetain: 0.85,
  victimSpeedRetain: 0.65,
  victimLateralShove: 11,
  pairPhaseSeconds: 0.4,
} as const;

export const BASH = {
  cooldownSeconds: 3,
  minSpeed: 9,
  durationSeconds: 0.45,
  lockRange: 18,
  lungeImpulse: 20,
  minLungeSpeed: 28,
  maxLungeSpeedFactor: 1.35,
  aimLeadSeconds: 0.18,
  minTargetCos: -0.35,
  clashBounceSpeed: 20,
  clashPhaseSeconds: 0.45,
  victimLateralShove: 26,
  victimSpeedRetain: 0.5,
  victimMaxSpeedFactor: 1.2,
  victimHopVz: 5.5,
  batteringRamRangeBonus: 2.5,
  batteringRamShoveFactor: 1.2,
} as const;

export const SLIPSTREAM = {
  chargeSeconds: 1.0,
  decayPerSecond: 1.6,
  minSpeed: 14,
  leaderMinSpeed: 12,
  minDistance: 4.5,
  maxDistance: 34,
  nearHalfWidth: 2.6,
  farHalfWidth: 4.6,
  minHeadingCos: 0.78,
  nitroPerSecond: 0.16,
  draftSpeedBonus: 0.05,
  slingshotSeconds: 2.6,
  slingshotSpeedFactor: 1.2,
  slingshotAccelFactor: 1.45,
  slingshotImpulse: 6,
  slingshotNitroBonus: 0.12,
  slingshotBashRangeBonus: 6,
  slingshotBashImpulseFactor: 1.25,
  slingshotBashMaxSpeedBonus: 0.1,
  slingshotBashShoveFactor: 1.25,
} as const;

export const PARCELS = {
  base: 20,
  perCab: 0.4,
  min: 20,
  max: 80,
  respawnSeconds: 20,
  pickupRadius: 3,
} as const;

export const COINS = {
  base: 30,
  perCab: 0.8,
  min: 30,
  max: 120,
  respawnSeconds: 25,
  trailGapSeconds: 2,
  reach: 0.8,
  verticalReach: 1.6,
  bodyLift: 0.7,
  hoverHeight: 1,
  spacing: 6,
  minTrail: 5,
  maxTrail: 9,
  trailMargin: 10,
  trailEvery: 140,
  siteGap: 40,
  ringCoins: 8,
  ringRadius: 1.6,
  ringLift: 2.2,
  bridgeRingLift: 1.9,
  rampRingAhead: 5,
  hotspotRadius: 250,
} as const;

export const ITEM_TIERS = ["common", "uncommon", "rare"] as const;
export type ItemTier = (typeof ITEM_TIERS)[number];

export const ITEM_TIER_WEIGHTS: Record<ItemTier, { richest: number; poorest: number }> = {
  common: { richest: 0.7, poorest: 0.3 },
  uncommon: { richest: 0.25, poorest: 0.35 },
  rare: { richest: 0.05, poorest: 0.35 },
};

export const ITEM_IDS = [
  "juggernaut",
  "magnet",
  "superBumper",
  "overdrive",
  "vault",
  "midas",
  "tubeExpress",
  "royalEscort",
  "driftStorm",
  "rc",
  "oilSlick",
  "rocketSpring",
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export const ITEMS = {
  juggernaut: { name: "Juggernaut Bus", tier: "rare", seconds: 7, smashTip: 3 },
  magnet: {
    name: "Fare & Coin Magnet",
    tier: "common",
    seconds: 8,
    coinRadius: 25,
    fareRadius: 22,
  },
  superBumper: {
    name: "Super Bumper",
    tier: "uncommon",
    seconds: 7,
    rivalPuntSpeed: 40,
    rivalLaunchVz: 5,
    bouncySeconds: 2,
    trafficFling: 36,
    puntBonus: 6,
    smashTip: 3,
    hitCooldownSeconds: 0.65,
  },
  overdrive: {
    name: "Overdrive Ghost",
    tier: "uncommon",
    seconds: 6,
    speedFactor: 1.45,
    accelFactor: 2.2,
  },
  vault: {
    name: "Rocket Vault",
    tier: "common",
    vz: 15,
    forwardBoost: 10,
    maxLaunchSpeedFactor: 1.35,
    slamRadius: 18,
    slamFling: 24,
    smashTip: 1.5,
  },
  midas: {
    name: "Midas Smash",
    tier: "uncommon",
    seconds: 8,
    goldTip: 2,
    smashMoney: 4,
    shaveMoney: 3,
    trailIntervalSeconds: 0.7,
    trailLifetimeSeconds: 6,
    trailPickupRadius: 3.5,
    trailMinSpeed: 6,
    trailMoney: 3,
  },
  tubeExpress: {
    name: "Tube Express",
    tier: "rare",
    distance: 220,
    seconds: 2.2,
    minRemaining: 12,
    exitSpeedFactor: 0.9,
    nitroRefill: 0.4,
    trafficFling: 32,
  },
  royalEscort: {
    name: "Royal Escort",
    tier: "rare",
    seconds: 8,
    range: 55,
    halfWidth: 14,
    kerbShift: 4.5,
    sideSpeed: 10,
    nearMissBonus: 2.5,
    wingBack: 4.5,
    wingSide: 3.4,
    sweepRadius: 5.5,
    wingRadius: 2.4,
    trafficFling: 26,
    rivalShove: 20,
    spinSeconds: 1.1,
    bounceSpeed: 24,
  },
  driftStorm: {
    name: "Drift Storm",
    tier: "rare",
    seconds: 8,
    chargeFactor: 2,
    arcRange: 14,
    arcCooldownSeconds: 0.65,
    arcTip: 1.5,
  },
  rc: {
    name: "Micro Cab",
    tier: "common",
    seconds: 10,
    ankleBiteMoney: 12,
    ankleBiteCoins: 5,
    ankleBiteNitro: 0.35,
    ankleBiteSpinSeconds: 0.8,
    ankleBiteCooldownSeconds: 2,
    ankleBiteBounceSpeed: 10,
  },
  oilSlick: {
    name: "Oil Slick",
    tier: "common",
    dropBehind: 4.5,
    radius: 5.2,
    ttlSeconds: 45,
    maxPerCab: 3,
    charges: 5,
    oilySeconds: 4.5,
    prankBonus: 10,
  },
  rocketSpring: {
    name: "Rocket Spring",
    tier: "uncommon",
    dropBehind: 4.2,
    radius: 3.2,
    ttlSeconds: 35,
    maxPerCab: 2,
    charges: 2,
    launchVz: 19,
    forwardKick: 26,
    trafficRise: 14,
    prankBonus: 10,
  },
} as const satisfies Record<
  ItemId,
  { name: string; tier: ItemTier; [key: string]: string | number }
>;

export const PINBALL_EFFECT = {
  wallRestitution: 1.25,
  minBounceSpeed: 22,
  maxBounceSpeedFactor: 1.35,
  trafficFling: 24,
  nitroRefill: 0.2,
  tipCooldownSeconds: 0.45,
  color: "#ec4899",
} as const;

export const PODIUM_BOOST = {
  coinBoostShifts: 1,
  startingItems: ["juggernaut", "tubeExpress"] as const satisfies readonly ItemId[],
  ttlSeconds: 900,
} as const;

export const ITEM_COLORS: Record<ItemId, string> = {
  juggernaut: "#ef4444",
  magnet: "#22d3ee",
  superBumper: "#ff2d95",
  overdrive: "#ff7a1a",
  vault: "#a855f7",
  midas: "#eab308",
  tubeExpress: "#6366f1",
  royalEscort: "#2563eb",
  driftStorm: "#a3e635",
  rc: "#22c55e",
  oilSlick: "#c026d3",
  rocketSpring: "#f97316",
};

export const PROP_RESPAWN_SECONDS = 30;

export const CAB_TIERS = [
  { tier: "plain", minStreak: 0, bonus: 0 },
  { tier: "chrome", minStreak: 2, bonus: 0.15 },
  { tier: "gold", minStreak: 4, bonus: 0.35 },
  { tier: "royal", minStreak: 7, bonus: 0.6 },
] as const;
export type CabTier = (typeof CAB_TIERS)[number]["tier"];

export function cabTierBonus(tier: CabTier): number {
  return CAB_TIERS.find((entry) => entry.tier === tier)?.bonus ?? 0;
}

export const LICENCE_GRADES = [
  { grade: "S", minMoney: 1200 },
  { grade: "A", minMoney: 850 },
  { grade: "B", minMoney: 550 },
  { grade: "C", minMoney: 325 },
  { grade: "D", minMoney: 150 },
  { grade: "E", minMoney: 0 },
] as const;
export type LicenceGrade = (typeof LICENCE_GRADES)[number]["grade"];

export function nextLicenceGrade(
  money: number,
): { grade: LicenceGrade; remaining: number; floor: number; target: number } | null {
  const currentIndex = LICENCE_GRADES.findIndex((entry) => money >= entry.minMoney);
  const resolvedIndex = currentIndex === -1 ? LICENCE_GRADES.length - 1 : currentIndex;
  if (resolvedIndex === 0) return null;
  const current = LICENCE_GRADES[resolvedIndex]!;
  const next = LICENCE_GRADES[resolvedIndex - 1]!;
  return {
    grade: next.grade,
    remaining: Math.max(0, Math.round((next.minMoney - money) * 100) / 100),
    floor: current.minMoney,
    target: next.minMoney,
  };
}

export const PUBLIC_CITIES = ["london"] as const;
export type PublicCityId = (typeof PUBLIC_CITIES)[number];

export const CITIES = [
  ...PUBLIC_CITIES,
  "london-westminster",
  "london-covent-garden",
  "london-soho",
] as const;
export type CityId = (typeof CITIES)[number];

export const CITY_HOTSPOTS: Record<CityId, readonly string[]> = {
  london: [
    "trafalgar-square",
    "charing-cross",
    "london-waterloo",
    "leicester-square",
    "covent-garden-market",
    "parliament-square",
    "piccadilly-circus",
    "london-eye",
  ],
  "london-westminster": ["parliament-square", "big-ben", "westminster-abbey", "london-eye"],
  "london-covent-garden": [
    "covent-garden-market",
    "charing-cross",
    "somerset-house",
    "royal-opera-house",
  ],
  "london-soho": ["piccadilly-circus", "leicester-square", "trafalgar-square", "chinatown"],
};

export const LEADERBOARD_PERIODS = ["day", "week", "all"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

export const USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,20}$/;
export const GUEST_NAME_PATTERN = /^[a-zA-Z0-9_]{3,16}$/;
export const PASSWORD_MIN_LENGTH = 8;
