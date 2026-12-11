import {
  CAB_PERKS,
  CORRIDOR,
  CUSTOMERS,
  GROUP,
  INTEREST_RADIUS,
  PICKUP_RADIUS,
  pickHeistEscapeLandmark,
  pickHotPotatoDestination,
  pickPassenger,
  type CityData,
  type CustomerRole,
  type CustomerView,
  type HotPotatoItem,
  type Landmark,
  type LiveEventKind,
  type PassengerKind,
  type Vec2,
  type ViewpointApproach,
} from "@taxiworld/shared";

export type CorridorPickupZone =
  | { kind: "hubs"; centers: readonly Vec2[]; radius: number }
  | { kind: "ring"; center: Vec2; minRadius: number; maxRadius: number };

export interface CarriedFare {
  timeLimit: number;
  timeLeft: number;
}

export interface Leg {
  destination: Landmark;
  destinationIndex: number;
  distance: number;
}

export interface Customer {
  id: number;
  position: Vec2;
  stop: Stop | null;
  destination: Landmark;
  destinationIndex: number;
  distance: number;
  reservedFor: number | null;
  reservedUntil: number;
  expiresAt: number;
  carried: CarriedFare | null;
  passenger: PassengerKind;
  later: Leg[];
  role?: CustomerRole;
  eventKind?: LiveEventKind;
  hotPotatoItem?: HotPotatoItem;
  hotPotatoPasses?: number;
  hotPotatoLastVictim?: number;
  spilledFrom?: number;
  spilledUntil?: number;
}

export interface Watcher {
  net: number;
  position: Vec2;
  heading: number;
  allowedPassengers?: readonly PassengerKind[];
  vipBias?: boolean;
}

interface Destination {
  landmark: Landmark;
  index: number;
  distance: number;
}

interface Stop {
  index: number;
  position: Vec2;
  destinations: Destination[];
}

interface Approach {
  stop: Stop;
  destination: Destination;
}

export interface Release {
  destination: Landmark;
  destinationIndex: number;
  distance: number;
  carried: CarriedFare;
  position: Vec2;
  reservedFor: number;
  reservedUntil: number;
  passenger: PassengerKind;
  later: Leg[];
  role?: CustomerRole;
  eventKind?: LiveEventKind;
  hotPotatoItem?: HotPotatoItem;
  hotPotatoPasses?: number;
  hotPotatoLastVictim?: number;
  spilledFrom?: number;
  spilledUntil?: number;
}

export const CAB_CLEARANCE = 30;
const SECTORS = 6;
const VIEW = { min: 25, max: 110, halfAngle: Math.PI / 4, target: 2, spacing: 15 } as const;

export function reservedForOther(customer: Customer, net: number, now: number): boolean {
  return (
    customer.reservedFor !== null && customer.reservedFor !== net && now < customer.reservedUntil
  );
}

export function customerTarget(cabs: number): number {
  const wanted = Math.round(CUSTOMERS.base + CUSTOMERS.perCab * cabs);
  return Math.min(CUSTOMERS.max, Math.max(CUSTOMERS.min, wanted));
}

function distance(a: Vec2, [x, y]: Vec2): number {
  return Math.hypot(a[0] - x, a[1] - y);
}

function bearing([wx, wy]: Vec2, [x, y]: Vec2): number {
  return Math.atan2(y - wy, x - wx);
}

function turn(from: number, to: number): number {
  const full = Math.PI * 2;
  return (((to - from) % full) + full) % full;
}

export function inSight(point: Vec2, watcher: Watcher): boolean {
  const gap = distance(point, watcher.position);
  if (gap < CUSTOMERS.aroundMin) return true;
  if (gap > INTEREST_RADIUS) return false;
  return headingOffset(watcher, point) <= CUSTOMERS.viewHalfAngle;
}

function unseen(watchers: readonly Watcher[]) {
  return (stop: Stop) => watchers.every((watcher) => !inSight(stop.position, watcher));
}

