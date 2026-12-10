import {
  BOT_ROAD_KINDS,
  CAB_PERKS,
  CAR_IDS,
  CARS,
  CHAOS_ORB_CONFIG,
  CUSTOMERS,
  ChaosOrbDirector,
  DRIFT_STOP_SPEED,
  DROPOFF_RADIUS,
  FARE_COMBO,
  IDLE_INPUT,
  INTEREST_RADIUS,
  ITEMS,
  LICENCE_GRADES,
  PASSENGERS,
  PICKUP_RADIUS,
  SIREN_PLOW_FLING_SPEED,
  SPEED_BONUS,
  SPLASH_PENALTY_SECONDS,
  TIPS,
  TRAFFIC_MAX_CARS,
  VERTICAL_CLEARANCE,
  addEffect,
  advanceAlongPath,
  applyEffects,
  applyVaultImpulse,
  baseFare,
  carContact,
  createCarState,
  dropoffPoints,
  encodePersona,
  forwardSpeedOf,
  hasEffect,
  isBlockade,
  nameFromSeed,
  pickFareDestination,
  randomPersona,
  resolveCarPair,
  RoadNetwork,
  speedOf,
  stepCar,
  tickEffects,
  Traffic,
  trafficCuts,
  wrapAngle,
  type ActiveEffect,
  type CarId,
  type CarSpec,
  type CarState,
  type ChaosOrbKind,
  type ChaosOrbSnapshot,
  type ChaosOrbStepOutcome,
  type CityData,
  type CityEvent,
  type CityId,
  type CollisionWorld,
  type CustomerView,
  type DriveInput,
  type EscortSource,
  type FareRating,
  type ItemId,
  type LicenceGrade,
  type ParcelView,
  type PassengerKind,
  type QuickChatId,
  type RoadGraph,
  type SelfState,
  type Vec2,
} from "@taxiworld/shared";
import type { TrafficPose } from "../render/trafficPoses.ts";

export type SoloMode = "rookie" | "solo";
export type SoloPrompt = "pickup" | "nitro" | "dropoff" | null;

export const ROOKIE_SHIFT_SECONDS = 45;
export const SOLO_SHIFT_SECONDS = 90;
export const SOLO_OVERTIME_SECONDS = 5;
export const SOLO_BOT_COUNT = 6;
const SOLO_CUSTOMER_TARGET = 7;
const SOLO_PARCEL_TARGET = 2;
const PARCEL_PICKUP_RADIUS = 4.5;
const PARCEL_RESPAWN_SECONDS = 14;
const DRIFT_TIP_SECONDS = TIPS.drift.minSeconds;
const DRIFT_TIP_COOLDOWN = 1.2;
const ROUTE_CRUISE_SPEED = 12.5;
const ROUTE_OVERHEAD_SECONDS = 7.5;
const SOLO_PARCEL_ITEMS: readonly ItemId[] = [
  "overdrive",
  "juggernaut",
  "freezeClock",
  "vault",
  "escort",
  "hover",
  "parachute",
  "goldenHail",
  "midas",
  "tubeWarp",
  "phantomFleet",
  "driftStorm",
];
const SOLO_PASSENGER_POOL: readonly PassengerKind[] = ["regular", "impatient", "vip", "thrill"];
const BOT_WAYPOINT_REACH = 12;
const BOT_STUCK_SECONDS = 2.5;
const BOT_STUCK_MIN_STEP = 1.5;
const SOLO_BOT_EMOTE_COOLDOWN = 5.5;
const SOLO_BOT_EMOTE_RADIUS = 55;
const SOLO_BOT_EMOTES: readonly QuickChatId[] = ["wave", "gg", "laugh", "tea"];

export interface SoloResult {
  mode: SoloMode;
  money: number;
  fares: number;
  grade: LicenceGrade;
  goldenFareDone: boolean;
  coins: 0;
}

export type SoloEvent =
  | {
      kind: "pickup";
      customerId: number;
      passenger: PassengerKind;
      destination: string;
      golden: boolean;
    }
  | {
      kind: "dropoff";
      fareMoney: number;
      tips: number;
      bonus: number;
      rating: FareRating;
      golden: boolean;
    }
  | { kind: "fareFailed" }
  | { kind: "tip"; reason: "drift" | "air" | "smash"; amount: number; combo: number }
  | { kind: "parcel"; item: ItemId }
  | { kind: "itemUsed"; item: ItemId }
  | { kind: "driftBoost"; tier: 1 | 2 }
  | { kind: "splash" }
  | { kind: "chaosOrbSpawned"; orb: ChaosOrbKind; landmark: number }
  | {
      kind: "chaosOrbClaimed";
      net: number;
      orb: ChaosOrbKind;
      landmark: number;
      bounty: number;
      windup: number;
      claimerName: string;
    }
  | { kind: "chaosOrbStarted"; orb: ChaosOrbKind; claimerNet: number; duration: number }
  | { kind: "quakeTremor" }
  | { kind: "emote"; net: number; emote: QuickChatId }
  | { kind: "shiftOver"; result: SoloResult };

export interface SoloBotState {
  net: number;
  car: CarId;
  name: string;
  persona: string;
  state: CarState;
  effects: ActiveEffect[];
  targetingOrb?: Vec2;
  route: Vec2[];
  routeIndex: number;
  targetSpeed: number;
  stuckAt: Vec2;
  stuckTimer: number;
  nextEmoteAt: number;
  lastEmoteAt: number;
}

export interface SoloFare {
  customerId: number;
  passenger: PassengerKind;
  destinationIndex: number;
  destinationName: string;
  destination: Vec2;
  distance: number;
  timeLimit: number;
  timeLeft: number;
  tips: number;
  golden: boolean;
}

interface SoloCustomer {
  id: number;
  x: number;
  y: number;
  destinationIndex: number;
  passenger: PassengerKind;
  golden: boolean;
}

