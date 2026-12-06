export interface CarSpec {
  id: CarId;
  name: string;
  tagline: string;
  color: string;
  maxSpeed: number;
  reverseSpeed: number;
  acceleration: number;
  braking: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  mass: number;
  radius: number;
  dashImpulse: number;
}

export const CAR_IDS = ["cabbie", "roadster", "hatch"] as const;
export type CarId = (typeof CAR_IDS)[number];

export const CARS: Record<CarId, CarSpec> = {
  cabbie: {
    id: "cabbie",
    name: "Hackney Classic",
    tagline: "Tall, tough, turns on a sixpence.",
    color: "#ffd22e",
    maxSpeed: 38,
    reverseSpeed: 10,
    acceleration: 15,
    braking: 30,
    turnRate: 2.6,
    grip: 8,
    driftGrip: 3.5,
    mass: 1.4,
    radius: 2.2,
    dashImpulse: 12,
  },
  roadster: {
    id: "roadster",
    name: "Thames Roadster",
    tagline: "Top speed king. Handles like a wet bar of soap.",
    color: "#ffb21a",
    maxSpeed: 46,
    reverseSpeed: 10,
    acceleration: 14,
    braking: 26,
    turnRate: 2.1,
    grip: 6,
    driftGrip: 2.6,
    mass: 1.1,
    radius: 2.1,
    dashImpulse: 14,
  },
  hatch: {
    id: "hatch",
    name: "Soho Hopper",
    tagline: "Small, twitchy, launches off the line.",
    color: "#ffd23f",
    maxSpeed: 34,
    reverseSpeed: 11,
    acceleration: 19,
    braking: 32,
    turnRate: 3.1,
    grip: 9,
    driftGrip: 4.2,
    mass: 0.9,
    radius: 1.9,
    dashImpulse: 11,
  },
};

export interface DriverSpec {
  id: DriverId;
  name: string;
  bio: string;
  skin: string;
  hair: string;
  jacket: string;
  hat: "flatcap" | "beanie" | "none";
  catchphrase: string;
}

export const DRIVER_IDS = ["ruby", "dex", "pearl"] as const;
export type DriverId = (typeof DRIVER_IDS)[number];

export const DRIVERS: Record<DriverId, DriverSpec> = {
  ruby: {
    id: "ruby",
    name: "Ruby Okafor",
    bio: "Ex-courier from Peckham who knows every rat run south of the river.",
    skin: "#7a4a2e",
    hair: "#1a1a1a",
    jacket: "#e94f37",
    hat: "beanie",
    catchphrase: "Hold on to something!",
  },
  dex: {
    id: "dex",
    name: "Dex Mallory",
    bio: "Failed rally driver, successful show-off. Never met a kerb he didn't jump.",
    skin: "#e8b796",
    hair: "#c46b2d",
    jacket: "#3f88c5",
    hat: "none",
    catchphrase: "Faster than the Tube, mate!",
  },
  pearl: {
    id: "pearl",
    name: "Nana Pearl",
    bio: "Forty years behind the wheel and still holds The Knowledge by heart.",
    skin: "#c99a74",
    hair: "#d9d9d9",
    jacket: "#44633f",
    hat: "flatcap",
    catchphrase: "I've had faster fares in a fog, love.",
  },
};