function clearOf(watchers: readonly Watcher[]) {
  return (stop: Stop) =>
    watchers.every((watcher) => distance(stop.position, watcher.position) >= CAB_CLEARANCE);
}

function headingOffset(seeker: Watcher, point: Vec2): number {
  const angle = turn(seeker.heading, bearing(seeker.position, point));
  return Math.min(angle, Math.PI * 2 - angle);
}

function inView(point: Vec2, seeker: Watcher): boolean {
  const gap = distance(point, seeker.position);
  return gap >= VIEW.min && gap <= VIEW.max && headingOffset(seeker, point) <= VIEW.halfAngle;
}

function inBand(point: Vec2, center: Vec2): boolean {
  const gap = distance(point, center);
  return gap >= CUSTOMERS.aroundMin && gap <= CUSTOMERS.aroundMax;
}

function sector(point: Vec2, seeker: Watcher): number {
  const angle = turn(seeker.heading, bearing(seeker.position, point));
  return Math.floor((angle / (Math.PI * 2)) * SECTORS) % SECTORS;
}

function isAllowed(passenger: PassengerKind, allowed?: readonly PassengerKind[]): boolean {
  return !allowed || allowed.includes(passenger);
}

export class CustomerPool {
  private readonly stops: Stop[];
  private readonly hotspotStops: Stop[];
  private readonly approaches: Approach[];
  private readonly waiting: Customer[] = [];
  private readonly landmarks: readonly Landmark[];
  private nextId = 1;

