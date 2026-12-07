import { TRAFFIC_CONTACT_BODY } from "./constants.ts";
import type { ContactBody } from "./physics.ts";

const BUS_EVERY = 9;
const BUS_SLOT = 4;

export interface TrafficBodies {
  heavy: ContactBody;
  knocked: ContactBody;
}

const { heavy, knocked, bus } = TRAFFIC_CONTACT_BODY;
const CAR_BODIES: TrafficBodies = { heavy, knocked };
const BUS_BODIES: TrafficBodies = {
  heavy: { ...heavy, ...bus },
  knocked: { ...knocked, ...bus },
};

export const MAX_TRAFFIC_RADIUS = Math.max(heavy.radius, bus.radius);

export function isTrafficBus(id: number): boolean {
  return id % BUS_EVERY === BUS_SLOT;
}

export function trafficBodies(id: number): TrafficBodies {
  return isTrafficBus(id) ? BUS_BODIES : CAR_BODIES;
}
