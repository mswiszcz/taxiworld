import {
  BOT_ROAD_KINDS,
  CAB_PERKS,
  CAR_IDS,
  CARS,
  CHAOS_ORB_CONFIG,
  CUSTOMERS,
  ChaosOrbDirector,
  DEFAULT_CITY_MOOD,
  DRIFT_STOP_SPEED,
  DROPOFF_RADIUS,
  FARE_COMBO,
  FINAL_COUNTDOWN_SECONDS,
  HEAVY_TRAFFIC_FLING_SPEED,
  IDLE_INPUT,
  INTEREST_RADIUS,
  ITEMS,
  LICENCE_GRADES,
  PASSENGERS,
  PICKUP_RADIUS,
  PINBALL_EFFECT,
  SIREN_PLOW_FLING_SPEED,
  SPEED_BONUS,
  SPLASH_PENALTY_SECONDS,
  STOP_ZONE,
  TIPS,
  TRAFFIC_MAX_CARS,
  VERTICAL_CLEARANCE,
  addEffect,
  applyEffects,
  applyMoodPhysics,
  applyPassengerPhysics,
  applyVaultImpulse,
  baseFare,
  carContact,
  countdownClockRate,
  createCarState,
  dropoffPoints,
  encodePersona,
  forwardSpeedOf,
  hasEffect,
  inFrontArc,
  isBlockade,
  mainStreetSpawns,
  nameFromSeed,
  pathLength,
  pickFareDestination,
  randomPersona,
  resolveCarPair,
  resolveParcelSpots,
  RoadNetwork,
  samplePathAt,
  speedOf,
  stepCar,
  stepCountdownClock,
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
  type CityMood,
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
  type TrapKind,
  type TrapView,
  type Vec2,
} from "@taxiworld/shared";
import type { TrafficPose } from "../render/trafficPoses.ts";

export type SoloMode = "rookie" | "solo";
export type SoloPrompt = "pickup" | "nitro" | "dropoff" | null;

export const ROOKIE_SHIFT_SECONDS = 45;
export const SOLO_SHIFT_SECONDS = 90;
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
  "magnet",
  "vault",
  "rc",
  "oilSlick",
  "superBumper",
  "overdrive",
  "midas",
  "rocketSpring",
  "juggernaut",
  "royalEscort",
  "tubeExpress",
  "driftStorm",
];
const SOLO_PASSENGER_POOL: readonly PassengerKind[] = [
  "regular",
  "impatient",
  "vip",
  "menace",
  "drifter",
];
const BOT_WAYPOINT_REACH = 12;
const BOT_STUCK_SECONDS = 2.5;
const BOT_STUCK_MIN_STEP = 1.5;
const SOLO_BOT_EMOTE_COOLDOWN = 5.5;
const SOLO_BOT_EMOTE_RADIUS = 55;
const SOLO_BOT_EMOTES: readonly QuickChatId[] = ["yoink", "rip", "laugh", "tea"];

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
  | {
      kind: "tip";
      reason: "drift" | "air" | "stunt" | "smash";
      amount: number;
      combo: number;
      stunts?: number;
    }
  | { kind: "parcel"; item: ItemId }
  | { kind: "itemUsed"; item: ItemId }
  | { kind: "midasCash"; money: number; x: number; y: number }
  | { kind: "tubeExpress"; duration: number }
  | { kind: "trapPlaced"; trap: TrapKind; x: number; y: number }
  | {
      kind: "trapHit";
      net: number;
      owner: number;
      trap: TrapKind;
      x: number;
      y: number;
      bonus: number;
    }
  | { kind: "bumperPunt"; victim: number; x: number; y: number; bonus: number }
  | { kind: "ankleBite"; victim: number; x: number; y: number; money: number; coins: number }
  | { kind: "driftBoost"; tier: 1 | 2 }
  | { kind: "stuntStarted" }
  | { kind: "stuntCompleted"; count: number }
  | { kind: "stuntLanding"; tier: 1 | 2; count: number }
  | { kind: "stuntSloppy" }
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
  let farthest = 0;
  let farthestDist = -1;
  for (let i = 0; i < dropoffs.length; i++) {
    const target = dropoffs[i]!;
    const straight = Math.hypot(target[0] - origin[0], target[1] - origin[1]);
    const route = roadPathDistance(graph, origin, target);
    const dist = route ?? straight * 1.35;
    if (straight > farthestDist) {
      farthestDist = straight;
      farthest = i;
    }
    if (straight >= minDist && dist >= minDist && dist <= maxDist) {
      const mid = (minDist + maxDist) / 2;
      const diff = Math.abs(dist - mid);
      if (diff < bestIdealGap) {
        bestIdealGap = diff;
        bestIdeal = i;
      }
    }
    if (straight >= minDist) {
      const diff = Math.abs(dist - minDist);
      if (diff < bestReachableGap) {
        bestReachableGap = diff;
        bestReachable = i;
      }
    }
  }
  if (bestIdeal >= 0) return bestIdeal;
  if (bestReachable >= 0) return bestReachable;
  return farthest;
}

