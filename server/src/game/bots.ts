import {
  CHAOS_ORB_CONFIG,
  CORRIDOR,
  IDLE_INPUT,
  ITEMS,
  LIVE_EVENT_CONFIG,
  PICKUP_RADIUS,
  POACH,
  RIVAL_DIRECTOR,
  bashLockRange,
  canStartBash,
  forwardSpeedOf,
  hasEffect,
  speedOf,
  wrapAngle,
  type DriveInput,
  type LiveEventKind,
  type QuickChatId,
  type RoadGraph,
  type Vec2,
} from "@taxiworld/shared";
import { BotRoute } from "./botRoute.ts";
import type { Cab } from "./cab.ts";
import { reservedForOther, type Customer } from "./customers.ts";
import {
  canBePoached,
  carriesHotPotato,
  carriesRobber,
  carriesTourists,
  carriesVip,
  isPoliceCab,
  isTourBus,
} from "./poaching.ts";

export const BOT_SPEED_FACTOR = 0.85;
export const BOT_CORNER_SPEED = 11;
export const BOT_BRAKING = 18;
export const BOT_REVERSE_TURN_ANGLE = 2;
export const BOT_CHASE_RADIUS = 60;
const BOT_CHASE_SECONDS = 6;
const BOT_CHASE_REST_SECONDS = 10;
export const BOT_ITEM_PATIENCE_SECONDS = 15;
export const BOT_STUCK_SECONDS = 1.2;
export const BOT_REVERSE_SECONDS = 1;
export const BOT_PLANS_PER_TICK = 8;
const BOT_SWITCH_CUSTOMER_RATIO = 0.6;
const ROAM_REACHED = 8;
const REPLAN_DRIFT = 3;
const ROUTE_DRIFT = 15;
const ROUTE_JOIN = 6;
const LOOKAHEAD_SECONDS = 0.4;
const MIN_LOOKAHEAD = 5;
const MAX_LOOKAHEAD = 12;
const SHARP_AIM_ANGLE = 0.6;
const CREEP_SPEED = 1.5;
const STOP_DEADBAND = 0.7;
const STUCK_SPEED = 1.5;
const TURBO_DISTANCE = 120;
const GOAL_REFRESH_SECONDS = 1;
const UNREACHABLE_SECONDS = 30;
const BOT_EMOTE_RADIUS = 65;
const AMBIENT_BOT_EMOTES: readonly QuickChatId[] = ["yoink", "tea", "rip", "laugh"];
const STOP_AT = {
  customer: PICKUP_RADIUS / 2,
  dropoff: 6,
  chaosOrb: CHAOS_ORB_CONFIG.claimRadius * 0.75,
  tourHub: LIVE_EVENT_CONFIG.tourHubRadius * 0.5,
  busPortal: LIVE_EVENT_CONFIG.tourBusPortalRadius * 0.5,
} as const;

export interface BotWorld {
  readonly now: number;
  readonly graph: RoadGraph;
  readonly dropoffs: readonly (Vec2 | null)[];
  readonly customers: readonly Customer[];
  readonly liveEvent?: {
    kind: LiveEventKind;
    position: Vec2;
    sites?: readonly Vec2[];
    radius: number;
    grabEventVips?: boolean;
    grabRobbers: boolean;
    grabHotPotato?: boolean;
    grabTourists?: boolean;
    hotPotatoNet?: number | null;
    hotPotatoNets?: readonly number[];
    busPortals?: readonly Vec2[];
    tourHubs?: readonly Vec2[];
  } | null;
  readonly chaosOrb?: { position: Vec2; live: boolean } | null;
  readonly crownNet?: number | null;
  readonly corridorHubs?: readonly Vec2[];
  cabs(): Iterable<Cab>;
  takePlanSlot(): boolean;
}