  constructor(
    city: Pick<CityData, "spawnPoints" | "landmarks">,
    private readonly dropoffs: readonly (Vec2 | null)[],
    hotspotIds: readonly string[],
    private readonly random: () => number,
    approaches: readonly ViewpointApproach[] = [],
  ) {
    this.landmarks = city.landmarks;
    this.stops = city.spawnPoints
      .map((position, stopIndex) => ({
        index: stopIndex,
        position,
        destinations: city.landmarks.flatMap((landmark, index) => {
          const dropoff = dropoffs[index];
          if (!dropoff) return [];
          const distance = Math.hypot(dropoff[0] - position[0], dropoff[1] - position[1]);
          return distance >= CUSTOMERS.minFareDistance ? [{ landmark, index, distance }] : [];
        }),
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
    this.approaches = approaches.flatMap((approach) => {
      const stop = this.stops.find((candidate) => candidate.index === approach.stop);
      const destination = stop?.destinations.find((each) => each.index === approach.landmark);
      return stop && destination ? [{ stop, destination }] : [];
    });
  }

  get all(): readonly Customer[] {
    return this.waiting;
  }

  get hotspotStopCount(): number {
    return this.hotspotStops.length;
  }

  get stopPositions(): Vec2[] {
    return this.stops.map((stop) => stop.position);
  }

  replenish(
    target: number,
    watchers: readonly Watcher[],
    now: number,
    allowed?: readonly PassengerKind[],
    corridorPickup: CorridorPickupZone | null = null,
    preferredDestinations?: (
      position: Vec2,
    ) => { indices: readonly number[]; gravity: number } | null,
  ): void {
    if (this.stops.length === 0) return;
    const occupied = new Set(this.waiting.map((customer) => customer.stop));
    while (this.waiting.length < target) {
      const { stop, destination } = this.chooseStop(watchers, occupied, corridorPickup);
      occupied.add(stop);
      this.spawnAt(stop, now, destination, allowed, watchers, preferredDestinations);
    }
  }

  refresh(watchers: readonly Watcher[], seekers: readonly Watcher[], now: number): void {
    this.expire(watchers, now);
    for (const seeker of seekers) this.surround(seeker, watchers, now);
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
      if (customer.carried || customer.role || held || seen) i++;
      else this.waiting.splice(i, 1);
    }
  }

  hasAvailableNear(
    x: number,
    y: number,
    radius: number,
    net: number,
    now: number,
    allowed?: readonly PassengerKind[],
    options?: { eventOnly?: boolean; excludeRobbers?: boolean },
  ): boolean {
    return this.nearestIndex(x, y, radius, net, now, allowed, options) !== -1;
  }

  takeNearest(
    x: number,
    y: number,
    radius: number,
    net: number,
    now: number,
    allowed?: readonly PassengerKind[],
    options?: { eventOnly?: boolean; excludeRobbers?: boolean },
  ): Customer | null {
    const index = this.nearestIndex(x, y, radius, net, now, allowed, options);
    return index === -1 ? null : this.waiting.splice(index, 1)[0]!;
  }

  spawnEventCluster(options: {
    center: Vec2;
    landmarkIndex: number;
    radius: number;
    count: number;
    role: CustomerRole;
    eventKind: LiveEventKind;
    now: number;
    durationSeconds: number;
    forcedDestination?: { landmark: Landmark; index: number; position: Vec2 };
    hotPotatoItem?: HotPotatoItem;
    touristDestinations?: readonly number[];
  }): Customer[] {
    const {
      center,
      landmarkIndex,
      radius,
      count,
      role,
      eventKind,
      now,
      durationSeconds,
      forcedDestination,
      hotPotatoItem,
    } = options;
    const nearStops = this.stops
      .filter((stop) => distance(stop.position, center) <= radius)
      .sort((a, b) => distance(a.position, center) - distance(b.position, center));
    const fallbackStops =
      nearStops.length > 0
        ? nearStops
        : [...this.stops].sort(
            (a, b) => distance(a.position, center) - distance(b.position, center),
          );
    const occupied = new Set(this.waiting.map((c) => c.stop));
    const free = fallbackStops.filter((stop) => !occupied.has(stop));
    const pool = free.length >= count ? free : fallbackStops;
    const spawned: Customer[] = [];
    for (let i = 0; i < count; i++) {
      const stop = pool[i % Math.max(1, pool.length)] ?? null;
      const position: Vec2 = stop
        ? [stop.position[0], stop.position[1]]
        : [
            center[0] + Math.cos((i * Math.PI * 2) / count) * 6,
            center[1] + Math.sin((i * Math.PI * 2) / count) * 6,
          ];
      let destination: Landmark | undefined;
      let destinationIndex = -1;
      let fareDistance = 0;
      if (forcedDestination) {
        destination = forcedDestination.landmark;
        destinationIndex = forcedDestination.index;
        fareDistance = distance(position, forcedDestination.position);
      } else if (role === "tourist") {
        const destCandidates = (options.touristDestinations ?? []).filter(
          (idx) => idx !== landmarkIndex && this.landmarks[idx] && this.dropoffs[idx],
        );
        if (destCandidates.length > 0) {
          const destIdx = destCandidates[i % destCandidates.length]!;
          destination = this.landmarks[destIdx]!;
          destinationIndex = destIdx;
          fareDistance = distance(position, this.dropoffs[destIdx]!);
        } else {
          const alt = this.landmarks.findIndex(
            (_l, idx) => idx !== landmarkIndex && this.dropoffs[idx],
          );
          const chosenIdx = alt !== -1 ? alt : this.landmarks[landmarkIndex] ? landmarkIndex : 0;
          destination = this.landmarks[chosenIdx] ?? this.landmarks[0];
          destinationIndex = chosenIdx;
          fareDistance = this.dropoffs[chosenIdx]
            ? distance(position, this.dropoffs[chosenIdx]!)
            : 0;
        }
      } else if (role === "robber") {
        const escape = pickHeistEscapeLandmark(
          { data: { landmarks: [...this.landmarks] }, dropoffs: this.dropoffs },
          position,
          landmarkIndex,
          this.random,
        );
        if (escape) {
          destination = this.landmarks[escape.landmark]!;
          destinationIndex = escape.landmark;
          fareDistance = escape.distance;
        }
      } else if (role === "hotPotato") {
        const longTrip = pickHotPotatoDestination(
          { data: { landmarks: [...this.landmarks] }, dropoffs: this.dropoffs },
          position,
          landmarkIndex,
          this.random,
        );
        if (longTrip) {
          destination = this.landmarks[longTrip.landmark]!;
          destinationIndex = longTrip.landmark;
          fareDistance = longTrip.distance;
        }
      }
      if (!destination && stop && stop.destinations.length > 0) {
        const picked = this.pick(stop.destinations);
        destination = picked.landmark;
        destinationIndex = picked.index;
        fareDistance = picked.distance;
      }
      if (!destination) {
        const alt = this.landmarks.findIndex(
          (_l, idx) => idx !== landmarkIndex && this.dropoffs[idx],
        );
        if (alt === -1) continue;
        destination = this.landmarks[alt]!;
        destinationIndex = alt;
        fareDistance = distance(position, this.dropoffs[alt]!);
      }
      const customer: Customer = {
        id: this.nextId++,
        position,
        stop,
        destination,
        destinationIndex,
        distance: fareDistance,
        reservedFor: null,
        reservedUntil: 0,
        expiresAt: now + durationSeconds,
        carried: null,
        passenger: role === "tourist" ? "regular" : "vip",
        later: [],
        role,
        eventKind,
        ...(hotPotatoItem && { hotPotatoItem }),
      };
      this.waiting.push(customer);
      spawned.push(customer);
    }
    return spawned;
  }

  countEventRoleNear(role: CustomerRole, center: Vec2, radius: number): number {
    let count = 0;
    for (const customer of this.waiting) {
      if (customer.role === role && distance(customer.position, center) <= radius) count++;
    }
    return count;
  }

  takeNearestTourist(
    x: number,
    y: number,
    radius: number,
    cabNet?: number,
    now = 0,
  ): Customer | null {
    let nearest = -1;
    let best = radius;
    this.waiting.forEach((customer, index) => {
      if (customer.role !== "tourist") return;
      if (
        cabNet !== undefined &&
        customer.spilledFrom === cabNet &&
        now < (customer.spilledUntil ?? 0)
      ) {
        return;
      }
      const dist = Math.hypot(customer.position[0] - x, customer.position[1] - y);
      if (dist <= best) {
        best = dist;
        nearest = index;
      }
    });
    return nearest === -1 ? null : this.waiting.splice(nearest, 1)[0]!;
  }

  spawnTouristAt(
    position: Vec2,
    now: number,
    durationSeconds: number,
    spilledFrom?: number,
    destinationIndex?: number,
  ): Customer | null {
    const destIdx =
      destinationIndex !== undefined && this.landmarks[destinationIndex] ? destinationIndex : 0;
    const landmark = this.landmarks[destIdx] ?? this.landmarks[0];
    if (!landmark) return null;
    const dropoff = this.dropoffs[destIdx];
    const customer: Customer = {
      id: this.nextId++,
      position: [position[0], position[1]],
      stop: null,
      destination: landmark,
      destinationIndex: destIdx,
      distance: dropoff ? distance(position, dropoff) : 0,
      reservedFor: null,
      reservedUntil: 0,
      expiresAt: now + durationSeconds,
      carried: null,
      passenger: "regular",
      later: [],
      role: "tourist",
      eventKind: "touristFlood",
      ...(spilledFrom !== undefined && { spilledFrom, spilledUntil: now + 2.5 }),
    };
    this.waiting.push(customer);
    return customer;
  }

  clearEventCustomers(): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const customer = this.waiting[i]!;
      if (customer.role && !customer.carried) {
        this.waiting.splice(i, 1);
      }
    }
  }

