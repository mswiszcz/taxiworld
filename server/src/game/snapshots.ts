import {
  CHAOS_ORB_KINDS,
  CHAOS_ORB_PHASES,
  INTEREST_RADIUS,
  encodeCar,
  encodeCoins,
  encodeCustomer,
  encodeLiveEvent,
  encodeParcel,
  encodeSelf,
  encodeTraffic,
  encodeTrap,
  type BoardTuple,
  type CarTuple,
  type ChaosOrbTuple,
  type CoinTuple,
  type CrownTuple,
  type CustomerTuple,
  type GameEvent,
  type LiveEventTuple,
  type ParcelTuple,
  type PassengerKind,
  type SnapshotMessage,
  type TrafficTuple,
  type TrapTuple,
} from "@taxiworld/shared";
import type { Cab } from "./cab.ts";
import type { Simulation } from "./simulation.ts";
import { SpatialGrid } from "./spatialGrid.ts";

interface CustomerEntry {
  x: number;
  y: number;
  passenger: PassengerKind;
  event: boolean;
  tuple: CustomerTuple;
}

interface CoinEntry {
  x: number;
  y: number;
  tuple: CoinTuple;
}

function queryRadius<T extends readonly [number, number, number, ...number[]]>(
  grid: SpatialGrid<T>,
  x: number,
  y: number,
  radiusSq: number,
): T[] {
  const out: T[] = [];
  grid.query3x3(x, y, (tuple) => {
    const dx = tuple[1] - x;
    const dy = tuple[2] - y;
    if (dx * dx + dy * dy <= radiusSq) out.push(tuple);
  });
  return out;
}

export function withinInterest(viewer: Cab, subject: Cab | undefined): boolean {
  if (!subject) return false;
  if (subject === viewer) return true;
  const dx = subject.car.x - viewer.car.x;
  const dy = subject.car.y - viewer.car.y;
  return dx * dx + dy * dy <= INTEREST_RADIUS * INTEREST_RADIUS;
}

export function eventVisible(event: GameEvent, viewer: Cab, simulation: Simulation): boolean {
  if (event.kind === "propRestored") return true;
  if (
    event.kind === "joined" ||
    event.kind === "left" ||
    event.kind === "propBroken" ||
    event.kind === "liveEventStarted" ||
    event.kind === "hotPotatoPassed" ||
    event.kind === "chaosOrbSpawned" ||
    event.kind === "chaosOrbClaimed" ||
    event.kind === "chaosOrbStarted" ||
    event.kind === "quakeTremor"
  ) {
    return true;
  }
  if (event.net === viewer.net) return true;
  if (
    event.kind === "shiftOver" ||
    event.kind === "wreck" ||
    event.kind === "driftStack" ||
    event.kind === "getawayGadget" ||
    event.kind === "tourSight"
  )
    return false;
  if (event.kind === "tourSteal" && event.victim === viewer.net) return true;
  if (event.kind === "tourSteal" && withinInterest(viewer, simulation.cab(event.victim)))
    return true;
  if (event.kind === "poach" && event.victim === viewer.net) return true;
  if (event.kind === "poach" && withinInterest(viewer, simulation.cab(event.victim))) return true;
  if (event.kind === "arrest" && event.victim === viewer.net) return true;
  if (event.kind === "arrest" && withinInterest(viewer, simulation.cab(event.victim))) return true;
  if (event.kind === "bashShove" && event.victim === viewer.net) return true;
  if (event.kind === "bashShove" && withinInterest(viewer, simulation.cab(event.victim)))
    return true;
  if (event.kind === "tourSpill" && event.victim === viewer.net) return true;
  if (event.kind === "tourSpill" && withinInterest(viewer, simulation.cab(event.victim)))
    return true;
  if (event.kind === "bash" && event.target === viewer.net) return true;
  if (event.kind === "slingshot" && event.leader === viewer.net) return true;
  if (event.kind === "bashClash" && event.other === viewer.net) return true;
  if (event.kind === "bashClash" && withinInterest(viewer, simulation.cab(event.other)))
    return true;
  if (event.kind === "trapHit" && event.owner === viewer.net) return true;
  if (event.kind === "emote" && !viewer.onShift && simulation.isPodiumWinner(event.net)) {
    return true;
  }
  return withinInterest(viewer, simulation.cab(event.net));
}

export class SnapshotFrame {
  private readonly cars = new SpatialGrid<CarTuple>(INTEREST_RADIUS);
  private readonly selfCars = new Map<number, CarTuple>();
  private readonly traffic = new SpatialGrid<TrafficTuple>(INTEREST_RADIUS);
  private readonly customers = new SpatialGrid<CustomerEntry>(INTEREST_RADIUS);
  private readonly parcels = new SpatialGrid<ParcelTuple>(INTEREST_RADIUS);
  private readonly traps = new SpatialGrid<TrapTuple>(INTEREST_RADIUS);
  private readonly coins = new SpatialGrid<CoinEntry>(INTEREST_RADIUS);
  private readonly board: BoardTuple[];
  private readonly crown: CrownTuple | null;
  private readonly liveEvent: LiveEventTuple | null;
  private readonly chaosOrb: ChaosOrbTuple | null;