type Goal =
  | { kind: "customer"; customerId: number; position: Vec2 }
  | { kind: "dropoff"; destinationIndex: number; position: Vec2 }
  | { kind: "chaosOrb"; position: Vec2 }
  | { kind: "busPortal"; position: Vec2 }
  | { kind: "tourHub"; position: Vec2 }
  | { kind: "chase"; net: number; position: Vec2 }
  | { kind: "roam"; position: Vec2 };

export interface BotDecision {
  input: DriveInput;
  useItem: boolean;
  useBash?: boolean;
  emote?: QuickChatId;
}

export function isHunterBot(net: number): boolean {
  return (Math.imul(net, 2654435761) >>> 0) % 100 < RIVAL_DIRECTOR.hunterShare * 100;
}

export function botAcceptsFarSurge(net: number): boolean {
  return (Math.imul(net, 2246822519) >>> 0) % 100 < RIVAL_DIRECTOR.surgeFarShare * 100;
}

export function botAcceptsFarOrb(net: number): boolean {
  return (Math.imul(net, 3266489917) >>> 0) % 100 < RIVAL_DIRECTOR.chaosOrbFarShare * 100;
}

function isFullPoachable(cab: Cab, world: BotWorld): boolean {
  const isCrown = world.crownNet === cab.net;
  return (
    (carriesHotPotato(cab) || carriesRobber(cab) || carriesVip(cab) || isCrown) &&
    canBePoached(cab, world.now, isCrown)
  );
}

function gap(a: Vec2, x: number, y: number): number {
  return Math.hypot(a[0] - x, a[1] - y);
}

function cornerSpeed(turn: number): number {
  return BOT_CORNER_SPEED * Math.sqrt(Math.PI / 2 / turn);
}

export class BotPilot {
  private goal: Goal | null = null;
  private route: BotRoute | null = null;
  private plannedFor: Vec2 | null = null;
  private approachBlocked = false;
  private readonly unreachable = new Map<number, number>();
  private unreachableOrb: { position: Vec2; until: number } | null = null;
  private nextGoalAt = 0;
  private chaseUntil = -Infinity;
  private slowSeconds = 0;
  private escapeUntil = -Infinity;
  private escape = { throttle: -1, steer: 1 };
  private itemSince = -Infinity;
  private nextAmbientEmoteAt = -1;
  private emoteStep = 0;

  constructor(private readonly random: () => number) {}

  decide(cab: Cab, world: BotWorld, dt: number): BotDecision {
    if (world.now >= this.nextGoalAt || !this.goalValid(cab, world)) {
      this.goal = this.chooseGoal(cab, world);
      this.nextGoalAt = world.now + GOAL_REFRESH_SECONDS;
    }
    if (this.needsPlan()) this.plan(cab, world);
    const input = this.steer(cab, world, dt);
    return {
      input,
      useItem: this.wantsItem(cab, world),
      useBash: this.wantsBash(cab, world),
      emote: this.pickAmbientEmote(cab, world),
    };
  }

  resetRoute(): void {
    this.goal = null;
    this.route = null;
    this.plannedFor = null;
    this.nextGoalAt = 0;
  }

  private pickAmbientEmote(cab: Cab, world: BotWorld): QuickChatId | undefined {
    if (!cab.onShift || cab.parked) return undefined;
    const hash = (): number => {
      this.emoteStep += 1;
      return Math.imul(cab.net ^ (this.emoteStep * 374761393), 2654435761) >>> 0;
    };
    if (this.nextAmbientEmoteAt < 0) {
      this.nextAmbientEmoteAt = world.now + 2 + (hash() % 500) / 100;
      return undefined;
    }
    if (world.now < this.nextAmbientEmoteAt) return undefined;
    this.nextAmbientEmoteAt = world.now + 9 + (hash() % 900) / 100;

    let witness = false;
    for (const other of world.cabs()) {
      if (other.net === cab.net || other.parked || !other.onShift) continue;
      if (Math.hypot(other.car.x - cab.car.x, other.car.y - cab.car.y) <= BOT_EMOTE_RADIUS) {
        witness = true;
        if (!other.profile.bot) break;
      }
    }
    if (!witness) return undefined;

    if (world.crownNet === cab.net) return "crown";
    if (speedOf(cab.car) > 18) return "fire";
    return AMBIENT_BOT_EMOTES[hash() % AMBIENT_BOT_EMOTES.length]!;
  }