  nearestAvailable(
    x: number,
    y: number,
    radius: number,
    net: number,
    now: number,
    allowed?: readonly PassengerKind[],
  ): Customer | null {
    return this.waiting[this.nearestIndex(x, y, radius, net, now, allowed)] ?? null;
  }

  release(release: Release): Customer {
    const customer: Customer = {
      id: this.nextId++,
      position: release.position,
      stop: null,
      destination: release.destination,
      destinationIndex: release.destinationIndex,
      distance: release.distance,
      reservedFor: release.reservedFor,
      reservedUntil: release.reservedUntil,
      expiresAt: Infinity,
      carried: release.carried,
      passenger: release.passenger,
      later: release.later,
      ...(release.role && { role: release.role }),
      ...(release.eventKind && { eventKind: release.eventKind }),
      ...(release.hotPotatoItem && { hotPotatoItem: release.hotPotatoItem }),
      ...(release.hotPotatoPasses !== undefined && { hotPotatoPasses: release.hotPotatoPasses }),
      ...(release.hotPotatoLastVictim !== undefined && {
        hotPotatoLastVictim: release.hotPotatoLastVictim,
      }),
    };
    this.waiting.push(customer);
    return customer;
  }

  attract(position: Vec2, dt: number): void {
    const minDistance = PICKUP_RADIUS * 0.6;
    for (const customer of this.waiting) {
      if (customer.carried || customer.reservedFor !== null) continue;
      const dx = position[0] - customer.position[0];
      const dy = position[1] - customer.position[1];
      const dist = Math.hypot(dx, dy);
      if (dist <= minDistance || dist > CAB_PERKS.jingleMagnetCustomerRadius) continue;
      const step = Math.min(dist - minDistance, CAB_PERKS.jingleMagnetCustomerSpeed * dt);
      customer.position = [
        customer.position[0] + (dx / dist) * step,
        customer.position[1] + (dy / dist) * step,
      ];
    }
  }