interface SoloParcel {
  id: number;
  x: number;
  y: number;
  item: ItemId;
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function gradeForMoney(money: number): LicenceGrade {
  return LICENCE_GRADES.find((entry) => money >= entry.minMoney)?.grade ?? "E";
}

function roadPathDistance(graph: RoadGraph, from: Vec2, to: Vec2): number | null {
  const path = graph.path(from, to);
  if (!path) return null;
  let length = Math.hypot(path[0]![0] - from[0], path[0]![1] - from[1]);
  for (let i = 1; i < path.length; i++) {
    length += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  }
  length += Math.hypot(to[0] - path.at(-1)![0], to[1] - path.at(-1)![1]);
  return length;
}

function isDriveableClear(
  city: CityData,
  world: CollisionWorld,
  x: number,
  y: number,
  radius: number,
): boolean {
  const margin = radius + 2;
  if (
    x < city.bounds.minX + margin ||
    x > city.bounds.maxX - margin ||
    y < city.bounds.minY + margin ||
    y > city.bounds.maxY - margin
  ) {
    return false;
  }
  return !world.insideBuilding(x, y) && !world.isInWater(x, y) && !world.isBlocked(x, y, radius);
}

function headingsForSpawn(city: CityData, graph: RoadGraph, [sx, sy]: Vec2): number[] {
  const snap = graph.snap(sx, sy);
  if (snap) {
    const a = graph.nodes[snap.from]!;
    const b = graph.nodes[snap.to]!;
    if (a[0] !== b[0] || a[1] !== b[1]) {
      const h = Math.atan2(b[1] - a[1], b[0] - a[0]);
      return [h, wrapAngle(h + Math.PI)];
    }
  }
  for (const road of city.roads) {
    if (!BOT_ROAD_KINDS.has(road.kind) || road.points.length < 2) continue;
    const a = road.points[0]!;
    const b = road.points[1]!;
    const h = Math.atan2(b[1] - a[1], b[0] - a[0]);
    return [h, wrapAngle(h + Math.PI)];
  }
  return [0, Math.PI];
}

function pickDestinationIndex(
  graph: RoadGraph,
  dropoffs: readonly Vec2[],
  origin: Vec2,
  minDist: number,
  maxDist: number,
): number {
  if (dropoffs.length === 0) return 0;
  let bestIdeal = -1;
  let bestIdealGap = Infinity;
  let bestReachable = -1;
  let bestReachableGap = Infinity;
  for (let i = 0; i < dropoffs.length; i++) {
    const target = dropoffs[i]!;
    const route = roadPathDistance(graph, origin, target);
    const dist = route ?? Math.hypot(target[0] - origin[0], target[1] - origin[1]) * 1.35;
    if (dist >= minDist && dist <= maxDist) {
      const mid = (minDist + maxDist) / 2;
      const diff = Math.abs(dist - mid);
      if (diff < bestIdealGap) {
        bestIdealGap = diff;
        bestIdeal = i;
      }
    }
    if (dist >= Math.min(80, minDist)) {
      const diff = Math.abs(dist - minDist);
      if (diff < bestReachableGap) {
        bestReachableGap = diff;
        bestReachable = i;
      }
    }
  }
  if (bestIdeal >= 0) return bestIdeal;
  if (bestReachable >= 0) return bestReachable;
  return 0;
}

export function findRookieStart(
  city: CityData,
  world: CollisionWorld,
  graph: RoadGraph,
  dropoffs: readonly Vec2[],
  carRadius: number,
): { spawn: Vec2; heading: number; customerPos: Vec2; destinationIndex: number } {
  const candidates: Vec2[] = [
    ...city.spawnPoints,
    ...graph.nodes.filter((_, i) => i % Math.max(1, Math.floor(graph.nodes.length / 20)) === 0),
  ];
  for (const spawn of candidates) {
    if (!isDriveableClear(city, world, spawn[0], spawn[1], carRadius)) continue;
    for (const heading of headingsForSpawn(city, graph, spawn)) {
      const cos = Math.cos(heading);
      const sin = Math.sin(heading);
      let clearAhead = true;
      for (const step of [6, 14, 22, 30, 36]) {
        if (
          !isDriveableClear(city, world, spawn[0] + cos * step, spawn[1] + sin * step, carRadius)
        ) {
          clearAhead = false;
          break;
        }
      }
      if (!clearAhead) continue;
      const customerPos: Vec2 = [spawn[0] + cos * 36, spawn[1] + sin * 36];
      const destinationIndex = pickDestinationIndex(graph, dropoffs, customerPos, 150, 310);
      return { spawn, heading, customerPos, destinationIndex };
    }
  }
  const fallbackSpawn: Vec2 = city.spawnPoints[0] ?? graph.nodes[0] ?? [0, 0];
  const heading = headingsForSpawn(city, graph, fallbackSpawn)[0] ?? 0;
  const fallbackCustomer: Vec2 = [
    fallbackSpawn[0] + Math.cos(heading) * 35,
    fallbackSpawn[1] + Math.sin(heading) * 35,
  ];
  return {
    spawn: fallbackSpawn,
    heading,
    customerPos: isDriveableClear(city, world, fallbackCustomer[0], fallbackCustomer[1], 1)
      ? fallbackCustomer
      : fallbackSpawn,
    destinationIndex: pickDestinationIndex(graph, dropoffs, fallbackSpawn, 140, 320),
  };
}

export class SoloSession {
  readonly car: CarState;
  readonly spec: CarSpec;
  readonly mode: SoloMode;
  readonly dropoffs: Vec2[];
  readonly bots: SoloBotState[] = [];
  readonly traffic: Traffic;
  readonly effects: ActiveEffect[] = [];

  time = 0;
  timeLeft: number;
  overtimeLeft = SOLO_OVERTIME_SECONDS;
  money = 0;
  fares = 0;
  readonly coins = 0 as const;
  item: ItemId | null = null;
  fare: SoloFare | null = null;
  goldenFareDone = false;
  finished = false;

  private usedNitroOnGolden = false;
  private vaultAirborne = false;
  private combo = 1;
  private driftAccum = 0;
  private driftTipCooldown = 0;
  private lastDriftArcAt = -Infinity;
  private nextCustomerId = 1;
  private nextParcelId = 1;
  private customers: SoloCustomer[] = [];
  private parcels: SoloParcel[] = [];
  private parcelRespawnTimer = 0;
  private parcelIndex = 0;
  private readonly pickupRadius: number;
  private readonly chaosOrb: ChaosOrbDirector;
  private nextQuakeTremorAt = Infinity;
  private readonly queuedEvents: SoloEvent[] = [];

  constructor(
    private readonly city: CityData,
    private readonly world: CollisionWorld,
    private readonly graph: RoadGraph,
    spec: CarSpec,
    mode: SoloMode,
    private readonly random: () => number = Math.random,
    events: readonly CityEvent[] = [],
  ) {
    this.spec = spec;
    this.mode = mode;
    this.timeLeft = mode === "rookie" ? ROOKIE_SHIFT_SECONDS : SOLO_SHIFT_SECONDS;
    this.pickupRadius =
      PICKUP_RADIUS * (spec.perk?.id === "silentSneak" ? CAB_PERKS.silentSneakPickupFactor : 1);

    const rawDropoffs = dropoffPoints(city, world, graph);
    this.dropoffs = rawDropoffs.map(
      (point, i) => point ?? city.landmarks[i]?.position ?? ([0, 0] as Vec2),
    );

    const start = findRookieStart(city, world, graph, this.dropoffs, spec.radius);
    this.car = createCarState(start.spawn, start.heading, world);
    this.car.nitro = 1;

    const network = new RoadNetwork(
      city.roads,
      [...city.props.filter(isBlockade), ...trafficCuts(events)],
      events,
      city.bounds,
    );
    const avoid =
      mode === "rookie"
        ? [
            { x: start.spawn[0], y: start.spawn[1] },
            { x: start.customerPos[0], y: start.customerPos[1] },
          ]
        : [{ x: start.spawn[0], y: start.spawn[1] }];
    this.traffic = new Traffic(network, TRAFFIC_MAX_CARS, this.random, this.world, avoid);

    if (mode === "rookie") {
      this.customers.push({
        id: this.nextCustomerId++,
        x: start.customerPos[0],
        y: start.customerPos[1],
        destinationIndex: start.destinationIndex,
        passenger: "regular",
        golden: true,
      });
    }
    this.fillCustomers();
    this.spawnInitialParcels(start.spawn, this.dropoffs[start.destinationIndex]);
    this.spawnBots(start.spawn);
    this.chaosOrb = new ChaosOrbDirector(
      { id: city.id as CityId, data: city, dropoffs: this.dropoffs },
      this.random,
      { botsCanClaim: true, enabled: mode === "solo" },
    );
  }