  private goalValid(cab: Cab, world: BotWorld): boolean {
    const goal = this.goal;
    if (!goal) return false;
    switch (goal.kind) {
      case "dropoff":
        return cab.fare?.destinationIndex === goal.destinationIndex;
      case "customer": {
        const customer = world.customers.find((c) => c.id === goal.customerId);
        if (!customer || cab.fare) return false;
        goal.position = customer.position;
        return true;
      }
      case "chase": {
        const target = [...world.cabs()].find((other) => other.net === goal.net);
        const bus = isTourBus(cab);
        const canStealTour =
          target &&
          bus &&
          cab.tourDestinations.length < LIVE_EVENT_CONFIG.tourBusCapacity &&
          carriesTourists(target);
        if (!target || (!(!bus && isFullPoachable(target, world)) && !canStealTour) || cab.fare) {
          return false;
        }
        if (world.now >= this.chaseUntil) return false;
        goal.position = [target.car.x, target.car.y];
        return true;
      }
      case "roam":
        return cab.fare === null && gap(goal.position, cab.car.x, cab.car.y) > ROAM_REACHED;
      case "busPortal":
        return (
          cab.fare === null &&
          !isTourBus(cab) &&
          Boolean(
            world.liveEvent?.busPortals?.some(
              (portal) => gap(portal, goal.position[0], goal.position[1]) < 1,
            ),
          )
        );
      case "tourHub":
        return (
          cab.fare === null &&
          carriesTourists(cab) &&
          cab.tourDestinations.some((destIdx) => {
            const point = world.dropoffs[destIdx];
            return (
              point !== null &&
              point !== undefined &&
              gap(point, goal.position[0], goal.position[1]) < 1
            );
          })
        );
      case "chaosOrb":
        return (
          cab.fare === null &&
          world.chaosOrb != null &&
          !this.orbUnreachable(goal.position, world.now) &&
          gap(goal.position, world.chaosOrb.position[0], world.chaosOrb.position[1]) < 1
        );
    }
  }

  private chooseGoal(cab: Cab, world: BotWorld): Goal {
    if (cab.fare) {
      const { destinationIndex } = cab.fare;
      return { kind: "dropoff", destinationIndex, position: world.dropoffs[destinationIndex]! };
    }
    const tourGoal = this.tourBusGoal(cab, world);
    if (tourGoal) return tourGoal;
    return (
      this.chaosOrbGoal(cab, world) ??
      this.busPortalGoal(cab, world) ??
      this.chaseGoal(cab, world) ??
      this.customerGoal(cab, world) ??
      this.roamGoal(cab, world.graph.nodes, world.corridorHubs)
    );
  }

  private nearestOnboardTourStop(cab: Cab, world: BotWorld): Vec2 | null {
    let best: Vec2 | null = null;
    let bestDist = Infinity;
    for (const destIdx of cab.tourDestinations) {
      const point = world.dropoffs[destIdx];
      if (!point) continue;
      const d = gap(point, cab.car.x, cab.car.y);
      if (d < bestDist) {
        bestDist = d;
        best = point;
      }
    }
    return best;
  }

