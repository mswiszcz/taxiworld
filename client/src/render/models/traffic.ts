import { Group, type BufferGeometry } from "three";
import type { Footprint } from "../contactShadows.ts";
import { DEFAULT_AXLES, type Axles } from "../groundTilt.ts";
import { carLamps, type CarLamp } from "../lampHalos.ts";
import { CAB_INTERIOR } from "./cabin.ts";
import { modelNode } from "./library.ts";
import { bakeTinted } from "./tint.ts";

export const TRAFFIC_VARIANTS = [
  "sedan",
  "hatchback",
  "van",
  "estate",
  "compact",
  "blackcab",
  "bus",
] as const;
export type TrafficVariant = (typeof TRAFFIC_VARIANTS)[number];

const CARS: readonly TrafficVariant[] = TRAFFIC_VARIANTS.slice(0, 5);
const PALETTE = ["#e2231a", "#2f6fe0", "#f2f2f2", "#19b5a5", "#8a4fd8", "#ff8a00"];
const BLACK_CAB = "#1b1b1f";
const BUS_EVERY = 9;
const BLACK_CAB_EVERY = 7;
const AXLE_SPREAD = 0.32;
const TRACK_SPREAD = 0.4;

export interface TrafficLook {
  variant: TrafficVariant;
  color: string;
}

export function trafficLook(id: number): TrafficLook {
  if (id % BUS_EVERY === 4) return { variant: "bus", color: "#ffffff" };
  if (id % BLACK_CAB_EVERY === 2) return { variant: "blackcab", color: BLACK_CAB };
  return {
    variant: CARS[id % CARS.length]!,
    color: PALETTE[Math.floor(id / CARS.length) % PALETTE.length]!,
  };
}

export function trafficGeometry(variant: TrafficVariant): BufferGeometry {
  return bakeTinted(modelNode("traffic", variant) ?? new Group(), (name) =>
    name === "interior" ? CAB_INTERIOR : undefined,
  );
}

export function trafficLamps(variant: TrafficVariant): CarLamp[] {
  return carLamps(modelNode("traffic", variant) ?? new Group());
}

export function trafficAxles({ length, width }: Footprint): Axles {
  if (length <= 0 || width <= 0) return DEFAULT_AXLES;
  const axle = length * AXLE_SPREAD;
  return { front: axle, rear: -axle, halfTrack: width * TRACK_SPREAD };
}