  view(customer: Customer): CustomerView {
    return {
      id: customer.id,
      x: customer.position[0],
      y: customer.position[1],
      destination: customer.destinationIndex,
      passenger: customer.passenger,
      stops: 1 + customer.later.length,
      ...(customer.role && { role: customer.role }),
      ...(customer.hotPotatoItem && { hotPotatoItem: customer.hotPotatoItem }),
    };
  }

  private nearestIndex(
    x: number,
    y: number,
    radius: number,
    net: number,
    now: number,
    allowed?: readonly PassengerKind[],
    options?: { eventOnly?: boolean; excludeRobbers?: boolean },
  ): number {
    let nearest = -1;
    let best = radius;
    this.waiting.forEach((customer, index) => {
      if (customer.role === "tourist") return;
      if (reservedForOther(customer, net, now)) return;
      if (options?.eventOnly && !customer.role) return;
      if (options?.excludeRobbers && customer.role === "robber") return;
      if (!customer.role && !isAllowed(customer.passenger, allowed)) return;
      const dist = Math.hypot(customer.position[0] - x, customer.position[1] - y);
      if (dist <= best) {
        best = dist;
        nearest = index;
      }
    });
    return nearest;
  }

  private expire(watchers: readonly Watcher[], now: number): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      const customer = this.waiting[i]!;
      if (customer.carried || now < customer.expiresAt || now < customer.reservedUntil) continue;
      if (!customer.role && watchers.some((watcher) => inSight(customer.position, watcher)))
        continue;
      this.waiting.splice(i, 1);
    }
  }

  private surround(seeker: Watcher, watchers: readonly Watcher[], now: number): void {
    this.surroundInView(seeker, watchers, now);
    const around = this.waiting.filter(
      (customer) =>
        customer.role !== "tourist" &&
        isAllowed(customer.passenger, seeker.allowedPassengers) &&
        inBand(customer.position, seeker.position),
    );
    const counts = new Array<number>(SECTORS).fill(0);
    for (const customer of around) counts[sector(customer.position, seeker)]!++;
    const occupied = new Set(this.waiting.map((customer) => customer.stop));
    const bySector: Stop[][] = Array.from({ length: SECTORS }, () => []);
    for (const stop of this.stops) {
      if (occupied.has(stop) || !inBand(stop.position, seeker.position)) continue;
      if (unseen(watchers)(stop)) bySector[sector(stop.position, seeker)]!.push(stop);
    }
    let missing = CUSTOMERS.aroundEmptyCab - around.length;
    while (missing > 0 && this.waiting.length < CUSTOMERS.max) {
      const open = bySector.flatMap((stops, index) => (stops.length > 0 ? [index] : []));
      if (open.length === 0) return;
      const fewest = Math.min(...open.map((index) => counts[index]!));
      const index = this.pick(open.filter((candidate) => counts[candidate] === fewest));
      const stops = bySector[index]!;
      const stop = stops.splice(Math.floor(this.random() * stops.length), 1)[0]!;
      this.spawnAt(stop, now, undefined, seeker.allowedPassengers, watchers);
      counts[index]!++;
      missing--;
    }
  }

  private surroundInView(seeker: Watcher, watchers: readonly Watcher[], now: number): void {
    while (
      this.waiting.length < CUSTOMERS.max &&
      this.interestedInView(seeker, now) < VIEW.target
    ) {
      const stop = this.nearestToHeading(seeker, watchers);
      if (!stop) return;
      this.spawnAt(stop, now, undefined, seeker.allowedPassengers, watchers);
    }
  }

  private interestedInView(seeker: Watcher, now: number): number {
    return this.waiting.filter(
      (customer) =>
        customer.role !== "tourist" &&
        !customer.carried &&
        !reservedForOther(customer, seeker.net, now) &&
        isAllowed(customer.passenger, seeker.allowedPassengers) &&
        inView(customer.position, seeker),
    ).length;
  }

  private nearestToHeading(seeker: Watcher, watchers: readonly Watcher[]): Stop | undefined {
    return this.stops
      .filter(
        (stop) =>
          inView(stop.position, seeker) &&
          watchers.every(
            (watcher) =>
              watcher === seeker || distance(stop.position, watcher.position) >= CAB_CLEARANCE,
          ) &&
          this.waiting.every(
            (customer) => distance(customer.position, stop.position) >= VIEW.spacing,
          ),
      )
      .sort(
        (a, b) =>
          headingOffset(seeker, a.position) - headingOffset(seeker, b.position) ||
          distance(a.position, seeker.position) - distance(b.position, seeker.position),
      )[0];
  }

  private chooseStop(
    watchers: readonly Watcher[],
    occupied: ReadonlySet<Stop | null>,
    corridorPickup: CorridorPickupZone | null = null,
  ): { stop: Stop; destination?: Destination } {
    const roll = this.random();
    if (corridorPickup && this.random() < CORRIDOR.pickupShare) {
      const corridorStops = this.stops.filter((stop) => {
        if (corridorPickup.kind === "hubs") {
          return corridorPickup.centers.some(
            (center) => distance(stop.position, center) <= corridorPickup.radius,
          );
        }
        const gap = distance(stop.position, corridorPickup.center);
        return gap >= corridorPickup.minRadius && gap <= corridorPickup.maxRadius;
      });
      if (corridorStops.length > 0) {
        const unseenCorridor = corridorStops.filter(unseen(watchers));
        const pool = unseenCorridor.length > 0 ? unseenCorridor : corridorStops;
        const free = pool.filter((stop) => !occupied.has(stop));
        return { stop: this.pick(free.length > 0 ? free : pool) };
      }
    }
    const approach =
      roll < CUSTOMERS.approachShare ? this.openApproach(watchers, occupied) : undefined;
    if (approach) return approach;
    let candidates = roll < CUSTOMERS.hotspotShare ? this.hotspotStops : [];
    candidates = candidates.filter(unseen(watchers));
    if (candidates.length === 0) candidates = this.stops.filter(unseen(watchers));
    if (candidates.length === 0) candidates = this.stops.filter(clearOf(watchers));
    if (candidates.length === 0) candidates = this.stops;
    const free = candidates.filter((stop) => !occupied.has(stop));
    return { stop: this.pick(free.length > 0 ? free : candidates) };
  }

  private openApproach(
    watchers: readonly Watcher[],
    occupied: ReadonlySet<Stop | null>,
  ): Approach | undefined {
    const open = this.approaches.filter(
      ({ stop }) => !occupied.has(stop) && unseen(watchers)(stop),
    );
    return open.length > 0 ? this.pick(open) : undefined;
  }

  private spawnAt(
    stop: Stop,
    now: number,
    destination?: Destination,
    allowed?: readonly PassengerKind[],
    watchers?: readonly Watcher[],
    preferredDestinations?: (
      position: Vec2,
    ) => { indices: readonly number[]; gravity: number } | null,
  ): void {
    let chosenDestination = destination;
    if (!chosenDestination && preferredDestinations) {
      const pref = preferredDestinations(stop.position);
      if (pref && pref.indices.length > 0 && this.random() < pref.gravity) {
        const preferredSet = new Set(pref.indices);
        const matching = stop.destinations.filter((dest) => preferredSet.has(dest.index));
        if (matching.length > 0) chosenDestination = this.pick(matching);
      }
    }
    const {
      landmark,
      index,
      distance: fareDistance,
    } = chosenDestination ?? this.pick(stop.destinations);
    const lifetime =
      CUSTOMERS.lifetimeMin + this.random() * (CUSTOMERS.lifetimeMax - CUSTOMERS.lifetimeMin);
    let rolled = pickPassenger(this.random(), allowed);
    const vipEligible = !allowed || allowed.includes("vip");
    if (
      rolled !== "vip" &&
      vipEligible &&
      watchers?.some(
        (watcher) =>
          watcher.vipBias &&
          distance(stop.position, watcher.position) <= CAB_PERKS.vipMagnetBiasRadius,
      ) &&
      this.random() < CAB_PERKS.vipMagnetExtraVipChance
    ) {
      rolled = "vip";
    }
    const later = rolled === "group" ? this.laterLegs(index) : [];
    const customer: Customer = {
      id: this.nextId++,
      position: [stop.position[0], stop.position[1]],
      stop,
      destination: landmark,
      destinationIndex: index,
      distance: fareDistance,
      reservedFor: null,
      reservedUntil: 0,
      expiresAt: now + lifetime,
      carried: null,
      passenger: rolled === "group" && later.length === 0 ? "regular" : rolled,
      later,
    };
    this.waiting.push(customer);
  }

  laterLegs(firstIndex: number): Leg[] {
    const wanted =
      GROUP.minStops + Math.floor(this.random() * (GROUP.maxStops - GROUP.minStops + 1));
    const legs: Leg[] = [];
    const used = new Set([firstIndex]);
    let from = this.dropoffs[firstIndex]!;
    while (1 + legs.length < wanted) {
      const candidates = this.landmarks.flatMap((destination, destinationIndex) => {
        const dropoff = this.dropoffs[destinationIndex];
        if (!dropoff || used.has(destinationIndex)) return [];
        const gap = distance(from, dropoff);
        const fits = gap >= GROUP.legMinDistance && gap <= GROUP.legMaxDistance;
        return fits ? [{ destination, destinationIndex, distance: gap }] : [];
      });
      if (candidates.length === 0) break;
      const leg = this.pick(candidates);
      legs.push(leg);
      used.add(leg.destinationIndex);
      from = this.dropoffs[leg.destinationIndex]!;
    }
    return legs;
  }

  private pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)]!;
  }
}