  private tourBusGoal(cab: Cab, world: BotWorld): Goal | null {
    if (!isTourBus(cab)) return null;
    const count = cab.tourDestinations.length;
    const tourEffect = cab.effects.find((e) => e.kind === "tourBus");
    const shouldUnload = count >= 5 || (count > 0 && (tourEffect?.remaining ?? 0) <= 10);
    if (shouldUnload) {
      const stop = this.nearestOnboardTourStop(cab, world);
      if (stop) return { kind: "tourHub", position: stop };
    }
    if (count < LIVE_EVENT_CONFIG.tourBusCapacity) {
      let best: Customer | null = null;
      let bestDist: number = LIVE_EVENT_CONFIG.botPullRadius;
      for (const customer of world.customers) {
        if (customer.role !== "tourist") continue;
        if ((this.unreachable.get(customer.id) ?? -Infinity) > world.now) continue;
        const d = gap(customer.position, cab.car.x, cab.car.y);
        if (d < bestDist) {
          bestDist = d;
          best = customer;
        }
      }
      if (best) return { kind: "customer", customerId: best.id, position: best.position };
    }
    if (count > 0) {
      const stop = this.nearestOnboardTourStop(cab, world);
      if (stop) return { kind: "tourHub", position: stop };
    }
    const sites = world.liveEvent?.sites;
    if (sites && sites.length > 0) {
      let bestSite = sites[0]!;
      let bestDist = gap(bestSite, cab.car.x, cab.car.y);
      for (const site of sites) {
        const d = gap(site, cab.car.x, cab.car.y);
        if (d < bestDist) {
          bestDist = d;
          bestSite = site;
        }
      }
      if (bestDist > ROAM_REACHED) return { kind: "roam", position: bestSite };
    }
    return null;
  }

  private busPortalGoal(cab: Cab, world: BotWorld): Goal | null {
    if (isTourBus(cab) || !world.liveEvent?.grabTourists) return null;
    const portals = world.liveEvent.busPortals;
    if (!portals || portals.length === 0) return null;
    if (cab.net % 10 >= 3) return null;
    let bestPortal: Vec2 | null = null;
    let bestDist: number = LIVE_EVENT_CONFIG.botPullRadius;
    for (const portal of portals) {
      const d = gap(portal, cab.car.x, cab.car.y);
      if (d < bestDist) {
        bestDist = d;
        bestPortal = portal;
      }
    }
    return bestPortal ? { kind: "busPortal", position: bestPortal } : null;
  }

  private orbUnreachable(position: Vec2, now: number): boolean {
    return (
      this.unreachableOrb !== null &&
      now < this.unreachableOrb.until &&
      gap(this.unreachableOrb.position, position[0], position[1]) < 1
    );
  }

  private chaosOrbGoal(cab: Cab, world: BotWorld): Goal | null {
    const orb = world.chaosOrb;
    if (!orb || this.orbUnreachable(orb.position, world.now)) return null;
    const dist = gap(orb.position, cab.car.x, cab.car.y);
    if (dist > CHAOS_ORB_CONFIG.botPullRadius) return null;
    if (dist > RIVAL_DIRECTOR.globalEventNearRadius && !botAcceptsFarOrb(cab.net)) return null;
    return { kind: "chaosOrb", position: orb.position };
  }

  private chaseGoal(cab: Cab, world: BotWorld): Goal | null {
    const hunter = isHunterBot(cab.net);
    const chaseRadius = hunter ? RIVAL_DIRECTOR.hunterChaseRadius : BOT_CHASE_RADIUS;
    const restSeconds = hunter ? RIVAL_DIRECTOR.hunterChaseRestSeconds : BOT_CHASE_REST_SECONDS;
    const chasing = this.goal?.kind === "chase" && world.now < this.chaseUntil;
    if (!chasing && world.now < this.chaseUntil + restSeconds) return null;
    if (world.now - cab.lastPoachAt < POACH.botCooldownSeconds) return null;
    const { x, y } = cab.car;
    const bus = isTourBus(cab);
    for (const other of world.cabs()) {
      const canStealTour =
        bus &&
        cab.tourDestinations.length < LIVE_EVENT_CONFIG.tourBusCapacity &&
        carriesTourists(other);
      if (other === cab || (!(!bus && isFullPoachable(other, world)) && !canStealTour)) continue;
      const position: Vec2 = [other.car.x, other.car.y];
      const isHotTarget =
        carriesHotPotato(other) ||
        world.liveEvent?.hotPotatoNet === other.net ||
        Boolean(world.liveEvent?.hotPotatoNets?.includes(other.net));
      const maxRange = isHotTarget
        ? Math.max(chaseRadius, LIVE_EVENT_CONFIG.botHotPotatoChaseRadius)
        : chaseRadius;
      if (gap(position, x, y) > maxRange || !world.graph.isClear([x, y], position)) continue;
      if (!chasing) this.chaseUntil = world.now + BOT_CHASE_SECONDS;
      return { kind: "chase", net: other.net, position };
    }
    return null;
  }

