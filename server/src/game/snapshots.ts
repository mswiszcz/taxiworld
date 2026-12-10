import {
  CHAOS_ORB_KINDS,
  CHAOS_ORB_PHASES,
  INTEREST_RADIUS,
  encodeCar,
  encodeCoins,
  encodeCustomer,
  encodeParcel,
  encodeSelf,
  encodeTraffic,
  isPassengerUnlocked,
  type BoardTuple,
  type ChaosOrbTuple,
  type CoinTuple,
  type CrownTuple,
  type CustomerTuple,
  type GameEvent,
  type PassengerKind,
  type SnapshotMessage,
  type SurgeTuple,
} from "@taxiworld/shared";
import type { Cab } from "./cab.ts";
import type { Simulation } from "./simulation.ts";

type Positioned = readonly [number, number, number, ...number[]];

function inRange<T extends Positioned>(tuples: readonly T[], x: number, y: number): T[] {
  const radiusSq = INTEREST_RADIUS * INTEREST_RADIUS;
  return tuples.filter((tuple) => {
    const dx = tuple[1] - x;
    const dy = tuple[2] - y;
    return dx * dx + dy * dy <= radiusSq;
  });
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
    event.kind === "chaosOrbSpawned" ||
    event.kind === "chaosOrbClaimed" ||
    event.kind === "chaosOrbStarted" ||
    event.kind === "quakeTremor"
  ) {
    return true;
  }
  if (event.net === viewer.net) return true;
  if (event.kind === "shiftOver" || event.kind === "scare" || event.kind === "sight") return false;
  if (event.kind === "poach" && event.victim === viewer.net) return true;
  if (event.kind === "poach" && withinInterest(viewer, simulation.cab(event.victim))) return true;
  if (event.kind === "shakedown" && event.victim === viewer.net) return true;
  if (event.kind === "shakedown" && withinInterest(viewer, simulation.cab(event.victim)))
    return true;
  return withinInterest(viewer, simulation.cab(event.net));
}

export class SnapshotFrame {
  private readonly cars;
  private readonly traffic;
  private readonly customers: {
    x: number;
    y: number;
    passenger: PassengerKind;
    tuple: CustomerTuple;
  }[];
  private readonly parcels;
  private readonly coins: { x: number; y: number; tuple: CoinTuple }[];
  private readonly board: BoardTuple[];
  private readonly crown: CrownTuple | null;
  private readonly surge: SurgeTuple | null;
  private readonly chaosOrb: ChaosOrbTuple | null;

  constructor(private readonly simulation: Simulation) {
    this.cars = [...simulation.cabs()].map((cab) => encodeCar(simulation.carView(cab)));
    this.traffic = simulation.traffic.snapshot().map(encodeTraffic);
    this.customers = simulation.customers.all.map((customer) => ({
      x: customer.position[0],
      y: customer.position[1],
      passenger: customer.passenger,
      tuple: encodeCustomer(simulation.customers.view(customer)),
    }));
    this.parcels = simulation.parcels.views().map(encodeParcel);
    this.coins = simulation.coins
      .views()
      .map((group) => ({ x: group.x, y: group.y, tuple: encodeCoins(group) }));
    this.board = simulation.standings.board().map((entry) => [entry.net, entry.money]);
    const crown = simulation.standings.crown;
    this.crown = crown && [
      crown.net,
      Math.round(crown.car.x * 100) / 100,
      Math.round(crown.car.y * 100) / 100,
    ];
    const surge = simulation.activeSurge();
    this.surge = surge && [
      surge.landmark,
      Math.round(surge.remaining * 10) / 10,
      ...(surge.mega ? ([1] as const) : ([] as const)),
    ];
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
    const tier = this.simulation.passengerTier(cab);
    const radiusSq = INTEREST_RADIUS * INTEREST_RADIUS;
    return {
      t: "snapshot",
      k: this.simulation.tick,
      c: this.cars.filter((tuple) => {
        const dx = tuple[1] - x;
        const dy = tuple[2] - y;
        return tuple[0] === cab.net || dx * dx + dy * dy <= radiusSq;
      }),
      r: inRange(this.traffic, x, y),
      u: this.simulation.inPickupCutoff(cab)
        ? []
        : this.customers
            .filter((entry) => {
              if (!isPassengerUnlocked(entry.passenger, tier)) return false;
              const dx = entry.x - x;
              const dy = entry.y - y;
              return dx * dx + dy * dy <= radiusSq;
            })
            .map((entry) => entry.tuple),
      p: inRange(this.parcels, x, y),
      m: this.coins
        .filter((group) => Math.hypot(group.x - x, group.y - y) <= INTEREST_RADIUS)
        .map((group) => group.tuple),
      b: this.board,
      w: this.crown,
      z: this.surge,
      o: this.chaosOrb,
      s: encodeSelf(this.simulation.selfState(cab)),
    };
  }
}
