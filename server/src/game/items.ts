import {
  HAIL_HORN_WALK_SPEED,
  ITEMS,
  ITEM_IDS,
  ITEM_TIERS,
  ITEM_TIER_WEIGHTS,
  PARCELS,
  PICKUP_RADIUS,
  PIGEON_HIT_RADIUS,
  PIGEON_LIFETIME,
  addEffect,
  hasEffect,
  type GameEvent,
  type ItemId,
  type ItemTier,
  type ParcelView,
  type PigeonView,
  type SlickView,
  type Vec2,
} from "@taxiworld/shared";
import type { Cab } from "./cab.ts";
import type { CustomerPool } from "./customers.ts";

export function parcelTarget(cabs: number): number {
  const wanted = Math.round(PARCELS.base + PARCELS.perCab * cabs);
  return Math.min(PARCELS.max, Math.max(PARCELS.min, wanted));
}

export function tierWeights(poorness: number): Record<ItemTier, number> {
  const weights = {} as Record<ItemTier, number>;
  for (const tier of ITEM_TIERS) {
    const { richest, poorest } = ITEM_TIER_WEIGHTS[tier];
    weights[tier] = richest + (poorest - richest) * poorness;
  }
  return weights;
}

export function rollItem(random: () => number, poorness: number): ItemId {
  const weights = tierWeights(poorness);
  const total = ITEM_TIERS.reduce((sum, tier) => sum + weights[tier], 0);
  let roll = random() * total;
  const tier = ITEM_TIERS.find((candidate) => (roll -= weights[candidate]) < 0) ?? "common";
  const items = ITEM_IDS.filter((item) => ITEMS[item].tier === tier);
  return items[Math.floor(random() * items.length)]!;
}

export interface Parcel {
  id: number;
  position: Vec2;
  respawnAt: number | null;
}

export class ParcelField {
  readonly parcels: Parcel[] = [];
  private nextId = 1;

  constructor(
    private readonly spots: readonly Vec2[],
    private readonly random: () => number,
  ) {}

  resize(target: number): void {
    if (this.spots.length === 0) return;
    while (this.parcels.length < target) {
      const spot = this.spots[Math.floor(this.random() * this.spots.length)]!;
      this.parcels.push({ id: this.nextId++, position: spot, respawnAt: null });
    }
    while (this.parcels.length > target) {
      const waiting = this.parcels.findIndex((parcel) => parcel.respawnAt !== null);
      this.parcels.splice(waiting === -1 ? this.parcels.length - 1 : waiting, 1);
    }
  }

  respawn(now: number): void {
    for (const parcel of this.parcels) {
      if (parcel.respawnAt !== null && now >= parcel.respawnAt) parcel.respawnAt = null;
    }
  }

  collect(x: number, y: number, now: number): Parcel | null {
    const parcel = this.parcels.find(
      (candidate) =>
        candidate.respawnAt === null &&
        Math.hypot(candidate.position[0] - x, candidate.position[1] - y) <= PARCELS.pickupRadius,
    );
    if (parcel) parcel.respawnAt = now + PARCELS.respawnSeconds;
    return parcel ?? null;
  }

  views(): ParcelView[] {
    return this.parcels
      .filter((parcel) => parcel.respawnAt === null)
      .map((parcel) => ({ id: parcel.id, x: parcel.position[0], y: parcel.position[1] }));
  }
}

export interface Slick {
  id: number;
  position: Vec2;
  remaining: number;
  hit: Set<number>;
}

export interface Pigeon {
  id: number;
  x: number;
  y: number;
  owner: number;
  target: number;
  age: number;
}