  activeChaosOrb(): ChaosOrbSnapshot | null {
    return this.chaosOrb.view(this.time);
  }

  devSpawnOrb(kind: ChaosOrbKind): boolean {
    this.resetChaosWorld();
    const res = this.chaosOrb.forceSpawn(kind, this.time, [this.car.x, this.car.y]);
    if (!res) return false;
    this.queuedEvents.push({ kind: "chaosOrbSpawned", orb: res.orb, landmark: res.landmark });
    return true;
  }

  devTriggerOrb(kind: ChaosOrbKind): boolean {
    this.resetChaosWorld();
    const claim = this.chaosOrb.forceClaim(
      kind,
      { net: 0, name: "You", x: this.car.x, y: this.car.y },
      this.time,
    );
    if (!claim) return false;
    this.money = roundCents(this.money + claim.bounty);
    this.car.nitro = 1;
    this.queuedEvents.push({
      kind: "chaosOrbClaimed",
      net: 0,
      orb: claim.orb,
      landmark: claim.landmark,
      bounty: claim.bounty,
      windup: claim.windup,
      claimerName: "You",
    });
    return true;
  }

  clearChaosOrb(): void {
    this.chaosOrb.clear(this.time);
    this.resetChaosWorld();
  }

  private resetChaosWorld(): void {
    this.traffic.setDensityScale(1);
    this.traffic.setSpeedScale(1);
    this.nextQuakeTremorAt = Infinity;
  }

  fillTrafficPoses(
    into: Map<number, TrafficPose>,
    knocked: Set<number>,
    radius = INTEREST_RADIUS,
  ): void {
    into.clear();
    knocked.clear();
    const radiusSq = radius * radius;
    for (const car of this.traffic.cars) {
      const dx = car.state.x - this.car.x;
      const dy = car.state.y - this.car.y;
      if (dx * dx + dy * dy > radiusSq) continue;
      into.set(car.id, {
        x: car.state.x,
        y: car.state.y,
        z: car.knock?.lift ?? 0,
        heading: car.state.heading,
        deck: this.traffic.isOnBridge(car),
      });
      if (car.knock !== null) knocked.add(car.id);
    }
  }

  get currentPrompt(): SoloPrompt {
    if (this.mode !== "rookie" || this.goldenFareDone || this.finished) return null;
    if (!this.fare) return "pickup";
    const dist = Math.hypot(
      this.fare.destination[0] - this.car.x,
      this.fare.destination[1] - this.car.y,
    );
    if (dist <= 65) return "dropoff";
    if (!this.usedNitroOnGolden) return "nitro";
    return null;
  }

  private inPickupCutoff(): boolean {
    return this.timeLeft <= CUSTOMERS.pickupCutoffSeconds;
  }

  customerViews(): CustomerView[] {
    if (this.inPickupCutoff()) return [];
    return this.customers.map((customer) => ({
      id: customer.id,
      x: customer.x,
      y: customer.y,
      destination: customer.destinationIndex,
      passenger: customer.passenger,
      stops: 1,
    }));
  }

  parcelViews(): ParcelView[] {
    return this.parcels.map((parcel) => ({
      id: parcel.id,
      x: parcel.x,
      y: parcel.y,
      item: parcel.item,
    }));
  }

  selfState(): SelfState {
    return {
      net: 0,
      timeLeft: this.timeLeft,
      money: this.money,
      wallet: 0,
      mission: null,
      fares: this.fares,
      poaches: 0,
      onShift: !this.finished,
      fare: this.fare
        ? {
            customerId: this.fare.customerId,
            destination: this.fare.destinationIndex,
            timeLeft: this.fare.timeLeft,
            timeLimit: this.fare.timeLimit,
            tips: this.fare.tips,
            passenger: this.fare.passenger,
            bonus: 0,
            stopsLeft: 1,
          }
        : null,
      item: this.item,
      effects: this.effects,
      streak: this.fares,
      tier: "plain",
      rank: 1,
      ranked: 1,
      lastInputSeq: 0,
      nitro: this.car.nitro,
      boosting: this.car.boosting,
    };
  }

  driftStep(input: DriveInput, dt: number): void {
    if (!this.finished) return;
    const { spec, input: effectiveInput } = applyEffects(this.spec, input, this.effects);
    stepCar(this.car, effectiveInput, spec, this.world, dt);
    this.stepTraffic(dt);
  }

  step(input: DriveInput, useItem: boolean, dt: number): SoloEvent[] {
    if (this.finished) return [];
    const events: SoloEvent[] = this.queuedEvents.splice(0);
    this.time += dt;
    const chaosOutcome = this.chaosOrb.step(this.time);
    if (chaosOutcome) this.onChaosOrbTransition(chaosOutcome, events);
    this.stepEarthquake(events);

    if (useItem && this.item !== null) {
      const activated = this.item;
      if (this.activateItem(activated, events)) {
        this.item = null;
        events.push({ kind: "itemUsed", item: activated });
      }
    }

    const activeEffects = tickEffects(this.effects, dt);
    this.effects.length = 0;
    this.effects.push(...activeEffects);

    const { spec: effectiveSpec, input: effectiveInput } = applyEffects(
      this.spec,
      input,
      this.effects,
    );
    const result = stepCar(this.car, effectiveInput, effectiveSpec, this.world, dt);

    if (hasEffect(this.effects, "phantomFleet")) {
      const cos = Math.cos(this.car.heading);
      const sin = Math.sin(this.car.heading);
      const wing = new Array<number>();
      for (const side of [-1, 1]) {
        const wx =
          this.car.x - cos * ITEMS.phantomFleet.wingBack - sin * ITEMS.phantomFleet.wingSide * side;
        const wy =
          this.car.y - sin * ITEMS.phantomFleet.wingBack + cos * ITEMS.phantomFleet.wingSide * side;
        wing.length = 0;
        this.world.smashAt(wx, wy, 0, this.spec.radius, wing);
        for (const prop of wing) {
          if (!result.smashed.includes(prop)) result.smashed.push(prop);
        }
      }
    }
    if (
      hasEffect(this.effects, "driftStorm") &&
      this.car.drifting &&
      this.time - this.lastDriftArcAt >= ITEMS.driftStorm.arcCooldownSeconds
    ) {
      const targetBot = this.bots.find(
        (bot) =>
          Math.hypot(bot.state.x - this.car.x, bot.state.y - this.car.y) <=
          ITEMS.driftStorm.arcRange,
      );
      if (targetBot) {
        this.lastDriftArcAt = this.time;
        this.car.nitro = Math.min(1, this.car.nitro + 0.15);
        if (this.fare)
          this.awardTip("smash", roundCents(ITEMS.driftStorm.arcTip * this.combo), events);
      }
    }

    if (hasEffect(this.effects, "pinball") && result.hitWall) {
      this.car.nitro = Math.min(1, this.car.nitro + ITEMS.pinball.nitroRefill);
    }
    if (this.vaultAirborne && result.landed) {
      this.vaultSlam(events);
    }

    if (this.car.boosting && this.fare?.golden) this.usedNitroOnGolden = true;
    if (result.driftBoost === 1 || result.driftBoost === 2) {
      events.push({ kind: "driftBoost", tier: result.driftBoost });
    }
    if (result.splashed) {
      this.car.vx *= 0.45;
      this.car.vy *= 0.45;
      if (this.fare) this.fare.timeLeft = Math.max(0, this.fare.timeLeft - SPLASH_PENALTY_SECONDS);
      events.push({ kind: "splash" });
    }

    this.stepBots(dt, events);
    this.stepTraffic(dt);
    this.resolveCollisions(effectiveSpec, dt, events);
    this.collectParcels(events, dt);
    this.collectChaosOrbs(events);
    this.updateStyleTips(result, dt, events);
    this.updateFareLifecycle(dt, events);
    this.updateClock(dt, events);

    return events;
  }