  private customerGoal(cab: Cab, world: BotWorld): Goal | null {
    if (isTourBus(cab)) return null;
    const current = this.goal?.kind === "customer" ? this.goal.customerId : null;
    let nearest: Customer | null = null;
    let best = Infinity;
    const allowFarSurge = botAcceptsFarSurge(cab.net);
    for (const customer of world.customers) {
      if (customer.role === "tourist") continue;
      if (reservedForOther(customer, cab.net, world.now)) continue;
      if (customer.role === "eventVip" && world.liveEvent?.grabEventVips === false) {
        continue;
      }
      if (customer.role === "robber" && (isPoliceCab(cab) || !world.liveEvent?.grabRobbers)) {
        continue;
      }
      if (customer.role === "hotPotato" && !world.liveEvent?.grabHotPotato) {
        continue;
      }
      if ((this.unreachable.get(customer.id) ?? -Infinity) > world.now) continue;
      const distance = gap(customer.position, cab.car.x, cab.car.y);
      let weighed = customer.id === current ? distance * BOT_SWITCH_CUSTOMER_RATIO : distance;
      const eventSites = world.liveEvent?.sites?.length
        ? world.liveEvent.sites
        : world.liveEvent
          ? [world.liveEvent.position]
          : [];
      const nearEventSite =
        world.liveEvent !== null &&
        world.liveEvent !== undefined &&
        eventSites.some(
          (site) => gap(customer.position, site[0], site[1]) <= world.liveEvent!.radius,
        );
      if (
        world.liveEvent &&
        distance <= LIVE_EVENT_CONFIG.botPullRadius &&
        (distance <= RIVAL_DIRECTOR.globalEventNearRadius || allowFarSurge) &&
        (customer.role === "eventVip" ||
          (customer.role === "hotPotato" && world.liveEvent.grabHotPotato) ||
          (customer.role === "robber" && world.liveEvent.grabRobbers) ||
          nearEventSite)
      ) {
        weighed *= customer.role === "robber" ? 0.3 : customer.role === "hotPotato" ? 0.35 : 0.45;
      }
      if (weighed < best) {
        best = weighed;
        nearest = customer;
      }
    }
    return nearest && { kind: "customer", customerId: nearest.id, position: nearest.position };
  }

  private roamGoal(cab: Cab, nodes: readonly Vec2[], corridorHubs?: readonly Vec2[]): Goal {
    const { x, y } = cab.car;
    if (this.goal?.kind === "roam" && gap(this.goal.position, x, y) > ROAM_REACHED) {
      return this.goal;
    }
    if (corridorHubs && corridorHubs.length > 0 && nodes.length > 0 && this.random() < 0.7) {
      const hub = corridorHubs[Math.floor(this.random() * corridorHubs.length)]!;
      const hubNodes = nodes.filter((node) => gap(node, hub[0], hub[1]) <= CORRIDOR.hubRadius);
      if (hubNodes.length > 0) {
        return { kind: "roam", position: hubNodes[Math.floor(this.random() * hubNodes.length)]! };
      }
    }
    const node = nodes[Math.floor(this.random() * nodes.length)] ?? [x, y];
    return { kind: "roam", position: node };
  }

  private needsPlan(): boolean {
    const goal = this.goal;
    if (!goal || goal.kind === "chase") return false;
    if (!this.route || !this.plannedFor) return true;
    return (
      gap(this.plannedFor, goal.position[0], goal.position[1]) > REPLAN_DRIFT ||
      this.route.offset > ROUTE_DRIFT
    );
  }

