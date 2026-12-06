import {
  IDLE_INPUT,
  ITEMS,
  PICKUP_RADIUS,
  POACH,
  speedOf,
  type DriveInput,
  type RoadGraph,
  type Vec2,
} from "@taxiworld/shared";
import type { Cab } from "./cab.ts";
import { reservedForOther, type Customer } from "./customers.ts";
import { canBePoached } from "./poaching.ts";

export const BOT_SPEED_FACTOR = 0.85;
export const BOT_CORNER_SPEED = 11;
export const BOT_BRAKING = 18;
export const BOT_REVERSE_TURN_ANGLE = 2;
export const BOT_CHASE_RADIUS = 60;
export const BOT_ITEM_PATIENCE_SECONDS = 15;
export const BOT_STUCK_SECONDS = 1.2;
export const BOT_REVERSE_SECONDS = 1;
export const BOT_PLANS_PER_TICK = 4;
const WAYPOINT_REACHED = 8;
const REPLAN_DRIFT = 25;
const GOAL_REFRESH_SECONDS = 1;
const UNREACHABLE_SECONDS = 30;

export interface BotWorld {
  readonly now: number;
  readonly graph: RoadGraph;
  readonly dropoffs: readonly (Vec2 | null)[];
  readonly customers: readonly Customer[];
  cabs(): Iterable<Cab>;
  takePlanSlot(): boolean;
}

type Goal =
  | { kind: "customer"; customerId: number; position: Vec2 }
  | { kind: "dropoff"; destinationIndex: number; position: Vec2 }
  | { kind: "chase"; net: number; position: Vec2 }
  | { kind: "roam"; position: Vec2 };

export interface BotDecision {
  input: DriveInput;
  useItem: boolean;
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function gap(a: Vec2, x: number, y: number): number {
  return Math.hypot(a[0] - x, a[1] - y);
}

export class BotPilot {
  private goal: Goal | null = null;
  private path: Vec2[] = [];
  private plannedFor: Vec2 | null = null;
  private approachBlocked = false;
  private readonly unreachable = new Map<number, number>();
  private waypoint = 0;
  private nextGoalAt = 0;
  private slowSeconds = 0;
  private reverseUntil = -Infinity;
  private reverseSteer = 1;
  private itemSince = -Infinity;

  constructor(private readonly random: () => number) {}

