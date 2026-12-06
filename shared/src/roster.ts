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
  dashImpulse: number;
}

export const CAR_IDS = [
  "cabbie",
  "roadster",
  "hatch",
  "bus",
  "float",
  "tuktuk",
  "icecream",
] as const;
export type CarId = (typeof CAR_IDS)[number];

export const CARS: Record<CarId, CarSpec> = {
  cabbie: {
    id: "cabbie",
    name: "Hackney Classic",
    tagline: "Tall, tough, turns on a sixpence.",
    color: "#ffc42e",
    price: 0,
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
    price: 0,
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
    price: 0,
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
  bus: {
    id: "bus",
    name: "Double Decker",
    tagline: "Heavy, slow off the line, and nothing argues with it.",
    color: "#d2232a",
    price: 900,
    maxSpeed: 41,
    reverseSpeed: 8,
    acceleration: 12,
    braking: 24,
    turnRate: 2.3,
    grip: 8,
    driftGrip: 3.4,
    mass: 2.6,
    radius: 2.5,
    dashImpulse: 16,
  },
  float: {
    id: "float",
    name: "Dawn Float",
    tagline: "Silent, slow, and gone before the lights change.",
    color: "#f3ead2",
    price: 400,
    maxSpeed: 33.5,
    reverseSpeed: 9,
    acceleration: 20,
    braking: 30,
    turnRate: 3.0,
    grip: 8,
    driftGrip: 3.8,
    mass: 1.2,
    radius: 2.0,
    dashImpulse: 11,
  },
  tuktuk: {
    id: "tuktuk",
    name: "Brick Lane Tuk-Tuk",
    tagline: "Fits anywhere. Gets shoved by everything.",
    color: "#f6c21a",
    price: 550,
    maxSpeed: 35,
    reverseSpeed: 10,
    acceleration: 18,
    braking: 30,
    turnRate: 3.4,
    grip: 8,
    driftGrip: 4.0,
    mass: 0.6,
    radius: 1.5,
    dashImpulse: 10,
  },
  icecream: {
    id: "icecream",
    name: "Ninety-Nine Van",
    tagline: "Tall, tippy, born to slide.",
    color: "#ff9ec4",
    price: 700,
    maxSpeed: 37,
    reverseSpeed: 9,
    acceleration: 15,
    braking: 27,
    turnRate: 2.7,
    grip: 7,
    driftGrip: 4.6,
    mass: 1.5,
    radius: 2.3,
    dashImpulse: 13,
  },
};