export function findRookieStart(
  city: CityData,
  world: CollisionWorld,
  graph: RoadGraph,
  dropoffs: readonly Vec2[],
  carRadius: number,
): { spawn: Vec2; heading: number; customerPos: Vec2; destinationIndex: number } {
  const majorSpawns = mainStreetSpawns(city.spawnPoints, city.roads);
  const majorSet = new Set(majorSpawns);
  const otherSpawns = city.spawnPoints.filter((point) => !majorSet.has(point));
  const candidates: Vec2[] = [
    ...majorSpawns,
    ...otherSpawns,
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
      const destinationIndex = pickDestinationIndex(
        graph,
        dropoffs,
        customerPos,
        CUSTOMERS.minFareDistance,
        380,
      );
      return { spawn, heading, customerPos, destinationIndex };
    }
  }
  const fallbackSpawn: Vec2 = majorSpawns[0] ?? city.spawnPoints[0] ?? graph.nodes[0] ?? [0, 0];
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
    destinationIndex: pickDestinationIndex(
      graph,
      dropoffs,
      fallbackSpawn,
      CUSTOMERS.minFareDistance,
      380,
    ),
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
  private comboCount = 0;
  private driftAccum = 0;
  private driftTipCooldown = 0;
  private lastDriftArcAt = -Infinity;
  private nextCustomerId = 1;
  private nextParcelId = 1;
  private nextTrapId = 1;
  private customers: SoloCustomer[] = [];
  private parcels: SoloParcel[] = [];
  private traps: Array<{
    id: number;
    kind: TrapKind;
    owner: number;
    x: number;
    y: number;
    expiresAt: number;
    charges: number;
    cabHits: Map<number, number>;
    trafficHits: Map<number, number>;
  }> = [];
  private bumperHits = new Map<number, number>();
  private ankleBiteHits = new Map<number, number>();
  private tubeExpress: {
    path: Vec2[];
    traveled: number;
    total: number;
    speed: number;
  } | null = null;
  private wingShoves = new Map<number, number>();
  private parcelRespawnTimer = 0;
  private parcelIndex = 0;
  private readonly pickupRadius: number;
  private readonly chaosOrb: ChaosOrbDirector;
  private mood: CityMood;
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
    mood: CityMood = DEFAULT_CITY_MOOD,
  ) {
    this.spec = spec;
    this.mode = mode;
    this.mood = mood;
    this.timeLeft = mode === "rookie" ? ROOKIE_SHIFT_SECONDS : SOLO_SHIFT_SECONDS;
    this.pickupRadius =
      PICKUP_RADIUS * (spec.perk?.id === "kerbGlide" ? CAB_PERKS.kerbGlidePickupFactor : 1);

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

  setMood(mood: CityMood): void {
    this.mood = mood;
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

  trapViews(): TrapView[] {
    return this.traps.map(({ id, kind, x, y }) => ({ id, kind, x, y }));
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
    const effected = applyEffects(this.spec, input, this.effects);
    const { spec, input: effectiveInput } = applyMoodPhysics(
      effected.spec,
      effected.input,
      this.mood,
    );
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

    let effectiveSpec = this.spec;
    let result: ReturnType<typeof stepCar>;
    if (this.tubeExpress) {
      result = this.stepTubeExpress(dt);
    } else {
      const activeEffects = tickEffects(this.effects, dt);
      this.effects.length = 0;
      this.effects.push(...activeEffects);

      const effected = applyEffects(this.spec, input, this.effects);
      const mooded = applyMoodPhysics(effected.spec, effected.input, this.mood);
      const applied = applyPassengerPhysics(mooded.spec, mooded.input, this.fare?.passenger);
      effectiveSpec = applied.spec;
      const inStopZone = this.inStopZone();
      const stepInput = inStopZone ? { ...applied.input, inStopZone } : applied.input;
      result = stepCar(this.car, stepInput, effectiveSpec, this.world, dt);
    }

    if (hasEffect(this.effects, "royalEscort")) {
      const cos = Math.cos(this.car.heading);
      const sin = Math.sin(this.car.heading);
      const wing = new Array<number>();
      for (const side of [-1, 1]) {
        const wx =
          this.car.x - cos * ITEMS.royalEscort.wingBack - sin * ITEMS.royalEscort.wingSide * side;
        const wy =
          this.car.y - sin * ITEMS.royalEscort.wingBack + cos * ITEMS.royalEscort.wingSide * side;
        wing.length = 0;
        this.world.smashAt(wx, wy, 0, this.spec.radius, wing);
        for (const prop of wing) {
          if (!result.smashed.includes(prop)) result.smashed.push(prop);
        }
      }
      this.stepRoyalEscortWingmen(events);
    }
    if (result.smashed.length > 0 && hasEffect(this.effects, "midas")) {
      const bonusMoney = roundCents(ITEMS.midas.smashMoney * result.smashed.length);
      this.money = roundCents(this.money + bonusMoney);
      events.push({ kind: "midasCash", money: bonusMoney, x: this.car.x, y: this.car.y });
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
      this.car.nitro = Math.min(1, this.car.nitro + PINBALL_EFFECT.nitroRefill);
    }
    if (this.vaultAirborne && result.landed) {
      this.vaultSlam(events);
    }

    if (this.car.boosting && this.fare?.golden) this.usedNitroOnGolden = true;
    if (result.driftBoost === 1 || result.driftBoost === 2) {
      events.push({ kind: "driftBoost", tier: result.driftBoost });
    }
    if (result.stuntStarted) {
      events.push({ kind: "stuntStarted" });
    }
    if (result.stuntCompleted && result.stuntLanding === 0) {
      events.push({ kind: "stuntCompleted", count: this.car.stuntCount ?? 1 });
    }
    if (result.stuntLanding === 1 || result.stuntLanding === 2) {
      events.push({ kind: "stuntLanding", tier: result.stuntLanding, count: result.stuntsLanded });
    } else if (result.stuntSloppy) {
      events.push({ kind: "stuntSloppy" });
    }
    if (result.splashed) {
      this.car.vx *= 0.45;
      this.car.vy *= 0.45;
      if (this.fare) this.fare.timeLeft = Math.max(0, this.fare.timeLeft - SPLASH_PENALTY_SECONDS);
      events.push({ kind: "splash" });
    }

    this.stepBots(dt, events);
    this.stepTraffic(dt);
    this.stepTraps(events);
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
      const orb = this.chaosOrb.runningEffect();
      const airFactor =
        orb?.kind === "earthquake" && orb.claimerNet !== 0
          ? CHAOS_ORB_CONFIG.earthquakeAirTipMultiplier
          : 1;
      const amount = roundCents(TIPS.air.amount * this.combo * airFactor);
      this.awardTip("air", amount, events);
    }
    if (result.stuntsLanded > 0) {
      const orb = this.chaosOrb.runningEffect();
      const airFactor =
        orb?.kind === "earthquake" && orb.claimerNet !== 0
          ? CHAOS_ORB_CONFIG.earthquakeAirTipMultiplier
          : 1;
      const amount = roundCents(TIPS.stunt.amount * result.stuntsLanded * this.combo * airFactor);
      this.awardTip("stunt", amount, events, result.stuntsLanded);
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

  private awardTip(
    reason: "drift" | "air" | "stunt" | "smash",
    amount: number,
    events: SoloEvent[],
    stunts?: number,
  ): void {
    if (!this.fare) return;
    this.fare.tips = roundCents(this.fare.tips + amount);
    this.combo = Math.min(FARE_COMBO.maxMultiplier, roundCents(this.combo + FARE_COMBO.step));
    this.comboCount += 1;
    events.push({
      kind: "tip",
      reason,
      amount,
      combo: this.comboCount,
      ...(stunts !== undefined && stunts > 0 && { stunts }),
    });
  }

  private activateItem(item: ItemId, events: SoloEvent[]): boolean {
    if (item === "vault") {
      applyVaultImpulse(this.car, this.spec);
      this.vaultAirborne = true;
      return true;
    }
    if (item === "oilSlick" || item === "rocketSpring") {
      return this.dropTrap(item, events);
    }
    if (item === "tubeExpress") {
      return this.startTubeExpress(events);
    }
    const specItem = ITEMS[item];
    if ("seconds" in specItem) {
      addEffect(this.effects, item as ActiveEffect["kind"], specItem.seconds);
    }
    return true;
  }

  private dropTrap(kind: TrapKind, events: SoloEvent[]): boolean {
    const spec = ITEMS[kind];
    const owned = this.traps.filter((trap) => trap.owner === 0 && trap.kind === kind);
    if (owned.length >= spec.maxPerCab) {
      const oldest = owned[0]!;
      const idx = this.traps.indexOf(oldest);
      if (idx !== -1) this.traps.splice(idx, 1);
    }
    const x = this.car.x - Math.cos(this.car.heading) * spec.dropBehind;
    const y = this.car.y - Math.sin(this.car.heading) * spec.dropBehind;
    this.traps.push({
      id: this.nextTrapId++,
      kind,
      owner: 0,
      x,
      y,
      expiresAt: this.time + spec.ttlSeconds,
      charges: spec.charges,
      cabHits: new Map(),
      trafficHits: new Map(),
    });
    events.push({ kind: "trapPlaced", trap: kind, x, y });
    return true;
  }

  private startTubeExpress(events: SoloEvent[]): boolean {
    const target: Vec2 = this.fare?.destination ??
      (this.customers[0] ? [this.customers[0].x, this.customers[0].y] : undefined) ?? [
        this.car.x + Math.cos(this.car.heading) * ITEMS.tubeExpress.distance,
        this.car.y + Math.sin(this.car.heading) * ITEMS.tubeExpress.distance,
      ];
    const roadPath = this.graph.path([this.car.x, this.car.y], target);
    const speed = ITEMS.tubeExpress.distance / ITEMS.tubeExpress.seconds;
    let path: Vec2[] | null = null;
    let total = 0;
    if (roadPath && roadPath.length >= 2) {
      const len = pathLength(roadPath);
      const stopBefore = this.fare ? ITEMS.tubeExpress.minRemaining : 0;
      const clamped = Math.max(0, Math.min(ITEMS.tubeExpress.distance, len - stopBefore));
      if (clamped >= 8) {
        path = roadPath;
        total = clamped;
      }
    }
    if (!path) {
      const fallbackDist = ITEMS.tubeExpress.distance * 0.6;
      path = [
        [this.car.x, this.car.y],
        [
          this.car.x + Math.cos(this.car.heading) * fallbackDist,
          this.car.y + Math.sin(this.car.heading) * fallbackDist,
        ],
      ];
      total = fallbackDist;
    }
    const dashSeconds = Math.max(0.5, Math.min(ITEMS.tubeExpress.seconds, total / speed));
    this.tubeExpress = { path, traveled: 0, total, speed };
    addEffect(this.effects, "tubeExpress", dashSeconds + 0.05);
    this.car.nitro = Math.min(1, this.car.nitro + ITEMS.tubeExpress.nitroRefill);
    events.push({ kind: "tubeExpress", duration: dashSeconds });
    return true;
  }

  private stepTubeExpress(dt: number): ReturnType<typeof stepCar> {
    const dash = this.tubeExpress!;
    dash.traveled = Math.min(dash.total, dash.traveled + dash.speed * dt);
    const sample = samplePathAt(dash.path, dash.traveled);
    if (sample) {
      this.car.x = sample.point[0];
      this.car.y = sample.point[1];
      this.car.z = this.world.groundHeight(this.car.x, this.car.y, this.car.z + 2);
      this.car.heading = sample.heading;
      this.car.vx = Math.cos(sample.heading) * dash.speed;
      this.car.vy = Math.sin(sample.heading) * dash.speed;
      this.car.vz = 0;
      this.car.airborne = false;
      this.car.drifting = false;
      this.car.boosting = true;
    }
    const smashed: number[] = [];
    this.world.smashAt(this.car.x, this.car.y, 0, this.spec.radius * 1.5, smashed);
    const activeEffects = tickEffects(this.effects, dt);
    this.effects.length = 0;
    this.effects.push(...activeEffects);
    if (dash.traveled >= dash.total - 1e-3 || !hasEffect(this.effects, "tubeExpress")) {
      const exitSpeed = this.spec.maxSpeed * ITEMS.tubeExpress.exitSpeedFactor;
      this.car.vx = Math.cos(this.car.heading) * exitSpeed;
      this.car.vy = Math.sin(this.car.heading) * exitSpeed;
      this.car.boosting = false;
      this.tubeExpress = null;
      const filtered = this.effects.filter((effect) => effect.kind !== "tubeExpress");
      this.effects.length = 0;
      this.effects.push(...filtered);
    }
    return {
      hitWall: false,
      splashed: false,
      launched: false,
      landed: false,
      airTime: 0,
      smashed,
      driftBoost: 0,
      stuntStarted: null,
      stuntCompleted: null,
      stuntLanding: 0,
      stuntSloppy: false,
      stuntsLanded: 0,
    };
  }

  private stepRoyalEscortWingmen(events: SoloEvent[]): void {
    const cos = Math.cos(this.car.heading);
    const sin = Math.sin(this.car.heading);
    const wingReach = ITEMS.royalEscort.wingRadius;
    for (const side of [-1, 1]) {
      const wx =
        this.car.x - cos * ITEMS.royalEscort.wingBack - sin * ITEMS.royalEscort.wingSide * side;
      const wy =
        this.car.y - sin * ITEMS.royalEscort.wingBack + cos * ITEMS.royalEscort.wingSide * side;
      for (const trafficCar of this.traffic.cars) {
        if (Math.abs(this.car.z - trafficCar.state.z) > VERTICAL_CLEARANCE) continue;
        if ((trafficCar.knock?.lift ?? 0) > 1.2) continue;
        if (Math.hypot(trafficCar.state.x - wx, trafficCar.state.y - wy) > wingReach + 1.5)
          continue;
        this.traffic.flingOutward(trafficCar, wx, wy, ITEMS.royalEscort.trafficFling);
        if (this.fare)
          this.awardTip("smash", roundCents(ITEMS.juggernaut.smashTip * this.combo), events);
      }
      for (const bot of this.bots) {
        if (Math.abs(this.car.z - bot.state.z) > VERTICAL_CLEARANCE) continue;
        if (hasEffect(bot.effects, "juggernaut") || hasEffect(bot.effects, "kaiju")) continue;
        const dist = Math.hypot(bot.state.x - wx, bot.state.y - wy);
        if (dist > wingReach + CARS[bot.car].radius) continue;
        if (this.time < (this.wingShoves.get(bot.net) ?? -Infinity)) continue;
        this.wingShoves.set(bot.net, this.time + 0.5);
        const nx = dist > 1e-6 ? (bot.state.x - wx) / dist : -sin * side;
        const ny = dist > 1e-6 ? (bot.state.y - wy) / dist : cos * side;
        bot.state.vx += nx * ITEMS.royalEscort.rivalShove;
        bot.state.vy += ny * ITEMS.royalEscort.rivalShove;
      }
    }
  }

  private stepTraps(events: SoloEvent[]): void {
    this.traps = this.traps.filter((trap) => trap.expiresAt > this.time && trap.charges > 0);
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const trap = this.traps[i]!;
      const spec = ITEMS[trap.kind];
      for (const bot of this.bots) {
        if (trap.charges <= 0) break;
        if (
          bot.net === trap.owner ||
          Math.abs(bot.state.z - this.world.groundHeight(trap.x, trap.y)) > VERTICAL_CLEARANCE
        ) {
          continue;
        }
        if (hasEffect(bot.effects, "juggernaut") || hasEffect(bot.effects, "kaiju")) continue;
        if (this.time < (trap.cabHits.get(bot.net) ?? -Infinity)) continue;
        if (
          Math.hypot(bot.state.x - trap.x, bot.state.y - trap.y) >
          spec.radius + CARS[bot.car].radius
        ) {
          continue;
        }
        if (trap.kind === "oilSlick") {
          addEffect(bot.effects, "oily", ITEMS.oilSlick.oilySeconds);
        } else {
          bot.state.vz = Math.max(bot.state.vz, ITEMS.rocketSpring.launchVz);
          bot.state.airborne = true;
          bot.state.vx += Math.cos(bot.state.heading) * ITEMS.rocketSpring.forwardKick;
          bot.state.vy += Math.sin(bot.state.heading) * ITEMS.rocketSpring.forwardKick;
        }
        trap.cabHits.set(bot.net, this.time + 2);
        trap.charges--;
        this.money = roundCents(this.money + spec.prankBonus);
        events.push({
          kind: "trapHit",
          net: bot.net,
          owner: trap.owner,
          trap: trap.kind,
          x: trap.x,
          y: trap.y,
          bonus: spec.prankBonus,
        });
      }
      if (trap.charges <= 0) {
        this.traps.splice(i, 1);
        continue;
      }
      for (const trafficCar of this.traffic.cars) {
        if ((trafficCar.knock?.lift ?? 0) > 1.2) continue;
        if (this.time < (trap.trafficHits.get(trafficCar.id) ?? -Infinity)) continue;
        if (
          Math.hypot(trafficCar.state.x - trap.x, trafficCar.state.y - trap.y) >
          spec.radius + 1.5
        ) {
          continue;
        }
        trap.trafficHits.set(trafficCar.id, this.time + 0.5);
        if (trap.kind === "oilSlick") {
          this.traffic.flingOutward(trafficCar, trap.x, trap.y, 12);
        } else {
          this.traffic.flingOutward(trafficCar, trap.x, trap.y, 18);
          if (trafficCar.knock) {
            trafficCar.knock.rise = Math.max(trafficCar.knock.rise, ITEMS.rocketSpring.trafficRise);
          }
        }
      }
    }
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
        carMaxSpeed: this.spec.maxSpeed,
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
    this.comboCount = 0;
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
    this.comboCount = 0;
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
    const magnetized = hasEffect(this.effects, "magnet");
    const stopOk = magnetized || speedOf(this.car) <= DRIFT_STOP_SPEED;
    if (!this.fare) {
      if (this.inPickupCutoff()) return;
      const pickupRange = magnetized ? ITEMS.magnet.fareRadius : this.pickupRadius;
      if (stopOk) {
        const picked = this.customers.find(
          (customer) => Math.hypot(customer.x - this.car.x, customer.y - this.car.y) <= pickupRange,
        );
        if (picked) {
          this.boardCustomer(picked, events);
          if (!magnetized) this.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
        }
      }
      return;
    }

    const fareRate =
      this.timeLeft <= FINAL_COUNTDOWN_SECONDS ? countdownClockRate(this.timeLeft) : 1;
    this.fare.timeLeft = Math.max(0, this.fare.timeLeft - dt * fareRate);
    if (this.fare.timeLeft <= 0) {
      const wasGolden = this.fare.golden;
      this.fare = null;
      this.combo = 1;
      this.comboCount = 0;
      if (wasGolden) this.goldenFareDone = true;
      events.push({ kind: "fareFailed" });
      return;
    }

    const dist = Math.hypot(
      this.fare.destination[0] - this.car.x,
      this.fare.destination[1] - this.car.y,
    );
    if (dist <= DROPOFF_RADIUS && stopOk) {
      this.completeDropoff(events);
      if (!magnetized) this.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
    }
  }

  private inStopZone(): boolean {
    if (this.car.airborne) return false;
    if (this.fare) {
      return (
        Math.hypot(this.fare.destination[0] - this.car.x, this.fare.destination[1] - this.car.y) <=
        DROPOFF_RADIUS
      );
    }
    if (this.inPickupCutoff()) return false;
    const radius = this.pickupRadius;
    return this.customers.some(
      (customer) => Math.hypot(customer.x - this.car.x, customer.y - this.car.y) <= radius,
    );
  }

  private updateClock(dt: number, events: SoloEvent[]): void {
    if (this.timeLeft > 0) {
      this.timeLeft = stepCountdownClock(this.timeLeft, dt);
    }
    if (this.timeLeft <= 0) {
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
        const point = this.pickParcelSpot([this.car.x, this.car.y], 55);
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
        z: this.car.z,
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
          z: bot.state.z,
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
      if (outcome.orb === "rushHour") {
        this.traffic.setDensityScale(1);
        this.traffic.setSpeedScale(1);
      }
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
        if (outcome.claimerNet === 0) addEffect(this.effects, "kaiju", outcome.duration);
        else addEffect(this.effects, "pinball", outcome.duration);
        for (const bot of this.bots) {
          addEffect(
            bot.effects,
            bot.net === outcome.claimerNet ? "kaiju" : "pinball",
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
        this.traffic.setSpeedScale(CHAOS_ORB_CONFIG.rushHourTrafficSpeedScale);
        if (outcome.claimerNet === 0) addEffect(this.effects, "sirenPlow", outcome.duration);
        else if (claimerBot) addEffect(claimerBot.effects, "sirenPlow", outcome.duration);
        break;
      case "hyperLondon":
        addEffect(this.effects, outcome.claimerNet === 0 ? "hyperGrip" : "hyper", outcome.duration);
        for (const bot of this.bots) {
          addEffect(
            bot.effects,
            bot.net === outcome.claimerNet ? "hyperGrip" : "hyper",
            outcome.duration,
          );
        }
        break;
      case "soapStorm":
        if (outcome.claimerNet !== 0) addEffect(this.effects, "soapy", outcome.duration);
        for (const bot of this.bots) {
          if (bot.net !== outcome.claimerNet) addEffect(bot.effects, "soapy", outcome.duration);
        }
        break;
      case "earthquake":
        this.nextQuakeTremorAt = this.time;
        if (outcome.claimerNet !== 0) addEffect(this.effects, "lowGrav", outcome.duration);
        for (const bot of this.bots) {
          if (bot.net !== outcome.claimerNet) addEffect(bot.effects, "lowGrav", outcome.duration);
        }
        break;
    }
  }

  private pickParcelSpot(anchor: Vec2, minDist: number, maxDist = Infinity): Vec2 | undefined {
    if (this.city.parcelSpawns) {
      const spots = resolveParcelSpots(this.city);
      if (spots.length > 0) {
        const unoccupied = spots.filter(
          (spot) =>
            !this.parcels.some(
              (existing) => Math.hypot(existing.x - spot[0], existing.y - spot[1]) < 4,
            ),
        );
        const pool = unoccupied.length > 0 ? unoccupied : spots;
        const inRange = pool.filter((pt) => {
          const d = Math.hypot(pt[0] - anchor[0], pt[1] - anchor[1]);
          return d >= minDist && d <= maxDist;
        });
        const chosenPool = inRange.length > 0 ? inRange : pool;
        return chosenPool[Math.floor(this.random() * chosenPool.length)];
      }
      if (this.city.parcelSpawns.mode === "manual") return undefined;
    }
    return this.randomRoadPoint(anchor, minDist, maxDist);
  }

  private spawnInitialParcels(spawn: Vec2, nearDropoff?: Vec2): void {
    const firstNear = nearDropoff ? this.pickParcelSpot(nearDropoff, 25, 110) : undefined;
    const spots = [firstNear, this.pickParcelSpot(spawn, 60)].filter((p): p is Vec2 => Boolean(p));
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
            : "drifter"
          : SOLO_PASSENGER_POOL[Math.floor(this.random() * SOLO_PASSENGER_POOL.length)]!;
      const destinationIndex = pickDestinationIndex(
        this.graph,
        this.dropoffs,
        point,
        CUSTOMERS.minFareDistance,
        400,
      );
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
    const escorting = hasEffect(this.effects, "royalEscort");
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
          ahead <= ITEMS.royalEscort.range &&
          Math.abs(side) <= ITEMS.royalEscort.halfWidth
        ) {
          const sign = side >= 0 ? 1 : -1;
          const nudge = ITEMS.royalEscort.sideSpeed * dt * sign;
          bot.state.vx += -fy * nudge;
          bot.state.vy += fx * nudge;
          if (this.time - bot.lastEmoteAt >= SOLO_BOT_EMOTE_COOLDOWN) {
            bot.lastEmoteAt = this.time;
            events.push({ kind: "emote", net: bot.net, emote: "beep" });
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
    if (hasEffect(this.effects, "royalEscort") || hasEffect(this.effects, "sirenPlow")) {
      escorts.push({ x: this.car.x, y: this.car.y, heading: this.car.heading });
    }
    for (const bot of this.bots) {
      if (hasEffect(bot.effects, "royalEscort") || hasEffect(bot.effects, "sirenPlow")) {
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
      this.car.vx -= (1 + PINBALL_EFFECT.wallRestitution) * dot * nx;
      this.car.vy -= (1 + PINBALL_EFFECT.wallRestitution) * dot * ny;
    }
    const maxSpeed = this.spec.maxSpeed * PINBALL_EFFECT.maxBounceSpeedFactor;
    const speed = Math.hypot(this.car.vx, this.car.vy);
    if (speed > 1e-3) {
      const target = Math.min(maxSpeed, Math.max(PINBALL_EFFECT.minBounceSpeed, speed));
      const scale = target / speed;
      this.car.vx *= scale;
      this.car.vy *= scale;
    } else {
      this.car.vx = nx * PINBALL_EFFECT.minBounceSpeed;
      this.car.vy = ny * PINBALL_EFFECT.minBounceSpeed;
    }
    this.car.heading = Math.atan2(this.car.vy, this.car.vx);
    this.car.nitro = Math.min(1, this.car.nitro + PINBALL_EFFECT.nitroRefill);
  }

  private resolveCollisions(effectiveSpec: CarSpec, dt: number, events: SoloEvent[]): void {
    const phaseTraffic =
      hasEffect(this.effects, "overdrive") || hasEffect(this.effects, "hyperGrip");
    const juggernaut = hasEffect(this.effects, "juggernaut");
    const kaiju = hasEffect(this.effects, "kaiju");
    const sirenPlow = hasEffect(this.effects, "sirenPlow");
    const tubeExpress = hasEffect(this.effects, "tubeExpress");
    const superBumper = hasEffect(this.effects, "superBumper");
    const rc = hasEffect(this.effects, "rc");
    const pinball = hasEffect(this.effects, "pinball");
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i]!;
      const botSpec = applyEffects(CARS[bot.car], IDLE_INPUT, bot.effects).spec;
      if (carContact(this.car, effectiveSpec, bot.state, botSpec)) {
        const preVx = this.car.vx;
        const preVy = this.car.vy;
        resolveCarPair(this.car, effectiveSpec, bot.state, botSpec, dt);
        if (
          superBumper &&
          inFrontArc(this.car.x, this.car.y, this.car.heading, bot.state.x, bot.state.y) &&
          this.time >= (this.bumperHits.get(bot.net) ?? -Infinity)
        ) {
          this.bumperHits.set(bot.net, this.time + ITEMS.superBumper.hitCooldownSeconds);
          this.car.vx = preVx;
          this.car.vy = preVy;
          const dx = bot.state.x - this.car.x;
          const dy = bot.state.y - this.car.y;
          const dist = Math.hypot(dx, dy);
          const rx = dist > 1e-6 ? dx / dist : Math.cos(this.car.heading);
          const ry = dist > 1e-6 ? dy / dist : Math.sin(this.car.heading);
          const dirX = rx + Math.cos(this.car.heading) * 0.5;
          const dirY = ry + Math.sin(this.car.heading) * 0.5;
          const dirLen = Math.hypot(dirX, dirY) || 1;
          bot.state.vx = (dirX / dirLen) * ITEMS.superBumper.rivalPuntSpeed;
          bot.state.vy = (dirY / dirLen) * ITEMS.superBumper.rivalPuntSpeed;
          bot.state.vz = Math.max(bot.state.vz, ITEMS.superBumper.rivalLaunchVz);
          bot.state.airborne = true;
          addEffect(bot.effects, "pinball", ITEMS.superBumper.bouncySeconds);
          this.money = roundCents(this.money + ITEMS.superBumper.puntBonus);
          events.push({
            kind: "bumperPunt",
            victim: bot.net,
            x: bot.state.x,
            y: bot.state.y,
            bonus: ITEMS.superBumper.puntBonus,
          });
        } else if (rc && this.time >= (this.ankleBiteHits.get(bot.net) ?? -Infinity)) {
          this.ankleBiteHits.set(bot.net, this.time + ITEMS.rc.ankleBiteCooldownSeconds);
          addEffect(bot.effects, "spin", ITEMS.rc.ankleBiteSpinSeconds);
          this.money = roundCents(this.money + ITEMS.rc.ankleBiteMoney);
          this.car.nitro = Math.min(1, this.car.nitro + ITEMS.rc.ankleBiteNitro);
          const dx = this.car.x - bot.state.x;
          const dy = this.car.y - bot.state.y;
          const dist = Math.hypot(dx, dy);
          const nx = dist > 1e-6 ? dx / dist : -Math.cos(this.car.heading);
          const ny = dist > 1e-6 ? dy / dist : -Math.sin(this.car.heading);
          this.car.vx = nx * ITEMS.rc.ankleBiteBounceSpeed;
          this.car.vy = ny * ITEMS.rc.ankleBiteBounceSpeed;
          events.push({
            kind: "ankleBite",
            victim: bot.net,
            x: bot.state.x,
            y: bot.state.y,
            money: ITEMS.rc.ankleBiteMoney,
            coins: ITEMS.rc.ankleBiteCoins,
          });
        }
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
      if (!phaseTraffic && Math.abs(this.car.z - trafficCar.state.z) <= VERTICAL_CLEARANCE) {
        const { x, y, vx, vy } = this.car;
        if (this.traffic.hit(trafficCar, this.car, effectiveSpec)) {
          if (juggernaut || kaiju || sirenPlow || tubeExpress) {
            this.traffic.flingOutward(
              trafficCar,
              x,
              y,
              tubeExpress
                ? ITEMS.tubeExpress.trafficFling
                : sirenPlow
                  ? SIREN_PLOW_FLING_SPEED
                  : HEAVY_TRAFFIC_FLING_SPEED,
            );
            this.car.vx = vx;
            this.car.vy = vy;
            if (this.fare) {
              this.awardTip("smash", roundCents(ITEMS.juggernaut.smashTip * this.combo), events);
            }
          } else if (
            superBumper &&
            inFrontArc(x, y, this.car.heading, trafficCar.state.x, trafficCar.state.y)
          ) {
            this.traffic.flingOutward(trafficCar, x, y, ITEMS.superBumper.trafficFling);
            this.car.vx = vx;
            this.car.vy = vy;
            if (this.fare) {
              this.awardTip("smash", roundCents(ITEMS.superBumper.smashTip * this.combo), events);
            }
          } else if (pinball) {
            this.traffic.flingOutward(trafficCar, x, y, PINBALL_EFFECT.trafficFling);
            this.pinballDeflect(trafficCar.state.x, trafficCar.state.y);
            this.world.resolveShore(this.car, x, y, effectiveSpec.radius);
          } else {
            this.world.resolveShore(this.car, x, y, effectiveSpec.radius);
          }
        }
      }
      for (const bot of this.bots) {
        if (
          hasEffect(bot.effects, "hyperGrip") ||
          hasEffect(bot.effects, "overdrive") ||
          Math.abs(bot.state.z - trafficCar.state.z) > VERTICAL_CLEARANCE
        ) {
          continue;
        }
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
                : HEAVY_TRAFFIC_FLING_SPEED,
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