  private updateStyleTips(
    result: ReturnType<typeof stepCar>,
    dt: number,
    events: SoloEvent[],
  ): void {
    this.driftTipCooldown = Math.max(0, this.driftTipCooldown - dt);
    if (!this.fare) {
      this.driftAccum = 0;
      return;
    }
    if (result.smashed.length > 0) {
      const bonus = hasEffect(this.effects, "midas")
        ? ITEMS.midas.goldTip * result.smashed.length
        : 0;
      const amount = roundCents(TIPS.smash.amount * result.smashed.length * this.combo + bonus);
      this.awardTip("smash", amount, events);
    }
    if (result.landed && result.airTime >= TIPS.air.minAirSeconds) {
      const amount = roundCents(TIPS.air.amount * this.combo);
      this.awardTip("air", amount, events);
    }
    if (this.car.drifting && !this.car.airborne && forwardSpeedOf(this.car) >= 8) {
      this.driftAccum += dt;
      if (this.driftAccum >= DRIFT_TIP_SECONDS && this.driftTipCooldown <= 0) {
        this.driftAccum = 0;
        this.driftTipCooldown = DRIFT_TIP_COOLDOWN;
        const amount = roundCents(TIPS.drift.amount * this.combo);
        this.awardTip("drift", amount, events);
      }
    } else {
      this.driftAccum = 0;
    }
  }

  private awardTip(reason: "drift" | "air" | "smash", amount: number, events: SoloEvent[]): void {
    if (!this.fare) return;
    this.fare.tips = roundCents(this.fare.tips + amount);
    this.combo = Math.min(FARE_COMBO.maxMultiplier, roundCents(this.combo + FARE_COMBO.step));
    events.push({ kind: "tip", reason, amount, combo: this.combo });
  }

  private activateItem(item: ItemId, events: SoloEvent[]): boolean {
    if (item === "vault") {
      applyVaultImpulse(this.car, this.spec);
      this.vaultAirborne = true;
      return true;
    }
    if (item === "parachute") {
      if (this.fare) {
        const dist = Math.hypot(
          this.fare.destination[0] - this.car.x,
          this.fare.destination[1] - this.car.y,
        );
        if (dist > ITEMS.parachute.dropoffRange) return false;
        this.fare.tips = roundCents(this.fare.tips + ITEMS.parachute.styleBonus);
        this.completeDropoff(events);
        this.car.nitro = Math.min(1, this.car.nitro + ITEMS.parachute.nitroRefill);
        return true;
      }
      if (this.inPickupCutoff()) return false;
      const inRange = this.customers
        .filter(
          (c) => Math.hypot(c.x - this.car.x, c.y - this.car.y) <= ITEMS.parachute.pickupRange,
        )
        .sort((a, b) => {
          const rankA = a.passenger === "vip" ? 0 : a.golden ? 1 : 2;
          const rankB = b.passenger === "vip" ? 0 : b.golden ? 1 : 2;
          if (rankA !== rankB) return rankA - rankB;
          return (
            Math.hypot(a.x - this.car.x, a.y - this.car.y) -
            Math.hypot(b.x - this.car.x, b.y - this.car.y)
          );
        });
      const picked = inRange[0];
      if (!picked) return false;
      this.boardCustomer(picked, events);
      this.car.nitro = Math.min(1, this.car.nitro + ITEMS.parachute.pickupNitroRefill);
      return true;
    }
    if (item === "goldenHail") {
      if (this.fare) {
        this.fare.golden = true;
        this.fare.tips = roundCents(this.fare.tips + 5);
        return true;
      }
      if (this.inPickupCutoff()) return false;
      const sx = this.car.x + Math.cos(this.car.heading) * ITEMS.goldenHail.spawnAhead;
      const sy = this.car.y + Math.sin(this.car.heading) * ITEMS.goldenHail.spawnAhead;
      const point: Vec2 = isDriveableClear(this.city, this.world, sx, sy, 2)
        ? [sx, sy]
        : [this.car.x, this.car.y];
      this.customers.push({
        id: this.nextCustomerId++,
        x: point[0],
        y: point[1],
        destinationIndex: pickDestinationIndex(this.graph, this.dropoffs, point, 140, 340),
        passenger: "vip",
        golden: true,
      });
      return true;
    }
    if (item === "tubeWarp") {
      const target =
        this.fare?.destination ??
        (this.customers[0] ? ([this.customers[0].x, this.customers[0].y] as Vec2) : undefined) ??
        ([
          this.car.x + Math.cos(this.car.heading) * ITEMS.tubeWarp.distance,
          this.car.y + Math.sin(this.car.heading) * ITEMS.tubeWarp.distance,
        ] as Vec2);
      const path = this.graph.path([this.car.x, this.car.y], target);
      const dest = path
        ? advanceAlongPath(
            path,
            ITEMS.tubeWarp.distance,
            this.fare ? ITEMS.tubeWarp.minRemaining : 0,
          )
        : null;
      if (!dest || dest.distance < 1) return false;
      const prevNitro = this.car.nitro;
      Object.assign(this.car, createCarState(dest.point, dest.heading, this.world));
      const speed = this.spec.maxSpeed * ITEMS.tubeWarp.exitSpeedFactor;
      this.car.vx = Math.cos(dest.heading) * speed;
      this.car.vy = Math.sin(dest.heading) * speed;
      this.car.nitro = Math.min(1, prevNitro + ITEMS.tubeWarp.nitroRefill);
      this.world.smashAt(dest.point[0], dest.point[1], 0, this.spec.radius * 1.5, []);
      return true;
    }
    const specItem = ITEMS[item];
    if ("seconds" in specItem) {
      addEffect(this.effects, item as ActiveEffect["kind"], specItem.seconds);
    }
    return true;
  }

