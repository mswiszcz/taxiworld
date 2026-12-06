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
    color: "#ffc42e",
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
