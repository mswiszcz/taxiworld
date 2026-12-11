export const CAB_PERK_IDS = [
  "kerbGlide",
  "comboCaddy",
  "alleyRat",
  "showOff",
  "jingleMagnet",
  "regenDrift",
  "batteringRam",
  "vipMagnet",
] as const;
export type CabPerkId = (typeof CAB_PERK_IDS)[number];

export interface CabPerk {
  id: CabPerkId;
  name: string;
  description: string;
}

export const CAB_PERKS = {
  kerbGlidePickupFactor: 1.4,
  kerbGlideSpeedBonusExtra: 0.2,
  comboCaddyStreakFactor: 1.3,
  comboCaddyWindowBonus: 1.5,
  alleyRatShortcutMultiplier: 2,
  showOffTipMultiplier: 1.25,
  jingleMagnetCoinFactor: 1.6,
  jingleMagnetCustomerRadius: 28,
  jingleMagnetCustomerSpeed: 2.2,
  regenDriftNitroFactor: 1.75,
  batteringRamClosingFactor: 0.75,
  vipMagnetFareFactor: 1.25,
  vipMagnetBiasRadius: 200,
  vipMagnetExtraVipChance: 0.18,
} as const;

export interface CarSpec {
  id: CarId;
  name: string;
  tagline: string;
  color: string;
  price: number;
  maxSpeed: number;
  reverseSpeed: number;
  acceleration: number;
  braking: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  mass: number;
  radius: number;
  nitroThrust: number;
  perk?: CabPerk;
}

export const CAR_IDS = [
  "cabbie",
  "roadster",
  "cruiser",
  "hatch",
  "float",
  "cart",
  "tuktuk",
  "icecream",
  "ecar",
  "cabrio",
  "limo",
  "pickup",
] as const;
export type CarId = (typeof CAR_IDS)[number];