  private boardCustomer(picked: SoloCustomer, events: SoloEvent[]): void {
    this.customers = this.customers.filter((c) => c.id !== picked.id);
    let destinationIndex = picked.destinationIndex;
    let destination = this.dropoffs[destinationIndex] ?? ([picked.x, picked.y] as Vec2);
    let distance =
      roadPathDistance(this.graph, [picked.x, picked.y], destination) ??
      Math.hypot(destination[0] - picked.x, destination[1] - picked.y) * 1.35;
    if (!(picked.golden && this.mode === "rookie")) {
      const choice = pickFareDestination({
        position: [picked.x, picked.y],
        heading: this.car.heading,
        landmarks: this.city.landmarks,
        dropoffs: this.dropoffs,
        graph: this.graph,
        preferredIndex: destinationIndex,
        timeLeft: this.timeLeft,
        random: this.random,
      });
      if (choice) {
        destinationIndex = choice.index;
        destination = this.dropoffs[destinationIndex] ?? destination;
        distance = choice.routeLength;
      }
    }
    const baseTime = distance / ROUTE_CRUISE_SPEED + ROUTE_OVERHEAD_SECONDS;
    const timeLimit = picked.golden
      ? Math.max(30, baseTime * 1.5)
      : Math.max(20, baseTime * PASSENGERS[picked.passenger].timeFactor);
    const destinationName = this.city.landmarks[destinationIndex]?.name ?? "London";
    this.fare = {
      customerId: picked.id,
      passenger: picked.passenger,
      destinationIndex,
      destinationName,
      destination,
      distance,
      timeLimit,
      timeLeft: timeLimit,
      tips: 0,
      golden: picked.golden,
    };
    this.combo = 1;
    this.fillCustomers();
    events.push({
      kind: "pickup",
      customerId: picked.id,
      passenger: picked.passenger,
      destination: destinationName,
      golden: picked.golden,
    });
  }

  private completeDropoff(events: SoloEvent[]): void {
    const fare = this.fare!;
    const ratio = fare.timeLimit > 0 ? fare.timeLeft / fare.timeLimit : 0;
    const rating: FareRating = ratio > 0.5 ? "speedy" : ratio > 0.2 ? "normal" : "slow";
    const runningOrb = this.chaosOrb.runningEffect();
    const orbFareFactor =
      runningOrb?.kind === "soapStorm" && runningOrb.claimerNet === 0
        ? CHAOS_ORB_CONFIG.soapStormFareMultiplier
        : 1;
    const fareMoney = roundCents(
      baseFare(fare.distance) *
        PASSENGERS[fare.passenger].fareFactor *
        (1 + SPEED_BONUS[rating]) *
        orbFareFactor,
    );
    const tips = fare.tips;
    this.money = roundCents(this.money + fareMoney + tips);
    this.fares += 1;
    if (rating === "speedy") this.car.nitro = Math.min(1, this.car.nitro + 0.35);
    if (fare.golden) this.goldenFareDone = true;
    this.fare = null;
    this.combo = 1;
    events.push({
      kind: "dropoff",
      fareMoney,
      tips,
      bonus: 0,
      rating,
      golden: fare.golden,
    });
  }

  private updateFareLifecycle(dt: number, events: SoloEvent[]): void {
    if (!this.fare) {
      if (this.inPickupCutoff()) return;
      if (speedOf(this.car) <= DRIFT_STOP_SPEED) {
        const picked = this.customers.find(
          (customer) =>
            Math.hypot(customer.x - this.car.x, customer.y - this.car.y) <= this.pickupRadius,
        );
        if (picked) this.boardCustomer(picked, events);
      }
      return;
    }

    this.fare.timeLeft = Math.max(0, this.fare.timeLeft - dt);
    if (this.fare.timeLeft <= 0) {
      const wasGolden = this.fare.golden;
      this.fare = null;
      this.combo = 1;
      if (wasGolden) this.goldenFareDone = true;
      events.push({ kind: "fareFailed" });
      return;
    }

    const dist = Math.hypot(
      this.fare.destination[0] - this.car.x,
      this.fare.destination[1] - this.car.y,
    );
    if (dist <= DROPOFF_RADIUS && speedOf(this.car) <= DRIFT_STOP_SPEED) {
      this.completeDropoff(events);
    }
  }

  private updateClock(dt: number, events: SoloEvent[]): void {
    const frozen = hasEffect(this.effects, "freezeClock");
    if (!frozen && this.timeLeft > 0) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
    }
    if (this.timeLeft <= 0) {
      if (this.fare && this.overtimeLeft > 0) {
        this.overtimeLeft = Math.max(0, this.overtimeLeft - dt);
      }
      if (!this.fare || this.overtimeLeft <= 0) {
        this.finished = true;
        events.push({
          kind: "shiftOver",
          result: {
            mode: this.mode,
            money: this.money,
            fares: this.fares,
            grade: gradeForMoney(this.money),
            goldenFareDone: this.goldenFareDone,
            coins: 0,
          },
        });
      }
    }
  }

  private collectParcels(events: SoloEvent[], dt: number): void {
    if (this.item === null) {
      const pickupRadius = hasEffect(this.effects, "magnet")
        ? ITEMS.magnet.coinRadius
        : PARCEL_PICKUP_RADIUS;
      const hit = this.parcels.find(
        (parcel) => Math.hypot(parcel.x - this.car.x, parcel.y - this.car.y) <= pickupRadius,
      );
      if (hit) {
        this.parcels = this.parcels.filter((p) => p.id !== hit.id);
        this.item = hit.item;
        this.parcelRespawnTimer = PARCEL_RESPAWN_SECONDS;
        events.push({ kind: "parcel", item: hit.item });
      }
    }
    if (this.parcels.length < SOLO_PARCEL_TARGET) {
      this.parcelRespawnTimer -= dt;
      if (this.parcelRespawnTimer <= 0) {
        this.parcelRespawnTimer = PARCEL_RESPAWN_SECONDS;
        const point = this.randomRoadPoint([this.car.x, this.car.y], 55);
        if (point) {
          this.parcels.push({
            id: this.nextParcelId++,
            x: point[0],
            y: point[1],
            item: SOLO_PARCEL_ITEMS[this.parcelIndex++ % SOLO_PARCEL_ITEMS.length]!,
          });
        }
      }
    }
  }

  private collectChaosOrbs(events: SoloEvent[]): void {
    const playerClaim = this.chaosOrb.tryClaim(
      {
        net: 0,
        bot: false,
        onShift: !this.finished,
        parked: false,
        x: this.car.x,
        y: this.car.y,
        name: "You",
      },
      this.time,
    );
    if (playerClaim) {
      this.money = roundCents(this.money + playerClaim.bounty);
      this.car.nitro = 1;
      events.push({
        kind: "chaosOrbClaimed",
        net: 0,
        orb: playerClaim.orb,
        landmark: playerClaim.landmark,
        bounty: playerClaim.bounty,
        windup: playerClaim.windup,
        claimerName: "You",
      });
      return;
    }
    for (const bot of this.bots) {
      const botClaim = this.chaosOrb.tryClaim(
        {
          net: bot.net,
          bot: true,
          onShift: true,
          parked: false,
          x: bot.state.x,
          y: bot.state.y,
          name: bot.name,
        },
        this.time,
      );
      if (!botClaim) continue;
      bot.state.nitro = 1;
      bot.lastEmoteAt = this.time;
      events.push({ kind: "emote", net: bot.net, emote: "crown" });
      events.push({
        kind: "chaosOrbClaimed",
        net: bot.net,
        orb: botClaim.orb,
        landmark: botClaim.landmark,
        bounty: botClaim.bounty,
        windup: botClaim.windup,
        claimerName: bot.name,
      });
      return;
    }
  }

