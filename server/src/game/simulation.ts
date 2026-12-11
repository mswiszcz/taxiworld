import {
  BASH,
  CAB_PERKS,
  CARS,
  CAR_IDS,
  CHAOS_ORB_CONFIG,
  COINS,
  cabBuild,
  encodeBuild,
  encodePersona,
  estimatedFinishSeconds,
  CITY_HOTSPOTS,
  CUSTOMERS,
  CollisionWorld,
  DECK_STEP,
  DROPOFF_RADIUS,
  DRIFT_STOP_SPEED,
  FINAL_COUNTDOWN_SECONDS,
  GETAWAY_GADGETS,
  HEAVY_TRAFFIC_FLING_SPEED,
  HOT_POTATO_ITEMS,
  IDLE_INPUT,
  INTEREST_RADIUS,
  DRIFTER,
  ITEMS,
  LANDMARK_VIEWPOINTS,
  LIVE_EVENTS,
  LIVE_EVENT_CONFIG,
  MENACE,
  MISSIONS,
  NEXT_SHIFT_SECONDS,
  NITRO,
  PACK_START,
  PARTY,
  PASSENGERS,
  PASSENGER_KINDS,
  PICKUP_RADIUS,
  PINBALL_EFFECT,
  POACH,
  PODIUM_EMOTE_COOLDOWN_SECONDS,
  POLICE_SIREN_FLING_SPEED,
  PROP_RESPAWN_SECONDS,
  PUBLIC_ROUND,
  QUICK_CHAT_COOLDOWN_SECONDS,
  QUICK_CHAT_MAP,
  RECONNECT_GRACE_SECONDS,
  RUSH_HOUR,
  RoadGraph,
  RoadNetwork,
  SIREN_PLOW_FLING_SPEED,
  SLIPSTREAM,
  SPEED_BONUS,
  SPLASH_PENALTY_SECONDS,
  STOP_ZONE,
  STOPPED_SPEED,
  TICK_DT,
  TICK_RATE,
  TIPS,
  TOUR_BUS_FLING_SPEED,
  TRAFFIC_BODY,
  TRAFFIC_CONTACT_BODY,
  TRAFFIC_MAX_CARS,
  countdownClockRate,
  displaySecondsRemaining,
  realSecondsRemaining,
  stepCountdownClock,
  Traffic,
  VERTICAL_CLEARANCE,
  WALLET,
  WORLD_BOT_FILL,
  addEffect,
  advanceGoal,
  applyCityEvents,
  applyBashImpulse,
  applyEffects,
  applyMoodPhysics,
  applyPassengerPhysics,
  applySlingshotImpulse,
  applyVaultImpulse,
  bashLockRange,
  bashLungeDirection,
  canStartBash,
  withFlatBridgesDemoted,
  coinSites,
  createCarState,
  dropoffPoints,
  emptyShiftStats,
  findDraftLeader,
  forwardSpeedOf,
  hasEffect,
  headingAlongNearestRoad,
  inFrontArc,
  carContact,
  hotShiftEarnedMedals,
  hotShiftMedalCoins,
  hotShiftNewlyEarnedMedals,
  hotPotatoJackpot,
  hotPotatoReunionBonus,
  isBlockade,
  levelDataId,
  mainStreetSpawns,
  mulberry32,
  pathLength,
  pickFareDestination,
  pickHotPotatoDestination,
  pickMission,
  randomName,
  randomPersona,
  resolveParcelSpots,
  resolvePolicePrecinct,
  resolveSweptCarPair,
  samplePathAt,
  selectBashTarget,
  shiftPayout,
  shiftRep,
  speedOf,
  stepCar,
  stepDraftCharge,
  sweptCarContact,
  tierForRep,
  tickEffects,
  tourHopOffPayout,
  trafficBodies,
  trafficCuts,
  viewpointApproaches,
  wrapAngle,
  type BashCandidate,
  type BodyShape,
  type CarBody,
  type CarView,
  type ChaosOrbKind,
  type ChaosOrbView,
  type CityData,
  type CityEvent,
  type CityId,
  type CityMood,
  type CoinSite,
  type DraftCandidate,
  type DriftBoostTier,
  type EscortSource,
  type FareRating,
  type FugitiveView,
  type GameEvent,
  type HotPotatoCarrierView,
  type HotPotatoItem,
  type HotShiftShiftSummary,
  type InputMessage,
  type ItemId,
  type LicenceGrade,
  type LiveEventKind,
  type LiveEventView,
  type PassengerKind,
  type PodiumEntry,
  type QuickChatId,
  type RosterEntry,
  type RoundEndReason,
  type SelfState,
  type StatKey,
  type StepResult,
  type StuntLandingTier,
  type SweptCarContact,
  type SweptCarPose,
  type TipKind,
  type TourBusLoadView,
  type TrafficCar,
  type TrapKind,
  type TrapView,
  type Vec2,
  type ViewpointApproach,
} from "@taxiworld/shared";
import { BotPilot, BOT_PLANS_PER_TICK, type BotWorld } from "./bots.ts";
import {
  emptySeats,
  seatsForFare,
  seatsUsed,
  tourStopLoads,
  type Cab,
  type CabProfile,
  type Fare,
} from "./cab.ts";
import { ChaosOrbDirector, type ChaosOrbStepOutcome } from "./chaosOrb.ts";
import { CoinField, coinTarget } from "./coins.ts";
import { CorridorDirector } from "./corridor.ts";
import { InputQueue } from "./inputQueue.ts";
import {
  CAB_CLEARANCE,
  CustomerPool,
  customerTarget,
  type Customer,
  type Leg,
  type Watcher,
} from "./customers.ts";
import { FareTimes, fareTimeLimit, routeLength } from "./fareTime.ts";
import {
  fareTip,
  nextLeg,
  openFare,
  recordDriftStack,
  recordWreck,
  roundCents,
  settle,
  tipFactor,
} from "./fares.ts";
import { ItemSystem, ParcelField, parcelTarget, type ItemContext } from "./items.ts";
import {
  shiftWalletRef,
  type AdBonusIssuer,
  type ShiftOutcome,
  type ShiftSink,
} from "./progress.ts";
import {
  canBePoached,
  canPoach,
  carriesArrested,
  carriesHotPotato,
  carriesRobber,
  carriesTourists,
  carriesVip,
  chooseTakedown,
  hasDropoffShield,
  isBashing,
  isBoostAttacking,
  isDropoffShielded,
  isImmune,
  isPoliceCab,
  isTourBus,
  poachableFare,
  ramImpactAt,
  ramPoaches,
  ramShoves,
  rammer,
  type RamImpact,
  type TakedownChoice,
} from "./poaching.ts";
import { PoseHistory } from "./poseHistory.ts";
import { Standings, cabTier, dropOneTier, licenceGrade, streakBonus } from "./rank.ts";
import { RivalDirector } from "./rivalDirector.ts";
import { PartyRound } from "./rounds.ts";
import {
  farthestPoint,
  innerSpawnPoints,
  pickClusterSpawn,
  selectClusterCenters,
} from "./spawns.ts";
import { ShortcutTracker } from "./shortcuts.ts";
import { LiveEventDirector, type LiveEventStepOutcome } from "./liveEvents.ts";
import { COMBO_WINDOW_SECONDS, TipTracker, fareComboMultiplier, type TipAward } from "./tips.ts";
import { SpatialGrid } from "./spatialGrid.ts";

const COLLIDE_GRID_CELL = 32;

const SHIFT_SPAWN_EDGE_MARGIN = 150;
const CONTESTED_PICKUP_RADIUS = 60;
const CROWD_RADIUS = 150;
const TIP_STATS: Partial<Record<TipKind, StatKey>> = {
  drift: "drifts",
  nearMiss: "closeShaves",
  air: "airTimes",
  stunt: "airTimes",
  smash: "smashes",
};

const SMASH_REFILL_COOLDOWN_SECONDS = 1;
const CLOCK_EPSILON = 1e-6;
export const RATING_LIMITS: readonly { rating: FareRating; minTimeLeft: number }[] = [
  { rating: "speedy", minTimeLeft: 0.5 },
  { rating: "normal", minTimeLeft: 0.2 },
];
export interface CityRuntime {
  id: CityId;
  data: CityData;
  events: readonly CityEvent[];
  network: RoadNetwork;
  graph: RoadGraph;
  dropoffs: readonly (Vec2 | null)[];
  fareTimes: FareTimes;
  hotspots: readonly string[];
  approaches: readonly ViewpointApproach[];
  coinSites: readonly CoinSite[];
}

export function createCityRuntime(
  id: CityId,
  base: CityData,
  events: readonly CityEvent[] = [],
): CityRuntime {
  const data = applyCityEvents(withFlatBridgesDemoted(base), events);
  const world = new CollisionWorld(data);
  const graph = new RoadGraph(
    data.roads,
    (x, y, radius) =>
      x < data.bounds.minX ||
      x > data.bounds.maxX ||
      y < data.bounds.minY ||
      y > data.bounds.maxY ||
      world.isBlocked(x, y, radius) ||
      world.isInWater(x, y),
  );
  const dropoffs = dropoffPoints(data, world, graph);
  return {
    id,
    data,
    events,
    network: new RoadNetwork(
      data.roads,
      [...data.props.filter(isBlockade), ...trafficCuts(events)],
      events,
      data.bounds,
    ),
    graph,
    dropoffs,
    fareTimes: new FareTimes(graph, data.spawnPoints, dropoffs),
    hotspots: CITY_HOTSPOTS[id],
    approaches: viewpointApproaches(
      data,
      graph,
      dropoffs,
      LANDMARK_VIEWPOINTS[id] ?? LANDMARK_VIEWPOINTS[levelDataId(id)] ?? [],
    ),
    coinSites: coinSites(data, world),
  };
}

// contract — party mode
// Present only on a party round's World; public worlds never set it, and every rule below is
// off without it. One Simulation runs exactly one party round.
// - join() does not begin a shift. Each cab, human or bot, waits on its own spread-out spawn
//   point, held still with inputs ignored, until the GO tick set by startRound().
// - At the GO tick every waiting cab begins a shift of roundSeconds on that same tick.
// - startShift messages are ignored: a human's shift never restarts. Bots restart as in public.
// - A human whose clock runs out is banked as usual (shiftOver event), then benched: parked
//   still and off the road, out of every collision, pickup, parcel, coin, item and poach. Its
//   CarView reads onShift false, parked true. A benched human still counts as in the world.
// - Placement payout is never paid (shiftPayout gets rank 0). Grade payout, street coins and
//   mission rewards pay as in public. Every ShiftOutcome from this Simulation has party true.
// - botTarget comes from partyBotTarget(settings.bots, map) and is the total cab count, as in
//   public.
// - sharedClock: every listed human's clock reads roundSeconds minus the time since GO (with
//   the final 5 displayed seconds stretched progressively over 7.0 real seconds). Drop-offs add
//   no time, splashes cost none, and everyone stops together at zero. Bots keep personal clocks.
export interface PartyMode {
  roundSeconds: number;
  hardCapSeconds: number;
  countdownSeconds: number;
  sharedClock: boolean;
  liveEvents?: boolean;
}

export interface HotShiftMode {
  day: string;
  seed: number;
}

export interface SimulationOptions {
  city: CityRuntime;
  shifts: ShiftSink;
  adBonus?: AdBonusIssuer;
  random?: () => number;
  botTarget?: number;
  mood?: CityMood;
  party?: PartyMode;
  hotShift?: HotShiftMode;
  chaosOrbBots?: boolean;
}

export interface RoundStanding {
  id: string;
  money: number;
  fares: number;
  grade: LicenceGrade;
}

export interface RoundResult {
  reason: RoundEndReason;
  standings: RoundStanding[];
}

export function rateFare(timeLeft: number, timeLimit: number): FareRating {
  const left = timeLeft / timeLimit;
  return RATING_LIMITS.find((limit) => left > limit.minTimeLeft)?.rating ?? "slow";
}

interface Obstacle {
  key: string;
  car: CarBody;
  body: BodyShape;
}

function touchedTraffic(collided: ReadonlySet<string>): boolean {
  return [...collided].some((key) => key.startsWith("traffic:"));
}

const STILL_STEP: StepResult = {
  hitWall: false,
  splashed: false,
  launched: false,
  landed: false,
  airTime: 0,
  smashed: [],
  driftBoost: 0,
  stuntStarted: null,
  stuntCompleted: null,
  stuntLanding: 0,
  stuntSloppy: false,
  stuntsLanded: 0,
};

function mergeSteps(first: StepResult, second: StepResult): StepResult {
  return {
    hitWall: first.hitWall || second.hitWall,
    splashed: first.splashed || second.splashed,
    launched: first.launched || second.launched,
    landed: first.landed || second.landed,
    airTime: Math.max(first.airTime, second.airTime),
    smashed: [...first.smashed, ...second.smashed],
    driftBoost: Math.max(first.driftBoost, second.driftBoost) as DriftBoostTier,
    stuntStarted: second.stuntStarted ?? first.stuntStarted,
    stuntCompleted: second.stuntCompleted ?? first.stuntCompleted,
    stuntLanding: Math.max(first.stuntLanding, second.stuntLanding) as StuntLandingTier,
    stuntSloppy: first.stuntSloppy || second.stuntSloppy,
    stuntsLanded: Math.max(first.stuntsLanded, second.stuntsLanded),
  };
}

interface BankedShift {
  grade: LicenceGrade;
  rank: number;
  ranked: number;
  payout: number;
  firstShiftBonus?: number;
  coinBoostBonus?: number;
  hotShift?: HotShiftShiftSummary;
  outcome?: ShiftOutcome;
}

interface StreetTrap {
  id: number;
  kind: TrapKind;
  owner: number;
  x: number;
  y: number;
  expiresAt: number;
  charges: number;
  cabHits: Map<number, number>;
  trafficHits: Map<number, number>;
}

interface CabMotionSegment extends SweptCarPose {
  vx: number;
  vy: number;
  dt: number;
  boostAttack: boolean;
  viewTick?: number;
}

interface SegmentHit {
  contact: SweptCarContact;
  uGlobal: number;
  aSeg: CabMotionSegment;
  bSeg: CabMotionSegment;
  aSlice: SweptCarPose;
  bSlice: SweptCarPose;
  subDt: number;
}

const TRAP_TRAFFIC_COOLDOWN_SECONDS = 2;
const WING_SHOVE_COOLDOWN_SECONDS = 0.45;
const BOT_EMOTE_COOLDOWN_SECONDS = 5.5;

export class Simulation implements ItemContext {
  tick = 0;
  now = 0;
  readonly customers: CustomerPool;
  readonly parcels: ParcelField;
  readonly coins: CoinField;
  readonly items: ItemSystem;
  readonly standings = new Standings();
  readonly traffic: Traffic;
  readonly world: CollisionWorld;
  private readonly liveEvent: LiveEventDirector;
  private readonly corridor: CorridorDirector;
  private readonly rivalDirector = new RivalDirector();
  private readonly chaosOrb: ChaosOrbDirector;
  private readonly packCenters: Vec2[];
  private nextPackCenter = 0;
  private restores: { index: number; at: number }[] = [];
  private midasDrops: { x: number; y: number; owner: number; expiresAt: number; money: number }[] =
    [];
  private traps: StreetTrap[] = [];
  private nextTrapId = 1;
  private wingShoves = new Map<string, number>();
  private pairPhases = new Map<number, number>();
  private cabMotion = new Map<number, CabMotionSegment[]>();
  private readonly poseHistory = new PoseHistory();
  private readonly byId = new Map<string, Cab>();
  private readonly byNet = new Map<number, Cab>();
  private readonly pilots = new Map<number, BotPilot>();
  private readonly random: () => number;
  private readonly shiftSpawns: Vec2[];
  private readonly hotShiftSpawn: Vec2 | null = null;
  private readonly botTarget: number;
  private readonly mood: CityMood;
  private readonly chaosOrbBots: boolean;
  private readonly benched = new Set<Cab>();
  private readonly benchedAway = new Set<Cab>();
  private readonly waveFinished = new Map<number, PodiumEntry>();
  private readonly cabGrid = new SpatialGrid<{ cab: Cab; index: number }>(COLLIDE_GRID_CELL);
  private readonly trafficGrid = new SpatialGrid<TrafficCar>(COLLIDE_GRID_CELL);
  private round: PartyRound | null = null;
  private roundEnd: number = realSecondsRemaining(PUBLIC_ROUND.seconds);
  private nextNet = 1;
  private planSlots = 0;
  private nextQuakeTremorAt = Infinity;
  private events: GameEvent[] = [];

  constructor(private readonly options: SimulationOptions) {
    this.random = options.hotShift
      ? mulberry32(options.hotShift.seed)
      : (options.random ?? Math.random);
    this.botTarget = options.hotShift ? 0 : (options.botTarget ?? WORLD_BOT_FILL);
    this.mood = options.mood ?? "sunny";
    this.chaosOrbBots = options.chaosOrbBots ?? process.env.CHAOS_ORB_BOTS_ENABLED !== "false";
    const { data, hotspots } = options.city;
    this.customers = new CustomerPool(
      data,
      options.city.dropoffs,
      hotspots,
      this.random,
      options.city.approaches,
    );
    this.parcels = new ParcelField(resolveParcelSpots(data), this.random);
    const hotspotSpots = data.landmarks
      .filter((landmark) => hotspots.includes(landmark.id))
      .map((landmark) => landmark.position);
    this.coins = new CoinField(options.city.coinSites, hotspotSpots, this.random);
    this.shiftSpawns = innerSpawnPoints(
      mainStreetSpawns(data.spawnPoints, data.roads),
      data.bounds,
      SHIFT_SPAWN_EDGE_MARGIN,
    );
    if (options.hotShift) {
      const spawnRand = mulberry32((options.hotShift.seed ^ 0x9e3779b9) >>> 0);
      this.hotShiftSpawn = this.shiftSpawns[Math.floor(spawnRand() * this.shiftSpawns.length)] ??
        data.spawnPoints[0] ?? [0, 0];
    }
    this.items = new ItemSystem(this);
    this.world = new CollisionWorld(data);
    this.traffic = new Traffic(options.city.network, TRAFFIC_MAX_CARS, this.random, this.world);
    const liveEventsEnabled = options.party ? options.party.liveEvents === true : !options.hotShift;
    const liveEventStartSeconds = options.party
      ? Math.min(
          LIVE_EVENT_CONFIG.startAtSeconds,
          Math.max(12, Math.round(options.party.roundSeconds / 3)),
        )
      : LIVE_EVENT_CONFIG.startAtSeconds;
    this.liveEvent = new LiveEventDirector(
      options.city,
      liveEventsEnabled,
      this.random,
      liveEventStartSeconds,
    );
    const useWaveOrbSchedule =
      !options.party || (options.party.liveEvents === true && options.party.roundSeconds >= 180);
    this.corridor = new CorridorDirector(
      options.city,
      !options.party && !options.hotShift,
      this.random,
    );
    this.packCenters = this.corridor.enabled
      ? selectClusterCenters(
          [...this.corridor.clusterHubPositions(), ...this.shiftSpawns],
          PACK_START.maxClusters,
          PACK_START.minClusterSpacing,
        )
      : [];
    this.chaosOrb = new ChaosOrbDirector({ ...options.city, data }, this.random, {
      botsCanClaim: this.chaosOrbBots,
      scheduleSeconds: useWaveOrbSchedule
        ? [CHAOS_ORB_CONFIG.firstSpawnAtSeconds, CHAOS_ORB_CONFIG.secondSpawnAtSeconds]
        : undefined,
    });
    this.balanceBots();
    this.refill();
  }

  get roundElapsed(): number {
    return this.now;
  }

  private isPublicRound(): boolean {
    return !this.options.party;
  }

  private isSharedClock(cab: Cab): boolean {
    return this.isPublicRound() || this.sharesClock(cab);
  }

  private inRushHour(cab: Cab): boolean {
    return cab.onShift && cab.timeLeft <= RUSH_HOUR.seconds;
  }

  activeLiveEvent(): LiveEventView | null {
    return this.liveEvent.view(this.now, {
      fugitives: this.fugitiveViews(),
      hotPotatoes: this.hotPotatoCarrierViews(),
      tourBuses: this.tourBusLoadViews(),
      activePoliceCount: this.activePoliceCount(),
    });
  }

  forceLiveEvent(kind: LiveEventKind): boolean {
    const outcome = this.liveEvent.forceStart(
      kind,
      this.now,
      this.customers.stopPositions,
      this.activeCabCount(),
    );
    if (!outcome) return false;
    this.onLiveEventTransition(outcome);
    return true;
  }