export const CARS: Record<CarId, CarSpec> = {
  cabbie: {
    id: "cabbie",
    name: "Hackney Classic",
    tagline: "Tall, tough, turns on a sixpence.",
    color: "#ffd22e",
    price: 0,
    maxSpeed: 45,
    reverseSpeed: 10,
    acceleration: 15,
    braking: 30,
    turnRate: 2.6,
    grip: 8,
    driftGrip: 3.5,
    mass: 1.4,
    radius: 2.2,
    nitroThrust: 9.6,
  },
  roadster: {
    id: "roadster",
    name: "Thames Roadster",
    tagline: "Fast free starter. Handles like a wet bar of soap.",
    color: "#ffd22e",
    price: 0,
    maxSpeed: 52.8,
    reverseSpeed: 10,
    acceleration: 14,
    braking: 25,
    turnRate: 2.15,
    grip: 6.2,
    driftGrip: 2.7,
    mass: 1.05,
    radius: 2.1,
    nitroThrust: 11.4,
  },
  cruiser: {
    id: "cruiser",
    name: "Strand Cruiser",
    tagline: "Boxy, bright, built for the rush.",
    color: "#ffd22e",
    price: 0,
    maxSpeed: 47.4,
    reverseSpeed: 10,
    acceleration: 15,
    braking: 28,
    turnRate: 2.45,
    grip: 7.6,
    driftGrip: 3.6,
    mass: 1.55,
    radius: 2.15,
    nitroThrust: 10.6,
  },
  hatch: {
    id: "hatch",
    name: "Soho Hopper",
    tagline: "Small, twitchy, launches off the line.",
    color: "#ffd22e",
    price: 0,
    maxSpeed: 42,
    reverseSpeed: 11,
    acceleration: 18,
    braking: 31,
    turnRate: 3,
    grip: 8.5,
    driftGrip: 4,
    mass: 0.9,
    radius: 1.9,
    nitroThrust: 8.8,
  },
  float: {
    id: "float",
    name: "Dawn Float",
    tagline: "Whisper-quiet launch with generous kerb reach.",
    color: "#ffd22e",
    price: 240,
    maxSpeed: 41.4,
    reverseSpeed: 10,
    acceleration: 20.5,
    braking: 31,
    turnRate: 3.05,
    grip: 8.2,
    driftGrip: 3.9,
    mass: 1.2,
    radius: 2,
    nitroThrust: 9.2,
    perk: {
      id: "kerbGlide",
      name: "Kerb Glide",
      description: "1.4× pickup radius + +20% bigger Speed Bonus on fast drop-offs.",
    },
  },
  cart: {
    id: "cart",
    name: "Hyde Park Cart",
    tagline: "Open-air electric shuttle built for brisk park hops.",
    color: "#ffd22e",
    price: 320,
    maxSpeed: 43.2,
    reverseSpeed: 11.5,
    acceleration: 18.5,
    braking: 32,
    turnRate: 3.2,
    grip: 8.8,
    driftGrip: 4.0,
    mass: 0.85,
    radius: 1.75,
    nitroThrust: 9.4,
    perk: {
      id: "comboCaddy",
      name: "Combo Caddy",
      description: "+30% bigger streak bonus + 1.5 s longer combo window.",
    },
  },
  tuktuk: {
    id: "tuktuk",
    name: "Brick Lane Tuk-Tuk",
    tagline: "Threads any alley and flips on a dime.",
    color: "#ffd22e",
    price: 400,
    maxSpeed: 44.4,
    reverseSpeed: 13,
    acceleration: 19,
    braking: 31,
    turnRate: 3.6,
    grip: 8.4,
    driftGrip: 4.1,
    mass: 0.6,
    radius: 1.5,
    nitroThrust: 9,
    perk: {
      id: "alleyRat",
      name: "Alley Rat",
      description: "2× Shortcut tip payout + sharper reverse & U-turn flick.",
    },
  },
  icecream: {
    id: "icecream",
    name: "Camden Van",
    tagline: "Wide-body panel van — heavy drift grip pulls coins and crowds in.",
    color: "#ffd22e",
    price: 700,
    maxSpeed: 47.4,
    reverseSpeed: 9.5,
    acceleration: 16.5,
    braking: 29,
    turnRate: 2.85,
    grip: 7.6,
    driftGrip: 4.9,
    mass: 1.6,
    radius: 2.3,
    nitroThrust: 11.6,
    perk: {
      id: "jingleMagnet",
      name: "Street Magnet",
      description: "1.6× street coin reach + idle customers drift closer.",
    },
  },
  ecar: {
    id: "ecar",
    name: "Shoreditch Volt",
    tagline: "Stops on a sixpence and harvests every stunt for Nitro.",
    color: "#ffd22e",
    price: 850,
    maxSpeed: 49.8,
    reverseSpeed: 10.5,
    acceleration: 17.5,
    braking: 35,
    turnRate: 2.6,
    grip: 8.5,
    driftGrip: 3.1,
    mass: 1.7,
    radius: 2.1,
    nitroThrust: 11,
    perk: {
      id: "regenDrift",
      name: "Regen Drift",
      description: "1.75× Nitro refill from every stunt & style tip.",
    },
  },
  cabrio: {
    id: "cabrio",
    name: "Chelsea Cabrio",
    tagline: "Roof down, razor grip, crowds tip louder.",
    color: "#ffd22e",
    price: 550,
    maxSpeed: 50.4,
    reverseSpeed: 10.5,
    acceleration: 16,
    braking: 32,
    turnRate: 2.7,
    grip: 9.8,
    driftGrip: 3.8,
    mass: 1.25,
    radius: 2.1,
    nitroThrust: 10.6,
    perk: {
      id: "showOff",
      name: "Show-Off",
      description: "+25% style tip payout on every stunt & combo.",
    },
  },
  limo: {
    id: "limo",
    name: "Mayfair Stretch",
    tagline: "Fastest cab on the street, built for high-roller VIPs.",
    color: "#ffd22e",
    price: 1200,
    maxSpeed: 56.4,
    reverseSpeed: 9,
    acceleration: 15.5,
    braking: 28,
    turnRate: 2,
    grip: 8.6,
    driftGrip: 3.4,
    mass: 2.1,
    radius: 2.5,
    nitroThrust: 13.2,
    perk: {
      id: "vipMagnet",
      name: "VIP Magnet",
      description: "+25% VIP & Group fare payout + higher VIP spawn bias nearby.",
    },
  },
  pickup: {
    id: "pickup",
    name: "Big Tex",
    tagline: "Heavy iron with thunderous Nitro — bullies every lane.",
    color: "#ffd22e",
    price: 1000,
    maxSpeed: 52.2,
    reverseSpeed: 10,
    acceleration: 13.5,
    braking: 27,
    turnRate: 2.45,
    grip: 8.4,
    driftGrip: 3.9,
    mass: 2.65,
    radius: 2.4,
    nitroThrust: 14.8,
    perk: {
      id: "batteringRam",
      name: "Battering Ram",
      description:
        "Yoink rivals at 25% lower closing speed (9 m/s), +2.5 m Bash range & +20% harder Bash shove.",
    },
  },
};

export function performanceIndex(spec: CarSpec): number {
  return (
    spec.maxSpeed ** 0.35 *
    spec.acceleration ** 0.25 *
    spec.turnRate ** 0.15 *
    spec.grip ** 0.1 *
    spec.driftGrip ** 0.05 *
    spec.braking ** 0.05 *
    spec.nitroThrust ** 0.05 *
    spec.mass ** 0.05
  );
}