  private stepEarthquake(events: SoloEvent[]): void {
    const running = this.chaosOrb.runningEffect();
    if (running?.kind !== "earthquake" || this.time + 1e-6 < this.nextQuakeTremorAt) return;
    this.nextQuakeTremorAt = this.time + CHAOS_ORB_CONFIG.earthquakeTremorIntervalSeconds;
    this.traffic.pulseTremor(
      [{ x: this.car.x, y: this.car.y }],
      CHAOS_ORB_CONFIG.earthquakeTrafficRadius,
      CHAOS_ORB_CONFIG.earthquakeTrafficHopSpeed,
      CHAOS_ORB_CONFIG.earthquakeTrafficJolt,
    );
    const applyCabTremor = (net: number, car: CarState, spec: CarSpec): void => {
      if (net === running.claimerNet) {
        car.nitro = Math.min(1, car.nitro + CHAOS_ORB_CONFIG.earthquakeClaimerNitro);
        car.vx += Math.cos(car.heading) * CHAOS_ORB_CONFIG.earthquakeClaimerBoost;
        car.vy += Math.sin(car.heading) * CHAOS_ORB_CONFIG.earthquakeClaimerBoost;
        const speed = Math.hypot(car.vx, car.vy);
        const cap = spec.maxSpeed * 1.45;
        if (speed > cap) {
          car.vx *= cap / speed;
          car.vy *= cap / speed;
        }
      } else if (!car.airborne) {
        car.vz = CHAOS_ORB_CONFIG.earthquakeHopVz;
        car.airborne = true;
        const side = this.random() < 0.5 ? 1 : -1;
        car.vx += -Math.sin(car.heading) * side * CHAOS_ORB_CONFIG.earthquakeLateralJolt;
        car.vy += Math.cos(car.heading) * side * CHAOS_ORB_CONFIG.earthquakeLateralJolt;
      }
    };
    applyCabTremor(0, this.car, this.spec);
    for (const bot of this.bots) applyCabTremor(bot.net, bot.state, CARS[bot.car]);
    events.push({ kind: "quakeTremor" });
  }

  private onChaosOrbTransition(outcome: ChaosOrbStepOutcome, events: SoloEvent[]): void {
    if (outcome.kind === "spawned") {
      events.push({ kind: "chaosOrbSpawned", orb: outcome.orb, landmark: outcome.landmark });
      return;
    }
    if (outcome.kind === "ended") {
      if (outcome.orb === "rushHour") this.traffic.setDensityScale(1);
      if (outcome.orb === "runawayTraffic") this.traffic.setSpeedScale(1);
      if (outcome.orb === "earthquake") this.nextQuakeTremorAt = Infinity;
      return;
    }

    events.push({
      kind: "chaosOrbStarted",
      orb: outcome.orb,
      claimerNet: outcome.claimerNet,
      duration: outcome.duration,
    });
    const claimerBot = this.bots.find((bot) => bot.net === outcome.claimerNet);
    switch (outcome.orb) {
      case "pinballBomb":
        if (outcome.claimerNet === 0) addEffect(this.effects, "juggernaut", outcome.duration);
        else addEffect(this.effects, "pinball", outcome.duration);
        for (const bot of this.bots) {
          addEffect(
            bot.effects,
            bot.net === outcome.claimerNet ? "juggernaut" : "pinball",
            outcome.duration,
          );
        }
        break;
      case "rushHour":
        this.traffic.setDensityScale(
          CHAOS_ORB_CONFIG.rushHourTrafficScale,
          CHAOS_ORB_CONFIG.rushHourMaxExtraCars,
          [{ x: this.car.x, y: this.car.y }],
        );
        if (outcome.claimerNet === 0) addEffect(this.effects, "juggernaut", outcome.duration);
        else if (claimerBot) addEffect(claimerBot.effects, "juggernaut", outcome.duration);
        break;
      case "londonFog":
        break;
      case "kaijuRc":
        if (outcome.claimerNet === 0) addEffect(this.effects, "kaiju", outcome.duration);
        else addEffect(this.effects, "rc", outcome.duration);
        for (const bot of this.bots) {
          addEffect(bot.effects, bot.net === outcome.claimerNet ? "kaiju" : "rc", outcome.duration);
        }
        break;
      case "soapStorm":
        if (outcome.claimerNet !== 0) addEffect(this.effects, "soapy", outcome.duration);
        for (const bot of this.bots) {
          if (bot.net !== outcome.claimerNet) addEffect(bot.effects, "soapy", outcome.duration);
        }
        break;
      case "runawayTraffic":
        this.traffic.setSpeedScale(CHAOS_ORB_CONFIG.runawayTrafficSpeedScale);
        if (outcome.claimerNet === 0) addEffect(this.effects, "sirenPlow", outcome.duration);
        else if (claimerBot) addEffect(claimerBot.effects, "sirenPlow", outcome.duration);
        break;
      case "earthquake":
        this.nextQuakeTremorAt = this.time;
        break;
    }
  }

  private spawnInitialParcels(spawn: Vec2, nearDropoff?: Vec2): void {
    const firstNear = nearDropoff ? this.randomRoadPoint(nearDropoff, 25, 110) : undefined;
    const spots = [firstNear, this.randomRoadPoint(spawn, 60)].filter((p): p is Vec2 => Boolean(p));
    for (const point of spots) {
      if (this.parcels.length >= SOLO_PARCEL_TARGET) break;
      this.parcels.push({
        id: this.nextParcelId++,
        x: point[0],
        y: point[1],
        item: SOLO_PARCEL_ITEMS[this.parcelIndex++ % SOLO_PARCEL_ITEMS.length]!,
      });
    }
  }

  private fillCustomers(): void {
    if (this.inPickupCutoff()) return;
    let attempts = 0;
    while (this.customers.length < SOLO_CUSTOMER_TARGET && attempts < 40) {
      attempts += 1;
      const anchor: Vec2 =
        this.random() < 0.7 && this.car ? [this.car.x, this.car.y] : ([0, 0] as Vec2);
      const point = this.randomRoadPoint(anchor, 25, 220);
      if (!point) continue;
      if (this.customers.some((c) => Math.hypot(c.x - point[0], c.y - point[1]) < 35)) continue;
      const passenger =
        this.mode === "rookie"
          ? this.customers.length % 2 === 0
            ? "regular"
            : "thrill"
          : SOLO_PASSENGER_POOL[Math.floor(this.random() * SOLO_PASSENGER_POOL.length)]!;
      const destinationIndex = pickDestinationIndex(this.graph, this.dropoffs, point, 140, 340);
      this.customers.push({
        id: this.nextCustomerId++,
        x: point[0],
        y: point[1],
        destinationIndex,
        passenger,
        golden: false,
      });
    }
  }