  private activeCabCount(): number {
    let active = 0;
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked) active++;
    }
    return Math.max(1, active > 0 ? active : this.byNet.size);
  }

  private activePoliceCount(): number {
    let count = 0;
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked && isPoliceCab(cab)) count++;
    }
    return count;
  }

  private botPoliceCount(): number {
    let count = 0;
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot && cab.onShift && !cab.parked && isPoliceCab(cab)) count++;
    }
    return count;
  }

  private botRobberCount(): number {
    let count = 0;
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot && cab.onShift && !cab.parked && carriesRobber(cab)) count++;
    }
    return count;
  }

  private botTourBusCount(): number {
    let count = 0;
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot && cab.onShift && !cab.parked && isTourBus(cab)) count++;
    }
    return count;
  }

  private activeBotCount(): number {
    let count = 0;
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot && cab.onShift && !cab.parked) count++;
    }
    return count;
  }

  private hasActiveTourBuses(): boolean {
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked && isTourBus(cab)) return true;
    }
    return false;
  }

  private hasActiveEventChase(): boolean {
    if (this.hasActiveFugitives()) return true;
    if (this.hotPotatoCarrierViews().length > 0) return true;
    if (this.hasActiveTourBuses()) return true;
    return this.customers.all.some((c) => c.role === "hotPotato" && c.carried !== null);
  }

  private hasActiveFugitives(): boolean {
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked && carriesRobber(cab)) return true;
    }
    return false;
  }

  private fugitiveViews(): FugitiveView[] {
    const out: FugitiveView[] = [];
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked && carriesRobber(cab)) {
        out.push({ net: cab.net, x: cab.car.x, y: cab.car.y });
      }
    }
    return out;
  }

  private hotPotatoCarrierViews(): HotPotatoCarrierView[] {
    const out: HotPotatoCarrierView[] = [];
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked) continue;
      const pushIfHot = (fare: Fare | null) => {
        if (!fare || fare.role !== "hotPotato") return;
        const passes = fare.hotPotatoPasses ?? 0;
        out.push({
          net: cab.net,
          x: cab.car.x,
          y: cab.car.y,
          passes,
          jackpot: hotPotatoJackpot(passes),
          item: fare.hotPotatoItem ?? "minister",
        });
      };
      pushIfHot(cab.fare);
      for (const queued of cab.fareQueue) pushIfHot(queued);
    }
    return out;
  }

  private tourBusLoadViews(): TourBusLoadView[] {
    const out: TourBusLoadView[] = [];
    for (const cab of this.byNet.values()) {
      if (cab.onShift && !cab.parked && isTourBus(cab) && cab.tourDestinations.length > 0) {
        out.push({ net: cab.net, count: cab.tourDestinations.length });
      }
    }
    return out;
  }

  activeChaosOrb(): ChaosOrbView | null {
    return this.chaosOrb.view(this.now);
  }

  get humans(): number {
    let count = 0;
    for (const cab of this.byId.values()) if (!cab.profile.bot) count++;
    return count;
  }

  cabs(): Iterable<Cab> {
    return this.byNet.values();
  }

  cab(net: number): Cab | undefined {
    return this.byNet.get(net);
  }

  find(id: string): Cab | undefined {
    return this.byId.get(id);
  }

  roster(): RosterEntry[] {
    return [...this.byNet.values()].map((cab) => this.rosterEntry(cab));
  }

  join(profile: CabProfile): Cab {
    const cab: Cab = {
      net: this.nextNet++,
      profile,
      spec: CARS[profile.car],
      car: createCarState([0, 0]),
      input: { ...IDLE_INPUT },
      inputs: new InputQueue(),
      lastInputSeq: 0,
      lastStep: STILL_STEP,
      parked: false,
      parkedSeconds: 0,
      onShift: false,
      timeLeft: 0,
      shiftSeconds: 0,
      money: 0,
      wallet: 0,
      stats: emptyShiftStats(),
      mission: null,
      sessionShift: 0,
      carryingSeconds: 0,
      contestedPickups: 0,
      crowdTotal: 0,
      crowdSamples: 0,
      streak: 0,
      fare: null,
      fareQueue: [],
      tips: new TipTracker(
        COMBO_WINDOW_SECONDS +
          (CARS[profile.car].perk?.id === "comboCaddy" ? CAB_PERKS.comboCaddyWindowBonus : 0),
      ),
      shortcuts: this.shortcutTracker(profile),
      item: null,
      itemRequested: false,
      bashRequested: false,
      bashViewTick: undefined,
      bashCooldownUntil: -Infinity,
      bashActiveUntil: -Infinity,
      bashTargetNet: null,
      bashDirX: 0,
      bashDirY: 0,
      bashSlingshot: false,
      draftCharge: 0,
      draftLeaderNet: null,
      effects: [],
      vaultSlam: false,
      vaultLaunched: false,
      lastPinballTipAt: -Infinity,
      forcedPinballUntil: -Infinity,
      bumperHits: new Map(),
      ankleBiteHits: new Map(),
      lastPoachedAt: -Infinity,
      lastPoachAt: -Infinity,
      boostAttackUntil: -Infinity,
      lastSmashRefillAt: -Infinity,
      lastMidasDropAt: -Infinity,
      lastDriftArcAt: -Infinity,
      lastDriftZapAt: -Infinity,
      lastEmoteAt: -Infinity,
      tubeExpress: null,
      revengeTarget: null,
      revengeUntil: -Infinity,
      firstShiftEligible: Boolean(profile.firstShiftEligible),
      coinBoostShifts: profile.coinBoostShifts ?? 0,
      rep: profile.rep ?? 0,
      hotShiftMedals: new Set(profile.hotShiftMedals ?? []),
      tourDestinations: [],
      tourSights: new Map(),
    };
    this.byId.set(profile.id, cab);
    this.byNet.set(cab.net, cab);
    if (profile.bot) this.pilots.set(cab.net, new BotPilot(this.random));
    if (this.options.party) {
      this.placeApart(cab);
    } else {
      this.beginShift(cab, displaySecondsRemaining(Math.max(0, this.roundEnd - this.now)));
      if (!profile.bot && profile.startItem) {
        cab.item = profile.startItem;
      }
      if (
        !profile.bot &&
        !this.options.hotShift &&
        this.now >= PUBLIC_ROUND.hotDropThresholdSeconds &&
        this.now < this.roundEnd
      ) {
        cab.car.nitro = 1;
      }
    }
    this.events.push({ kind: "joined", net: cab.net, player: this.rosterEntry(cab) });
    if (!profile.bot) this.balanceBots();
    return cab;
  }

  park(id: string): void {
    const cab = this.byId.get(id);
    if (!cab) return;
    if (this.benched.has(cab)) this.benchedAway.add(cab);
    cab.parked = true;
    cab.parkedSeconds = 0;
    cab.input = { ...IDLE_INPUT, handbrake: true };
    cab.inputs.clear();
  }

  resume(id: string): Cab | null {
    const cab = this.byId.get(id);
    if (!cab || !cab.parked) return null;
    if (this.benched.has(cab)) {
      this.benchedAway.delete(cab);
    } else {
      cab.parked = false;
      cab.input = { ...IDLE_INPUT };
    }
    cab.inputs.clear();
    cab.lastInputSeq = 0;
    return cab;
  }

  leave(id: string): void {
    const cab = this.byId.get(id);
    if (!cab) return;
    const finished = this.benched.has(cab);
    if (cab.onShift) this.bank(cab, false);
    this.byId.delete(id);
    this.byNet.delete(cab.net);
    this.pilots.delete(cab.net);
    this.benched.delete(cab);
    this.benchedAway.delete(cab);
    this.events.push({ kind: "left", net: cab.net });
    if (cab.profile.bot) return;
    this.balanceBots();
    if (!finished) this.abandonIfDeserted();
  }

  applyInput(id: string, message: InputMessage): void {
    const cab = this.byId.get(id);
    if (!cab || cab.parked || this.held) return;
    cab.inputs.push(message);
  }

  requestItem(id: string): void {
    const cab = this.byId.get(id);
    if (cab && !cab.parked) cab.itemRequested = true;
  }

  requestBash(id: string, viewTick?: number): void {
    const cab = this.byId.get(id);
    if (!cab || !cab.onShift || cab.parked || this.benched.has(cab)) return;
    cab.bashRequested = true;
    cab.bashViewTick = viewTick;
  }

  requestEmote(id: string, emote: QuickChatId): void {
    const cab = this.byId.get(id);
    if (!cab || cab.parked) return;
    const onPodium = !cab.onShift && this.isPodiumWinner(cab.net);
    if (!cab.onShift && !onPodium) return;
    const cooldown = onPodium ? PODIUM_EMOTE_COOLDOWN_SECONDS : QUICK_CHAT_COOLDOWN_SECONDS;
    if (this.now - cab.lastEmoteAt < cooldown) return;
    if (
      cab.profile.ownedEmotes &&
      QUICK_CHAT_MAP[emote].price > 0 &&
      !cab.profile.ownedEmotes.includes(emote)
    ) {
      return;
    }
    cab.lastEmoteAt = this.now;
    this.events.push({ kind: "emote", net: cab.net, emote });
  }

  isPodiumWinner(net: number): boolean {
    if (!this.isPublicRound() || !this.waveFinished.has(net)) return false;
    const cab = this.byNet.get(net);
    if (cab?.onShift) return false;
    return this.publicPodium().some((entry) => entry.net === net);
  }

  private emitBotEmote(cab: Cab, emote: QuickChatId, chance = 1): void {
    if (!cab.profile.bot || !cab.onShift || cab.parked) return;
    if (this.now - cab.lastEmoteAt < BOT_EMOTE_COOLDOWN_SECONDS) return;
    const roll = (((this.tick * 1103515245 + cab.net * 12345) >>> 16) % 100) / 100;
    if (chance < 1 && roll >= chance) return;
    cab.lastEmoteAt = this.now;
    this.events.push({ kind: "emote", net: cab.net, emote });
  }

  devPower(
    id: string,
    action: "grant" | "trigger" | "clear" | "fillNitro" | "spawnOrb" | "triggerOrb",
    item?: ItemId,
    orb?: ChaosOrbKind,
  ): boolean {
    const cab = this.byId.get(id);
    if (!cab || !cab.onShift || cab.parked) return false;
    switch (action) {
      case "grant":
        if (!item) return false;
        cab.item = item;
        this.events.push({ kind: "parcel", net: cab.net, item });
        return true;
      case "trigger":
        if (!item) return false;
        cab.item = item;
        cab.itemRequested = true;
        return true;
      case "clear":
        cab.effects = [];
        cab.item = null;
        cab.bashRequested = false;
        cab.bashViewTick = undefined;
        cab.bashCooldownUntil = -Infinity;
        cab.bashActiveUntil = -Infinity;
        cab.bashTargetNet = null;
        cab.bashSlingshot = false;
        cab.draftCharge = 0;
        cab.draftLeaderNet = null;
        cab.vaultSlam = false;
        cab.tubeExpress = null;
        cab.tourDestinations = [];
        cab.tourSights.clear();
        this.traps = [];
        this.midasDrops = [];
        this.wingShoves.clear();
        this.pairPhases.clear();
        this.cabMotion.clear();
        this.poseHistory.clear();
        this.chaosOrb.clear(this.now);
        this.resetChaosWorld();
        return true;
      case "fillNitro":
        cab.car.nitro = 1;
        return true;
      case "spawnOrb": {
        if (!orb) return false;
        this.resetChaosWorld();
        const spawned = this.chaosOrb.forceSpawn(orb, this.now, [cab.car.x, cab.car.y]);
        if (!spawned) return false;
        this.events.push({
          kind: "chaosOrbSpawned",
          orb: spawned.orb,
          landmark: spawned.landmark,
        });
        return true;
      }
      case "triggerOrb": {
        if (!orb) return false;
        this.resetChaosWorld();
        const claim = this.chaosOrb.forceClaim(
          orb,
          { net: cab.net, name: cab.profile.name, x: cab.car.x, y: cab.car.y },
          this.now,
        );
        if (!claim) return false;
        cab.money = roundCents(cab.money + claim.bounty);
        cab.car.nitro = 1;
        this.events.push({
          kind: "chaosOrbClaimed",
          net: cab.net,
          orb: claim.orb,
          landmark: claim.landmark,
          bounty: claim.bounty,
          windup: claim.windup,
          claimerName: cab.profile.name,
        });
        return true;
      }
    }
  }

  startShift(id: string): void {
    if (this.options.party) return;
    const cab = this.byId.get(id);
    if (!cab || cab.onShift || cab.profile.testDrive) return;
    const anyHumanActive = [...this.byNet.values()].some(
      (candidate) => !candidate.profile.bot && candidate.onShift,
    );
    if (this.now >= this.roundEnd - CLOCK_EPSILON && !anyHumanActive) {
      this.roundEnd = this.now + realSecondsRemaining(NEXT_SHIFT_SECONDS);
      this.waveFinished.clear();
      this.traps = [];
      this.midasDrops = [];
      this.wingShoves.clear();
      this.pairPhases.clear();
      this.cabMotion.clear();
      this.poseHistory.clear();
      this.liveEvent.reset(this.now);
      this.customers.clearEventCustomers();
      this.corridor.reset(this.now);
      this.rivalDirector.reset();
      this.chaosOrb.reset(this.now);
      this.resetChaosWorld();
    }
    this.beginShift(cab, displaySecondsRemaining(Math.max(0, this.roundEnd - this.now)));
  }

  // contract — startRound
  // Party mode only; throws without it, and throws on a second call. The caller adds every
  // human with World.add() first, then calls this once in the same call stack. Returns the GO
  // tick: the current tick + countdownSeconds * TICK_RATE. Only ids already in the world take
  // part; the caller never adds late joiners to a running round.
  // The round ends once, on the first of:
  // - "clock": every listed human is benched or has left;
  // - "hardCap": the tick reaches GO + hardCapSeconds * TICK_RATE. Humans still on shift are
  //   banked on that tick with their own shiftOver events;
  // - "abandoned": a human who has not finished (still on shift, or waiting for GO) leaves and
  //   fewer than PARTY.minHumans listed humans remain, on shift or benched. A benched human
  //   leaving never abandons. Humans still on shift are banked on that tick.
  // Disconnects: World.disconnect() parks the cab, its clock keeps running, and World.add()
  // within RECONNECT_GRACE_SECONDS resumes it. When the grace runs out the cab leaves, banked
  // with the money it had, and it keeps its row in the standings.
  startRound(humans: readonly string[]): number {
    if (!this.options.party) throw new Error("party mode: off");
    if (this.round) throw new Error("party mode: round already started");
    this.liveEvent.reset(this.now);
    this.customers.clearEventCustomers();
    this.chaosOrb.reset(this.now);
    this.resetChaosWorld();
    this.traps = [];
    this.midasDrops = [];
    this.wingShoves.clear();
    this.cabMotion.clear();
    this.poseHistory.clear();
    const { countdownSeconds, hardCapSeconds } = this.options.party;
    const go = this.tick + Math.round(countdownSeconds * TICK_RATE);
    const listed = [...new Set(humans)].filter((id) => {
      const cab = this.byId.get(id);
      return cab !== undefined && !cab.profile.bot;
    });
    this.round = new PartyRound(go, go + Math.round(hardCapSeconds * TICK_RATE), listed);
    const humansFirst = [
      ...listed.map((id) => this.byId.get(id)!),
      ...[...this.byNet.values()].filter((cab) => cab.profile.bot),
    ];
    const taken: Vec2[] = [];
    for (const cab of humansFirst) taken.push(this.placeAt(cab, taken));
    return go;
  }

  // contract — takeRoundEnd
  // Returns the RoundResult once, on the first call after the round ended, then null. Always
  // null outside party mode. Standings list every listed human that joined the world, bots
  // never, sorted by money desc, then fares desc, then id. World.step() calls it after it has
  // sent that tick's events and snapshots, and passes the result to WorldOptions.onRoundEnd.
  takeRoundEnd(): RoundResult | null {
    return this.round?.take() ?? null;
  }

  step(): GameEvent[] {
    this.tick++;
    this.now += TICK_DT;
    this.planSlots = BOT_PLANS_PER_TICK;
    this.startDueRound();
    if (!this.held) {
      const chaosOutcome = this.chaosOrb.step(this.now);
      if (chaosOutcome) this.onChaosOrbTransition(chaosOutcome);
      const eventOutcome = this.liveEvent.step(
        this.now,
        this.chaosOrb.isBusy(),
        this.customers.stopPositions,
        this.hasActiveEventChase(),
        this.activeCabCount(),
      );
      if (eventOutcome) this.onLiveEventTransition(eventOutcome);
      this.stepEarthquake();
    }
    if (this.corridor.enabled && this.humans > 0) this.relocateIdleBots();
    this.pilotBots();
    for (const cab of this.byNet.values()) this.useRequestedItem(cab);
    for (const cab of this.byNet.values()) this.useRequestedBash(cab);
    this.cabMotion.clear();
    for (const cab of this.byNet.values()) if (this.solid(cab)) this.drive(cab);
    this.stepSlipstream();
    this.updateDropoffShields();
    const escorts: EscortSource[] = [];
    for (const cab of this.byNet.values()) {
      if (
        this.solid(cab) &&
        (hasEffect(cab.effects, "royalEscort") ||
          hasEffect(cab.effects, "sirenPlow") ||
          hasEffect(cab.effects, "policeSiren"))
      ) {
        escorts.push({ x: cab.car.x, y: cab.car.y, heading: cab.car.heading });
      }
    }
    this.traffic.step(
      TICK_DT,
      [...this.byNet.values()].filter((cab) => this.solid(cab)).map((cab) => cab.car),
      escorts,
    );
    this.restoreProps();
    const collisions = this.collide();
    this.stepRoyalEscortWingmen();
    this.stepTraps();
    for (const cab of this.byNet.values()) {
      const collided = collisions.get(cab.net)!;
      this.observeTips(cab, collided);
    }
    this.collectParcels();
    this.collectSirens();
    this.collectBusPortals();
    this.stepTourBusHopOff();
    this.scoopTourists();
    this.stepTourBusSights();
    this.collectChaosOrb();
    this.collectCoins();
    this.stepMidasDrops();
    this.attractCustomers();
    this.items.step(TICK_DT);
    const slowestFirst = [...this.byNet.values()].sort((a, b) => speedOf(a.car) - speedOf(b.car));
    for (const cab of slowestFirst) this.handleFares(cab);
    for (const cab of [...this.byNet.values()]) this.runClocks(cab);
    this.endDueRound();
    if (this.tick % TICK_RATE === 0) this.sampleCrowds();
    this.standings.update(this.byNet.values());
    this.refill();
    this.poseHistory.record(
      this.tick,
      [...this.byNet.values()]
        .filter((cab) => this.solid(cab))
        .map((cab) => ({
          net: cab.net,
          car: cab.car,
          body: applyEffects(cab.spec, IDLE_INPUT, cab.effects).spec,
        })),
    );
    const events = this.events;
    this.events = [];
    return events;
  }

  emit(event: GameEvent): void {
    this.events.push(event);
  }

  vault(cab: Cab): void {
    applyVaultImpulse(cab.car, cab.spec);
    cab.vaultSlam = true;
    cab.vaultLaunched = true;
    cab.boostAttackUntil = this.now + POACH.boostGraceSeconds;
  }

  tubeExpress(cab: Cab): boolean {
    if (!cab.onShift || cab.parked || cab.tubeExpress) return false;
    const target = this.tubeExpressTarget(cab);
    const roadPath = this.options.city.graph.path([cab.car.x, cab.car.y], target);
    const speed = ITEMS.tubeExpress.distance / ITEMS.tubeExpress.seconds;
    let path: Vec2[] | null = null;
    let total = 0;
    if (roadPath && roadPath.length >= 2) {
      const len = pathLength(roadPath);
      const stopBefore = cab.fare ? ITEMS.tubeExpress.minRemaining : 0;
      const clamped = Math.max(0, Math.min(ITEMS.tubeExpress.distance, len - stopBefore));
      if (clamped >= 8) {
        path = roadPath;
        total = clamped;
      }
    }
    if (!path) {
      const fallbackDist = ITEMS.tubeExpress.distance * 0.6;
      path = [
        [cab.car.x, cab.car.y],
        [
          cab.car.x + Math.cos(cab.car.heading) * fallbackDist,
          cab.car.y + Math.sin(cab.car.heading) * fallbackDist,
        ],
      ];
      total = fallbackDist;
    }
    const end = samplePathAt(path, total);
    if (!end) return false;
    const duration = Math.max(0.5, Math.min(ITEMS.tubeExpress.seconds, total / speed));
    cab.tubeExpress = { path, traveled: 0, total, speed };
    addEffect(cab.effects, "tubeExpress", duration);
    cab.car.nitro = Math.min(1, cab.car.nitro + ITEMS.tubeExpress.nitroRefill);
    this.events.push({
      kind: "tubeExpress",
      net: cab.net,
      fromX: cab.car.x,
      fromY: cab.car.y,
      toX: end.point[0],
      toY: end.point[1],
      duration,
    });
    return true;
  }

  dropTrap(cab: Cab, kind: TrapKind): boolean {
    if (!cab.onShift || cab.parked) return false;
    const spec = ITEMS[kind];
    const owned = this.traps.filter((trap) => trap.owner === cab.net && trap.kind === kind);
    if (owned.length >= spec.maxPerCab) {
      const oldest = owned[0]!;
      const idx = this.traps.indexOf(oldest);
      if (idx !== -1) this.traps.splice(idx, 1);
    }
    const x = cab.car.x - Math.cos(cab.car.heading) * spec.dropBehind;
    const y = cab.car.y - Math.sin(cab.car.heading) * spec.dropBehind;
    this.traps.push({
      id: this.nextTrapId++,
      kind,
      owner: cab.net,
      x,
      y,
      expiresAt: this.now + spec.ttlSeconds,
      charges: spec.charges,
      cabHits: new Map(),
      trafficHits: new Map(),
    });
    this.events.push({ kind: "trapPlaced", net: cab.net, trap: kind, x, y });
    return true;
  }

  trapViews(): TrapView[] {
    return this.traps.map(({ id, kind, x, y }) => ({ id, kind, x, y }));
  }

  private tubeExpressTarget(cab: Cab): Vec2 {
    if (cab.fare) {
      return this.options.city.dropoffs[cab.fare.destinationIndex] ?? cab.fare.destination.position;
    }
    if (isTourBus(cab) && cab.tourDestinations.length > 0) {
      let bestStop: Vec2 | undefined;
      let bestDist = Infinity;
      for (const destIdx of cab.tourDestinations) {
        const point = this.options.city.dropoffs[destIdx];
        if (!point) continue;
        const d = Math.hypot(point[0] - cab.car.x, point[1] - cab.car.y);
        if (d < bestDist) {
          bestDist = d;
          bestStop = point;
        }
      }
      if (bestStop) return bestStop;
    }
    const activeEvent = this.liveEvent.activeState();
    if (activeEvent && activeEvent.phase === "active") {
      let bestSite = activeEvent.position;
      let bestDist = Math.hypot(bestSite[0] - cab.car.x, bestSite[1] - cab.car.y);
      for (const site of activeEvent.sites) {
        const d = Math.hypot(site.position[0] - cab.car.x, site.position[1] - cab.car.y);
        if (d < bestDist) {
          bestDist = d;
          bestSite = site.position;
        }
      }
      return bestSite;
    }
    let best: Vec2 | undefined;
    let bestDist = Infinity;
    let bestVip = false;
    for (const customer of this.customers.all) {
      const vip = customer.passenger === "vip";
      const dist = Math.hypot(customer.position[0] - cab.car.x, customer.position[1] - cab.car.y);
      if ((vip && !bestVip) || (vip === bestVip && dist < bestDist)) {
        best = customer.position;
        bestDist = dist;
        bestVip = vip;
      }
    }
    return (
      best ?? [
        cab.car.x + Math.cos(cab.car.heading) * ITEMS.tubeExpress.distance,
        cab.car.y + Math.sin(cab.car.heading) * ITEMS.tubeExpress.distance,
      ]
    );
  }

  private vaultSlam(cab: Cab): void {
    const { slamRadius, slamFling, smashTip } = ITEMS.vault;
    this.radialBlast(cab, slamRadius, slamFling, slamFling * 0.7, smashTip);
  }

  private radialBlast(
    cab: Cab,
    radius: number,
    trafficFlingSpeed: number,
    rivalFlingSpeed: number,
    smashTip: number,
  ): void {
    this.events.push({
      kind: "shockwave",
      net: cab.net,
      x: cab.car.x,
      y: cab.car.y,
      radius,
      cause: "vault",
    });
    for (const trafficCar of this.traffic.cars) {
      const dx = trafficCar.state.x - cab.car.x;
      const dy = trafficCar.state.y - cab.car.y;
      if (Math.hypot(dx, dy) > radius) continue;
      this.traffic.flingOutward(trafficCar, cab.car.x, cab.car.y, trafficFlingSpeed);
      this.paySmashTip(cab, smashTip);
    }
    const broken: number[] = [];
    this.world.smashAt(cab.car.x, cab.car.y, 0, radius, broken);
    const midas = hasEffect(cab.effects, "midas");
    for (const prop of broken) {
      this.restores.push({ index: prop, at: this.now + PROP_RESPAWN_SECONDS });
      this.events.push({ kind: "propBroken", net: cab.net, prop });
      this.paySmashTip(cab, smashTip + (midas ? ITEMS.midas.goldTip : 0));
    }
    if (broken.length > 0 && midas) {
      this.awardMidasCash(cab, ITEMS.midas.smashMoney * broken.length, cab.car.x, cab.car.y);
    }
    if (broken.length > 0 && this.now - cab.lastSmashRefillAt >= SMASH_REFILL_COOLDOWN_SECONDS) {
      this.refillNitro(cab);
      cab.lastSmashRefillAt = this.now;
    }
    for (const rival of this.byNet.values()) {
      if (rival === cab || rival.parked || this.benched.has(rival)) continue;
      const dx = rival.car.x - cab.car.x;
      const dy = rival.car.y - cab.car.y;
      const gap = Math.hypot(dx, dy);
      if (gap > radius) continue;
      const nx = gap > 1e-6 ? dx / gap : 1;
      const ny = gap > 1e-6 ? dy / gap : 0;
      rival.car.vx += nx * rivalFlingSpeed;
      rival.car.vy += ny * rivalFlingSpeed;
    }
  }

  private paySmashTip(cab: Cab, amount: number): void {
    if (!cab.fare || tipFactor(cab.fare) === 0) return;
    this.payFareTip(cab, cab.fare, {
      tip: "smash",
      amount,
      combo: cab.tips.currentCombo(this.now),
    });
  }

  carView(cab: Cab): CarView {
    const { car } = cab;
    return {
      net: cab.net,
      x: car.x,
      y: car.y,
      z: car.z,
      heading: car.heading,
      vx: car.vx,
      vy: car.vy,
      drifting: car.drifting,
      hasFare: cab.fare !== null,
      onShift: cab.onShift,
      parked: cab.parked,
      airborne: car.airborne,
      vip:
        carriesVip(cab) ||
        carriesRobber(cab) ||
        carriesHotPotato(cab) ||
        Boolean(cab.fare?.golden) ||
        cab.fareQueue.some((fare) => Boolean(fare.golden)),
      immune: isImmune(cab, this.now),
      boosting: isBoostAttacking(cab, this.now),
      tier: cabTier(cab.streak),
      effects: cab.effects.map((effect) => effect.kind),
      ...(car.stunt && { stunt: car.stunt }),
    };
  }

  selfState(cab: Cab): SelfState {
    const combo = cab.fare && tipFactor(cab.fare) > 0 ? cab.tips.currentCombo(this.now) : 0;
    const revengeTarget = this.now <= cab.revengeUntil ? cab.revengeTarget : null;
    return {
      net: cab.net,
      timeLeft: cab.timeLeft,
      money: cab.money,
      fares: cab.stats.fares,
      poaches: cab.stats.poaches,
      onShift: cab.onShift,
      fare: cab.fare && {
        customerId: cab.fare.customerId,
        destination: cab.fare.destinationIndex,
        timeLeft: cab.fare.timeLeft,
        timeLimit: cab.fare.timeLimit,
        tips: cab.fare.tips,
        passenger: cab.fare.passenger,
        bonus: cab.fare.bonus,
        stopsLeft: cab.fare.later.length,
        ...(cab.fare.role && { role: cab.fare.role }),
        ...(cab.fare.hotPotatoItem && { hotPotatoItem: cab.fare.hotPotatoItem }),
      },
      ...(cab.fareQueue.length > 0 && {
        queued: cab.fareQueue.map((queued) => ({
          destination: queued.destinationIndex,
          passenger: queued.passenger,
          stops: seatsForFare(queued),
          ...(queued.role && { role: queued.role }),
          ...(queued.hotPotatoItem && { hotPotatoItem: queued.hotPotatoItem }),
        })),
      }),
      item: cab.item,
      effects: cab.effects.map((effect) => ({ ...effect })),
      streak: cab.streak,
      tier: cabTier(cab.streak),
      rank: this.standings.positionOf(cab),
      ranked: this.standings.ranked,
      lastInputSeq: cab.lastInputSeq,
      nitro: cab.car.nitro,
      boosting: cab.car.boosting,
      wallet: cab.wallet,
      ...(combo > 0 && { combo }),
      ...(revengeTarget !== null && { revengeTarget }),
      ...(cab.coinBoostShifts > 0 && { coinBoost: cab.coinBoostShifts }),
      ...(() => {
        const bashCooldown = Math.max(
          0,
          Math.round((cab.bashCooldownUntil - this.now) * 100) / 100,
        );
        return bashCooldown > 0 ? { bashCooldown } : {};
      })(),
      ...(cab.tourDestinations.length > 0 && {
        tourists: cab.tourDestinations.length,
        tourStops: tourStopLoads(cab.tourDestinations),
      }),
      ...(cab.draftCharge > 0 && { draft: Math.round(cab.draftCharge * 100) / 100 }),
      ...(cab.draftLeaderNet !== null && { draftLeader: cab.draftLeaderNet }),
      mission: cab.mission && {
        id: cab.mission.goal.id,
        text: cab.mission.goal.text,
        progress: Math.min(cab.mission.goal.target, advanceGoal(cab.mission.goal, 0, cab.stats)),
        target: cab.mission.goal.target,
        reward: cab.mission.goal.reward,
        done: cab.mission.done,
      },
    };
  }

  private rosterEntry(cab: Cab): RosterEntry {
    const { name, car, persona, body, bot, loadout } = cab.profile;
    const build = encodeBuild(cabBuild(car, body, loadout.cosmetics, loadout.plate));
    return { net: cab.net, name, car, persona, bot, build };
  }

  private podiumEntry(cab: Cab): PodiumEntry {
    const { name, car, persona, body, loadout } = cab.profile;
    const build = encodeBuild(cabBuild(car, body, loadout.cosmetics, loadout.plate));
    return { net: cab.net, name, money: cab.money, car, build, persona };
  }

  private publicPodium(): PodiumEntry[] {
    const entries = new Map<number, PodiumEntry>(this.waveFinished);
    for (const cab of this.byNet.values()) {
      if (cab.onShift) entries.set(cab.net, this.podiumEntry(cab));
    }
    return [...entries.values()].sort((a, b) => b.money - a.money || a.net - b.net).slice(0, 3);
  }

  private get held(): boolean {
    return this.options.party !== undefined && !this.round?.started;
  }

  private solid(cab: Cab): boolean {
    return !this.held && !this.benched.has(cab);
  }

  private placeApart(cab: Cab): void {
    const others = [...this.byNet.values()].filter((other) => other !== cab);
    this.placeAt(
      cab,
      others.map((other) => [other.car.x, other.car.y]),
    );
  }

  private placeAt(cab: Cab, taken: readonly Vec2[]): Vec2 {
    const position = farthestPoint(this.clearSpawns(), taken, this.random) ?? [0, 0];
    cab.car = createCarState(position, this.roadHeading(position), this.world);
    return position;
  }

  private startDueRound(): void {
    const round = this.round;
    if (!round || round.started || this.tick < round.go) return;
    round.started = true;
    this.liveEvent.reset(this.now);
    this.chaosOrb.reset(this.now);
    const seconds = this.options.party!.roundSeconds;
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot || round.isListed(cab.profile.id)) {
        this.beginShift(cab, seconds, [cab.car.x, cab.car.y]);
      }
    }
  }

  private endDueRound(): void {
    const round = this.round;
    if (!round || !round.started || round.over) return;
    const present = this.listedCabs(round);
    if (present.every((cab) => this.benched.has(cab))) round.finish("clock");
    else if (this.tick >= round.end) this.closeRound(round, "hardCap");
  }

  private abandonIfDeserted(): void {
    const round = this.round;
    if (!round || round.over) return;
    if (this.listedCabs(round).length < PARTY.minHumans) this.closeRound(round, "abandoned");
  }

  private closeRound(round: PartyRound, reason: RoundEndReason): void {
    for (const cab of this.listedCabs(round)) if (cab.onShift) this.endShift(cab);
    round.finish(reason);
  }

  private listedCabs(round: PartyRound): Cab[] {
    return round.listed.flatMap((id) => this.byId.get(id) ?? []);
  }

  private bench(cab: Cab): void {
    if (cab.parked) this.benchedAway.add(cab);
    this.benched.add(cab);
    cab.parked = true;
    cab.input = { ...IDLE_INPUT, handbrake: true };
    cab.effects = [];
    cab.draftCharge = 0;
    cab.draftLeaderNet = null;
    cab.bashSlingshot = false;
    const position: Vec2 = [cab.car.x, cab.car.y];
    cab.car = createCarState(position, cab.car.heading, this.world);
  }

  private beginShift(
    cab: Cab,
    seconds: number,
    position = this.hotShiftSpawn ?? this.pickPublicSpawn(cab),
  ): void {
    Object.assign(cab, {
      car: createCarState(position, this.roadHeading(position), this.world),
      onShift: true,
      timeLeft: seconds,
      shiftSeconds: 0,
      money: 0,
      wallet: 0,
      stats: emptyShiftStats(),
      mission: cab.profile.bot
        ? null
        : { goal: pickMission(this.random() * MISSIONS.length), done: false },
      sessionShift: cab.sessionShift + 1,
      carryingSeconds: 0,
      contestedPickups: 0,
      crowdTotal: 0,
      crowdSamples: 0,
      streak: 0,
      fare: null,
      fareQueue: [],
      item: null,
      bashRequested: false,
      bashViewTick: undefined,
      bashCooldownUntil: -Infinity,
      bashActiveUntil: -Infinity,
      bashTargetNet: null,
      bashDirX: 0,
      bashDirY: 0,
      bashSlingshot: false,
      draftCharge: 0,
      draftLeaderNet: null,
      effects: [],
      vaultSlam: false,
      vaultLaunched: false,
      lastPinballTipAt: -Infinity,
      forcedPinballUntil: -Infinity,
      bumperHits: new Map(),
      ankleBiteHits: new Map(),
      lastMidasDropAt: -Infinity,
      lastDriftArcAt: -Infinity,
      lastDriftZapAt: -Infinity,
      lastEmoteAt: -Infinity,
      tubeExpress: null,
      boostAttackUntil: -Infinity,
      revengeTarget: null,
      revengeUntil: -Infinity,
      tourDestinations: [],
      tourSights: new Map(),
    });
    cab.tips.resetCombo();
  }

  private randomShiftSpawn(): Vec2 {
    const spawns = this.clearSpawns();
    return spawns[Math.floor(this.random() * spawns.length)] ?? [0, 0];
  }

  private pickPublicSpawn(cab: Cab): Vec2 {
    if (!this.corridor.enabled || this.packCenters.length === 0) return this.randomShiftSpawn();
    const humanHubs = !cab.profile.bot ? this.corridor.activeHubPositions(this.now) : [];
    const pool = humanHubs.length > 0 ? humanHubs : this.packCenters;
    const center = pool[this.nextPackCenter++ % pool.length]!;
    const taken: Vec2[] = [];
    for (const other of this.byNet.values()) {
      if (other !== cab && other.onShift) taken.push([other.car.x, other.car.y]);
    }
    return (
      pickClusterSpawn(
        this.clearSpawns(),
        center,
        taken,
        PACK_START.clusterRadius,
        PACK_START.minCabSpacing,
        this.random,
      ) ?? this.randomShiftSpawn()
    );
  }

  private relocateIdleBots(): void {
    const bots: Cab[] = [];
    const humans: Cab[] = [];
    for (const cab of this.byNet.values()) {
      if (cab.profile.bot) bots.push(cab);
      else humans.push(cab);
    }
    const orders = this.rivalDirector.planRelocations(
      bots,
      humans,
      this.standings.crown?.net ?? null,
      this.clearSpawns(),
      this.corridor.activeHubPositions(this.now),
      this.now,
      this.random,
    );
    for (const { bot, position } of orders) {
      bot.car = createCarState(position, this.roadHeading(position), this.world);
      this.pilots.get(bot.net)?.resetRoute();
    }
  }

  private clearSpawns(): Vec2[] {
    const clear = this.shiftSpawns.filter(
      (point) => !this.customers.waitingWithin(point, CAB_CLEARANCE),
    );
    return clear.length > 0 ? clear : this.shiftSpawns;
  }

  private balanceBots(): void {
    const wanted = Math.max(0, this.botTarget - this.humans);
    const bots = [...this.byNet.values()].filter((cab) => cab.profile.bot);
    for (let count = bots.length; count < wanted; count++) this.addBot();
    const excess = bots.length - wanted;
    if (excess > 0) {
      const humans = [...this.byNet.values()].filter((cab) => !cab.profile.bot);
      const ordered = this.rivalDirector.selectEvictionOrder(
        bots,
        humans,
        this.standings.crown?.net ?? null,
      );
      for (const bot of ordered.slice(0, excess)) this.leave(bot.profile.id);
    }
  }

  private botName(): string {
    const taken = new Set(
      [...this.byNet.values()].filter((cab) => cab.profile.bot).map((cab) => cab.profile.name),
    );
    let name = randomName(this.random);
    for (let retry = 0; retry < 10 && taken.has(name); retry++) name = randomName(this.random);
    return name;
  }

  private addBot(): void {
    const net = this.nextNet;
    const pick = <T>(items: readonly T[]) => items[Math.floor(this.random() * items.length)]!;
    this.join({
      id: `bot-${net}`,
      name: this.botName(),
      car: pick(CAR_IDS),
      persona: encodePersona(randomPersona(this.random)),
      body: "hackney",
      guest: false,
      bot: true,
      platform: "web",
      loadout: { cosmetics: {} },
    });
  }

  allowedPassengers(_cab: Cab): PassengerKind[] {
    return [...PASSENGER_KINDS];
  }

  private worldAllowedPassengers(): PassengerKind[] | undefined {
    return undefined;
  }

  private botWorld(): BotWorld {
    const activeEvent = this.liveEvent.activeState();
    const hotPotatoNets = this.hotPotatoCarrierViews().map((hp) => hp.net);
    const canBotGrabRobber =
      this.liveEvent.botsCanGrabRobbers(this.now) &&
      this.botRobberCount() < this.liveEvent.botRobberCap();
    const category = activeEvent ? LIVE_EVENTS[activeEvent.kind].category : null;
    return {
      now: this.now,
      graph: this.options.city.graph,
      dropoffs: this.options.city.dropoffs,
      customers: this.customers.all,
      liveEvent:
        activeEvent && activeEvent.phase === "active"
          ? {
              kind: activeEvent.kind,
              position: activeEvent.position,
              sites: activeEvent.sites.map((site) => site.position),
              radius:
                category === "heist"
                  ? LIVE_EVENT_CONFIG.robberRadius
                  : category === "touristFlood"
                    ? LIVE_EVENT_CONFIG.touristRadius
                    : LIVE_EVENT_CONFIG.vipRadius,
              grabEventVips: this.liveEvent.botsCanGrabEventVips(this.now),
              grabRobbers: canBotGrabRobber,
              grabHotPotato: this.liveEvent.botsCanGrabHotPotato(this.now),
              grabTourists:
                this.liveEvent.botsCanGrabTourists(this.now) &&
                this.botTourBusCount() < this.liveEvent.botTourBusCap(this.activeBotCount()),
              hotPotatoNet: hotPotatoNets[0] ?? null,
              hotPotatoNets,
              busPortals: this.liveEvent
                .busPortals(this.now)
                .map((portal): Vec2 => [portal.x, portal.y]),
              tourHubs: this.liveEvent.tourHubs().map((hub) => hub.position),
            }
          : null,
      chaosOrb: this.chaosOrbBots ? this.chaosOrb.raceTarget(this.now) : null,
      crownNet: this.standings.crown?.net ?? null,
      corridorHubs: this.corridor.activeHubPositions(this.now),
      cabs: () => this.byNet.values(),
      takePlanSlot: () => this.planSlots-- > 0,
    };
  }

  private pilotBots(): void {
    if (this.pilots.size === 0 || this.held) return;
    const world = this.botWorld();
    for (const [net, pilot] of this.pilots) {
      const cab = this.byNet.get(net)!;
      if (!cab.onShift && (!this.isPublicRound() || this.now < this.roundEnd - CLOCK_EPSILON)) {
        this.beginShift(
          cab,
          this.isPublicRound()
            ? displaySecondsRemaining(Math.max(0, this.roundEnd - this.now))
            : NEXT_SHIFT_SECONDS,
        );
      }
      const decision = pilot.decide(cab, world, TICK_DT);
      cab.input = decision.input;
      cab.itemRequested = decision.useItem;
      if (decision.useBash) cab.bashRequested = true;
      if (decision.emote) this.emitBotEmote(cab, decision.emote, 1);
    }
  }

  private useRequestedItem(cab: Cab): void {
    if (!cab.itemRequested) return;
    cab.itemRequested = false;
    if (cab.onShift) this.items.use(cab);
  }

  private useRequestedBash(cab: Cab): void {
    if (!cab.bashRequested) return;
    cab.bashRequested = false;
    const viewTick = cab.bashViewTick;
    cab.bashViewTick = undefined;
    if (
      !cab.onShift ||
      cab.parked ||
      this.benched.has(cab) ||
      !canStartBash(cab.car) ||
      cab.tubeExpress
    ) {
      return;
    }
    if (this.now < cab.bashCooldownUntil) return;
    const slingshot = hasEffect(cab.effects, "slingshot");

    const maxLagTicks = Math.round(POACH.maxLagCompSeconds * TICK_RATE);
    const targetTick =
      !cab.profile.bot && viewTick !== undefined && viewTick > 0 && viewTick < this.tick
        ? Math.min(this.tick - 1, Math.max(Math.floor(viewTick), this.tick - maxLagTicks))
        : 0;
    const candidates: BashCandidate[] = [];
    for (const other of this.byNet.values()) {
      if (other === cab || !other.onShift || other.parked || !this.solid(other)) continue;
      let pose = other.car;
      let vel: { vx: number; vy: number } = other.car;
      if (
        targetTick > 0 &&
        !other.lastStep.splashed &&
        !this.poseHistory.teleportedSince(other.net, targetTick, this.tick - 1)
      ) {
        const hist = this.poseHistory.segmentAt(other.net, targetTick);
        if (hist) {
          pose = {
            ...other.car,
            x: hist.pose.x1,
            y: hist.pose.y1,
            z: hist.pose.z1,
            heading: hist.pose.heading1,
          };
          vel = hist;
        }
      }
      const isCrown = this.standings.crown === other;
      const canPoachOther = canPoach(cab, this.now) && canBePoached(other, this.now, isCrown);
      const canShoveOther =
        canPoach(cab, this.now) &&
        !hasEffect(other.effects, "juggernaut") &&
        !hasEffect(other.effects, "kaiju") &&
        !hasEffect(other.effects, "tubeExpress") &&
        !isDropoffShielded(other, this.now);
      const immune =
        (hasEffect(other.effects, "juggernaut") ||
          hasEffect(other.effects, "kaiju") ||
          hasEffect(other.effects, "tubeExpress") ||
          isDropoffShielded(other, this.now)) &&
        !canPoachOther;
      candidates.push({
        net: other.net,
        x: pose.x,
        y: pose.y,
        z: pose.z,
        vx: vel.vx,
        vy: vel.vy,
        vip: carriesVip(other),
        crown: isCrown,
        revenge: cab.revengeTarget === other.net && this.now <= cab.revengeUntil,
        immune,
        canPoach: canPoachOther,
        canShove: canShoveOther,
      });
    }

    const target = selectBashTarget(
      cab.car,
      candidates,
      bashLockRange(cab.spec, slingshot),
      (ax, ay, bx, by) => this.world.sightBlocked(ax, ay, bx, by),
    );
    const [dx, dy] = bashLungeDirection(
      { x: cab.car.x, y: cab.car.y, heading: cab.car.heading, steer: cab.input.steer },
      target,
    );
    applyBashImpulse(cab.car, cab.spec, dx, dy, slingshot);
    cab.bashCooldownUntil = this.now + BASH.cooldownSeconds;
    cab.bashActiveUntil = this.now + BASH.durationSeconds;
    cab.boostAttackUntil = Math.max(cab.boostAttackUntil, this.now + BASH.durationSeconds);
    cab.bashTargetNet = target?.net ?? null;
    cab.bashDirX = dx;
    cab.bashDirY = dy;
    cab.bashSlingshot = slingshot;
    this.events.push({
      kind: "bash",
      net: cab.net,
      ...(target && { target: target.net }),
      x: cab.car.x,
      y: cab.car.y,
      dx,
      dy,
      ...(slingshot && { slingshot: true }),
    });
  }

  private stepSlipstream(): void {
    const leaders: DraftCandidate[] = [];
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked || !this.solid(cab) || cab.car.airborne) continue;
      leaders.push({
        net: cab.net,
        x: cab.car.x,
        y: cab.car.y,
        z: cab.car.z,
        heading: cab.car.heading,
        vx: cab.car.vx,
        vy: cab.car.vy,
        airborne: cab.car.airborne,
        parked: cab.parked,
        onShift: cab.onShift,
      });
    }
    const maxDistSq = SLIPSTREAM.maxDistance * SLIPSTREAM.maxDistance;
    for (const cab of this.byNet.values()) {
      if (
        !cab.onShift ||
        cab.parked ||
        this.benched.has(cab) ||
        cab.tubeExpress ||
        cab.car.airborne ||
        hasEffect(cab.effects, "slingshot") ||
        hasEffect(cab.effects, "spin") ||
        cab.lastStep.hitWall ||
        cab.lastStep.splashed
      ) {
        cab.draftCharge = 0;
        cab.draftLeaderNet = null;
        continue;
      }
      const fwd = forwardSpeedOf(cab.car);
      if (cab.input.throttle <= 0 || fwd < SLIPSTREAM.minSpeed) {
        const { charge } = stepDraftCharge(
          cab.draftCharge,
          false,
          TICK_DT,
          fwd < SLIPSTREAM.minSpeed * 0.7,
        );
        cab.draftCharge = charge;
        cab.draftLeaderNet = null;
        continue;
      }
      const nearby: DraftCandidate[] = [];
      for (const cand of leaders) {
        if (cand.net === cab.net) continue;
        const dx = cand.x - cab.car.x;
        const dy = cand.y - cab.car.y;
        if (dx * dx + dy * dy <= maxDistSq) nearby.push(cand);
      }
      const lock =
        nearby.length > 0
          ? findDraftLeader(cab.car, nearby, (ax, ay, bx, by) =>
              this.world.sightBlocked(ax, ay, bx, by),
            )
          : null;
      const { charge, triggered } = stepDraftCharge(cab.draftCharge, lock !== null, TICK_DT);
      if (triggered && lock !== null) {
        cab.draftCharge = 0;
        cab.draftLeaderNet = null;
        addEffect(cab.effects, "slingshot", SLIPSTREAM.slingshotSeconds);
        applySlingshotImpulse(cab.car, cab.spec);
        cab.boostAttackUntil = Math.max(cab.boostAttackUntil, this.now + POACH.boostGraceSeconds);
        cab.bashCooldownUntil = -Infinity;
        this.events.push({
          kind: "slingshot",
          net: cab.net,
          leader: lock.net,
          x: cab.car.x,
          y: cab.car.y,
        });
        if (cab.fare && tipFactor(cab.fare) > 0) {
          this.payFareTip(cab, cab.fare, cab.tips.pay("slingshot", this.now));
        }
      } else {
        cab.draftCharge = charge;
        cab.draftLeaderNet = lock?.net ?? null;
      }
    }
  }

  private stationarySegment(cab: Cab): CabMotionSegment {
    return {
      x0: cab.car.x,
      y0: cab.car.y,
      z0: cab.car.z,
      heading0: cab.car.heading,
      x1: cab.car.x,
      y1: cab.car.y,
      z1: cab.car.z,
      heading1: cab.car.heading,
      vx: cab.car.vx,
      vy: cab.car.vy,
      dt: 0,
      boostAttack: isBoostAttacking(cab, this.now),
    };
  }

  private drive(cab: Cab): void {
    const due = this.pilots.has(cab.net) ? null : cab.inputs.take();
    if (!due) {
      const { x, y, z, heading } = cab.car;
      cab.lastStep = this.stepCab(cab);
      this.cabMotion.set(
        cab.net,
        cab.lastStep.splashed
          ? [this.stationarySegment(cab)]
          : [
              {
                x0: x,
                y0: y,
                z0: z,
                heading0: heading,
                x1: cab.car.x,
                y1: cab.car.y,
                z1: cab.car.z,
                heading1: cab.car.heading,
                vx: cab.car.vx,
                vy: cab.car.vy,
                dt: TICK_DT,
                boostAttack: isBoostAttacking(cab, this.now),
              },
            ],
      );
      return;
    }
    if (due.length === 0) {
      cab.lastStep = STILL_STEP;
      this.cabMotion.set(cab.net, [this.stationarySegment(cab)]);
      return;
    }
    cab.lastStep = STILL_STEP;
    let segs: CabMotionSegment[] = [];
    for (const { seq, input, viewTick } of due) {
      cab.input = input;
      cab.lastInputSeq = seq;
      const { x, y, z, heading } = cab.car;
      const step = this.stepCab(cab);
      cab.lastStep = mergeSteps(cab.lastStep, step);
      if (step.splashed) {
        segs = [this.stationarySegment(cab)];
      } else {
        segs.push({
          x0: x,
          y0: y,
          z0: z,
          heading0: heading,
          x1: cab.car.x,
          y1: cab.car.y,
          z1: cab.car.z,
          heading1: cab.car.heading,
          vx: cab.car.vx,
          vy: cab.car.vy,
          dt: TICK_DT,
          boostAttack: isBoostAttacking(cab, this.now),
          ...(viewTick !== undefined && { viewTick }),
        });
      }
    }
    this.cabMotion.set(cab.net, segs);
  }

  private stepCab(cab: Cab): StepResult {
    if (cab.tubeExpress) return this.stepTubeExpress(cab);
    const effected = applyEffects(cab.spec, cab.input, cab.effects);
    const mooded = applyMoodPhysics(effected.spec, effected.input, this.mood);
    const { spec, input } = applyPassengerPhysics(mooded.spec, mooded.input, cab.fare?.passenger);
    const { x, y, vx, vy } = cab.car;
    const juggernaut = hasEffect(cab.effects, "juggernaut");
    const heavySmash =
      juggernaut || hasEffect(cab.effects, "kaiju") || hasEffect(cab.effects, "sirenPlow");
    const pinball = hasEffect(cab.effects, "pinball");
    const midas = hasEffect(cab.effects, "midas");
    const royalEscort = hasEffect(cab.effects, "royalEscort");
    const stepInput = {
      ...input,
      ...(this.inStopZone(cab) && { inStopZone: true }),
      ...(isBashing(cab, this.now) && { bashing: true }),
      ...(cab.draftLeaderNet !== null && { drafting: true, draftCharge: cab.draftCharge }),
    };
    const result = stepCar(cab.car, stepInput, spec, this.world, TICK_DT);
    if (result.driftBoost > 0 && cab.fare?.passenger === "drifter") {
      const stacked = recordDriftStack(cab.fare);
      if (stacked) {
        this.events.push({
          kind: "driftStack",
          net: cab.net,
          stacks: stacked.stacks,
          bonus: stacked.bonus,
        });
      }
      const backX = -Math.cos(cab.car.heading);
      const backY = -Math.sin(cab.car.heading);
      for (const rival of this.byNet.values()) {
        if (rival === cab || !rival.onShift || !this.solid(rival) || this.isUnstoppableCab(rival)) {
          continue;
        }
        const dx = rival.car.x - cab.car.x;
        const dy = rival.car.y - cab.car.y;
        if (Math.hypot(dx, dy) > DRIFTER.sparkRadius) continue;
        if (dx * backX + dy * backY < 0) continue;
        const lastSpark = cab.fare.lastDriftSparkAt.get(rival.net) ?? -Infinity;
        if (this.now - lastSpark < DRIFTER.sparkCooldownSeconds) continue;
        cab.fare.lastDriftSparkAt.set(rival.net, this.now);
        addEffect(rival.effects, "soapy", DRIFTER.sparkSoapySeconds);
      }
    }
    const forcedPinball = this.now < cab.forcedPinballUntil;
    if (
      cab.car.boosting ||
      result.driftBoost > 0 ||
      result.stuntLanding > 0 ||
      heavySmash ||
      (pinball && !forcedPinball) ||
      hasEffect(cab.effects, "overdrive") ||
      hasEffect(cab.effects, "slingshot")
    ) {
      cab.boostAttackUntil = this.now + POACH.boostGraceSeconds;
    }
    if (heavySmash && result.smashed.length > 0) {
      cab.car.vx = vx;
      cab.car.vy = vy;
    }
    if (hasEffect(cab.effects, "overdrive")) cab.car.nitro = 1;
    if (pinball && result.hitWall) this.onPinballBounce(cab);
    if (cab.vaultSlam && result.landed) {
      cab.vaultSlam = false;
      this.vaultSlam(cab);
    }
    if (cab.shortcuts) this.runShortcuts(cab, cab.shortcuts, { x, y }, result);
    const smashed = [...result.smashed];
    if (royalEscort) this.sweepRoyalEscortProps(cab, smashed);
    cab.effects = tickEffects(cab.effects, TICK_DT);
    if (smashed.length > 0) this.smash(cab, smashed, midas);
    if (result.splashed) this.splash(cab);
    return result;
  }

  private stepTubeExpress(cab: Cab): StepResult {
    const dash = cab.tubeExpress!;
    const prev = { x: cab.car.x, y: cab.car.y };
    dash.traveled = Math.min(dash.total, dash.traveled + dash.speed * TICK_DT);
    const sample = samplePathAt(dash.path, dash.traveled);
    if (sample) {
      cab.car.x = sample.point[0];
      cab.car.y = sample.point[1];
      cab.car.z = this.world.groundHeight(cab.car.x, cab.car.y, cab.car.z + DECK_STEP);
      cab.car.heading = sample.heading;
      cab.car.vx = Math.cos(sample.heading) * dash.speed;
      cab.car.vy = Math.sin(sample.heading) * dash.speed;
      cab.car.vz = 0;
      cab.car.airborne = false;
      cab.car.drifting = false;
      cab.car.boosting = true;
    }
    cab.boostAttackUntil = this.now + POACH.boostGraceSeconds;
    const smashed: number[] = [];
    this.world.smashAt(cab.car.x, cab.car.y, 0, cab.spec.radius * 1.5, smashed);
    const midas = hasEffect(cab.effects, "midas");
    if (smashed.length > 0) this.smash(cab, smashed, midas);
    const result: StepResult = {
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
    if (cab.shortcuts) this.runShortcuts(cab, cab.shortcuts, prev, result);
    cab.effects = tickEffects(cab.effects, TICK_DT);
    if (dash.traveled >= dash.total - 1e-3 || !hasEffect(cab.effects, "tubeExpress")) {
      const exitSpeed = cab.spec.maxSpeed * ITEMS.tubeExpress.exitSpeedFactor;
      cab.car.vx = Math.cos(cab.car.heading) * exitSpeed;
      cab.car.vy = Math.sin(cab.car.heading) * exitSpeed;
      cab.car.boosting = false;
      cab.tubeExpress = null;
      cab.effects = cab.effects.filter((effect) => effect.kind !== "tubeExpress");
    }
    return result;
  }

  private sweepRoyalEscortProps(cab: Cab, smashed: number[]): void {
    const cos = Math.cos(cab.car.heading);
    const sin = Math.sin(cab.car.heading);
    const seen = new Set(smashed);
    const wing = new Array<number>();
    for (const side of [-1, 1]) {
      const wx =
        cab.car.x - cos * ITEMS.royalEscort.wingBack - sin * ITEMS.royalEscort.wingSide * side;
      const wy =
        cab.car.y - sin * ITEMS.royalEscort.wingBack + cos * ITEMS.royalEscort.wingSide * side;
      wing.length = 0;
      this.world.smashAt(wx, wy, 0, cab.spec.radius, wing);
      for (const prop of wing) {
        if (seen.has(prop)) continue;
        seen.add(prop);
        smashed.push(prop);
      }
    }
  }

  private stepRoyalEscortWingmen(): void {
    for (const cab of this.byNet.values()) {
      if (!this.solid(cab) || !hasEffect(cab.effects, "royalEscort")) continue;
      const cos = Math.cos(cab.car.heading);
      const sin = Math.sin(cab.car.heading);
      const wingReach = ITEMS.royalEscort.wingRadius;
      for (const side of [-1, 1]) {
        const wx =
          cab.car.x - cos * ITEMS.royalEscort.wingBack - sin * ITEMS.royalEscort.wingSide * side;
        const wy =
          cab.car.y - sin * ITEMS.royalEscort.wingBack + cos * ITEMS.royalEscort.wingSide * side;
        this.trafficGrid.query3x3(wx, wy, (trafficCar) => {
          if (Math.abs(cab.car.z - trafficCar.state.z) > VERTICAL_CLEARANCE) return;
          if ((trafficCar.knock?.lift ?? 0) > TRAFFIC_CONTACT_BODY.airborne) return;
          const dist = Math.hypot(trafficCar.state.x - wx, trafficCar.state.y - wy);
          if (dist > wingReach + TRAFFIC_BODY.radius) return;
          this.traffic.flingOutward(trafficCar, wx, wy, ITEMS.royalEscort.trafficFling);
          this.paySmashTip(cab, ITEMS.juggernaut.smashTip);
        });
        this.cabGrid.query3x3(wx, wy, ({ cab: rival }) => {
          if (rival === cab || !this.solid(rival)) return;
          if (Math.abs(cab.car.z - rival.car.z) > VERTICAL_CLEARANCE) return;
          if (
            hasEffect(rival.effects, "juggernaut") ||
            hasEffect(rival.effects, "kaiju") ||
            hasEffect(rival.effects, "tubeExpress")
          ) {
            return;
          }
          const dist = Math.hypot(rival.car.x - wx, rival.car.y - wy);
          if (dist > wingReach + rival.spec.radius) return;
          const pairKey = `${cab.net}:${rival.net}`;
          if (this.now < (this.wingShoves.get(pairKey) ?? -Infinity)) return;
          this.wingShoves.set(pairKey, this.now + WING_SHOVE_COOLDOWN_SECONDS);
          const nx = dist > 1e-6 ? (rival.car.x - wx) / dist : -sin * side;
          const ny = dist > 1e-6 ? (rival.car.y - wy) / dist : cos * side;
          rival.car.vx += nx * ITEMS.royalEscort.rivalShove;
          rival.car.vy += ny * ITEMS.royalEscort.rivalShove;
        });
      }
    }
  }

  private stepTraps(): void {
    this.traps = this.traps.filter((trap) => trap.expiresAt > this.now && trap.charges > 0);
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const trap = this.traps[i]!;
      const spec = ITEMS[trap.kind];
      let triggered = false;
      this.cabGrid.query3x3(trap.x, trap.y, ({ cab }) => {
        if (triggered || trap.charges <= 0) return;
        if (cab.net === trap.owner || !cab.onShift || !this.solid(cab)) return;
        if (this.now < (trap.cabHits.get(cab.net) ?? -Infinity)) return;
        if (
          hasEffect(cab.effects, "juggernaut") ||
          hasEffect(cab.effects, "kaiju") ||
          hasEffect(cab.effects, "tubeExpress")
        ) {
          return;
        }
        if (Math.hypot(cab.car.x - trap.x, cab.car.y - trap.y) > spec.radius + cab.spec.radius) {
          return;
        }
        if (trap.kind === "oilSlick") {
          addEffect(cab.effects, "oily", ITEMS.oilSlick.oilySeconds);
        } else {
          cab.car.vz = Math.max(cab.car.vz, ITEMS.rocketSpring.launchVz);
          cab.car.airborne = true;
          cab.car.airTime = Math.max(cab.car.airTime, TICK_DT);
          cab.car.vx += Math.cos(cab.car.heading) * ITEMS.rocketSpring.forwardKick;
          cab.car.vy += Math.sin(cab.car.heading) * ITEMS.rocketSpring.forwardKick;
        }
        trap.cabHits.set(cab.net, this.now + TRAP_TRAFFIC_COOLDOWN_SECONDS);
        trap.charges--;
        triggered = true;
        const owner = this.byNet.get(trap.owner);
        const bonus = owner && owner.onShift ? spec.prankBonus : 0;
        if (owner && bonus > 0) owner.money = roundCents(owner.money + bonus);
        this.events.push({
          kind: "trapHit",
          net: cab.net,
          owner: trap.owner,
          trap: trap.kind,
          x: trap.x,
          y: trap.y,
          bonus,
        });
      });
      if (trap.charges <= 0) {
        this.traps.splice(i, 1);
        continue;
      }
      this.trafficGrid.query3x3(trap.x, trap.y, (trafficCar) => {
        if ((trafficCar.knock?.lift ?? 0) > TRAFFIC_CONTACT_BODY.airborne) return;
        if (this.now < (trap.trafficHits.get(trafficCar.id) ?? -Infinity)) return;
        if (
          Math.hypot(trafficCar.state.x - trap.x, trafficCar.state.y - trap.y) >
          spec.radius + TRAFFIC_BODY.radius
        ) {
          return;
        }
        trap.trafficHits.set(trafficCar.id, this.now + TRAP_TRAFFIC_COOLDOWN_SECONDS);
        if (trap.kind === "oilSlick") {
          this.traffic.flingOutward(trafficCar, trap.x, trap.y, 12);
        } else {
          this.traffic.flingOutward(trafficCar, trap.x, trap.y, 18);
          if (trafficCar.knock) {
            trafficCar.knock.rise = Math.max(trafficCar.knock.rise, ITEMS.rocketSpring.trafficRise);
          }
        }
      });
    }
  }

  private onPinballBounce(cab: Cab): void {
    if (this.now - cab.lastPinballTipAt < PINBALL_EFFECT.tipCooldownSeconds) return;
    cab.lastPinballTipAt = this.now;
    this.events.push({ kind: "pinballBounce", net: cab.net, x: cab.car.x, y: cab.car.y });
    if (this.now < cab.forcedPinballUntil) return;
    if (cab.fare && tipFactor(cab.fare) > 0) {
      this.payFareTip(cab, cab.fare, cab.tips.pay("pinball", this.now));
    }
  }

  private pinballDeflect(cab: Cab, fromX: number, fromY: number): void {
    const dx = cab.car.x - fromX;
    const dy = cab.car.y - fromY;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 1e-6 ? dx / dist : -Math.cos(cab.car.heading);
    const ny = dist > 1e-6 ? dy / dist : -Math.sin(cab.car.heading);
    const dot = cab.car.vx * nx + cab.car.vy * ny;
    if (dot < 0) {
      cab.car.vx -= (1 + PINBALL_EFFECT.wallRestitution) * dot * nx;
      cab.car.vy -= (1 + PINBALL_EFFECT.wallRestitution) * dot * ny;
    }
    const maxSpeed = cab.spec.maxSpeed * PINBALL_EFFECT.maxBounceSpeedFactor;
    const speed = Math.hypot(cab.car.vx, cab.car.vy);
    if (speed > 1e-3) {
      const target = Math.min(maxSpeed, Math.max(PINBALL_EFFECT.minBounceSpeed, speed));
      const scale = target / speed;
      cab.car.vx *= scale;
      cab.car.vy *= scale;
    } else {
      cab.car.vx = nx * PINBALL_EFFECT.minBounceSpeed;
      cab.car.vy = ny * PINBALL_EFFECT.minBounceSpeed;
    }
    cab.car.heading = Math.atan2(cab.car.vy, cab.car.vx);
    if (this.now >= cab.forcedPinballUntil) {
      cab.car.nitro = Math.min(1, cab.car.nitro + PINBALL_EFFECT.nitroRefill);
    }
  }

  private smash(cab: Cab, props: number[], midas = false): void {
    for (const index of props) {
      this.restores.push({ index, at: this.now + PROP_RESPAWN_SECONDS });
    }
    for (const prop of props) this.events.push({ kind: "propBroken", net: cab.net, prop });
    if (this.now - cab.lastSmashRefillAt >= SMASH_REFILL_COOLDOWN_SECONDS) {
      this.refillNitro(cab);
      cab.lastSmashRefillAt = this.now;
    }
    if (midas) {
      this.awardMidasCash(cab, ITEMS.midas.smashMoney * props.length, cab.car.x, cab.car.y);
    }
    if (!cab.fare || tipFactor(cab.fare) === 0) return;
    const award = cab.tips.pay("smash", this.now);
    const boosted = midas
      ? { ...award, amount: roundCents(award.amount + ITEMS.midas.goldTip * props.length) }
      : award;
    this.payFareTip(cab, cab.fare, boosted);
  }

  private shortcutTracker(profile: CabProfile): ShortcutTracker | null {
    const { shortcuts } = this.options.city.data;
    return profile.bot || !shortcuts?.length ? null : new ShortcutTracker(shortcuts);
  }

  private runShortcuts(
    cab: Cab,
    tracker: ShortcutTracker,
    previous: { x: number; y: number },
    result: StepResult,
  ): void {
    const completed = tracker.step({
      previous,
      car: cab.car,
      now: this.now,
      splashed: result.splashed,
      smashed: result.smashed.length > 0,
    });
    for (const shortcut of completed) {
      const fare = cab.fare;
      if (!fare || tipFactor(fare) === 0 || !tracker.claim(fare, shortcut, this.now)) continue;
      this.refillNitro(cab);
      this.payFareTip(cab, fare, cab.tips.pay("shortcut", this.now), shortcut);
    }
  }

  private restoreProps(): void {
    if (this.restores.length === 0 || this.restores[0]!.at > this.now) return;
    const due = this.restores.filter((restore) => restore.at <= this.now);
    this.restores = this.restores.filter((restore) => restore.at > this.now);
    for (const { index } of due) {
      this.world.restoreProp(index);
      this.events.push({ kind: "propRestored", prop: index });
    }
  }

  private splash(cab: Cab): void {
    const position = this.nearestSpawnPoint(cab.car);
    cab.car = createCarState(position, this.roadHeading(position), this.world);
    cab.vaultSlam = false;
    cab.vaultLaunched = false;
    cab.bashRequested = false;
    cab.bashViewTick = undefined;
    cab.bashActiveUntil = -Infinity;
    cab.bashTargetNet = null;
    cab.bashSlingshot = false;
    cab.draftCharge = 0;
    cab.draftLeaderNet = null;
    cab.tubeExpress = null;
    cab.effects = cab.effects.filter((effect) => effect.kind !== "tubeExpress");
    if (cab.onShift) {
      if (this.isSharedClock(cab)) {
        if (cab.fare) cab.fare.timeLeft = Math.max(0, cab.fare.timeLeft - SPLASH_PENALTY_SECONDS);
      } else {
        cab.timeLeft = Math.max(0, cab.timeLeft - SPLASH_PENALTY_SECONDS);
      }
    }
    cab.tips.resetCombo();
    this.events.push({ kind: "splash", net: cab.net });
    this.emitBotEmote(cab, (this.tick + cab.net) % 2 === 0 ? "rip" : "sorry", 0.85);
  }

  private collide(): Map<number, Set<string>> {
    const collisions = new Map<number, Set<string>>();
    const cabs = [...this.byNet.values()];
    for (const cab of cabs) collisions.set(cab.net, new Set());
    const masses = new Map(
      cabs.map((cab) => [cab.net, applyEffects(cab.spec, IDLE_INPUT, cab.effects).spec]),
    );
    this.cabGrid.clear();
    for (let i = 0; i < cabs.length; i++) {
      const cab = cabs[i]!;
      if (this.solid(cab)) this.cabGrid.insert(cab.car.x, cab.car.y, { cab, index: i });
    }
    this.trafficGrid.clear();
    for (const trafficCar of this.traffic.cars) {
      this.trafficGrid.insert(trafficCar.state.x, trafficCar.state.y, trafficCar);
    }

    for (const [key, until] of this.pairPhases) {
      if (this.now >= until) this.pairPhases.delete(key);
    }

    const hits: {
      a: Cab;
      b: Cab;
      aBody: BodyShape & { mass: number };
      bBody: BodyShape & { mass: number };
      hit: SegmentHit;
    }[] = [];

    for (let i = 0; i < cabs.length; i++) {
      const a = cabs[i]!;
      if (!this.solid(a)) continue;
      const ax0 = a.car.x;
      const ay0 = a.car.y;
      const aBody = masses.get(a.net)!;
      const aSegs = this.motionOf(a);
      this.cabGrid.query3x3(ax0, ay0, ({ cab: b, index: j }) => {
        if (j <= i) return;
        if (this.isPairPhased(a.net, b.net)) return;
        const bBody = masses.get(b.net)!;
        const hit = this.earliestSegmentContact(
          aSegs,
          aBody,
          this.motionOf(b),
          bBody,
          0,
          VERTICAL_CLEARANCE,
        );
        if (hit) hits.push({ a, b, aBody, bBody, hit });
      });
    }

    hits.sort((x, y) => x.hit.uGlobal - y.hit.uGlobal || x.a.net - y.a.net || x.b.net - y.b.net);

    const modifiedCabs = new Set<number>();
    const resolvedPairs = new Set<number>();

    for (const { a, b, aBody, bBody, hit } of hits) {
      if (this.isPairPhased(a.net, b.net)) continue;
      const recheck = modifiedCabs.has(a.net) || modifiedCabs.has(b.net);
      const aPose = recheck ? this.stationaryPose(a) : hit.aSlice;
      const bPose = recheck ? this.stationaryPose(b) : hit.bSlice;
      const resolveDt = recheck ? 0 : hit.subDt;
      const aPre = { vx: a.car.vx, vy: a.car.vy };
      const bPre = { vx: b.car.vx, vy: b.car.vy };
      const { x: ax, y: ay } = a.car;
      const { x: bx, y: by } = b.car;
      const contact = this.bumpSwept(a, b, aPose, bPose, masses, resolveDt);
      if (!contact) continue;
      const aPinball = hasEffect(a.effects, "pinball");
      const bPinball = hasEffect(b.effects, "pinball");
      this.world.resolveShore(a.car, ax, ay, aBody.radius, aPinball);
      this.world.resolveWalls(a.car, aBody.radius, ax, ay, aPinball);
      this.world.resolveShore(b.car, bx, by, bBody.radius, bPinball);
      this.world.resolveWalls(b.car, bBody.radius, bx, by, bPinball);
      modifiedCabs.add(a.net);
      modifiedCabs.add(b.net);
      resolvedPairs.add(this.pairKey(a.net, b.net));
      collisions.get(a.net)!.add(`cab:${b.net}`);
      collisions.get(b.net)!.add(`cab:${a.net}`);

      if (this.shouldResolveBashClash(a, b)) {
        this.resolveBashClash(a, b, contact.nx, contact.ny, masses);
      } else {
        const takedown = chooseTakedown(a, b, contact, aPre, bPre, this.now, this.standings.crown);
        if (takedown) {
          const attackerPre = takedown.attacker === a ? aPre : bPre;
          const victimPre = takedown.victim === a ? aPre : bPre;
          this.executeTakedown(
            takedown.attacker,
            takedown.victim,
            takedown.kind,
            takedown.impact,
            attackerPre,
            victimPre,
          );
        } else {
          const { attacker, victim } = rammer(a, b, this.now);
          const [aPoseAt, bPoseAt, attackerPre, victimPre, nx, ny] =
            attacker === a
              ? [contact.aAt, contact.bAt, aPre, bPre, contact.nx, contact.ny]
              : [contact.bAt, contact.aAt, bPre, aPre, -contact.nx, -contact.ny];
          const impact = ramImpactAt(aPoseAt, attackerPre, bPoseAt, victimPre, nx, ny);
          if (impact.closing > 4) {
            const alt = (this.tick + victim.net) % 10 < 7;
            this.emitBotEmote(victim, alt ? "beep" : "sorry", 0.45);
            this.emitBotEmote(
              attacker,
              (this.tick + attacker.net) % 2 === 0 ? "sorry" : "laugh",
              0.3,
            );
          }
        }
      }
      const aPuntsB =
        hasEffect(a.effects, "superBumper") &&
        inFrontArc(a.car.x, a.car.y, a.car.heading, b.car.x, b.car.y) &&
        this.now >= (a.bumperHits.get(b.net) ?? -Infinity);
      const bPuntsA =
        hasEffect(b.effects, "superBumper") &&
        inFrontArc(b.car.x, b.car.y, b.car.heading, a.car.x, a.car.y) &&
        this.now >= (b.bumperHits.get(a.net) ?? -Infinity);
      const punted = new Set<number>();
      for (const [triggered, cab, other, cabPre, otherTriggered] of [
        [aPuntsB, a, b, aPre, bPuntsA],
        [bPuntsA, b, a, bPre, aPuntsB],
      ] as const) {
        if (!triggered) continue;
        cab.bumperHits.set(other.net, this.now + ITEMS.superBumper.hitCooldownSeconds);
        if (!otherTriggered) {
          cab.car.vx = cabPre.vx;
          cab.car.vy = cabPre.vy;
        }
        const dx = other.car.x - cab.car.x;
        const dy = other.car.y - cab.car.y;
        const dist = Math.hypot(dx, dy);
        const rx = dist > 1e-6 ? dx / dist : Math.cos(cab.car.heading);
        const ry = dist > 1e-6 ? dy / dist : Math.sin(cab.car.heading);
        const dirX = rx + Math.cos(cab.car.heading) * 0.5;
        const dirY = ry + Math.sin(cab.car.heading) * 0.5;
        const dirLen = Math.hypot(dirX, dirY) || 1;
        other.car.vx = (dirX / dirLen) * ITEMS.superBumper.rivalPuntSpeed;
        other.car.vy = (dirY / dirLen) * ITEMS.superBumper.rivalPuntSpeed;
        other.car.vz = Math.max(other.car.vz, ITEMS.superBumper.rivalLaunchVz);
        other.car.airborne = true;
        other.car.airTime = Math.max(other.car.airTime, TICK_DT);
        addEffect(other.effects, "pinball", ITEMS.superBumper.bouncySeconds);
        other.forcedPinballUntil = Math.max(
          other.forcedPinballUntil,
          this.now + ITEMS.superBumper.bouncySeconds,
        );
        const bonus = cab.onShift ? ITEMS.superBumper.puntBonus : 0;
        if (bonus > 0) cab.money = roundCents(cab.money + bonus);
        this.events.push({
          kind: "bumperPunt",
          net: cab.net,
          victim: other.net,
          x: other.car.x,
          y: other.car.y,
          bonus,
        });
        punted.add(other.net);
      }
      for (const [cab, other, triggered, hadPinball] of [
        [a, b, aPuntsB, aPinball],
        [b, a, bPuntsA, bPinball],
      ] as const) {
        if (triggered || punted.has(cab.net)) continue;
        if (
          hasEffect(cab.effects, "rc") &&
          this.now >= (cab.ankleBiteHits.get(other.net) ?? -Infinity)
        ) {
          cab.ankleBiteHits.set(other.net, this.now + ITEMS.rc.ankleBiteCooldownSeconds);
          addEffect(other.effects, "spin", ITEMS.rc.ankleBiteSpinSeconds);
          const money = cab.onShift ? ITEMS.rc.ankleBiteMoney : 0;
          const coins = cab.onShift ? ITEMS.rc.ankleBiteCoins : 0;
          if (money > 0) cab.money = roundCents(cab.money + money);
          if (coins > 0) this.earnCoins(cab, coins);
          cab.car.nitro = Math.min(1, cab.car.nitro + ITEMS.rc.ankleBiteNitro);
          const dx = cab.car.x - other.car.x;
          const dy = cab.car.y - other.car.y;
          const dist = Math.hypot(dx, dy);
          const nx = dist > 1e-6 ? dx / dist : -Math.cos(cab.car.heading);
          const ny = dist > 1e-6 ? dy / dist : -Math.sin(cab.car.heading);
          cab.car.vx = nx * ITEMS.rc.ankleBiteBounceSpeed;
          cab.car.vy = ny * ITEMS.rc.ankleBiteBounceSpeed;
          this.events.push({ kind: "spun", net: other.net, cause: "ankleBite" });
          this.events.push({
            kind: "ankleBite",
            net: cab.net,
            victim: other.net,
            x: other.car.x,
            y: other.car.y,
            money,
            coins,
          });
        }
        if (!hadPinball) continue;
        this.pinballDeflect(cab, other.car.x, other.car.y);
        this.onPinballBounce(cab);
      }
    }

    const maxLagTicks = Math.round(POACH.maxLagCompSeconds * TICK_RATE);
    for (const a of cabs) {
      if (!this.solid(a) || !canPoach(a, this.now)) continue;
      const aSegs = modifiedCabs.has(a.net) ? [this.stationarySegment(a)] : this.motionOf(a);
      if (!isBoostAttacking(a, this.now) && !aSegs.some((seg) => seg.boostAttack)) continue;
      const aBody = masses.get(a.net)!;
      for (const b of cabs) {
        if (b === a || !this.solid(b)) continue;
        const pair = this.pairKey(a.net, b.net);
        if (resolvedPairs.has(pair) || this.isPairPhased(a.net, b.net)) continue;
        const isCrown = this.standings.crown === b;
        const poachable = canBePoached(b, this.now, isCrown);
        const bashingA = isBashing(a, this.now);
        const shoveable =
          (bashingA ||
            (isBoostAttacking(a, this.now) && (carriesTourists(b) || carriesHotPotato(a)))) &&
          b.onShift &&
          !b.parked &&
          !hasEffect(b.effects, "juggernaut") &&
          !hasEffect(b.effects, "kaiju") &&
          !hasEffect(b.effects, "tubeExpress") &&
          !isDropoffShielded(b, this.now) &&
          (bashingA || this.now - b.lastPoachedAt >= POACH.victimCooldownSeconds);
        if (!poachable && !shoveable) continue;

        let chosen: TakedownChoice | null = null;
        let clashContact: { nx: number; ny: number } | null = null;
        const bSegs = modifiedCabs.has(b.net) ? [this.stationarySegment(b)] : this.motionOf(b);
        const slackHit = this.earliestSegmentContact(
          aSegs,
          aBody,
          bSegs,
          masses.get(b.net)!,
          POACH.attackHitboxSlack,
          VERTICAL_CLEARANCE,
        );
        if (
          slackHit &&
          !this.world.sightBlocked(
            slackHit.contact.aAt.x,
            slackHit.contact.aAt.y,
            slackHit.contact.bAt.x,
            slackHit.contact.bAt.y,
          )
        ) {
          if (this.shouldResolveBashClash(a, b)) {
            clashContact = { nx: slackHit.contact.nx, ny: slackHit.contact.ny };
          } else {
            chosen = chooseTakedown(
              a,
              b,
              slackHit.contact,
              slackHit.aSeg,
              slackHit.bSeg,
              this.now,
              this.standings.crown,
            );
          }
        }

        if (!chosen && !clashContact && !a.profile.bot) {
          for (const seg of aSegs) {
            if (!seg.boostAttack || seg.viewTick === undefined || seg.viewTick <= 0) continue;
            if (seg.viewTick >= this.tick) continue;
            const targetTick = Math.min(
              this.tick - 1,
              Math.max(seg.viewTick, this.tick - maxLagTicks),
            );
            if (targetTick <= 0) continue;
            if (
              b.lastStep.splashed ||
              this.poseHistory.teleportedSince(b.net, targetTick, this.tick - 1)
            ) {
              continue;
            }
            const hist = this.poseHistory.segmentAt(b.net, targetTick);
            if (!hist) continue;
            const contact = sweptCarContact(
              seg,
              aBody,
              hist.pose,
              hist.body,
              POACH.attackHitboxSlack,
              VERTICAL_CLEARANCE,
            );
            if (!contact) continue;
            if (
              this.world.sightBlocked(contact.aAt.x, contact.aAt.y, contact.bAt.x, contact.bAt.y)
            ) {
              continue;
            }
            if (this.shouldResolveBashClash(a, b)) {
              clashContact = { nx: contact.nx, ny: contact.ny };
              break;
            }
            const impact = ramImpactAt(contact.aAt, seg, contact.bAt, hist, contact.nx, contact.ny);
            const kind = ramPoaches(a, b, impact, this.now, isCrown)
              ? "poach"
              : ramShoves(a, b, impact, this.now)
                ? "shove"
                : null;
            if (kind) {
              chosen = { attacker: a, victim: b, kind, impact };
              break;
            }
          }
        }

        if (clashContact) {
          resolvedPairs.add(pair);
          collisions.get(a.net)!.add(`cab:${b.net}`);
          collisions.get(b.net)!.add(`cab:${a.net}`);
          this.resolveBashClash(a, b, clashContact.nx, clashContact.ny, masses);
          continue;
        }
        if (!chosen) continue;
        resolvedPairs.add(pair);
        collisions.get(a.net)!.add(`cab:${b.net}`);
        collisions.get(b.net)!.add(`cab:${a.net}`);
        const attackerPre = { vx: chosen.attacker.car.vx, vy: chosen.attacker.car.vy };
        const victimPre = { vx: chosen.victim.car.vx, vy: chosen.victim.car.vy };
        this.executeTakedown(
          chosen.attacker,
          chosen.victim,
          chosen.kind,
          chosen.impact,
          attackerPre,
          victimPre,
        );
      }
    }

    for (let i = 0; i < cabs.length; i++) {
      const a = cabs[i]!;
      if (!this.solid(a)) continue;
      const ax0 = a.car.x;
      const ay0 = a.car.y;
      this.trafficGrid.query3x3(ax0, ay0, (trafficCar) => {
        if (hasEffect(a.effects, "overdrive") || hasEffect(a.effects, "hyperGrip")) return;
        if (Math.abs(a.car.z - trafficCar.state.z) > VERTICAL_CLEARANCE) return;
        const { x, y, vx, vy } = a.car;
        const body = masses.get(a.net)!;
        const flingMult = a.fare?.passenger === "menace" ? MENACE.knockFlingMultiplier : 1;
        if (!this.traffic.hit(trafficCar, a.car, body, flingMult)) return;
        if (hasEffect(a.effects, "tubeExpress")) {
          this.traffic.flingOutward(trafficCar, x, y, ITEMS.tubeExpress.trafficFling);
          a.car.x = x;
          a.car.y = y;
          a.car.vx = vx;
          a.car.vy = vy;
          this.paySmashTip(a, ITEMS.juggernaut.smashTip);
          return;
        }
        if (hasEffect(a.effects, "juggernaut") || hasEffect(a.effects, "kaiju")) {
          this.traffic.flingOutward(trafficCar, x, y, HEAVY_TRAFFIC_FLING_SPEED);
          a.car.vx = vx;
          a.car.vy = vy;
          this.paySmashTip(a, ITEMS.juggernaut.smashTip);
          return;
        }
        if (
          hasEffect(a.effects, "superBumper") &&
          inFrontArc(x, y, a.car.heading, trafficCar.state.x, trafficCar.state.y)
        ) {
          this.traffic.flingOutward(trafficCar, x, y, ITEMS.superBumper.trafficFling);
          a.car.vx = vx;
          a.car.vy = vy;
          this.paySmashTip(a, ITEMS.superBumper.smashTip);
          return;
        }
        if (
          hasEffect(a.effects, "sirenPlow") ||
          hasEffect(a.effects, "policeSiren") ||
          hasEffect(a.effects, "tourBus")
        ) {
          const fling = hasEffect(a.effects, "sirenPlow")
            ? SIREN_PLOW_FLING_SPEED
            : hasEffect(a.effects, "policeSiren")
              ? POLICE_SIREN_FLING_SPEED
              : TOUR_BUS_FLING_SPEED;
          this.traffic.flingOutward(trafficCar, x, y, fling);
          a.car.vx = vx;
          a.car.vy = vy;
          this.paySmashTip(a, ITEMS.juggernaut.smashTip);
          return;
        }
        if (hasEffect(a.effects, "pinball")) {
          this.traffic.flingOutward(trafficCar, x, y, PINBALL_EFFECT.trafficFling);
          this.pinballDeflect(a, trafficCar.state.x, trafficCar.state.y);
          this.world.resolveShore(a.car, x, y, body.radius);
          this.onPinballBounce(a);
          return;
        }
        this.world.resolveShore(a.car, x, y, body.radius);
        collisions.get(a.net)!.add(`traffic:${trafficCar.id}`);
        if (a.fare && recordWreck(a.fare, trafficCar.id, this.now)) {
          const combo = a.tips.advanceCombo(this.now);
          a.car.nitro = Math.min(1, a.car.nitro + MENACE.knockNitroRefill);
          this.events.push({
            kind: "wreck",
            net: a.net,
            amount: MENACE.knockMoney,
            bonus: a.fare.bonus,
            combo,
          });
        }
      });
    }
    return collisions;
  }

  private executeTakedown(
    attacker: Cab,
    victim: Cab,
    kind: "poach" | "shove",
    impact: RamImpact,
    attackerPre: { vx: number; vy: number },
    victimPre: { vx: number; vy: number },
  ): void {
    const isCrown = this.standings.crown === victim;
    const target = kind === "poach" ? poachableFare(victim, isCrown) : null;
    const policeOnRobber = isPoliceCab(attacker) && target?.role === "robber";
    if (policeOnRobber && (carriesArrested(attacker) || emptySeats(attacker) <= 0)) {
      if (ramShoves(attacker, victim, impact, this.now)) {
        if (!this.interceptRoyalEscort(victim, attacker)) {
          const bashing = isBashing(attacker, this.now);
          this.bashShove(attacker, victim);
          this.applyPlowThrough(attacker, victim, attackerPre, victimPre, bashing);
        }
      }
      return;
    }
    if (this.interceptRoyalEscort(victim, attacker)) return;
    const bashing = isBashing(attacker, this.now);
    if (kind === "poach") {
      if (policeOnRobber) this.arrestRobber(attacker, victim);
      else this.poach(attacker, victim, "ram");
    } else if (carriesTourists(victim)) {
      if (
        isTourBus(attacker) &&
        attacker.tourDestinations.length < LIVE_EVENT_CONFIG.tourBusCapacity
      ) {
        this.stealTourists(attacker, victim);
      } else {
        this.spillTourBus(attacker, victim);
      }
    } else {
      this.bashShove(attacker, victim);
    }
    this.applyPlowThrough(attacker, victim, attackerPre, victimPre, bashing);
  }

  private pairKey(a: number, b: number): number {
    return a < b ? a * 1_048_576 + b : b * 1_048_576 + a;
  }

  private isPairPhased(a: number, b: number): boolean {
    const until = this.pairPhases.get(this.pairKey(a, b));
    return until !== undefined && this.now < until;
  }

  private isUnstoppableCab(cab: Cab): boolean {
    return (
      hasEffect(cab.effects, "juggernaut") ||
      hasEffect(cab.effects, "kaiju") ||
      hasEffect(cab.effects, "tubeExpress")
    );
  }

  private shouldResolveBashClash(a: Cab, b: Cab): boolean {
    if (!isBashing(a, this.now) || !isBashing(b, this.now)) return false;
    return this.isUnstoppableCab(a) === this.isUnstoppableCab(b);
  }

  private resolveBashClash(
    a: Cab,
    b: Cab,
    nx: number,
    ny: number,
    masses: Map<number, { radius: number; mass: number }>,
  ): void {
    a.bashActiveUntil = -Infinity;
    b.bashActiveUntil = -Infinity;
    a.bashSlingshot = false;
    b.bashSlingshot = false;
    a.boostAttackUntil = -Infinity;
    b.boostAttackUntil = -Infinity;
    const dx = a.car.x - b.car.x;
    const dy = a.car.y - b.car.y;
    const dist = Math.hypot(dx, dy);
    const sepX = dist > 1e-4 ? dx / dist : -nx;
    const sepY = dist > 1e-4 ? dy / dist : -ny;
    const ax0 = a.car.x;
    const ay0 = a.car.y;
    const bx0 = b.car.x;
    const by0 = b.car.y;
    a.car.vx = sepX * BASH.clashBounceSpeed;
    a.car.vy = sepY * BASH.clashBounceSpeed;
    b.car.vx = -sepX * BASH.clashBounceSpeed;
    b.car.vy = -sepY * BASH.clashBounceSpeed;
    const aBody = masses.get(a.net);
    const bBody = masses.get(b.net);
    if (aBody) {
      this.world.resolveShore(a.car, ax0, ay0, aBody.radius, hasEffect(a.effects, "pinball"));
      this.world.resolveWalls(a.car, aBody.radius, ax0, ay0, hasEffect(a.effects, "pinball"));
    }
    if (bBody) {
      this.world.resolveShore(b.car, bx0, by0, bBody.radius, hasEffect(b.effects, "pinball"));
      this.world.resolveWalls(b.car, bBody.radius, bx0, by0, hasEffect(b.effects, "pinball"));
    }
    this.pairPhases.set(this.pairKey(a.net, b.net), this.now + BASH.clashPhaseSeconds);
    this.events.push({
      kind: "bashClash",
      net: a.net,
      other: b.net,
      x: (a.car.x + b.car.x) / 2,
      y: (a.car.y + b.car.y) / 2,
    });
  }

  private applyPlowThrough(
    attacker: Cab,
    victim: Cab,
    attackerPre: { vx: number; vy: number },
    victimPre: { vx: number; vy: number },
    bash = false,
  ): void {
    const slingshotBash = bash && attacker.bashSlingshot;
    if (bash) {
      attacker.bashActiveUntil = -Infinity;
      attacker.bashSlingshot = false;
    }
    const preSpeed = Math.hypot(attackerPre.vx, attackerPre.vy);
    const dirX = preSpeed > 1e-3 ? attackerPre.vx / preSpeed : Math.cos(attacker.car.heading);
    const dirY = preSpeed > 1e-3 ? attackerPre.vy / preSpeed : Math.sin(attacker.car.heading);
    const retained = Math.max(speedOf(attacker.car), preSpeed * POACH.attackerSpeedRetain);
    attacker.car.vx = dirX * retained;
    attacker.car.vy = dirY * retained;

    const px = -dirY;
    const py = dirX;
    const side =
      (victim.car.x - attacker.car.x) * px + (victim.car.y - attacker.car.y) * py >= 0 ? 1 : -1;
    const retain = bash ? BASH.victimSpeedRetain : POACH.victimSpeedRetain;
    const bashShoveSpeed =
      BASH.victimLateralShove *
      (attacker.spec.perk?.id === "batteringRam" ? BASH.batteringRamShoveFactor : 1);
    const shove = bash
      ? bashShoveSpeed * (slingshotBash ? SLIPSTREAM.slingshotBashShoveFactor : 1)
      : carriesHotPotato(attacker)
        ? LIVE_EVENT_CONFIG.hotPotatoCarrierShove
        : POACH.victimLateralShove;
    let vx = victimPre.vx * retain + px * side * shove;
    let vy = victimPre.vy * retain + py * side * shove;
    const vSpeed = Math.hypot(vx, vy);
    const vCap = bash ? victim.spec.maxSpeed * BASH.victimMaxSpeedFactor : victim.spec.maxSpeed;
    if (vSpeed > vCap && vSpeed > 1e-6) {
      vx = (vx / vSpeed) * vCap;
      vy = (vy / vSpeed) * vCap;
    }
    victim.car.vx = vx;
    victim.car.vy = vy;
    if (bash) {
      victim.car.vz = Math.max(victim.car.vz, BASH.victimHopVz);
      victim.car.airborne = true;
    }
    this.pairPhases.set(this.pairKey(attacker.net, victim.net), this.now + POACH.pairPhaseSeconds);
  }

  private motionOf(cab: Cab): CabMotionSegment[] {
    return this.cabMotion.get(cab.net) ?? [this.stationarySegment(cab)];
  }

  private stationaryPose(cab: Cab): SweptCarPose {
    return {
      x0: cab.car.x,
      y0: cab.car.y,
      z0: cab.car.z,
      heading0: cab.car.heading,
      x1: cab.car.x,
      y1: cab.car.y,
      z1: cab.car.z,
      heading1: cab.car.heading,
    };
  }

  private slicePose(seg: SweptCarPose, u0: number, u1: number): SweptCarPose {
    if (u0 <= 1e-9 && u1 >= 1 - 1e-9) return seg;
    const dh = wrapAngle(seg.heading1 - seg.heading0);
    return {
      x0: seg.x0 + (seg.x1 - seg.x0) * u0,
      y0: seg.y0 + (seg.y1 - seg.y0) * u0,
      z0: seg.z0 + (seg.z1 - seg.z0) * u0,
      heading0: seg.heading0 + dh * u0,
      x1: seg.x0 + (seg.x1 - seg.x0) * u1,
      y1: seg.y0 + (seg.y1 - seg.y0) * u1,
      z1: seg.z0 + (seg.z1 - seg.z0) * u1,
      heading1: seg.heading0 + dh * u1,
    };
  }

  private earliestSegmentContact(
    aSegs: readonly CabMotionSegment[],
    aShape: BodyShape,
    bSegs: readonly CabMotionSegment[],
    bShape: BodyShape,
    slack: number,
    zClearance: number,
  ): SegmentHit | null {
    if (aSegs.length === 1 && bSegs.length === 1) {
      const aSeg = aSegs[0]!;
      const bSeg = bSegs[0]!;
      const contact = sweptCarContact(aSeg, aShape, bSeg, bShape, slack, zClearance);
      if (!contact) return null;
      return {
        contact,
        uGlobal: contact.u,
        aSeg,
        bSeg,
        aSlice: aSeg,
        bSlice: bSeg,
        subDt: Math.max(aSeg.dt, bSeg.dt),
      };
    }
    const breaks = [0, 1];
    for (let k = 1; k < aSegs.length; k++) breaks.push(k / aSegs.length);
    for (let m = 1; m < bSegs.length; m++) breaks.push(m / bSegs.length);
    breaks.sort((x, y) => x - y);

    for (let i = 0; i < breaks.length - 1; i++) {
      const t0 = breaks[i]!;
      const t1 = breaks[i + 1]!;
      if (t1 - t0 <= 1e-9) continue;
      const mid = (t0 + t1) / 2;
      const aIdx = Math.min(aSegs.length - 1, Math.floor(mid * aSegs.length));
      const bIdx = Math.min(bSegs.length - 1, Math.floor(mid * bSegs.length));
      const aSeg = aSegs[aIdx]!;
      const bSeg = bSegs[bIdx]!;
      const aSlice = this.slicePose(
        aSeg,
        Math.max(0, t0 * aSegs.length - aIdx),
        Math.min(1, t1 * aSegs.length - aIdx),
      );
      const bSlice = this.slicePose(
        bSeg,
        Math.max(0, t0 * bSegs.length - bIdx),
        Math.min(1, t1 * bSegs.length - bIdx),
      );
      const contact = sweptCarContact(aSlice, aShape, bSlice, bShape, slack, zClearance);
      if (!contact) continue;
      return {
        contact,
        uGlobal: t0 + contact.u * (t1 - t0),
        aSeg,
        bSeg,
        aSlice,
        bSlice,
        subDt: Math.max(aSeg.dt, bSeg.dt) * (t1 - t0),
      };
    }
    return null;
  }

  private bumpSwept(
    a: Cab,
    b: Cab,
    aPose: SweptCarPose,
    bPose: SweptCarPose,
    masses: Map<number, { radius: number; mass: number }>,
    dt: number,
  ): SweptCarContact | null {
    const aHeavy =
      hasEffect(a.effects, "juggernaut") ||
      hasEffect(a.effects, "kaiju") ||
      hasEffect(a.effects, "tubeExpress");
    const bHeavy =
      hasEffect(b.effects, "juggernaut") ||
      hasEffect(b.effects, "kaiju") ||
      hasEffect(b.effects, "tubeExpress");
    if (aHeavy === bHeavy) {
      return resolveSweptCarPair(
        a.car,
        aPose,
        masses.get(a.net)!,
        b.car,
        bPose,
        masses.get(b.net)!,
        dt,
        VERTICAL_CLEARANCE,
      );
    }
    const [heavy, other] = aHeavy ? [a, b] : [b, a];
    const [heavyPose, otherPose] = aHeavy ? [aPose, bPose] : [bPose, aPose];
    const immovable = { radius: masses.get(heavy.net)!.radius, mass: TRAFFIC_BODY.mass };
    const contact = resolveSweptCarPair(
      other.car,
      otherPose,
      masses.get(other.net)!,
      { ...heavy.car },
      heavyPose,
      immovable,
      dt,
      VERTICAL_CLEARANCE,
    );
    if (!contact) return null;
    if (!aHeavy) return contact;
    return {
      ...contact,
      nx: -contact.nx,
      ny: -contact.ny,
      aAt: contact.bAt,
      bAt: contact.aAt,
    };
  }

  private interceptRoyalEscort(victim: Cab, attacker: Cab): boolean {
    if (!hasEffect(victim.effects, "royalEscort")) return false;
    victim.effects = victim.effects.filter((effect) => effect.kind !== "royalEscort");
    const dx = attacker.car.x - victim.car.x;
    const dy = attacker.car.y - victim.car.y;
    const dist = Math.hypot(dx, dy);
    const nx = dist > 1e-6 ? dx / dist : Math.cos(victim.car.heading);
    const ny = dist > 1e-6 ? dy / dist : Math.sin(victim.car.heading);
    attacker.car.vx = nx * ITEMS.royalEscort.bounceSpeed;
    attacker.car.vy = ny * ITEMS.royalEscort.bounceSpeed;
    attacker.bashActiveUntil = -Infinity;
    attacker.boostAttackUntil = -Infinity;
    this.pairPhases.set(this.pairKey(attacker.net, victim.net), this.now + POACH.pairPhaseSeconds);
    addEffect(attacker.effects, "spin", ITEMS.royalEscort.spinSeconds);
    this.events.push({ kind: "spun", net: attacker.net, cause: "royalEscort" });
    this.events.push({
      kind: "escortBurst",
      net: victim.net,
      attacker: attacker.net,
      x: victim.car.x,
      y: victim.car.y,
    });
    return true;
  }

  private bashShove(attacker: Cab, victim: Cab): void {
    if (carriesHotPotato(attacker)) {
      attacker.car.nitro = 1;
      victim.lastPoachedAt = this.now;
    }
    this.events.push({
      kind: "bashShove",
      net: attacker.net,
      victim: victim.net,
    });
    this.emitBotEmote(attacker, "laugh", 0.35);
    this.emitBotEmote(victim, "beep", 0.45);
  }

  private stealTourists(attacker: Cab, victim: Cab): void {
    const stolen = Math.min(
      LIVE_EVENT_CONFIG.tourStealMax,
      victim.tourDestinations.length,
      LIVE_EVENT_CONFIG.tourBusCapacity - attacker.tourDestinations.length,
    );
    if (stolen <= 0) {
      this.spillTourBus(attacker, victim);
      return;
    }
    const taken = victim.tourDestinations.splice(victim.tourDestinations.length - stolen, stolen);
    attacker.tourDestinations.push(...taken);
    victim.tips.resetCombo();
    victim.lastPoachedAt = this.now;
    attacker.lastPoachAt = this.now;
    const award = attacker.tips.pay("poach", this.now);
    const tip = award.amount;
    attacker.money = roundCents(attacker.money + tip);
    attacker.stats.poaches++;
    this.refillNitro(attacker);
    this.rewardTip(attacker, award);
    this.events.push({
      kind: "tourSteal",
      net: attacker.net,
      victim: victim.net,
      stolen: taken.length,
      total: attacker.tourDestinations.length,
      tip,
    });
    this.emitBotEmote(attacker, "yoink", 0.85);
    this.emitBotEmote(victim, "beep", 0.9);
  }

  private spillTourBus(attacker: Cab, victim: Cab): void {
    const money = LIVE_EVENT_CONFIG.tourBusSpillMoney;
    attacker.money = roundCents(attacker.money + money);
    if (victim.tourDestinations.length > 0) {
      const spilledDest = victim.tourDestinations.pop();
      const dx = attacker.car.x - victim.car.x;
      const dy = attacker.car.y - victim.car.y;
      const len = Math.hypot(dx, dy) || 1;
      const dropPos: Vec2 = [
        victim.car.x - (dy / len) * POACH.jumpOutDistance,
        victim.car.y + (dx / len) * POACH.jumpOutDistance,
      ];
      const active = this.liveEvent.activeState();
      const ttl = active ? Math.max(12, active.phaseEndsAt - this.now) : 15;
      this.customers.spawnTouristAt(dropPos, this.now, ttl, victim.net, spilledDest);
    }
    attacker.car.nitro = 1;
    victim.lastPoachedAt = this.now;
    attacker.lastPoachAt = this.now;
    this.events.push({
      kind: "tourSpill",
      net: attacker.net,
      victim: victim.net,
      money,
    });
    this.emitBotEmote(attacker, "yoink", 0.8);
    this.emitBotEmote(victim, "beep", 0.85);
  }

  private poach(attacker: Cab, victim: Cab, cause: "ram"): void {
    const isCrown = this.standings.crown === victim;
    const fare = this.takePoachedFare(victim, isCrown);
    if (!fare) return;
    const isHotPotato = fare.role === "hotPotato";
    const revenge =
      !isHotPotato && attacker.revengeTarget === victim.net && this.now <= attacker.revengeUntil
        ? POACH.revengeBounty
        : 0;
    if (revenge > 0) attacker.revengeTarget = null;
    if (!isHotPotato) {
      victim.revengeTarget = attacker.net;
      victim.revengeUntil = this.now + POACH.revengeWindowSeconds;
    }
    const escalatesHotPotato = isHotPotato && attacker.net !== fare.hotPotatoLastVictim;
    const nextHotPotatoPasses = isHotPotato
      ? Math.min(
          LIVE_EVENT_CONFIG.hotPotatoMaxPasses,
          (fare.hotPotatoPasses ?? 0) + (escalatesHotPotato ? 1 : 0),
        )
      : undefined;
    const nextHotPotatoJackpot =
      nextHotPotatoPasses !== undefined ? hotPotatoJackpot(nextHotPotatoPasses) : undefined;
    const nextTimeLeft = isHotPotato
      ? Math.min(fare.timeLimit, fare.timeLeft + LIVE_EVENT_CONFIG.hotPotatoPassTimeTopUp)
      : fare.timeLeft;
    const instant =
      cause === "ram" &&
      attacker.timeLeft > CLOCK_EPSILON &&
      seatsForFare(fare) <= emptySeats(attacker);
    const priorityBoard = instant && (fare.role === "robber" || isHotPotato);
    const queued = instant && !priorityBoard && attacker.fare !== null;
    let customerId: number;
    if (instant) {
      const boarded: Fare = {
        customerId: fare.customerId,
        destination: fare.destination,
        destinationIndex: fare.destinationIndex,
        distance: fare.distance,
        timeLimit: fare.timeLimit,
        timeLeft: nextTimeLeft,
        tips: 0,
        aboardSeconds: 0,
        passenger: fare.passenger,
        bonus: nextHotPotatoJackpot !== undefined ? nextHotPotatoJackpot : 0,
        later: [...fare.later],
        stops: fare.stops,
        driftStacks: 0,
        knockedTraffic: new Map(),
        lastDriftSparkAt: new Map(),
        ...(fare.role && { role: fare.role }),
        ...(fare.eventKind && { eventKind: fare.eventKind }),
        ...(fare.hotPotatoItem && { hotPotatoItem: fare.hotPotatoItem }),
        ...(nextHotPotatoPasses !== undefined && {
          hotPotatoPasses: nextHotPotatoPasses,
          hotPotatoLastVictim: victim.net,
        }),
        dropoffShieldTriggered: false,
        dropoffShieldUntil: -Infinity,
      };
      if (priorityBoard) {
        if (attacker.fare) attacker.fareQueue.unshift(attacker.fare);
        attacker.fare = boarded;
      } else if (queued) {
        attacker.fareQueue.push(boarded);
      } else {
        attacker.fare = boarded;
      }
      customerId = fare.customerId;
    } else {
      const dx = attacker.car.x - victim.car.x;
      const dy = attacker.car.y - victim.car.y;
      const length = Math.hypot(dx, dy) || 1;
      const position: Vec2 = [
        victim.car.x + (dx / length) * POACH.jumpOutDistance,
        victim.car.y + (dy / length) * POACH.jumpOutDistance,
      ];
      const releasedRole =
        fare.role === "eventVip" || fare.role === "robber" || fare.role === "hotPotato"
          ? fare.role
          : undefined;
      const customer = this.customers.release({
        destination: fare.destination,
        destinationIndex: fare.destinationIndex,
        distance: fare.distance,
        passenger: fare.passenger,
        later: fare.later,
        carried: { timeLimit: fare.timeLimit, timeLeft: nextTimeLeft },
        position,
        reservedFor: attacker.net,
        reservedUntil: this.now + POACH.prioritySeconds,
        ...(releasedRole && { role: releasedRole }),
        ...(fare.eventKind && { eventKind: fare.eventKind }),
        ...(fare.hotPotatoItem && { hotPotatoItem: fare.hotPotatoItem }),
        ...(nextHotPotatoPasses !== undefined && {
          hotPotatoPasses: nextHotPotatoPasses,
          hotPotatoLastVictim: victim.net,
        }),
      });
      customerId = customer.id;
    }
    victim.tips.resetCombo();
    victim.streak = dropOneTier(victim.streak);
    victim.lastPoachedAt = this.now;
    attacker.lastPoachAt = this.now;
    const award = attacker.tips.pay("poach", this.now);
    const tip = award.amount;
    const bounty = isCrown ? POACH.crownBounty : 0;
    attacker.money = roundCents(attacker.money + tip + bounty + revenge);
    this.events.push({
      kind: "poach",
      net: attacker.net,
      victim: victim.net,
      customerId,
      tip,
      bounty,
      cause,
      ...(instant && { instant: true }),
      ...(queued && { queued: true }),
      ...(revenge > 0 && { revenge }),
    });
    if (nextHotPotatoPasses !== undefined && nextHotPotatoJackpot !== undefined) {
      this.events.push({
        kind: "hotPotatoPassed",
        net: attacker.net,
        victim: victim.net,
        passes: nextHotPotatoPasses,
        jackpot: nextHotPotatoJackpot,
        item: fare.hotPotatoItem ?? "minister",
      });
    }
    attacker.stats.poaches++;
    if (priorityBoard && fare.role === "robber") {
      attacker.car.nitro = 1;
      this.grantGetawayGadget(attacker);
    } else {
      this.refillNitro(attacker);
    }
    this.rewardTip(attacker, award);
    this.emitBotEmote(attacker, (this.tick + attacker.net) % 3 === 0 ? "laugh" : "yoink", 0.85);
    this.emitBotEmote(victim, (this.tick + victim.net) % 2 === 0 ? "rip" : "beep", 0.9);
  }

  private arrestRobber(officer: Cab, fugitive: Cab): void {
    const fare = this.takePoachedFare(fugitive, false);
    if (!fare || fare.role !== "robber") return;
    const precinctIndex =
      this.liveEvent.precinctLandmark() ??
      resolvePolicePrecinct(this.options.city, fare.destinationIndex)?.landmark ??
      fare.destinationIndex;
    const precinctPoint = this.options.city.dropoffs[precinctIndex]!;
    const distance = Math.hypot(precinctPoint[0] - officer.car.x, precinctPoint[1] - officer.car.y);
    const limit =
      fareTimeLimit(this.options.city.graph, [officer.car.x, officer.car.y], precinctPoint) *
      PASSENGERS.vip.timeFactor;
    const arrested: Fare = {
      customerId: fare.customerId,
      destination: this.options.city.data.landmarks[precinctIndex]!,
      destinationIndex: precinctIndex,
      distance,
      timeLimit: limit,
      timeLeft: limit,
      tips: 0,
      aboardSeconds: 0,
      passenger: "vip",
      bonus: 0,
      later: [],
      stops: 1,
      driftStacks: 0,
      knockedTraffic: new Map(),
      lastDriftSparkAt: new Map(),
      role: "arrested",
      ...(fare.eventKind && { eventKind: fare.eventKind }),
      dropoffShieldTriggered: false,
      dropoffShieldUntil: -Infinity,
    };
    if (officer.fare) officer.fareQueue.unshift(officer.fare);
    officer.fare = arrested;
    fugitive.tips.resetCombo();
    fugitive.streak = dropOneTier(fugitive.streak);
    fugitive.lastPoachedAt = this.now;
    fugitive.revengeTarget = officer.net;
    fugitive.revengeUntil = this.now + POACH.revengeWindowSeconds;
    officer.lastPoachAt = this.now;
    const tip = LIVE_EVENT_CONFIG.arrestInstantTip;
    officer.money = roundCents(officer.money + tip);
    officer.car.nitro = 1;
    officer.stats.poaches++;
    this.events.push({
      kind: "arrest",
      net: officer.net,
      victim: fugitive.net,
      customerId: fare.customerId,
      precinct: precinctIndex,
      tip,
    });
    this.checkMission(officer);
    this.emitBotEmote(officer, "yoink", 0.9);
    this.emitBotEmote(fugitive, "rip", 0.9);
  }

  private grantGetawayGadget(cab: Cab): void {
    if (cab.item !== null) return;
    const item = GETAWAY_GADGETS[Math.floor(this.random() * GETAWAY_GADGETS.length)]!;
    cab.item = item;
    this.events.push({ kind: "getawayGadget", net: cab.net, item });
  }

  private takePoachedFare(victim: Cab, isCrown: boolean): Fare | null {
    const target = poachableFare(victim, isCrown);
    if (!target) return null;
    if (victim.fare === target) {
      if (victim.fareQueue.length > 0) this.promoteQueuedFare(victim);
      else victim.fare = null;
      return target;
    }
    const index = victim.fareQueue.indexOf(target);
    if (index !== -1) victim.fareQueue.splice(index, 1);
    return target;
  }

  private promoteQueuedFare(cab: Cab): Fare | null {
    const next = cab.fareQueue.shift();
    if (!next) {
      cab.fare = null;
      return null;
    }
    const destinationPoint = this.options.city.dropoffs[next.destinationIndex]!;
    const limit =
      fareTimeLimit(this.options.city.graph, [cab.car.x, cab.car.y], destinationPoint) *
      PASSENGERS[next.passenger].timeFactor;
    next.timeLimit = limit;
    next.timeLeft = limit;
    next.tips = 0;
    if (next.role !== "hotPotato") next.bonus = 0;
    next.driftStacks = 0;
    next.knockedTraffic = new Map();
    next.lastDriftSparkAt = new Map();
    next.dropoffShieldTriggered = false;
    next.dropoffShieldUntil = -Infinity;
    cab.fare = next;
    return next;
  }

  private obstaclesAround(cab: Cab, trafficDistance: number): Obstacle[] {
    const obstacles: Obstacle[] = [];
    const near = (car: CarBody, body: BodyShape, dist: number) => {
      const reach = cab.spec.radius + body.radius + dist;
      return Math.abs(car.x - cab.car.x) < reach && Math.abs(car.y - cab.car.y) < reach;
    };
    for (const other of this.byNet.values()) {
      if (
        other === cab ||
        this.benched.has(other) ||
        !near(other.car, other.spec, TIPS.nearMiss.distance)
      )
        continue;
      obstacles.push({ key: `cab:${other.net}`, car: other.car, body: other.spec });
    }
    for (const { id, state } of this.traffic.cars) {
      const body = trafficBodies(id).heavy;
      if (near(state, body, trafficDistance)) {
        obstacles.push({ key: `traffic:${id}`, car: state, body });
      }
    }
    return obstacles;
  }

  private observeTips(cab: Cab, collided: Set<string>): void {
    const driftStorm = hasEffect(cab.effects, "driftStorm");
    if (
      touchedTraffic(collided) &&
      cab.fare?.passenger !== "menace" &&
      !hasEffect(cab.effects, "juggernaut") &&
      !hasEffect(cab.effects, "overdrive") &&
      !hasEffect(cab.effects, "pinball") &&
      !hasEffect(cab.effects, "rc") &&
      !hasEffect(cab.effects, "superBumper") &&
      !driftStorm
    )
      cab.tips.resetCombo();
    if (driftStorm) {
      cab.tips.holdCombo(this.now);
      if (
        cab.car.drifting &&
        this.now - cab.lastDriftArcAt >= ITEMS.driftStorm.arcCooldownSeconds
      ) {
        this.stepDriftStormArc(cab);
      }
    }
    const trafficDistance =
      TIPS.nearMiss.distance +
      (hasEffect(cab.effects, "royalEscort") ? ITEMS.royalEscort.nearMissBonus : 0);
    const near = new Set<string>();
    for (const { key, car, body } of this.obstaclesAround(cab, trafficDistance)) {
      const dist = key.startsWith("traffic:") ? trafficDistance : TIPS.nearMiss.distance;
      if (carContact(cab.car, cab.spec, car, body, dist)) near.add(key);
    }
    const launched = cab.lastStep.launched || cab.vaultLaunched;
    cab.vaultLaunched = false;
    const { style, awards } = cab.tips.observe({
      now: this.now,
      dt: TICK_DT,
      car: cab.car,
      speed: speedOf(cab.car),
      launched,
      landed: cab.lastStep.landed,
      airTime: cab.lastStep.airTime,
      stuntsLanded: cab.lastStep.stuntsLanded,
      carryingFare: tipFactor(cab.fare) > 0,
      nearObstacles: near,
      collidedObstacles: collided,
    });
    style.forEach(() => this.refillNitro(cab));
    const midas = hasEffect(cab.effects, "midas");
    const stuntsLanded = cab.lastStep.stuntsLanded;
    for (const award of awards) {
      let next = award;
      if (midas && award.tip === "nearMiss") {
        this.awardMidasCash(cab, ITEMS.midas.shaveMoney, cab.car.x, cab.car.y);
        next = { ...award, amount: roundCents(award.amount + ITEMS.midas.goldTip) };
      } else if (award.tip === "stunt" && stuntsLanded > 1) {
        next = { ...award, amount: roundCents(award.amount * stuntsLanded) };
      }
      this.payFareTip(
        cab,
        cab.fare!,
        next,
        undefined,
        award.tip === "stunt" ? stuntsLanded : undefined,
      );
    }
  }

  private stepDriftStormArc(cab: Cab): void {
    const range: number = ITEMS.driftStorm.arcRange;
    if (canPoach(cab, this.now)) {
      let bestRival: Cab | undefined;
      let bestGap: number = range;
      for (const rival of this.byNet.values()) {
        if (
          rival === cab ||
          !rival.onShift ||
          rival.parked ||
          this.benched.has(rival) ||
          hasEffect(rival.effects, "juggernaut") ||
          hasEffect(rival.effects, "kaiju") ||
          isDropoffShielded(rival, this.now) ||
          this.now - rival.lastDriftZapAt < 3
        ) {
          continue;
        }
        const gap = Math.hypot(rival.car.x - cab.car.x, rival.car.y - cab.car.y);
        if (gap <= bestGap) {
          bestGap = gap;
          bestRival = rival;
        }
      }
      if (bestRival) {
        cab.lastDriftArcAt = this.now;
        if (!this.interceptRoyalEscort(bestRival, cab)) {
          bestRival.lastDriftZapAt = this.now;
          const dx = bestRival.car.x - cab.car.x;
          const dy = bestRival.car.y - cab.car.y;
          const len = Math.hypot(dx, dy) || 1;
          bestRival.car.vx += (dx / len) * 16;
          bestRival.car.vy += (dy / len) * 16;
          bestRival.car.vz = Math.max(bestRival.car.vz, 3.5);
          bestRival.car.airborne = true;
          this.refillNitro(cab);
          if (cab.fare && tipFactor(cab.fare) > 0) {
            this.payFareTip(cab, cab.fare, {
              tip: "nearMiss",
              amount: ITEMS.driftStorm.arcTip,
              combo: cab.tips.currentCombo(this.now),
            });
          }
        }
        this.events.push({
          kind: "driftArc",
          net: cab.net,
          fromX: cab.car.x,
          fromY: cab.car.y,
          toX: bestRival.car.x,
          toY: bestRival.car.y,
        });
        return;
      }
    }
    let bestCar: { x: number; y: number } | undefined;
    let bestGap: number = range;
    for (const trafficCar of this.traffic.cars) {
      const gap = Math.hypot(trafficCar.state.x - cab.car.x, trafficCar.state.y - cab.car.y);
      if (gap <= bestGap) {
        bestGap = gap;
        bestCar = trafficCar.state;
      }
    }
    if (!bestCar) return;
    cab.lastDriftArcAt = this.now;
    this.refillNitro(cab);
    if (cab.fare && tipFactor(cab.fare) > 0) {
      this.payFareTip(cab, cab.fare, {
        tip: "nearMiss",
        amount: ITEMS.driftStorm.arcTip,
        combo: cab.tips.currentCombo(this.now),
      });
    }
    this.events.push({
      kind: "driftArc",
      net: cab.net,
      fromX: cab.car.x,
      fromY: cab.car.y,
      toX: bestCar.x,
      toY: bestCar.y,
    });
  }

  private payFareTip(
    cab: Cab,
    fare: Fare,
    award: TipAward,
    shortcut?: string,
    stunts?: number,
  ): void {
    const base = fareTip(fare, award);
    const perkId = cab.spec.perk?.id;
    const quakeAir =
      (award.tip === "air" || award.tip === "stunt") &&
      this.chaosOrb.runningEffect()?.kind === "earthquake"
        ? CHAOS_ORB_CONFIG.earthquakeAirTipMultiplier
        : 1;
    const mult =
      quakeAir *
      (this.inRushHour(cab) ? RUSH_HOUR.tipMultiplier : 1) *
      (perkId === "showOff" ? CAB_PERKS.showOffTipMultiplier : 1) *
      (perkId === "alleyRat" && award.tip === "shortcut"
        ? CAB_PERKS.alleyRatShortcutMultiplier
        : 1) *
      (fare.passenger === "menace" && award.tip === "smash" ? MENACE.smashTipMultiplier : 1);
    const tip = mult !== 1 ? { ...base, amount: roundCents(base.amount * mult) } : base;
    fare.tips = roundCents(fare.tips + tip.amount);
    this.events.push({
      kind: "tip",
      net: cab.net,
      ...tip,
      ...(shortcut && { shortcut }),
      ...(stunts !== undefined && stunts > 0 && { stunts }),
    });
    this.rewardTip(cab, tip);
  }

  private refillNitro(cab: Cab): void {
    const factor = cab.spec.perk?.id === "regenDrift" ? CAB_PERKS.regenDriftNitroFactor : 1;
    cab.car.nitro = Math.min(1, cab.car.nitro + NITRO.styleRefill * factor);
  }

  private rewardTip(cab: Cab, award: TipAward): void {
    cab.stats.tips++;
    cab.stats.tipMoney = roundCents(cab.stats.tipMoney + award.amount);
    const stat = TIP_STATS[award.tip];
    if (stat) cab.stats[stat]++;
    this.checkMission(cab);
  }

  private earnCoins(cab: Cab, amount: number): void {
    cab.wallet += amount;
    cab.stats.coins += amount;
    this.checkMission(cab);
  }

  private awardMidasCash(cab: Cab, money: number, x: number, y: number): void {
    cab.money = roundCents(cab.money + money);
    this.events.push({ kind: "midasCash", net: cab.net, x, y, money });
  }

  private stepMidasDrops(): void {
    this.midasDrops = this.midasDrops.filter((drop) => drop.expiresAt > this.now);
    for (const cab of this.byNet.values()) {
      if (
        !cab.onShift ||
        cab.parked ||
        !hasEffect(cab.effects, "midas") ||
        speedOf(cab.car) < ITEMS.midas.trailMinSpeed ||
        this.now - cab.lastMidasDropAt < ITEMS.midas.trailIntervalSeconds
      ) {
        continue;
      }
      cab.lastMidasDropAt = this.now;
      if (this.midasDrops.length >= 24) this.midasDrops.shift();
      this.midasDrops.push({
        x: cab.car.x - Math.cos(cab.car.heading) * 3,
        y: cab.car.y - Math.sin(cab.car.heading) * 3,
        owner: cab.net,
        expiresAt: this.now + ITEMS.midas.trailLifetimeSeconds,
        money: ITEMS.midas.trailMoney,
      });
    }
    if (this.midasDrops.length === 0) return;
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked) continue;
      for (let i = this.midasDrops.length - 1; i >= 0; i--) {
        const drop = this.midasDrops[i]!;
        if (drop.owner === cab.net) continue;
        if (Math.hypot(drop.x - cab.car.x, drop.y - cab.car.y) > ITEMS.midas.trailPickupRadius)
          continue;
        this.midasDrops.splice(i, 1);
        this.awardMidasCash(cab, drop.money, drop.x, drop.y);
      }
    }
  }

  private checkMission(cab: Cab): void {
    const mission = cab.mission;
    if (!mission || mission.done) return;
    if (advanceGoal(mission.goal, 0, cab.stats) < mission.goal.target) return;
    mission.done = true;
    cab.wallet += mission.goal.reward;
    this.events.push({
      kind: "missionDone",
      net: cab.net,
      mission: mission.goal.id,
      reward: mission.goal.reward,
    });
  }

  private collectChaosOrb(): void {
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked) continue;
      const claim = this.chaosOrb.tryClaim(
        {
          net: cab.net,
          bot: cab.profile.bot,
          onShift: cab.onShift,
          parked: cab.parked,
          x: cab.car.x,
          y: cab.car.y,
          z: cab.car.z,
          name: cab.profile.name,
        },
        this.now,
      );
      if (!claim) continue;
      cab.money = roundCents(cab.money + claim.bounty);
      cab.car.nitro = 1;
      this.events.push({
        kind: "chaosOrbClaimed",
        net: cab.net,
        orb: claim.orb,
        landmark: claim.landmark,
        bounty: claim.bounty,
        windup: claim.windup,
        claimerName: cab.profile.name,
      });
      break;
    }
  }

  private resetChaosWorld(): void {
    this.traffic.setDensityScale(1);
    this.traffic.setSpeedScale(1);
    this.nextQuakeTremorAt = Infinity;
  }

  private stepEarthquake(): void {
    const running = this.chaosOrb.runningEffect();
    if (running?.kind !== "earthquake" || this.now + CLOCK_EPSILON < this.nextQuakeTremorAt) {
      return;
    }
    this.nextQuakeTremorAt = this.now + CHAOS_ORB_CONFIG.earthquakeTremorIntervalSeconds;
    const focus = this.chaosFocusPositions().map(([x, y]) => ({ x, y }));
    this.traffic.pulseTremor(
      focus,
      CHAOS_ORB_CONFIG.earthquakeTrafficRadius,
      CHAOS_ORB_CONFIG.earthquakeTrafficHopSpeed,
      CHAOS_ORB_CONFIG.earthquakeTrafficJolt,
    );
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || !this.solid(cab)) continue;
      if (cab.net === running.claimerNet) {
        cab.car.nitro = Math.min(1, cab.car.nitro + CHAOS_ORB_CONFIG.earthquakeClaimerNitro);
        cab.car.vx += Math.cos(cab.car.heading) * CHAOS_ORB_CONFIG.earthquakeClaimerBoost;
        cab.car.vy += Math.sin(cab.car.heading) * CHAOS_ORB_CONFIG.earthquakeClaimerBoost;
        const speed = Math.hypot(cab.car.vx, cab.car.vy);
        const cap = cab.spec.maxSpeed * 1.45;
        if (speed > cap) {
          cab.car.vx *= cap / speed;
          cab.car.vy *= cap / speed;
        }
      }
    }
    this.events.push({ kind: "quakeTremor" });
  }

  private onChaosOrbTransition(outcome: ChaosOrbStepOutcome): void {
    if (outcome.kind === "spawned") {
      this.events.push({ kind: "chaosOrbSpawned", orb: outcome.orb, landmark: outcome.landmark });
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
    this.events.push({
      kind: "chaosOrbStarted",
      orb: outcome.orb,
      claimerNet: outcome.claimerNet,
      duration: outcome.duration,
    });
    const claimer = this.byNet.get(outcome.claimerNet);
    switch (outcome.orb) {
      case "pinballBomb":
        if (claimer && this.solid(claimer)) addEffect(claimer.effects, "kaiju", outcome.duration);
        for (const cab of this.byNet.values()) {
          if (cab.net !== outcome.claimerNet && cab.onShift && this.solid(cab)) {
            addEffect(cab.effects, "pinball", outcome.duration);
          }
        }
        break;
      case "rushHour":
        this.traffic.setDensityScale(
          CHAOS_ORB_CONFIG.rushHourTrafficScale,
          CHAOS_ORB_CONFIG.rushHourMaxExtraCars,
          this.chaosFocusPositions().map(([x, y]) => ({ x, y })),
        );
        this.traffic.setSpeedScale(CHAOS_ORB_CONFIG.rushHourTrafficSpeedScale);
        if (claimer && this.solid(claimer)) {
          addEffect(claimer.effects, "sirenPlow", outcome.duration);
        }
        break;
      case "hyperLondon":
        if (claimer && this.solid(claimer)) {
          addEffect(claimer.effects, "hyperGrip", outcome.duration);
        }
        for (const cab of this.byNet.values()) {
          if (cab.net !== outcome.claimerNet && cab.onShift && this.solid(cab)) {
            addEffect(cab.effects, "hyper", outcome.duration);
          }
        }
        break;
      case "soapStorm":
        for (const cab of this.byNet.values()) {
          if (cab.net !== outcome.claimerNet && cab.onShift && this.solid(cab)) {
            addEffect(cab.effects, "soapy", outcome.duration);
          }
        }
        break;
      case "earthquake":
        this.nextQuakeTremorAt = this.now;
        for (const cab of this.byNet.values()) {
          if (cab.net !== outcome.claimerNet && cab.onShift && this.solid(cab)) {
            addEffect(cab.effects, "lowGrav", outcome.duration);
          }
        }
        break;
    }
  }

  private onLiveEventTransition(outcome: LiveEventStepOutcome): void {
    if (outcome.kind === "ended") {
      this.customers.clearEventCustomers();
      return;
    }
    const spec = LIVE_EVENTS[outcome.event];
    if (outcome.kind === "refill") {
      const state = this.liveEvent.activeState();
      const remaining = state ? Math.max(8, state.phaseEndsAt - this.now) : 15;
      if (spec.category === "vipGathering") {
        for (const site of outcome.sites) {
          const present = this.customers.countEventRoleNear(
            "eventVip",
            site.position,
            LIVE_EVENT_CONFIG.vipRadius * 1.2,
          );
          const need = LIVE_EVENT_CONFIG.vipRefillTargetPerSite - present;
          if (need <= 0) continue;
          this.customers.spawnEventCluster({
            center: site.position,
            landmarkIndex: site.landmark,
            radius: LIVE_EVENT_CONFIG.vipRadius,
            count: need,
            role: "eventVip",
            eventKind: outcome.event,
            now: this.now,
            durationSeconds: remaining,
          });
        }
      } else if (spec.category === "touristFlood") {
        const minTarget = LIVE_EVENT_CONFIG.touristRefillMinPerSite;
        const clearance = LIVE_EVENT_CONFIG.touristRefillBusClearance;
        for (const site of outcome.sites) {
          let busNear = false;
          for (const cab of this.byNet.values()) {
            if (
              cab.onShift &&
              !cab.parked &&
              isTourBus(cab) &&
              Math.hypot(cab.car.x - site.position[0], cab.car.y - site.position[1]) <= clearance
            ) {
              busNear = true;
              break;
            }
          }
          if (busNear) continue;
          const present = this.customers.countEventRoleNear(
            "tourist",
            site.position,
            LIVE_EVENT_CONFIG.touristRadius * 1.2,
          );
          if (present >= minTarget) continue;
          this.customers.spawnEventCluster({
            center: site.position,
            landmarkIndex: site.landmark,
            radius: LIVE_EVENT_CONFIG.touristRadius,
            count: outcome.plan.countPerSite - present,
            role: "tourist",
            eventKind: outcome.event,
            now: this.now,
            durationSeconds: remaining,
            touristDestinations: this.liveEvent.tourDestinationsForSite(site.landmark),
          });
        }
      }
      return;
    }

    if (spec.category === "heist") {
      const robberPositions: Vec2[] = [];
      for (const site of outcome.sites) {
        const robbers = this.customers.spawnEventCluster({
          center: site.position,
          landmarkIndex: site.landmark,
          radius: LIVE_EVENT_CONFIG.robberRadius,
          count: outcome.plan.countPerSite,
          role: "robber",
          eventKind: outcome.event,
          now: this.now,
          durationSeconds: LIVE_EVENT_CONFIG.heistDurationSeconds,
        });
        for (const robber of robbers) robberPositions.push(robber.position);
      }
      this.liveEvent.relocateSirens(this.customers.stopPositions, robberPositions);
    } else if (spec.category === "hotPotato") {
      const sharedDest = pickHotPotatoDestination(
        this.options.city,
        outcome.sites.map((site) => site.position),
        outcome.sites.map((site) => site.landmark),
        this.random,
      );
      const forcedDestination = sharedDest
        ? {
            landmark: this.options.city.data.landmarks[sharedDest.landmark]!,
            index: sharedDest.landmark,
            position: sharedDest.position,
          }
        : undefined;
      outcome.sites.forEach((site, idx) => {
        const item: HotPotatoItem = HOT_POTATO_ITEMS[idx % HOT_POTATO_ITEMS.length]!;
        this.customers.spawnEventCluster({
          center: site.position,
          landmarkIndex: site.landmark,
          radius: LIVE_EVENT_CONFIG.vipRadius,
          count: 1,
          role: "hotPotato",
          eventKind: outcome.event,
          now: this.now,
          durationSeconds: LIVE_EVENT_CONFIG.hotPotatoDurationSeconds,
          ...(forcedDestination && { forcedDestination }),
          hotPotatoItem: item,
        });
      });
    } else if (spec.category === "touristFlood") {
      for (const site of outcome.sites) {
        this.customers.spawnEventCluster({
          center: site.position,
          landmarkIndex: site.landmark,
          radius: LIVE_EVENT_CONFIG.touristRadius,
          count: outcome.plan.countPerSite,
          role: "tourist",
          eventKind: outcome.event,
          now: this.now,
          durationSeconds: LIVE_EVENT_CONFIG.touristFloodDurationSeconds,
          touristDestinations: this.liveEvent.tourDestinationsForSite(site.landmark),
        });
      }
    } else {
      for (const site of outcome.sites) {
        this.customers.spawnEventCluster({
          center: site.position,
          landmarkIndex: site.landmark,
          radius: LIVE_EVENT_CONFIG.vipRadius,
          count: outcome.plan.countPerSite,
          role: "eventVip",
          eventKind: outcome.event,
          now: this.now,
          durationSeconds: LIVE_EVENT_CONFIG.vipDurationSeconds,
        });
      }
    }
    this.events.push({
      kind: "liveEventStarted",
      event: outcome.event,
      landmark: outcome.landmark,
      ...(outcome.sites.length > 1 && { sites: outcome.sites.map((site) => site.landmark) }),
    });
  }

  private collectSirens(): void {
    let policeCount = this.activePoliceCount();
    const maxPolice = this.liveEvent.maxPoliceCabs();
    if (this.liveEvent.sirens(this.now, policeCount).length === 0) return;
    let botPolice = this.botPoliceCount();
    const botCap = this.liveEvent.botPoliceCap();
    for (const cab of this.byNet.values()) {
      if (maxPolice > 0 && policeCount >= maxPolice) break;
      if (
        !cab.onShift ||
        cab.parked ||
        cab.car.airborne ||
        isPoliceCab(cab) ||
        carriesRobber(cab) ||
        carriesArrested(cab) ||
        emptySeats(cab) <= 0
      ) {
        continue;
      }
      if (cab.profile.bot && botPolice >= botCap) continue;
      const siren = this.liveEvent.takeSirenNear(cab.car.x, cab.car.y, this.now);
      if (!siren) continue;
      addEffect(cab.effects, "policeSiren", LIVE_EVENT_CONFIG.policeSirenSeconds);
      cab.car.nitro = Math.min(1, cab.car.nitro + 0.5);
      policeCount++;
      if (cab.profile.bot) botPolice++;
      this.events.push({ kind: "sirenPicked", net: cab.net, sirenId: siren.id });
    }
  }

  private collectBusPortals(): void {
    if (this.liveEvent.busPortals(this.now).length === 0) return;
    let botBuses = this.botTourBusCount();
    const botCap = this.liveEvent.botTourBusCap(this.activeBotCount());
    for (const cab of this.byNet.values()) {
      if (
        !cab.onShift ||
        cab.parked ||
        cab.car.airborne ||
        isTourBus(cab) ||
        carriesArrested(cab)
      ) {
        continue;
      }
      if (cab.profile.bot && botBuses >= botCap) continue;
      const portal = this.liveEvent.busPortalNear(cab.car.x, cab.car.y, this.now);
      if (!portal) continue;
      let converted = 0;
      if (cab.fare || cab.fareQueue.length > 0) {
        const carriedFares = [...(cab.fare ? [cab.fare] : []), ...cab.fareQueue];
        for (const fare of carriedFares) {
          const legs = [fare.destinationIndex, ...fare.later.map((leg) => leg.destinationIndex)];
          for (const dest of legs) {
            if (cab.tourDestinations.length >= LIVE_EVENT_CONFIG.tourBusCapacity) break;
            cab.tourDestinations.push(dest);
            converted++;
          }
          if (cab.tourDestinations.length >= LIVE_EVENT_CONFIG.tourBusCapacity) break;
        }
        cab.fare = null;
        cab.fareQueue = [];
      }
      addEffect(cab.effects, "tourBus", LIVE_EVENT_CONFIG.tourBusSeconds);
      cab.car.nitro = Math.min(1, cab.car.nitro + 0.5);
      if (cab.profile.bot) botBuses++;
      this.events.push({
        kind: "busPortalEntered",
        net: cab.net,
        portalId: portal.id,
        ...(converted > 0 && { converted }),
      });
    }
  }

  private stepTourBusHopOff(): void {
    const dropoffs = this.options.city.dropoffs;
    for (const cab of this.byNet.values()) {
      if (
        !cab.onShift ||
        cab.parked ||
        cab.car.airborne ||
        !isTourBus(cab) ||
        cab.tourDestinations.length === 0
      ) {
        continue;
      }
      const magnet = hasEffect(cab.effects, "magnet");
      if (!magnet && speedOf(cab.car) > LIVE_EVENT_CONFIG.tourHopOffSpeed) continue;
      const radius = magnet
        ? Math.max(ITEMS.magnet.fareRadius, LIVE_EVENT_CONFIG.tourHopOffRadius)
        : LIVE_EVENT_CONFIG.tourHopOffRadius;
      const uniqueStops = new Set(cab.tourDestinations);
      for (const destIdx of uniqueStops) {
        const point = dropoffs[destIdx];
        if (!point) continue;
        if (Math.hypot(point[0] - cab.car.x, point[1] - cab.car.y) > radius) continue;
        const totalBefore = cab.tourDestinations.length;
        const kept: number[] = [];
        let dropped = 0;
        for (const d of cab.tourDestinations) {
          if (d === destIdx) dropped++;
          else kept.push(d);
        }
        if (dropped <= 0) continue;
        cab.tourDestinations = kept;
        const { earned, crowdMult } = tourHopOffPayout(dropped, totalBefore);
        cab.money = roundCents(cab.money + earned);
        cab.car.nitro = dropped >= 3 ? 1 : Math.min(1, cab.car.nitro + 0.35);
        cab.streak++;
        cab.stats.fares++;
        cab.tourSights.set(destIdx, this.now);
        this.events.push({
          kind: "tourUnload",
          net: cab.net,
          landmark: destIdx,
          riders: dropped,
          earned,
          remaining: kept.length,
          crowdMult,
        });
        this.checkMission(cab);
      }
    }
  }

  private scoopTourists(): void {
    for (const cab of this.byNet.values()) {
      if (
        !cab.onShift ||
        cab.parked ||
        cab.car.airborne ||
        !isTourBus(cab) ||
        cab.tourDestinations.length >= LIVE_EVENT_CONFIG.tourBusCapacity
      ) {
        continue;
      }
      const magnet = hasEffect(cab.effects, "magnet");
      if (!magnet && speedOf(cab.car) > LIVE_EVENT_CONFIG.tourBusScoopSpeed) continue;
      const radius = magnet
        ? Math.max(ITEMS.magnet.fareRadius, LIVE_EVENT_CONFIG.tourBusScoopRadius)
        : LIVE_EVENT_CONFIG.tourBusScoopRadius;
      while (cab.tourDestinations.length < LIVE_EVENT_CONFIG.tourBusCapacity) {
        const tourist = this.customers.takeNearestTourist(
          cab.car.x,
          cab.car.y,
          radius,
          cab.net,
          this.now,
        );
        if (!tourist) break;
        cab.tourDestinations.push(tourist.destinationIndex);
        this.events.push({
          kind: "tourScoop",
          net: cab.net,
          count: cab.tourDestinations.length,
          capacity: LIVE_EVENT_CONFIG.tourBusCapacity,
          destination: tourist.destinationIndex,
          x: Math.round(tourist.position[0] * 100) / 100,
          y: Math.round(tourist.position[1] * 100) / 100,
        });
      }
    }
  }

  private stepTourBusSights(): void {
    const dropoffs = this.options.city.dropoffs;
    for (const cab of this.byNet.values()) {
      const aboard = cab.tourDestinations.length;
      if (!cab.onShift || cab.parked || !isTourBus(cab) || aboard <= 0) continue;
      for (let idx = 0; idx < dropoffs.length; idx++) {
        const point = dropoffs[idx];
        if (!point) continue;
        const last = cab.tourSights.get(idx) ?? -Infinity;
        if (this.now - last < LIVE_EVENT_CONFIG.tourSightCooldownSeconds) continue;
        if (
          Math.hypot(point[0] - cab.car.x, point[1] - cab.car.y) > LIVE_EVENT_CONFIG.tourSightRadius
        ) {
          continue;
        }
        cab.tourSights.set(idx, this.now);
        const earned = roundCents(LIVE_EVENT_CONFIG.tourSightPayPerRider * aboard);
        cab.money = roundCents(cab.money + earned);
        this.events.push({
          kind: "tourSight",
          net: cab.net,
          landmark: idx,
          riders: aboard,
          amount: earned,
        });
        break;
      }
    }
  }

  private autoUnloadTourists(cab: Cab): void {
    const count = cab.tourDestinations.length;
    if (count <= 0) return;
    const earned = roundCents(LIVE_EVENT_CONFIG.tourAutoUnloadPerRider * count);
    cab.money = roundCents(cab.money + earned);
    const landmark = cab.tourDestinations[0] ?? this.liveEvent.tourHubs()[0]?.landmark ?? 0;
    cab.tourDestinations = [];
    cab.tourSights.clear();
    this.events.push({
      kind: "tourUnload",
      net: cab.net,
      landmark,
      riders: count,
      earned,
      remaining: 0,
      auto: true,
    });
  }

  private collectParcels(): void {
    this.parcels.respawn(this.now);
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.item || cab.parked) continue;
      const radius = hasEffect(cab.effects, "magnet") ? ITEMS.magnet.coinRadius : undefined;
      const parcel = this.parcels.collect(cab.car.x, cab.car.y, this.now, radius);
      if (!parcel) continue;
      cab.item = parcel.item;
      this.events.push({ kind: "parcel", net: cab.net, item: cab.item });
    }
  }

  private attractCustomers(): void {
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked || cab.fare !== null) continue;
      if (cab.spec.perk?.id === "jingleMagnet") {
        this.customers.attract([cab.car.x, cab.car.y], TICK_DT);
      }
    }
  }

  private collectCoins(): void {
    this.coins.respawn(this.now);
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked) continue;
      const magnet = hasEffect(cab.effects, "magnet");
      const royalEscort = hasEffect(cab.effects, "royalEscort");
      const jingle = !magnet && cab.spec.perk?.id === "jingleMagnet";
      const baseRadius = magnet
        ? ITEMS.magnet.coinRadius
        : jingle
          ? (cab.spec.radius + COINS.reach) * CAB_PERKS.jingleMagnetCoinFactor
          : cab.spec.radius + COINS.reach;
      const coinRadius = royalEscort
        ? Math.max(baseRadius, ITEMS.royalEscort.sweepRadius)
        : baseRadius;
      const collector = {
        net: cab.net,
        car: cab.car,
        radius: cab.spec.radius,
        ...(magnet || royalEscort || jingle ? { coinRadius } : {}),
      };
      for (const pickup of this.coins.collect(collector, this.now)) {
        this.events.push({
          kind: "coin",
          net: cab.net,
          site: pickup.site,
          coin: pickup.coin,
          amount: WALLET.coin,
        });
        this.earnCoins(cab, WALLET.coin);
        if (!pickup.bonus) continue;
        this.events.push({
          kind: "coinTrail",
          net: cab.net,
          site: pickup.site,
          amount: WALLET.trailBonus,
        });
        this.earnCoins(cab, WALLET.trailBonus);
      }
    }
  }

  private handleFares(cab: Cab): void {
    if (!cab.onShift || cab.parked || cab.car.airborne) return;
    const magnet = hasEffect(cab.effects, "magnet");
    const speed = speedOf(cab.car);
    if (!magnet && !(speed < STOPPED_SPEED || (cab.input.handbrake && speed < DRIFT_STOP_SPEED)))
      return;
    const driftStop = !magnet && speed >= STOPPED_SPEED;
    const botRobberCapped =
      cab.profile.bot && this.botRobberCount() >= this.liveEvent.botRobberCap();
    if (cab.fare) {
      const before = this.events.length;
      this.tryDropoff(cab, magnet ? ITEMS.magnet.fareRadius : DROPOFF_RADIUS);
      if (
        this.events.slice(before).some((event) => event.kind === "dropoff" && event.net === cab.net)
      ) {
        if (driftStop) {
          cab.car.vx = 0;
          cab.car.vy = 0;
        }
        if (driftStop || cab.input.throttle < 0) {
          cab.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
        }
        return;
      }
      if (isTourBus(cab)) return;
      if (
        cab.fare.role !== "arrested" &&
        emptySeats(cab) > 0 &&
        cab.timeLeft > CLOCK_EPSILON &&
        !this.inPickupCutoff(cab)
      ) {
        const radius = magnet ? ITEMS.magnet.fareRadius : this.pickupRadiusOf(cab);
        const eventCustomer = this.customers.takeNearest(
          cab.car.x,
          cab.car.y,
          radius,
          cab.net,
          this.now,
          this.allowedPassengers(cab),
          {
            eventOnly: true,
            excludeRobbers: isPoliceCab(cab) || carriesRobber(cab) || botRobberCapped,
          },
        );
        if (eventCustomer) {
          this.boardCustomer(cab, eventCustomer);
          if (driftStop) {
            cab.car.vx = 0;
            cab.car.vy = 0;
          }
          if (driftStop || cab.input.throttle < 0) {
            cab.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
          }
        }
      }
      return;
    }
    if (isTourBus(cab)) return;
    if (cab.timeLeft <= CLOCK_EPSILON || this.inPickupCutoff(cab)) return;
    const radius = magnet ? ITEMS.magnet.fareRadius : this.pickupRadiusOf(cab);
    const customer = this.customers.takeNearest(
      cab.car.x,
      cab.car.y,
      radius,
      cab.net,
      this.now,
      this.allowedPassengers(cab),
      { excludeRobbers: isPoliceCab(cab) || botRobberCapped },
    );
    if (!customer) return;
    this.boardCustomer(cab, customer);
    if (driftStop) {
      cab.car.vx = 0;
      cab.car.vy = 0;
    }
    if (driftStop || cab.input.throttle < 0) {
      cab.car.brakeHold = STOP_ZONE.antiReverseHoldSeconds;
    }
  }

  private pickupRadiusOf(cab: Cab): number {
    return (
      PICKUP_RADIUS * (cab.spec.perk?.id === "kerbGlide" ? CAB_PERKS.kerbGlidePickupFactor : 1)
    );
  }

  private inStopZone(cab: Cab): boolean {
    if (!cab.onShift || cab.parked || cab.car.airborne) return false;
    if (cab.fare) {
      const dropoff = this.options.city.dropoffs[cab.fare.destinationIndex];
      if (
        dropoff !== null &&
        dropoff !== undefined &&
        Math.hypot(dropoff[0] - cab.car.x, dropoff[1] - cab.car.y) <= DROPOFF_RADIUS
      ) {
        return true;
      }
      if (isTourBus(cab)) return false;
      if (
        cab.fare.role !== "arrested" &&
        emptySeats(cab) > 0 &&
        cab.timeLeft > CLOCK_EPSILON &&
        !this.inPickupCutoff(cab)
      ) {
        return this.customers.hasAvailableNear(
          cab.car.x,
          cab.car.y,
          this.pickupRadiusOf(cab),
          cab.net,
          this.now,
          this.allowedPassengers(cab),
          { eventOnly: true, excludeRobbers: isPoliceCab(cab) || carriesRobber(cab) },
        );
      }
      return false;
    }
    if (isTourBus(cab)) return false;
    if (cab.timeLeft <= CLOCK_EPSILON || this.inPickupCutoff(cab)) return false;
    return this.customers.hasAvailableNear(
      cab.car.x,
      cab.car.y,
      this.pickupRadiusOf(cab),
      cab.net,
      this.now,
      this.allowedPassengers(cab),
      { excludeRobbers: isPoliceCab(cab) },
    );
  }

  private boardCustomer(cab: Cab, customer: Customer): void {
    const matchedDest =
      !customer.carried && cab.profile.bot
        ? this.rivalDirector.consumeMatchedDestination(cab.net, this.now)
        : null;
    if (
      !customer.carried &&
      customer.role !== "robber" &&
      customer.role !== "hotPotato" &&
      (!cab.profile.bot || matchedDest !== null)
    ) {
      const corridorPref = !cab.profile.bot
        ? this.corridor.preferredDestinationsFor(customer.position, this.now)
        : null;
      const choice = pickFareDestination({
        position: customer.position,
        heading: cab.car.heading,
        landmarks: this.options.city.data.landmarks,
        dropoffs: this.options.city.dropoffs,
        graph: this.options.city.graph,
        preferredIndex: customer.destinationIndex,
        ...(matchedDest !== null
          ? { preferredDestinations: [matchedDest], preferredGravity: 1 }
          : corridorPref
            ? {
                preferredDestinations: corridorPref.indices,
                preferredGravity: corridorPref.gravity,
              }
            : {}),
        timeLeft: cab.timeLeft,
        carMaxSpeed: cab.spec.maxSpeed,
        random: this.random,
      });
      if (choice) {
        if (choice.index !== customer.destinationIndex) {
          customer.destination = choice.landmark;
          customer.destinationIndex = choice.index;
          customer.distance = choice.distance;
          if (customer.passenger === "group") {
            customer.later = this.customers.laterLegs(choice.index);
          }
        }
        if (cab.timeLeft <= CUSTOMERS.lastMinuteThresholdSeconds && customer.later.length > 0) {
          let usedSeconds = estimatedFinishSeconds(choice.routeLength, cab.spec.maxSpeed);
          const availableSeconds =
            realSecondsRemaining(cab.timeLeft) + CUSTOMERS.lastMinuteBufferSeconds;
          let prevIndex = choice.index;
          const kept: Leg[] = [];
          const { graph, dropoffs } = this.options.city;
          for (const leg of customer.later) {
            const from = dropoffs[prevIndex];
            const to = dropoffs[leg.destinationIndex];
            if (!from || !to) break;
            const legSeconds = estimatedFinishSeconds(
              routeLength(graph, from, to),
              cab.spec.maxSpeed,
            );
            if (usedSeconds + legSeconds <= availableSeconds) {
              kept.push(leg);
              usedSeconds += legSeconds;
              prevIndex = leg.destinationIndex;
            } else {
              break;
            }
          }
          customer.later = kept;
        }
      }
    }
    if (this.contested(cab, customer.position)) cab.contestedPickups++;
    if (cab.fare) cab.fareQueue.unshift(cab.fare);
    cab.fare = openFare(customer, () => this.fareTimeFor(customer));
    if (!cab.profile.bot && this.corridor.enabled) {
      this.rivalDirector.recordHumanPickup(
        [cab.car.x, cab.car.y],
        cab.fare.destinationIndex,
        [...this.byNet.values()],
        this.now,
      );
    }
    this.events.push({
      kind: "pickup",
      net: cab.net,
      customerId: customer.id,
      destination: cab.fare.destinationIndex,
      passenger: customer.passenger,
      stops: cab.fare.stops,
    });
    if (customer.role === "robber") {
      cab.car.nitro = 1;
      this.grantGetawayGadget(cab);
    }
  }

  private fareTimeFor(customer: Customer): number {
    const { graph, dropoffs, fareTimes } = this.options.city;
    if (customer.stop) return fareTimes.limit(customer.stop.index, customer.destinationIndex);
    return fareTimeLimit(graph, customer.position, dropoffs[customer.destinationIndex]!);
  }

  private tryDropoff(cab: Cab, radius: number = DROPOFF_RADIUS): void {
    const fare = cab.fare!;
    const landmark = fare.destinationIndex;
    const [dx, dy] = this.options.city.dropoffs[fare.destinationIndex]!;
    if (Math.hypot(dx - cab.car.x, dy - cab.car.y) > radius) return;
    const rating = rateFare(fare.timeLeft, fare.timeLimit);
    const shared = this.isSharedClock(cab);
    const combo = tipFactor(fare) > 0 ? cab.tips.currentCombo(this.now) : 0;
    const comboMult = fareComboMultiplier(combo);
    const baseStreak = streakBonus(cab.streak);
    const streak =
      cab.spec.perk?.id === "comboCaddy"
        ? roundCents(baseStreak * CAB_PERKS.comboCaddyStreakFactor)
        : baseStreak;
    const speedBonus = shared
      ? SPEED_BONUS[rating] +
        (cab.spec.perk?.id === "kerbGlide" && (rating === "speedy" || rating === "normal")
          ? CAB_PERKS.kerbGlideSpeedBonusExtra
          : 0)
      : 0;
    const rushHour = this.inRushHour(cab);
    const rushBonus = rushHour ? RUSH_HOUR.fareBonus : 0;
    const chaosRunning = this.chaosOrb.runningEffect();
    const stormPerk =
      chaosRunning?.kind === "soapStorm" && chaosRunning.claimerNet === cab.net
        ? CHAOS_ORB_CONFIG.soapStormFareMultiplier
        : 1;
    const perkFactor =
      (cab.spec.perk?.id === "vipMagnet" && (fare.passenger === "vip" || fare.passenger === "group")
        ? CAB_PERKS.vipMagnetFareFactor
        : 1) * stormPerk;
    const {
      fareMoney,
      tips: baseTips,
      bonus: baseBonus,
      timeBonus: earnedTime,
    } = settle(fare, rating, comboMult, {
      streakBonus: streak,
      speedBonus,
      rushBonus,
      perkFactor,
    });
    let earned = fareMoney;
    let tips = baseTips;
    let bonus = baseBonus;
    let reunionBonus = 0;
    let extraDeliveredFares = 0;
    if (fare.role === "hotPotato") {
      const partnerIdx = cab.fareQueue.findIndex(
        (queued) => queued.role === "hotPotato" && queued.destinationIndex === landmark,
      );
      if (partnerIdx !== -1) {
        const partner = cab.fareQueue.splice(partnerIdx, 1)[0]!;
        const partnerSettled = settle(partner, rating, comboMult, {
          streakBonus: streak,
          speedBonus,
          rushBonus,
          perkFactor,
        });
        reunionBonus = hotPotatoReunionBonus(fare.bonus, partner.bonus);
        earned = roundCents(earned + partnerSettled.fareMoney + reunionBonus);
        tips = roundCents(tips + partnerSettled.tips);
        bonus = roundCents(bonus + partnerSettled.bonus + reunionBonus);
        extraDeliveredFares = 1;
      }
    }
    const timeBonus = shared ? 0 : earnedTime;
    cab.money = roundCents(cab.money + earned);
    cab.timeLeft += timeBonus;
    cab.streak = rating === "slow" ? dropOneTier(cab.streak) : cab.streak + 1;
    if (rating === "speedy") {
      cab.stats.speedy++;
      if (shared) this.refillNitro(cab);
    }
    const groupContinues = fare.later.length > 0;
    let promoted: Fare | null = null;
    if (groupContinues) {
      nextLeg(fare, (from, to) => this.legTime(from, to));
    } else if (cab.fareQueue.length > 0) {
      promoted = this.promoteQueuedFare(cab);
    } else {
      this.endFare(cab);
    }
    const nextFare = groupContinues ? fare : promoted;
    this.events.push({
      kind: "dropoff",
      net: cab.net,
      rating,
      earned,
      timeBonus,
      passenger: fare.passenger,
      tips,
      bonus,
      stopsLeft: nextFare ? seatsUsed(cab) : 0,
      next: nextFare ? nextFare.destinationIndex : null,
      landmark,
      ...(comboMult > 1 && { comboMult }),
      ...(streak > 0 && { streakBonus: streak }),
      ...(speedBonus > 0 && { speedBonus }),
      ...(rushHour && { rushHour: true }),
      ...(fare.eventKind && { event: fare.eventKind }),
      ...(fare.role && { role: fare.role }),
      ...(reunionBonus > 0 && { reunionBonus }),
    });
    if (rating === "speedy" || cab.streak >= 2) {
      this.emitBotEmote(
        cab,
        this.standings.crown === cab ? "crown" : (this.tick + cab.net) % 2 === 0 ? "fire" : "tea",
        0.6,
      );
    }
    if (groupContinues) return;
    cab.stats.fares += 1 + extraDeliveredFares;
    this.checkMission(cab);
  }

  private legTime(from: number, to: number): number {
    const { graph, dropoffs } = this.options.city;
    return fareTimeLimit(graph, dropoffs[from]!, dropoffs[to]!);
  }

  private contested(cab: Cab, [x, y]: Vec2): boolean {
    for (const other of this.byNet.values()) {
      if (other === cab || !other.onShift || other.fare) continue;
      if (Math.hypot(other.car.x - x, other.car.y - y) <= CONTESTED_PICKUP_RADIUS) return true;
    }
    return false;
  }

  private sampleCrowds(): void {
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.profile.bot) continue;
      let crowd = 0;
      for (const other of this.byNet.values()) {
        if (other === cab) continue;
        if (Math.hypot(other.car.x - cab.car.x, other.car.y - cab.car.y) <= CROWD_RADIUS) crowd++;
      }
      cab.crowdTotal += crowd;
      cab.crowdSamples++;
    }
  }

  private runClocks(cab: Cab): void {
    if (this.benched.has(cab)) cab.effects = [];
    if (this.benched.has(cab) ? this.benchedAway.has(cab) : cab.parked) {
      cab.parkedSeconds += TICK_DT;
      if (cab.parkedSeconds >= RECONNECT_GRACE_SECONDS - CLOCK_EPSILON) {
        this.leave(cab.profile.id);
        return;
      }
    }
    if (!cab.onShift) return;
    if (cab.tourDestinations.length > 0 && !isTourBus(cab)) this.autoUnloadTourists(cab);
    cab.shiftSeconds += TICK_DT;
    const clockRate =
      cab.timeLeft <= FINAL_COUNTDOWN_SECONDS ? countdownClockRate(cab.timeLeft) : 1;
    if (cab.fare) {
      cab.carryingSeconds += TICK_DT;
      cab.fare.aboardSeconds += TICK_DT;
      for (const queued of cab.fareQueue) queued.aboardSeconds += TICK_DT;
      cab.fare.timeLeft -= TICK_DT * clockRate;
      if (cab.fare.timeLeft <= CLOCK_EPSILON) {
        cab.streak = dropOneTier(cab.streak);
        cab.tips.resetCombo();
        if (cab.fareQueue.length > 0) this.promoteQueuedFare(cab);
        else cab.fare = null;
        this.events.push({ kind: "fareFailed", net: cab.net });
      }
    }
    if (this.isPublicRound()) {
      cab.timeLeft = stepCountdownClock(cab.timeLeft, TICK_DT);
      if (cab.timeLeft <= CLOCK_EPSILON) this.endShift(cab);
      return;
    }
    cab.timeLeft = this.sharesClock(cab)
      ? displaySecondsRemaining(
          Math.max(0, realSecondsRemaining(this.options.party!.roundSeconds) - cab.shiftSeconds),
        )
      : stepCountdownClock(cab.timeLeft, TICK_DT);
    if (cab.timeLeft <= CLOCK_EPSILON) this.endShift(cab);
  }

  inPickupCutoff(cab: Cab): boolean {
    return cab.onShift && cab.timeLeft <= CUSTOMERS.pickupCutoffSeconds + CLOCK_EPSILON;
  }

  private updateDropoffShields(): void {
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked || this.benched.has(cab) || !cab.fare) continue;
      if (cab.fare.dropoffShieldTriggered || !hasDropoffShield(cab)) continue;
      const dropoff = this.options.city.dropoffs[cab.fare.destinationIndex];
      if (!dropoff) continue;
      if (Math.hypot(dropoff[0] - cab.car.x, dropoff[1] - cab.car.y) <= POACH.dropoffShieldRadius) {
        cab.fare.dropoffShieldTriggered = true;
        cab.fare.dropoffShieldUntil = this.now + POACH.dropoffShieldSeconds;
      }
    }
  }

  private sharesClock(cab: Cab): boolean {
    return (
      this.options.party?.sharedClock === true && this.round?.isListed(cab.profile.id) === true
    );
  }

  private endFare(cab: Cab): void {
    cab.fare = null;
    cab.fareQueue = [];
    cab.tips.resetCombo();
  }

  private endShift(cab: Cab): void {
    const { grade, rank, ranked, payout, firstShiftBonus, coinBoostBonus, hotShift, outcome } =
      this.bank(cab, true);
    const bonus = outcome && this.adBonusFor(cab, outcome);
    const repEarned =
      outcome && !outcome.party
        ? shiftRep({
            stats: outcome.stats,
            grade,
          })
        : 0;
    const beforeRep = cab.rep;
    const tierBefore = tierForRep(beforeRep).tier;
    const tierAfter = tierForRep(beforeRep + repEarned).tier;
    if (repEarned > 0) cab.rep = beforeRep + repEarned;
    const isPublic = this.isPublicRound();
    if (isPublic) this.waveFinished.set(cab.net, this.podiumEntry(cab));
    const podium = isPublic ? this.publicPodium() : undefined;
    this.events.push({
      kind: "shiftOver",
      net: cab.net,
      money: cab.money,
      fares: cab.stats.fares,
      poaches: cab.stats.poaches,
      rank,
      ranked,
      grade,
      payout,
      walletEarned: cab.wallet,
      ...(bonus && { bonus }),
      ...(firstShiftBonus && { firstShiftBonus }),
      ...(coinBoostBonus && { coinBoostBonus }),
      ...(cab.profile.testDrive && { testDrive: true }),
      ...(repEarned > 0 && { repEarned, tierBefore, tierAfter }),
      ...(podium && podium.length > 0 && { podium }),
      ...(hotShift && { hotShift }),
      ...(outcome && {
        shiftRef: shiftWalletRef(outcome),
        stats: outcome.stats,
      }),
    });
    if (this.options.party && !cab.profile.bot) this.bench(cab);
  }

  private adBonusFor(cab: Cab, outcome: ShiftOutcome): string | undefined {
    if (cab.profile.platform === "web" || outcome.party) return undefined;
    if (outcome.walletEarned + outcome.payout <= 0) return undefined;
    return this.options.adBonus?.issue(outcome);
  }

  private bank(cab: Cab, fullShift: boolean): BankedShift {
    const { profile, stats } = cab;
    const rank = this.standings.positionByMoneyNow(cab);
    const ranked = Math.max(this.standings.ranked, rank);
    const grade = licenceGrade(cab.money);
    const party = this.options.party !== undefined;
    const payout = shiftPayout(grade, fullShift && !party ? rank : 0, ranked, stats.fares);
    cab.onShift = false;
    cab.tourDestinations = [];
    cab.tourSights.clear();
    this.endFare(cab);
    stats.money = cab.money;
    if (profile.bot) return { grade, rank, ranked, payout };
    const qualifiesPerks = !party && stats.fares >= 1;
    const firstShiftBonus = qualifiesPerks && cab.firstShiftEligible ? WALLET.firstShiftBonus : 0;
    if (firstShiftBonus > 0) cab.firstShiftEligible = false;
    const coinBoostBonus = qualifiesPerks && cab.coinBoostShifts > 0 ? cab.wallet + payout : 0;
    if (qualifiesPerks && cab.coinBoostShifts > 0) cab.coinBoostShifts--;
    const hotShiftDay = this.options.hotShift?.day;
    let hotShift: HotShiftShiftSummary | undefined;
    if (hotShiftDay) {
      const medals = hotShiftEarnedMedals(cab.money);
      const newMedals = hotShiftNewlyEarnedMedals(cab.money, [...cab.hotShiftMedals]);
      for (const m of newMedals) cab.hotShiftMedals.add(m);
      const medalCoins = hotShiftMedalCoins(newMedals);
      hotShift = { day: hotShiftDay, medals, newMedals, medalCoins };
    }
    this.round?.record(profile.id, cab.money, stats.fares, grade);
    const outcome: ShiftOutcome = {
      ownerId: profile.id,
      displayName: profile.name,
      guest: profile.guest,
      city: this.options.city.id,
      car: profile.car,
      money: cab.money,
      fares: stats.fares,
      poaches: stats.poaches,
      grade,
      rank,
      ranked,
      durationSeconds: Math.round(cab.shiftSeconds),
      sessionShift: cab.sessionShift,
      stats: { ...stats },
      walletEarned: cab.wallet,
      payout,
      ...(firstShiftBonus > 0 && { firstShiftBonus }),
      ...(coinBoostBonus > 0 && { coinBoostBonus }),
      party,
      ...(hotShiftDay && { hotShiftDay }),
      playedAt: new Date(),
      metrics: {
        carryingSeconds: roundCents(cab.carryingSeconds),
        contestedPickups: cab.contestedPickups,
        crowdAvg: cab.crowdSamples > 0 ? roundCents(cab.crowdTotal / cab.crowdSamples) : 0,
      },
    };
    this.options.shifts.record(outcome);
    return {
      grade,
      rank,
      ranked,
      payout,
      ...(firstShiftBonus > 0 && { firstShiftBonus }),
      ...(coinBoostBonus > 0 && { coinBoostBonus }),
      ...(hotShift && { hotShift }),
      outcome,
    };
  }

  private refill(): void {
    const everyone: Vec2[] = [];
    const watchers: Watcher[] = [];
    const seekers: Watcher[] = [];
    for (const cab of this.byNet.values()) {
      const watcher: Watcher = {
        net: cab.net,
        position: [cab.car.x, cab.car.y],
        heading: cab.car.heading,
        allowedPassengers: this.allowedPassengers(cab),
        ...(!this.options.hotShift && cab.spec.perk?.id === "vipMagnet" && { vipBias: true }),
      };
      everyone.push(watcher.position);
      watchers.push(watcher);
      if (cab.onShift && !cab.fare && !this.inPickupCutoff(cab)) seekers.push(watcher);
    }
    const target = customerTarget(everyone.length);
    if (this.tick % TICK_RATE === 0) this.customers.refresh(watchers, seekers, this.now);
    const activeCabs = [...this.byNet.values()].filter((cab) => cab.onShift);
    const allInCutoff =
      activeCabs.length > 0 && activeCabs.every((cab) => this.inPickupCutoff(cab));
    if (!allInCutoff) {
      this.customers.replenish(
        target,
        watchers,
        this.now,
        this.worldAllowedPassengers(),
        this.corridor.pickupZones(this.now),
        this.corridor.enabled
          ? (position) => this.corridor.preferredDestinationsFor(position, this.now)
          : undefined,
      );
    }
    this.customers.trim(target, everyone, INTEREST_RADIUS, this.now);
    this.parcels.resize(parcelTarget(everyone.length));
    this.coins.resize(coinTarget(everyone.length), everyone, false);
  }

  private chaosFocusPositions(): Vec2[] {
    const humans: Vec2[] = [];
    const all: Vec2[] = [];
    for (const cab of this.byNet.values()) {
      if (!cab.onShift || cab.parked) continue;
      const pos: Vec2 = [cab.car.x, cab.car.y];
      all.push(pos);
      if (!cab.profile.bot) humans.push(pos);
    }
    return humans.length > 0 ? humans : all;
  }

  private nearestSpawnPoint(car: { x: number; y: number }): Vec2 {
    let nearest: Vec2 = [car.x, car.y];
    let best = Infinity;
    for (const point of this.options.city.data.spawnPoints) {
      const distance = Math.hypot(point[0] - car.x, point[1] - car.y);
      if (distance < best) {
        best = distance;
        nearest = point;
      }
    }
    return nearest;
  }

  private roadHeading(position: Vec2): number {
    return headingAlongNearestRoad(this.options.city.data.roads, position);
  }
}
