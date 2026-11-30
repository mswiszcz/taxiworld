import {
  CUSTOMERS,
  CUSTOMER_TIERS,
  type CityData,
  type CustomerColor,
  type CustomerView,
  type Landmark,
  type Vec2,
} from "@taxiworld/shared";

export interface CarriedFare {
  timeLimit: number;
  timeLeft: number;
}

export interface Customer {
  id: number;
  position: Vec2;
  stop: Stop | null;
  destination: Landmark;
  destinationIndex: number;
  distance: number;
  color: CustomerColor;
  reservedFor: number | null;
  reservedUntil: number;
  carried: CarriedFare | null;
}

interface Destination {
  landmark: Landmark;
  index: number;
  distance: number;
}

interface Stop {
  position: Vec2;
  destinations: Destination[];
}

export interface Release {
  destination: Landmark;
  destinationIndex: number;
  distance: number;
  carried: CarriedFare;
  position: Vec2;
  reservedFor: number;
  reservedUntil: number;
}

export const CAB_CLEARANCE = 30;

export function reservedForOther(customer: Customer, net: number, now: number): boolean {
  return (
    customer.reservedFor !== null && customer.reservedFor !== net && now < customer.reservedUntil
  );
}

export function tierColor(distance: number): CustomerColor {
  return CUSTOMER_TIERS.find((tier) => distance <= tier.maxDistance)!.color;
}

export function customerTarget(cabs: number): number {
  const wanted = Math.round(CUSTOMERS.base + CUSTOMERS.perCab * cabs);
  return Math.min(CUSTOMERS.max, Math.max(CUSTOMERS.min, wanted));
}

function distance(a: Vec2, [x, y]: Vec2): number {
  return Math.hypot(a[0] - x, a[1] - y);
}

function within(stops: readonly Stop[], center: Vec2, radius: number): Stop[] {
  return stops.filter((stop) => distance(stop.position, center) <= radius);
}

function clearOf(cabs: readonly Vec2[]) {
  return (stop: Stop) => cabs.every((cab) => distance(stop.position, cab) >= CAB_CLEARANCE);
}

export class CustomerPool {
  private readonly stops: Stop[];
  private readonly hotspotStops: Stop[];
  private readonly waiting: Customer[] = [];
  private nextId = 1;

  constructor(
    city: Pick<CityData, "spawnPoints" | "landmarks">,
    hotspotIds: readonly string[],
    private readonly random: () => number,
  ) {
    this.stops = city.spawnPoints
      .map((position) => ({
        position,
        destinations: city.landmarks
          .map((landmark, index) => ({
            landmark,
            index,
            distance: Math.hypot(
              landmark.position[0] - position[0],
              landmark.position[1] - position[1],
            ),
          }))
          .filter((destination) => destination.distance >= CUSTOMERS.minFareDistance),
      }))
      .filter((stop) => stop.destinations.length > 0);
    const hotspots = city.landmarks.filter((landmark) => hotspotIds.includes(landmark.id));
    this.hotspotStops = this.stops.filter((stop) =>
      hotspots.some(
        (hotspot) =>
          Math.hypot(
            hotspot.position[0] - stop.position[0],
            hotspot.position[1] - stop.position[1],
          ) <= CUSTOMERS.hotspotRadius,
      ),
    );
  }

  get all(): readonly Customer[] {
    return this.waiting;
  }

  get hotspotStopCount(): number {
    return this.hotspotStops.length;
  }

  replenish(target: number, emptyCabs: readonly Vec2[], cabs: readonly Vec2[]): void {
    if (this.stops.length === 0) return;
    const occupied = new Set(this.waiting.map((customer) => customer.stop));
    while (this.waiting.length < target) {
      const stop = this.chooseStop(emptyCabs, cabs, occupied);
      occupied.add(stop);
      this.spawnAt(stop);
    }
  }