  private spawnBots(playerSpawn: Vec2): void {
    const pool = [...citySpawnCandidates(this.city, this.graph)].filter(
      (pt) => Math.hypot(pt[0] - playerSpawn[0], pt[1] - playerSpawn[1]) >= 65,
    );
    for (let i = 0; i < SOLO_BOT_COUNT; i++) {
      const point =
        pool[i % Math.max(1, pool.length)] ??
        this.randomRoadPoint(playerSpawn, 65) ??
        ([playerSpawn[0] + 80 + i * 15, playerSpawn[1]] as Vec2);
      const car = CAR_IDS[(i + 1) % CAR_IDS.length]!;
      const seed = i + 11;
      const heading = headingsForSpawn(this.city, this.graph, point)[0] ?? 0;
      const state = createCarState(point, heading, this.world);
      const bot: SoloBotState = {
        net: -(i + 1),
        car,
        name: nameFromSeed(seed),
        persona: encodePersona(randomPersona(this.random)),
        state,
        effects: [],
        route: this.pickBotRoute(point),
        routeIndex: 0,
        targetSpeed: 14 + (i % 4) * 2,
        stuckAt: [point[0], point[1]],
        stuckTimer: 0,
        nextEmoteAt: 3 + this.random() * 7,
        lastEmoteAt: -Infinity,
      };
      this.bots.push(bot);
    }
  }

  private pickBotRoute(from: Vec2): Vec2[] {
    if (this.dropoffs.length > 0) {
      const idx = Math.floor(this.random() * this.dropoffs.length);
      const path = this.graph.path(from, this.dropoffs[idx]!);
      if (path && path.length >= 2) return path;
    }
    if (this.graph.nodes.length >= 2) {
      const idx = Math.floor(this.random() * this.graph.nodes.length);
      const path = this.graph.path(from, this.graph.nodes[idx]!);
      if (path && path.length >= 2) return path;
    }
    return [from];
  }

