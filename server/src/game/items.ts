import {
  ITEMS,
  ITEM_IDS,
  ITEM_TIERS,
  ITEM_TIER_WEIGHTS,
  PARCELS,
  addEffect,
  type GameEvent,
  type ItemId,
  type ItemTier,
  type ParcelView,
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

const STREET_PARCEL_EXCLUDED: ReadonlySet<ItemId> = new Set(["pinball"]);

export function rollItem(random: () => number, poorness: number): ItemId {
  const weights = tierWeights(poorness);
  const total = ITEM_TIERS.reduce((sum, tier) => sum + weights[tier], 0);
  let roll = random() * total;
  const tier = ITEM_TIERS.find((candidate) => (roll -= weights[candidate]) < 0) ?? "common";
  const filtered = ITEM_IDS.filter(
    (item) => ITEMS[item].tier === tier && !STREET_PARCEL_EXCLUDED.has(item),
  );
  const items =
    filtered.length > 0 ? filtered : ITEM_IDS.filter((item) => ITEMS[item].tier === tier);
  return items[Math.floor(random() * items.length)]!;
}

export interface Parcel {
  id: number;
  position: Vec2;
  respawnAt: number | null;
  item: ItemId;
}

export class ParcelField {
  readonly parcels: Parcel[] = [];
  private nextId = 1;

  constructor(
    private readonly spots: readonly Vec2[],
    private readonly random: () => number,
  ) {}

  resize(target: number, near?: readonly Vec2[]): void {
    if (this.spots.length === 0) return;
    const nearPool =
      near && near.length > 0
        ? this.spots.filter((spot) =>
            near.some(([x, y]) => {
              const d = Math.hypot(spot[0] - x, spot[1] - y);
              return d >= 18 && d <= 180;
            }),
          )
        : [];
    while (this.parcels.length < target) {
      const unoccupiedNear = nearPool.filter(
        (spot) =>
          !this.parcels.some(
            (existing) =>
              Math.hypot(existing.position[0] - spot[0], existing.position[1] - spot[1]) < 2,
          ),
      );
      const pool =
        unoccupiedNear.length > 0 ? unoccupiedNear : nearPool.length > 0 ? nearPool : this.spots;
      const spot = pool[Math.floor(this.random() * pool.length)]!;
      this.parcels.push({
        id: this.nextId++,
        position: spot,
        respawnAt: null,
        item: rollItem(this.random, 0.5),
      });
    }
    while (this.parcels.length > target) {
      const waiting = this.parcels.findIndex((parcel) => parcel.respawnAt !== null);
      this.parcels.splice(waiting === -1 ? this.parcels.length - 1 : waiting, 1);
    }
  }

  respawn(now: number): void {
    for (const parcel of this.parcels) {
      if (parcel.respawnAt !== null && now >= parcel.respawnAt) {
        parcel.respawnAt = null;
        parcel.item = rollItem(this.random, 0.5);
      }
    }
  }

  respawnAll(): void {
    for (const parcel of this.parcels) {
      if (parcel.respawnAt !== null) {
        parcel.respawnAt = null;
        parcel.item = rollItem(this.random, 0.5);
      }
    }
  }

  collect(x: number, y: number, now: number, radius: number = PARCELS.pickupRadius): Parcel | null {
    const parcel = this.parcels.find(
      (candidate) =>
        candidate.respawnAt === null &&
        Math.hypot(candidate.position[0] - x, candidate.position[1] - y) <= radius,
    );
    if (parcel) parcel.respawnAt = now + PARCELS.respawnSeconds;
    return parcel ?? null;
  }

  views(): ParcelView[] {
    return this.parcels
      .filter((parcel) => parcel.respawnAt === null)
      .map((parcel) => ({
        id: parcel.id,
        x: parcel.position[0],
        y: parcel.position[1],
        item: parcel.item,
      }));
  }
}

export interface ItemContext {
  readonly now: number;
  readonly customers: CustomerPool;
  cabs(): Iterable<Cab>;
  cab(net: number): Cab | undefined;
  shockwave(cab: Cab): void;
  vault(cab: Cab): void;
  parachute(cab: Cab): boolean;
  goldenHail(cab: Cab): boolean;
  tubeWarp(cab: Cab): boolean;
  emit(event: GameEvent): void;
}

export class ItemSystem {
  constructor(private readonly context: ItemContext) {}

  use(cab: Cab): boolean {
    const item = cab.item;
    if (!item || !this.activate(cab, item)) return false;
    cab.item = null;
    this.context.emit({ kind: "itemUsed", net: cab.net, item });
    return true;
  }

  step(_dt: number): void {}

  private activate(cab: Cab, item: ItemId): boolean {
    switch (item) {
      case "juggernaut":
        addEffect(cab.effects, "juggernaut", ITEMS.juggernaut.seconds);
        return true;
      case "magnet":
        addEffect(cab.effects, "magnet", ITEMS.magnet.seconds);
        return true;
      case "shockwave":
        this.context.shockwave(cab);
        return true;
      case "overdrive":
        addEffect(cab.effects, "overdrive", ITEMS.overdrive.seconds);
        return true;
      case "freezeClock":
        addEffect(cab.effects, "freezeClock", ITEMS.freezeClock.seconds);
        return true;
      case "vault":
        this.context.vault(cab);
        return true;
      case "escort":
        addEffect(cab.effects, "escort", ITEMS.escort.seconds);
        return true;
      case "pinball":
        addEffect(cab.effects, "pinball", ITEMS.pinball.seconds);
        return true;
      case "hover":
        addEffect(cab.effects, "hover", ITEMS.hover.seconds);
        return true;
      case "parachute":
        return this.context.parachute(cab);
      case "goldenHail":
        return this.context.goldenHail(cab);
      case "midas":
        addEffect(cab.effects, "midas", ITEMS.midas.seconds);
        return true;
      case "tubeWarp":
        return this.context.tubeWarp(cab);
      case "phantomFleet":
        addEffect(cab.effects, "phantomFleet", ITEMS.phantomFleet.seconds);
        return true;
      case "driftStorm":
        addEffect(cab.effects, "driftStorm", ITEMS.driftStorm.seconds);
        return true;
    }
  }
}