  constructor(private readonly simulation: Simulation) {
    for (const cab of simulation.cabs()) {
      const tuple = encodeCar(simulation.carView(cab));
      this.selfCars.set(cab.net, tuple);
      this.cars.insert(tuple[1], tuple[2], tuple);
    }
    for (const car of simulation.traffic.snapshot()) {
      const tuple = encodeTraffic(car);
      this.traffic.insert(tuple[1], tuple[2], tuple);
    }
    for (const customer of simulation.customers.all) {
      const entry: CustomerEntry = {
        x: customer.position[0],
        y: customer.position[1],
        passenger: customer.passenger,
        event: customer.role !== undefined,
        tuple: encodeCustomer(simulation.customers.view(customer)),
      };
      this.customers.insert(entry.x, entry.y, entry);
    }
    for (const parcel of simulation.parcels.views()) {
      const tuple = encodeParcel(parcel);
      this.parcels.insert(tuple[1], tuple[2], tuple);
    }
    for (const trap of simulation.trapViews()) {
      const tuple = encodeTrap(trap);
      this.traps.insert(tuple[1], tuple[2], tuple);
    }
    for (const group of simulation.coins.views()) {
      const entry: CoinEntry = { x: group.x, y: group.y, tuple: encodeCoins(group) };
      this.coins.insert(entry.x, entry.y, entry);
    }
    this.board = simulation.standings.board().map((entry) => [entry.net, entry.money]);
    const crown = simulation.standings.crown;
    this.crown = crown && [
      crown.net,
      Math.round(crown.car.x * 100) / 100,
      Math.round(crown.car.y * 100) / 100,
    ];
    this.liveEvent = encodeLiveEvent(simulation.activeLiveEvent());
    const chaosOrb = simulation.activeChaosOrb();
    this.chaosOrb = chaosOrb
      ? chaosOrb.claimerNet !== undefined && chaosOrb.claimerName !== undefined
        ? [
            CHAOS_ORB_KINDS.indexOf(chaosOrb.kind),
            CHAOS_ORB_PHASES.indexOf(chaosOrb.phase),
            chaosOrb.landmark,
            Math.round(chaosOrb.remaining * 10) / 10,
            chaosOrb.claimerNet,
            chaosOrb.claimerName,
          ]
        : [
            CHAOS_ORB_KINDS.indexOf(chaosOrb.kind),
            CHAOS_ORB_PHASES.indexOf(chaosOrb.phase),
            chaosOrb.landmark,
            Math.round(chaosOrb.remaining * 10) / 10,
          ]
      : null;
  }

  messageFor(cab: Cab): SnapshotMessage {
    const { x, y } = cab.car;
    const radiusSq = INTEREST_RADIUS * INTEREST_RADIUS;
    const cars: CarTuple[] = [];
    let seenSelf = false;
    this.cars.query3x3(x, y, (tuple) => {
      if (tuple[0] === cab.net) {
        seenSelf = true;
        cars.push(tuple);
        return;
      }
      const dx = tuple[1] - x;
      const dy = tuple[2] - y;
      if (dx * dx + dy * dy <= radiusSq) cars.push(tuple);
    });
    if (!seenSelf) {
      const own = this.selfCars.get(cab.net);
      if (own) cars.push(own);
    }

    const customers: CustomerTuple[] = [];
    if (!this.simulation.inPickupCutoff(cab)) {
      this.customers.query3x3(x, y, (entry) => {
        const dx = entry.x - x;
        const dy = entry.y - y;
        if (dx * dx + dy * dy <= radiusSq) customers.push(entry.tuple);
      });
    }

    const coins: CoinTuple[] = [];
    this.coins.query3x3(x, y, (group) => {
      const dx = group.x - x;
      const dy = group.y - y;
      if (dx * dx + dy * dy <= radiusSq) coins.push(group.tuple);
    });

    const traps = queryRadius(this.traps, x, y, radiusSq);
    return {
      t: "snapshot",
      k: this.simulation.tick,
      c: cars,
      r: queryRadius(this.traffic, x, y, radiusSq),
      u: customers,
      p: queryRadius(this.parcels, x, y, radiusSq),
      m: coins,
      b: this.board,
      w: this.crown,
      e: this.liveEvent,
      o: this.chaosOrb,
      ...(traps.length > 0 && { h: traps }),
      s: encodeSelf(this.simulation.selfState(cab)),
    };
  }
}