  ensureNear(
    position: Vec2,
    radius: number,
    net: number,
    now: number,
    others: readonly Vec2[],
  ): Customer | null {
    const reusable = this.waiting.filter((customer) => {
      const gap = distance(customer.position, position);
      return (
        !reservedForOther(customer, net, now) &&
        gap >= CAB_CLEARANCE &&
        gap <= radius &&
        others.every((other) => distance(customer.position, other) >= gap)
      );
    });
    const [nearest] = reusable.sort(
      (a, b) => distance(a.position, position) - distance(b.position, position),
    );
    if (nearest) return nearest;
    const nearby = within(this.stops, position, radius).filter(clearOf([position, ...others]));
    return nearby.length > 0 ? this.spawnAt(this.pick(nearby)) : null;
  }

  waitingWithin(position: Vec2, radius: number): boolean {
    return this.waiting.some((customer) => distance(customer.position, position) < radius);
  }

  trim(target: number, watchers: readonly Vec2[], unseenBeyond: number, now: number): void {
    for (let i = 0; i < this.waiting.length && this.waiting.length > target;) {
      const customer = this.waiting[i]!;
      const [x, y] = customer.position;
      const seen = watchers.some(([wx, wy]) => Math.hypot(wx - x, wy - y) <= unseenBeyond);
      const held = customer.reservedFor !== null && now < customer.reservedUntil;
      if (customer.carried || held || seen) i++;
      else this.waiting.splice(i, 1);
    }
  }

  takeNearest(x: number, y: number, radius: number, net: number, now: number): Customer | null {
    const index = this.nearestIndex(x, y, radius, net, now);
    return index === -1 ? null : this.waiting.splice(index, 1)[0]!;
  }

  nearestAvailable(
    x: number,
    y: number,
    radius: number,
    net: number,
    now: number,
  ): Customer | null {
    return this.waiting[this.nearestIndex(x, y, radius, net, now)] ?? null;
  }

  release(release: Release): Customer {
    const customer: Customer = {
      id: this.nextId++,
      position: release.position,
      stop: null,
      destination: release.destination,
      destinationIndex: release.destinationIndex,
      distance: release.distance,
      color: tierColor(release.distance),
      reservedFor: release.reservedFor,
      reservedUntil: release.reservedUntil,
      carried: release.carried,
    };
    this.waiting.push(customer);
    return customer;
  }

  view(customer: Customer, now: number): CustomerView {
    const reserved = customer.reservedFor !== null && now < customer.reservedUntil;
    return {
      id: customer.id,
      x: customer.position[0],
      y: customer.position[1],
      color: customer.color,
      destination: customer.destinationIndex,
      reservedFor: reserved ? customer.reservedFor : null,
    };
  }

  private nearestIndex(x: number, y: number, radius: number, net: number, now: number): number {
    let nearest = -1;
    let best = radius;
    this.waiting.forEach((customer, index) => {
      if (reservedForOther(customer, net, now)) return;
      const distance = Math.hypot(customer.position[0] - x, customer.position[1] - y);
      if (distance <= best) {
        best = distance;
        nearest = index;
      }
    });
    return nearest;
  }

  private chooseStop(
    emptyCabs: readonly Vec2[],
    cabs: readonly Vec2[],
    occupied: ReadonlySet<Stop | null>,
  ): Stop {
    const roll = this.random();
    let candidates: Stop[] = [];
    if (roll < CUSTOMERS.hotspotShare) {
      candidates = this.hotspotStops;
    } else if (
      roll < CUSTOMERS.hotspotShare + CUSTOMERS.nearEmptyCabShare &&
      emptyCabs.length > 0
    ) {
      candidates = within(this.stops, this.pick(emptyCabs), CUSTOMERS.nearEmptyCabRadius);
    }
    candidates = candidates.filter(clearOf(cabs));
    if (candidates.length === 0) candidates = this.stops.filter(clearOf(cabs));
    if (candidates.length === 0) candidates = this.stops;
    const free = candidates.filter((stop) => !occupied.has(stop));
    return this.pick(free.length > 0 ? free : candidates);
  }

  private spawnAt(stop: Stop): Customer {
    const { landmark, index, distance } = this.pick(stop.destinations);
    const customer: Customer = {
      id: this.nextId++,
      position: [stop.position[0], stop.position[1]],
      stop,
      destination: landmark,
      destinationIndex: index,
      distance,
      color: tierColor(distance),
      reservedFor: null,
      reservedUntil: 0,
      carried: null,
    };
    this.waiting.push(customer);
    return customer;
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)]!;
  }
}