  private plan(cab: Cab, world: BotWorld): void {
    if (!world.takePlanSlot()) return;
    const goal = this.goal!;
    const target = goal.position;
    const here: Vec2 = [cab.car.x, cab.car.y];
    const road = world.graph.path(here, target) ?? [];
    this.approachBlocked = !world.graph.isClear(road.at(-1) ?? here, target);
    const points = [...road];
    if (!road[0] || gap(road[0], here[0], here[1]) > ROUTE_JOIN) points.unshift(here);
    if (!this.approachBlocked || road.length === 0) points.push(target);
    this.route = new BotRoute(points);
    this.plannedFor = [target[0], target[1]];
    if (this.approachBlocked && goal.kind === "customer") {
      this.unreachable.set(goal.customerId, world.now + UNREACHABLE_SECONDS);
      this.nextGoalAt = world.now;
    }
    if (this.approachBlocked && goal.kind === "chaosOrb") {
      this.unreachableOrb = {
        position: [target[0], target[1]],
        until: world.now + UNREACHABLE_SECONDS,
      };
      this.nextGoalAt = world.now;
    }
  }

  private replan(): void {
    this.plannedFor = null;
  }

  private aimPoint(cab: Cab): Vec2 {
    const goal = this.goal!;
    if (goal.kind === "chase" || !this.route) return goal.position;
    this.route.follow(cab.car.x, cab.car.y);
    const lookahead = speedOf(cab.car) * LOOKAHEAD_SECONDS;
    return this.route.pointAhead(Math.max(MIN_LOOKAHEAD, Math.min(MAX_LOOKAHEAD, lookahead)));
  }

  private targetSpeed(cab: Cab, angle: number, world: BotWorld): number {
    const goal = this.goal!;
    const sharp = Math.abs(angle) > SHARP_AIM_ANGLE;
    const top = sharp ? BOT_CORNER_SPEED : cab.spec.maxSpeed * BOT_SPEED_FACTOR;
    if (goal.kind === "chase" || !this.route) return top;
    const cruise = Math.min(top, this.route.speedLimit(BOT_BRAKING, cornerSpeed));
    if (
      goal.kind === "roam" ||
      goal.kind === "busPortal" ||
      (goal.kind === "chaosOrb" && world.chaosOrb?.live)
    )
      return cruise;
    if (goal.kind === "tourHub") {
      return Math.min(cruise, LIVE_EVENT_CONFIG.tourHopOffSpeed * 0.85);
    }
    if (goal.kind === "customer" && isTourBus(cab)) {
      return Math.min(cruise, LIVE_EVENT_CONFIG.tourBusScoopSpeed * 0.85);
    }
    const stopAt = STOP_AT[goal.kind];
    const target = this.approachBlocked ? this.route.end : goal.position;
    if (gap(target, cab.car.x, cab.car.y) <= stopAt) return 0;
    const room = Math.max(0, this.route.remaining - stopAt);
    return Math.min(cruise, Math.max(CREEP_SPEED, Math.sqrt(2 * BOT_BRAKING * room)));
  }

  private steer(cab: Cab, world: BotWorld, dt: number): DriveInput {
    if (!this.goal) return { ...IDLE_INPUT };
    const { car } = cab;
    const speed = speedOf(car);
    if (world.now < this.escapeUntil) return { ...IDLE_INPUT, ...this.escape };
    const point = this.aimPoint(cab);
    const angle = wrapAngle(Math.atan2(point[1] - car.y, point[0] - car.x) - car.heading);
    const targetSpeed = this.targetSpeed(cab, angle, world);
    const forward = forwardSpeedOf(car);
    if (targetSpeed === 0) {
      this.slowSeconds = 0;
      const throttle = forward > STOP_DEADBAND ? -1 : forward < -STOP_DEADBAND ? 1 : 0;
      return { ...IDLE_INPUT, throttle, handbrake: throttle === 0 };
    }
    const turningRound = Math.abs(angle) > BOT_REVERSE_TURN_ANGLE && speed < BOT_CORNER_SPEED;
    const lock = angle >= 0 ? 1 : -1;
    if (this.stuck(speed, turningRound ? BOT_CORNER_SPEED : targetSpeed, dt)) {
      this.escapeUntil = world.now + BOT_REVERSE_SECONDS;
      this.escape = turningRound ? { throttle: 1, steer: lock } : { throttle: -1, steer: -lock };
      this.replan();
    }
    if (turningRound) return { ...IDLE_INPUT, throttle: -1, steer: -lock };
    let throttle = 0;
    if (forward < targetSpeed) throttle = 1;
    else if (forward > targetSpeed + 3) throttle = -1;
    return {
      ...IDLE_INPUT,
      throttle,
      steer: Math.max(-1, Math.min(1, angle * 2)),
      handbrake: Math.abs(angle) > 1.2 && speed > 15,
      nitro:
        (this.goal.kind === "chase" && throttle > 0) ||
        (this.goal.kind === "chaosOrb" && throttle > 0 && Math.abs(angle) < 0.35),
    };
  }