export interface ItemContext {
  readonly now: number;
  readonly customers: CustomerPool;
  cabs(): Iterable<Cab>;
  cab(net: number): Cab | undefined;
  spin(cab: Cab, cause: "slick" | "pigeon", seconds: number): void;
  pigeonStrike(owner: Cab, target: Cab): void;
  emit(event: GameEvent): void;
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class ItemSystem {
  readonly slicks: Slick[] = [];
  readonly pigeons: Pigeon[] = [];
  private nextId = 1;

  constructor(private readonly context: ItemContext) {}

  use(cab: Cab): boolean {
    const item = cab.item;
    if (!item || !this.activate(cab, item)) return false;
    cab.item = null;
    this.context.emit({ kind: "itemUsed", net: cab.net, item });
    return true;
  }

  step(dt: number): void {
    this.stepSlicks(dt);
    this.stepPigeons(dt);
    this.walkToHorns(dt);
  }

  slickViews(): SlickView[] {
    return this.slicks.map((slick) => ({
      id: slick.id,
      x: slick.position[0],
      y: slick.position[1],
      remaining: slick.remaining,
    }));
  }

  pigeonViews(): PigeonView[] {
    return this.pigeons.map((pigeon) => ({
      id: pigeon.id,
      x: pigeon.x,
      y: pigeon.y,
      target: pigeon.target,
    }));
  }

  private activate(cab: Cab, item: ItemId): boolean {
    switch (item) {
      case "turboTea":
        addEffect(cab.effects, "turbo", ITEMS.turboTea.seconds);
        return true;
      case "oilSlick":
        this.dropSlick(cab);
        return true;
      case "hailHorn":
        addEffect(cab.effects, "horn", ITEMS.hailHorn.seconds);
        return true;
      case "brollyShield":
        addEffect(cab.effects, "shield", ITEMS.brollyShield.seconds);
        return true;
      case "peaSouper":
        for (const rival of this.rivalsOf(cab)) {
          if (distance(rival.car, cab.car) <= ITEMS.peaSouper.reach) {
            addEffect(rival.effects, "fog", ITEMS.peaSouper.seconds);
          }
        }
        return true;
      case "pigeonStrike":
        return this.launchPigeons(cab);
      case "doubleDecker":
        addEffect(cab.effects, "doubleDecker", ITEMS.doubleDecker.seconds);
        return true;
    }
  }

  private *rivalsOf(cab: Cab): Generator<Cab> {
    for (const other of this.context.cabs()) if (other !== cab && !other.parked) yield other;
  }

  private dropSlick(cab: Cab): void {
    const behind = cab.spec.radius + ITEMS.oilSlick.radius + 0.5;
    this.slicks.push({
      id: this.nextId++,
      position: [
        cab.car.x - Math.cos(cab.car.heading) * behind,
        cab.car.y - Math.sin(cab.car.heading) * behind,
      ],
      remaining: ITEMS.oilSlick.lifetime,
      hit: new Set([cab.net]),
    });
  }

  private launchPigeons(cab: Cab): boolean {
    const fx = Math.cos(cab.car.heading);
    const fy = Math.sin(cab.car.heading);
    let target: Cab | null = null;
    let best: number = ITEMS.pigeonStrike.reach;
    for (const rival of this.rivalsOf(cab)) {
      const dx = rival.car.x - cab.car.x;
      const dy = rival.car.y - cab.car.y;
      const gap = Math.hypot(dx, dy);
      if (dx * fx + dy * fy > 0 && gap <= best) {
        best = gap;
        target = rival;
      }
    }
    if (!target) return false;
    this.pigeons.push({
      id: this.nextId++,
      x: cab.car.x,
      y: cab.car.y,
      owner: cab.net,
      target: target.net,
      age: 0,
    });
    return true;
  }

  private stepSlicks(dt: number): void {
    for (const slick of this.slicks) {
      slick.remaining -= dt;
      const [sx, sy] = slick.position;
      for (const cab of this.context.cabs()) {
        if (slick.hit.has(cab.net) || cab.car.airborne) continue;
        if (Math.hypot(cab.car.x - sx, cab.car.y - sy) > ITEMS.oilSlick.radius) continue;
        slick.hit.add(cab.net);
        if (hasEffect(cab.effects, "shield")) continue;
        addEffect(cab.effects, "slick", ITEMS.oilSlick.spinSeconds);
        this.context.spin(cab, "slick", ITEMS.oilSlick.spinSeconds);
      }
    }
    this.removeWhere(this.slicks, (slick) => slick.remaining <= 0);
  }

  private stepPigeons(dt: number): void {
    const landed = new Set<Pigeon>();
    for (const pigeon of this.pigeons) {
      pigeon.age += dt;
      const target = this.context.cab(pigeon.target);
      if (!target || pigeon.age > PIGEON_LIFETIME) {
        landed.add(pigeon);
        continue;
      }
      const gap = distance(pigeon, target.car);
      const travel = ITEMS.pigeonStrike.speed * dt;
      if (gap > travel) {
        pigeon.x += ((target.car.x - pigeon.x) / gap) * travel;
        pigeon.y += ((target.car.y - pigeon.y) / gap) * travel;
      } else {
        pigeon.x = target.car.x;
        pigeon.y = target.car.y;
      }
      if (distance(pigeon, target.car) > PIGEON_HIT_RADIUS) continue;
      landed.add(pigeon);
      if (hasEffect(target.effects, "shield")) continue;
      this.context.spin(target, "pigeon", ITEMS.pigeonStrike.spinSeconds);
      const owner = this.context.cab(pigeon.owner);
      if (owner) this.context.pigeonStrike(owner, target);
    }
    this.removeWhere(this.pigeons, (pigeon) => landed.has(pigeon));
  }

  private walkToHorns(dt: number): void {
    const { customers, now } = this.context;
    for (const cab of this.context.cabs()) {
      if (cab.fare || !cab.onShift || !hasEffect(cab.effects, "horn")) continue;
      const customer = customers.nearestAvailable(
        cab.car.x,
        cab.car.y,
        ITEMS.hailHorn.reach,
        cab.net,
        now,
      );
      if (!customer) continue;
      const dx = cab.car.x - customer.position[0];
      const dy = cab.car.y - customer.position[1];
      const gap = Math.hypot(dx, dy);
      const step = Math.min(HAIL_HORN_WALK_SPEED * dt, Math.max(0, gap - PICKUP_RADIUS / 2));
      if (step <= 0) continue;
      customer.position[0] += (dx / gap) * step;
      customer.position[1] += (dy / gap) * step;
      customer.stop = null;
    }
  }

  private removeWhere<T>(list: T[], remove: (item: T) => boolean): void {
    for (let i = list.length - 1; i >= 0; i--) if (remove(list[i]!)) list.splice(i, 1);
  }
}