  private stepBots(dt: number, events: SoloEvent[]): void {
    const escorting = hasEffect(this.effects, "escort");
    const fx = Math.cos(this.car.heading);
    const fy = Math.sin(this.car.heading);
    const orbTarget = this.chaosOrb.raceTarget(this.time);
    for (const bot of this.bots) {
      bot.effects = tickEffects(bot.effects, dt);
      if (
        orbTarget &&
        Math.hypot(orbTarget.position[0] - bot.state.x, orbTarget.position[1] - bot.state.y) <=
          CHAOS_ORB_CONFIG.botPullRadius
      ) {
        if (
          !bot.targetingOrb ||
          bot.targetingOrb[0] !== orbTarget.position[0] ||
          bot.targetingOrb[1] !== orbTarget.position[1]
        ) {
          bot.route = this.graph.path([bot.state.x, bot.state.y], orbTarget.position) ?? [
            orbTarget.position,
          ];
          bot.routeIndex = 0;
          bot.targetingOrb = orbTarget.position;
        }
      } else if (bot.targetingOrb) {
        bot.targetingOrb = undefined;
      }
      if (bot.route.length === 0 || bot.routeIndex >= bot.route.length) {
        bot.route = this.pickBotRoute([bot.state.x, bot.state.y]);
        bot.routeIndex = 0;
      }
      const target = bot.route[bot.routeIndex];
      let input: DriveInput = { ...IDLE_INPUT };
      if (target) {
        const dx = target[0] - bot.state.x;
        const dy = target[1] - bot.state.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= BOT_WAYPOINT_REACH) {
          bot.routeIndex += 1;
        }
        const desiredHeading = Math.atan2(dy, dx);
        const diff = wrapAngle(desiredHeading - bot.state.heading);
        const speed = speedOf(bot.state);
        const racingOrb = Boolean(bot.targetingOrb);
        const topSpeed = racingOrb ? CARS[bot.car].maxSpeed : bot.targetSpeed;
        const limit = Math.abs(diff) > 0.65 ? Math.min(topSpeed, 10) : topSpeed;
        input = {
          throttle: speed < limit ? 1 : 0,
          steer: clamp(diff * 2.2, -1, 1),
          handbrake: false,
          nitro: racingOrb && Math.abs(diff) < 0.35,
        };
      }
      const { spec: botSpec, input: botInput } = applyEffects(CARS[bot.car], input, bot.effects);
      stepCar(bot.state, botInput, botSpec, this.world, dt);
      if (escorting) {
        const dx = bot.state.x - this.car.x;
        const dy = bot.state.y - this.car.y;
        const ahead = dx * fx + dy * fy;
        const side = -dx * fy + dy * fx;
        if (
          ahead >= -6 &&
          ahead <= ITEMS.escort.range &&
          Math.abs(side) <= ITEMS.escort.halfWidth
        ) {
          const sign = side >= 0 ? 1 : -1;
          const nudge = ITEMS.escort.sideSpeed * dt * sign;
          bot.state.vx += -fy * nudge;
          bot.state.vy += fx * nudge;
          if (this.time - bot.lastEmoteAt >= SOLO_BOT_EMOTE_COOLDOWN) {
            bot.lastEmoteAt = this.time;
            events.push({ kind: "emote", net: bot.net, emote: "angry" });
          }
        }
      }
      if (this.time >= bot.nextEmoteAt) {
        bot.nextEmoteAt = this.time + 9 + this.random() * 10;
        if (
          this.time - bot.lastEmoteAt >= SOLO_BOT_EMOTE_COOLDOWN &&
          Math.hypot(bot.state.x - this.car.x, bot.state.y - this.car.y) <= SOLO_BOT_EMOTE_RADIUS
        ) {
          bot.lastEmoteAt = this.time;
          events.push({
            kind: "emote",
            net: bot.net,
            emote: bot.targetingOrb
              ? "fire"
              : SOLO_BOT_EMOTES[Math.floor(this.random() * SOLO_BOT_EMOTES.length)]!,
          });
        }
      }
      const moved = Math.hypot(bot.state.x - bot.stuckAt[0], bot.state.y - bot.stuckAt[1]);
      if (moved < BOT_STUCK_MIN_STEP) {
        bot.stuckTimer += dt;
        if (bot.stuckTimer >= BOT_STUCK_SECONDS) {
          bot.stuckTimer = 0;
          bot.route = this.pickBotRoute([bot.state.x, bot.state.y]);
          bot.routeIndex = 0;
          bot.stuckAt = [bot.state.x, bot.state.y];
        }
      } else {
        bot.stuckTimer = 0;
        bot.stuckAt = [bot.state.x, bot.state.y];
      }
    }
  }

  private vaultSlam(events: SoloEvent[]): void {
    this.vaultAirborne = false;
    const smashed: number[] = [];
    this.world.smashAt(this.car.x, this.car.y, 0, ITEMS.vault.slamRadius, smashed);
    if (smashed.length > 0 && this.fare) {
      const amount = roundCents(ITEMS.vault.smashTip * smashed.length * this.combo);
      this.awardTip("smash", amount, events);
    }
    for (const bot of this.bots) {
      const dx = bot.state.x - this.car.x;
      const dy = bot.state.y - this.car.y;
      const dist = Math.hypot(dx, dy);
      if (dist > ITEMS.vault.slamRadius) continue;
      const nx = dist > 1e-4 ? dx / dist : Math.cos(this.car.heading);
      const ny = dist > 1e-4 ? dy / dist : Math.sin(this.car.heading);
      bot.state.vx += nx * ITEMS.vault.slamFling;
      bot.state.vy += ny * ITEMS.vault.slamFling;
    }
    for (const trafficCar of this.traffic.cars) {
      const dx = trafficCar.state.x - this.car.x;
      const dy = trafficCar.state.y - this.car.y;
      if (dx * dx + dy * dy > ITEMS.vault.slamRadius * ITEMS.vault.slamRadius) continue;
      this.traffic.flingOutward(trafficCar, this.car.x, this.car.y, ITEMS.vault.slamFling);
    }
  }

  private stepTraffic(dt: number): void {
    const cabs = [this.car, ...this.bots.map((bot) => bot.state)];
    const escorts: EscortSource[] = [];
    if (hasEffect(this.effects, "escort") || hasEffect(this.effects, "sirenPlow")) {
      escorts.push({ x: this.car.x, y: this.car.y, heading: this.car.heading });
    }
    for (const bot of this.bots) {
      if (hasEffect(bot.effects, "escort") || hasEffect(bot.effects, "sirenPlow")) {
        escorts.push({ x: bot.state.x, y: bot.state.y, heading: bot.state.heading });
      }
    }
    this.traffic.step(dt, cabs, escorts);
  }

  private pinballDeflect(fromX: number, fromY: number): void {
    const dx = this.car.x - fromX;
    const dy = this.car.y - fromY;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 1e-6 ? dx / dist : -Math.cos(this.car.heading);
    const ny = dist > 1e-6 ? dy / dist : -Math.sin(this.car.heading);
    const dot = this.car.vx * nx + this.car.vy * ny;
    if (dot < 0) {
      this.car.vx -= (1 + ITEMS.pinball.wallRestitution) * dot * nx;
      this.car.vy -= (1 + ITEMS.pinball.wallRestitution) * dot * ny;
    }
    const maxSpeed = this.spec.maxSpeed * ITEMS.pinball.maxBounceSpeedFactor;
    const speed = Math.hypot(this.car.vx, this.car.vy);
    if (speed > 1e-3) {
      const target = Math.min(maxSpeed, Math.max(ITEMS.pinball.minBounceSpeed, speed));
      const scale = target / speed;
      this.car.vx *= scale;
      this.car.vy *= scale;
    } else {
      this.car.vx = nx * ITEMS.pinball.minBounceSpeed;
      this.car.vy = ny * ITEMS.pinball.minBounceSpeed;
    }
    this.car.heading = Math.atan2(this.car.vy, this.car.vx);
    this.car.nitro = Math.min(1, this.car.nitro + ITEMS.pinball.nitroRefill);
  }

  private resolveCollisions(effectiveSpec: CarSpec, dt: number, events: SoloEvent[]): void {
    const hover = hasEffect(this.effects, "hover");
    const overdrive = hasEffect(this.effects, "overdrive");
    const juggernaut = hasEffect(this.effects, "juggernaut");
    const kaiju = hasEffect(this.effects, "kaiju");
    const sirenPlow = hasEffect(this.effects, "sirenPlow");
    const pinball = hasEffect(this.effects, "pinball");
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i]!;
      const botSpec = applyEffects(CARS[bot.car], IDLE_INPUT, bot.effects).spec;
      if (carContact(this.car, effectiveSpec, bot.state, botSpec)) {
        resolveCarPair(this.car, effectiveSpec, bot.state, botSpec, dt);
      }
      for (let j = i + 1; j < this.bots.length; j++) {
        const other = this.bots[j]!;
        const otherSpec = applyEffects(CARS[other.car], IDLE_INPUT, other.effects).spec;
        if (carContact(bot.state, botSpec, other.state, otherSpec)) {
          resolveCarPair(bot.state, botSpec, other.state, otherSpec, dt);
        }
      }
    }
    for (const trafficCar of this.traffic.cars) {
      if (Math.abs(this.car.z - trafficCar.state.z) <= VERTICAL_CLEARANCE) {
        const { x, y, vx, vy } = this.car;
        if (this.traffic.hit(trafficCar, this.car, effectiveSpec)) {
          if (overdrive) {
            this.car.x = x;
            this.car.y = y;
            this.car.vx = vx;
            this.car.vy = vy;
          } else if (juggernaut || kaiju || sirenPlow) {
            this.traffic.flingOutward(
              trafficCar,
              x,
              y,
              sirenPlow ? SIREN_PLOW_FLING_SPEED : ITEMS.shockwave.flingSpeed,
            );
            this.car.vx = vx;
            this.car.vy = vy;
            if (this.fare) {
              this.awardTip("smash", roundCents(ITEMS.juggernaut.smashTip * this.combo), events);
            }
          } else if (pinball) {
            this.traffic.flingOutward(trafficCar, x, y, ITEMS.pinball.trafficFling);
            this.pinballDeflect(trafficCar.state.x, trafficCar.state.y);
            if (!hover) this.world.resolveShore(this.car, x, y, effectiveSpec.radius);
          } else if (!hover) {
            this.world.resolveShore(this.car, x, y, effectiveSpec.radius);
          }
        }
      }
      for (const bot of this.bots) {
        if (Math.abs(bot.state.z - trafficCar.state.z) > VERTICAL_CLEARANCE) continue;
        const { x, y, vx, vy } = bot.state;
        const botSpec = applyEffects(CARS[bot.car], IDLE_INPUT, bot.effects).spec;
        if (this.traffic.hit(trafficCar, bot.state, botSpec)) {
          if (
            hasEffect(bot.effects, "juggernaut") ||
            hasEffect(bot.effects, "kaiju") ||
            hasEffect(bot.effects, "sirenPlow")
          ) {
            this.traffic.flingOutward(
              trafficCar,
              x,
              y,
              hasEffect(bot.effects, "sirenPlow")
                ? SIREN_PLOW_FLING_SPEED
                : ITEMS.shockwave.flingSpeed,
            );
            bot.state.vx = vx;
            bot.state.vy = vy;
          } else {
            this.world.resolveShore(bot.state, x, y, botSpec.radius);
          }
        }
      }
    }
  }

  private randomRoadPoint(anchor: Vec2, minDist: number, maxDist = Infinity): Vec2 | undefined {
    const nodes = this.graph.nodes;
    if (nodes.length === 0) return this.city.spawnPoints[0];
    for (let i = 0; i < 24; i++) {
      const point = nodes[Math.floor(this.random() * nodes.length)]!;
      const d = Math.hypot(point[0] - anchor[0], point[1] - anchor[1]);
      if (d < minDist || d > maxDist) continue;
      if (isDriveableClear(this.city, this.world, point[0], point[1], 2)) return point;
    }
    return this.city.spawnPoints.find(
      (pt) => Math.hypot(pt[0] - anchor[0], pt[1] - anchor[1]) >= minDist,
    );
  }
}

function citySpawnCandidates(city: CityData, graph: RoadGraph): Vec2[] {
  if (city.spawnPoints.length > 0) return [...city.spawnPoints];
  return graph.nodes.filter((_, i) => i % Math.max(1, Math.floor(graph.nodes.length / 12)) === 0);
}