  private stuck(speed: number, wanted: number, dt: number): boolean {
    const crawling = speed < Math.min(STUCK_SPEED, wanted / 2);
    this.slowSeconds = crawling ? this.slowSeconds + dt : 0;
    if (this.slowSeconds < BOT_STUCK_SECONDS) return false;
    this.slowSeconds = 0;
    return true;
  }

  private wantsBash(cab: Cab, world: BotWorld): boolean {
    if (this.goal?.kind !== "chase" || !cab.onShift || cab.parked) return false;
    if (!canStartBash(cab.car) || world.now < cab.bashCooldownUntil) return false;
    const range = bashLockRange(cab.spec, hasEffect(cab.effects, "slingshot"));
    for (const other of world.cabs()) {
      if (other.net !== this.goal.net) continue;
      return gap([other.car.x, other.car.y], cab.car.x, cab.car.y) <= range;
    }
    return false;
  }

  private wantsItem(cab: Cab, world: BotWorld): boolean {
    if (!cab.item) {
      this.itemSince = Infinity;
      return false;
    }
    if (this.itemSince === Infinity) this.itemSince = world.now;
    if (world.now - this.itemSince >= BOT_ITEM_PATIENCE_SECONDS) return true;
    const rivals = [...world.cabs()].filter((other) => other !== cab && !other.parked);
    const { x, y, heading } = cab.car;
    const fx = Math.cos(heading);
    const fy = Math.sin(heading);
    const near = (radius: number, ahead?: boolean, carrying?: boolean) =>
      rivals.some((other) => {
        const dx = other.car.x - x;
        const dy = other.car.y - y;
        if (Math.hypot(dx, dy) > radius) return false;
        if (ahead !== undefined && dx * fx + dy * fy > 0 !== ahead) return false;
        return !carrying || other.fare !== null;
      });
    switch (cab.item) {
      case "juggernaut":
        return (
          (this.goal?.kind === "chase" && near(30, true, true)) ||
          (cab.fare !== null && near(25, true))
        );
      case "magnet":
        return (
          cab.fare !== null ||
          world.customers.some(
            (customer) => gap(customer.position, x, y) <= ITEMS.magnet.fareRadius,
          )
        );
      case "superBumper":
        return near(30, true);
      case "overdrive":
        return cab.fare !== null && (this.route?.remaining ?? 0) > TURBO_DISTANCE;
      case "vault":
        return (cab.fare !== null && speedOf(cab.car) > 8) || near(20, true);
      case "midas":
        return cab.fare !== null || near(35);
      case "tubeExpress":
        return (cab.fare !== null && (this.route?.remaining ?? 0) > 100) || cab.fare === null;
      case "royalEscort":
        return cab.fare !== null || near(30);
      case "driftStorm":
        return cab.fare !== null || near(25);
      case "rc":
        return cab.fare !== null || near(25);
      case "oilSlick":
        return near(35, false);
      case "rocketSpring":
        return near(35, false) || (cab.fare === null && near(30));
    }
  }
}