  decide(cab: Cab, world: BotWorld, dt: number): BotDecision {
    if (world.now >= this.nextGoalAt || !this.goalValid(cab, world)) {
      this.goal = this.chooseGoal(cab, world);
      this.nextGoalAt = world.now + GOAL_REFRESH_SECONDS;
    }
    if (this.goal && this.needsPlan()) this.plan(cab, world);
    const input = this.steer(cab, world, dt);
    return { input, useItem: this.wantsItem(cab, world) };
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
        if (!target || !canBePoached(target, world.now) || cab.fare) return false;
        goal.position = [target.car.x, target.car.y];
        return true;
      }
      case "roam":
        return cab.fare === null && gap(goal.position, cab.car.x, cab.car.y) > WAYPOINT_REACHED;
    }
  }

  private chooseGoal(cab: Cab, world: BotWorld): Goal {
    if (cab.fare) {
      const { destinationIndex } = cab.fare;
      return { kind: "dropoff", destinationIndex, position: world.dropoffs[destinationIndex]! };
    }
    const { x, y } = cab.car;
    if (world.now - cab.lastPoachAt >= POACH.botCooldownSeconds) {
      for (const other of world.cabs()) {
        if (other === cab || !canBePoached(other, world.now)) continue;
        const position: Vec2 = [other.car.x, other.car.y];
        const close = Math.hypot(other.car.x - x, other.car.y - y) <= BOT_CHASE_RADIUS;
        if (close && world.graph.isClear([x, y], position)) {
          return { kind: "chase", net: other.net, position };
        }
      }
    }
    let nearest: Customer | null = null;
    let best = Infinity;
    for (const customer of world.customers) {
      const reserved = reservedForOther(customer, cab.net, world.now);
      const distance = gap(customer.position, x, y);
      const avoided = (this.unreachable.get(customer.id) ?? -Infinity) > world.now;
      if (!reserved && !avoided && distance < best) {
        best = distance;
        nearest = customer;
      }
    }
    if (nearest) return { kind: "customer", customerId: nearest.id, position: nearest.position };
    const nodes = world.graph.nodes;
    const node = nodes[Math.floor(this.random() * nodes.length)] ?? [x, y];
    return { kind: "roam", position: node };
  }

  private needsPlan(): boolean {
    const goal = this.goal!;
    if (goal.kind === "chase") return false;
    return (
      !this.plannedFor || gap(this.plannedFor, goal.position[0], goal.position[1]) > REPLAN_DRIFT
    );
  }

  private plan(cab: Cab, world: BotWorld): void {
    if (!world.takePlanSlot()) return;
    const goal = this.goal!;
    const target = goal.position;
    this.path = world.graph.route([cab.car.x, cab.car.y], target) ?? [];
    this.plannedFor = [target[0], target[1]];
    this.waypoint = 0;
    const end = this.path.at(-1) ?? [cab.car.x, cab.car.y];
    this.approachBlocked = !world.graph.isClear(end, target);
    if (this.approachBlocked && goal.kind === "customer") {
      this.unreachable.set(goal.customerId, world.now + UNREACHABLE_SECONDS);
      this.nextGoalAt = world.now;
    }
  }

  private replan(): void {
    this.plannedFor = null;
  }

  private cornerSpeed(cab: Cab): number {
    const next = this.path[this.waypoint];
    const after = this.path[this.waypoint + 1];
    if (!next || !after || this.goal!.kind === "chase") return Infinity;
    const { x, y } = cab.car;
    const turn = wrapAngle(
      Math.atan2(after[1] - next[1], after[0] - next[0]) - Math.atan2(next[1] - y, next[0] - x),
    );
    if (Math.abs(turn) < 0.5) return Infinity;
    return Math.sqrt(BOT_CORNER_SPEED ** 2 + 2 * BOT_BRAKING * gap(next, x, y));
  }

  private aimPoint(cab: Cab): { point: Vec2; final: boolean } {
    const { x, y } = cab.car;
    while (
      this.waypoint < this.path.length &&
      gap(this.path[this.waypoint]!, x, y) < WAYPOINT_REACHED
    ) {
      this.waypoint++;
    }
    const goal = this.goal!.position;
    const next = this.path[this.waypoint];
    if (this.goal!.kind === "chase") return { point: goal, final: true };
    if (!next)
      return { point: this.approachBlocked ? (this.path.at(-1) ?? goal) : goal, final: true };
    return { point: next, final: false };
  }

  private steer(cab: Cab, world: BotWorld, dt: number): DriveInput {
    if (!this.goal) return { ...IDLE_INPUT };
    const { car, spec } = cab;
    const speed = speedOf(car);
    if (world.now < this.reverseUntil) {
      return { ...IDLE_INPUT, throttle: -1, steer: this.reverseSteer };
    }
    const { point, final } = this.aimPoint(cab);
    const toGoal = gap(final ? point : this.goal.position, car.x, car.y);
    const angle = wrapAngle(Math.atan2(point[1] - car.y, point[0] - car.x) - car.heading);
    if (Math.abs(angle) > BOT_REVERSE_TURN_ANGLE && speed < BOT_CORNER_SPEED) {
      return { ...IDLE_INPUT, throttle: -1, steer: angle > 0 ? -1 : 1 };
    }
    let targetSpeed = Math.min(spec.maxSpeed * BOT_SPEED_FACTOR, this.cornerSpeed(cab));
    if (Math.abs(angle) > 0.6) targetSpeed = BOT_CORNER_SPEED;
    const stopping = this.goal.kind === "customer" || this.goal.kind === "dropoff";
    if (stopping && final) {
      const stopAt = this.goal.kind === "customer" ? PICKUP_RADIUS / 2 : 6;
      targetSpeed = toGoal <= stopAt ? 0 : Math.min(targetSpeed, (toGoal - stopAt) * 0.9 + 1);
    }
    this.watchForStuck(speed, targetSpeed, angle, world.now, dt);
    const forward = car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
    let throttle = 0;
    if (targetSpeed === 0) throttle = forward > 0.3 ? -1 : 0;
    else if (forward < targetSpeed) throttle = 1;
    else if (forward > targetSpeed + 3) throttle = -1;
    return {
      ...IDLE_INPUT,
      throttle,
      steer: Math.max(-1, Math.min(1, angle * 2)),
      handbrake: targetSpeed > 0 && Math.abs(angle) > 1.2 && speed > 15,
    };
  }

  private watchForStuck(
    speed: number,
    targetSpeed: number,
    angle: number,
    now: number,
    dt: number,
  ): void {
    this.slowSeconds = targetSpeed > 3 && speed < 1.5 ? this.slowSeconds + dt : 0;
    if (this.slowSeconds < BOT_STUCK_SECONDS) return;
    this.slowSeconds = 0;
    this.reverseUntil = now + BOT_REVERSE_SECONDS;
    this.reverseSteer = angle >= 0 ? -1 : 1;
    this.replan();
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
      case "turboTea":
        return cab.fare !== null && this.path.length - this.waypoint > 3;
      case "oilSlick":
        return near(25, false);
      case "hailHorn":
        return (
          !cab.fare &&
          world.customers.some((customer) => gap(customer.position, x, y) <= ITEMS.hailHorn.reach)
        );
      case "brollyShield":
        return cab.fare !== null && near(20);
      case "peaSouper":
        return near(ITEMS.peaSouper.reach);
      case "pigeonStrike":
        return near(ITEMS.pigeonStrike.reach, true, true);
      case "doubleDecker":
        return this.goal?.kind === "chase" && near(30, true, true);
    }
  }
}
